import { type DynamicModule, type Provider } from '@nestjs/common';
import { BillingPeriodCloser, BillingPeriodReader } from './modules/mtr';
import { BookingPeriodSource, PeriodCloseStore } from './modules/pay';

/**
 * App wiring (PAY and MTR are both layer L3, so PAY may not import MTR): the booking period of a payment is the
 * period MTR says is current for the building on that day (FR-PAY-14); the financial close (FR-PAY-18) writes the
 * period row through MTR.
 */
export function payPeriod(mtr: DynamicModule): { imports: DynamicModule[]; providers: Provider[] } {
  return {
    imports: [mtr],
    providers: [
      {
        provide: BookingPeriodSource,
        inject: [BillingPeriodReader],
        useFactory: (periods: BillingPeriodReader): BookingPeriodSource => ({
          async currentFor(tx, buildingId, date) {
            const p = await periods.currentFor(tx, buildingId, date);
            return p ? { id: p.id, code: p.code, financialClosed: p.financialClosed } : undefined;
          },
          async get(tx, periodId) {
            const p = await periods.get(tx, periodId);
            return p
              ? {
                  id: p.id,
                  code: p.code,
                  financialClosed: p.financialClosed,
                  cutoffDate: p.cutoffDate,
                  periodStart: p.periodStart,
                }
              : undefined;
          },
          async earliestOpenFrom(tx, periodId) {
            const p = await periods.earliestOpenFrom(tx, periodId);
            return p ? { id: p.id, code: p.code, financialClosed: p.financialClosed } : undefined;
          },
        }),
      },
      {
        provide: PeriodCloseStore,
        inject: [BillingPeriodCloser],
        useFactory: (closer: BillingPeriodCloser): PeriodCloseStore => ({
          lockForClose: (tx, id) => closer.lockForClose(tx, id),
          openBefore: (tx, id) => closer.openBefore(tx, id),
          openAfter: (tx, id) => closer.openAfter(tx, id),
          attachReconciliation: (tx, id, fileId) => closer.attachReconciliation(tx, id, fileId),
          markClosed: (tx, id, userId, at) => closer.markClosed(tx, id, userId, at),
        }),
      },
    ],
  };
}
