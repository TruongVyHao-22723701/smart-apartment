// A3 evaluation on labelled synthetic series (success-criteria §5.3, §7, BR-776, SC-304). Pure and deterministic:
// a seeded generator, the A3 rules and the fixed-threshold baseline run over the same data. Synthetic data is the
// main source (D-116); nothing here stands for a real building.
import { type A3Config, type SeriesPoint, baselineFlag, evaluatePoint } from './rules';

export type Incident = 'jump' | 'zero_run' | 'slow_leak' | 'meter_replaced' | 'vacant';

export interface LabelledPoint extends SeriesPoint {
  /** Positive for an injected fault that a person should check. Replacement and vacancy are labelled normal. */
  incident: Incident | null;
  /** Id of the injected event, so a multi-period fault counts once for recall. */
  eventId: number | null;
}

/** mulberry32: small seeded PRNG, so the report is reproducible. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GenerateOptions {
  units: number;
  periods: number;
  seed: number;
}

/**
 * One series per unit (m³ × 1000): base use 8–25 m³ with ±15 % noise, then one fault per unit for 60 % of the
 * units, placed after the history A3 needs. Replacement and vacancy are normal events that must not raise a flag.
 */
export function generateSeries(opts: GenerateOptions): LabelledPoint[][] {
  const rnd = prng(opts.seed);
  let event = 0;
  const out: LabelledPoint[][] = [];
  for (let u = 0; u < opts.units; u++) {
    const base = 8_000 + Math.floor(rnd() * 17_000);
    const noise = () => Math.round(base * (0.85 + rnd() * 0.3));
    const s: LabelledPoint[] = Array.from({ length: opts.periods }, () => ({
      value: noise(),
      irregular: false,
      incident: null,
      eventId: null,
    }));
    const roll = rnd();
    const at = 8 + Math.floor(rnd() * (opts.periods - 12));
    if (roll < 0.15) {
      const id = ++event;
      s[at] = {
        value: base * (3 + Math.floor(rnd() * 3)),
        irregular: false,
        incident: 'jump',
        eventId: id,
      };
    } else if (roll < 0.3) {
      const id = ++event;
      for (const i of [at, at + 1, at + 2])
        s[i] = { value: 0, irregular: false, incident: 'zero_run', eventId: id };
    } else if (roll < 0.45) {
      const id = ++event;
      for (let k = 0; k < 4; k++)
        s[at + k] = {
          value: Math.round(noise() * (1 + 0.45 * (k + 1))),
          irregular: false,
          incident: 'slow_leak',
          eventId: id,
        };
    } else if (roll < 0.52) {
      // meter replaced: the period is an exception and the new meter starts low (not an incident).
      s[at] = {
        value: Math.round(base * 0.1),
        irregular: true,
        incident: 'meter_replaced',
        eventId: null,
      };
    } else if (roll < 0.6) {
      // vacant for 4 periods: zeros that are normal for the building, labelled normal (a known cost of A3).
      for (let k = 0; k < 4; k++)
        s[at + k] = { value: 0, irregular: false, incident: 'vacant', eventId: null };
    }
    out.push(s);
  }
  return out;
}

export interface Score {
  flagged: number;
  truePositive: number;
  incidents: number;
  detected: number;
  precision: number;
  recall: number;
  evaluatedPoints: number;
  /** Flags on points that are not part of an injected fault, per evaluated unit-period (SC-304 "cảnh báo giả"). */
  falseAlertsPerUnitPeriod: number;
}

export interface Evaluation {
  units: number;
  periods: number;
  incidents: number;
  a3: Score;
  baseline: Score;
}

function score(
  series: LabelledPoint[][],
  flagAt: (history: LabelledPoint[], current: LabelledPoint) => boolean,
  minHistory: number,
): Score {
  let flagged = 0;
  let tp = 0;
  let evaluated = 0;
  const detected = new Set<number>();
  const incidents = new Set<number>();
  for (const s of series) {
    for (const p of s) if (p.eventId !== null) incidents.add(p.eventId);
    for (let i = minHistory; i < s.length; i++) {
      const cur = s[i]!;
      evaluated++;
      if (!flagAt(s.slice(0, i), cur)) continue;
      flagged++;
      if (cur.incident !== null && cur.incident !== 'meter_replaced' && cur.incident !== 'vacant') {
        tp++;
        if (cur.eventId !== null) detected.add(cur.eventId);
      }
    }
  }
  return {
    flagged,
    truePositive: tp,
    incidents: incidents.size,
    detected: detected.size,
    precision: flagged === 0 ? 1 : tp / flagged,
    recall: incidents.size === 0 ? 1 : detected.size / incidents.size,
    evaluatedPoints: evaluated,
    falseAlertsPerUnitPeriod: evaluated === 0 ? 0 : (flagged - tp) / evaluated,
  };
}

/** Same points for both detectors: from period `minPeriods` on (before it A3 does not count by design). */
export function evaluate(opts: GenerateOptions, cfg: A3Config): Evaluation {
  const series = generateSeries(opts);
  const a3 = score(series, (h, c) => evaluatePoint(h, c, cfg).length > 0, cfg.minPeriods);
  const baseline = score(series, (h, c) => baselineFlag(h, c, 2), cfg.minPeriods);
  return { units: opts.units, periods: opts.periods, incidents: a3.incidents, a3, baseline };
}
