import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { FileAttachPort } from '../../files';
import { AuditService, Clock, TxRunner, type TxContext } from '../../platform';
import { KIND_GENERAL, NotificationPort, noticeScope } from '../ntf';
import { ResidencyHistoryReader, UnitAreaReader, UnitCodeReader } from '../res';
import type {
  ClaimStatus,
  ConfirmClaimDto,
  ListClaimsQuery,
  PaymentClaimDto,
  PaymentClaimListDto,
  RejectClaimDto,
  SubmitClaimDto,
} from './claim.dto';
import { type HouseholdWindow, householdWindow } from './claim.visibility';
import {
  DEFAULT_LIMIT,
  ID,
  type RequestInfo,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  isRealDate,
  notFound,
  pgConstraint,
  unprocessable,
} from './pay.common';
import { PAYMENT_RECORD, PaymentService } from './payment.service';

const RECEIVABLE_READ_OWN = 'receivable.read_own';
/** A report older than this is not accepted: the statement line is hard to find and the resident should call. */
const MAX_AGE_DAYS = 90;
/** Open reports a unit may have at once: enough for a real household, not a way to flood the queue. */
const MAX_OPEN_PER_UNIT = 5;

interface UnitResource extends Resource {
  buildingId: string;
  unitId: string;
}

type ClaimRow = {
  id: string;
  unit_id: string;
  building_id: string;
  intent_id: string | null;
  amount_vnd: string;
  transferred_on: string;
  bank_reference: string | null;
  note: string | null;
  evidence_file_id: string;
  status: string;
  decision_note: string | null;
  decided_at: Date | null;
  txn_id: string | null;
  created_by: string;
  created_at: Date;
  intent_code: string | null;
  intent_status: string | null;
  receipt_no: string | null;
  receipt_amount_vnd: string | null;
};

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * P0-5 (audit-gvhd-0612 §3 rows 18–19, D-171): "Tôi đã chuyển khoản" with proof, and the accountant's queue.
 * A report books nothing. Confirming it runs the normal manual receipt (`PaymentService.record`: Idempotency-Key,
 * duplicate warning FR-PAY-06, booking period, FR-PAY-02 allocation, audit) with this report locked inside the same
 * transaction, so a report is booked at most once and the ledger path is the one every receipt takes.
 */
@Injectable()
export class ClaimService {
  private readonly log = new Logger('PayClaim');

  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly payments: PaymentService,
    private readonly units: UnitAreaReader,
    private readonly codes: UnitCodeReader,
    private readonly files: FileAttachPort,
    private readonly notify: NotificationPort,
    private readonly residencies: ResidencyHistoryReader,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  private async ownUnit(actor: Actor, unitId: string, requestId?: string): Promise<UnitResource> {
    return this.enforcer.authorizeObject(
      actor,
      RECEIVABLE_READ_OWN,
      async (): Promise<UnitResource | undefined> => {
        if (!ID.test(unitId)) return undefined;
        const unit = await this.tx.run((tx) => this.units.get(tx, unitId));
        return unit
          ? {
              type: 'payment_unit',
              id: unit.unitId,
              unitId: unit.unitId,
              buildingId: unit.buildingId,
            }
          : undefined;
      },
      requestId,
    );
  }

  private baseQuery(tx: TxContext) {
    return tx.db
      .selectFrom('payment_claim as c')
      .leftJoin('payment_intent as i', 'i.id', 'c.intent_id')
      .leftJoin('payment_txn as t', 't.id', 'c.txn_id')
      .select([
        'c.id',
        'c.unit_id',
        'c.building_id',
        'c.intent_id',
        'c.amount_vnd',
        dateText('c.transferred_on').as('transferred_on'),
        'c.bank_reference',
        'c.note',
        'c.evidence_file_id',
        'c.status',
        'c.decision_note',
        'c.decided_at',
        'c.txn_id',
        'c.created_by',
        'c.created_at',
        'i.code as intent_code',
        'i.status as intent_status',
        't.receipt_no',
        't.amount_vnd as receipt_amount_vnd',
      ]);
  }

