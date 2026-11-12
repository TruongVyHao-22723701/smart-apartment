import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../platform';

export type LedgerViolationCode =
  | 'unit_credit_negative'
  | 'receivable_negative'
  | 'credit_apply_unpaired'
  | 'charge_mismatch'
  | 'payment_unbalanced'
  | 'adjustment_mismatch'
  | 'reversed_receivable_open'
  | 'reversal_mismatch'
  | 'receivable_above_charge';

export interface LedgerViolation {
  code: LedgerViolationCode;
  unitId: string;
  receivableId?: string;
  detail: string;
}

/**
 * Invariant check of the ledger (data-model §5.4), used by tests and the later reconciliation job:
 * Dư có ≥ 0; no receivable below 0; the two legs of every credit_apply (net of reversals) are equal;
 * each receivable has exactly its `charge`. A receipt of a unit books exactly its amount (−allocation + credit_in = amount, seq-03).
 * A notice adjustment has ledger lines iff it is approved; then its receivable lines − its credit_in = its amount, all
 * in its booking period (S08-1, FR-PAY-11/14/17). A receivable whose charge was reversed (notice replaced, FR-PAY-12)
 * has nothing live left: balance 0 (S08-2, review S82-07).
 * Read-only; pass `unitIds` to limit the scan.
 */
