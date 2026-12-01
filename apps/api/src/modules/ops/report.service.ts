import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import { AuditService, Clock, TxRunner, type TxContext } from '../../platform';
import {
  buildingFilter,
  notFound,
  visibleFor,
  visibleOf,
  type RequestInfo,
  type Visible,
} from './ops.common';
import { REPORT_NAMES, type ReportDto, type ReportName, type ReportQuery } from './report.dto';

const READ = 'report.read';
const SUMMARY = 'report.read_summary';
const TECHNICAL = 'report.read_technical';

/**
 * Who may open which report (FR-AUD-04, BR-784). `report.read` (BQL, accountant, cashier, project head) sees
 * every report in detail; `report.read_summary` (BQT) sees totals per building only; `report.read_technical`
 * (technician) sees only the operational reports, which hold counts and no money.
 */
const ACTIONS: Record<ReportName, string[]> = {
  'debt-aging-summary': [READ, SUMMARY],
  'overdue-tickets': [READ, SUMMARY, TECHNICAL],
  'overdue-maintenance': [READ, SUMMARY, TECHNICAL],
  'meter-anomalies': [READ, SUMMARY],
  'water-loss': [READ, SUMMARY],
  'qr-scans': [READ, SUMMARY],
};

interface Ctx {
  tx: TxContext;
  where: RawBuilder<boolean>;
  today: string;
  now: Date;
  /** false: group by building only (summary role). */
  detailed: boolean;
}
interface Built {
  columns: string[];
  rows: Record<string, string | number>[];
}
const BUCKETS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'];
const KINDS = [
  'missing_reading',
  'rejected_reading',
  'corrected_reading',
  'meter_replaced',
  'blocked_decrease',
];

const SCAN_COUNTERS = ['allowed', 'denied', 'recorded_out', 'backfill', 'total'];

const num = (v: unknown) => Number(v ?? 0);
const groupSql = (cols: string[]) => sql.join(cols.map((c) => sql.ref(c)));
function shape(
  keys: string[],
  counters: string[],
  rows: Record<string, unknown>[],
): Record<string, string | number>[] {
  return rows.map((r) => {
    const out: Record<string, string | number> = {};
    for (const k of keys) out[k] = String(r[k]);
    for (const c of counters) out[c] = num(r[c]);
    return out;
  });
}

