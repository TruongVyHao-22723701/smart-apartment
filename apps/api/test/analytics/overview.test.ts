// AC-08 (provisional period), AC-07 (no names) and the role views of GET /analytics/overview, GET /me/usage.
// Policy, the data loader and the database are faked: the grants themselves are covered by the NT-A fixtures;
// this checks what the service does with each scope.
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/platform';
import { AnalyticsService } from '../../src/modules/analytics/analytics.service';
import { Snapshot, type UnitRow } from '../../src/modules/analytics/analytics.data';
import { UsageService } from '../../src/modules/analytics/usage.service';

const PERIODS = ['2026-09', '2026-10', '2026-11'];
const LOCKED = [true, true, false]; // 2026-11 is still open
const unit = (id: string, code: string, buildingId: string): UnitRow => ({
  unitId: id,
  code,
  buildingId,
  buildingCode: buildingId === '1' ? 'A' : 'B',
  floor: 1,
  areaM2: 50,
  occupancy: 'occupied',
  unitType: '2br',
  bedrooms: 2,
  bathrooms: 1,
  orientation: null,
  position: 1,
  corner: null,
  view: null,
  furnished: null,
  parkingSlots: null,
  petsAllowed: null,
  household: 3,
  tenure: 'owner',
  refRent: null,
});
const UNITS = [unit('11', 'A-0101', '1'), unit('12', 'A-0102', '1'), unit('21', 'B-0101', '2')];

function snapshot(): Snapshot {
  const water = {
    units: new Map<string, (number | null)[]>([
      ['11', [10, 12, 15]],
      ['12', [8, 9, null]], // no reading entered yet in the open period
      ['21', [7, 7, 8]],
    ]),
    masters: new Map<string, (number | null)[]>([
      ['1', [20, 24, 26]],
      ['2', [8, 8, 9]],
    ]),
  };
  const elec = {
    units: new Map<string, (number | null)[]>([
      ['11', [100, 110, 130]],
      ['12', [90, 95, 100]],
      ['21', [80, 80, 90]],
    ]),
    masters: new Map(),
  };
  return new Snapshot(UNITS, PERIODS, LOCKED, [false, false, false], water, elec, {
    vacantM3: 1,
    peerRatio: 2.5,
  });
}

type Rows = Record<string, unknown[]>;
/** A query builder that answers `execute()` with the rows of the view, honouring only `where('building_id', 'in', ids)`. */
function fakeDb(rows: Rows) {
  const chain = (name: string, ids?: string[]): unknown =>
    new Proxy(
      {},
      {
        get: (_t, prop) => {
          const inScope = () =>
            (rows[name] ?? []).filter(
              (r) =>
                ids === undefined ||
                !('building_id' in (r as object)) ||
                ids.includes(String((r as { building_id: unknown }).building_id)),
            );
          if (prop === 'execute') return async () => inScope();
          if (prop === 'executeTakeFirst') return async () => inScope()[0];
          if (prop === 'where')
            return (col: string, op: string, v: unknown) =>
              chain(name, col === 'building_id' && op === 'in' ? (v as string[]) : ids);
          return () => chain(name, ids);
        },
      },
    );
  return { selectFrom: (name: string) => chain(name) };
}

const actor = { userId: '5', assignments: [] } as never;
type Scope = { kind: string; ids?: string[] };
const all: Scope = { kind: 'all' };
const none: Scope = { kind: 'none' };
const buildings = (...ids: string[]): Scope => ({ kind: 'buildings', ids });

function make(scopes: Record<string, Scope>, rows: Rows = {}, byCategory = BY_CATEGORY) {
  const policy = {
    scopeFor: vi.fn(async (_a: unknown, action: string) => scopes[action] ?? none),
    authorizeAction: vi.fn(async () => {
      throw new AppError(403, 'FORBIDDEN', 'Không có quyền');
    }),
  };
  const tx = { run: vi.fn(async (fn: (t: unknown) => unknown) => fn({ db: fakeDb(rows) })) };
  const data = { load: vi.fn(async () => snapshot()) };
  const clock = { today: () => '2026-12-07', now: () => new Date('2026-12-07T05:00:00Z') };
  const svc = new AnalyticsService(
    tx as never,
    policy as never,
    data as never,
    clock as never,
    {} as never,
    {
      // Like the real reader: only the buildings and months asked for.
      createdByCategoryMonth: vi.fn(async (ids: string[], months: string[]) =>
        byCategory.filter((r) => ids.includes(r.buildingId) && months.includes(r.month)),
      ),
    } as never,
    {} as never,
    {} as never,
  );
  return { svc, policy, tx };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof AppError ? `${e.status}` : 'other';
  }
};

