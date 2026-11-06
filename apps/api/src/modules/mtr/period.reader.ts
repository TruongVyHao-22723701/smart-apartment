import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../platform';
import { ProjectReader } from '../res';

/** A billing period as other modules may see it (FR-MTR-07). Dates are `YYYY-MM-DD`. */
export interface PeriodInfo {
  id: string;
  projectId: string;
  /** `YYYY-MM`. */
  code: string;
  periodStart: string;
  cutoffDate: string;
  /** Readings are locked: a fee may be priced from them (S06). */
  readingsLocked: boolean;
  /** Financially closed: nothing more is posted in it (FR-PAY-14). */
  financialClosed: boolean;
}

/**
 * MTR port for FEE and PAY (T08-S06-3, S07): period facts without naming `billing_period` (data-model §6A
 * rule 3). Read only, in the caller's transaction.
 */
export abstract class BillingPeriodReader {
  abstract get(tx: TxContext, periodId: string): Promise<PeriodInfo | undefined>;

  /**
   * The booking period of a day for a building (FR-PAY-14 "kỳ hiện tại"): the latest period of the building's
   * project that has started on or before `date`. A payment on the day after a cutoff, before the next period
   * is opened, still lands in the last period. `undefined` when no period has started.
   */
  abstract currentFor(
    tx: TxContext,
    buildingId: string,
    date: string,
  ): Promise<PeriodInfo | undefined>;

  /**
   * FR-PAY-14 (D-077): the earliest period of the same project that starts on or after `periodId` and is not
   * financially closed; `periodId` itself while it is open. `undefined` when all of them are closed.
   */
  abstract earliestOpenFrom(tx: TxContext, periodId: string): Promise<PeriodInfo | undefined>;
}

type Row = {
  id: string;
  project_id: string;
  code: string;
  period_start: string;
  cutoff_date: string;
  reading_locked_at: Date | null;
  financial_closed_at: Date | null;
};
const toInfo = (r: Row): PeriodInfo => ({
  id: String(r.id),
  projectId: String(r.project_id),
  code: r.code,
  periodStart: r.period_start,
  cutoffDate: r.cutoff_date,
  readingsLocked: r.reading_locked_at !== null,
  financialClosed: r.financial_closed_at !== null,
});

@Injectable()
export class PgBillingPeriodReader extends BillingPeriodReader {
  constructor(private readonly projects: ProjectReader) {
    super();
  }

  async get(tx: TxContext, periodId: string): Promise<PeriodInfo | undefined> {
    const row = await tx.db
      .selectFrom('billing_period')
      .select([
        'id',
        'project_id',
        'code',
        sql<string>`period_start::text`.as('period_start'),
        sql<string>`cutoff_date::text`.as('cutoff_date'),
        'reading_locked_at',
        'financial_closed_at',
      ])
      .where('id', '=', periodId)
      .executeTakeFirst();
    return row ? toInfo(row as unknown as Row) : undefined;
  }

  async currentFor(
    tx: TxContext,
    buildingId: string,
    date: string,
  ): Promise<PeriodInfo | undefined> {
    const projectId = await this.projects.projectOfBuilding(tx, buildingId);
    if (projectId === undefined) return undefined;
    const row = await tx.db
      .selectFrom('billing_period')
      .select([
        'id',
        'project_id',
        'code',
        sql<string>`period_start::text`.as('period_start'),
        sql<string>`cutoff_date::text`.as('cutoff_date'),
        'reading_locked_at',
        'financial_closed_at',
      ])
      .where('project_id', '=', projectId)
      .where(sql<boolean>`period_start <= ${date}::date`)
      .orderBy('period_start', 'desc')
      .limit(1)
      .executeTakeFirst();
    return row ? toInfo(row as unknown as Row) : undefined;
  }

  async earliestOpenFrom(tx: TxContext, periodId: string): Promise<PeriodInfo | undefined> {
    const row = await tx.db
      .selectFrom('billing_period as p')
      .innerJoin('billing_period as o', 'o.project_id', 'p.project_id')
      .select([
        'p.id',
        'p.project_id',
        'p.code',
        sql<string>`p.period_start::text`.as('period_start'),
        sql<string>`p.cutoff_date::text`.as('cutoff_date'),
        'p.reading_locked_at',
        'p.financial_closed_at',
      ])
      .where('o.id', '=', periodId)
      .where(sql<boolean>`p.period_start >= o.period_start`)
      .where('p.financial_closed_at', 'is', null)
      .orderBy('p.period_start', 'asc')
      .limit(1)
      .executeTakeFirst();
    return row ? toInfo(row as unknown as Row) : undefined;
  }
}
