import { Injectable } from '@nestjs/common';
import { AppError, type TxContext } from '../../platform';
import { KIND_ADJUSTMENT, NotificationPort, noticeScope } from '../ntf';
import { type BookingPeriod, BookingPeriodSource } from './booking-period.source';
import { LedgerService } from './ledger.service';
import { conflict, pgCode, pgConstraint } from './pay.common';

export interface CorrectionDifference {
  /** `meter_reading_correction.id` (MTR); PAY only stores it. */
  correctionId: string;
  unitId: string;
  buildingId: string;
  /** The issued notice of the origin period and its water receivable (D-127 target). */
  noticeId: string;
  receivableId: string;
  originPeriodId: string;
  /** The booking period the caller locked (shared) before the unit lock. */
  bookingPeriodId: string;
  /** Signed difference Δ ≠ 0 (FR-MTR-09: correct amount − net charge recorded). */
  amountVnd: number;
  reason: string;
  evidenceFileId: string;
  requestedBy: string;
  approvedBy: string;
}

export interface CorrectionDifferencePosted {
  adjustmentId: string;
  entryIds: string[];
  creditInVnd: number;
}

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đồng`;

/**
 * Books the difference of an approved meter-reading correction (FR-MTR-09, D-077 rule 8; seq-05) for FEE, which
 * orchestrates the approval (data-model §6A mechanism A). The difference is an `adjust_notice` adjustment on the
 * origin period's water receivable (D-127), booked in the earliest open period (FR-PAY-14), born pending and
 * approved in the same transaction: the correction's approval is its decision, so it has no approval_request of
 * its own. Negative net charge becomes Dư có (FR-PAY-17) as for any adjustment. The caller holds the period lock
 * (shared) and the unit lock.
 */
@Injectable()
export class CorrectionPosting {
  constructor(
    private readonly ledger: LedgerService,
    private readonly periods: BookingPeriodSource,
    private readonly notifications: NotificationPort,
  ) {}

  /** The earliest open period from the origin (FR-PAY-14); 409 when every later period is closed. */
  async bookingPeriod(tx: TxContext, originPeriodId: string): Promise<BookingPeriod> {
    const booking = await this.periods.earliestOpenFrom(tx, originPeriodId);
    if (!booking) throw conflict('NO_OPEN_PERIOD', 'Không còn kỳ chưa đóng sổ để ghi chênh lệch');
    return booking;
  }

  /** Re-checks, under the period lock, that the booking period is still open. */
  async assertOpen(tx: TxContext, periodId: string): Promise<void> {
    const again = await this.periods.get(tx, periodId);
    if (!again || again.financialClosed) {
      throw conflict('PERIOD_CLOSED', 'Kỳ ghi sổ vừa đóng sổ tài chính, thử lại');
    }
  }

  /**
   * 409 when an adjustment of the notice still waits for a decision (S84-02): it may correct the same error, and
   * the difference counts only what is booked, so approving both would change the charge twice. Caller holds the
   * unit lock.
   */
  async assertNoPendingAdjustment(tx: TxContext, noticeId: string): Promise<void> {
    const pending = await tx.db
      .selectFrom('adjustment')
      .select('id')
      .where('target_notice_id', '=', noticeId)
      .where('status', '=', 'pending')
      .limit(1)
      .executeTakeFirst();
    if (pending) {
      throw conflict(
        'ADJUSTMENT_PENDING',
        'Thông báo có điều chỉnh đang chờ duyệt; xử lý điều chỉnh đó trước',
      );
    }
  }

  async post(tx: TxContext, input: CorrectionDifference): Promise<CorrectionDifferencePosted> {
    if (!Number.isSafeInteger(input.amountVnd) || input.amountVnd === 0) {
      throw new AppError(422, 'INVALID_AMOUNT', 'Số tiền không hợp lệ', 'amountVnd ≠ 0');
    }
    let adjustmentId: string;
    try {
      const row = await tx.db
        .insertInto('adjustment')
        .values({
          kind: 'adjust_notice',
          unit_id: input.unitId,
          building_id: input.buildingId,
          target_notice_id: input.noticeId,
          target_receivable_id: input.receivableId,
          origin_period_id: input.originPeriodId,
          amount_vnd: String(input.amountVnd),
          reason: input.reason,
          evidence_file_id: input.evidenceFileId,
          requested_by: input.requestedBy,
          source_correction_id: input.correctionId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      adjustmentId = row.id;
    } catch (err) {
      if (pgCode(err) === '23505' && pgConstraint(err) === 'adjustment_correction_origin_uq') {
        throw conflict('CORRECTION_ALREADY_POSTED', 'Chênh lệch của đính chính này đã được ghi');
      }
      throw err;
    }
    const posted = await this.ledger.postNoticeAdjustment(tx, {
      unitId: input.unitId,
      buildingId: input.buildingId,
      receivableId: input.receivableId,
      periodId: input.bookingPeriodId,
      adjustmentId,
      amountVnd: input.amountVnd,
      postedBy: input.approvedBy,
    });
    await tx.db
      .updateTable('adjustment')
      .set({ status: 'approved', booking_period_id: input.bookingPeriodId })
      .where('id', '=', adjustmentId)
      .execute();
    // FR-PAY-16: the resident sees the change with a link to the original notice (no staff wording, D-022).
    const origin = await this.periods.get(tx, input.originPeriodId);
    const booking = await this.periods.get(tx, input.bookingPeriodId);
    const credit =
      posted.creditInVnd > 0
        ? ` Phần đã nộp thừa ${vnd(posted.creditInVnd)} chuyển thành Dư có.`
        : '';
    await this.notifications.announce(tx, {
      kind: KIND_ADJUSTMENT,
      scope: noticeScope.unit(input.unitId),
      title: `Đính chính tiền nước kỳ ${origin?.code ?? ''}`.trim(),
      body: `Chỉ số nước được đính chính; tiền nước ${input.amountVnd > 0 ? 'tăng' : 'giảm'} ${vnd(Math.abs(input.amountVnd))}, ghi vào kỳ ${booking?.code ?? ''}.${credit} Xem thông báo gốc kèm theo.`,
      createdBy: input.approvedBy,
      feeNoticeId: input.noticeId,
    });
    return { adjustmentId, ...posted };
  }
}
