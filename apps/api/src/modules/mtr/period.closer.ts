import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../platform';

/** The financial state of a period, as the close needs it (FR-PAY-18). Dates are `YYYY-MM-DD`. */
export interface PeriodCloseFacts {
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
 * MTR port for PAY's financial close (T08-S08-5): MTR owns `billing_period`, PAY decides the close. Writes only the
 * three close columns, in the caller's transaction (the app wires it to PAY, `apps/api/src/pay-period.ts`).
 */
export abstract class BillingPeriodCloser {
  /** The period row locked FOR UPDATE; `undefined` when unknown. */
  abstract lockForClose(tx: TxContext, periodId: string): Promise<PeriodCloseFacts | undefined>;
  /** Codes of the earlier periods of the same project that are still financially open, oldest first. */
  abstract openBefore(tx: TxContext, periodId: string): Promise<string[]>;
  /** Codes of the later periods of the same project that are still financially open, oldest first. */
  abstract openAfter(tx: TxContext, periodId: string): Promise<string[]>;
  /** Attaches (or replaces) the reconciliation report of an open period; false when it is closed. */
  abstract attachReconciliation(tx: TxContext, periodId: string, fileId: string): Promise<boolean>;
  /** Marks the period financially closed; false when it already was. */
  abstract markClosed(tx: TxContext, periodId: string, userId: string, at: Date): Promise<boolean>;
}

type Row = {
  id: string;
  project_id: string;
  code: string;
  period_start: string;
  cutoff_date: string;
  financial_closed_at: Date | null;
  financial_closed_by: string | null;
  reconciliation_file_id: string | null;
};

@Injectable()
export class PgBillingPeriodCloser extends BillingPeriodCloser {
  async lockForClose(tx: TxContext, periodId: string): Promise<PeriodCloseFacts | undefined> {
    const row = (await tx.db
      .selectFrom('billing_period')
      .select([
        'id',
        'project_id',
        'code',
        sql<string>`period_start::text`.as('period_start'),
        sql<string>`cutoff_date::text`.as('cutoff_date'),
        'financial_closed_at',
        'financial_closed_by',
        'reconciliation_file_id',
      ])
      .where('id', '=', periodId)
      .forUpdate()
      .executeTakeFirst()) as Row | undefined;
    if (!row) return undefined;
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      code: row.code,
      periodStart: row.period_start,
      cutoffDate: row.cutoff_date,
      financialClosedAt: row.financial_closed_at,
      financialClosedBy: row.financial_closed_by === null ? null : String(row.financial_closed_by),
      reconciliationFileId:
        row.reconciliation_file_id === null ? null : String(row.reconciliation_file_id),
    };
  }

  async openBefore(tx: TxContext, periodId: string): Promise<string[]> {
    const rows = await tx.db
      .selectFrom('billing_period as p')
      .innerJoin('billing_period as o', 'o.project_id', 'p.project_id')
      .select('p.code')
      .where('o.id', '=', periodId)
      .where(sql<boolean>`p.period_start < o.period_start`)
      .where('p.financial_closed_at', 'is', null)
      .orderBy('p.period_start', 'asc')
      .execute();
    return rows.map((r) => r.code);
  }

  async openAfter(tx: TxContext, periodId: string): Promise<string[]> {
    const rows = await tx.db
      .selectFrom('billing_period as p')
      .innerJoin('billing_period as o', 'o.project_id', 'p.project_id')
      .select('p.code')
      .where('o.id', '=', periodId)
      .where(sql<boolean>`p.period_start > o.period_start`)
      .where('p.financial_closed_at', 'is', null)
      .orderBy('p.period_start', 'asc')
      .execute();
    return rows.map((r) => r.code);
  }

  async attachReconciliation(tx: TxContext, periodId: string, fileId: string): Promise<boolean> {
    const res = await tx.db
      .updateTable('billing_period')
      .set({ reconciliation_file_id: fileId })
      .where('id', '=', periodId)
      .where('financial_closed_at', 'is', null)
      .executeTakeFirst();
    return Number(res.numUpdatedRows) === 1;
  }

  async markClosed(tx: TxContext, periodId: string, userId: string, at: Date): Promise<boolean> {
    const res = await tx.db
      .updateTable('billing_period')
      .set({ financial_closed_at: at, financial_closed_by: userId })
      .where('id', '=', periodId)
      .where('financial_closed_at', 'is', null)
      .executeTakeFirst();
    return Number(res.numUpdatedRows) === 1;
  }
}
