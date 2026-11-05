import type { TxContext } from '../../platform';

/** The period a payment is booked in, as PAY needs it (FR-PAY-14). */
export interface BookingPeriod {
  id: string;
  /** Financially closed: nothing more is posted in it. */
  financialClosed: boolean;
}

/**
 * PAY and MTR are both layer L3, so PAY may not import MTR: the app wires an adapter over MTR's
 * `BillingPeriodReader` (see `apps/api/src/pay-period.ts`). `undefined` = no period has started yet.
 */
export abstract class BookingPeriodSource {
  abstract currentFor(
    tx: TxContext,
    buildingId: string,
    date: string,
  ): Promise<BookingPeriod | undefined>;
}
