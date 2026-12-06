// STANDOUT-01 (PROPOSAL): monthly water forecaster + standardized residual, the TypeScript port of
// ml/water_forecast/wf_common.py. Pure: no database, no Nest, no clock. The weights are learned in Python on real
// meters (BDG2) and generated into ./water-model.ts; model.test.ts checks this port against ml/water_forecast/out/parity.json.

export interface WaterModel {
  name: string;
  version: string;
  status?: string;
  trained_on: string;
  attribution: string;
  features: readonly string[];
  lags: number;
  season: number;
  coef: readonly number[];
  intercept: number;
  sigma_global: number;
  sigma_k: number;
  sigma_floor: number;
  /** |z| at or above this is "cần kiểm tra" (chosen on training folds, PROPOSAL default). */
  z_threshold: number;
  interval_z: number;
  min_peers: number;
}

/** log1p of m³; `null` (no usable reading) stays NaN. */
export const toLog = (m3: number | null): number =>
  m3 === null || !Number.isFinite(m3) ? Number.NaN : Math.log1p(Math.max(0, m3));

function median(values: readonly number[]): number {
  const a = [...values].sort((x, y) => x - y);
  const mid = a.length >> 1;
  return a.length % 2 === 1 ? a[mid]! : (a[mid - 1]! + a[mid]!) / 2;
}

/** The newest `lags` usable values before t, newest first. */
function pastValues(L: readonly number[], t: number, lags: number): number[] {
  const past: number[] = [];
  for (let i = t - 1; i >= 0 && past.length < lags; i--) if (!Number.isNaN(L[i]!)) past.push(L[i]!);
  return past;
}

export interface Features {
  f: number[];
  base: number;
}

/** Features of point t (t may be L.length for a next-period forecast), or null when history is short (SR-05). */
export function featuresAt(
  L: readonly number[],
  t: number,
  m: WaterModel,
  peer = Number.NaN,
): Features | null {
  const past = pastValues(L, t, m.lags);
  if (past.length < m.lags) return null;
  const base = median(past);
  const s = t - m.season;
  const sOk = s >= 0 && s < L.length && !Number.isNaN(L[s]!);
  const pOk = !Number.isNaN(peer);
  return {
    f: [
      past[0]! - base,
      past[1]! - base,
      past[2]! - base,
      sOk ? L[s]! - base : 0,
      sOk ? 1 : 0,
      pOk ? peer : 0,
      pOk ? 1 : 0,
    ],
    base,
  };
}

const predictDev = (f: readonly number[], m: WaterModel): number =>
  f.reduce((acc, v, i) => acc + v * m.coef[i]!, m.intercept);

/**
 * Per unit of one building: leave-one-out median of the other units' same-period deviation from their own base.
 * It carries what the whole building did this period (season, holidays, a supply cut) so one unit is judged
 * against its neighbours, not only against its own past.
 */
export function peerDevs(group: readonly (readonly number[])[], m: WaterModel): number[][] {
  const T = group[0]?.length ?? 0;
  const D = group.map((L) =>
    Array.from({ length: T }, (_, t) => {
      if (Number.isNaN(L[t]!)) return Number.NaN;
      const past = pastValues(L, t, m.lags);
      return past.length === m.lags ? L[t]! - median(past) : Number.NaN;
    }),
  );
  return group.map((_, j) =>
    Array.from({ length: T }, (_, t) => {
      const others: number[] = [];
      for (let k = 0; k < group.length; k++)
        if (k !== j && !Number.isNaN(D[k]![t]!)) others.push(D[k]![t]!);
      return others.length >= m.min_peers ? median(others) : Number.NaN;
    }),
  );
}

export function madSigma(res: readonly number[]): number {
  const med = median(res);
  return 1.4826 * median(res.map((r) => Math.abs(r - med)));
}

export interface ScoredPoint {
  /** Forecast in log1p(m³). */
  forecastLog: number;
  /** Standardized residual; null when the point has no reading. */
  z: number | null;
  sigma: number;
}

/** Causal scoring of every point (same recipe as `score_series` in Python). */
export function scoreSeries(
  L: readonly number[],
  m: WaterModel,
  peer?: readonly number[],
): (ScoredPoint | null)[] {
  const out: (ScoredPoint | null)[] = [];
  const pastRes: number[] = [];
  for (let t = 0; t < L.length; t++) {
    const r = featuresAt(L, t, m, peer?.[t] ?? Number.NaN);
    if (r === null) {
      out.push(null);
      continue;
    }
    const pred = r.base + predictDev(r.f, m);
    const n = pastRes.length;
    const si = n >= 3 ? madSigma(pastRes) : m.sigma_global;
    const sigma = Math.max(
      Math.sqrt((n * si ** 2 + m.sigma_k * m.sigma_global ** 2) / (n + m.sigma_k)),
      m.sigma_floor,
    );
    if (Number.isNaN(L[t]!)) {
      out.push({ forecastLog: pred, z: null, sigma });
      continue;
    }
    out.push({ forecastLog: pred, z: (L[t]! - pred) / sigma, sigma });
    pastRes.push(L[t]! - pred);
  }
  return out;
}

/** Next period, before any reading exists (no peer information yet). */
export function forecastNext(L: readonly number[], m: WaterModel): number | null {
  const r = featuresAt(L, L.length, m);
  return r === null ? null : r.base + predictDev(r.f, m);
}

/** log1p(m³) → m³, rounded to 0.1. */
export const fromLog = (v: number): number => Math.round(Math.expm1(v) * 10) / 10;