  private async views(tx: TxContext, rows: ClaimRow[]): Promise<PaymentClaimDto[]> {
    const codes = await this.codes.codesOf(tx, [...new Set(rows.map((r) => String(r.unit_id)))]);
    return rows.map((r) => ({
      id: String(r.id),
      unit_id: String(r.unit_id),
      unit_code: codes.get(String(r.unit_id)) ?? String(r.unit_id),
      building_id: String(r.building_id),
      intent_id: r.intent_id === null ? null : String(r.intent_id),
      intent_code: r.intent_code,
      intent_paid: r.intent_status === 'paid' && r.status === 'submitted',
      amount_vnd: Number(r.amount_vnd),
      transferred_on: r.transferred_on,
      bank_reference: r.bank_reference,
      note: r.note,
      evidence_file_id: String(r.evidence_file_id),
      status: r.status as ClaimStatus,
      decision_note: r.decision_note,
      decided_at: r.decided_at === null ? null : r.decided_at.toISOString(),
      txn_id: r.txn_id === null ? null : String(r.txn_id),
      receipt_no: r.receipt_no,
      receipt_amount_vnd: r.receipt_amount_vnd === null ? null : Number(r.receipt_amount_vnd),
      created_at: r.created_at.toISOString(),
    }));
  }

  private async one(tx: TxContext, id: string): Promise<PaymentClaimDto> {
    const row = (await this.baseQuery(tx)
      .where('c.id', '=', id)
      .executeTakeFirstOrThrow()) as ClaimRow;
    return (await this.views(tx, [row]))[0] as PaymentClaimDto;
  }

  // --- Resident

