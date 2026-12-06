import type { TxContext } from '../../platform';

/** The period a payment is booked in, as PAY needs it (FR-PAY-14). */
export interface BookingPeriod {
  id: string;
  /** `YYYY-MM` (shown to residents in an adjustment notice). */
  code?: string;
  /** Financially closed: nothing more is posted in it. */
  financialClosed: boolean;
  /** Last day of the period, `YYYY-MM-DD` (set by `get`; LC-05 matches it with a resident's relation). */
  cutoffDate?: string;
  /** First day of the period, `YYYY-MM-DD` (set by `get`). */
  periodStart?: string;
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

  /** One period by id (`undefined` when unknown). */
  abstract get(tx: TxContext, periodId: string): Promise<BookingPeriod | undefined>;

  /**
   * FR-PAY-14, D-077: the earliest period of the same project, starting on or after `periodId`, that is not
   * financially closed (`periodId` itself when it is still open). `undefined` when every such period is closed.
   */
  abstract earliestOpenFrom(tx: TxContext, periodId: string): Promise<BookingPeriod | undefined>;
}

/** A period as the financial close sees it (FR-PAY-18). Dates are `YYYY-MM-DD`. */
export interface ClosingPeriod {
  id: string;
  projectId: string;
  /** `YYYY-MM`. */
  code: string;
  periodStart: string;
  cutoffDate: string;
  financialClosedAt: Date | null;
  financialClosedBy: string | null;
  reconciliationFileId: string | null;
}

/**
 * Writes of the financial close on the period row (owned by MTR; same adapter pattern as `BookingPeriodSource`).
 * In the caller's transaction.
 */
export abstract class PeriodCloseStore {
  /** The period row locked FOR UPDATE; `undefined` when unknown. */
  abstract lockForClose(tx: TxContext, periodId: string): Promise<ClosingPeriod | undefined>;
  /** Codes of earlier periods of the same project still financially open, oldest first. */
  abstract openBefore(tx: TxContext, periodId: string): Promise<string[]>;
  /** Codes of later periods of the same project still financially open, oldest first. */
  abstract openAfter(tx: TxContext, periodId: string): Promise<string[]>;
  /** false when the period is already closed. */
  abstract attachReconciliation(tx: TxContext, periodId: string, fileId: string): Promise<boolean>;
  /** false when the period is already closed. */
  abstract markClosed(tx: TxContext, periodId: string, userId: string, at: Date): Promise<boolean>;
}
