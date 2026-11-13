import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  AppError,
  ApprovalPort,
  type ApprovalView,
  AuditService,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { KIND_ADJUSTMENT, NotificationPort, noticeScope } from '../ntf';
import { UnitAreaReader } from '../res';
import type {
  AdjustmentDto,
  AdjustmentListDto,
  CreateAdjustmentDto,
  CreateRefundDto,
  ListAdjustmentsQuery,
} from './adjustment.dto';
import { BookingPeriodSource } from './booking-period.source';
import { LedgerService } from './ledger.service';
import { NoticeFactsRegistry } from './notice-facts';
import {
  DEFAULT_LIMIT,
  type RequestInfo,
  badField,
  conflict,
  decodeCursor,
  encodeCursor,
  notFound,
  pgConstraint,
  unprocessable,
  ID,
} from './pay.common';
import { type CorrectionPosted, type CorrectionRow, PaymentCorrection } from './payment-correction';

export const ADJUSTMENT_SUBJECT = 'adjustment';
/** Step 1 is decided by the head/deputy of the management board (FR-PAY-13, BR-504). */
export const ADJUSTMENT_APPROVER_ROLE = 'BQL_HEAD';

export const A = {
  request: 'adjustment.request',
  approve: 'adjustment.approve',
  approveBqt: 'adjustment.approve_bqt',
  readForApproval: 'adjustment.read_for_approval',
} as const;

/** Kinds `POST /adjustments` takes; a refund has its own endpoint (`POST /units/{id}/refund-requests`, api §9.4a). */
const SUPPORTED_KINDS = new Set(['adjust_notice', 'reverse_payment', 'move_payment']);
/** A second reversal of one receipt or one ledger line hits these UNIQUE indexes (RC-07): 409, not 500. */
const REVERSAL_KEYS = new Set(['payment_txn_reverses_key', 'ledger_entry_reverses_key']);

type AdjustmentRow = {
  id: string;
  kind: string;
  status: string;
  unit_id: string;
  building_id: string;
  target_notice_id: string | null;
  target_receivable_id: string | null;
  target_txn_id: string | null;
  origin_period_id: string | null;
  booking_period_id: string | null;
  amount_vnd: string | null;
  reason: string;
  evidence_file_id: string;
  requested_by: string;
  created_at: Date;
};

const COLUMNS = [
  'id',
  'kind',
  'status',
  'unit_id',
  'building_id',
  'target_notice_id',
  'target_receivable_id',
  'target_txn_id',
  'origin_period_id',
  'booking_period_id',
  'amount_vnd',
  'reason',
  'evidence_file_id',
  'requested_by',
  'created_at',
] as const;

const rolesIn = (actor: Actor, buildingId: string): string[] => [
  ...new Set(
    actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === buildingId)
      .map((a) => a.role as string),
  ),
];

