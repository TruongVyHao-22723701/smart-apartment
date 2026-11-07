import { type DynamicModule } from '@nestjs/common';
import { BillingPeriodReader } from './modules/mtr';
import { BookingPeriodSource } from './modules/pay';

/**
 * App wiring (PAY and MTR are both layer L3, so PAY may not import MTR): the booking period of a payment is the
 * period MTR says is current for the building on that day (FR-PAY-14).
 */
export function payPeriod(mtr: DynamicModule) {
  return {
    imports: [mtr],
    provider: {
      provide: BookingPeriodSource,
      inject: [BillingPeriodReader],
      useFactory: (periods: BillingPeriodReader): BookingPeriodSource => ({
        async currentFor(tx, buildingId, date) {
          const p = await periods.currentFor(tx, buildingId, date);
          return p ? { id: p.id, code: p.code, financialClosed: p.financialClosed } : undefined;
        },
        async get(tx, periodId) {
          const p = await periods.get(tx, periodId);
          return p ? { id: p.id, code: p.code, financialClosed: p.financialClosed } : undefined;
        },
        async earliestOpenFrom(tx, periodId) {
          const p = await periods.earliestOpenFrom(tx, periodId);
          return p ? { id: p.id, code: p.code, financialClosed: p.financialClosed } : undefined;
        },
      }),
    },
  };
}
