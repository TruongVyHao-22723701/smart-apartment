import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DebtSummaryReader, type DebtSummary, type TxContext } from '../../platform';

/** PAY's implementation of the debt gate; reads the balance views, no lock (a read for display). */
@Injectable()
export class PgDebtSummaryReader extends DebtSummaryReader {
  async summary(
    tx: TxContext,
    unitIds: readonly string[],
    asOfDate: string,
  ): Promise<Map<string, DebtSummary>> {
    const out = new Map<string, DebtSummary>(
      unitIds.map((id) => [id, { outstandingVnd: 0, overdueVnd: 0, unitCreditVnd: 0 }]),
    );
    if (unitIds.length === 0) return out;
    const ids = [...unitIds];
    const debt = await sql<{ unit_id: string; outstanding: string; overdue: string }>`
      SELECT unit_id::text,
             COALESCE(SUM(balance_vnd), 0)::bigint::text AS outstanding,
             COALESCE(SUM(balance_vnd) FILTER (WHERE due_date < ${asOfDate}::date), 0)::bigint::text AS overdue
        FROM v_receivable_balance
       WHERE unit_id = ANY(${ids}::bigint[]) AND balance_vnd > 0
       GROUP BY unit_id`.execute(tx.db);
    for (const r of debt.rows) {
      const s = out.get(r.unit_id);
      if (s) {
        s.outstandingVnd = Number(r.outstanding);
        s.overdueVnd = Number(r.overdue);
      }
    }
    const credit = await sql<{ unit_id: string; credit: string }>`
      SELECT unit_id::text, credit_vnd::text AS credit FROM v_unit_balance
       WHERE unit_id = ANY(${ids}::bigint[])`.execute(tx.db);
    for (const r of credit.rows) {
      const s = out.get(r.unit_id);
      if (s) s.unitCreditVnd = Math.max(0, Number(r.credit));
    }
    return out;
  }
}
