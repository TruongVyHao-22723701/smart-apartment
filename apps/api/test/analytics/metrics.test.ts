// U2…U6 and the hints on the hand-worked example of spec docs/plan/kpi-dashboard-spec-0712.md §4.1.
import { describe, expect, it } from 'vitest';
import {
  band,
  householdGroup,
  median,
  peerGroup,
  peerOutlier,
  quantile,
  shiftPeriod,
  type Pt,
  u2,
  u3,
  u4,
  u5,
  u5b,
  u6,
  vacantUsage,
  windowStats,
} from '../../src/modules/analytics/metrics';
import { lossPercent } from '../../src/modules/analytics/analytics.service';

// 13 periods 2025-11 … 2026-11 (m³); the last one is the leak.
const SERIES = [14.0, 13.5, 12.8, 11.0, 13.2, 14.6, 15.8, 16.4, 16.0, 15.5, 14.8, 14.2, 25.6];
const pts = (v: (number | null)[], irregular: number[] = []): Pt[] =>
  v.map((value, i) => ({ value, irregular: irregular.includes(i) }));
const K = 12;

describe('U2…U6 on the §4.1 series', () => {
  const s = pts(SERIES);
  it('U2 = +80.3 % against the previous period', () => {
    expect(u2(s, K)).toEqual({ pct: 80.3, fromIndex: 11 });
  });
  it('U3 = +82.9 % against the same period last year', () => {
    expect(u3(s, K)).toBe(82.9);
  });
  it('U4 = 1.66 times the mean of the 6 periods before', () => {
    expect(u4(s, K)).toBe(1.66);
  });
  it('window of 12: mean 14.32, sd 1.55, z 7.28 (zscore fires, jump does not)', () => {
    const w = windowStats(s, K, 12)!;
    expect(w.n).toBe(12);
    expect(w.mean).toBeCloseTo(14.32, 2);
    expect(w.sd).toBeCloseTo(1.55, 2);
    expect((25.6 - w.mean) / w.sd).toBeCloseTo(7.28, 1);
    expect(25.6 >= 3 * w.mean).toBe(false);
  });
  it('U6 = 25.6 / 3 = 8.53 m³ per person; nobody living there = null', () => {
    expect(u6(25.6, 3)).toBe(8.53);
    expect(u6(25.6, 0)).toBeNull();
    expect(u6(25.6, null)).toBeNull();
  });
});

describe('U2 / U3 / U4 edge cases', () => {
  it('U2 looks back at most 3 periods for a valid one, skipping gaps and irregular periods', () => {
    const s = pts([10, 12, null, null, 15]);
    expect(u2(s, 4)).toEqual({ pct: 25, fromIndex: 1 }); // 3 back
    expect(u2(pts([10, null, null, null, 15]), 4)).toBeNull(); // 4 back is too far
    expect(u2(pts([10, 11, 12, 15], [2]), 3)).toEqual({ pct: 36.4, fromIndex: 1 }); // index 2 irregular
  });
  it('U2 and U3 are not computed against zero or against a missing value', () => {
    expect(u2(pts([0, 5]), 1)).toBeNull();
    expect(u2(pts([null, 5]), 1)).toBeNull();
    expect(u3(pts([...Array(12).fill(0), 5]), 12)).toBeNull();
    expect(u3(pts(SERIES.slice(1)), 11)).toBeNull(); // fewer than 13 periods
  });
  it('U4 needs 3 valid periods and a positive mean', () => {
    expect(u4(pts([10, 12, 20]), 2)).toBeNull();
    expect(u4(pts([0, 0, 0, 5]), 3)).toBeNull();
    expect(u4(pts([10, 10, 10, 20]), 3)).toBe(2);
  });
  it('a missing or irregular current value gives nothing', () => {
    expect(u2(pts([1, 2, null]), 2)).toBeNull();
    expect(u4(pts([5, 5, 5, 9], [3]), 3)).toBeNull();
  });
});