const RECEIVABLES = [
  {
    period_code: '2026-10',
    unit_id: '11',
    due_date: new Date('2026-11-15'),
    original_vnd: '1000000',
    balance_vnd: '0',
  },
  {
    period_code: '2026-10',
    unit_id: '12',
    due_date: new Date('2026-11-15'),
    original_vnd: '1000000',
    balance_vnd: '500000',
  },
  {
    period_code: '2026-09',
    unit_id: '12',
    due_date: new Date('2026-10-15'),
    original_vnd: '1000000',
    balance_vnd: '1000000',
  },
];
const TICKETS = [
  { building_id: '1', due_at: new Date('2026-12-01T00:00:00Z') },
  { building_id: '1', due_at: new Date('2026-12-20T00:00:00Z') },
  { building_id: '2', due_at: new Date('2026-12-02T00:00:00Z') },
];
const MONTHS = [
  { building_id: '1', month_code: '2026-10', event: 'created', n: '4' },
  { building_id: '1', month_code: '2026-10', event: 'closed', n: '3' },
  { building_id: '1', month_code: '2026-11', event: 'created', n: '2' },
  { building_id: '2', month_code: '2026-10', event: 'created', n: '1' },
];
const BY_CATEGORY = [
  { buildingId: '1', category: 'water', month: '2026-10', n: 3 },
  { buildingId: '1', category: 'water', month: '2026-09', n: 1 },
  { buildingId: '1', category: 'noise', month: '2026-10', n: 1 },
  { buildingId: '2', category: 'noise', month: '2026-09', n: 2 },
];
const ROWS: Rows = {
  v_analytics_receivable_period: RECEIVABLES,
  v_report_ticket_open: TICKETS,
  v_analytics_ticket_month: MONTHS,
  v_analytics_flag: [{ flag_id: '1' }],
};

describe('Snapshot: locked and open periods', () => {
  it('the default period is the newest locked one; open periods are listed apart', () => {
    const s = snapshot();
    expect(s.latestIndex()).toBe(1);
    expect(s.provisionalPeriods()).toEqual(['2026-11']);
    expect(s.isLocked(1)).toBe(true);
    expect(s.isLocked(2)).toBe(false);
  });
  it('with nothing locked the newest period with a value is the default', () => {
    const s = snapshot();
    const open = new Snapshot(
      s.units,
      s.periods,
      [false, false, false],
      s.irregular,
      s.water,
      s.elec,
      s.thresholds,
    );
    expect(open.latestIndex()).toBe(2);
  });
  it('a flat that has no value in the open period falls back to its last month with one', () => {
    const s = snapshot();
    expect(s.latestIndexOfUnit('water', '11')).toBe(2);
    expect(s.latestIndexOfUnit('water', '12')).toBe(1);
  });
});

describe('GET /analytics/overview: provisional period (AC-08)', () => {
  const full = { 'anomaly_flag.read': all, 'report.read': all };
  it('the default period is the newest locked one and is not provisional', async () => {
    const o = await make(full, ROWS).svc.overview(actor, {});
    expect(o.period_code).toBe('2026-10');
    expect(o.is_provisional).toBe(false);
    expect(o.provisional_periods).toEqual(['2026-11']);
    expect(o.periods).toEqual(PERIODS);
  });
  it('an open period is answered from the readings entered, flagged provisional (no 422)', async () => {
    const o = await make(full, ROWS).svc.overview(actor, { period_code: '2026-11' });
    expect(o.period_code).toBe('2026-11');
    expect(o.is_provisional).toBe(true);
    expect(o.water_m3).toBe(23); // 15 + 8; the flat without a reading adds nothing
    expect(o.water_mom_pct).toBe(21.1); // like for like: flats 11 and 21 (23 against 19), not 23 against 28
    expect(o.elec_kwh).toBe(320);
    // 26 + 9 = 35 at the masters, but one flat is missing: the loss cannot be told.
    expect(o.loss_pct).toBeNull();
    expect(o.meta.water_m3).toMatchObject({
      period_code: '2026-11',
      units_counted: 2,
      units_total: 3,
      sources: ['water_reading'],
    });
  });
  it('a locked period is not provisional', async () => {
    const o = await make(full, ROWS).svc.overview(actor, { period_code: '2026-09' });
    expect(o.is_provisional).toBe(false);
  });
  it('a period nobody entered a reading in is still 422', async () => {
    expect(await code(make(full, ROWS).svc.overview(actor, { period_code: '2026-12' }))).toBe(
      '422',
    );
  });
});

