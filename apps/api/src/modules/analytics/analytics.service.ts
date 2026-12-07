import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type ScopeFilter } from '../../auth';
import { AppError, AuditService, Clock, TxRunner, type TxContext } from '../../platform';
import { ANOMALY_FLAG_READ, WaterForecastService } from '../ai';
import { TICKET_OBJECT_TYPE, TicketBoardReader, TicketService } from '../tkt';
import { AnalyticsData, type Snapshot } from './analytics.data';
import type {
  AnomaliesDto,
  MetricMetaDto,
  TicketTrendPointDto,
  AnomalyRowDto,
  BuildingSeriesDto,
  DebtBucketDto,
  FlagTicketDto,
  HeatmapDto,
  OverviewDto,
  PeerStripDto,
  TicketBuildingDto,
  TicketCategoryDto,
  UnitDetailDto,
  Utility,
} from './analytics.dto';
import type {
  AnalyticsQuery,
  AnomaliesQuery,
  HeatmapQuery,
  SeriesQuery,
  UnitQuery,
} from './analytics.dto';
import { fmt1, peerGroupText } from './explain';
import {
  MIN_GROUP,
  band,
  peerOutlier,
  round,
  shiftPeriod,
  vacantUsage,
  windowStats,
} from './metrics';
import { peerHousehold, peerStrip, unitMetrics } from './unit-metrics';

/** Same reader set as the A3 flags (BQL_HEAD, ACCOUNTANT, TECH): no new grant. */
const READ = ANOMALY_FLAG_READ;
/** Finance and ticket figures need the report grant too; without it they are `null`. */
const REPORT = 'report.read';
/** The BQT representative reads the overview (counts and totals only) through this summary grant. */
const REPORT_SUMMARY = 'report.read_summary';
/** Ticket lists of the service desk (BQL head, CSKH): the CSKH reads the ticket block of the overview through it. */
const TICKET_READ = `${TICKET_OBJECT_TYPE}.read`;
/** Narrow grant of F6 (D-181): BQL head, building scope. Re-used to file the ticket of a flag (E3). */
const TICKET_ACTION = `${TICKET_OBJECT_TYPE}.create_leak_check`;
/** Start of the ticket text; also the key that stops a second open leak-check ticket of a unit. */
const TICKET_PREFIX = '[Kiểm tra rò rỉ]';
const LABEL = 'cần kiểm tra';
const DATA_LABEL = 'Dữ liệu giả lập';
const UNIT_LABEL: Record<Utility, string> = { water: 'm³', elec: 'kWh' };
const RULE_TEXT: Record<string, string> = {
  zscore: 'lệch xa mức thường dùng',
  jump: 'tăng đột biến so với trung bình',
  zero_streak: 'bằng 0 nhiều kỳ liền, đồng hồ có thể kẹt',
};
interface OverviewScopes {
  ops: ScopeFilter;
  fin: ScopeFilter;
  tickets: ScopeFilter;
}
type RequestInfo = Parameters<TicketService['create']>[2];

export const sum = (v: readonly (number | null)[]): number | null => {
  const real = v.filter((x): x is number => x !== null);
  return real.length === 0 ? null : real.reduce((a, b) => a + b, 0);
};
const r2 = (n: number | null) => (n === null ? null : round(n, 2));
const pctChange = (now: number | null, before: number | null) =>
  now === null || before === null || before === 0
    ? null
    : round(((now - before) / before) * 100, 1);
const dayNo = (d: Date | string) => Math.floor(new Date(d).getTime() / 86_400_000);

export function visibleBuildings(scope: ScopeFilter, snap: Snapshot): string[] {
  const all = [...new Set(snap.units.map((u) => u.buildingId))];
  if (scope.kind === 'all') return all;
  if (scope.kind === 'buildings') return all.filter((b) => scope.ids.includes(b));
  return [];
}