describe('peer group, U5 and U5b', () => {
  const unit = (
    i: number,
    type: string,
    household: number,
    value: number | null,
    vacant = false,
  ) => ({
    unitId: String(i),
    unitType: type,
    household,
    vacant,
    value,
  });
  // 6 units of 2PN with 3–4 people (values 10…15), 3 of 2PN with 1 person, one 3PN, one vacant 2PN.
  const all = [
    ...[10, 11, 12, 13, 14, 15].map((v, i) => unit(i, '2PN', i % 2 ? 4 : 3, v)),
    ...[5, 6, 7].map((v, i) => unit(10 + i, '2PN', 1, v)),
    unit(20, '3PN', 4, 30),
    unit(21, '2PN', 0, 0.2, true),
  ];
  it('uses the same type, occupancy kind and household group', () => {
    const g = peerGroup(all[5]!, all)!;
    expect(g.n).toBe(6);
    expect(g.byHousehold).toBe(true);
    expect(g.median).toBe(12.5);
    expect(u5(15, g)).toBe(1.2);
  });
  it('drops the household condition when the group has fewer than 5 units', () => {
    const g = peerGroup(all[6]!, all)!; // 1 person: only 3 such units
    expect(g.byHousehold).toBe(false);
    expect(g.n).toBe(9);
  });
  it('gives no group when even the type group is too small', () => {
    expect(peerGroup(all[9]!, all)).toBeNull(); // the only 3PN
    expect(peerGroup(all[10]!, all)).toBeNull(); // the only vacant 2PN
    expect(u5(10, null)).toBeNull();
  });
  it('U5b is the tercile inside the group (qcut 3): low / mid / high', () => {
    const g = peerGroup(all[0]!, all)!;
    expect([10, 12.5, 15].map((v) => u5b(v, g))).toEqual(['low', 'mid', 'high']);
    expect(u5b(null, g)).toBeNull();
  });
  it('household groups and quantile helpers', () => {
    expect([0, 1, 2, 3, 4, 5, 8].map(householdGroup)).toEqual([
      '0',
      '1',
      '2',
      '3-4',
      '3-4',
      '5+',
      '5+',
    ]);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
  });
});

describe('hints and heat-map bands', () => {
  it('vacant_usage: only vacant units, above the limit', () => {
    expect(vacantUsage(true, 6.5, 1)).toBe(true);
    expect(vacantUsage(true, 0.2, 1)).toBe(false);
    expect(vacantUsage(false, 30, 1)).toBe(false);
    expect(vacantUsage(true, null, 1)).toBe(false);
  });
  it('peer_outlier: above the ratio in two periods in a row', () => {
    expect(peerOutlier(2.6, 2.7, 2.5)).toBe(true);
    expect(peerOutlier(2.6, 1.0, 2.5)).toBe(false);
    expect(peerOutlier(2.6, null, 2.5)).toBe(false);
    // the §4.1 unit: 1.71 < 2.5, so no hint
    expect(peerOutlier(1.71, 1.0, 2.5)).toBe(false);
  });
  it('bands: flag beats value, missing has no value', () => {
    expect(band(1.6, true)).toBe('flag');
    expect(band(null, false)).toBe('missing');
    expect(band(0.5, false)).toBe('low');
    expect(band(1, false)).toBe('normal');
    expect(band(1.6, false)).toBe('high');
  });
});

describe('period arithmetic and loss', () => {
  it('shifts a period code by months across years', () => {
    expect(shiftPeriod('2026-11', -12)).toBe('2025-11');
    expect(shiftPeriod('2026-01', -1)).toBe('2025-12');
    expect(shiftPeriod('2025-12', 2)).toBe('2026-02');
  });
  it('loss percent as in §4.2: (2 800 − 2 190) / 2 800 = 21.79 %; a missing unit value gives null', () => {
    expect(lossPercent(2800, [2190])).toBe(21.79);
    expect(lossPercent(2800, [2000, null])).toBeNull();
    expect(lossPercent(null, [1])).toBeNull();
    expect(lossPercent(0, [1])).toBeNull();
  });
});
