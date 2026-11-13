// A3 detection rules (FR-AI-12, FR-AI-14, BR-771…775). Pure: no database, no Nest, no clock. Every number
// comes from `A3Config` (configuration, NFR-09). The label is "cần kiểm tra", never a leak verdict (BR-773).

export interface A3Config {
  /** History needed before a statistical or jump rule may speak; fewer periods => it does not count (BR-772). */
  minPeriods: number;
  /** At most this many prior periods feed the mean and standard deviation. */
  windowPeriods: number;
  /** Consecutive periods of zero consumption that raise `zero_streak`. */
  zeroPeriods: number;
  /** Jump: consumption at or above this multiple of the rolling mean. */
  jumpFactor: number;
  /** Statistical: z-score at or above this (upward only: a leak raises consumption). */
  zscore: number;
  /** Building level: share of the master meter not seen at the units, in percent (BR-774). */
  lossPct: number;
}

export const RULE_CODES = ['zero_streak', 'jump', 'zscore', 'master_loss'] as const;
export type RuleCode = (typeof RULE_CODES)[number];

/** One period of one unit. `value` is m³ × 1000, `null` when there is no usable reading. */
export interface SeriesPoint {
  value: number | null;
  /** Meter replaced or non-regular period: not judged, not learned from. */
  irregular: boolean;
}

const usable = (p: SeriesPoint): p is SeriesPoint & { value: number } =>
  !p.irregular && p.value !== null;

/**
 * Rules for the newest point of `history + current`. Returns the rule that fires, at most one of
 * `jump`/`zscore` (jump is the hard rule and wins) plus `zero_streak` when it applies.
 * Nothing fires for an irregular or missing current point.
 */
export function evaluatePoint(
  history: readonly SeriesPoint[],
  current: SeriesPoint,
  cfg: A3Config,
): RuleCode[] {
  if (!usable(current)) return [];
  const fired: RuleCode[] = [];
  const x = current.value;

  // Hard rule: zero for `zeroPeriods` periods in a row (this one and the previous ones, none missing).
  const need = Math.max(1, cfg.zeroPeriods) - 1;
  if (x === 0) {
    const tail = history.slice(history.length - need);
    if (tail.length === need && tail.every((p) => usable(p) && p.value === 0))
      fired.push('zero_streak');
  }

  // History for the jump and statistical layers: regular periods with a value, newest `windowPeriods`.
  const past = history.filter(usable).slice(-Math.max(1, cfg.windowPeriods));
  if (past.length < Math.max(2, cfg.minPeriods)) return fired; // missing history: not counted (SC-304)
  const values = past.map((p) => p.value);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean > 0 && x >= cfg.jumpFactor * mean) {
    fired.push('jump');
    return fired;
  }
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1);
  const sd = Math.sqrt(variance);
  if (sd > 0 && (x - mean) / sd >= cfg.zscore) fired.push('zscore');
  return fired;
}

export interface LossInput {
  /** m³ × 1000; `null` = no master reading. */
  masterM3x1000: number | null;
  /** Sum over the units that have a value. */
  unitsM3x1000: number;
  /** Units with no usable value in the period: a gap would inflate the loss, so the check is skipped. */
  unitsWithoutValue: number;
}

/** Loss in percent of the master meter, or `null` when it cannot be computed honestly (BR-774). */
export function lossPct(input: LossInput): number | null {
  if (input.masterM3x1000 === null || input.masterM3x1000 <= 0 || input.unitsWithoutValue > 0)
    return null;
  return (
    Math.round(((input.masterM3x1000 - input.unitsM3x1000) * 10_000) / input.masterM3x1000) / 100
  );
}

/** `true` when the building-level flag should be raised (above the configured share). */
export const lossExceeds = (pct: number | null, cfg: A3Config): boolean =>
  pct !== null && pct > cfg.lossPct;

/** The fixed-threshold baseline of success-criteria §5.3 (consumption up by more than `ratio` over the last period). */
export function baselineFlag(
  history: readonly SeriesPoint[],
  current: SeriesPoint,
  ratio = 2,
): boolean {
  const prev = [...history].reverse().find(usable);
  return (
    usable(current) &&
    prev !== undefined &&
    prev.value > 0 &&
    current.value > prev.value * (1 + ratio)
  );
}
