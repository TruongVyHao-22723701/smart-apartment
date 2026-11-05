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
          return p ? { id: p.id, financialClosed: p.financialClosed } : undefined;
        },
      }),
    },
  };
}
