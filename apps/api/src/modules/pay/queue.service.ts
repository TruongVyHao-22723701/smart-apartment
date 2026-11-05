import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { UnitAreaReader } from '../res';
import { BookingPeriodSource } from './booking-period.source';
import { LedgerService } from './ledger.service';
import {
  DEFAULT_LIMIT,
  ID,
  type RequestInfo,
  badField,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  pgConstraint,
  unprocessable,
} from './pay.common';
import { type PaymentDto } from './payment.dto';
import { TXN_COLUMNS, type TxnRow, paymentView } from './payment.service';
import type { AssignPaymentDto, ListPaymentsQuery, PaymentListDto } from './queue.dto';

export const PAYMENT_ASSIGN = 'payment.assign';

interface TxnScope extends Resource {
  buildingId: string;
}

/**
 * The unidentified queue (FR-PAY-04, INV-8): list, and assign a receipt to a unit once there is evidence.
 * Assigning is the same single transaction as recording: unit lock, assignment row, oldest-first allocation,
 * Dư có, audit, stored answer.
 */
@Injectable()
export class QueueService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly ledger: LedgerService,
    private readonly units: UnitAreaReader,
    private readonly periods: BookingPeriodSource,
    private readonly files: FileAttachPort,
    private readonly clock: Clock,
  ) {}

  async list(actor: Actor, query: ListPaymentsQuery, requestId?: string): Promise<PaymentListDto> {
    await this.enforcer.authorizeAction(actor, 'payment.record', requestId);
    const scope = await this.enforcer.scopeFor(actor, 'payment.record');
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const status = query.status ?? 'all';
    const rows = await this.tx.run(async ({ db }) => {
      let q = db
        .selectFrom('payment_txn as p')
        .leftJoin('payment_assignment as a', 'a.txn_id', 'p.id')
        .select([
          'p.id',
          'p.receipt_no',
          'p.unit_id',
          'a.unit_id as assigned_unit',
          'p.building_id',
          'p.amount_vnd',
          'p.method',
          'p.reference_no',
          dateText('p.received_date').as('received_date'),
          'p.payer_name',
          'p.recorded_at',
        ])
        .where('p.kind', '=', 'receipt')
        .orderBy('p.id', 'desc')
        .limit(limit + 1);
      if (scope.kind === 'buildings') q = q.where('p.building_id', 'in', scope.ids);
      else if (scope.kind !== 'all') q = q.where('p.id', '=', '0');
      if (query.building_id !== undefined) q = q.where('p.building_id', '=', query.building_id);
      if (after !== undefined) q = q.where('p.id', '<', after);
      if (status === 'unidentified') q = q.where('p.unit_id', 'is', null).where('a.id', 'is', null);
      else if (status === 'assigned') q = q.where('a.id', 'is not', null);
      else if (status === 'recorded') q = q.where('p.unit_id', 'is not', null);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map((r) => {
        const unit = r.assigned_unit ?? r.unit_id;
        return {
          id: String(r.id),
          receipt_no: r.receipt_no,
          status:
            r.assigned_unit !== null
              ? 'assigned'
              : r.unit_id === null
                ? 'unidentified'
                : 'recorded',
          unit_id: unit === null ? null : String(unit),
          building_id: String(r.building_id),
          amount_vnd: Number(r.amount_vnd),
          method: r.method,
          reference_no: r.reference_no,
          received_date: r.received_date,
          payer_name: r.payer_name,
          recorded_at: r.recorded_at.toISOString(),
        };
      }),
      next_cursor: rows.length > limit ? encodeCursor(String(page[page.length - 1]?.id)) : null,
    };
  }

  async assign(
    actor: Actor,
    id: string,
    input: AssignPaymentDto,
    req: RequestInfo,
  ): Promise<PaymentDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const key = req.idempotencyKey;
    const scope = await this.enforcer.authorizeObject(
      actor,
      PAYMENT_ASSIGN,
      async (): Promise<TxnScope | undefined> => {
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
      req.requestId,
    );
    try {
      return await this.tx.run(async (tx) => {
        const claim = await this.idempotency.claim(tx, {
          key,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ ...input }),
        });
        if (claim.kind === 'replay') return claim.body as PaymentDto;

        const unit = await this.units.get(tx, input.unit_id);
        if (!unit) throw unprocessable('UNIT_NOT_FOUND', 'Không tìm thấy căn', 'unit_id');
        if (unit.buildingId !== scope.buildingId) {
          throw unprocessable(
            'UNIT_BUILDING_MISMATCH',
            'Căn không thuộc tòa của giao dịch',
            'unit_id',
          );
        }
        await this.ledger.lockUnits(tx, [unit.unitId]);
        const txn = await tx.db
          .selectFrom('payment_txn')
          .select([...TXN_COLUMNS, 'kind', dateText('received_date').as('received_date')])
          .where('id', '=', id)
          .executeTakeFirstOrThrow();
        if (txn.kind !== 'receipt' || txn.unit_id !== null) {
          throw conflict('PAYMENT_NOT_UNIDENTIFIED', 'Giao dịch đã có căn, không gán lại');
        }
        const exists = await tx.db
          .selectFrom('payment_assignment')
          .select('id')
          .where('txn_id', '=', id)
          .executeTakeFirst();
        if (exists) throw conflict('PAYMENT_ALREADY_ASSIGNED', 'Giao dịch đã được gán');
        const period = await this.periods.currentFor(tx, scope.buildingId, this.clock.today());
        if (!period) throw conflict('NO_BILLING_PERIOD', 'Chưa có kỳ thanh toán để ghi sổ');
        if (period.financialClosed) {
          throw conflict('PERIOD_CLOSED', 'Kỳ hiện tại đã đóng sổ tài chính');
        }
        await this.files.claim(tx, {
          fileId: input.evidence_file_id,
          callerId: actor.userId,
          purpose: 'evidence',
          buildingId: scope.buildingId,
        });
        await tx.db
          .insertInto('payment_assignment')
          .values({
            txn_id: id,
            unit_id: unit.unitId,
            evidence_file_id: input.evidence_file_id,
            reason: input.reason,
            assigned_by: String(actor.userId),
          })
          .execute();
        const posted = await this.ledger.postPayment(tx, {
          unitId: unit.unitId,
          buildingId: scope.buildingId,
          periodId: period.id,
          txnId: id,
          amountVnd: Number(txn.amount_vnd),
          postedBy: String(actor.userId),
        });
        const balance = await this.ledger.unitBalance(tx, unit.unitId);
        const allocations = posted.allocations.map((a) => ({
          receivable_id: a.receivableId,
          amount_vnd: a.amountVnd,
        }));
        const dto = paymentView(
          txn as unknown as TxnRow,
          allocations,
          posted.creditInVnd,
          balance.receivableVnd,
          balance.creditVnd,
          unit.unitId,
        );
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'payment.assign',
          objectType: 'payment_txn',
          objectId: id,
          buildingId: scope.buildingId,
          after: { unit_id: unit.unitId, allocations, credit_in_vnd: posted.creditInVnd },
          reason: input.reason,
          correlationId: req.requestId,
        });
        await this.idempotency.complete(tx, key, 200, dto);
        return dto;
      });
    } catch (err) {
      if (pgConstraint(err) === 'payment_assignment_txn_key') {
        throw conflict('PAYMENT_ALREADY_ASSIGNED', 'Giao dịch đã được gán');
      }
      throw err;
    }
  }
}
