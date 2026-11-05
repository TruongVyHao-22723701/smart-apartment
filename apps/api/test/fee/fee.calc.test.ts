import { describe, expect, it } from 'vitest';
import {
  decimalScaled,
  finishLine,
  managementExact,
  parkingExact,
  roundVnd,
  waterExact,
  type WaterTier,
} from '../../src/modules/fee/fee.calc';

// T08-S06-2: hand-calculated fixtures (SC-104, SC-412). Every expected number below was worked out on paper.
const TIERS: WaterTier[] = [
  { tierNo: 1, fromM3: 0, toM3: 10, priceVndPerM3: 6_000 },
  { tierNo: 2, fromM3: 10, toM3: 20, priceVndPerM3: 8_000 },
  { tierNo: 3, fromM3: 20, toM3: null, priceVndPerM3: 12_000 },
];
const NEAREST = { rounding: 'nearest' as const };

describe('management fee (FR-FEE-02)', () => {
  it('70 m² × 12 500 = 875 000', () => {
    expect(finishLine(managementExact(7_000, '12500'), NEAREST)).toBe(875_000);
  });
  it('65.5 m² × 12 500 = 818 750', () => {
    expect(finishLine(managementExact(6_550, '12500'), NEAREST)).toBe(818_750);
  });
  it('51.55 m² × 12 345 = 636 384.75 rounds by config', () => {
    const x = managementExact(5_155, '12345');
    expect(finishLine(x, { rounding: 'nearest' })).toBe(636_385);
    expect(finishLine(x, { rounding: 'down' })).toBe(636_384);
    expect(finishLine(x, { rounding: 'up' })).toBe(636_385);
  });
  it('refuses a unit without area (FR-FEE-09)', () => {
    expect(() => managementExact(0, '12500')).toThrow(RangeError);
  });
});

describe('parking fee (FR-FEE-03)', () => {
  it('2 cars × 1 200 000 + 1 motorbike × 120 000 = 2 520 000', () => {
    const x = parkingExact([
      { vehicleType: 'car', count: 2, priceVnd: '1200000' },
      { vehicleType: 'motorbike', count: 1, priceVnd: '120000' },
    ]);
    expect(finishLine(x, NEAREST)).toBe(2_520_000);
  });
  it('no vehicle = 0', () => {
    expect(finishLine(parkingExact([]), NEAREST)).toBe(0);
  });
});

describe('water by tiers (FR-FEE-04)', () => {
  it('25.5 m³ crosses 2 tier boundaries: 60 000 + 80 000 + 66 000 = 206 000', () => {
    const { exact, parts } = waterExact(25_500, TIERS);
    expect(finishLine(exact, NEAREST)).toBe(206_000);
    expect(parts.map((p) => p.m3x1000)).toEqual([10_000, 10_000, 5_500]);
  });
  it('12.345 m³ = 60 000 + 2.345 × 8 000 = 78 760', () => {
    expect(finishLine(waterExact(12_345, TIERS).exact, NEAREST)).toBe(78_760);
  });
  it('exactly on a boundary (10 m³) stays in tier 1: 60 000', () => {
    const { exact, parts } = waterExact(10_000, TIERS);
    expect(finishLine(exact, NEAREST)).toBe(60_000);
    expect(parts).toHaveLength(1);
  });
  it('zero consumption = 0 with no tier part', () => {
    const { exact, parts } = waterExact(0, TIERS);
    expect(finishLine(exact, NEAREST)).toBe(0);
    expect(parts).toEqual([]);
  });
  it('0.001 m³ at 6 500 = 6.5 rounds once, by config', () => {
    const t: WaterTier[] = [{ tierNo: 1, fromM3: 0, toM3: null, priceVndPerM3: 6_500 }];
    const x = waterExact(1, t).exact;
    expect(finishLine(x, { rounding: 'nearest' })).toBe(7);
    expect(finishLine(x, { rounding: 'down' })).toBe(6);
  });
  it('is the same whatever order the tiers arrive in', () => {
    expect(waterExact(25_500, [...TIERS].reverse()).exact).toEqual(waterExact(25_500, TIERS).exact);
  });
});

describe('VAT and rounding (FR-FEE-10)', () => {
  it('default: no VAT', () => {
    expect(finishLine(managementExact(7_000, '12500'), NEAREST)).toBe(875_000);
  });
  it('8 % on 875 000 = 945 000; 10 % on 818 750 = 900 625', () => {
    expect(finishLine(managementExact(7_000, '12500'), { ...NEAREST, vatPercent: '8' })).toBe(
      945_000,
    );
    expect(finishLine(managementExact(6_550, '12500'), { ...NEAREST, vatPercent: '10' })).toBe(
      900_625,
    );
  });
  it('rounds half up and rounds only once', () => {
    expect(roundVnd({ num: 5n, den: 2n }, 'nearest')).toBe(3);
    expect(roundVnd({ num: 4n, den: 3n }, 'nearest')).toBe(1);
    expect(roundVnd({ num: 4n, den: 3n }, 'up')).toBe(2);
    expect(roundVnd({ num: 4n, den: 3n }, 'down')).toBe(1);
  });
  it('rejects malformed decimals', () => {
    for (const bad of ['abc', '-1', '1.1234567', '', '1e3']) {
      expect(() => decimalScaled(bad)).toThrow(RangeError);
    }
  });
});