const BUILDERS: Record<ReportName, (c: Ctx) => Promise<Built>> = {
  /** Open receivables by age past the due date, from `v_report_debt_aging`. */
  async 'debt-aging-summary'({ tx, where, today, detailed }) {
    const keys = detailed ? ['building_id', 'period_code'] : ['building_id'];
    const days = sql`(${today}::date - due_date)`;
    const { rows } = await sql<Record<string, unknown>>`
      SELECT ${sql.join(keys.map((k) => (k === 'building_id' ? sql`building_id::text AS building_id` : sql.ref(k))))},
             COALESCE(SUM(balance_vnd) FILTER (WHERE due_date >= ${today}::date), 0) AS current,
             COALESCE(SUM(balance_vnd) FILTER (WHERE ${days} BETWEEN 1 AND 30), 0) AS d1_30,
             COALESCE(SUM(balance_vnd) FILTER (WHERE ${days} BETWEEN 31 AND 60), 0) AS d31_60,
             COALESCE(SUM(balance_vnd) FILTER (WHERE ${days} BETWEEN 61 AND 90), 0) AS d61_90,
             COALESCE(SUM(balance_vnd) FILTER (WHERE ${days} > 90), 0) AS d90_plus,
             COALESCE(SUM(balance_vnd), 0) AS total
        FROM v_report_debt_aging WHERE ${where}
       GROUP BY ${groupSql(keys)} ORDER BY ${groupSql(keys)}`.execute(tx.db);
    return {
      columns: [...keys, ...BUCKETS, 'total'],
      rows: shape(keys, [...BUCKETS, 'total'], rows),
    };
  },

  /** Open tickets and how many are past their due time, from `v_report_ticket_open`. */
  async 'overdue-tickets'({ tx, where, now, detailed }) {
    const keys = detailed ? ['building_id', 'scope'] : ['building_id'];
    const { rows } = await sql<Record<string, unknown>>`
      SELECT ${sql.join(keys.map((k) => (k === 'building_id' ? sql`building_id::text AS building_id` : sql.ref(k))))},
             count(*) AS open, count(*) FILTER (WHERE due_at < ${now}) AS overdue
        FROM v_report_ticket_open WHERE ${where}
       GROUP BY ${groupSql(keys)} ORDER BY ${groupSql(keys)}`.execute(tx.db);
    return { columns: [...keys, 'open', 'overdue'], rows: shape(keys, ['open', 'overdue'], rows) };
  },

  /** Open maintenance tasks and how many are past their due date, from `v_report_maintenance_open`. */
  async 'overdue-maintenance'({ tx, where, today }) {
    const { rows } = await sql<Record<string, unknown>>`
      SELECT building_id::text AS building_id, count(*) AS open,
             count(*) FILTER (WHERE status = 'overdue' OR due_date < ${today}::date) AS overdue
        FROM v_report_maintenance_open WHERE ${where}
       GROUP BY building_id ORDER BY building_id`.execute(tx.db);
    return {
      columns: ['building_id', 'open', 'overdue'],
      rows: shape(['building_id'], ['open', 'overdue'], rows),
    };
  },

  /** AS-08: MTR exceptions (missing, rejected, corrected readings, replaced meters), from `v_report_meter_anomaly`. */
  async 'meter-anomalies'({ tx, where, detailed }) {
    const keys = detailed ? ['building_id', 'period_code'] : ['building_id'];
    const { rows } = await sql<Record<string, unknown>>`
      SELECT ${sql.join(keys.map((k) => (k === 'building_id' ? sql`building_id::text AS building_id` : sql.ref(k))))},
             ${sql.join(KINDS.map((k) => sql`COALESCE(SUM(n) FILTER (WHERE kind = ${k}), 0) AS ${sql.ref(k)}`))}
        FROM v_report_meter_anomaly WHERE ${where}
       GROUP BY ${groupSql(keys)} ORDER BY ${groupSql(keys)}`.execute(tx.db);
    return { columns: [...keys, ...KINDS], rows: shape(keys, KINDS, rows) };
  },

  /** FR-AUD-03: gate scans per Vietnam month, from `v_report_qr_scan`. `backfill` counts rows typed in later. */
  async 'qr-scans'({ tx, where, detailed }) {
    const keys = detailed ? ['building_id', 'month'] : ['building_id'];
    const { rows } = await sql<Record<string, unknown>>`
      SELECT ${sql.join(keys.map((k) => (k === 'building_id' ? sql`building_id::text AS building_id` : sql.ref(k))))},
             COALESCE(SUM(n) FILTER (WHERE result = 'allowed'), 0) AS allowed,
             COALESCE(SUM(n) FILTER (WHERE result LIKE 'denied%'), 0) AS denied,
             COALESCE(SUM(n) FILTER (WHERE result = 'recorded_out'), 0) AS recorded_out,
             COALESCE(SUM(n) FILTER (WHERE is_backfill), 0) AS backfill,
             COALESCE(SUM(n), 0) AS total
        FROM v_report_qr_scan WHERE ${where}
       GROUP BY ${groupSql(keys)} ORDER BY ${groupSql(keys)}`.execute(tx.db);
    return { columns: [...keys, ...SCAN_COUNTERS], rows: shape(keys, SCAN_COUNTERS, rows) };
  },

  /** FR-AI-14, BR-774: master meter against the sum of the units, locked periods, from `v_report_water_loss`. */
  async 'water-loss'({ tx, where, detailed }) {
    const keys = detailed ? ['building_id', 'period_code'] : ['building_id'];
    const counters = ['master_m3_x1000', 'units_m3_x1000', 'loss_m3_x1000', 'missing_units'];
    const { rows } = await sql<Record<string, unknown>>`
      SELECT ${sql.join(keys.map((k) => (k === 'building_id' ? sql`building_id::text AS building_id` : sql.ref(k))))},
             SUM(master_m3_x1000) AS master_m3_x1000,
             COALESCE(SUM(units_m3_x1000), 0) AS units_m3_x1000,
             SUM(loss_m3_x1000) AS loss_m3_x1000,
             COALESCE(SUM(missing_units), 0) AS missing_units,
             CASE WHEN COALESCE(SUM(master_m3_x1000) FILTER (WHERE loss_m3_x1000 IS NOT NULL), 0) > 0
                  THEN round(SUM(loss_m3_x1000) * 100.0 / SUM(master_m3_x1000) FILTER (WHERE loss_m3_x1000 IS NOT NULL), 2) END AS loss_pct
        FROM v_report_water_loss WHERE ${where}
       GROUP BY ${groupSql(keys)} ORDER BY ${groupSql(keys)}`.execute(tx.db);
    return {
      columns: [...keys, ...counters, 'loss_pct'],
      // Empty (not 0) where the figure does not exist: no master reading, or a unit reading is missing.
      rows: rows.map((r) => ({
        ...shape(keys, counters, [r])[0]!,
        master_m3_x1000: r.master_m3_x1000 === null ? '' : num(r.master_m3_x1000),
        loss_m3_x1000: r.loss_m3_x1000 === null ? '' : num(r.loss_m3_x1000),
        loss_pct: r.loss_pct === null ? '' : num(r.loss_pct),
      })),
    };
  },
};

