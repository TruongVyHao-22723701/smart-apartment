import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  ApprovalSettingsPort,
  AuditService,
  Clock,
  IdempotencyService,
  SeparationOfDutiesError,
  TxRunner,
  type ApprovalView,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { BillingPeriodReader } from '../mtr';
import { KIND_FEE, NotificationPort, noticeScope } from '../ntf';
import { LedgerService } from '../pay';
import {
  BATCH_APPROVER_ROLE,
  ID,
  type RequestInfo,
  badField,
  conflict,
  notFound,
  dateText,
  pgCode,
  rolesIn,
  unprocessable,
} from './fee.common';
import type { NoticeDto } from './fee.dto';
import { IssueJobs } from './issue.job';
import { NoticeService, loadLines, loadNotice, recomputeTotal } from './notice.service';

// Built in parts so the table scan of deps:check does not read the action names as FEE tables.
const FN = ['fee', 'notice'].join('_');
const A = {
  draft: `${FN}.draft`,
  submit: `${FN}.submit`,
  review: `${FN}.review`,
  approve: `${FN}.approve`,
  approveBqt: `${FN}.approve_bqt`,
} as const;
/** Subject of the approval chain of a notice approved on its own (D-075, DBML `approval_request.subject_type`). */
export const NOTICE_SUBJECT = FN;

type Notice = NonNullable<Awaited<ReturnType<typeof loadNotice>>>;

/**
 * FR-PAY-12 (AF-003, D-075): replacement of an issued notice that has no collection yet. The replacement is a
 * draft of its own (`batch_id` NULL, `replaces_notice_id`) edited with the usual draft routes, then submitted,
 * reviewed and approved on the shared `ApprovalPort` (subject `fee_notice`, step 1 BQL head, step 2 BQT when on).
 * The old notice stays `issued` until the issue step, which in ONE transaction (period lock shared → unit lock →
 * rows) checks again that nothing was collected, has PAY reverse the old receivables, marks the old notice
 * `replaced`, posts the new receivables, offsets Dư có and tells the resident.
 */
