import { describe, expect, it } from 'vitest';
import type { ConfigEntry, WaterTierSet } from '../../src/modules/cfg';
import { ConfigMissingError, ConfigReader } from '../../src/modules/cfg';
import { FeeCalculator } from '../../src/modules/fee';
import type { UnitConsumption } from '../../src/modules/mtr';
import { ConsumptionReader } from '../../src/modules/mtr';
import { VehicleCountReader } from '../../src/modules/res';
import type { TxContext } from '../../src/platform';

// T08-S06-2: the per-unit formulas with stubbed gates (no database): SC-104 hand figures, BR-206, FR-FEE-09.
const TX = {} as TxContext;
const entry = (key: string, text: string): ConfigEntry => ({
  key,
  buildingId: null,
  text,
  type: 'decimal',
  effectiveFrom: '2026-01-01',
  changeRequestId: '1',
});
const TIERS: WaterTierSet = {
  effectiveFrom: '2026-01-01',
  normBasis: 'per_meter',
  changeRequestId: '9',
  tiers: [
    { tierNo: 1, fromM3: 0, toM3: 10, priceVndPerM3: 6_000 },
    { tierNo: 2, fromM3: 10, toM3: 20, priceVndPerM3: 8_000 },
    { tierNo: 3, fromM3: 20, toM3: null, priceVndPerM3: 12_000 },
  ],
};
const FEE_TYPES = [
  { id: '1', code: 'water', name: 'Nước', enabled: true, allocPriority: 1 },
  { id: '2', code: 'parking', name: 'Xe', enabled: true, allocPriority: 2 },
  { id: '3', code: 'management', name: 'Quản lý', enabled: true, allocPriority: 3 },
  { id: '4', code: 'electricity_unit', name: 'Điện', enabled: false, allocPriority: 4 },
];

function calculator(opts: {
  water: UnitConsumption;
  vehicles?: Record<string, number>;
  config?: Record<string, string>;
  tiers?: WaterTierSet | undefined;
}) {
  const values: Record<string, string> = {
    'fee.mgmt.unit_price_vnd_per_m2': '12500',
    'fee.parking.car': '1200000',
    'fee.parking.motorbike': '120000',
    ...opts.config,
  };
  const config = new (class extends ConfigReader {
    async find(_tx: TxContext, key: string) {
      return key in values ? entry(key, values[key]!) : undefined;
    }
    async waterTiers() {
      return 'tiers' in opts ? opts.tiers : TIERS;
    }
    async feeTypes(_tx: TxContext, o?: { enabledOnly?: boolean }) {
      return o?.enabledOnly ? FEE_TYPES.filter((t) => t.enabled) : FEE_TYPES;
    }
  })();
  const vehicles = new (class extends VehicleCountReader {
    async countByType() {
      return opts.vehicles ?? {};
    }
    async countByUnit() {
      return new Map();
    }
  })();
  const consumption = new (class extends ConsumptionReader {
    async unitConsumption() {
      return opts.water;
    }
  })();
  return new FeeCalculator(config, vehicles, consumption);
}
const INPUT = {
  unitId: '7',
  buildingId: '1',
  periodId: '5',
  cutoff: '2026-10-25',
  areaM2x100: 7_000,
};
const okWater = (totalM3x1000: number): UnitConsumption => ({
  state: 'ok',
  totalM3x1000,
  segments: [
    {
      readingId: '1',
      kind: 'period_close',
      measuredOn: '2026-10-25',
      consumptionM3x1000: totalM3x1000,
    },
  ],
});
const amounts = (r: { lines: { feeTypeCode: string; amountVnd: number }[] }) =>
  Object.fromEntries(r.lines.map((l) => [l.feeTypeCode, l.amountVnd]));

describe('FeeCalculator (T08-S06-2)', () => {
  it('prices a unit with 2 cars, 1 motorbike and 25.5 m³ (SC-104)', async () => {
    const r = await calculator({
      water: okWater(25_500),
      vehicles: { car: 2, motorbike: 1 },
    }).calculateUnit(TX, INPUT);
    expect(amounts(r)).toEqual({ management: 875_000, parking: 2_520_000, water: 206_000 });
    expect(r.missingReading).toBe(false);
    const water = r.lines.find((l) => l.feeTypeCode === 'water')!;
    expect(water.consumption).toEqual({ from: '2026-10-25', to: '2026-10-25' });
    expect(water.basis).toMatchObject({
      tier_set_effective_from: '2026-01-01',
      rounding: 'nearest',
    });
    // One line per fee, water never folded into management (FR-FEE-06).
    expect(r.lines.map((l) => l.feeTypeCode)).toEqual(['management', 'parking', 'water']);
  });

  it('an empty unit still pays the fixed fee; no vehicles, no meter: only management (FR-FEE-04)', async () => {
    const r = await calculator({ water: { state: 'no_meter' } }).calculateUnit(TX, INPUT);
    expect(amounts(r)).toEqual({ management: 875_000 });
    expect(r.missingReading).toBe(false);
  });

  it('a unit without a closing reading gets no water line and is flagged, never priced at 0 (BR-206)', async () => {
    const r = await calculator({ water: { state: 'missing' }, vehicles: { car: 1 } }).calculateUnit(
      TX,
      INPUT,
    );
    expect(amounts(r)).toEqual({ management: 875_000, parking: 1_200_000 });
    expect(r.missingReading).toBe(true);
  });

  it('zero consumption leaves the water line out (a receivable is always above 0)', async () => {
    const r = await calculator({ water: okWater(0) }).calculateUnit(TX, INPUT);
    expect(amounts(r)).toEqual({ management: 875_000 });
  });

  it('refuses a period whose readings are not locked', async () => {
    await expect(
      calculator({ water: { state: 'not_locked' } }).calculateUnit(TX, INPUT),
    ).rejects.toMatchObject({ status: 409, code: 'PERIOD_NOT_LOCKED' });
  });

  it('blocks a unit without area (FR-FEE-09)', async () => {
    await expect(
      calculator({ water: { state: 'no_meter' } }).calculateUnit(TX, {
        ...INPUT,
        areaM2x100: null,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'UNIT_AREA_MISSING' });
  });

  it('a missing price is a configuration error, not a 0', async () => {
    await expect(
      calculator({ water: { state: 'no_meter' }, vehicles: { bicycle: 1 } }).calculateUnit(
        TX,
        INPUT,
      ),
    ).rejects.toBeInstanceOf(ConfigMissingError);
    await expect(
      calculator({ water: okWater(1_000), tiers: undefined }).calculateUnit(TX, INPUT),
    ).rejects.toMatchObject({ code: 'CONFIG_MISSING' });
  });

  it('rounding and VAT come from configuration (FR-FEE-10)', async () => {
    const r = await calculator({
      water: { state: 'no_meter' },
      config: { 'fee.vat_percent': '8', 'fee.rounding': 'down' },
    }).calculateUnit(TX, INPUT);
    expect(amounts(r)).toEqual({ management: 945_000 });
    await expect(
      calculator({
        water: { state: 'no_meter' },
        config: { 'fee.rounding': 'banker' },
      }).calculateUnit(TX, INPUT),
    ).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
  });
});
