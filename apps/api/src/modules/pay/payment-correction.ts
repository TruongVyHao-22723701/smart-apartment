import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { AppError, AuditService, Clock, type TxContext } from '../../platform';
import { KIND_ADJUSTMENT, NotificationPort, noticeScope } from '../ntf';
import { type BookingPeriod, BookingPeriodSource } from './booking-period.source';
import { type CreditReversalCheck, LedgerService } from './ledger.service';
import { conflict, dateText } from './pay.common';
import { dupFingerprint } from './payment.service';

/** A receipt as the reversal needs it; `unitId` = COALESCE(payment_txn.unit_id, payment_assignment.unit_id) (RC-01). */
export interface ReceiptFacts {
  id: string;
  kind: string;
  unitId: string | null;
  buildingId: string;
  amountVnd: number;
  method: 'cash' | 'bank_transfer' | 'bank_qr';
  referenceNo: string;
  receivedDate: string;
  payerName: string | null;
  receiptNo: string;
  /** The period its ledger lines were booked in (`null` while unidentified). */
  originPeriodId: string | null;
  reversed: boolean;
}

/** The adjustment row fields the posting reads. */
export interface CorrectionRow {
  id: string;
  kind: string;
  unit_id: string;
  building_id: string;
  target_txn_id: string | null;
  amount_vnd: string | null;
  reason: string;
  evidence_file_id: string;
}