describe('GET /analytics/overview: meta (stable codes, no wording)', () => {
  it('says which period, comparison, counts and sources each figure rests on', async () => {
    const o = await make({ 'anomaly_flag.read': all, 'report.read': all }, ROWS).svc.overview(
      actor,
      {},
    );
    expect(o.meta.water_mom_pct).toEqual({
      period_code: '2026-10',
      compare_kind: 'previous_period',
      compare_period_code: '2026-09',
      units_counted: 3,
      units_total: 3,
      meters_counted: 3,
      sources: ['water_reading'],
    });
    expect(o.meta.water_yoy_pct).toMatchObject({
      compare_kind: 'same_period_last_year',
      compare_period_code: null, // 2025-10 is not in the data
      units_counted: 0,
    });
    expect(o.meta.loss_pct).toMatchObject({ units_counted: 3, meters_counted: 5 });
    expect(o.meta.elec_kwh?.sources).toEqual(['elec_reading_sim']);
    expect(o.meta.collection_pct).toMatchObject({
      period_code: '2026-10',
      sources: ['fee_bill'],
      units_counted: 2,
    });
    expect(o.meta.debt_total_vnd).toMatchObject({
      period_code: null,
      units_counted: 1,
      sources: ['fee_bill'],
    });
    expect(o.meta.tickets_overdue?.sources).toEqual(['service_ticket']);
  });
});

describe('GET /analytics/overview: roles', () => {
  it('the accountant reads the finance block (collection, debt, aging) in their buildings', async () => {
    const o = await make(
      { 'anomaly_flag.read': buildings('1'), 'report.read': buildings('1') },
      ROWS,
    ).svc.overview(actor, {});
    expect(o.access).toEqual({ operations: true, finance: true, tickets: true });
    expect(o.collection_pct).toBe(75); // 1 500 000 of 2 000 000 collected in 2026-10
    expect(o.collection_delta_pt).toBe(75); // 2026-09 collected nothing
    expect(o.debt_total_vnd).toBe(1_500_000);
    expect(o.debt_aging).toHaveLength(4);
  });
  it('AC-07: no person or flat name anywhere in the overview', async () => {
    const o = await make({ 'anomaly_flag.read': all, 'report.read': all }, ROWS).svc.overview(
      actor,
      {},
    );
    const text = JSON.stringify(o);
    for (const u of UNITS) expect(text).not.toContain(u.code);
    expect(text).not.toContain('unit_code');
  });
  it('the CSKH reads the ticket block only: the other blocks are null', async () => {
    const m = make({ 'ticket.read': buildings('1') }, ROWS);
    const o = await m.svc.overview(actor, {});
    expect(o.access).toEqual({ operations: false, finance: false, tickets: true });
    expect(o.tickets_overdue).toBe(1);
    expect(o.ticket_trend).toEqual([
      { period_code: '2026-09', created: 0, closed: 0 },
      { period_code: '2026-10', created: 4, closed: 3 },
    ]);
    expect(o.water_m3).toBeNull();
    expect(o.elec_kwh).toBeNull();
    expect(o.loss_pct).toBeNull();
    expect(o.occupancy_pct).toBeNull();
    expect(o.collection_pct).toBeNull();
    expect(o.debt_total_vnd).toBeNull();
    expect(o.debt_aging).toBeNull();
    expect(o.loss_series).toEqual([]);
    expect(o.meta.water_m3).toBeNull();
    expect(o.meta.collection_pct).toBeNull();
    expect(o.meta.tickets_overdue).not.toBeNull();
    expect(o.sparkline.water?.every((v) => v === null)).toBe(true);
    expect(m.policy.authorizeAction).not.toHaveBeenCalled();
  });
  it('UX-6: the CSKH sees tickets by building and by category, inside their building only', async () => {
    const o = await make({ 'ticket.read': buildings('1') }, ROWS).svc.overview(actor, {});
    expect(o.ticket_by_building).toEqual([
      { building_id: '1', building_code: 'A', created: 4, closed: 3, overdue: 1 },
    ]);
    // 2026-10 against 2026-09, building 1 only (building 2 filed 2 noise tickets in 2026-09).
    expect(o.ticket_by_category).toEqual([
      { category: 'water', created: 3, created_prev: 1 },
      { category: 'noise', created: 1, created_prev: 0 },
    ]);
  });
  it('UX-6: with every building the one with the most late tickets comes first', async () => {
    const o = await make({ 'ticket.read': all }, ROWS).svc.overview(actor, {});
    expect(o.ticket_by_building.map((b) => [b.building_code, b.overdue])).toEqual([
      ['A', 1],
      ['B', 1],
    ]);
    expect(o.ticket_by_building[1]).toMatchObject({ building_id: '2', created: 1, closed: 0 });
    expect(o.ticket_by_category.find((c) => c.category === 'noise')).toEqual({
      category: 'noise',
      created: 1,
      created_prev: 2,
    });
  });
  it('UX-6: no ticket permission, no ticket figures (the technician) and none of the category reader runs', async () => {
    const m = make({ 'anomaly_flag.read': buildings('1') }, ROWS);
    const o = await m.svc.overview(actor, {});
    expect(o.ticket_by_building).toEqual([]);
    expect(o.ticket_by_category).toEqual([]);
  });
  it('UX-6: counts only (no ticket text, unit or person) in the new blocks', async () => {
    const o = await make({ 'ticket.read': all }, ROWS).svc.overview(actor, {});
    const text = JSON.stringify([o.ticket_by_building, o.ticket_by_category]);
    for (const u of UNITS) expect(text).not.toContain(u.code);
    expect(text).not.toMatch(/unit|description|reporter/);
  });
  it('the CSKH of building A gets 404 for building B, as for a missing one', async () => {
    const m = make({ 'ticket.read': buildings('1') }, ROWS);
    expect(await code(m.svc.overview(actor, { building_id: '2' }))).toBe('404');
    expect(await code(m.svc.overview(actor, { building_id: '1' }))).toBe('ok');
  });
  it('a role with none of the grants is 403 (and the denial is audited by Policy)', async () => {
    const m = make({}, ROWS);
    expect(await code(m.svc.overview(actor, {}))).toBe('403');
    expect(m.policy.authorizeAction).toHaveBeenCalledWith(actor, 'anomaly_flag.read', undefined);
    expect(m.tx.run).not.toHaveBeenCalled();
  });
  it('the treasurer and sysadmin (report.read only) are still 403: finance does not open the overview alone', async () => {
    const m = make({ 'report.read': all }, ROWS);
    expect(await code(m.svc.overview(actor, {}))).toBe('403');
    expect(m.policy.authorizeAction).toHaveBeenCalled();
  });
  it('the BQT representative keeps the summary view (operations and finance, no ticket.read needed)', async () => {
    const o = await make({ 'report.read_summary': all }, ROWS).svc.overview(actor, {});
    expect(o.access).toEqual({ operations: true, finance: true, tickets: true });
  });
  it('the technician keeps operations only (no finance, no tickets)', async () => {
    const o = await make({ 'anomaly_flag.read': buildings('1') }, ROWS).svc.overview(actor, {});
    expect(o.access).toEqual({ operations: true, finance: false, tickets: false });
    expect(o.debt_total_vnd).toBeNull();
    expect(o.tickets_overdue).toBeNull();
    expect(o.ticket_trend).toEqual([]);
  });
});

