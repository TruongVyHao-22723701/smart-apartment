// Comparison metrics U2…U6 and the two API-only hints (spec docs/plan/kpi-dashboard-spec-0712.md §2.1, §2.2).
// Pure: no database, no Nest, no clock. A value is `null` when there is nothing honest to say (no previous
// period, a zero denominator, too little history): the screens print "không so được", never a made-up number.

/** One period of one unit. `irregular` periods (first, meter replaced) are neither compared nor learned from. */
export interface Pt {
  value: number | null;
  irregular: boolean;
}

const usable = (p: Pt | undefined): p is Pt & { value: number } =>
  p !== undefined && !p.irregular && p.value !== null;

export const round = (n: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** `YYYY-MM` shifted by whole months (negative = earlier). */
export function shiftPeriod(code: string, months: number): string {
  const y = Number(code.slice(0, 4));
  const m = Number(code.slice(5, 7)) - 1 + months;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}`;
}

/** U2: change in percent against the nearest valid period among the 3 before `k`. */
export function u2(series: readonly Pt[], k: number): { pct: number; fromIndex: number } | null {
  const cur = series[k];
  if (!usable(cur)) return null;
  for (let j = k - 1; j >= Math.max(0, k - 3); j--) {
    const prev = series[j];
    if (!usable(prev)) continue;
    if (prev.value === 0) return null;
    return { pct: round(((cur.value - prev.value) / prev.value) * 100, 1), fromIndex: j };
  }
  return null;
}

/** U3: change in percent against the same period one year earlier (index `k - 12`). */
export function u3(series: readonly Pt[], k: number): number | null {
  const cur = series[k];
  const prev = k >= 12 ? series[k - 12] : undefined;
  if (!usable(cur) || !usable(prev) || prev.value === 0) return null;
  return round(((cur.value - prev.value) / prev.value) * 100, 1);
}

const MEAN6_MIN = 3;
/** U4: current value as a multiple of the mean of the 6 most recent valid periods before it. */
export function u4(series: readonly Pt[], k: number): number | null {
  const cur = series[k];
  if (!usable(cur)) return null;
  const past: number[] = [];
  for (let j = k - 1; j >= 0 && past.length < 6; j--) {
    const p = series[j];
    if (usable(p)) past.push(p.value);
  }
  if (past.length < MEAN6_MIN) return null;
  const mean = past.reduce((a, b) => a + b, 0) / past.length;
  return mean > 0 ? round(cur.value / mean, 2) : null;
}

export interface WindowStats {
  n: number;
  mean: number;
  /** Sample standard deviation (n - 1); 0 when n < 2. */
  sd: number;
}

/** Mean and sd of the newest `window` valid periods before `k` (the history the A3 rules see). */
export function windowStats(series: readonly Pt[], k: number, window: number): WindowStats | null {
  const past: number[] = [];
  for (let j = k - 1; j >= 0 && past.length < window; j--) {
    const p = series[j];
    if (usable(p)) past.push(p.value);
  }
  if (past.length === 0) return null;
  const mean = past.reduce((a, b) => a + b, 0) / past.length;
  const sd =
    past.length < 2
      ? 0
      : Math.sqrt(past.reduce((a, v) => a + (v - mean) ** 2, 0) / (past.length - 1));
  return { n: past.length, mean, sd };
}

export const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** Linear-interpolated quantile of a sorted array (the same rule as pandas `qcut`). */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 1) return sorted[0]!;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export type Rank = 'low' | 'mid' | 'high';

/** Household size group of the peer rule: 1, 2, 3–4, 5 or more; 0 (nobody lives there) is its own group. */
export const householdGroup = (n: number): '0' | '1' | '2' | '3-4' | '5+' =>
  n <= 0 ? '0' : n === 1 ? '1' : n === 2 ? '2' : n <= 4 ? '3-4' : '5+';

export interface PeerUnit {
  unitId: string;
  unitType: string | null;
  household: number | null;
  vacant: boolean;
  /** The metric of the period being judged; `null` = no value. */
  value: number | null;
}

export interface PeerResult {
  median: number;
  n: number;
  /** `false` when the group had fewer than 5 units and the household condition was dropped. */
  byHousehold: boolean;
  values: number[];
  /** Unit ids in the same order as `values`; internal, never returned by the API. */
  ids: string[];
}

export const MIN_GROUP = 5;

/** The peer group of `target`: same type, same occupancy kind, same household group; relaxed when too small. */
export function peerGroup(target: PeerUnit, all: readonly PeerUnit[]): PeerResult | null {
  if (target.unitType === null) return null;
  const base = all.filter(
    (v) =>
      v.unitType === target.unitType &&
      v.vacant === target.vacant &&
      v.value !== null &&
      v.household !== null,
  );
  const hh = householdGroup(target.household ?? 0);
  const tight = base.filter((v) => householdGroup(v.household ?? 0) === hh);
  const group = tight.length >= MIN_GROUP ? tight : base;
  if (group.length < MIN_GROUP) return null;
  const values = group.map((v) => v.value!);
  return {
    median: median(values)!,
    n: group.length,
    byHousehold: group === tight,
    values,
    ids: group.map((v) => v.unitId),
  };
}

/** U5: current value as a multiple of the peer median. */
export const u5 = (value: number | null, peer: PeerResult | null): number | null =>
  value === null || peer === null || peer.median <= 0 ? null : round(value / peer.median, 2);

/** U5b: tercile of `value` inside the peer values (`qcut(3)`). */
export function u5b(value: number | null, peer: PeerResult | null): Rank | null {
  if (value === null || peer === null) return null;
  const sorted = [...peer.values].sort((a, b) => a - b);
  if (value <= quantile(sorted, 1 / 3)) return 'low';
  return value <= quantile(sorted, 2 / 3) ? 'mid' : 'high';
}

/** U6: intensity per person (water) or per m² (electricity); `null` when the divisor is missing or 0. */
export const u6 = (value: number | null, divisor: number | null): number | null =>
  value === null || divisor === null || divisor <= 0 ? null : round(value / divisor, 2);

/** Hint `vacant_usage`: a vacant unit uses more than `limit` m³. Not stored as a flag (CHECK on rule_code). */
export const vacantUsage = (vacant: boolean, value: number | null, limit: number): boolean =>
  vacant && value !== null && value > limit;

/** Hint `peer_outlier`: U5 above `ratio` in two consecutive periods. */
export const peerOutlier = (now: number | null, before: number | null, ratio: number): boolean =>
  now !== null && before !== null && now > ratio && before > ratio;

export type Band = 'low' | 'normal' | 'high' | 'flag' | 'missing';
/** Heat-map colour class of a ratio (U4 or U5); a flagged cell is always `flag`. */
export function band(ratio: number | null, flagged: boolean): Band {
  if (flagged) return 'flag';
  if (ratio === null) return 'missing';
  return ratio < 0.7 ? 'low' : ratio > 1.3 ? 'high' : 'normal';
}