@Injectable()
export class LedgerReconciler {
  async check(tx: TxContext, unitIds?: readonly string[]): Promise<LedgerViolation[]> {
    const ids = unitIds && unitIds.length > 0 ? [...unitIds] : null;
    const out: LedgerViolation[] = [];

    const credit = await sql<{ unit_id: string; credit_vnd: string }>`
      SELECT unit_id::text, credit_vnd::text FROM v_unit_balance
       WHERE credit_vnd < 0 AND (${ids}::bigint[] IS NULL OR unit_id = ANY(${ids}::bigint[]))`.execute(
      tx.db,
    );
    for (const r of credit.rows) {
      out.push({
        code: 'unit_credit_negative',
        unitId: r.unit_id,
        detail: `Dư có ${r.credit_vnd}`,
      });
    }

    const negative = await sql<{ unit_id: string; receivable_id: string; balance_vnd: string }>`
      SELECT unit_id::text, receivable_id::text, balance_vnd::text FROM v_receivable_balance
       WHERE balance_vnd < 0 AND (${ids}::bigint[] IS NULL OR unit_id = ANY(${ids}::bigint[]))`.execute(
      tx.db,
    );
    for (const r of negative.rows) {
      out.push({
        code: 'receivable_negative',
        unitId: r.unit_id,
        receivableId: r.receivable_id,
        detail: `còn nợ ${r.balance_vnd}`,
      });
    }

    // Review S83-01: a receivable never owes more than it charges (LedgerService.netCharge: amount + adjustment lines
    // − credit_in reclassified out of them, reversals counted); otherwise a paid part is counted twice as Dư có.
    const above = await sql<{
      unit_id: string;
      receivable_id: string;
      balance: string;
      net: string;
    }>`
      WITH r AS (
        SELECT r.id, r.unit_id, r.amount_vnd, b.balance_vnd
          FROM receivable r JOIN v_receivable_balance b ON b.receivable_id = r.id
         WHERE (${ids}::bigint[] IS NULL OR r.unit_id = ANY(${ids}::bigint[]))),
      adj AS (
        SELECT e.id, e.receivable_id, e.amount_vnd, e.adjustment_id FROM ledger_entry e
         WHERE e.receivable_id IN (SELECT id FROM r) AND e.account = 'receivable' AND e.entry_type = 'adjustment'),
      reclass AS (
        SELECT c.id, a.receivable_id, c.amount_vnd FROM ledger_entry c
          JOIN (SELECT DISTINCT receivable_id, adjustment_id FROM adj WHERE adjustment_id IS NOT NULL) a
            ON a.adjustment_id = c.adjustment_id
         WHERE c.account = 'unit_credit' AND c.entry_type = 'credit_in'),
      net AS (
        SELECT r.id, r.unit_id, r.balance_vnd,
               r.amount_vnd
               + COALESCE((SELECT SUM(amount_vnd) FROM adj WHERE adj.receivable_id = r.id), 0)
               + COALESCE((SELECT SUM(x.amount_vnd) FROM ledger_entry x JOIN adj ON x.reverses_entry_id = adj.id
                            WHERE adj.receivable_id = r.id), 0)
               - COALESCE((SELECT SUM(amount_vnd) FROM reclass WHERE reclass.receivable_id = r.id), 0)
               - COALESCE((SELECT SUM(y.amount_vnd) FROM ledger_entry y JOIN reclass ON y.reverses_entry_id = reclass.id
                            WHERE reclass.receivable_id = r.id), 0) AS net
          FROM r)
      SELECT unit_id::text, id::text AS receivable_id, balance_vnd::text AS balance, net::text
        FROM net WHERE balance_vnd > net`.execute(tx.db);
    for (const r of above.rows) {
      out.push({
        code: 'receivable_above_charge',
        unitId: r.unit_id,
        receivableId: r.receivable_id,
        detail: `còn nợ ${r.balance} > phí ròng ${r.net}`,
      });
    }

    // credit_apply legs, plus the reversals of those legs, summed per receivable and account.
    const legs = await sql<{ unit_id: string; receivable_id: string; rec: string; cred: string }>`
      SELECT e.unit_id::text, e.receivable_id::text,
             COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'receivable'), 0)::text AS rec,
             COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'unit_credit'), 0)::text AS cred
        FROM ledger_entry e
        LEFT JOIN ledger_entry o ON o.id = e.reverses_entry_id
       WHERE (e.entry_type = 'credit_apply' OR (e.entry_type = 'reversal' AND o.entry_type = 'credit_apply'))
         AND (${ids}::bigint[] IS NULL OR e.unit_id = ANY(${ids}::bigint[]))
       GROUP BY e.unit_id, e.receivable_id
      HAVING COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'receivable'), 0)
          <> COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'unit_credit'), 0)`.execute(
      tx.db,
    );
    for (const r of legs.rows) {
      out.push({
        code: 'credit_apply_unpaired',
        unitId: r.unit_id,
        receivableId: r.receivable_id,
        detail: `chân receivable ${r.rec}, chân unit_credit ${r.cred}`,
      });
    }

    const charges = await sql<{ unit_id: string; id: string; amount_vnd: string; charged: string }>`
      SELECT r.unit_id::text, r.id::text, r.amount_vnd::text,
             COALESCE(SUM(e.amount_vnd), 0)::text AS charged
        FROM receivable r
        LEFT JOIN ledger_entry e ON e.receivable_id = r.id AND e.entry_type = 'charge'
       WHERE (${ids}::bigint[] IS NULL OR r.unit_id = ANY(${ids}::bigint[]))
       GROUP BY r.id
      HAVING COALESCE(SUM(e.amount_vnd), 0) <> r.amount_vnd`.execute(tx.db);
    for (const r of charges.rows) {
      out.push({
        code: 'charge_mismatch',
        unitId: r.unit_id,
        receivableId: r.id,
        detail: `phải thu ${r.amount_vnd}, charge ${r.charged}`,
      });
    }

    // A receipt that has a unit (at entry or by assignment) books exactly its amount; reversals of it (S08) are lines of another
    // type and do not count here.
    const payments = await sql<{ unit_id: string; id: string; amount_vnd: string; booked: string }>`
      SELECT COALESCE(p.unit_id, a.unit_id)::text AS unit_id, p.id::text, p.amount_vnd::text,
             COALESCE(SUM(CASE e.entry_type WHEN 'allocation' THEN -e.amount_vnd WHEN 'credit_in' THEN e.amount_vnd END), 0)::text AS booked
        FROM payment_txn p
        LEFT JOIN payment_assignment a ON a.txn_id = p.id
        LEFT JOIN ledger_entry e ON e.txn_id = p.id
       WHERE p.kind = 'receipt' AND COALESCE(p.unit_id, a.unit_id) IS NOT NULL
         AND (${ids}::bigint[] IS NULL OR COALESCE(p.unit_id, a.unit_id) = ANY(${ids}::bigint[]))
       GROUP BY p.id, a.unit_id
      HAVING COALESCE(SUM(CASE e.entry_type WHEN 'allocation' THEN -e.amount_vnd WHEN 'credit_in' THEN e.amount_vnd END), 0)
          <> p.amount_vnd`.execute(tx.db);
    for (const r of payments.rows) {
      out.push({
        code: 'payment_unbalanced',
        unitId: r.unit_id,
        detail: `giao dịch ${r.id}: số tiền ${r.amount_vnd}, đã ghi sổ ${r.booked}`,
      });
    }

    const adjustments = await sql<{
      unit_id: string;
      id: string;
      status: string;
      amount_vnd: string;
      n: string;
      net: string;
      off: string;
    }>`
      SELECT a.unit_id::text, a.id::text, a.status::text, a.amount_vnd::text, COUNT(e.id)::text AS n,
             (COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'receivable' AND e.entry_type = 'adjustment'), 0)
              - COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'unit_credit' AND e.entry_type = 'credit_in'), 0))::text AS net,
             COUNT(e.id) FILTER (WHERE e.period_id IS DISTINCT FROM a.booking_period_id)::text AS off
        FROM adjustment a
        LEFT JOIN ledger_entry e ON e.adjustment_id = a.id
       WHERE a.kind = 'adjust_notice'
         AND (${ids}::bigint[] IS NULL OR a.unit_id = ANY(${ids}::bigint[]))
       GROUP BY a.id
      HAVING (a.status = 'approved' AND (COUNT(e.id) = 0
                OR COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'receivable' AND e.entry_type = 'adjustment'), 0)
                 - COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.account = 'unit_credit' AND e.entry_type = 'credit_in'), 0)
                   <> a.amount_vnd
                OR COUNT(e.id) FILTER (WHERE e.period_id IS DISTINCT FROM a.booking_period_id) > 0))
          OR (a.status <> 'approved' AND COUNT(e.id) > 0)`.execute(tx.db);
    for (const r of adjustments.rows) {
      out.push({
        code: 'adjustment_mismatch',
        unitId: r.unit_id,
        detail: `điều chỉnh ${r.id} (${r.status}): số ${r.amount_vnd}, ${r.n} bút toán, ròng ${r.net}, ${r.off} dòng ngoài kỳ ghi sổ`,
      });
    }
    // S08-3: every reversal line is the exact opposite of its origin (data-model §5.4; DoD S08 "tổng dòng đảo = −tổng
    // gốc"). The insert trigger enforces it; this catches lines written around it.
    const mirrors = await sql<{ unit_id: string; id: string; amount: string; origin: string }>`
      SELECT e.unit_id::text, e.id::text, e.amount_vnd::text AS amount, o.amount_vnd::text AS origin
        FROM ledger_entry e
        JOIN ledger_entry o ON o.id = e.reverses_entry_id
       WHERE e.entry_type = 'reversal'
         AND (${ids}::bigint[] IS NULL OR e.unit_id = ANY(${ids}::bigint[]))
         AND (o.amount_vnd <> -e.amount_vnd OR o.unit_id <> e.unit_id OR o.account <> e.account
              OR o.receivable_id IS DISTINCT FROM e.receivable_id)`.execute(tx.db);
    for (const r of mirrors.rows) {
      out.push({
        code: 'reversal_mismatch',
        unitId: r.unit_id,
        detail: `bút toán đảo ${r.id}: ${r.amount}, dòng gốc ${r.origin}`,
      });
    }

    // S08-3 (FR-PAY-15, AF-010): a reverse/move/refund adjustment has lines iff approved. Approved reverse/move: one
    // reversal transaction of its receipt, whose lines reverse every line of that receipt; a move also books the
    // amount again (−allocation + credit_in = amount) on its own unit. Approved refund: one refund line of −amount.
    // Everything in its booking period.
    const corrections = await sql<{
      unit_id: string;
      id: string;
      kind: string;
      status: string;
      detail: string;
    }>`
      SELECT a.unit_id::text, a.id::text, a.kind::text, a.status::text,
             concat_ws(', ',
               'đảo ' || COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.entry_type = 'reversal'), 0),
               'gốc ' || COALESCE((SELECT SUM(t.amount_vnd) FROM ledger_entry t WHERE t.txn_id = a.target_txn_id), 0),
               'ghi lại ' || COALESCE(SUM(CASE e.entry_type WHEN 'allocation' THEN -e.amount_vnd
                                                           WHEN 'credit_in' THEN e.amount_vnd END), 0),
               'hoàn ' || COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.entry_type = 'refund'), 0)) AS detail
        FROM adjustment a
        LEFT JOIN ledger_entry e ON e.adjustment_id = a.id
       WHERE a.kind IN ('reverse_payment', 'move_payment', 'refund')
         AND (${ids}::bigint[] IS NULL OR a.unit_id = ANY(${ids}::bigint[])
              -- review S83-04: a move is checked from its source unit too (the reversal lines live there)
              OR EXISTS (SELECT 1 FROM ledger_entry s
                          WHERE s.txn_id = a.target_txn_id AND s.unit_id = ANY(${ids}::bigint[])))
       GROUP BY a.id
      HAVING (a.status <> 'approved' AND COUNT(e.id) > 0)
          OR (a.status = 'approved' AND (
                COUNT(e.id) = 0
                OR COUNT(e.id) FILTER (WHERE e.period_id IS DISTINCT FROM a.booking_period_id) > 0
                OR (a.kind = 'refund' AND (COUNT(e.id) <> 1
                      OR COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.entry_type = 'refund'), 0) <> -a.amount_vnd))
                OR (a.kind IN ('reverse_payment', 'move_payment') AND (
                      (SELECT COUNT(*) FROM payment_txn p WHERE p.kind = 'reversal' AND p.reverses_txn_id = a.target_txn_id) <> 1
                      OR COUNT(e.id) FILTER (WHERE e.entry_type = 'reversal')
                         <> (SELECT COUNT(*) FROM ledger_entry t WHERE t.txn_id = a.target_txn_id)
                      OR COALESCE(SUM(e.amount_vnd) FILTER (WHERE e.entry_type = 'reversal'), 0)
                         <> -COALESCE((SELECT SUM(t.amount_vnd) FROM ledger_entry t WHERE t.txn_id = a.target_txn_id), 0)
                      OR COALESCE(SUM(CASE e.entry_type WHEN 'allocation' THEN -e.amount_vnd
                                                        WHEN 'credit_in' THEN e.amount_vnd END), 0)
                         <> CASE a.kind WHEN 'move_payment' THEN a.amount_vnd ELSE 0 END
                      OR COUNT(e.id) FILTER (WHERE e.entry_type IN ('allocation', 'credit_in')
                                               AND e.unit_id <> a.unit_id) > 0))))`.execute(tx.db);
    for (const r of corrections.rows) {
      out.push({
        code: 'adjustment_mismatch',
        unitId: r.unit_id,
        detail: `${r.kind} ${r.id} (${r.status}): ${r.detail}`,
      });
    }

    const reversed = await sql<{ unit_id: string; id: string; balance: string }>`
      SELECT r.unit_id::text, r.id::text, b.balance_vnd::text AS balance
        FROM receivable r
        JOIN v_receivable_balance b ON b.receivable_id = r.id
       WHERE (${ids}::bigint[] IS NULL OR r.unit_id = ANY(${ids}::bigint[]))
         AND b.balance_vnd <> 0
         AND EXISTS (SELECT 1 FROM ledger_entry c JOIN ledger_entry x ON x.reverses_entry_id = c.id
                      WHERE c.receivable_id = r.id AND c.entry_type = 'charge')`.execute(tx.db);
    for (const r of reversed.rows) {
      out.push({
        code: 'reversed_receivable_open',
        unitId: r.unit_id,
        receivableId: r.id,
        detail: `charge đã đảo nhưng số dư ${r.balance}`,
      });
    }

    return out;
  }
}
