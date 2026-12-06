import { Injectable } from '@nestjs/common';
import { type RawBuilder, sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import { Clock, TxRunner, type TxContext } from '../../platform';
import { ConfigReader } from '../cfg';
import { BookingPeriodSource } from './booking-period.source';
import { ResidencyHistoryReader, UnitAreaReader, UnitCodeReader } from '../res';
import {
  AGING_BUCKETS,
  type AgingBucketsDto,
  type DebtAgingDto,
  type DebtAgingQuery,
  type DebtAgingRowDto,
  type ListReceivablesQuery,
  type ListUnitReceiptsQuery,
  type ReceivableListDto,
  type UnitCreditDto,
  type UnitDebtHistoryDto,
  type UnitReceiptListDto,
} from './debt.dto';
import { DEFAULT_LIMIT, ID, dateText, decodeCursor, encodeCursor, notFound } from './pay.common';

export const RECEIVABLE_READ = 'receivable.read';
export const RECEIVABLE_READ_OWN = 'receivable.read_own';
export const REPORT_READ = 'report.read';

/** What the caller may read of the debt: whole project, some buildings, some units (read_own). */
interface DebtVisibility {
  all: boolean;
  buildings: string[];
  units: string[];
  /**
   * LC-05 (D-177): units read only through `receivable.read_own`. A resident sees the periods that overlap their
   * current relation with the unit (period cutoff on or after its first day), not the debt of an earlier household;
   * the debt still belongs to the unit (FR-RES-07). Empty for staff.
   */
  own: string[];
}

/** Per own unit: the first day of the caller's current relation and the periods they may see. */
interface OwnWindow {
  since: string;
  periodIds: string[];
}

/** One group of the aging report (key null: empty page) with the totals over every group in scope. */
interface AgingSqlRow {
  key: string | null;
  current: string;
  d1_30: string;
  d31_60: string;
  d61_90: string;
  d90_plus: string;
  all_current: string;
  all_d1_30: string;
  all_d31_60: string;
  all_d61_90: string;
  all_d90_plus: string;
}

interface ReceivableRow {
  receivable_id: string;
  unit_id: string;
  building_id: string;
  period_id: string;
  fee_type_id: string;
  due_date: string;
  original_vnd: string;
  balance_vnd: string;
}

/**
 * Reading the debt (FR-RES-07, FR-PAY-10, FR-AUD-03): open receivables, a unit's Dư có and receipts, and the aging
 * report. Every number comes from the PAY views over the ledger (INV-4); FEE tables are never read: fee type names
 * come from CFG. Staff see their buildings, a resident only the unit they live in (`receivable.read_own`).
 */
@Injectable()
export class DebtService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly config: ConfigReader,
    private readonly units: UnitAreaReader,
    private readonly codes: UnitCodeReader,
    private readonly residencies: ResidencyHistoryReader,
    private readonly clock: Clock,
    private readonly periods: BookingPeriodSource,
  ) {}

  /** Merges `receivable.read` and `receivable.read_own`; 403 when the role has neither. */
  private async visibility(actor: Actor, requestId?: string): Promise<DebtVisibility> {
    const out: DebtVisibility = { all: false, buildings: [], units: [], own: [] };
    let granted = false;
    for (const action of [RECEIVABLE_READ, RECEIVABLE_READ_OWN]) {
      const scope = await this.enforcer.scopeFor(actor, action);
      if (scope.kind === 'all') out.all = true;
      else if (scope.kind === 'buildings') {
        out.buildings.push(...scope.ids);
        out.units.push(...(scope.unitIds ?? []));
      } else if (scope.kind === 'units') {
        out.units.push(...scope.ids);
        if (action === RECEIVABLE_READ_OWN) out.own.push(...scope.ids);
      } else continue;
      granted = true;
    }
    if (!granted) await this.enforcer.authorizeAction(actor, RECEIVABLE_READ, requestId);
    // A whole-project scope already shows every period; a building scope shows its own units through the
    // building clause, so only units in other buildings keep the resident window.
    if (out.all) out.own = [];
    else out.own = [...new Set(out.own)];
    return out;
  }

  /**
   * LC-05: the window of each own unit. A unit with no current relation of this person (or no person on the
   * account) gets an empty window, so nothing of it is shown.
   */
  private async ownWindows(
    tx: TxContext,
    actor: Actor,
    units: readonly string[],
  ): Promise<Map<string, OwnWindow>> {
    const out = new Map<string, OwnWindow>();
    if (units.length === 0) return out;
    const today = this.clock.today();
    for (const unitId of units) {
      const since =
        actor.personId === undefined
          ? null
          : await this.residencies.effectiveSince(tx, actor.personId, unitId, today);
      if (since === null || actor.personId === undefined) {
        out.set(unitId, { since: '9999-12-31', periodIds: [] });
        continue;
      }
      // Every approved relation of the person with the unit (owner then tenant keeps the earlier periods).
      const spans = await this.residencies.personWindows(tx, actor.personId, unitId);
      const first = spans[0]?.validFrom ?? since;
      const ids = await sql<{ period_id: string }>`
        SELECT DISTINCT period_id::text AS period_id FROM receivable
         WHERE unit_id = ${unitId}::bigint`.execute(tx.db);
      const periodIds: string[] = [];
      for (const { period_id } of ids.rows) {
        const p = await this.periods.get(tx, period_id);
        if (p?.cutoffDate === undefined || p.periodStart === undefined) continue;
        // A period overlapping none of the person's relations belongs to another household.
        const overlaps = spans.some(
          (w) =>
            p.cutoffDate! >= w.validFrom && (w.validTo === null || p.periodStart! <= w.validTo),
        );
        if (overlaps) periodIds.push(period_id);
      }
      out.set(unitId, { since: first < since ? first : since, periodIds });
    }
    return out;
  }

  private filter(v: DebtVisibility, windows?: Map<string, OwnWindow>): RawBuilder<boolean> {
    if (v.all) return sql<boolean>`true`;
    const parts: RawBuilder<boolean>[] = [];
    if (v.buildings.length > 0)
      parts.push(sql<boolean>`r.building_id = ANY(${sql.val(v.buildings)}::bigint[])`);
    const plain = v.units.filter((u) => !v.own.includes(u));
    if (plain.length > 0) parts.push(sql<boolean>`r.unit_id = ANY(${sql.val(plain)}::bigint[])`);
    for (const u of v.own) {
      const ids = windows?.get(u)?.periodIds ?? [];
      if (ids.length > 0) {
        parts.push(
          sql<boolean>`(r.unit_id = ${u}::bigint AND r.period_id = ANY(${sql.val(ids)}::bigint[]))`,
        );
      }
    }
    return parts.length === 0 ? sql<boolean>`false` : sql<boolean>`(${sql.join(parts, sql` OR `)})`;
  }

  private allows(v: DebtVisibility, unitId: string, buildingId: string): boolean {
    return v.all || v.buildings.includes(buildingId) || v.units.includes(unitId);
  }

  async listReceivables(
    actor: Actor,
    query: ListReceivablesQuery,
    requestId?: string,
  ): Promise<ReceivableListDto> {
    const vis = await this.visibility(actor, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const today = this.clock.today();
    return this.tx.run(async (tx) => {
      const windows = await this.ownWindows(tx, actor, vis.own);
      const conds: RawBuilder<boolean>[] = [this.filter(vis, windows)];
      if ((query.status ?? 'open') === 'open') conds.push(sql<boolean>`r.balance_vnd > 0`);
      if (query.unit_id !== undefined)
        conds.push(sql<boolean>`r.unit_id = ${query.unit_id}::bigint`);
      if (query.building_id !== undefined) {
        conds.push(sql<boolean>`r.building_id = ${query.building_id}::bigint`);
      }
      if (query.period_id !== undefined)
        conds.push(sql<boolean>`r.period_id = ${query.period_id}::bigint`);
      if (after !== undefined) conds.push(sql<boolean>`r.receivable_id > ${after}::bigint`);
      const rows = await sql<ReceivableRow>`
        SELECT r.receivable_id::text AS receivable_id, r.unit_id::text AS unit_id,
               r.building_id::text AS building_id, r.period_id::text AS period_id,
               r.fee_type_id::text AS fee_type_id, to_char(r.due_date, 'YYYY-MM-DD') AS due_date,
               r.original_vnd::text AS original_vnd, r.balance_vnd::text AS balance_vnd
          FROM v_receivable_balance r
         WHERE ${sql.join(conds, sql` AND `)}
         ORDER BY r.receivable_id
         LIMIT ${limit + 1}`.execute(tx.db);
      const types = new Map((await this.config.feeTypes(tx)).map((t) => [t.id, t]));
      const page = rows.rows.slice(0, limit);
      return {
        items: page.map((r) => ({
          id: r.receivable_id,
          unit_id: r.unit_id,
          building_id: r.building_id,
          period_id: r.period_id,
          fee_type_id: r.fee_type_id,
          fee_type_code: types.get(r.fee_type_id)?.code ?? '',
          fee_type_name: types.get(r.fee_type_id)?.name ?? '',
          due_date: r.due_date,
          original_vnd: Number(r.original_vnd),
          balance_vnd: Number(r.balance_vnd),
          overdue: Number(r.balance_vnd) > 0 && r.due_date < today,
        })),
        next_cursor:
          rows.rows.length > limit
            ? encodeCursor(String(page[page.length - 1]?.receivable_id))
            : null,
      };
    });
  }

  /** The unit if it exists and the caller may read it; otherwise 404 (missing and out of scope answer alike). */
  private async visibleUnit(
    actor: Actor,
    id: string,
    requestId?: string,
  ): Promise<{ unitId: string; buildingId: string; own: boolean }> {
    const vis = await this.visibility(actor, requestId);
    if (!ID.test(id)) throw notFound();
    const unit = await this.tx.run((tx) => this.units.get(tx, id));
    if (!unit || !this.allows(vis, unit.unitId, unit.buildingId)) throw notFound();
    return {
      ...unit,
      own: vis.own.includes(unit.unitId) && !vis.buildings.includes(unit.buildingId),
    };
  }

  async credit(actor: Actor, id: string, requestId?: string): Promise<UnitCreditDto> {
    const unit = await this.visibleUnit(actor, id, requestId);
    const today = this.clock.today();
    return this.tx.run(async (tx) => {
      if (unit.own) {
        // LC-05: a resident's totals cover only the periods of their own window; Dư có belongs to the unit.
        const ids =
          (await this.ownWindows(tx, actor, [unit.unitId])).get(unit.unitId)?.periodIds ?? [];
        const mine = await sql<{
          receivable: string;
          overdue: string;
          credit: string;
          prior: string;
        }>`
          SELECT COALESCE((SELECT SUM(balance_vnd) FROM v_receivable_balance
                            WHERE unit_id = ${unit.unitId}::bigint AND period_id = ANY(${sql.val(ids)}::bigint[])), 0)::text AS receivable,
                 COALESCE((SELECT SUM(balance_vnd) FROM v_receivable_balance
                            WHERE unit_id = ${unit.unitId}::bigint AND period_id = ANY(${sql.val(ids)}::bigint[])
                              AND balance_vnd > 0 AND due_date < ${today}::date), 0)::text AS overdue,
                 COALESCE((SELECT SUM(amount_vnd) FROM ledger_entry
                            WHERE unit_id = ${unit.unitId}::bigint AND account = 'unit_credit'), 0)::text AS credit,
                 COALESCE((SELECT SUM(balance_vnd) FROM v_receivable_balance
                            WHERE unit_id = ${unit.unitId}::bigint AND balance_vnd > 0
                              AND NOT (period_id = ANY(${sql.val(ids)}::bigint[]))), 0)::text AS prior`.execute(
          tx.db,
        );
        return {
          unit_id: unit.unitId,
          receivable_vnd: Number(mine.rows[0]?.receivable ?? 0),
          credit_vnd: Number(mine.rows[0]?.credit ?? 0),
          overdue_vnd: Number(mine.rows[0]?.overdue ?? 0),
          // D-178: one total only, so the resident knows a payment may first settle the unit's older debt.
          prior_vnd: Number(mine.rows[0]?.prior ?? 0),
        };
      }
      const bal = await sql<{ receivable: string; credit: string }>`
        SELECT COALESCE(SUM(amount_vnd) FILTER (WHERE account = 'receivable'), 0)::text AS receivable,
               COALESCE(SUM(amount_vnd) FILTER (WHERE account = 'unit_credit'), 0)::text AS credit
          FROM ledger_entry WHERE unit_id = ${unit.unitId}::bigint`.execute(tx.db);
      const over = await sql<{ overdue: string }>`
        SELECT COALESCE(SUM(balance_vnd), 0)::text AS overdue FROM v_receivable_balance
         WHERE unit_id = ${unit.unitId}::bigint AND balance_vnd > 0 AND due_date < ${today}::date`.execute(
        tx.db,
      );
      return {
        unit_id: unit.unitId,
        receivable_vnd: Number(bal.rows[0]?.receivable ?? 0),
        credit_vnd: Number(bal.rows[0]?.credit ?? 0),
        overdue_vnd: Number(over.rows[0]?.overdue ?? 0),
      };
    });
  }

  /**
   * `GET /units/{id}/debt-history` (FR-RES-07): the debt belongs to the unit, not to a person. Per billing period the
   * original and outstanding amount from the PAY ledger view, beside the unit's relations over time, so a change of
   * owner or tenant changes none of the figures. Staff only (receivable.read, api §8.2); a resident reads the
   * open debt of their unit through GET /receivables. No person name or contact (PII stays in RES).
   */
  async debtHistory(actor: Actor, id: string, requestId?: string): Promise<UnitDebtHistoryDto> {
    if (!ID.test(id)) throw notFound();
    await this.enforcer.authorizeObject(
      actor,
      RECEIVABLE_READ,
      async () => {
        const unit = await this.tx.run((tx) => this.units.get(tx, id));
        return unit
          ? { type: 'debt_history', id, buildingId: unit.buildingId, unitId: unit.unitId }
          : undefined;
      },
      requestId,
    );
    return this.tx.run(async (tx) => {
      const rels = await this.residencies.forUnit(tx, id);
      const rows = await sql<{
        period_id: string;
        first_due: string;
        original_vnd: string;
        balance_vnd: string;
      }>`
        SELECT period_id::text AS period_id, to_char(MIN(due_date), 'YYYY-MM-DD') AS first_due,
               SUM(original_vnd)::text AS original_vnd, SUM(balance_vnd)::text AS balance_vnd
          FROM v_receivable_balance WHERE unit_id = ${id}::bigint
         GROUP BY period_id ORDER BY MIN(due_date), period_id`.execute(tx.db);
      return {
        unit_id: id,
        residencies: rels.map((r) => ({
          id: r.id,
          type: r.type,
          status: r.status,
          valid_from: r.validFrom,
          valid_to: r.validTo,
        })),
        periods: rows.rows.map((r) => ({
          period_id: r.period_id,
          first_due_date: r.first_due,
          original_vnd: Number(r.original_vnd),
          balance_vnd: Number(r.balance_vnd),
          residency_ids: rels
            .filter(
              (x) => x.validFrom <= r.first_due && (x.validTo === null || r.first_due <= x.validTo),
            )
            .map((x) => x.id),
        })),
      };
    });
  }

  /** Receipts booked to the unit, newest first (AF-022, PROPOSAL). No payer name, no staff member. */
  async receipts(
    actor: Actor,
    id: string,
    query: ListUnitReceiptsQuery,
    requestId?: string,
  ): Promise<UnitReceiptListDto> {
    const unit = await this.visibleUnit(actor, id, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      const { db } = tx;
      // LC-05: a resident sees the receipts booked since their current relation began, not an earlier household's.
      const since = unit.own
        ? ((await this.ownWindows(tx, actor, [unit.unitId])).get(unit.unitId)?.since ??
          '9999-12-31')
        : undefined;
      let q = db
        .selectFrom('payment_txn as p')
        .select([
          'p.id',
          'p.receipt_no',
          'p.amount_vnd',
          'p.method',
          dateText('p.received_date').as('received_date'),
        ])
        .where('p.kind', '=', 'receipt')
        .where('p.id', 'in', (eb) =>
          eb
            .selectFrom('ledger_entry')
            .select('txn_id')
            .where('unit_id', '=', unit.unitId)
            .where('entry_type', 'in', ['allocation', 'credit_in'])
            .where('txn_id', 'is not', null),
        )
        .orderBy('p.id', 'desc')
        .limit(limit + 1);
      if (after !== undefined) q = q.where('p.id', '<', after);
      if (since !== undefined) q = q.where('p.received_date', '>=', since as unknown as Date);
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      const lines =
        page.length === 0
          ? []
          : await db
              .selectFrom('ledger_entry')
              .select(['txn_id', 'entry_type', 'receivable_id', 'amount_vnd'])
              .where(
                'txn_id',
                'in',
                page.map((r) => r.id),
              )
              .where('unit_id', '=', unit.unitId)
              .where('entry_type', 'in', ['allocation', 'credit_in'])
              .orderBy('id')
              .execute();
      return {
        items: page.map((r) => {
          const mine = lines.filter((l) => String(l.txn_id) === String(r.id));
          return {
            id: String(r.id),
            receipt_no: r.receipt_no,
            amount_vnd: Number(r.amount_vnd),
            method: r.method,
            received_date: r.received_date,
            allocations: mine
              .filter((l) => l.entry_type === 'allocation')
              .map((l) => ({
                receivable_id: String(l.receivable_id),
                amount_vnd: -Number(l.amount_vnd),
              })),
            credit_in_vnd: mine
              .filter((l) => l.entry_type === 'credit_in')
              .reduce((s, l) => s + Number(l.amount_vnd), 0),
          };
        }),
        next_cursor: rows.length > limit ? encodeCursor(String(page[page.length - 1]?.id)) : null,
      };
    });
  }

  /**
   * `GET /reports/debt-aging` (FR-PAY-10): the open debt split by days past due at `as_of` (not yet due, 1–30,
   * 31–60, 61–90, over 90), grouped by building, period or unit. `totals` and `total_vnd` equal the sum of the
   * balance view over the caller's scope and filters, also when `rows` is one page.
   */
  async debtAging(actor: Actor, query: DebtAgingQuery, requestId?: string): Promise<DebtAgingDto> {
    await this.enforcer.authorizeAction(actor, REPORT_READ, requestId);
    const scope = await this.enforcer.scopeFor(actor, REPORT_READ);
    // Only today: balances come from the current ledger view, so another date would be wrong (QS-02).
    const asOf = this.clock.today();
    const group = query.group_by ?? 'tower';
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const keyCol = {
      tower: sql`r.building_id`,
      period: sql`r.period_id`,
      apartment: sql`r.unit_id`,
    }[group];
    return this.tx.run(async (tx) => {
      const conds: RawBuilder<boolean>[] = [sql<boolean>`r.balance_vnd > 0`];
      if (scope.kind === 'buildings') {
        conds.push(sql<boolean>`r.building_id = ANY(${sql.val(scope.ids)}::bigint[])`);
      } else if (scope.kind !== 'all') {
        conds.push(sql<boolean>`false`);
      }
      if (query.building_id !== undefined) {
        conds.push(sql<boolean>`r.building_id = ${query.building_id}::bigint`);
      }
      if (query.period_id !== undefined)
        conds.push(sql<boolean>`r.period_id = ${query.period_id}::bigint`);
      const paged = group === 'apartment';
      const days = sql`(${asOf}::date - r.due_date)`;
      const pageCond =
        paged && after !== undefined ? sql<boolean>`g.id > ${after}::bigint` : sql<boolean>`true`;
      // One statement, so the totals (every group, whatever the cursor) and the page share a snapshot.
      const res = await sql<AgingSqlRow>`
        WITH grouped AS (
          SELECT ${keyCol} AS id,
                 COALESCE(SUM(r.balance_vnd) FILTER (WHERE r.due_date >= ${asOf}::date), 0) AS current,
                 COALESCE(SUM(r.balance_vnd) FILTER (WHERE ${days} BETWEEN 1 AND 30), 0) AS d1_30,
                 COALESCE(SUM(r.balance_vnd) FILTER (WHERE ${days} BETWEEN 31 AND 60), 0) AS d31_60,
                 COALESCE(SUM(r.balance_vnd) FILTER (WHERE ${days} BETWEEN 61 AND 90), 0) AS d61_90,
                 COALESCE(SUM(r.balance_vnd) FILTER (WHERE ${days} > 90), 0) AS d90_plus
            FROM v_receivable_balance r
           WHERE ${sql.join(conds, sql` AND `)}
           GROUP BY ${keyCol}
        ), totals AS (
          SELECT COALESCE(SUM(current), 0) AS current, COALESCE(SUM(d1_30), 0) AS d1_30,
                 COALESCE(SUM(d31_60), 0) AS d31_60, COALESCE(SUM(d61_90), 0) AS d61_90,
                 COALESCE(SUM(d90_plus), 0) AS d90_plus
            FROM grouped
        ), page AS (
          SELECT * FROM grouped g WHERE ${pageCond}
           ORDER BY g.id ${paged ? sql`LIMIT ${limit + 1}` : sql``}
        )
        SELECT p.id::text AS key, p.current::text AS current, p.d1_30::text AS d1_30,
               p.d31_60::text AS d31_60, p.d61_90::text AS d61_90, p.d90_plus::text AS d90_plus,
               t.current::text AS all_current, t.d1_30::text AS all_d1_30,
               t.d31_60::text AS all_d31_60, t.d61_90::text AS all_d61_90,
               t.d90_plus::text AS all_d90_plus
          FROM totals t LEFT JOIN page p ON true
         ORDER BY p.id`.execute(tx.db);
      // A page past the last group still returns one row (key null) that carries the totals.
      const groups = res.rows.filter((r): r is AgingSqlRow & { key: string } => r.key !== null);
      const page = paged ? groups.slice(0, limit) : groups;
      const labels =
        group === 'apartment'
          ? await this.codes.codesOf(
              tx,
              page.map((r) => r.key),
            )
          : new Map<string, string>();
      const sum = (b: AgingBucketsDto) => AGING_BUCKETS.reduce((s, k) => s + b[k], 0);
      const first = res.rows[0];
      const totals: AgingBucketsDto = {
        current: Number(first?.all_current ?? 0),
        d1_30: Number(first?.all_d1_30 ?? 0),
        d31_60: Number(first?.all_d31_60 ?? 0),
        d61_90: Number(first?.all_d61_90 ?? 0),
        d90_plus: Number(first?.all_d90_plus ?? 0),
      };
      const rows: DebtAgingRowDto[] = page.map((r) => {
        const buckets = {
          current: Number(r.current),
          d1_30: Number(r.d1_30),
          d31_60: Number(r.d31_60),
          d61_90: Number(r.d61_90),
          d90_plus: Number(r.d90_plus),
        };
        return { key: r.key, label: labels.get(r.key) ?? null, buckets, total_vnd: sum(buckets) };
      });
      return {
        as_of: asOf,
        group_by: group,
        rows,
        totals,
        total_vnd: sum(totals),
        next_cursor:
          paged && groups.length > limit ? encodeCursor(String(page[page.length - 1]?.key)) : null,
      };
    });
  }
}