/** Share of the master meter not seen at the units (BR-774), % with 2 decimals; null when it cannot be told. */
export function lossPercent(
  master: number | null,
  units: readonly (number | null)[],
): number | null {
  if (master === null || master <= 0 || units.some((v) => v === null)) return null;
  const s = (units as number[]).reduce((a, b) => a + b, 0);
  return round(((master - s) / master) * 100, 2);
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly data: AnalyticsData,
    private readonly clock: Clock,
    private readonly forecast: WaterForecastService,
    private readonly board: TicketBoardReader,
    private readonly tickets: TicketService,
    private readonly audit: AuditService,
  ) {}

  /** Role check first (403), then the scope; a building outside it answers like a missing one (404). */
  private async access(actor: Actor, requestId?: string): Promise<ScopeFilter> {
    await this.policy.authorizeAction(actor, READ, requestId);
    return this.policy.scopeFor(actor, READ);
  }

  /**
   * Overview: three blocks, each with its own grant and building scope (no new grant, no unit-level data in the payload).
   * operations = `anomaly_flag.read` (or the BQT summary grant), finance = `report.read` (or the summary grant),
   * tickets = finance or `ticket.read` (the CSKH sees the ticket trend only). No block at all = 403 + audit.
   */
  private async accessOverview(actor: Actor, requestId?: string): Promise<OverviewScopes> {
    const own = await this.policy.scopeFor(actor, READ);
    const report = await this.policy.scopeFor(actor, REPORT);
    const summary = await this.policy.scopeFor(actor, REPORT_SUMMARY);
    const tickets = await this.policy.scopeFor(actor, TICKET_READ);
    const ops = own.kind !== 'none' ? own : summary;
    // Finance rides on the operations view (as before): report.read alone (TREASURER, SYSADMIN) does not open the overview.
    const fin = ops.kind === 'none' ? summary : report.kind !== 'none' ? report : summary;
    if (ops.kind === 'none' && fin.kind === 'none' && tickets.kind === 'none')
      await this.policy.authorizeAction(actor, READ, requestId); // 403 + authz.denied audit
    return { ops, fin, tickets };
  }

  private buildings(scope: ScopeFilter, snap: Snapshot, buildingId?: string): string[] {
    const ids = visibleBuildings(scope, snap);
    if (buildingId !== undefined) {
      if (!ids.includes(buildingId)) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tòa');
      return [buildingId];
    }
    if (ids.length === 0) throw new AppError(404, 'NOT_FOUND', 'Không có tòa trong phạm vi');
    return ids;
  }

  private period(snap: Snapshot, code?: string): number {
    const k = code === undefined ? snap.latestIndex() : snap.indexOf(code);
    if (k < 0) throw new AppError(422, 'PERIOD_NO_READINGS', 'Kỳ chưa có chỉ số nào được nhập');
    return k;
  }

  /** Totals of a utility over some units for every period. */
  private totals(snap: Snapshot, utility: Utility, unitIds: string[]): (number | null)[] {
    return snap.periods.map((_, i) =>
      sum(unitIds.map((id) => snap.data(utility).units.get(id)?.[i] ?? null)),
    );
  }

  // ---------------------------------------------------------------- overview
  async overview(actor: Actor, q: AnalyticsQuery, requestId?: string): Promise<OverviewDto> {
    const scopes = await this.accessOverview(actor, requestId);
    return this.tx.run(async (tx) => {
      const snap = await this.data.load(tx);
      const { buildings, ops, fin, tk } = this.overviewBuildings(scopes, snap, q.building_id);
      const k = this.period(snap, q.period_code);
      const code = snap.periods[k]!;
      const prevCode = k > 0 ? snap.periods[k - 1]! : null;
      const yoyCode = snap.indexOf(shiftPeriod(code, -12)) >= 0 ? shiftPeriod(code, -12) : null;
      const units = this.unitsOf(snap, ops);
      const ids = units.map((u) => u.unitId);
      const water = this.totals(snap, 'water', ids);
      const elec = this.totals(snap, 'elec', ids);
      const loss = snap.periods.map((_, i) =>
        ops.length === 0 ? null : this.lossAt(snap, ops, i),
      );
      const occupied = units.filter((u) => u.occupancy === 'occupied').length;
      const occupancy = units.length === 0 ? null : round((occupied / units.length) * 100, 1);

      let debt: number | null = null;
      let aging: DebtBucketDto[] | null = null;
      let debtUnits = 0;
      let collectionAt: (c: string) => number | null = () => null;
      let billedUnitsAt: (c: string) => number = () => 0;
      let rows: {
        period_code: string;
        unit_id: string;
        due_date: Date | null;
        original_vnd: string | number;
        balance_vnd: string | number;
      }[] = [];
      if (fin.length > 0) {
        rows = (await tx.db
          .selectFrom('v_analytics_receivable_period')
          .select(['period_code', 'unit_id', 'due_date', 'original_vnd', 'balance_vnd'])
          .where('building_id', 'in', fin)
          .execute()) as unknown as typeof rows;
        collectionAt = (c) => {
          const rs = rows.filter((x) => x.period_code === c);
          const orig = rs.reduce((t, x) => t + Number(x.original_vnd), 0);
          const left = rs.reduce((t, x) => t + Number(x.balance_vnd), 0);
          return orig > 0 ? round(((orig - left) / orig) * 100, 1) : null;
        };
        billedUnitsAt = (c) =>
          new Set(rows.filter((x) => x.period_code === c).map((x) => x.unit_id)).size;
        const today = dayNo(this.clock.today());
        const buckets = new Map<string, number>(
          ['0-30', '31-60', '61-90', '90+'].map((b) => [b, 0]),
        );
        debt = 0;
        const owing = new Set<string>();
        for (const r of rows) {
          const bal = Number(r.balance_vnd);
          if (bal <= 0) continue;
          debt += bal;
          owing.add(String(r.unit_id));
          const late = today - dayNo(r.due_date!);
          if (late <= 0) continue; // not due yet: part of the total, not of the aging
          const b = late <= 30 ? '0-30' : late <= 60 ? '31-60' : late <= 90 ? '61-90' : '90+';
          buckets.set(b, buckets.get(b)! + bal);
        }
        aging = [...buckets].map(([bucket, vnd]) => ({ bucket, vnd }));
        debtUnits = owing.size;
      }

      let overdue: number | null = null;
      let trend: TicketTrendPointDto[] = [];
      let byBuilding: TicketBuildingDto[] = [];
      let byCategory: TicketCategoryDto[] = [];
      const from12 = Math.max(0, k - 11);
      const codes12 = snap.periods.slice(from12, k + 1);
      if (tk.length > 0) {
        const open = await tx.db
          .selectFrom('v_report_ticket_open')
          .select(['building_id', 'due_at'])
          .where('building_id', 'in', tk)
          .execute();
        const now = this.clock.now().getTime();
        const late = open.filter((t) => t.due_at !== null && t.due_at.getTime() < now);
        overdue = late.length;
        const months = await tx.db
          .selectFrom('v_analytics_ticket_month')
          .select(['building_id', 'month_code', 'event', 'n'])
          .where('building_id', 'in', tk)
          .where('month_code', 'in', codes12)
          .execute();
        const at = (m: string, e: string, b?: string) =>
          months
            .filter(
              (x) =>
                x.month_code === m &&
                x.event === e &&
                (b === undefined || String(x.building_id) === b),
            )
            .reduce((t, x) => t + Number(x.n), 0);
        // UX-6: which building has the late tickets (as of today) and what it filed and closed this month.
        const bcode = (b: string) => snap.units.find((u) => u.buildingId === b)?.buildingCode ?? b;
        byBuilding = tk
          .map((b) => ({
            building_id: b,
            building_code: bcode(b),
            created: at(code, 'created', b),
            closed: at(code, 'closed', b),
            overdue: late.filter((t) => String(t.building_id) === b).length,
          }))
          .sort((x, y) => y.overdue - x.overdue || x.building_code.localeCompare(y.building_code));
        const before = shiftPeriod(code, -1);
        const cats = new Map<string, TicketCategoryDto>();
        for (const r of await this.board.createdByCategoryMonth(tk, [code, before])) {
          const row = cats.get(r.category) ?? { category: r.category, created: 0, created_prev: 0 };
          if (r.month === code) row.created += r.n;
          else row.created_prev += r.n;
          cats.set(r.category, row);
        }
        byCategory = [...cats.values()].sort(
          (x, y) => y.created - x.created || y.created_prev - x.created_prev,
        );
        trend = codes12.map((m) => ({
          period_code: m,
          created: at(m, 'created'),
          closed: at(m, 'closed'),
        }));
      }

      const flags =
        ops.length === 0
          ? []
          : await tx.db
              .selectFrom('v_analytics_flag')
              .select('flag_id')
              .where('building_id', 'in', ops)
              .where('status', '=', 'open')
              .execute();
      const last12 = (v: (number | null)[]) => v.slice(from12, k + 1);
      const collection = fin.length > 0 ? collectionAt(code) : null;
      const prevCol = fin.length > 0 && prevCode !== null ? collectionAt(prevCode) : null;
      const sumMasters = (i: number) => {
        const m = ops.map((b) => snap.water.masters.get(b)?.[i] ?? null);
        return m.some((x) => x === null) ? null : m.reduce((a, b) => a! + b!, 0);
      };

      // How each figure was computed (stable codes for the screen to word).
      const has = (utility: Utility, i: number) =>
        ids.filter((id) => snap.data(utility).units.get(id)?.[i] != null).length;
      // Like for like: only flats with a value in both periods, so a provisional period (some readings still to come)
      // is not compared with a complete one.
      const pair = (utility: Utility, i: number, j: number) =>
        j < 0
          ? []
          : ids.filter(
              (id) =>
                snap.data(utility).units.get(id)?.[i] != null &&
                snap.data(utility).units.get(id)?.[j] != null,
            );
      const both = (utility: Utility, i: number, j: number) => pair(utility, i, j).length;
      const like = (utility: Utility, i: number, j: number) => {
        const common = pair(utility, i, j);
        const at = (x: number) =>
          sum(common.map((id) => snap.data(utility).units.get(id)?.[x] ?? null));
        return pctChange(at(i), at(j));
      };
      const masters = (i: number) =>
        ops.filter((b) => snap.water.masters.get(b)?.[i] != null).length;
      const meta = (
        period: string | null,
        kind: MetricMetaDto['compare_kind'],
        compare: string | null,
        unitsCounted: number | null,
        unitsTotal: number | null,
        meters: number | null,
        sources: MetricMetaDto['sources'],
      ): MetricMetaDto => ({
        period_code: period,
        compare_kind: kind,
        compare_period_code: kind === 'none' ? null : compare,
        units_counted: unitsCounted,
        units_total: unitsTotal,
        meters_counted: meters,
        sources,
      });
      const opsMeta = ops.length > 0;
      const finMeta = fin.length > 0;
      const none = 'none';
      const prevIdx = k - 1;
      const yoyIdx = yoyCode === null ? -1 : snap.indexOf(yoyCode);
      const WATER = ['water_reading'];
      const ELEC = ['elec_reading_sim'];
      const FEE = ['fee_bill'];
      const waterN = has('water', k);
      const elecN = has('elec', k);

      return {
        building_id: buildings.length === 1 ? buildings[0]! : null,
        period_code: code,
        periods: snap.periods,
        provisional_periods: snap.provisionalPeriods(),
        is_provisional: !snap.isLocked(k),
        access: { operations: opsMeta, finance: finMeta, tickets: tk.length > 0 },
        meta: {
          occupancy_pct: opsMeta
            ? meta(null, none, null, units.length, units.length, null, [])
            : null,
          collection_pct: finMeta
            ? meta(code, 'previous_period', prevCode, billedUnitsAt(code), null, null, FEE)
            : null,
          debt_total_vnd: finMeta ? meta(null, none, null, debtUnits, null, null, FEE) : null,
          debt_aging: finMeta ? meta(null, none, null, debtUnits, null, null, FEE) : null,
          tickets_overdue:
            tk.length > 0 ? meta(null, none, null, null, null, null, ['service_ticket']) : null,
          ticket_trend:
            tk.length > 0 ? meta(code, none, null, null, null, null, ['service_ticket']) : null,
          water_m3: opsMeta ? meta(code, none, null, waterN, units.length, waterN, WATER) : null,
          water_mom_pct: opsMeta
            ? meta(
                code,
                'previous_period',
                prevCode,
                prevIdx < 0 ? 0 : both('water', k, prevIdx),
                units.length,
                prevIdx < 0 ? 0 : both('water', k, prevIdx),
                WATER,
              )
            : null,
          water_yoy_pct: opsMeta
            ? meta(
                code,
                'same_period_last_year',
                yoyCode,
                yoyIdx < 0 ? 0 : both('water', k, yoyIdx),
                units.length,
                yoyIdx < 0 ? 0 : both('water', k, yoyIdx),
                WATER,
              )
            : null,
          elec_kwh: opsMeta ? meta(code, none, null, elecN, units.length, elecN, ELEC) : null,
          elec_mom_pct: opsMeta
            ? meta(
                code,
                'previous_period',
                prevCode,
                prevIdx < 0 ? 0 : both('elec', k, prevIdx),
                units.length,
                prevIdx < 0 ? 0 : both('elec', k, prevIdx),
                ELEC,
              )
            : null,
          loss_pct: opsMeta
            ? meta(code, none, null, waterN, units.length, waterN + masters(k), WATER)
            : null,
          flags_open: opsMeta ? meta(null, none, null, null, units.length, null, WATER) : null,
        },
        data_label: DATA_LABEL,
        occupancy_pct: occupancy,
        occupancy_delta_pt: null,
        collection_pct: collection,
        collection_delta_pt:
          collection !== null && prevCol !== null ? round(collection - prevCol, 1) : null,
        debt_total_vnd: debt,
        debt_aging: aging,
        tickets_overdue: overdue,
        tickets_overdue_delta: null,
        ticket_trend: trend,
        ticket_by_building: byBuilding,
        ticket_by_category: byCategory,
        water_m3: opsMeta ? r2(water[k] ?? null) : null,
        water_mom_pct: opsMeta ? like('water', k, prevIdx) : null,
        water_yoy_pct: opsMeta ? like('water', k, yoyIdx) : null,
        elec_kwh: opsMeta ? r2(elec[k] ?? null) : null,
        elec_mom_pct: opsMeta ? like('elec', k, prevIdx) : null,
        loss_pct: loss[k] ?? null,
        flags_open: flags.length,
        sparkline: {
          water: last12(water).map((v) => (opsMeta ? r2(v) : null)),
          elec: last12(elec).map((v) => (opsMeta ? r2(v) : null)),
          loss: last12(loss),
          occupancy: codes12.map((_, i) => (i === codes12.length - 1 ? occupancy : null)),
          collection: codes12.map((c) => collectionAt(c)),
        },
        loss_series: opsMeta
          ? codes12.map((c, j) => {
              const i = from12 + j;
              const un = units.map((u) => snap.water.units.get(u.unitId)?.[i] ?? null);
              return {
                period_code: c,
                master_m3: r2(sumMasters(i)),
                units_m3: r2(sum(un)),
                loss_pct: loss[i] ?? null,
              };
            })
          : [],
      };
    });
  }

  /** Buildings of each overview block inside the requested one; a building outside every scope is a 404. */
  private overviewBuildings(scopes: OverviewScopes, snap: Snapshot, buildingId?: string) {
    const ops = visibleBuildings(scopes.ops, snap);
    const fin = visibleBuildings(scopes.fin, snap);
    const tk = [...new Set([...fin, ...visibleBuildings(scopes.tickets, snap)])];
    const all = [...new Set([...ops, ...fin, ...tk])];
    const buildings = this.buildings({ kind: 'buildings', ids: all }, snap, buildingId);
    const within = (ids: string[]) => ids.filter((b) => buildings.includes(b));
    return { buildings, ops: within(ops), fin: within(fin), tk: within(tk) };
  }

  private unitsOf(snap: Snapshot, buildings: string[]) {
    return snap.units.filter((u) => buildings.includes(u.buildingId));
  }

  private lossAt(snap: Snapshot, buildings: string[], i: number): number | null {
    const masters = buildings.map((b) => snap.water.masters.get(b)?.[i] ?? null);
    if (masters.some((m) => m === null)) return null;
    const units = this.unitsOf(snap, buildings).map(
      (u) => snap.water.units.get(u.unitId)?.[i] ?? null,
    );
    return lossPercent(
      masters.reduce((a, b) => a! + b!, 0),
      units,
    );
  }

  // ---------------------------------------------------------------- building series
  async buildingSeries(
    actor: Actor,
    q: SeriesQuery,
    requestId?: string,
  ): Promise<BuildingSeriesDto> {
    const scope = await this.access(actor, requestId);
    const utility = q.utility ?? 'water';
    const n = q.periods ?? 24;
    const out = await this.tx.run(async (tx) => {
      const snap = await this.data.load(tx);
      const buildings = this.buildings(scope, snap, q.building_id);
      const k = this.period(snap, q.period_code);
      const ids = this.unitsOf(snap, buildings).map((u) => u.unitId);
      const total = this.totals(snap, utility, ids);
      const from = Math.max(0, k - n + 1);
      const series = [];
      for (let i = from; i <= k; i++) {
        if (total[i] === null) continue; // the baseline period has no consumption
        const prev = total.slice(Math.max(0, i - 6), i).filter((x): x is number => x !== null);
        const mean = prev.length === 0 ? null : prev.reduce((a, b) => a + b, 0) / prev.length;
        const sd =
          prev.length < 2 || mean === null
            ? null
            : Math.sqrt(prev.reduce((a, v) => a + (v - mean) ** 2, 0) / (prev.length - 1));
        series.push({
          period_code: snap.periods[i]!,
          total: r2(total[i]!),
          same_period_last_year: r2(
            total[snap.indexOf(shiftPeriod(snap.periods[i]!, -12))] ?? null,
          ),
          mean6: r2(mean),
          sd6: r2(sd),
        });
      }
      return {
        series,
        buildings,
        code: snap.periods[k]!,
        provisional: !snap.isLocked(k),
        next: shiftPeriod(snap.periods[k]!, 1),
      };
    });
    // The model learns from locked periods only: a provisional period has no "next period" forecast.
    const f =
      utility === 'water' && !out.provisional
        ? await this.forecastNext(actor, out.buildings, out.code, requestId)
        : null;
    return {
      building_id: out.buildings.length === 1 ? out.buildings[0]! : null,
      period_code: out.code,
      is_provisional: out.provisional,
      utility,
      unit_label: UNIT_LABEL[utility],
      items: out.series,
      // The model gives no band for the next period: low/high stay null rather than borrow another range.
      forecast_next: f === null ? null : { period_code: out.next, value: f, low: null, high: null },
    };
  }

  /** U8: next period of the water model (GET /ai/water-forecast), summed over the buildings; null when it is off. */
  private async forecastNext(
    actor: Actor,
    buildings: string[],
    periodCode: string,
    requestId?: string,
  ): Promise<number | null> {
    let total = 0;
    for (const b of buildings) {
      try {
        const f = await this.forecast.building(
          actor,
          { building_id: b, period_code: periodCode },
          requestId,
        );
        if (f.status !== 'ok') return null;
        const vals = f.items.map((i) => i.next_forecast_m3).filter((x): x is number => x !== null);
        if (vals.length === 0) return null;
        total += vals.reduce((a, c) => a + c, 0);
      } catch {
        return null;
      }
    }
    return round(total, 2);
  }

  // ---------------------------------------------------------------- heat map
  async heatmap(actor: Actor, q: HeatmapQuery, requestId?: string): Promise<HeatmapDto> {
    const scope = await this.access(actor, requestId);
    const utility = q.utility ?? 'water';
    const metric = q.metric ?? 'u5';
    return this.tx.run(async (tx) => {
      const snap = await this.data.load(tx);
      const buildings = this.buildings(scope, snap, q.building_id);
      const k = this.period(snap, q.period_code);
      const code = snap.periods[k]!;
      const flagged = new Set(
        (
          await tx.db
            .selectFrom('v_analytics_flag')
            .select('unit_id')
            .where('building_id', 'in', buildings)
            .where('period_code', '=', code)
            .where('unit_id', 'is not', null)
            .execute()
        ).map((r) => String(r.unit_id)),
      );
      const cells = this.unitsOf(snap, buildings).map((u) => {
        const m = unitMetrics(snap, utility, u.unitId, k);
        const value = metric === 'u4' ? m.u4 : m.u5;
        return {
          unit_id: u.unitId,
          unit_code: u.code,
          floor: u.floor,
          stack: u.position ?? Number(u.code.slice(-2)),
          value,
          band: band(value, utility === 'water' && flagged.has(u.unitId)),
        };
      });
      return {
        building_id: buildings.length === 1 ? buildings[0]! : null,
        period_code: code,
        is_provisional: !snap.isLocked(k),
        metric,
        utility,
        items: cells,
      };
    });
  }

  // ---------------------------------------------------------------- unit detail
  async unitDetail(
    actor: Actor,
    unitId: string,
    q: UnitQuery,
    requestId?: string,
  ): Promise<UnitDetailDto> {
    const scope = await this.access(actor, requestId);
    const utility = q.utility ?? 'water';
    const n = q.periods ?? 24;
    return this.tx.run(async (tx) => {
      const snap = await this.data.load(tx);
      const u = snap.byId.get(unitId);
      if (!u || !visibleBuildings(scope, snap).includes(u.buildingId))
        throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy căn');
      const k = this.period(snap, q.period_code);
      const pts = snap.pts(utility, unitId);
      const m = unitMetrics(snap, utility, unitId, k);
      const flags = await tx.db
        .selectFrom('v_analytics_flag')
        .select(['flag_id', 'rule_code', 'period_code', 'status', 'conclusion', 'ticket_id'])
        .where('unit_id', '=', unitId)
        .orderBy('flag_id', 'desc')
        .execute();
      const flaggedPeriods = new Set(flags.map((f) => f.period_code));
      const series = [];
      for (let i = Math.max(0, k - n + 1); i <= k; i++) {
        if (pts[i]?.value === null && pts[i]?.irregular) continue; // baseline
        const pm = unitMetrics(snap, utility, unitId, i);
        series.push({
          period_code: snap.periods[i]!,
          c: r2(pts[i]?.value ?? null),
          same_period_last_year: r2(
            pts[snap.indexOf(shiftPeriod(snap.periods[i]!, -12))]?.value ?? null,
          ),
          peer_median: r2(pm.peer?.median ?? null),
          flagged: flaggedPeriods.has(snap.periods[i]!),
        });
      }
      const w = windowStats(pts, k, 12);
      const z = w && w.sd > 0 && m.c !== null ? round((m.c - w.mean) / w.sd, 2) : null;
      const hints: string[] = [];
      if (utility === 'water') {
        if (vacantUsage(u.tenure === 'vacant', m.c, snap.thresholds.vacantM3))
          hints.push('vacant_usage');
        const prev = unitMetrics(snap, utility, unitId, k - 1);
        if (peerOutlier(m.u5, prev.u5, snap.thresholds.peerRatio)) hints.push('peer_outlier');
      }
      return {
        unit_id: u.unitId,
        utility,
        unit_label: UNIT_LABEL[utility],
        period_code: snap.periods[k]!,
        is_provisional: !snap.isLocked(k),
        profile: {
          unit_id: u.unitId,
          unit_code: u.code,
          building_id: u.buildingId,
          building_code: u.buildingCode,
          floor: u.floor,
          area_m2: u.areaM2,
          occupancy_status: u.occupancy,
          unit_type: u.unitType,
          bedrooms: u.bedrooms,
          bathrooms: u.bathrooms,
          orientation: u.orientation,
          position: u.position,
          corner: u.corner,
          view: u.view,
          furnished: u.furnished,
          parking_slots: u.parkingSlots,
          pets_allowed: u.petsAllowed,
          household_size: u.household,
          tenure: u.tenure,
          ref_rent_vnd: u.refRent,
        },
        series,
        u2: m.u2,
        u3: m.u3,
        u4: m.u4,
        u5: m.u5,
        u5b: m.u5b,
        u6: m.u6,
        peer_group: peerGroupText(u.unitType, peerHousehold(snap, unitId, m.peer)),
        peer_strip: this.stripOf(snap, utility, m.peer, m.u6),
        window_mean: r2(w?.mean ?? null),
        window_sd: r2(w?.sd ?? null),
        z,
        flags: flags.map((f) => ({
          flag_id: String(f.flag_id),
          rule_code: String(f.rule_code),
          period_code: String(f.period_code),
          status: String(f.status),
          conclusion: f.conclusion === null ? null : String(f.conclusion),
          ticket_id: f.ticket_id === null ? null : String(f.ticket_id),
        })),
        hints,
        open_ticket_id: (await this.board.openForUnitWithPrefix(unitId, TICKET_PREFIX)) ?? null,
      };
    });
  }

  /** K1: numbers only (AC-07, D-022). Fewer than MIN_GROUP values is no strip: units without a divisor are dropped, and a few single values would show individuals. */
  private stripOf(
    snap: Snapshot,
    utility: Utility,
    peer: Parameters<typeof peerStrip>[2],
    self: number | null,
  ): PeerStripDto | null {
    const s = peerStrip(snap, utility, peer, self);
    return s === null || s.values.length < MIN_GROUP
      ? null
      : { ...s, unit_label: utility === 'water' ? 'm³/người' : 'kWh/m²' };
  }

  // ---------------------------------------------------------------- anomalies
  async anomalies(actor: Actor, q: AnomaliesQuery, requestId?: string): Promise<AnomaliesDto> {
    const scope = await this.access(actor, requestId);
    const { snap, buildings, k, flags } = await this.tx.run(async (tx) => {
      const snap = await this.data.load(tx);
      const buildings = this.buildings(scope, snap, q.building_id);
      const k = this.period(snap, q.period_code);
      let fq = tx.db
        .selectFrom('v_analytics_flag')
        .selectAll()
        .where('building_id', 'in', buildings)
        .orderBy('flag_id', 'desc')
        .limit(500);
      if (q.period_code !== undefined) fq = fq.where('period_code', '=', q.period_code);
      if (q.status !== undefined) fq = fq.where('status', '=', q.status);
      return { snap, buildings, k, flags: await fq.execute() };
    });
    const code = snap.periods[k]!;
    const bcode = (id: string) => snap.units.find((u) => u.buildingId === id)?.buildingCode ?? id;
    const items: AnomalyRowDto[] = flags.map((f) => {
      const snapshot = f.params_snapshot as Record<string, unknown>;
      const pk = snap.indexOf(String(f.period_code));
      let value: number | null = null;
      let reference: number | null = null;
      if (f.unit_id === null) {
        value = typeof snapshot.loss_pct === 'number' ? snapshot.loss_pct : null;
        const th = snapshot.thresholds as { lossPct?: number } | undefined;
        reference = th?.lossPct ?? null;
      } else {
        const c = snapshot.consumption_m3_x1000;
        value = typeof c === 'number' ? round(c / 1000, 2) : null;
        const w = pk >= 0 ? windowStats(snap.pts('water', String(f.unit_id)), pk, 12) : null;
        reference = r2(w?.mean ?? null);
      }
      return {
        kind: 'flag',
        flag_id: String(f.flag_id),
        unit_id: f.unit_id === null ? null : String(f.unit_id),
        unit_code: f.unit_code === null ? null : String(f.unit_code),
        building_id: String(f.building_id),
        building_code: bcode(String(f.building_id)),
        rule: String(f.rule_code),
        period_code: String(f.period_code),
        status: String(f.status),
        conclusion: f.conclusion === null ? null : String(f.conclusion),
        value,
        reference,
        ticket_id: f.ticket_id === null ? null : String(f.ticket_id),
        label: LABEL,
      };
    });
    // Hints are computed for the newest (or requested) period; they are not stored and never closed.
    const provisional = !snap.isLocked(k);
    if (q.status !== 'closed') {
      const hint = (
        u: { unitId: string; code: string; buildingId: string },
        rule: string,
        value: number | null,
        reference: number | null,
      ) =>
        items.push({
          kind: 'suggestion',
          flag_id: null,
          unit_id: u.unitId,
          unit_code: u.code,
          building_id: u.buildingId,
          building_code: bcode(u.buildingId),
          rule,
          period_code: code,
          status: null,
          conclusion: null,
          value,
          reference,
          ticket_id: null,
          label: 'gợi ý',
        });
      for (const u of this.unitsOf(snap, buildings)) {
        const m = unitMetrics(snap, 'water', u.unitId, k);
        if (vacantUsage(u.tenure === 'vacant', m.c, snap.thresholds.vacantM3))
          hint(u, 'vacant_usage', r2(m.c), snap.thresholds.vacantM3);
        const prev = unitMetrics(snap, 'water', u.unitId, k - 1);
        if (peerOutlier(m.u5, prev.u5, snap.thresholds.peerRatio))
          hint(u, 'peer_outlier', m.u5, snap.thresholds.peerRatio);
      }
      // The forecast model reads locked periods only: no forecast hint for a provisional period.
      for (const b of provisional ? [] : buildings) {
        try {
          const f = await this.forecast.building(
            actor,
            { building_id: b, period_code: code },
            requestId,
          );
          if (f.status === 'ok')
            for (const i of f.items)
              if (i.check) {
                const u = snap.byId.get(i.unit_id);
                if (u) hint(u, 'forecast_check', i.actual_m3, i.forecast_m3);
              }
        } catch {
          // The forecast is an extra: a refusal of the AI gate must not break the table.
        }
      }
    }
    return {
      building_id: buildings.length === 1 ? buildings[0]! : null,
      period_code: code,
      is_provisional: provisional,
      items,
    };
  }

  // ---------------------------------------------------------------- ticket of a flag
  /** One API instance (D-053): a queue is enough to make check-then-create atomic per process. */
  private ticketQueue: Promise<unknown> = Promise.resolve();

  async createTicket(actor: Actor, flagId: string, req: RequestInfo): Promise<FlagTicketDto> {
    const run = this.ticketQueue.then(() => this.createTicketOnce(actor, flagId, req));
    this.ticketQueue = run.catch(() => undefined);
    return run;
  }

  private async createTicketOnce(
    actor: Actor,
    flagId: string,
    req: RequestInfo,
  ): Promise<FlagTicketDto> {
    await this.policy.authorizeAction(actor, TICKET_ACTION, req.requestId);
    const scope = await this.policy.scopeFor(actor, TICKET_ACTION);
    const flag = await this.tx.run((tx) =>
      tx.db
        .selectFrom('v_analytics_flag')
        .selectAll()
        .where('flag_id', '=', flagId)
        .executeTakeFirst(),
    );
    const inScope =
      flag !== undefined &&
      (scope.kind === 'all' ||
        (scope.kind === 'buildings' && scope.ids.includes(String(flag.building_id))));
    if (!flag || !inScope) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy cờ');
    if (flag.ticket_id !== null) return { ticket_id: String(flag.ticket_id), created: false };
    if (flag.status !== 'open')
      throw new AppError(409, 'FLAG_CLOSED', 'Cờ đã đóng, không tạo phiếu');
    if (flag.unit_id === null)
      throw new AppError(422, 'VALIDATION_ERROR', 'Cờ cấp tòa không gắn căn: tạo phiếu thủ công');
    const unitId = String(flag.unit_id);
    const open = await this.board.openForUnitWithPrefix(unitId, TICKET_PREFIX);

    const snapshot = flag.params_snapshot as Record<string, unknown>;
    const stats = await this.tx.run(async (tx) => {
      const snap = await this.data.load(tx);
      const k = snap.indexOf(String(flag.period_code));
      return k < 0 ? null : windowStats(snap.pts('water', unitId), k, 12);
    });
    const c =
      typeof snapshot.consumption_m3_x1000 === 'number'
        ? snapshot.consumption_m3_x1000 / 1000
        : null;
    const description =
      `${TICKET_PREFIX} Kỳ ${flag.period_code}: ` +
      (c === null ? '' : `dùng ${fmt1(c)} m³`) +
      (stats ? ` (mức thường ${fmt1(stats.mean)} m³, lệch chuẩn ${fmt1(stats.sd)}; ` : ' (') +
      `${RULE_TEXT[String(flag.rule_code)] ?? 'bất thường'}). ` +
      'Đề nghị kỹ thuật kiểm tra tại căn (phiếu tạo từ cờ bất thường).';
    const ticketId =
      open ??
      (
        await this.tickets.create(
          actor,
          {
            unit_id: unitId,
            description: description.slice(0, 2000),
            category: 'water',
            priority_selected: 'high',
          },
          req,
          { action: TICKET_ACTION },
        )
      ).id;
    return this.tx.run(async (tx) => {
      const ins = await this.link(tx, flagId, ticketId, actor.userId);
      if (ins === undefined) {
        const again = await tx.db
          .selectFrom('anomaly_flag_ticket')
          .select('ticket_id')
          .where('flag_id', '=', flagId)
          .executeTakeFirstOrThrow();
        return { ticket_id: String(again.ticket_id), created: false };
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'analytics.flag_ticket',
        objectType: TICKET_OBJECT_TYPE,
        objectId: ticketId,
        buildingId: String(flag.building_id),
        after: { flag_id: flagId, unit_id: unitId, period: flag.period_code, rule: flag.rule_code },
        correlationId: req.requestId,
      });
      return { ticket_id: ticketId, created: open === undefined };
    });
  }

  private async link(tx: TxContext, flagId: string, ticketId: string, userId: string) {
    const rows = await tx.db
      .insertInto('anomaly_flag_ticket')
      .values({
        flag_id: flagId,
        ticket_id: ticketId,
        created_by: userId,
        created_at: this.clock.now(),
      })
      .onConflict((oc) => oc.doNothing())
      .returning('flag_id')
      .execute();
    return rows[0];
  }
}