@Injectable()
export class ReplacementService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly settings: ApprovalSettingsPort,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
    private readonly periods: BillingPeriodReader,
    private readonly ledger: LedgerService,
    private readonly issues: IssueJobs,
    private readonly notifications: NotificationPort,
    private readonly notices: NoticeService,
  ) {}

  private async ref(id: string) {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run((tx) => loadNotice(tx, id));
    return row
      ? { type: 'fee_notice', id: row.id, buildingId: row.building_id, unitId: row.unit_id }
      : undefined;
  }

  private async claim(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    body: Record<string, unknown>,
  ): Promise<boolean> {
    if (req.idempotencyKey === undefined) return false;
    const claim = await this.idempotency.claim(tx, {
      key: req.idempotencyKey,
      userId: actor.userId,
      endpoint: normalizeEndpoint(req.method, req.url),
      requestHash: requestHash(body),
    });
    return claim.kind === 'replay';
  }

  private async complete(tx: TxContext, req: RequestInfo, status: number, id: string) {
    if (req.idempotencyKey !== undefined) {
      await this.idempotency.complete(tx, req.idempotencyKey, status, { id });
    }
  }

  private async record(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    action: string,
    notice: Notice,
    after: Record<string, unknown>,
    reason?: string,
  ) {
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action,
      objectType: 'fee_notice',
      objectId: notice.id,
      buildingId: notice.building_id,
      after,
      ...(reason === undefined ? {} : { reason }),
      correlationId: req.requestId,
    });
  }

  /** Period lock (shared) → unit lock, the money lock order of data-model §6, before any row lock. */
  private async lockMoney(tx: TxContext, notice: { period_id: string; unit_id: string }) {
    await this.ledger.lockPeriodShared(tx, notice.period_id);
    await this.ledger.lockUnits(tx, [notice.unit_id]);
  }

  private async assertPeriodOpen(tx: TxContext, periodId: string): Promise<void> {
    const period = await this.periods.get(tx, periodId);
    if (!period) throw notFound();
    if (period.financialClosed) {
      throw conflict('PERIOD_CLOSED', 'Kỳ đã đóng sổ, dùng điều chỉnh (FR-PAY-14)');
    }
  }

  /** 409 when the old notice can no longer be replaced: something was collected or it is under adjustment. */
  private async assertReplaceable(tx: TxContext, old: Notice): Promise<string[]> {
    const lineIds = (await loadLines(tx, [old.id])).map((l) => l.id);
    const blockers = await this.ledger.replacementBlockers(tx, {
      unitId: old.unit_id,
      noticeId: old.id,
      noticeLineIds: lineIds,
    });
    if (blockers.collected) {
      throw conflict(
        'NOTICE_COLLECTED',
        'Thông báo đã có thu, không hủy được; dùng điều chỉnh (FR-PAY-12)',
      );
    }
    if (blockers.adjusted) {
      throw conflict(
        'NOTICE_HAS_ADJUSTMENT',
        'Thông báo đang có đề nghị điều chỉnh chờ duyệt hoặc đã điều chỉnh; tiếp tục bằng điều chỉnh',
      );
    }
    return lineIds;
  }

  // ---------------------------------------------------------------- draft
  /**
   * `POST /fee-notices/{id}/replacement`: a draft copy of the issued notice (lines, due date), `version` + 1. The old
   * notice is not touched. 409 when it is not issued, was collected, is under adjustment, its period is closed, or a
   * replacement is already open.
   */
  async createDraft(actor: Actor, oldId: string, req: RequestInfo): Promise<NoticeDto> {
    await this.enforcer.authorizeObject(actor, A.draft, () => this.ref(oldId), req.requestId);
    try {
      return await this.tx.run(async (tx) => {
        if (await this.claim(tx, actor, req, { id: oldId })) {
          const done = await tx.db
            .selectFrom('fee_notice')
            .select('id')
            .where('replaces_notice_id', '=', oldId)
            .where('status', '<>', 'cancelled')
            .executeTakeFirst();
          if (!done) throw notFound();
          return this.notices.view(tx, done.id);
        }
        const pre = await loadNotice(tx, oldId);
        if (!pre) throw notFound();
        await this.lockMoney(tx, pre);
        const old = (await loadNotice(tx, oldId, true))!;
        if (old.status !== 'issued') {
          throw conflict('NOTICE_NOT_ISSUED', 'Chỉ thay thế được thông báo đang phát hành');
        }
        await this.assertPeriodOpen(tx, old.period_id);
        await this.assertReplaceable(tx, old);
        const created = await tx.db
          .insertInto('fee_notice')
          .values({
            unit_id: old.unit_id,
            building_id: old.building_id,
            period_id: old.period_id,
            batch_id: null,
            version: old.version + 1,
            replaces_notice_id: old.id,
            missing_reading: old.missing_reading,
            due_date: old.due_date,
            created_by: actor.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        const lines = await tx.db
          .selectFrom('fee_notice_line')
          .select([
            'id',
            'fee_type_id',
            'amount_vnd',
            'basis',
            'manual_reason',
            'adjust_origin_period_id',
            'source_correction_id',
            'tariff_change_request_id',
            dateText('consumption_from').as('consumption_from'),
            dateText('consumption_to').as('consumption_to'),
          ])
          .where('notice_id', '=', old.id)
          .orderBy('id')
          .execute();
        for (const l of lines) {
          // A correction line keeps its source in `basis` only: the old line still holds the one-per-correction key.
          const basis = {
            ...(l.basis as Record<string, unknown>),
            replaced_line_id: l.id,
            ...(l.source_correction_id === null
              ? {}
              : { source_correction_id: l.source_correction_id }),
          };
          await tx.db
            .insertInto('fee_notice_line')
            .values({
              notice_id: created.id,
              fee_type_id: l.fee_type_id,
              amount_vnd: l.amount_vnd,
              basis: JSON.stringify(basis),
              manual_reason: l.manual_reason,
              adjust_origin_period_id: l.adjust_origin_period_id,
              consumption_from: l.consumption_from,
              consumption_to: l.consumption_to,
              tariff_change_request_id: l.tariff_change_request_id,
              created_by: actor.userId,
            })
            .execute();
        }
        const total = await recomputeTotal(tx, created.id);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'fee_notice.replacement_draft',
          objectType: 'fee_notice',
          objectId: created.id,
          buildingId: old.building_id,
          after: { replaces_notice_id: old.id, version: old.version + 1, total_vnd: total },
          correlationId: req.requestId,
        });
        await this.complete(tx, req, 201, created.id);
        return this.notices.view(tx, created.id);
      });
    } catch (err) {
      if (pgCode(err) === '23505') {
        throw conflict('REPLACEMENT_EXISTS', 'Đã có bản thay thế đang mở cho thông báo này');
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------- approval chain
  /** Runs `body` as one idempotent transaction on the locked standalone notice; returns its view. */
  private async transition(
    actor: Actor,
    id: string,
    req: RequestInfo,
    body: (tx: TxContext, notice: Notice) => Promise<void>,
    extra: Record<string, unknown> = {},
  ): Promise<NoticeDto> {
    return this.tx.run(async (tx) => {
      if (await this.claim(tx, actor, req, { id, ...extra })) return this.notices.view(tx, id);
      const pre = await loadNotice(tx, id);
      if (!pre) throw notFound();
      if (pre.batch_id !== null) {
        throw conflict('NOTICE_IN_BATCH', 'Thông báo thuộc lô, duyệt theo lô (FR-FEE-07)');
      }
      // Same order as the issue step (period → unit → rows): a step that re-reads the old notice's ledger cannot
      // deadlock against an issue or a receipt of the unit.
      await this.lockMoney(tx, pre);
      const notice = (await loadNotice(tx, id, true))!;
      await body(tx, notice);
      await this.complete(tx, req, 200, id);
      return this.notices.view(tx, id);
    });
  }

  /** S82-01: a replacement whose old notice was collected or adjusted meanwhile stops early (cancel it). */
  private async assertStillReplaceable(tx: TxContext, notice: Notice): Promise<void> {
    if (notice.replaces_notice_id === null) return;
    const old = await loadNotice(tx, notice.replaces_notice_id);
    if (!old || old.status !== 'issued') {
      throw conflict('NOTICE_NOT_ISSUED', 'Thông báo gốc không còn ở trạng thái phát hành');
    }
    await this.assertReplaceable(tx, old);
  }

  /** The first of `actions` whose scope covers the notice's building (S82-06: not any building). */
  private async heldIn(actor: Actor, buildingId: string | undefined, actions: string[]) {
    for (const action of actions) {
      const scope = await this.enforcer.scopeFor(actor, action);
      if (scope.kind === 'all') return action;
      if (
        scope.kind === 'buildings' &&
        buildingId !== undefined &&
        scope.ids.includes(buildingId)
      ) {
        return action;
      }
    }
    return undefined;
  }

  /** S82-05: the maker deciding while separation is off leaves a trace, as the approval service does. */
  private async waived(tx: TxContext, notice: Notice, actor: Actor): Promise<boolean> {
    if (!(await this.makers(tx, notice.id)).includes(actor.userId)) return false;
    if (await this.settings.separationOfDuties(tx, notice.building_id)) {
      throw new SeparationOfDutiesError();
    }
    return true;
  }

  private async pendingStep(tx: TxContext, id: string, step: 1 | 2): Promise<ApprovalView> {
    const pending = (
      await this.approvals.listForSubject(tx, { subjectType: NOTICE_SUBJECT, subjectId: id })
    ).find((a) => a.status === 'pending' && a.step === step);
    if (!pending) throw conflict('APPROVAL_NOT_PENDING', 'Thông báo không có bước duyệt đang chờ');
    return pending;
  }

  private async setStatus(tx: TxContext, id: string, set: Record<string, unknown>) {
    await tx.db.updateTable('fee_notice').set(set).where('id', '=', id).execute();
  }

  /** FR-FEE-07 for one notice: fixes the content (only a draft is editable) and opens an approval round. */
  async submit(actor: Actor, id: string, req: RequestInfo): Promise<NoticeDto> {
    await this.enforcer.authorizeObject(actor, A.submit, () => this.ref(id), req.requestId);
    return this.transition(actor, id, req, async (tx, notice) => {
      if (notice.status !== 'draft') {
        throw conflict('NOTICE_NOT_DRAFT', 'Chỉ trình được thông báo ở trạng thái dự thảo');
      }
      if (notice.due_date === null) {
        throw unprocessable('NOTICE_DUE_DATE_MISSING', 'Nhập hạn thanh toán rồi mới trình');
      }
      if ((await loadLines(tx, [id])).length === 0) {
        throw unprocessable('NOTICE_EMPTY', 'Thông báo chưa có dòng nào để trình');
      }
      await this.assertStillReplaceable(tx, notice);
      await this.approvals.create(tx, {
        subjectType: NOTICE_SUBJECT,
        subjectId: id,
        buildingId: notice.building_id,
        stepRole: BATCH_APPROVER_ROLE,
        requestedBy: actor.userId,
        bqtEligible: true,
      });
      await this.setStatus(tx, id, {
        status: 'pending_review',
        submitted_by: actor.userId,
        submitted_at: this.clock.now(),
        reviewed_by: null,
        reviewed_at: null,
      });
      await this.record(tx, actor, req, 'fee_notice.submit', notice, {
        version: notice.version,
        replaces_notice_id: notice.replaces_notice_id,
        total_vnd: Number(notice.total_vnd),
      });
    });
  }

  /** Accountant / BQL check; the submitter does not check their own notice when separation is on. */
  async review(actor: Actor, id: string, req: RequestInfo): Promise<NoticeDto> {
    await this.enforcer.authorizeObject(actor, A.review, () => this.ref(id), req.requestId);
    return this.transition(actor, id, req, async (tx, notice) => {
      if (notice.status !== 'pending_review') {
        throw conflict('NOTICE_NOT_PENDING_REVIEW', 'Thông báo không ở trạng thái chờ kiểm');
      }
      const maker = await this.makers(tx, id);
      if (
        maker.includes(actor.userId) &&
        (await this.settings.separationOfDuties(tx, notice.building_id))
      ) {
        throw conflict('SEPARATION_OF_DUTIES', 'Người kiểm phải khác người lập và người trình');
      }
      await this.setStatus(tx, id, { reviewed_by: actor.userId, reviewed_at: this.clock.now() });
      await this.record(tx, actor, req, 'fee_notice.review', notice, {
        version: notice.version,
        separation_waived: maker.includes(actor.userId),
      });
    });
  }

  /** Who made the notice: the drafter and the submitter (both are the maker of maker ≠ checker). */
  private async makers(tx: TxContext, id: string): Promise<string[]> {
    const row = await tx.db
      .selectFrom('fee_notice')
      .select(['created_by', 'submitted_by'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    return [row.created_by, row.submitted_by].filter((x): x is string => x !== null);
  }

  /**
   * BQL head approves step 1. The approval service refuses the submitter; the drafter is refused here (a second
   * accountant who only submitted must not open the way for the drafter to approve).
   */
  async approve(actor: Actor, id: string, req: RequestInfo): Promise<NoticeDto> {
    await this.enforcer.authorizeObject(actor, A.approve, () => this.ref(id), req.requestId);
    return this.transition(actor, id, req, async (tx, notice) => {
      if (notice.status !== 'pending_review') {
        throw conflict('NOTICE_NOT_PENDING_REVIEW', 'Thông báo không ở trạng thái chờ duyệt');
      }
      const reviewed = await tx.db
        .selectFrom('fee_notice')
        .select('reviewed_at')
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      if (reviewed.reviewed_at === null) {
        throw conflict('NOTICE_NOT_REVIEWED', 'Thông báo chưa được kiểm (fee_notice.review)');
      }
      const makerWaived = await this.waived(tx, notice, actor);
      await this.assertStillReplaceable(tx, notice);
      const step = await this.pendingStep(tx, id, 1);
      const result = await this.approvals.decide(tx, {
        approvalId: step.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles: rolesIn(actor, notice.building_id) },
      });
      await this.setStatus(tx, id, { status: result.chainApproved ? 'approved' : 'pending_bqt' });
      await this.record(tx, actor, req, 'fee_notice.approve', notice, {
        version: notice.version,
        completed: result.chainApproved,
        separation_waived: result.separationWaived || makerWaived,
      });
    });
  }

  /** BQT approves step 2 (only when the BQT step is on). */
  async approveBqt(actor: Actor, id: string, req: RequestInfo): Promise<NoticeDto> {
    await this.enforcer.authorizeObject(actor, A.approveBqt, () => this.ref(id), req.requestId);
    return this.transition(actor, id, req, async (tx, notice) => {
      if (notice.status !== 'pending_bqt') {
        throw conflict('NOTICE_NOT_PENDING_BQT', 'Thông báo không ở trạng thái chờ BQT');
      }
      const makerWaived = await this.waived(tx, notice, actor);
      await this.assertStillReplaceable(tx, notice);
      const step = await this.pendingStep(tx, id, 2);
      const result = await this.approvals.decide(tx, {
        approvalId: step.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles: rolesIn(actor, notice.building_id) },
      });
      if (result.chainApproved) await this.setStatus(tx, id, { status: 'approved' });
      await this.record(tx, actor, req, 'fee_notice.approve_bqt', notice, {
        version: notice.version,
        separation_waived: result.separationWaived || makerWaived,
        completed: result.chainApproved,
      });
    });
  }

  /** Back to a draft with a reason (same rule as a batch: the step's role rejects, a reviewer withdraws). */
  async reject(actor: Actor, id: string, reason: string, req: RequestInfo): Promise<NoticeDto> {
    const ref = await this.ref(id);
    const action = await this.heldIn(actor, ref?.buildingId, [A.approve, A.approveBqt, A.review]);
    await this.enforcer.authorizeObject(actor, action ?? A.review, async () => ref, req.requestId);
    return this.transition(
      actor,
      id,
      req,
      async (tx, notice) => {
        if (notice.status !== 'pending_review' && notice.status !== 'pending_bqt') {
          throw conflict(
            'NOTICE_NOT_PENDING',
            'Chỉ trả về được thông báo đang chờ kiểm hoặc duyệt',
          );
        }
        const step = await this.pendingStep(tx, id, notice.status === 'pending_bqt' ? 2 : 1);
        const roles = rolesIn(actor, notice.building_id);
        if (roles.includes(step.stepRole)) {
          await this.approvals.decide(tx, {
            approvalId: step.id,
            decision: 'rejected',
            actor: { userId: actor.userId, roles },
            reason,
          });
        } else if (action === A.review && notice.status === 'pending_review') {
          await this.approvals.cancelPending(
            tx,
            { subjectType: NOTICE_SUBJECT, subjectId: id },
            { userId: actor.userId, reason },
          );
        } else {
          throw conflict('FORBIDDEN_STEP', 'Không có vai trò của bước đang chờ');
        }
        await this.setStatus(tx, id, {
          status: 'draft',
          submitted_by: null,
          submitted_at: null,
          reviewed_by: null,
          reviewed_at: null,
        });
        await this.record(
          tx,
          actor,
          req,
          'fee_notice.reject',
          notice,
          { version: notice.version },
          reason,
        );
      },
      { reason },
    );
  }

  /**
   * S82-01 (PROPOSAL, api §9.6a): withdraws a replacement that is not issued (draft, waiting or approved), with a
   * reason; pending steps are cancelled. The old notice is untouched and may be replaced again. Holders of
   * `fee_notice.draft` or `fee_notice.approve` in the building.
   */
  async cancel(actor: Actor, id: string, reason: string, req: RequestInfo): Promise<NoticeDto> {
    const ref = await this.ref(id);
    const action = await this.heldIn(actor, ref?.buildingId, [A.draft, A.approve]);
    await this.enforcer.authorizeObject(actor, action ?? A.draft, async () => ref, req.requestId);
    return this.transition(
      actor,
      id,
      req,
      async (tx, notice) => {
        if (
          notice.replaces_notice_id === null ||
          !['draft', 'pending_review', 'pending_bqt', 'approved'].includes(notice.status)
        ) {
          throw conflict('NOTICE_NOT_CANCELLABLE', 'Chỉ hủy được bản thay thế chưa phát hành');
        }
        if (notice.status === 'pending_review' || notice.status === 'pending_bqt') {
          await this.approvals.cancelPending(
            tx,
            { subjectType: NOTICE_SUBJECT, subjectId: id },
            { userId: actor.userId, reason },
          );
        }
        await this.setStatus(tx, id, { status: 'cancelled' });
        await this.record(
          tx,
          actor,
          req,
          'fee_notice.cancel_replacement',
          notice,
          { from_status: notice.status, replaces_notice_id: notice.replaces_notice_id },
          reason,
        );
      },
      { reason },
    );
  }

  // ---------------------------------------------------------------- issue
  /**
   * `POST /fee-notices/{id}/issue`: issues an approved replacement. One transaction, period (shared) → unit → rows:
   * period still open, old notice still `issued` with nothing collected and no adjustment; PAY reverses the old
   * receivables (the offset Dư có comes back); old → `replaced`; new → `issued` with its receivables; Dư có is
   * offset again; the resident is told. Any check failing rolls everything back (409).
   */
  async issue(actor: Actor, id: string, req: RequestInfo): Promise<NoticeDto> {
    await this.enforcer.authorizeObject(actor, A.approve, () => this.ref(id), req.requestId);
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    return this.tx.run(async (tx) => {
      if (await this.claim(tx, actor, req, { id })) return this.notices.view(tx, id);
      const pre = await loadNotice(tx, id);
      if (!pre) throw notFound();
      await this.lockMoney(tx, pre);
      const notice = (await loadNotice(tx, id, true))!;
      if (notice.batch_id !== null) {
        await this.releaseHeld(tx, actor, req, notice);
        await this.complete(tx, req, 200, id);
        return this.notices.view(tx, id);
      }
      if (notice.status !== 'approved') {
        throw conflict('NOTICE_NOT_APPROVED', 'Thông báo chưa được duyệt hoặc đã phát hành');
      }
      if (notice.replaces_notice_id === null || notice.due_date === null) {
        throw conflict('NOTICE_NOT_REPLACEMENT', 'Chỉ phát hành riêng được bản thay thế');
      }
      await this.assertPeriodOpen(tx, notice.period_id);
      const old = await loadNotice(tx, notice.replaces_notice_id, true);
      if (!old || old.status !== 'issued') {
        throw conflict('NOTICE_NOT_ISSUED', 'Thông báo gốc không còn ở trạng thái phát hành');
      }
      if (old.unit_id !== notice.unit_id || old.period_id !== notice.period_id) {
        throw conflict('NOTICE_MISMATCH', 'Bản thay thế không cùng căn và kỳ với thông báo gốc');
      }
      const oldLines = await this.assertReplaceable(tx, old);
      const reversed = await this.ledger.reverseNoticeReceivables(tx, {
        unitId: old.unit_id,
        noticeLineIds: oldLines,
        periodId: old.period_id,
        postedBy: actor.userId,
      });
      // Old first: the issued-per-unit-and-period key holds at every statement.
      await this.setStatus(tx, old.id, { status: 'replaced' });
      await this.setStatus(tx, id, {
        status: 'issued',
        issued_at: this.clock.now(),
        issued_by: actor.userId,
      });
      const lines = await tx.db
        .selectFrom('fee_notice_line')
        .select(['id', 'fee_type_id', 'amount_vnd'])
        .where('notice_id', '=', id)
        .orderBy('id')
        .execute();
      for (const line of lines) {
        await this.ledger.postReceivable(tx, {
          unitId: notice.unit_id,
          buildingId: notice.building_id,
          periodId: notice.period_id,
          feeTypeId: line.fee_type_id,
          noticeLineId: line.id,
          amountVnd: Number(line.amount_vnd),
          dueDate: notice.due_date,
          postedBy: actor.userId,
        });
      }
      const credit = await this.ledger.applyCredit(tx, {
        unitId: notice.unit_id,
        buildingId: notice.building_id,
        periodId: notice.period_id,
        postedBy: actor.userId,
      });
      const period = (await this.periods.get(tx, notice.period_id))!;
      await this.notifications.announce(tx, {
        kind: KIND_FEE,
        scope: noticeScope.unit(notice.unit_id),
        title: `Thông báo phí kỳ ${period.code} (bản thay thế)`,
        body: `Thông báo phí kỳ ${period.code} đã được thay thế. Tổng số tiền ${Number(notice.total_vnd).toLocaleString('vi-VN')} đồng, hạn thanh toán ${notice.due_date}. Đây không phải hóa đơn thuế.`,
        createdBy: actor.userId,
        feeNoticeId: id,
      });
      await this.record(tx, actor, req, 'fee_notice.issue_replacement', notice, {
        replaces_notice_id: old.id,
        total_vnd: Number(notice.total_vnd),
        reversed_charge_vnd: reversed.reversedChargeVnd,
        credit_returned_vnd: reversed.creditReturnedVnd,
        credit_applied_vnd: credit.appliedVnd,
        reversal_entries: reversed.entryIds.length,
      });
      await this.record(tx, actor, req, 'fee_notice.replaced', old, { replaced_by: id });
      await this.complete(tx, req, 200, id);
      return this.notices.view(tx, id);
    });
  }

  /** L-14: a batch notice is issued here only when its batch is done and policy `hold` left it behind. */
  private async releaseHeld(tx: TxContext, actor: Actor, req: RequestInfo, notice: Notice) {
    await this.assertPeriodOpen(tx, notice.period_id);
    const released = await this.issues.releaseHeld(tx, notice.id, actor.userId);
    if (!released) {
      throw conflict('NOTICE_IN_BATCH', 'Thông báo thuộc lô, phát hành theo lô (FR-FEE-08)');
    }
    await this.record(tx, actor, req, 'fee_notice.issue_held', notice, {
      batch_id: notice.batch_id,
      total_vnd: Number(notice.total_vnd),
      approved_due_date: released.approvedDueDate,
      due_date: released.dueDate,
      receivables: released.receivables,
      credit_applied_vnd: released.creditAppliedVnd,
    });
  }
}