  async submit(
    actor: Actor,
    unitId: string,
    input: SubmitClaimDto,
    requestId?: string,
  ): Promise<PaymentClaimDto> {
    const unit = await this.ownUnit(actor, unitId, requestId);
    const today = this.clock.today();
    if (!isRealDate(input.transferred_on)) {
      throw unprocessable('INVALID_DATE', 'Ngày chuyển khoản không hợp lệ', 'transferred_on');
    }
    if (input.transferred_on > today) {
      throw unprocessable('DATE_IN_FUTURE', 'Ngày chuyển khoản ở tương lai', 'transferred_on');
    }
    if (input.transferred_on < addDays(today, -MAX_AGE_DAYS)) {
      throw unprocessable(
        'DATE_TOO_OLD',
        `Chỉ báo các khoản chuyển trong ${MAX_AGE_DAYS} ngày gần đây; khoản cũ hơn vui lòng liên hệ Kế toán`,
        'transferred_on',
      );
    }
    const id = await this.tx
      .run(async (tx) => {
        // One report at a time per unit (two tabs, a double click): the count below is read under this lock.
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`pay.claim:${unit.unitId}`}, 0))`.execute(
          tx.db,
        );
        const open = await tx.db
          .selectFrom('payment_claim')
          .select(sql<string>`count(*)`.as('n'))
          .where('unit_id', '=', unit.unitId)
          .where('status', '=', 'submitted')
          .executeTakeFirstOrThrow();
        if (Number(open.n) >= MAX_OPEN_PER_UNIT) {
          throw conflict(
            'TOO_MANY_OPEN_CLAIMS',
            `Căn đang có ${MAX_OPEN_PER_UNIT} báo chuyển khoản chờ xác nhận; vui lòng chờ Kế toán xử lý`,
          );
        }
        let intentId: string | null = null;
        if (input.intent_id !== undefined) {
          const intent = await tx.db
            .selectFrom('payment_intent')
            .select(['id', 'unit_id', 'status', 'marked_sent_at'])
            .where('id', '=', input.intent_id)
            .forUpdate()
            .executeTakeFirst();
          if (!intent || String(intent.unit_id) !== unit.unitId) {
            throw unprocessable(
              'INTENT_NOT_FOUND',
              'Không tìm thấy mã chuyển khoản của căn',
              'intent_id',
            );
          }
          if (intent.status === 'paid') {
            throw conflict('INTENT_ALREADY_PAID', 'Khoản chuyển theo mã này đã được ghi thu');
          }
          if (intent.status === 'superseded') {
            throw conflict(
              'INTENT_SUPERSEDED',
              'Mã chuyển khoản này đã được thay bằng mã mới; hãy báo theo mã đang dùng hoặc liên hệ Kế toán',
            );
          }
          intentId = String(intent.id);
          if (intent.status === 'pending' && intent.marked_sent_at === null) {
            await tx.db
              .updateTable('payment_intent')
              .set({ marked_sent_at: this.clock.now() })
              .where('id', '=', intentId)
              .execute();
          }
        }
        await this.files.claim(tx, {
          fileId: input.evidence_file_id,
          callerId: actor.userId,
          purpose: 'evidence',
          buildingId: unit.buildingId,
        });
        const row = await tx.db
          .insertInto('payment_claim')
          .values({
            unit_id: unit.unitId,
            building_id: unit.buildingId,
            intent_id: intentId,
            amount_vnd: input.amount_vnd,
            transferred_on: input.transferred_on,
            bank_reference: input.bank_reference || null,
            note: input.note || null,
            evidence_file_id: input.evidence_file_id,
            created_by: actor.userId,
            created_at: this.clock.now(),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'payment_claim.submit',
          objectType: 'payment_claim',
          objectId: String(row.id),
          buildingId: unit.buildingId,
          after: {
            unit_id: unit.unitId,
            intent_id: intentId,
            amount_vnd: input.amount_vnd,
            transferred_on: input.transferred_on,
          },
          correlationId: requestId,
        });
        return String(row.id);
      })
      .catch((err: unknown) => {
        const c = pgConstraint(err);
        if (c === 'payment_claim_open_intent_key') {
          throw conflict('CLAIM_ALREADY_OPEN', 'Mã chuyển khoản này đã có báo đang chờ xác nhận');
        }
        if (c === 'payment_claim_evidence_key') {
          throw unprocessable('EVIDENCE_IN_USE', 'Tệp minh chứng đã được dùng', 'evidence_file_id');
        }
        throw err;
      });
    return this.tx.run((tx) => this.one(tx, id));
  }

  async listOwn(
    actor: Actor,
    unitId: string,
    query: { cursor?: string; limit?: number },
    requestId?: string,
  ): Promise<PaymentClaimListDto> {
    const unit = await this.ownUnit(actor, unitId, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      const w = await householdWindow(this.residencies, tx, actor, unit.unitId, this.clock.today());
      let q = this.baseQuery(tx)
        .where('c.unit_id', '=', unit.unitId)
        .where(this.visibleTo(w))
        .orderBy('c.id', 'desc')
        .limit(limit + 1);
      if (after !== undefined) q = q.where('c.id', '<', after);
      const rows = (await q.execute()) as ClaimRow[];
      const page = rows.slice(0, limit);
      const open = await tx.db
        .selectFrom('payment_claim')
        .select(sql<string>`count(*)`.as('n'))
        .where('unit_id', '=', unit.unitId)
        .where('status', '=', 'submitted')
        .where(this.visibleTo(w, ''))
        .executeTakeFirstOrThrow();
      return {
        items: await this.views(tx, page),
        next_cursor: rows.length > limit ? encodeCursor(String(page[page.length - 1]?.id)) : null,
        submitted_total: Number(open.n),
      };
    });
  }

  /** Reports a resident may see: own, or sent since their current relation with the unit began (review M2). */
  private visibleTo(w: HouseholdWindow, alias = 'c.') {
    // `created_at >= NULL` is never true, so without a current relation only the caller's own reports remain.
    return sql<boolean>`(${sql.ref(`${alias}created_by`)} = ${w.userId} or ${sql.ref(`${alias}created_at`)} >= ${w.since})`;
  }

  // --- Accountant / treasurer (payment.record in the building)

  async list(
    actor: Actor,
    query: ListClaimsQuery,
    requestId?: string,
  ): Promise<PaymentClaimListDto> {
    await this.enforcer.authorizeAction(actor, PAYMENT_RECORD, requestId);
    const scope = await this.enforcer.scopeFor(actor, PAYMENT_RECORD);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const status = query.status ?? 'submitted';
    let buildings: string[] | 'all';
    if (scope.kind === 'all') buildings = query.building_id ? [query.building_id] : 'all';
    else if (scope.kind === 'buildings') {
      buildings = query.building_id
        ? scope.ids.includes(query.building_id)
          ? [query.building_id]
          : []
        : [...scope.ids];
    } else buildings = [];
    return this.tx.run(async (tx) => {
      let unitIds: string[] | undefined;
      if (query.unit_code) {
        if (buildings === 'all') {
          throw unprocessable('BUILDING_REQUIRED', 'Chọn tòa khi lọc theo mã căn', 'building_id');
        }
        unitIds = [];
        for (const b of buildings) {
          const found = await this.codes.findByCodes(tx, b, [query.unit_code.toUpperCase()]);
          unitIds.push(...found.values());
        }
      }
      let q = this.baseQuery(tx)
        .orderBy('c.id', 'desc')
        .limit(limit + 1);
      let countQ = tx.db
        .selectFrom('payment_claim')
        .select(sql<string>`count(*)`.as('n'))
        .where('status', '=', 'submitted');
      if (status !== 'all') q = q.where('c.status', '=', status);
      if (buildings !== 'all') {
        const ids = buildings.length ? buildings : ['0'];
        q = q.where('c.building_id', 'in', ids);
        countQ = countQ.where('building_id', 'in', ids);
      }
      if (unitIds !== undefined) q = q.where('c.unit_id', 'in', unitIds.length ? unitIds : ['0']);
      if (after !== undefined) q = q.where('c.id', '<', after);
      const rows = (await q.execute()) as ClaimRow[];
      const page = rows.slice(0, limit);
      return {
        items: await this.views(tx, page),
        next_cursor: rows.length > limit ? encodeCursor(String(page[page.length - 1]?.id)) : null,
        submitted_total: Number((await countQ.executeTakeFirstOrThrow()).n),
      };
    });
  }

  /** The claim's building and unit, checked against `payment.record` there: another building answers 404. */
  private async staffClaim(
    actor: Actor,
    id: string,
    requestId?: string,
  ): Promise<{ unitId: string; buildingId: string }> {
    const found = await this.enforcer.authorizeObject(
      actor,
      PAYMENT_RECORD,
      async (): Promise<UnitResource | undefined> => {
        if (!ID.test(id)) return undefined;
        const row = await this.tx.run((tx) =>
          tx.db
            .selectFrom('payment_claim')
            .select(['unit_id', 'building_id'])
            .where('id', '=', id)
            .executeTakeFirst(),
        );
        return row
          ? {
              type: 'payment_claim',
              id,
              unitId: String(row.unit_id),
              buildingId: String(row.building_id),
            }
          : undefined;
      },
      requestId,
    );
    return { unitId: found.unitId, buildingId: found.buildingId };
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<PaymentClaimDto> {
    await this.staffClaim(actor, id, requestId);
    return this.tx.run((tx) => this.one(tx, id));
  }

  /**
   * Books the reported transfer as a normal receipt (method bank_transfer) and closes the report, in one
   * transaction. Lock order as the gateway match (data-model §6): claim → intent → period (shared) → unit.
   */
  async confirm(
    actor: Actor,
    id: string,
    input: ConfirmClaimDto,
    req: RequestInfo,
  ): Promise<PaymentClaimDto> {
    const { unitId } = await this.staffClaim(actor, id, req.requestId);
    const claim = await this.tx.run((tx) =>
      tx.db
        .selectFrom('payment_claim')
        .select([
          'amount_vnd',
          dateText('transferred_on').as('transferred_on'),
          'bank_reference',
          'status',
        ])
        .where('id', '=', id)
        .executeTakeFirstOrThrow(),
    );
    // No status check here: a retry with the same Idempotency-Key must replay; `before` decides under the lock.
    const amount = input.amount_vnd ?? Number(claim.amount_vnd);
    const note = input.note || null;
    if (amount !== Number(claim.amount_vnd) && note === null) {
      throw unprocessable(
        'NOTE_REQUIRED',
        'Ghi chú lý do khi số tiền ghi thu khác số cư dân báo',
        'note',
      );
    }
    let booked: { intentCode: string | null } = { intentCode: null };
    await this.payments.record(
      actor,
      {
        unit_id: unitId,
        amount_vnd: amount,
        method: 'bank_transfer',
        reference_no: input.reference_no || claim.bank_reference || `BAOCK-${id}`,
        received_date: input.received_date ?? claim.transferred_on,
        confirm_duplicate: input.confirm_duplicate,
        duplicate_reason: input.duplicate_reason,
      },
      req,
      {
        notify: false,
        before: async (tx) => {
          const row = await tx.db
            .selectFrom('payment_claim')
            .select(['status', 'intent_id', 'unit_id'])
            .where('id', '=', id)
            .forUpdate()
            .executeTakeFirstOrThrow();
          if (row.status !== 'submitted') {
            throw conflict('CLAIM_NOT_OPEN', 'Báo chuyển khoản này đã được xử lý');
          }
          if (String(row.unit_id) !== unitId) throw notFound();
          if (row.intent_id !== null) {
            const intent = await tx.db
              .selectFrom('payment_intent')
              .select(['status', 'code'])
              .where('id', '=', row.intent_id)
              .forUpdate()
              .executeTakeFirstOrThrow();
            // Booked by the bank webhook in the meantime: confirming would take the money twice.
            if (intent.status === 'paid') {
              throw conflict(
                'INTENT_ALREADY_PAID',
                'Khoản chuyển theo mã QR này đã được ghi thu tự động; hãy từ chối báo này với lý do "đã ghi thu"',
              );
            }
            // The bank's own event for this code still waits in the exception queue (underpaid, expired…): booking
            // the report too would take the same money twice. Only with an explicit duplicate confirmation.
            const pending = await tx.db
              .selectFrom('provider_event')
              .select('id')
              .where('code', '=', intent.code)
              .where('status', 'in', ['received', 'exception'])
              .executeTakeFirst();
            if (
              pending &&
              !(input.confirm_duplicate === true && (input.duplicate_reason ?? '') !== '')
            ) {
              throw conflict(
                'GATEWAY_EVENT_OPEN',
                'Ngân hàng đã báo một giao dịch theo mã QR này đang nằm trong hàng ngoại lệ',
                `Xử lý giao dịch ngoại lệ #${String(pending.id)} trước, hoặc gửi lại với confirm_duplicate và lý do nếu đúng là hai lần chuyển.`,
              );
            }
            booked = { intentCode: intent.code };
          }
        },
        after: async (tx, txnId) => {
          const now = this.clock.now();
          const row = await tx.db
            .updateTable('payment_claim')
            .set({
              status: 'confirmed',
              txn_id: txnId,
              decided_by: actor.userId,
              decided_at: now,
              decision_note: note,
            })
            .where('id', '=', id)
            .returning(['intent_id', 'building_id'])
            .executeTakeFirstOrThrow();
          // The QR code is settled by this receipt: a late webhook for it goes to the exception queue as DUPLICATE.
          if (row.intent_id !== null) {
            await tx.db
              .updateTable('payment_intent')
              .set({ status: 'paid', paid_txn_id: txnId, paid_at: now })
              .where('id', '=', row.intent_id)
              .where('status', '=', 'pending')
              .where('amount_vnd', '=', String(amount))
              .execute();
          }
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'payment_claim.confirm',
            objectType: 'payment_claim',
            objectId: id,
            buildingId: String(row.building_id),
            after: {
              txn_id: txnId,
              amount_vnd: amount,
              reported_amount_vnd: Number(claim.amount_vnd),
            },
            reason: note ?? undefined,
            correlationId: req.requestId,
          });
          await this.tell(
            tx,
            unitId,
            actor.userId,
            'Đã xác nhận chuyển khoản',
            `Kế toán đã xác nhận khoản chuyển ${vnd(amount)} ngày ${claim.transferred_on}` +
              (booked.intentCode ? ` (mã ${booked.intentCode})` : '') +
              ' và ghi biên nhận. Bạn có thể xem trong mục Phí và công nợ.',
          );
        },
      },
    );
    return this.tx.run((tx) => this.one(tx, id));
  }

  async reject(
    actor: Actor,
    id: string,
    input: RejectClaimDto,
    requestId?: string,
  ): Promise<PaymentClaimDto> {
    const reason = input.reason.trim();
    if (reason === '') throw unprocessable('REASON_REQUIRED', 'Cần lý do từ chối', 'reason');
    const { unitId } = await this.staffClaim(actor, id, requestId);
    return this.tx.run(async (tx) => {
      const row = await tx.db
        .updateTable('payment_claim')
        .set({
          status: 'rejected',
          decision_note: reason,
          decided_by: actor.userId,
          decided_at: this.clock.now(),
        })
        .where('id', '=', id)
        .where('status', '=', 'submitted')
        .returning(['building_id', 'amount_vnd', dateText('transferred_on').as('transferred_on')])
        .executeTakeFirst();
      if (!row) throw conflict('CLAIM_NOT_OPEN', 'Báo chuyển khoản này đã được xử lý');
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'payment_claim.reject',
        objectType: 'payment_claim',
        objectId: id,
        buildingId: String(row.building_id),
        reason,
        correlationId: requestId,
      });
      await this.tell(
        tx,
        unitId,
        actor.userId,
        'Báo chuyển khoản chưa được xác nhận',
        `Khoản báo chuyển ${vnd(Number(row.amount_vnd))} ngày ${row.transferred_on} chưa được xác nhận. ` +
          `Lý do: ${reason}. Bạn có thể gửi lại kèm minh chứng đúng.`,
      );
      return this.one(tx, id);
    });
  }

  /** The notice to the unit is a courtesy: its failure is undone to a savepoint and logged (as FR-PAY-21). */
  private async tell(
    tx: TxContext,
    unitId: string,
    actorUserId: string,
    title: string,
    body: string,
  ): Promise<void> {
    await sql`SAVEPOINT claim_notify`.execute(tx.db);
    try {
      await this.notify.announce(tx, {
        kind: KIND_GENERAL,
        scope: noticeScope.unit(unitId),
        title,
        body,
        createdBy: actorUserId,
        validUntil: new Date(this.clock.now().getTime() + 30 * 86_400_000),
      });
      await sql`RELEASE SAVEPOINT claim_notify`.execute(tx.db);
    } catch (err) {
      await sql`ROLLBACK TO SAVEPOINT claim_notify`.execute(tx.db);
      this.log.warn(`claim notice not sent: ${err instanceof Error ? err.name : 'error'}`);
    }
  }
}
