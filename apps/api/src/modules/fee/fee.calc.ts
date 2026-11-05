// Pure fee formulas of FEE (T08-S06-2, FR-FEE-02…04, FR-FEE-10, BR-302…306). No database, no Nest, no clock:
// every input is a value the caller read through a gate (ConfigReader, VehicleCountReader, ConsumptionReader).
// Money is exact: amounts are BigInt rationals and are rounded to whole VND once per line (SC-412), never per step.

export type RoundMode = 'nearest' | 'down' | 'up';
export const ROUND_MODES: readonly RoundMode[] = ['nearest', 'down', 'up'];

/** An exact non-negative amount `num / den` in VND. */
export interface Exact {
  num: bigint;
  den: bigint;
}

const DECIMAL = /^\d{1,12}(\.\d{1,6})?$/;
const SCALE = 1_000_000n;

/** A decimal config value (`'12500'`, `'3.5'`) as an integer scaled by 10^6; throws on a malformed one. */
export function decimalScaled(text: string): bigint {
  if (!DECIMAL.test(text)) throw new RangeError(`not a non-negative decimal: ${text}`);
  const [whole = '0', frac = ''] = text.split('.');
  return BigInt(whole) * SCALE + BigInt(frac.padEnd(6, '0'));
}

/** Rounds `x` to whole VND. `nearest` rounds half up (to the đồng, FR-FEE-10 default). */
export function roundVnd(x: Exact, mode: RoundMode): number {
  if (x.den <= 0n || x.num < 0n)
    throw new RangeError('amount must be non-negative with a positive denominator');
  const q = x.num / x.den;
  const r = x.num % x.den;
  let out = q;
  if (mode === 'up' && r > 0n) out = q + 1n;
  else if (mode === 'nearest' && r * 2n >= x.den) out = q + 1n;
  if (out > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('amount too large');
  return Number(out);
}

/** FR-FEE-02: area × price per m². `areaM2x100` is the unit's area × 100 (RES stores it that way). */
export function managementExact(areaM2x100: number, priceVndPerM2: string): Exact {
  if (!Number.isInteger(areaM2x100) || areaM2x100 <= 0) {
    throw new RangeError('area must be a positive integer (m² × 100)');
  }
  return { num: BigInt(areaM2x100) * decimalScaled(priceVndPerM2), den: 100n * SCALE };
}

export interface ParkingBasisLine {
  vehicleType: string;
  count: number;
  priceVnd: string;
}

/** FR-FEE-03: Σ count × price of the type. A type with a count but no price is an error for the caller to raise. */
export function parkingExact(lines: readonly ParkingBasisLine[]): Exact {
  let num = 0n;
  for (const l of lines) {
    if (!Number.isInteger(l.count) || l.count < 0)
      throw new RangeError('count must be a non-negative integer');
    num += BigInt(l.count) * decimalScaled(l.priceVnd);
  }
  return { num, den: SCALE };
}

export interface WaterTier {
  tierNo: number;
  fromM3: number;
  /** null = no upper bound. */
  toM3: number | null;
  priceVndPerM3: number;
}

export interface WaterTierPart {
  tierNo: number;
  /** m³ × 1000 that fall in this tier. */
  m3x1000: number;
  priceVndPerM3: number;
}

/**
 * FR-FEE-04: water by cumulative tiers, `per_meter` norm only (D-076, SR-14). A tier covers
 * `[fromM3, toM3)`; consumption above one tier is charged tier by tier. Consumption is m³ × 1000.
 * Returns the exact amount and the per-tier breakdown (for the notice line `basis`).
 */
export function waterExact(
  totalM3x1000: number,
  tiers: readonly WaterTier[],
): { exact: Exact; parts: WaterTierPart[] } {
  if (!Number.isInteger(totalM3x1000) || totalM3x1000 < 0) {
    throw new RangeError('consumption must be a non-negative integer (m³ × 1000)');
  }
  const sorted = [...tiers].sort((a, b) => a.tierNo - b.tierNo);
  let num = 0n;
  const parts: WaterTierPart[] = [];
  for (const t of sorted) {
    const lo = t.fromM3 * 1000;
    const hi = t.toM3 === null ? Number.POSITIVE_INFINITY : t.toM3 * 1000;
    const inTier = Math.max(0, Math.min(totalM3x1000, hi) - lo);
    if (inTier === 0) continue;
    num += BigInt(inTier) * BigInt(t.priceVndPerM3);
    parts.push({ tierNo: t.tierNo, m3x1000: inTier, priceVndPerM3: t.priceVndPerM3 });
  }
  return { exact: { num, den: 1000n }, parts };
}

/** Adds the VAT percentage (`'8'`, `'10'`; absent = none, FR-FEE-10) to an exact amount. */
export function withVat(x: Exact, vatPercent: string | undefined): Exact {
  if (vatPercent === undefined) return x;
  return { num: x.num * (100n * SCALE + decimalScaled(vatPercent)), den: x.den * 100n * SCALE };
}

export interface LineOptions {
  rounding: RoundMode;
  /** Absent = no VAT (default). */
  vatPercent?: string;
}

/** Final whole-VND amount of one line: VAT first, then one rounding (BR-306). */
export function finishLine(x: Exact, opts: LineOptions): number {
  return roundVnd(withVat(x, opts.vatPercent), opts.rounding);
}
