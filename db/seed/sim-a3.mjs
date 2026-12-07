// Plain-JS port of the A3 rules (apps/api/src/modules/ai/anomaly/rules.ts) so the seed can create the flags A3 would
// raise on the simulated water history, without a running server. Keep it equal to the TypeScript:
// apps/api/test/analytics/a3-port.test.ts feeds both the same series. Pure: no database, no clock.

/** Thresholds as seeded in cfg-data.mjs (ai.a3.*). */
export const A3_DEFAULT = {
  minPeriods: 6,
  windowPeriods: 12,
  zeroPeriods: 2,
  jumpFactor: 3.0,
  zscore: 3.0,
  lossPct: 20.0,
};

const usable = (p) => !p.irregular && p.value !== null;

/** Rules firing for `current` given the older points. Same order and same early returns as `evaluatePoint`. */
export function evaluatePoint(history, current, cfg = A3_DEFAULT) {
  if (!usable(current)) return [];
  const fired = [];
  const x = current.value;
  const need = Math.max(1, cfg.zeroPeriods) - 1;
  if (x === 0) {
    const tail = history.slice(history.length - need);
    if (tail.length === need && tail.every((p) => usable(p) && p.value === 0))
      fired.push('zero_streak');
  }
  const past = history.filter(usable).slice(-Math.max(1, cfg.windowPeriods));
  if (past.length < Math.max(2, cfg.minPeriods)) return fired;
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

/** Share of the master meter not seen at the units, in percent; null when it cannot be computed honestly. */
export function lossPct({ masterM3x1000, unitsM3x1000, unitsWithoutValue }) {
  if (masterM3x1000 === null || masterM3x1000 <= 0 || unitsWithoutValue > 0) return null;
  return Math.round(((masterM3x1000 - unitsM3x1000) * 10_000) / masterM3x1000) / 100;
}

/**
 * Flags A3 would raise when run on every period in turn.
 * @param {{code: string, irregular: boolean, units: {unitCode: string, value: number|null}[], master: number|null}[]} periods oldest first, one building
 * @returns {{period: string, unitCode: string|null, rule: string, snapshot: object}[]}
 */
export function runA3(periods, cfg = A3_DEFAULT) {
  const flags = [];
  periods.forEach((target, at) => {
    const prior = periods.slice(0, at);
    for (const unit of target.units) {
      const history = prior.map((p) => ({
        value: p.units.find((u) => u.unitCode === unit.unitCode)?.value ?? null,
        irregular: p.irregular,
      }));
      if (target.irregular || unit.value === null) continue;
      const usableCount = history.filter(usable).length;
      for (const rule of evaluatePoint(history, { value: unit.value, irregular: false }, cfg))
        flags.push({
          period: target.code,
          unitCode: unit.unitCode,
          rule,
          snapshot: {
            period_code: target.code,
            consumption_m3_x1000: unit.value,
            history_periods: usableCount,
            thresholds: cfg,
          },
        });
    }
    const pct = lossPct({
      masterM3x1000: target.master,
      unitsM3x1000: target.units.reduce((s, u) => s + (u.value ?? 0), 0),
      unitsWithoutValue: target.units.filter((u) => u.value === null).length,
    });
    if (pct !== null && pct > cfg.lossPct)
      flags.push({
        period: target.code,
        unitCode: null,
        rule: 'master_loss',
        snapshot: {
          period_code: target.code,
          master_m3_x1000: target.master,
          loss_pct: pct,
          thresholds: cfg,
        },
      });
  });
  return flags;
}
