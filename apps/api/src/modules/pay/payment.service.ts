import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import {
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { KIND_GENERAL, NotificationPort, noticeScope } from '../ntf';
import { UnitAreaReader } from '../res';
import { BookingLock } from './booking-lock';
import { LedgerService } from './ledger.service';
import {
  type RequestInfo,
  badField,
  conflict,
  dateText,
  isRealDate,
  notFound,
  pgConstraint,
  unprocessable,
  ID,
} from './pay.common';
import type { PaymentDto, ReceiptDto, RecordPaymentDto } from './payment.dto';

export const PAYMENT_RECORD = 'payment.record';

/**
 * Extra steps of a receipt that comes from a statement line (FR-PAY-07), run in the same transaction:
 * `before` locks and checks the line, `after` marks it confirmed.
 */
export interface RecordLink {
  statementLineId?: string;
  /** `false` when the caller already tells the unit (a transfer claim says so itself). */
  notify?: boolean;
  before?: (tx: TxContext) => Promise<void>;
  after?: (tx: TxContext, txnId: string) => Promise<void>;
}

/** The building a payment belongs to, as the Policy needs it. */
interface PaymentScope extends Resource {
  buildingId: string;
}

const normReference = (ref: string) => ref.trim().toLowerCase();

/** Duplicate fingerprint (FR-PAY-06): unit, amount, reference and received date. A warning aid, never a unique key. */
export function dupFingerprint(
  unitId: string | null,
  amountVnd: number,
  reference: string,
  receivedDate: string,
): string {
  return createHash('sha256')
    .update(`${unitId ?? '-'}|${amountVnd}|${normReference(reference)}|${receivedDate}`)
    .digest('hex');
}

export type TxnRow = {
  id: string;
  receipt_no: string;
  unit_id: string | null;
  building_id: string;
  amount_vnd: string;
  method: string;
  reference_no: string;
  received_date: string;
  payer_name: string | null;
  recorded_by: string;
  recorded_at: Date;
};

export const TXN_COLUMNS = [
  'id',
  'receipt_no',
  'unit_id',
  'building_id',
  'amount_vnd',
  'method',
  'reference_no',
  'payer_name',
  'recorded_by',
  'recorded_at',
] as const;

/**
 * Recording a receipt (FR-PAY-01…06, 08; seq-03). One transaction does everything: claim the Idempotency-Key,
 * take the money lock of the unit, re-read for a business duplicate under that lock, insert `payment_txn`, book
 * the oldest-first allocation and the Dư có part, audit, store the response. Any failure rolls all of it back
 * (NFR-05). A transaction without a unit is only stored (INV-8): no ledger line until it is assigned (S07-2).
 */
@Injectable()
export class PaymentService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly ledger: LedgerService,
    private readonly units: UnitAreaReader,
    private readonly booking: BookingLock,
    private readonly clock: Clock,
    private readonly notify: NotificationPort,
  ) {}

  private readonly log = new Logger(PaymentService.name);

  /** Resolves the building (and unit) of a request and checks `payment.record` on it. */
  private async scopeOf(
    actor: Actor,
    input: { unit_id?: string; building_id?: string },
    requestId?: string,
  ): Promise<PaymentScope> {
    return this.enforcer.authorizeObject(
      actor,
      PAYMENT_RECORD,
      async (): Promise<PaymentScope | undefined> => {
        if (input.unit_id !== undefined) {
          const unit = await this.tx.run((tx) => this.units.get(tx, input.unit_id as string));
          if (!unit) return undefined;
          if (input.building_id !== undefined && input.building_id !== unit.buildingId) {
            throw unprocessable(
              'UNIT_BUILDING_MISMATCH',
              'Căn không thuộc tòa đã nêu',
              'building_id',
            );
          }
          return { type: 'payment', buildingId: unit.buildingId, unitId: unit.unitId };
        }
        if (input.building_id === undefined) throw badField('building_id', 'required');
        return { type: 'payment', buildingId: input.building_id };
      },
      requestId,
    );
  }

  async record(
    actor: Actor,
    input: RecordPaymentDto,
    req: RequestInfo,
    link?: RecordLink,
  ): Promise<PaymentDto> {
    if (req.idempotencyKey === undefined) {
      throw badField('Idempotency-Key', 'required');
    }
    const reference = (input.reference_no ?? '').trim();
    if (reference === '') {
      throw unprocessable('REFERENCE_REQUIRED', 'Cần chứng từ/tham chiếu', 'reference_no');
    }
    if (!isRealDate(input.received_date)) throw badField('received_date', 'invalid');
    if (input.received_date > this.clock.today()) {
      throw unprocessable('DATE_IN_FUTURE', 'Ngày nhận tiền ở tương lai', 'received_date');
    }
    const scope = await this.scopeOf(actor, input, req.requestId);
    const unitId = scope.unitId ?? null;
    const key = req.idempotencyKey;
    const bound = {
      unit_id: input.unit_id ?? null,
      building_id: input.building_id ?? null,
      amount_vnd: input.amount_vnd,
      method: input.method,
      reference_no: reference,
      received_date: input.received_date,
      payer_name: input.payer_name ?? null,
      confirm_duplicate: input.confirm_duplicate ?? false,
      duplicate_reason: input.duplicate_reason ?? null,
    };
    try {
      return await this.tx.run(async (tx) => {
        const claim = await this.idempotency.claim(tx, {
          key,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash(bound),
        });
        if (claim.kind === 'replay') return claim.body as PaymentDto;
        await link?.before?.(tx);

        // The booking period first (FR-PAY-14/18: earliest open period from today's, locked shared, order period →
        // unit); an unidentified receipt books nothing yet.
        let periodId: string | null = null;
        if (unitId !== null) {
          periodId = (await this.booking.forToday(tx, scope.buildingId, this.clock.today())).id;
        }
        // Business duplicate (FR-PAY-06), read again under the lock (SQ-RV-03): unit lock when the unit is known,
        // a building-wide lock for the unidentified set.
        if (unitId !== null) await this.ledger.lockUnits(tx, [unitId]);
        else {
          await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`pay.dup:${scope.buildingId}`}, 0))`.execute(
            tx.db,
          );
        }
        const fingerprint = dupFingerprint(
          unitId,
          input.amount_vnd,
          reference,
          input.received_date,
        );
        const dup = await tx.db
          .selectFrom('payment_txn')
          .select(['receipt_no', dateText('received_date').as('received')])
          .where('kind', '=', 'receipt')
          .where('building_id', '=', scope.buildingId)
          .where((eb) =>
            eb.or([
              eb('dup_fingerprint', '=', fingerprint),
              eb(sql`lower(btrim(reference_no))`, '=', normReference(reference)),
            ]),
          )
          .orderBy('id')
          .limit(1)
          .executeTakeFirst();
        let confirmedBy: string | null = null;
        if (dup) {
          if (input.confirm_duplicate !== true) {
            throw conflict(
              'PAYMENT_DUPLICATE_WARNING',
              'Có thể trùng với giao dịch đã ghi',
              `Trùng với biên nhận ${dup.receipt_no} (ngày ${dup.received}). Gửi lại với khóa mới, confirm_duplicate và lý do nếu đúng là thu thêm.`,
            );
          }
          if ((input.duplicate_reason ?? '') === '') {
            throw unprocessable(
              'DUPLICATE_REASON_REQUIRED',
              'Cần lý do khi ghi dù cảnh báo trùng',
              'duplicate_reason',
            );
          }
          confirmedBy = String(actor.userId);
        }

        const seq = await sql<{
          n: string;
        }>`SELECT nextval('payment_receipt_seq')::text AS n`.execute(tx.db);
        const year = this.clock.today().slice(0, 4);
        const receiptNo = `BN-${year}-${(seq.rows[0] as { n: string }).n.padStart(6, '0')}`;
        const txn = await tx.db
          .insertInto('payment_txn')
          .values({
            kind: 'receipt',
            unit_id: unitId,
            building_id: scope.buildingId,
            amount_vnd: input.amount_vnd,
            method: input.method,
            reference_no: reference,
            received_date: input.received_date,
            payer_name: input.payer_name ?? null,
            receipt_no: receiptNo,
            dup_fingerprint: fingerprint,
            duplicate_confirmed_by: confirmedBy,
            idempotency_key: key,
            statement_line_id: link?.statementLineId ?? null,
            recorded_by: String(actor.userId),
          })
          .returning([...TXN_COLUMNS, dateText('received_date').as('received_date')])
          .executeTakeFirstOrThrow();

        let allocations: { receivable_id: string; amount_vnd: number }[] = [];
        let creditIn = 0;
        let balance = 0;
        let credit = 0;
        if (unitId !== null && periodId !== null) {
          const posted = await this.ledger.postPayment(tx, {
            unitId,
            buildingId: scope.buildingId,
            periodId,
            txnId: txn.id,
            amountVnd: input.amount_vnd,
            postedBy: String(actor.userId),
          });
          allocations = posted.allocations.map((a) => ({
            receivable_id: a.receivableId,
            amount_vnd: a.amountVnd,
          }));
          creditIn = posted.creditInVnd;
          const b = await this.ledger.unitBalance(tx, unitId);
          balance = b.receivableVnd;
          credit = b.creditVnd;
        }

        await link?.after?.(tx, txn.id);
        const dto = paymentView(txn as unknown as TxnRow, allocations, creditIn, balance, credit);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'payment.record',
          objectType: 'payment_txn',
          objectId: txn.id,
          buildingId: scope.buildingId,
          after: {
            receipt_no: receiptNo,
            unit_id: unitId,
            amount_vnd: input.amount_vnd,
            method: input.method,
            reference_no: reference,
            payer_name: input.payer_name ?? null,
            allocations,
            credit_in_vnd: creditIn,
          },
          pii: ['payer_name'],
          correlationId: req.requestId,
        });
        if (confirmedBy !== null) {
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'payment.duplicate_confirmed',
            objectType: 'payment_txn',
            objectId: txn.id,
            buildingId: scope.buildingId,
            reason: input.duplicate_reason,
            correlationId: req.requestId,
          });
        }
        if (unitId !== null && link?.notify !== false) {
          await this.tellUnit(tx, actor, unitId, receiptNo, input.amount_vnd);
        }
        await this.idempotency.complete(tx, key, 201, dto);
        return dto;
      });
    } catch (err) {
      // The UNIQUE backstop on payment_txn.idempotency_key (api-contract §5): a key reused after its replay window.
      if (pgConstraint(err) === 'payment_txn_idempotency_key_key') {
        throw unprocessable(
          'IDEMPOTENCY_MISMATCH',
          'Idempotency-Key đã được dùng cho yêu cầu khác',
        );
      }
      // A building id that does not exist (only a global role can name one): hidden, like any unknown object.
      if (pgConstraint(err) === 'payment_txn_building_id_fkey') throw notFound();
      throw err;
    }
  }

  /**
   * G4: tells the unit that a receipt was booked. A courtesy: a failure is undone to a savepoint and logged,
   * the receipt stays (FR-PAY-21, as the gateway notice). Amount and receipt number only, no payer name.
   */
  private async tellUnit(
    tx: TxContext,
    actor: Actor,
    unitId: string,
    receiptNo: string,
    amountVnd: number,
  ): Promise<void> {
    await sql`SAVEPOINT pay_record_notify`.execute(tx.db);
    try {
      await this.notify.announce(tx, {
        kind: KIND_GENERAL,
        scope: noticeScope.unit(unitId),
        title: 'Đã ghi nhận khoản thu',
        body:
          `Ban quản lý đã ghi nhận ${amountVnd.toLocaleString('vi-VN')} đ, biên nhận ${receiptNo}. ` +
          'Bạn có thể xem biên nhận trong mục Phí và công nợ.',
        createdBy: String(actor.userId),
        validUntil: new Date(this.clock.now().getTime() + 30 * 86_400_000),
      });
      await sql`RELEASE SAVEPOINT pay_record_notify`.execute(tx.db);
    } catch (err) {
      await sql`ROLLBACK TO SAVEPOINT pay_record_notify`.execute(tx.db);
      this.log.warn(
        `receipt ${receiptNo} booked, notice not sent: ${err instanceof Error ? err.name : 'error'}`,
      );
    }
  }

  /** FR-PAY-08: the receipt of a recorded transaction. */
  async receipt(actor: Actor, id: string, requestId?: string): Promise<ReceiptDto> {
    await this.enforcer.authorizeObject(
      actor,
      PAYMENT_RECORD,
      async (): Promise<PaymentScope | undefined> => {
        if (!ID.test(id)) return undefined;
        const row = await this.tx.run((tx) =>
          tx.db
            .selectFrom('payment_txn')
            .select('building_id')
            .where('id', '=', id)
            .executeTakeFirst(),
        );
        return row ? { type: 'payment', id, buildingId: String(row.building_id) } : undefined;
      },
      requestId,
    );
    return this.tx.run(async (tx) => {
      const txn = await tx.db
        .selectFrom('payment_txn')
        .select([...TXN_COLUMNS, dateText('received_date').as('received_date')])
        .where('id', '=', id)
        .executeTakeFirst();
      if (!txn) throw notFound();
      const row = txn as unknown as TxnRow;
      const posted = await this.ledger.paymentLines(tx, id);
      const assigned =
        row.unit_id === null
          ? await tx.db
              .selectFrom('payment_assignment')
              .select('unit_id')
              .where('txn_id', '=', id)
              .executeTakeFirst()
          : undefined;
      const unit = assigned ? String(assigned.unit_id) : row.unit_id;
      const balance = unit ? await this.ledger.unitBalance(tx, unit) : null;
      const dto = paymentView(
        row,
        posted.allocations.map((a) => ({ receivable_id: a.receivableId, amount_vnd: a.amountVnd })),
        posted.creditInVnd,
        balance?.receivableVnd ?? 0,
        balance?.creditVnd ?? 0,
        assigned ? String(assigned.unit_id) : undefined,
      );
      return { ...dto, recorded_by: row.recorded_by };
    });
  }
}

export function paymentView(
  r: TxnRow,
  allocations: { receivable_id: string; amount_vnd: number }[],
  creditIn: number,
  balance: number,
  credit: number,
  assignedUnit?: string,
): PaymentDto {
  const unit = assignedUnit ?? (r.unit_id === null ? null : String(r.unit_id));
  return {
    id: String(r.id),
    receipt_no: r.receipt_no,
    status:
      assignedUnit !== undefined ? 'assigned' : r.unit_id === null ? 'unidentified' : 'recorded',
    unit_id: unit,
    building_id: String(r.building_id),
    amount_vnd: Number(r.amount_vnd),
    method: r.method,
    reference_no: r.reference_no,
    received_date: r.received_date,
    payer_name: r.payer_name,
    allocations,
    credit_in_vnd: creditIn,
    unit_balance_vnd: balance,
    unit_credit_vnd: credit,
    recorded_at: r.recorded_at.toISOString(),
  };
}
