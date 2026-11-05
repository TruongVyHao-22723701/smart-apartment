import type { TxContext } from '../tx/tx-context';

/** Debt and Dư có of one unit, whole VND (FR-AMN-06, FR-RES-07). */
export interface DebtSummary {
  /** Sum of the open receivable balances (> 0 only). */
  outstandingVnd: number;
  /** Part of `outstandingVnd` whose due date is before `asOfDate`. */
  overdueVnd: number;
  /** Dư có (unit_credit), never below 0. */
  unitCreditVnd: number;
}

/**
 * Read-only gate on a unit's debt (data-model §6A, L0): AMN and S07 read it so they do not depend on PAY.
 * PAY implements it. `asOfDate` is a Vietnam business day (`YYYY-MM-DD`) taken from `Clock` by the caller.
 */
export abstract class DebtSummaryReader {
  /** One entry per requested unit (a unit with no ledger lines gets zeros). */
  abstract summary(
    tx: TxContext,
    unitIds: readonly string[],
    asOfDate: string,
  ): Promise<Map<string, DebtSummary>>;
}