describe('GET /me/usage: provisional period', () => {
  function usage(validFrom = '2020-01-01') {
    const policy = {
      authorizeAction: vi.fn(async () => undefined),
      scopeFor: vi.fn(async () => ({ kind: 'units', ids: ['11'] })),
    };
    const tx = { run: vi.fn(async (fn: (t: unknown) => unknown) => fn({ db: fakeDb({}) })) };
    const data = { load: vi.fn(async () => snapshot()) };
    const res = { personWindows: vi.fn(async () => [{ validFrom, validTo: null }]) };
    return new UsageService(tx as never, policy as never, data as never, res as never);
  }
  const resident = { userId: '9', personId: '3', assignments: [] } as never;
  it('defaults to the newest month with a reading of the flat, even when it is open', async () => {
    const r = await usage().mine(resident, {});
    expect(r.period_code).toBe('2026-11');
    expect(r.is_provisional).toBe(true);
  });
  it('a locked month asked for by code is not provisional', async () => {
    const r = await usage().mine(resident, { period_code: '2026-10' });
    expect(r.period_code).toBe('2026-10');
    expect(r.is_provisional).toBe(false);
  });
  it('LC-05: a month of the previous household is 404, by default and by code', async () => {
    const svc = usage('2026-11-01'); // moved in at the start of 2026-11
    expect(await code(svc.mine(resident, { period_code: '2026-10' }))).toBe('404');
    expect(await code(svc.mine(resident, { period_code: '2026-09' }))).toBe('404');
    const r = await svc.mine(resident, {});
    expect(r.period_code).toBe('2026-11');
    expect(r.series.map((p) => p.period_code)).toEqual(['2026-11']);
  });
  it('LC-05: no comparison with a month before the move-in (previous period, last year)', async () => {
    const r = await usage('2026-11-01').mine(resident, {});
    expect(r.u2).toBeNull(); // 2026-10 belongs to the previous household
    expect(r.u3).toBeNull();
    expect(r.explanation).not.toMatch(/2026-10|12/);
  });
  it('a flat whose newest month is outside the window falls back inside it, or is 404', async () => {
    expect(await code(usage('2027-01-01').mine(resident, {}))).toBe('404');
    const r = await usage('2026-10-01').mine(resident, {});
    expect(r.period_code).toBe('2026-11');
    expect(r.u2).toBe(25); // 12 -> 15, both months inside the window
  });
});