export interface CorrectionPosted {
  entryIds: string[];
  txnIds: string[];
  bookingPeriodId: string;
  creditInVnd: number;
}

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đồng`;

/** 409 CREDIT_ALREADY_APPLIED with C and the consumed part as problem extensions (api §9.4a), no PII. */
export const creditAlreadyApplied = (check: CreditReversalCheck) =>
  new AppError(
    409,
    'CREDIT_ALREADY_APPLIED',
    'Phần Dư có của giao dịch đã được dùng; không đảo được, cần xử lý tay',
    `Dư có từ giao dịch ${vnd(check.creditInVnd)}, đã tiêu ${vnd(check.consumedVnd)}.`,
    undefined,
    { credit_in_vnd: check.creditInVnd, consumed_vnd: check.consumedVnd },
  );

/**
 * The money side of `reverse_payment`, `move_payment` (FR-PAY-15, EX-405, seq-04) and `refund` (FR-PAY-03, AF-010,
 * data-model §5.3.2), run by the final approval step in its transaction. Lock order (data-model §6): the adjustment
 * row (caller) → booking period shared → units ascending; every fact decided on is read after the locks.
 */
@Injectable()
export class PaymentCorrection {
  private readonly log = new Logger('PayReversal');

  constructor(
    private readonly ledger: LedgerService,
    private readonly periods: BookingPeriodSource,
    private readonly notifications: NotificationPort,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async receipt(tx: TxContext, txnId: string): Promise<ReceiptFacts | undefined> {
    const row = await tx.db
      .selectFrom('payment_txn as p')
      .leftJoin('payment_assignment as a', 'a.txn_id', 'p.id')
      .select([
        'p.id',
        'p.kind',
        'p.building_id',
        'p.amount_vnd',
        'p.method',
        'p.reference_no',
        'p.payer_name',
        'p.receipt_no',
        sql<string | null>`COALESCE(p.unit_id, a.unit_id)::text`.as('unit_ref'),
        dateText('p.received_date').as('received'),
        sql<
          string | null
        >`(SELECT MIN(e.period_id)::text FROM ledger_entry e WHERE e.txn_id = p.id)`.as('origin'),
        sql<boolean>`EXISTS (SELECT 1 FROM payment_txn r WHERE r.reverses_txn_id = p.id AND r.kind = 'reversal')`.as(
          'reversed',
        ),
      ])
      .where('p.id', '=', txnId)
      .executeTakeFirst();
    if (!row) return undefined;
    return {
      id: String(row.id),
      kind: row.kind,
      unitId: row.unit_ref,
      buildingId: String(row.building_id),
      amountVnd: Number(row.amount_vnd),
      method: row.method,
      referenceNo: row.reference_no,
      receivedDate: row.received,
      payerName: row.payer_name,
      receiptNo: row.receipt_no,
      originPeriodId: row.origin,
      reversed: row.reversed,
    };
  }

  /**
   * Refuses (409) when the credit part of the receipt is spent (FIFO) or the Dư có would go below 0 (guard, RC-02:
   * also when C = 0). A guard refusal means the ledger breaks the §5.4 assumptions: logged (ids only) for the
   * reconciliation job.
   */
  async assertCreditUntouched(
    tx: TxContext,
    unitId: string,
    txnId: string,
    adjustmentId?: string,
  ): Promise<void> {
    const check = await this.ledger.creditReversalCheck(tx, unitId, txnId);
    if (check.blockedBy === 'guard') {
      this.log.error(
        { unit_id: unitId, txn_id: txnId, adjustment_id: adjustmentId ?? null, ...check },
        'reversal guard: Dư có sau đảo âm (sổ cái vi phạm giả định §5.4)',
      );
    }
    if (check.blockedBy !== null) throw creditAlreadyApplied(check);
  }

  /** FR-PAY-14: the earliest period not financially closed from `fromPeriodId`, locked shared and re-read. */
  private async bookingPeriod(tx: TxContext, fromPeriodId: string): Promise<BookingPeriod> {
    const booking = await this.periods.earliestOpenFrom(tx, fromPeriodId);
    if (!booking) throw conflict('NO_OPEN_PERIOD', 'Không còn kỳ chưa đóng sổ để ghi bút toán');
    await this.ledger.lockPeriodShared(tx, booking.id);
    const again = await this.periods.get(tx, booking.id);
    if (!again || again.financialClosed) {
      throw conflict('PERIOD_CLOSED', 'Kỳ ghi sổ vừa đóng sổ tài chính, thử lại');
    }
    return booking;
  }

  private async number(tx: TxContext, prefix: 'BN' | 'DG' | 'HT'): Promise<string> {
    const seq = await sql<{ n: string }>`SELECT nextval('payment_receipt_seq')::text AS n`.execute(
      tx.db,
    );
    return `${prefix}-${this.clock.today().slice(0, 4)}-${(seq.rows[0] as { n: string }).n.padStart(6, '0')}`;
  }

  /** reverse_payment / move_payment: reverse receipt T on its unit u and, for a move, book it again on the adjustment's unit. */
  async postReversal(
    tx: TxContext,
    adj: CorrectionRow,
    approverId: string,
    requestId?: string,
  ): Promise<CorrectionPosted> {
    const txnId = adj.target_txn_id as string;
    const before = await this.receipt(tx, txnId);
    if (!before?.originPeriodId || before.unitId === null) {
      throw conflict('PAYMENT_UNIDENTIFIED', 'Giao dịch chưa gán căn, không có gì để đảo');
    }
    const booking = await this.bookingPeriod(tx, before.originPeriodId);
    const move = adj.kind === 'move_payment';
    await this.ledger.lockUnits(tx, move ? [before.unitId, adj.unit_id] : [before.unitId]);
    // Everything below is read under the locks.
    const t = (await this.receipt(tx, txnId)) as ReceiptFacts;
    const u = t.unitId as string;
    // Review S83-02: the unit locked is the unit read (an assignment is final, so this only guards a broken ledger).
    if (u !== before.unitId) throw conflict('PAYMENT_CHANGED', 'Giao dịch vừa thay đổi, thử lại');
    if (t.reversed) throw conflict('PAYMENT_ALREADY_REVERSED', 'Giao dịch đã được đảo');
    if (move && u === adj.unit_id) {
      throw conflict('SAME_UNIT', 'Căn đích trùng căn đang ghi giao dịch');
    }
    await this.assertCreditUntouched(tx, u, t.id, adj.id);

    const reversalNo = await this.number(tx, 'DG');
    const reversal = await tx.db
      .insertInto('payment_txn')
      .values({
        kind: 'reversal',
        unit_id: u,
        building_id: t.buildingId,
        amount_vnd: t.amountVnd,
        method: t.method,
        reference_no: t.referenceNo,
        received_date: this.clock.today(),
        payer_name: t.payerName,
        receipt_no: reversalNo,
        reverses_txn_id: t.id,
        reason: adj.reason,
        dup_fingerprint: dupFingerprint(u, t.amountVnd, t.referenceNo, t.receivedDate),
        recorded_by: approverId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const reversed = await this.ledger.reversePaymentLines(tx, {
      unitId: u,
      txnId: t.id,
      reversalTxnId: String(reversal.id),
      adjustmentId: adj.id,
      periodId: booking.id,
      postedBy: approverId,
    });
    const entryIds = [...reversed.entryIds];
    const txnIds = [String(reversal.id)];
    await this.audit.record(tx, {
      actorUserId: approverId,
      action: 'payment.reverse',
      objectType: 'payment_txn',
      objectId: t.id,
      buildingId: t.buildingId,
      after: {
        reversal_txn_id: String(reversal.id),
        receipt_no: reversalNo,
        adjustment_id: adj.id,
        unit_id: u,
        amount_vnd: t.amountVnd,
        reopened_vnd: reversed.reopenedVnd,
        credit_out_vnd: reversed.creditOutVnd,
        booking_period_id: booking.id,
      },
      reason: adj.reason,
      correlationId: requestId,
    });

    let newReceiptNo: string | undefined;
    if (move) {
      newReceiptNo = await this.number(tx, 'BN');
      const again = await tx.db
        .insertInto('payment_txn')
        .values({
          kind: 'receipt',
          unit_id: adj.unit_id,
          building_id: t.buildingId,
          amount_vnd: t.amountVnd,
          method: t.method,
          reference_no: t.referenceNo,
          received_date: t.receivedDate,
          payer_name: t.payerName,
          receipt_no: newReceiptNo,
          reason: adj.reason,
          dup_fingerprint: dupFingerprint(adj.unit_id, t.amountVnd, t.referenceNo, t.receivedDate),
          recorded_by: approverId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const posted = await this.ledger.postPayment(tx, {
        unitId: adj.unit_id,
        buildingId: t.buildingId,
        periodId: booking.id,
        txnId: String(again.id),
        amountVnd: t.amountVnd,
        postedBy: approverId,
        adjustmentId: adj.id,
      });
      const lines = await tx.db
        .selectFrom('ledger_entry')
        .select('id')
        .where('txn_id', '=', String(again.id))
        .orderBy('id')
        .execute();
      entryIds.push(...lines.map((l) => String(l.id)));
      txnIds.push(String(again.id));
      await this.audit.record(tx, {
        actorUserId: approverId,
        action: 'payment.record',
        objectType: 'payment_txn',
        objectId: String(again.id),
        buildingId: t.buildingId,
        after: {
          receipt_no: newReceiptNo,
          unit_id: adj.unit_id,
          amount_vnd: t.amountVnd,
          moved_from_txn_id: t.id,
          adjustment_id: adj.id,
          allocations: posted.allocations.map((a) => ({
            receivable_id: a.receivableId,
            amount_vnd: a.amountVnd,
          })),
          credit_in_vnd: posted.creditInVnd,
        },
        reason: adj.reason,
        correlationId: requestId,
      });
    }

    // FR-PAY-16, D-022: residents of both units see what happened to their balance; no staff names, no reason text,
    // and the unit that received the money by mistake is not told where it went.
    const what = `Khoản thu ${vnd(t.amountVnd)} ngày ${t.receivedDate} (biên nhận ${t.receiptNo})`;
    await this.notifications.announce(tx, {
      kind: KIND_ADJUSTMENT,
      scope: noticeScope.unit(u),
      title: 'Đảo giao dịch ghi nhầm căn',
      body: `${what} đã được đảo khỏi căn của bạn vì ghi nhầm (biên nhận đảo ${reversalNo}). Công nợ và Dư có đã cập nhật.`,
      createdBy: approverId,
    });
    if (move) {
      await this.notifications.announce(tx, {
        kind: KIND_ADJUSTMENT,
        scope: noticeScope.unit(adj.unit_id),
        title: 'Ghi nhận khoản thu cho căn của bạn',
        body: `${what} được ghi lại đúng cho căn của bạn (biên nhận ${newReceiptNo}). Công nợ đã cập nhật.`,
        createdBy: approverId,
      });
    }
    return { entryIds, txnIds, bookingPeriodId: booking.id, creditInVnd: 0 };
  }

  /** refund: pays Dư có back (data-model §5.3.2), re-read under the unit lock. */
  async postRefund(
    tx: TxContext,
    adj: CorrectionRow,
    approverId: string,
    requestId?: string,
  ): Promise<CorrectionPosted> {
    const current = await this.periods.currentFor(tx, adj.building_id, this.clock.today());
    if (!current) throw conflict('NO_BILLING_PERIOD', 'Chưa có kỳ thanh toán để ghi sổ');
    const booking = await this.bookingPeriod(tx, current.id);
    await this.ledger.lockUnits(tx, [adj.unit_id]);
    const amount = Number(adj.amount_vnd);
    // D-134 (4): a unit with open debt is offset by its Dư có first; the refund only takes what is left, and only
    // when no debt remains (a 409 rolls the offset back with the rest of the approval).
    const offset = await this.ledger.applyCredit(tx, {
      unitId: adj.unit_id,
      buildingId: adj.building_id,
      periodId: booking.id,
      postedBy: approverId,
    });
    if ((await this.ledger.unitBalance(tx, adj.unit_id)).receivableVnd > 0) {
      throw conflict(
        'REFUND_UNIT_HAS_DEBT',
        'Căn còn nợ mở sau khi bù Dư có vào nợ, chưa hoàn tiền được',
      );
    }
    const refundNo = await this.number(tx, 'HT');
    const reference = `HT-${adj.id}`;
    const txn = await tx.db
      .insertInto('payment_txn')
      .values({
        kind: 'refund',
        unit_id: adj.unit_id,
        building_id: adj.building_id,
        amount_vnd: amount,
        // PROPOSAL (open question of handoff S08-3): the payout is only booked; how it was paid is in the evidence.
        method: 'bank_transfer',
        reference_no: reference,
        received_date: this.clock.today(),
        receipt_no: refundNo,
        reason: adj.reason,
        dup_fingerprint: dupFingerprint(adj.unit_id, amount, reference, this.clock.today()),
        recorded_by: approverId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const posted = await this.ledger.postRefund(tx, {
      unitId: adj.unit_id,
      buildingId: adj.building_id,
      txnId: String(txn.id),
      adjustmentId: adj.id,
      periodId: booking.id,
      amountVnd: amount,
      postedBy: approverId,
    });
    await this.audit.record(tx, {
      actorUserId: approverId,
      action: 'payment.refund',
      objectType: 'payment_txn',
      objectId: String(txn.id),
      buildingId: adj.building_id,
      after: {
        receipt_no: refundNo,
        unit_id: adj.unit_id,
        amount_vnd: amount,
        adjustment_id: adj.id,
        evidence_file_id: adj.evidence_file_id,
        credit_after_vnd: posted.creditVnd,
        credit_offset_vnd: offset.appliedVnd,
        booking_period_id: booking.id,
      },
      reason: adj.reason,
      correlationId: requestId,
    });
    await this.notifications.announce(tx, {
      kind: KIND_ADJUSTMENT,
      scope: noticeScope.unit(adj.unit_id),
      title: 'Hoàn tiền từ Dư có',
      body: `Ban quản lý đã hoàn ${vnd(amount)} từ Dư có của căn (chứng từ ${refundNo}).${offset.appliedVnd > 0 ? ` Trước đó ${vnd(offset.appliedVnd)} Dư có đã được bù vào nợ của căn.` : ''} Dư có còn ${vnd(posted.creditVnd)}.`,
      createdBy: approverId,
    });
    return {
      entryIds: [posted.entryId],
      txnIds: [String(txn.id)],
      bookingPeriodId: booking.id,
      creditInVnd: 0,
    };
  }
}