/** The response plus a hidden flag for the list filter: the BQT step exists and step 1 is approved. */
type AdjustmentView = AdjustmentDto & { bqt_step?: boolean };

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đồng`;

/**
 * Adjustment requests (FR-PAY-11, 13, 14, 16, 17; api §9.4; seq-04 approval part). A request is only a process
 * row; money moves only in the transaction of the final approval step, under the period lock (shared) and the
 * unit lock (data-model §6 order), which re-reads everything it decides on. The maker never approves (the
 * shared approval service and its trigger, FR-AUTH-04).
 */
@Injectable()
export class AdjustmentService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly approvals: ApprovalPort,
    private readonly ledger: LedgerService,
    private readonly notices: NoticeFactsRegistry,
    private readonly periods: BookingPeriodSource,
    private readonly files: FileAttachPort,
    private readonly notifications: NotificationPort,
    private readonly correction: PaymentCorrection,
    private readonly units: UnitAreaReader,
  ) {}

  // ---------------------------------------------------------------- request (FR-PAY-11)
  async request(
    actor: Actor,
    input: CreateAdjustmentDto,
    req: RequestInfo,
  ): Promise<AdjustmentDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    if (!SUPPORTED_KINDS.has(input.kind)) {
      throw unprocessable(
        'KIND_NOT_SUPPORTED',
        input.kind === 'negative_to_credit'
          ? 'Công nợ âm được chuyển Dư có tự động khi duyệt điều chỉnh (FR-PAY-17)'
          : input.kind === 'refund'
            ? 'Hoàn tiền đề nghị qua POST /units/{id}/refund-requests'
            : 'Loại điều chỉnh này chưa được hỗ trợ',
        'kind',
      );
    }
    const reason = (input.reason ?? '').trim();
    if (reason === '') throw unprocessable('REASON_REQUIRED', 'Cần lý do điều chỉnh', 'reason');
    if (input.evidence_file_id === undefined) {
      throw unprocessable('EVIDENCE_REQUIRED', 'Cần chứng cứ điều chỉnh', 'evidence_file_id');
    }
    if (input.kind !== 'adjust_notice') {
      return this.requestReversal(actor, input, reason, {
        ...req,
        idempotencyKey: req.idempotencyKey,
      });
    }
    if (input.target_notice_id === undefined) throw badField('target_notice_id', 'required');
    const amount = input.amount_vnd;
    if (amount === undefined || amount === 0) {
      throw unprocessable('INVALID_AMOUNT', 'Số tiền điều chỉnh phải khác 0', 'amount_vnd');
    }
    const noticeId = input.target_notice_id;
    const scope = await this.enforcer.authorizeObject(
      actor,
      A.request,
      async (): Promise<(Resource & { buildingId: string }) | undefined> => {
        const facts = await this.tx.run((tx) => this.notices.get(tx, noticeId));
        if (!facts) return undefined;
        return {
          type: 'adjustment',
          id: facts.id,
          buildingId: facts.buildingId,
          unitId: facts.unitId,
        };
      },
      req.requestId,
    );
    const key = req.idempotencyKey;
    const bound = {
      kind: input.kind,
      unit_id: input.unit_id ?? null,
      target_notice_id: noticeId,
      target_receivable_id: input.target_receivable_id ?? null,
      amount_vnd: amount,
      reason,
      evidence_file_id: input.evidence_file_id,
    };
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash(bound),
      });
      if (claim.kind === 'replay') return claim.body as AdjustmentDto;

      const facts = await this.notices.get(tx, noticeId);
      if (!facts || facts.buildingId !== scope.buildingId) throw notFound();
      if (input.unit_id !== undefined && input.unit_id !== facts.unitId) {
        throw unprocessable('UNIT_MISMATCH', 'Căn không khớp căn của thông báo', 'unit_id');
      }
      if (facts.status !== 'issued') {
        throw conflict(
          'NOTICE_NOT_ISSUED',
          'Chỉ điều chỉnh thông báo đang hiệu lực (đã phát hành)',
        );
      }
      const receivableId = await this.targetReceivable(
        tx,
        facts.lineIds,
        input.target_receivable_id,
      );
      // Advisory check (no lock): the final approval checks again under the unit lock.
      if ((await this.ledger.netCharge(tx, receivableId)) + amount < 0) {
        throw unprocessable(
          'ADJUSTMENT_EXCEEDS_CHARGE',
          'Số giảm vượt số phải thu của khoản',
          'amount_vnd',
        );
      }
      await this.files.claim(tx, {
        fileId: input.evidence_file_id as string,
        callerId: actor.userId,
        purpose: 'evidence',
        buildingId: facts.buildingId,
      });
      const row = await tx.db
        .insertInto('adjustment')
        .values({
          kind: 'adjust_notice',
          unit_id: facts.unitId,
          building_id: facts.buildingId,
          target_notice_id: facts.id,
          target_receivable_id: receivableId,
          origin_period_id: facts.periodId,
          amount_vnd: amount,
          reason,
          evidence_file_id: input.evidence_file_id as string,
          requested_by: actor.userId,
        })
        .returning(COLUMNS)
        .executeTakeFirstOrThrow();
      await this.approvals.create(tx, {
        subjectType: ADJUSTMENT_SUBJECT,
        subjectId: String(row.id),
        buildingId: facts.buildingId,
        stepRole: ADJUSTMENT_APPROVER_ROLE,
        requestedBy: actor.userId,
        bqtEligible: true,
      });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'adjustment.request',
        objectType: 'adjustment',
        objectId: String(row.id),
        buildingId: facts.buildingId,
        after: {
          kind: row.kind,
          target_notice_id: facts.id,
          target_receivable_id: receivableId,
          amount_vnd: amount,
        },
        reason,
        correlationId: req.requestId,
      });
      const dto = await this.view(tx, row as unknown as AdjustmentRow);
      await this.idempotency.complete(tx, key, 201, dto);
      return dto;
    });
  }

  /**
   * reverse_payment / move_payment (FR-PAY-15, seq-04 request part). `target_txn_id` = the receipt T; its unit u is
   * COALESCE(payment_txn.unit_id, payment_assignment.unit_id) (RC-01). A move names the right unit in `unit_id` (same
   * building); a reversal's `unit_id`, when given, must be u. Advisory credit check (data-model §5.3.1): spent ⇒ 409
   * and no request; the final approval decides again under the locks.
   */
  private async requestReversal(
    actor: Actor,
    input: CreateAdjustmentDto,
    reason: string,
    req: RequestInfo & { idempotencyKey: string },
  ): Promise<AdjustmentDto> {
    if (input.target_txn_id === undefined) throw badField('target_txn_id', 'required');
    const move = input.kind === 'move_payment';
    if (move && input.unit_id === undefined) throw badField('unit_id', 'required');
    const txnId = input.target_txn_id;
    const scope = await this.enforcer.authorizeObject(
      actor,
      A.request,
      async (): Promise<(Resource & { buildingId: string }) | undefined> => {
        const t = await this.tx.run((tx) => this.correction.receipt(tx, txnId));
        if (!t) return undefined;
        // Review S83-05: the adjustment does not exist yet; the receipt only gives the scope.
        return {
          type: 'adjustment',
          buildingId: t.buildingId,
          ...(t.unitId === null ? {} : { unitId: t.unitId }),
        };
      },
      req.requestId,
    );
    const key = req.idempotencyKey;
    const bound = {
      kind: input.kind,
      unit_id: input.unit_id ?? null,
      target_txn_id: txnId,
      amount_vnd: input.amount_vnd ?? null,
      reason,
      evidence_file_id: input.evidence_file_id,
    };
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash(bound),
      });
      if (claim.kind === 'replay') return claim.body as AdjustmentDto;
      const t = await this.correction.receipt(tx, txnId);
      if (!t || t.buildingId !== scope.buildingId) throw notFound();
      if (t.kind !== 'receipt') {
        throw unprocessable('TXN_NOT_RECEIPT', 'Chỉ đảo được giao dịch thu', 'target_txn_id');
      }
      if (t.unitId === null || t.originPeriodId === null) {
        throw conflict('PAYMENT_UNIDENTIFIED', 'Giao dịch chưa gán căn; dùng hàng chờ định danh');
      }
      if (t.reversed) throw conflict('PAYMENT_ALREADY_REVERSED', 'Giao dịch đã được đảo');
      if (input.amount_vnd !== undefined && input.amount_vnd !== t.amountVnd) {
        throw unprocessable('AMOUNT_MISMATCH', 'Số tiền phải bằng số của giao dịch', 'amount_vnd');
      }
      let unitId = t.unitId;
      if (move) {
        const dest = await this.units.get(tx, input.unit_id as string);
        if (!dest || dest.buildingId !== t.buildingId) {
          throw unprocessable(
            'UNIT_BUILDING_MISMATCH',
            'Căn đích không thuộc tòa của giao dịch',
            'unit_id',
          );
        }
        if (dest.unitId === t.unitId) {
          throw unprocessable('SAME_UNIT', 'Căn đích trùng căn đang ghi giao dịch', 'unit_id');
        }
        unitId = dest.unitId;
      } else if (input.unit_id !== undefined && input.unit_id !== t.unitId) {
        throw unprocessable('UNIT_MISMATCH', 'Căn không khớp căn của giao dịch', 'unit_id');
      }
      await this.correction.assertCreditUntouched(tx, t.unitId, t.id);
      return this.createRequest(tx, actor, req, key, {
        kind: move ? 'move_payment' : 'reverse_payment',
        unit_id: unitId,
        building_id: t.buildingId,
        target_txn_id: t.id,
        origin_period_id: t.originPeriodId,
        amount_vnd: t.amountVnd,
        reason,
        evidence_file_id: input.evidence_file_id as string,
        audit: { from_unit_id: t.unitId },
      });
    });
  }

  /**
   * AF-010 refund request (api §9.4a, data-model §5.3.2): `amount_vnd` ≤ Dư có − refunds still pending, read under the
   * unit lock so two requests cannot both take the same Dư có (422 REFUND_EXCEEDS_CREDIT).
   */
  async requestRefund(
    actor: Actor,
    unitIdIn: string,
    input: CreateRefundDto,
    req: RequestInfo,
  ): Promise<AdjustmentDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const reason = (input.reason ?? '').trim();
    if (reason === '') throw unprocessable('REASON_REQUIRED', 'Cần lý do hoàn tiền', 'reason');
    if (input.evidence_file_id === undefined) {
      throw unprocessable('EVIDENCE_REQUIRED', 'Cần chứng từ hoàn tiền', 'evidence_file_id');
    }
    const scope = await this.enforcer.authorizeObject(
      actor,
      A.request,
      async (): Promise<(Resource & { buildingId: string; unitId: string }) | undefined> => {
        if (!ID.test(unitIdIn)) return undefined;
        const unit = await this.tx.run((tx) => this.units.get(tx, unitIdIn));
        if (!unit) return undefined;
        return { type: 'adjustment', buildingId: unit.buildingId, unitId: unit.unitId };
      },
      req.requestId,
    );
    const key = req.idempotencyKey;
    const amount = input.amount_vnd;
    const bound = {
      unit_id: unitIdIn,
      amount_vnd: amount,
      reason,
      evidence_file_id: input.evidence_file_id,
      target_txn_id: input.target_txn_id ?? null,
    };
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash(bound),
      });
      if (claim.kind === 'replay') return claim.body as AdjustmentDto;
      if (input.target_txn_id !== undefined) {
        const t = await this.correction.receipt(tx, input.target_txn_id);
        if (!t || t.kind !== 'receipt' || t.unitId !== scope.unitId) {
          throw unprocessable('TARGET_TXN_MISMATCH', 'Giao dịch không thuộc căn', 'target_txn_id');
        }
      }
      // D-134 (4): open debt is offset by the Dư có first (the approval does it); only what is left may be refunded.
      const balance = await this.ledger.unitBalance(tx, scope.unitId);
      const credit = balance.creditVnd - Math.min(balance.creditVnd, balance.receivableVnd);
      const pending = await tx.db
        .selectFrom('adjustment')
        .select('amount_vnd')
        .where('unit_id', '=', scope.unitId)
        .where('kind', '=', 'refund')
        .where('status', '=', 'pending')
        .execute();
      const held = pending.reduce((s, r) => s + Number(r.amount_vnd), 0);
      if (amount > credit - held) {
        if (balance.receivableVnd > 0 && amount <= balance.creditVnd - held) {
          throw unprocessable(
            'REFUND_UNIT_HAS_DEBT',
            'Căn còn nợ mở: Dư có bù vào nợ trước, chỉ hoàn phần còn lại sau khi hết nợ',
            'amount_vnd',
          );
        }
        throw unprocessable(
          'REFUND_EXCEEDS_CREDIT',
          'Số hoàn vượt Dư có còn lại của căn (trừ các đề nghị hoàn đang chờ)',
          'amount_vnd',
        );
      }
      return this.createRequest(tx, actor, req, key, {
        kind: 'refund',
        unit_id: scope.unitId,
        building_id: scope.buildingId,
        target_txn_id: input.target_txn_id ?? null,
        origin_period_id: null,
        amount_vnd: amount,
        reason,
        evidence_file_id: input.evidence_file_id as string,
        audit: {},
      });
    });
  }

  /** The common tail of a request: evidence claim, the pending row, approval step 1, audit, stored response. */
  private async createRequest(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    key: string,
    v: {
      kind: 'reverse_payment' | 'move_payment' | 'refund';
      unit_id: string;
      building_id: string;
      target_txn_id: string | null;
      origin_period_id: string | null;
      amount_vnd: number;
      reason: string;
      evidence_file_id: string;
      audit: Record<string, unknown>;
    },
  ): Promise<AdjustmentDto> {
    await this.files.claim(tx, {
      fileId: v.evidence_file_id,
      callerId: actor.userId,
      purpose: 'evidence',
      buildingId: v.building_id,
    });
    const row = await tx.db
      .insertInto('adjustment')
      .values({
        kind: v.kind,
        unit_id: v.unit_id,
        building_id: v.building_id,
        target_txn_id: v.target_txn_id,
        origin_period_id: v.origin_period_id,
        amount_vnd: v.amount_vnd,
        reason: v.reason,
        evidence_file_id: v.evidence_file_id,
        requested_by: actor.userId,
      })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    await this.approvals.create(tx, {
      subjectType: ADJUSTMENT_SUBJECT,
      subjectId: String(row.id),
      buildingId: v.building_id,
      stepRole: ADJUSTMENT_APPROVER_ROLE,
      requestedBy: actor.userId,
      bqtEligible: true,
    });
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'adjustment.request',
      objectType: 'adjustment',
      objectId: String(row.id),
      buildingId: v.building_id,
      after: {
        kind: v.kind,
        unit_id: v.unit_id,
        target_txn_id: v.target_txn_id,
        amount_vnd: v.amount_vnd,
        ...v.audit,
      },
      reason: v.reason,
      correlationId: req.requestId,
    });
    const dto = await this.view(tx, row as unknown as AdjustmentRow);
    await this.idempotency.complete(tx, key, 201, dto);
    return dto;
  }

  /** The receivable of the notice the adjustment posts to: the named one, or the only line of the notice. */
  private async targetReceivable(
    tx: TxContext,
    lineIds: readonly string[],
    wanted: string | undefined,
  ): Promise<string> {
    const rows =
      lineIds.length === 0
        ? []
        : await tx.db
            .selectFrom('receivable')
            .select('id')
            .where('notice_line_id', 'in', [...lineIds])
            .orderBy('id')
            .execute();
    const ids = rows.map((r) => String(r.id));
    if (wanted !== undefined) {
      if (!ids.includes(wanted)) {
        throw unprocessable(
          'TARGET_RECEIVABLE_MISMATCH',
          'Khoản phải thu không thuộc thông báo',
          'target_receivable_id',
        );
      }
      return wanted;
    }
    if (ids.length !== 1) {
      throw unprocessable(
        'TARGET_RECEIVABLE_REQUIRED',
        'Thông báo có nhiều khoản, cần chọn khoản phải thu',
        'target_receivable_id',
      );
    }
    return ids[0] as string;
  }

  // ---------------------------------------------------------------- approve / reject (FR-PAY-13)
  /** The pending step of an adjustment (step 1 BQL, step 2 BQT), or undefined when none is pending. */
  private async pendingStep(tx: TxContext, id: string): Promise<ApprovalView | undefined> {
    const steps = await this.approvals.listForSubject(tx, {
      subjectType: ADJUSTMENT_SUBJECT,
      subjectId: id,
    });
    const pending = steps.filter((s) => s.status === 'pending').sort((a, b) => a.step - b.step);
    // Step 2 is pending from the start; it is the current one only once step 1 is approved (no step 1 pending).
    return pending[0];
  }

  private async ref(id: string): Promise<(Resource & { buildingId: string }) | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run((tx) =>
      tx.db
        .selectFrom('adjustment')
        .select(['id', 'building_id', 'unit_id'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    if (!row) return undefined;
    return {
      type: 'adjustment',
      id,
      buildingId: String(row.building_id),
      unitId: String(row.unit_id),
    };
  }

  /**
   * Authorizes a decision by the step actions the actor holds in the adjustment's building (BQL step 1, BQT step 2),
   * not by the step pending now: the step may move between this check and the transaction, and a replay of a
   * decision already taken must still get its stored response (api §5, review S81-01). Which step the actor may
   * decide is checked in the transaction, after the idempotency claim.
   */
  private async authorizeDecision(actor: Actor, id: string, requestId?: string) {
    const loaded = await this.ref(id);
    const held: string[] = [];
    for (const action of [A.approve, A.approveBqt]) {
      const scope = await this.enforcer.scopeFor(actor, action);
      if (
        scope.kind === 'all' ||
        (scope.kind === 'buildings' &&
          loaded !== undefined &&
          scope.ids.includes(loaded.buildingId))
      ) {
        held.push(action);
      }
    }
    const ref = await this.enforcer.authorizeObject(
      actor,
      held[0] ?? A.approve,
      async () => loaded,
      requestId,
    );
    return { ref, held };
  }

  /** The pending step, which the actor must hold the action of (403 otherwise). */
  private async stepToDecide(tx: TxContext, id: string, held: readonly string[]) {
    const pending = await this.pendingStep(tx, id);
    if (!pending) throw conflict('ADJUSTMENT_NOT_PENDING', 'Đề nghị không còn chờ duyệt');
    const action = pending.step === 2 ? A.approveBqt : A.approve;
    if (!held.includes(action)) {
      throw new AppError(403, 'FORBIDDEN', 'Không có quyền thực hiện thao tác này');
    }
    return { pending, action };
  }

  async approve(actor: Actor, id: string, req: RequestInfo): Promise<AdjustmentDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const { ref, held } = await this.authorizeDecision(actor, id, req.requestId);
    try {
      return await this.approveTx(actor, id, ref, held, req.idempotencyKey, req);
    } catch (err) {
      // RC-07: a receipt or a line reversed twice (a race past the unit lock) is a conflict, not a server error.
      if (REVERSAL_KEYS.has(pgConstraint(err) ?? '')) {
        throw conflict('PAYMENT_ALREADY_REVERSED', 'Giao dịch đã được đảo');
      }
      throw err;
    }
  }

  private approveTx(
    actor: Actor,
    id: string,
    ref: Resource & { buildingId: string },
    held: readonly string[],
    key: string,
    req: RequestInfo,
  ): Promise<AdjustmentDto> {
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash({ id, decision: 'approved' }),
      });
      if (claim.kind === 'replay') return claim.body as AdjustmentDto;
      const adj = await this.lockRow(tx, id);
      const { pending, action } = await this.stepToDecide(tx, id, held);
      const step = pending.step;
      const result = await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles: rolesIn(actor, ref.buildingId) },
      });
      let posted: CorrectionPosted | undefined;
      if (result.chainApproved) posted = await this.apply(tx, adj, actor.userId, req.requestId);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action,
        objectType: 'adjustment',
        objectId: id,
        buildingId: ref.buildingId,
        after: {
          step,
          completed: result.chainApproved,
          separation_waived: result.separationWaived,
          ledger_entry_ids: posted?.entryIds ?? [],
          payment_txn_ids: posted?.txnIds ?? [],
          credit_in_vnd: posted?.creditInVnd ?? 0,
          // FR-PAY-14: where it was booked versus the notice's period (review S81-06).
          ...(posted
            ? {
                origin_period_id: adj.origin_period_id,
                booking_period_id: posted.bookingPeriodId,
                target_receivable_id: adj.target_receivable_id,
                amount_vnd: Number(adj.amount_vnd),
              }
            : {}),
        },
        correlationId: req.requestId,
      });
      const dto = await this.view(tx, await this.lockRow(tx, id));
      await this.idempotency.complete(tx, key, 200, dto);
      return dto;
    });
  }

  async reject(
    actor: Actor,
    id: string,
    reasonIn: string | undefined,
    req: RequestInfo,
  ): Promise<AdjustmentDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const reason = (reasonIn ?? '').trim();
    if (reason === '') throw unprocessable('REASON_REQUIRED', 'Cần lý do từ chối', 'reason');
    const { ref, held } = await this.authorizeDecision(actor, id, req.requestId);
    const key = req.idempotencyKey;
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash({ id, decision: 'rejected', reason }),
      });
      if (claim.kind === 'replay') return claim.body as AdjustmentDto;
      await this.lockRow(tx, id);
      const { pending } = await this.stepToDecide(tx, id, held);
      const step = pending.step;
      await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: 'rejected',
        actor: { userId: actor.userId, roles: rolesIn(actor, ref.buildingId) },
        reason,
      });
      await tx.db
        .updateTable('adjustment')
        .set({ status: 'rejected' })
        .where('id', '=', id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'adjustment.reject',
        objectType: 'adjustment',
        objectId: id,
        buildingId: ref.buildingId,
        after: { step },
        reason,
        correlationId: req.requestId,
      });
      const dto = await this.view(tx, await this.lockRow(tx, id));
      await this.idempotency.complete(tx, key, 200, dto);
      return dto;
    });
  }

  private async lockRow(tx: TxContext, id: string): Promise<AdjustmentRow> {
    const row = await tx.db
      .selectFrom('adjustment')
      .select(COLUMNS)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw notFound();
    // Whether a step is still open is decided from approval_request (stepToDecide), not from this row.
    return row as unknown as AdjustmentRow;
  }

  /**
   * The money effect of the final approval (adjust_notice). Lock order (data-model §6): period (shared) → unit.
   * Everything decided on is read after the locks: the booking period is still open, the notice is still the
   * issued one, the net charge does not go below 0.
   */
  private async apply(
    tx: TxContext,
    adj: AdjustmentRow,
    approverId: string,
    requestId?: string,
  ): Promise<CorrectionPosted> {
    if (adj.kind === 'adjust_notice') return this.applyNotice(tx, adj, approverId);
    const row: CorrectionRow = { ...adj, id: String(adj.id), unit_id: String(adj.unit_id) };
    let posted: CorrectionPosted;
    if (adj.kind === 'reverse_payment' || adj.kind === 'move_payment') {
      posted = await this.correction.postReversal(tx, row, approverId, requestId);
    } else if (adj.kind === 'refund') {
      posted = await this.correction.postRefund(tx, row, approverId, requestId);
    } else {
      throw unprocessable('KIND_NOT_SUPPORTED', 'Loại điều chỉnh này chưa được hỗ trợ', 'kind');
    }
    await tx.db
      .updateTable('adjustment')
      .set({ status: 'approved', booking_period_id: posted.bookingPeriodId })
      .where('id', '=', adj.id)
      .execute();
    return posted;
  }

  /** adjust_notice (S08-1): lock order period (shared) → unit; notice and net charge re-read after the locks. */
  private async applyNotice(
    tx: TxContext,
    adj: AdjustmentRow,
    approverId: string,
  ): Promise<CorrectionPosted> {
    const origin = adj.origin_period_id as string;
    const booking = await this.periods.earliestOpenFrom(tx, origin);
    if (!booking) throw conflict('NO_OPEN_PERIOD', 'Không còn kỳ chưa đóng sổ để ghi điều chỉnh');
    await this.ledger.lockPeriodShared(tx, booking.id);
    const again = await this.periods.get(tx, booking.id);
    if (!again || again.financialClosed) {
      throw conflict('PERIOD_CLOSED', 'Kỳ ghi sổ vừa đóng sổ tài chính, thử lại');
    }
    await this.ledger.lockUnits(tx, [adj.unit_id]);
    const facts = await this.notices.get(tx, adj.target_notice_id as string);
    if (!facts || facts.status !== 'issued') {
      throw conflict('NOTICE_NOT_ISSUED', 'Thông báo không còn hiệu lực (đã thay thế hoặc hủy)');
    }
    const amount = Number(adj.amount_vnd);
    const receivableId = adj.target_receivable_id as string;
    if ((await this.ledger.netCharge(tx, receivableId)) + amount < 0) {
      throw conflict('ADJUSTMENT_EXCEEDS_CHARGE', 'Số giảm vượt số phải thu của khoản');
    }
    const posted = await this.ledger.postNoticeAdjustment(tx, {
      unitId: adj.unit_id,
      buildingId: adj.building_id,
      receivableId,
      periodId: booking.id,
      adjustmentId: adj.id,
      amountVnd: amount,
      postedBy: approverId,
    });
    await tx.db
      .updateTable('adjustment')
      .set({ status: 'approved', booking_period_id: booking.id })
      .where('id', '=', adj.id)
      .execute();
    // FR-PAY-16: the resident sees the adjustment with a link to the original notice (no reason text: staff
    // wording may name people, D-022).
    const originInfo = await this.periods.get(tx, origin);
    const credit =
      posted.creditInVnd > 0
        ? ` Phần đã nộp thừa ${vnd(posted.creditInVnd)} chuyển thành Dư có.`
        : '';
    await this.notifications.announce(tx, {
      kind: KIND_ADJUSTMENT,
      scope: noticeScope.unit(adj.unit_id),
      title: `Điều chỉnh thông báo phí kỳ ${originInfo?.code ?? ''}`.trim(),
      body: `Khoản phí được điều chỉnh ${amount > 0 ? 'tăng' : 'giảm'} ${vnd(Math.abs(amount))}, ghi vào kỳ ${booking.code ?? ''}.${credit} Xem thông báo gốc kèm theo.`,
      createdBy: approverId,
      feeNoticeId: adj.target_notice_id as string,
    });
    return { ...posted, txnIds: [], bookingPeriodId: booking.id };
  }

  // ---------------------------------------------------------------- reads
  /** Buildings the actor may list adjustments in, per action; BQT sees only those that reached step 2. */
  async list(
    actor: Actor,
    query: ListAdjustmentsQuery,
    requestId?: string,
  ): Promise<AdjustmentListDto> {
    const scopes: { all: boolean; ids: string[]; bqtOnly: boolean }[] = [];
    for (const action of [A.request, A.approve, A.approveBqt, A.readForApproval]) {
      const scope = await this.enforcer.scopeFor(actor, action);
      const bqtOnly = action === A.readForApproval || action === A.approveBqt;
      if (scope.kind === 'all') scopes.push({ all: true, ids: [], bqtOnly });
      else if (scope.kind === 'buildings')
        scopes.push({ all: false, ids: [...scope.ids], bqtOnly });
    }
    if (scopes.length === 0) await this.enforcer.authorizeAction(actor, A.request, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const wanted = query.status ?? 'all';
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('adjustment')
        .select(COLUMNS)
        .orderBy('id', 'desc')
        .limit(limit + 1);
      if (after !== undefined) q = q.where('id', '<', after);
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      if (query.unit_id !== undefined) q = q.where('unit_id', '=', query.unit_id);
      if (wanted === 'pending_bqt') q = q.where('status', '=', 'pending');
      else if (wanted !== 'all') q = q.where('status', '=', wanted);
      // Coarse building filter in SQL; the step-2-only rule of the BQT scopes is applied per row below.
      if (!scopes.some((s) => s.all)) {
        const ids = [...new Set(scopes.flatMap((s) => s.ids))];
        q = ids.length === 0 ? q.where('id', '<', '0') : q.where('building_id', 'in', ids);
      }
      const rows = (await q.execute()) as unknown as AdjustmentRow[];
      const more = rows.length > limit;
      const page = rows.slice(0, limit);
      const items: AdjustmentDto[] = [];
      for (const r of page) {
        const dto = await this.view(tx, r);
        if (wanted === 'pending_bqt' && dto.status !== 'pending_bqt') continue;
        if (wanted === 'pending' && dto.status !== 'pending') continue;
        if (!this.visible(scopes, r.building_id, dto)) continue;
        items.push(dto);
      }
      const last = page[page.length - 1];
      return { items, next_cursor: more && last ? encodeCursor(String(last.id)) : null };
    });
  }

  private visible(
    scopes: { all: boolean; ids: string[]; bqtOnly: boolean }[],
    buildingId: string,
    dto: AdjustmentView,
  ): boolean {
    return scopes.some((s) => {
      if (!s.all && !s.ids.includes(String(buildingId))) return false;
      if (!s.bqtOnly) return true;
      // BQT sees an adjustment only once it reached the BQT step (step 1 approved).
      return dto.bqt_step === true;
    });
  }

  private async view(tx: TxContext, r: AdjustmentRow): Promise<AdjustmentView> {
    const steps = await this.approvals.listForSubject(tx, {
      subjectType: ADJUSTMENT_SUBJECT,
      subjectId: String(r.id),
    });
    const s1 = steps.find((s) => s.step === 1);
    const s2 = steps.find((s) => s.step === 2);
    const status =
      r.status === 'pending' && s1?.status === 'approved' && s2?.status === 'pending'
        ? 'pending_bqt'
        : r.status;
    const lines = await tx.db
      .selectFrom('ledger_entry')
      .select(['id', 'account', 'entry_type', 'amount_vnd', 'txn_id'])
      .where('adjustment_id', '=', String(r.id))
      .orderBy('id')
      .execute();
    // FR-PAY-17 reclassification only (no txn_id): the Dư có of a receipt booked again by a move is not one.
    const credit = lines
      .filter(
        (l) => l.account === 'unit_credit' && l.entry_type === 'credit_in' && l.txn_id === null,
      )
      .reduce((s, l) => s + Number(l.amount_vnd), 0);
    const txnIds = [
      ...new Set(lines.filter((l) => l.txn_id !== null).map((l) => String(l.txn_id))),
    ].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
    const dto: AdjustmentView = {
      id: String(r.id),
      kind: r.kind,
      status,
      unit_id: String(r.unit_id),
      building_id: String(r.building_id),
      target_notice_id: r.target_notice_id === null ? null : String(r.target_notice_id),
      target_receivable_id: r.target_receivable_id === null ? null : String(r.target_receivable_id),
      target_txn_id: r.target_txn_id === null ? null : String(r.target_txn_id),
      origin_period_id: r.origin_period_id === null ? null : String(r.origin_period_id),
      booking_period_id: r.booking_period_id === null ? null : String(r.booking_period_id),
      amount_vnd: r.amount_vnd === null ? null : Number(r.amount_vnd),
      reason: r.reason,
      evidence_file_id: String(r.evidence_file_id),
      requested_by: String(r.requested_by),
      created_at: new Date(r.created_at).toISOString(),
      ledger_entry_ids: lines.map((l) => String(l.id)),
      payment_txn_ids: txnIds,
      credit_in_vnd: credit,
    };
    // Not part of the response (non-enumerable): only the list filter reads it.
    Object.defineProperty(dto, 'bqt_step', {
      value: s2 !== undefined && s1?.status === 'approved',
      enumerable: false,
    });
    return dto;
  }
}
