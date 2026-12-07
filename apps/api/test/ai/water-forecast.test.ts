// STANDOUT-01: the TS port must reproduce the Python model (parity fixture) and the building analysis must keep the
// A3 guarantees (no judgement without history, irregular periods not judged, label "cần kiểm tra").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { WaterSeriesPeriod } from '../../src/modules/mtr';
import { WATER_MODEL, analyzeBuilding, scoreSeries, toLog } from '../../src/modules/ai/forecast';

interface ParityCase {
  name: string;
  values: (number | null)[];
  peer: (number | null)[];
  points: ({ forecast_log: number; z: number | null; sigma: number } | null)[];
}
const out = join(__dirname, '../../../../ml/water_forecast/out');
const parity = JSON.parse(readFileSync(join(out, 'parity.json'), 'utf8')) as ParityCase[];
const modelJson = JSON.parse(readFileSync(join(out, 'model.json'), 'utf8')) as typeof WATER_MODEL;

const A3 = {
  minPeriods: 6,
  windowPeriods: 12,
  zeroPeriods: 2,
  jumpFactor: 3,
  zscore: 3,
  lossPct: 20,
};

describe('water forecast model (TS port)', () => {
  it('uses the weights trained in Python', () => {
    expect(WATER_MODEL.coef).toEqual(modelJson.coef);
    expect(WATER_MODEL.intercept).toBe(modelJson.intercept);
    expect(WATER_MODEL.z_threshold).toBe(modelJson.z_threshold);
  });

  for (const c of parity) {
    it(`matches Python on "${c.name}"`, () => {
      const L = c.values.map(toLog);
      const peer = c.peer.map((v) => (v === null ? Number.NaN : v));
      const got = scoreSeries(L, WATER_MODEL, peer);
      expect(got.length).toBe(c.points.length);
      got.forEach((p, t) => {
        const want = c.points[t];
        if (want === null || want === undefined) return expect(p).toBeNull();
        expect(p).not.toBeNull();
        expect(p!.forecastLog).toBeCloseTo(want.forecast_log, 9);
        expect(p!.sigma).toBeCloseTo(want.sigma, 9);
        if (want.z === null) expect(p!.z).toBeNull();
        else expect(p!.z).toBeCloseTo(want.z, 9);
      });
    });
  }
});

/** One building, `n` monthly periods; unit "1" leaks in the last period, unit "4" has only 2 periods. */
function building(n: number, opts: { irregularLast?: boolean } = {}): WaterSeriesPeriod[] {
  const base: Record<string, number> = { '1': 12, '2': 15, '3': 18, '5': 10 };
  return Array.from({ length: n }, (_, i) => ({
    periodId: String(i + 1),
    code: `2026-${String(i + 1).padStart(2, '0')}`,
    locked: true,
    irregular: opts.irregularLast === true && i === n - 1,
    dataOrigin: 'synthetic',
    masterM3x1000: null,
    units: [
      ...Object.entries(base).map(([unitId, v]) => ({
        unitId,
        readingId: `${unitId}-${i}`,
        consumptionM3x1000: Math.round(
          (unitId === '1' && i === n - 1
            ? v * 2.6
            : v * (1 + 0.04 * Math.sin(i + Number(unitId)))) * 1000,
        ),
      })),
      ...(i >= n - 2 ? [{ unitId: '4', readingId: `4-${i}`, consumptionM3x1000: 14_000 }] : []),
    ],
  }));
}

describe('analyzeBuilding', () => {
  it('flags the leaking unit first and explains it', () => {
    const r = analyzeBuilding(building(12), WATER_MODEL, A3);
    expect(r.periodCode).toBe('2026-12');
    const first = r.units[0]!;
    expect(first.unitId).toBe('1');
    expect(first.status).toBe('high');
    expect(first.check).toBe(true);
    expect(first.forecastM3!).toBeLessThan(first.actualM3!);
    expect(first.reasons.join(' ')).toContain('cao hơn mức thường');
    expect(first.reasons.join(' ')).not.toMatch(/mô hình|luật A3|z/);
    const steady = r.units.find((u) => u.unitId === '2')!;
    expect(steady.status).toBe('normal');
    expect(steady.nextForecastM3).not.toBeNull();
  });

  it('does not judge a unit without enough history (SR-05)', () => {
    const u4 = analyzeBuilding(building(12), WATER_MODEL, A3).units.find((u) => u.unitId === '4')!;
    expect(u4.status).toBe('insufficient_history');
    expect(u4.check).toBe(false);
  });

  it('does not judge an irregular period (BR-772)', () => {
    const r = analyzeBuilding(building(12, { irregularLast: true }), WATER_MODEL, A3);
    expect(r.units.every((u) => u.status === 'irregular' && !u.check)).toBe(true);
  });

  it('returns nothing for an unknown period', () => {
    expect(analyzeBuilding(building(6), WATER_MODEL, A3, '2025-01')).toEqual({
      periodCode: null,
      periods: ['2026-06', '2026-05', '2026-04', '2026-03', '2026-02', '2026-01'],
      pendingPeriodCode: null,
      units: [],
    });
  });

  it('skips a newest period locked before any reading was entered', () => {
    // Locking writes a `missing` row (value null) per meter: the period exists but has no usable reading.
    const periods = building(11);
    periods.push({
      ...periods[10]!,
      periodId: '12',
      code: '2026-12',
      units: periods[10]!.units.map((u) => ({ ...u, consumptionM3x1000: null })),
    });
    const r = analyzeBuilding(periods, WATER_MODEL, A3);
    expect(r.periodCode).toBe('2026-11');
    expect(r.pendingPeriodCode).toBe('2026-12');
    expect(r.periods[0]).toBe('2026-11');
    expect(r.units.some((u) => u.status !== 'no_reading')).toBe(true);
    // The empty period can still be asked for explicitly.
    const empty = analyzeBuilding(periods, WATER_MODEL, A3, '2026-12');
    expect(empty.units.every((u) => u.status === 'no_reading')).toBe(true);
  });

  it('orders unflagged units by their printed code, naturally', () => {
    const codes: Record<string, string> = {
      '1': 'A-1001',
      '2': 'A-0102',
      '3': 'A-0101',
      '4': 'A-0201',
      '5': 'A-0901',
    };
    const r = analyzeBuilding(building(12), WATER_MODEL, A3, undefined, (id) => codes[id]!);
    const rest = r.units.filter((u) => !u.check).map((u) => codes[u.unitId]);
    expect(rest).toEqual([...rest].sort((a, b) => a!.localeCompare(b!, 'vi', { numeric: true })));
  });
});
