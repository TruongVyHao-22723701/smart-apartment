import { Injectable } from '@nestjs/common';
import type { TxContext } from '../../platform';
import { type BookingPeriod, BookingPeriodSource } from './booking-period.source';
import { LedgerService } from './ledger.service';
import { conflict } from './pay.common';

/** A close that commits while we wait is retried this many times (each retry moves to the next open period). */
const MAX_ATTEMPTS = 3;

/**
 * FR-PAY-14 + FR-PAY-18 for a new receipt: the booking period is the earliest period not financially closed from
 * today's period, taken with the period lock shared (data-model §6 order: period → unit). A close holds that lock
 * exclusive, so once we hold it the period cannot close under us; if it closed while we waited, we move on to the
 * next open period. Caller takes the unit locks after this.
 */
@Injectable()
export class BookingLock {
  constructor(
    private readonly periods: BookingPeriodSource,
    private readonly ledger: LedgerService,
  ) {}

  async forToday(tx: TxContext, buildingId: string, today: string): Promise<BookingPeriod> {
    const current = await this.periods.currentFor(tx, buildingId, today);
    if (!current) throw conflict('NO_BILLING_PERIOD', 'Chưa có kỳ thanh toán để ghi sổ');
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const booking = await this.periods.earliestOpenFrom(tx, current.id);
      if (!booking) {
        throw conflict(
          'PERIOD_CLOSED',
          'Kỳ hiện tại đã đóng sổ tài chính và chưa mở kỳ sau để ghi sổ',
        );
      }
      await this.ledger.lockPeriodShared(tx, booking.id);
      const again = await this.periods.get(tx, booking.id);
      if (again && !again.financialClosed) return booking;
    }
    throw conflict('PERIOD_CLOSED', 'Kỳ ghi sổ vừa đóng sổ tài chính, thử lại');
  }
}
