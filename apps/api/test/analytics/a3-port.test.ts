// The seed (db/seed/sim-a3.mjs) re-implements the A3 rules in plain JS so it can raise the flags without a server.
// Both implementations must agree on every series, otherwise the demo flags and a live A3 run would differ.
import { describe, expect, it } from 'vitest';
import {
  evaluatePoint,
  lossPct,
  type A3Config,
  type SeriesPoint,
} from '../../src/modules/ai/anomaly';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as port from '../../../../db/seed/sim-a3.mjs';

const CFG: A3Config = {
  minPeriods: 6,
  windowPeriods: 12,
  zeroPeriods: 2,
  jumpFactor: 3,
  zscore: 3,
  lossPct: 20,
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

describe('A3 port used by the seed', () => {
  it('uses the thresholds of cfg-data.mjs', () => {
    expect(port.A3_DEFAULT).toEqual(CFG);
  });

  it('agrees with evaluatePoint on 2 000 random series', () => {
    const r = rng(20261207);
    for (let n = 0; n < 2000; n++) {
      const len = 1 + Math.floor(r() * 16);
      const base = Math.floor(r() * 30_000);
      const history: SeriesPoint[] = Array.from({ length: len }, () => {
        const roll = r();
        return {
          value: roll < 0.08 ? null : roll < 0.18 ? 0 : Math.round(base * (0.7 + r() * 0.6)),
          irregular: r() < 0.05,
        };
      });
      const roll = r();
      const current: SeriesPoint = {
        value: roll < 0.05 ? null : roll < 0.15 ? 0 : Math.round(base * (0.5 + r() * 4)),
        irregular: r() < 0.03,
      };
      expect(port.evaluatePoint(history, current, CFG)).toEqual(
        evaluatePoint(history, current, CFG),
      );
    }
  });

  it('the §4.1 leak fires zscore only', () => {
    const v = [14.0, 13.5, 12.8, 11.0, 13.2, 14.6, 15.8, 16.4, 16.0, 15.5, 14.8, 14.2].map((x) => ({
      value: x * 1000,
      irregular: false,
    }));
    expect(port.evaluatePoint(v, { value: 25_600, irregular: false }, CFG)).toEqual(['zscore']);
  });

  it('loss percent agrees', () => {
    for (const input of [
      { masterM3x1000: 2_800_000, unitsM3x1000: 2_190_000, unitsWithoutValue: 0 },
      { masterM3x1000: 2_800_000, unitsM3x1000: 2_190_000, unitsWithoutValue: 1 },
      { masterM3x1000: null, unitsM3x1000: 5, unitsWithoutValue: 0 },
      { masterM3x1000: 0, unitsM3x1000: 5, unitsWithoutValue: 0 },
    ])
      expect(port.lossPct(input)).toEqual(lossPct(input));
  });
});
