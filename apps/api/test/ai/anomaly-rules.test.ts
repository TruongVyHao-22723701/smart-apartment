import { describe, expect, it } from 'vitest';
import { evaluate } from '../../src/modules/ai/anomaly/evaluation';
import {
  type A3Config,
  type SeriesPoint,
  baselineFlag,
  evaluatePoint,
  lossExceeds,
  lossPct,
} from '../../src/modules/ai/anomaly/rules';

// T08-S18-1: pure A3 rules (FR-AI-12, 14, 15; BR-771…775; SC-304). Config values here are test inputs,
// the real ones come from `ai.a3.*` (FR-AI-15).
const CFG: A3Config = {
  minPeriods: 6,
  windowPeriods: 12,
  zeroPeriods: 2,
  jumpFactor: 3,
  zscore: 3,
  lossPct: 20,
};
const pts = (...v: (number | null)[]): SeriesPoint[] =>
  v.map((value) => ({ value, irregular: false }));
const steady = (n: number, v = 10_000) =>
  pts(...Array.from({ length: n }, (_, i) => v + (i % 2) * 500));

describe('A3 rules', () => {
  it('missing history is not counted: fewer than minPeriods => no jump or statistical flag (SC-304)', () => {
    const [cur] = pts(60_000);
    expect(evaluatePoint(steady(5), cur!, CFG)).toEqual([]);
    expect(evaluatePoint(steady(6), cur!, CFG)).toContain('jump');
  });

  it('a hard jump wins over the statistical rule and a mild rise fires neither', () => {
    expect(evaluatePoint(steady(8), { value: 40_000, irregular: false }, CFG)).toEqual(['jump']);
    expect(evaluatePoint(steady(8), { value: 10_400, irregular: false }, CFG)).toEqual([]);
  });

  it('z-score fires on a rise below the jump factor', () => {
    const history = pts(10_000, 10_100, 9_900, 10_050, 9_950, 10_020, 9_980, 10_010);
    const cur: SeriesPoint = { value: 12_500, irregular: false }; // 1.25x mean, z far above 3
    expect(evaluatePoint(history, cur, CFG)).toEqual(['zscore']);
  });

  it('zero streak needs zeroPeriods in a row; a missing reading breaks it', () => {
    const zero: SeriesPoint = { value: 0, irregular: false };
    expect(evaluatePoint(pts(10_000, 0), zero, CFG)).toContain('zero_streak');
    expect(evaluatePoint(pts(10_000, 12_000), zero, CFG)).not.toContain('zero_streak');
    expect(evaluatePoint(pts(0, null), zero, CFG)).not.toContain('zero_streak');
  });

  it('an irregular period (meter replaced) is neither judged nor learned from', () => {
    const history: SeriesPoint[] = [...steady(8), { value: 100, irregular: true }];
    expect(evaluatePoint(history, { value: 10_200, irregular: false }, CFG)).toEqual([]);
    expect(evaluatePoint(steady(8), { value: 90_000, irregular: true }, CFG)).toEqual([]);
  });

  it('a missing current value never flags (no implicit zero, BR-206)', () => {
    expect(evaluatePoint(steady(8), { value: null, irregular: false }, CFG)).toEqual([]);
  });

  it('changing a threshold changes the result (FR-AI-15)', () => {
    const cur: SeriesPoint = { value: 25_000, irregular: false };
    expect(evaluatePoint(steady(8), cur, { ...CFG, jumpFactor: 2 })).toEqual(['jump']);
    expect(evaluatePoint(steady(8), cur, { ...CFG, jumpFactor: 3 })).toEqual(['zscore']);
    expect(evaluatePoint(steady(8), cur, { ...CFG, jumpFactor: 3, zscore: 1_000 })).toEqual([]);
  });
});

describe('water loss (FR-AI-14, BR-774)', () => {
  it('is master minus units over master; above the configured share raises the building flag', () => {
    const pct = lossPct({ masterM3x1000: 100_000, unitsM3x1000: 70_000, unitsWithoutValue: 0 });
    expect(pct).toBe(30);
    expect(lossExceeds(pct, CFG)).toBe(true);
    expect(
      lossExceeds(
        lossPct({ masterM3x1000: 100_000, unitsM3x1000: 85_000, unitsWithoutValue: 0 }),
        CFG,
      ),
    ).toBe(false);
    expect(lossExceeds(pct, { ...CFG, lossPct: 40 })).toBe(false);
  });

  it('is not computed without a master reading or with a missing unit reading', () => {
    expect(lossPct({ masterM3x1000: null, unitsM3x1000: 1, unitsWithoutValue: 0 })).toBeNull();
    expect(
      lossPct({ masterM3x1000: 100_000, unitsM3x1000: 10_000, unitsWithoutValue: 1 }),
    ).toBeNull();
    expect(lossPct({ masterM3x1000: 0, unitsM3x1000: 0, unitsWithoutValue: 0 })).toBeNull();
  });
});

describe('evaluation on labelled synthetic series (§5.3, BR-776)', () => {
  it('is reproducible, beats the fixed baseline on recall and keeps false alerts under 2 per 100 unit-periods', () => {
    const opts = { units: 200, periods: 24, seed: 18 };
    const a = evaluate(opts, CFG);
    expect(evaluate(opts, CFG)).toEqual(a);
    expect(a.incidents).toBeGreaterThan(20);
    // Numbers in docs/analysis/a3-evaluation-v0.1.md: recall 1.00 vs 0.37, false alerts 0.016 vs 0 per unit-period.
    expect(a.a3.recall).toBeGreaterThan(a.baseline.recall);
    expect(a.a3.falseAlertsPerUnitPeriod).toBeLessThanOrEqual(0.02);
    // the baseline flags on the previous period only, so it needs the same one-period history at least
    expect(baselineFlag(steady(2), { value: 40_000, irregular: false })).toBe(true);
  });
});