/** A totals-only row among detailed ones: the split columns it does not have read `*` (all). */
const padRow = (row: Built['rows'][number], columns: string[]): Built['rows'][number] => {
  const out = { ...row };
  for (const c of columns) if (!(c in out)) out[c] = '*';
  return out;
};
/** Text columns left to right; building ids compare as numbers. */
function compareRows(
  a: Built['rows'][number],
  b: Built['rows'][number],
  columns: string[],
): number {
  for (const c of columns) {
    const x = a[c];
    const y = b[c];
    if (typeof x !== 'string' || typeof y !== 'string' || x === y) continue;
    return c === 'building_id' ? Number(x) - Number(y) : x < y ? -1 : 1;
  }
  return 0;
}

const isName = (name: string): name is ReportName =>
  (REPORT_NAMES as readonly string[]).includes(name);

/** `GET /reports/{name}` and its export (FR-AUD-03/04/05): aggregates only, read through report views. */
@Injectable()
export class ReportService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly clock: Clock,
    private readonly audit: AuditService,
  ) {}

  async get(
    actor: Actor,
    name: string,
    query: ReportQuery,
    requestId?: string,
  ): Promise<ReportDto> {
    if (!isName(name)) throw notFound();
    const visible = await visibleFor(this.policy, actor, ACTIONS[name], requestId);
    const detail = await this.detailScope(actor, name);
    return this.tx.run((tx) => this.build(tx, name, visible, detail, query.building_id));
  }

  /** Export is for `report.read` only (api §8.12) and is itself audited; the file holds the same aggregates. */
  async exportCsv(
    actor: Actor,
    name: string,
    query: ReportQuery,
    req: RequestInfo,
  ): Promise<{ filename: string; csv: string }> {
    if (!isName(name)) throw notFound();
    await this.policy.authorizeAction(actor, READ, req.requestId);
    const visible = await visibleFor(this.policy, actor, [READ], req.requestId);
    return this.tx.run(async (tx) => {
      const report = await this.build(tx, name, visible, visible, query.building_id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'report.export',
        objectType: 'report',
        after: { name, rows: report.rows.length, building_id: query.building_id ?? null },
        correlationId: req.requestId,
      });
      return { filename: `${name}-${report.as_of}.csv`, csv: toCsv(report) };
    });
  }

  /**
   * Buildings where the actor holds a detail action. Summary-only roles (BQT) never get the per-period / per-scope split
   * there. Computed per building, so a person who is BQT everywhere and accountant in one building sees detail only in that one.
   */
  private async detailScope(actor: Actor, name: ReportName): Promise<Visible | undefined> {
    const detail = ACTIONS[name].filter((a) => a !== SUMMARY);
    return visibleOf(await Promise.all(detail.map((a) => this.policy.scopeFor(actor, a))));
  }

  private async build(
    tx: TxContext,
    name: ReportName,
    visible: Visible,
    detail: Visible | undefined,
    buildingId?: string,
  ): Promise<ReportDto> {
    const today = this.clock.today();
    const now = this.clock.now();
    const run = (where: RawBuilder<boolean>, detailed: boolean) =>
      BUILDERS[name]({ tx, where, today, now, detailed });
    let columns: string[];
    let rows: Built['rows'];
    if (detail === undefined) {
      ({ columns, rows } = await run(buildingFilter('building_id', visible, buildingId), false));
    } else if (detail.kind === 'all') {
      ({ columns, rows } = await run(buildingFilter('building_id', visible, buildingId), true));
    } else {
      // Detail in some buildings, totals only in the rest of what the actor sees (BR-784).
      const full = await run(buildingFilter('building_id', detail, buildingId), true);
      const rest = await run(
        sql<boolean>`(${buildingFilter('building_id', visible, buildingId)}) AND building_id <> ALL(${sql.val(detail.ids)}::bigint[])`,
        false,
      );
      columns = full.columns;
      rows = [...full.rows, ...rest.rows.map((r) => padRow(r, columns))].sort((a, b) =>
        compareRows(a, b, columns),
      );
    }
    const detailed = detail !== undefined;
    const totals: Record<string, number> = {};
    for (const c of columns)
      if (rows.some((r) => typeof r[c] === 'number'))
        totals[c] = rows.reduce(
          (sum, r) => sum + (typeof r[c] === 'number' ? (r[c] as number) : 0),
          0,
        );
    return { name, as_of: today, detail: detailed ? 'full' : 'summary', columns, rows, totals };
  }
}

/** A leading `= + - @`, tab or CR (also the full-width forms Excel folds to them) starts a formula. */
const FORMULA_START = /^[=+\-@\t\r＝＋－＠]/;

/** UTF-8 with BOM so Excel reads Vietnamese text; a leading formula character is escaped against formula injection. */
export function toCsv(report: Pick<ReportDto, 'columns' | 'rows'>): string {
  const cell = (v: string | number | undefined) => {
    let t = v === undefined ? '' : String(v);
    if (FORMULA_START.test(t) && typeof v === 'string') t = `'${t}`;
    return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  const lines = [report.columns.join(',')];
  for (const row of report.rows) lines.push(report.columns.map((c) => cell(row[c])).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}
