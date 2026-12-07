import { Injectable } from '@nestjs/common';
import { Clock, type TxContext } from '../../platform';
import { ConfigReader } from '../cfg';
import { WaterSeriesReader } from '../mtr';
import { type PeerUnit, type Pt } from './metrics';
import type { Utility } from './analytics.dto';

export interface UnitRow {
  unitId: string;
  code: string;
  buildingId: string;
  buildingCode: string;
  floor: number;
  areaM2: number | null;
  occupancy: string;
  unitType: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  orientation: string | null;
  position: number | null;
  corner: boolean | null;
  view: string | null;
  furnished: string | null;
  parkingSlots: number | null;
  petsAllowed: boolean | null;
  household: number | null;
  tenure: string | null;
  refRent: number | null;
}

/** One utility of the whole project, aligned to `periods` (oldest first). */
export interface UtilityData {
  /** `value[i]` is in m³ (water) or kWh (electricity); `null` = no usable value. */
  units: Map<string, (number | null)[]>;
  /** Master meter per building (water only), m³. */
  masters: Map<string, (number | null)[]>;
}

export interface Thresholds {
  vacantM3: number;
  peerRatio: number;
}

/** Everything one request needs, loaded once: a project is 2 buildings × 120 units × 25 periods. */
export class Snapshot {
  readonly byId: Map<string, UnitRow>;
  constructor(
    readonly units: UnitRow[],
    readonly periods: string[],
    /** Per period: readings locked (FR-MTR-07). `false` = open period, every figure of it is provisional (AC-08). */
    readonly locked: boolean[],
    /** Per period: not comparable (first period, meter replaced). */
    readonly irregular: boolean[],
    readonly water: UtilityData,
    readonly elec: UtilityData,
    readonly thresholds: Thresholds,
  ) {
    this.byId = new Map(units.map((u) => [u.unitId, u]));
  }

  data(utility: Utility): UtilityData {
    return utility === 'water' ? this.water : this.elec;
  }

  /** Series of a unit as comparable points (the metric functions skip irregular periods). */
  pts(utility: Utility, unitId: string): Pt[] {
    const v = this.data(utility).units.get(unitId) ?? [];
    return this.periods.map((_, i) => ({
      value: v[i] ?? null,
      irregular: this.irregular[i] ?? false,
    }));
  }

  indexOf(periodCode: string): number {
    return this.periods.indexOf(periodCode);
  }

  isLocked(i: number): boolean {
    return this.locked[i] ?? false;
  }

  /** Periods that are not locked yet (provisional), oldest first. */
  provisionalPeriods(): string[] {
    return this.periods.filter((_, i) => !this.isLocked(i));
  }

  /**
   * Default period of the manager screens: the newest locked period that holds a value for some unit. Open periods are
   * only shown when asked for by code (AC-08), unless nothing is locked yet.
   */
  latestIndex(): number {
    const has = (i: number) => {
      for (const v of this.water.units.values()) if (v[i] != null) return true;
      return false;
    };
    for (let i = this.periods.length - 1; i >= 0; i--) if (this.isLocked(i) && has(i)) return i;
    for (let i = this.periods.length - 1; i >= 0; i--) if (has(i)) return i;
    return -1;
  }

  /** Newest period (open ones included) in which the unit has a value: the default of the resident's own screen. */
  latestIndexOfUnit(utility: Utility, unitId: string): number {
    const v = this.data(utility).units.get(unitId) ?? [];
    for (let i = this.periods.length - 1; i >= 0; i--) if (v[i] != null) return i;
    return -1;
  }

  peers(utility: Utility, k: number): PeerUnit[] {
    return this.units.map((u) => ({
      unitId: u.unitId,
      unitType: u.unitType,
      household: u.household,
      vacant: u.tenure === 'vacant',
      value: this.data(utility).units.get(u.unitId)?.[k] ?? null,
    }));
  }
}

const DEFAULTS: Thresholds = { vacantM3: 1, peerRatio: 2.5 };

@Injectable()
export class AnalyticsData {
  constructor(
    private readonly series: WaterSeriesReader,
    private readonly config: ConfigReader,
    private readonly clock: Clock,
  ) {}

  async load(tx: TxContext): Promise<Snapshot> {
    const rows = await tx.db
      .selectFrom('v_analytics_unit')
      .selectAll()
      .orderBy('unit_code')
      .execute();
    const units: UnitRow[] = rows.map((r) => ({
      unitId: String(r.unit_id),
      code: String(r.unit_code),
      buildingId: String(r.building_id),
      buildingCode: String(r.building_code),
      floor: Number(r.floor),
      areaM2: r.area_m2_x100 === null ? null : Number(r.area_m2_x100) / 100,
      occupancy: String(r.occupancy_status),
      unitType: r.unit_type,
      bedrooms: r.bedrooms,
      bathrooms: r.bathrooms,
      orientation: r.orientation,
      position: r.position,
      corner: r.corner,
      view: r.view,
      furnished: r.furnished,
      parkingSlots: r.parking_slots,
      petsAllowed: r.pets_allowed,
      household: r.household_size,
      tenure: r.tenure,
      refRent: r.ref_rent_vnd === null ? null : Number(r.ref_rent_vnd),
    }));

    // Water: effective consumption (corrections applied) through the MTR reader. Open periods come too, flagged by
    // `locked` (AC-08): the readings entered so far, shown as provisional.
    const buildings = await this.series.buildings(tx);
    const perBuilding = new Map<string, Awaited<ReturnType<WaterSeriesReader['series']>>>();
    const codes = new Set<string>();
    for (const b of buildings) {
      const s = await this.series.series(tx, b, { includeOpen: true });
      perBuilding.set(b, s);
      for (const p of s) codes.add(p.code);
    }
    const periods = [...codes].sort();
    const at = new Map(periods.map((c, i) => [c, i]));
    const irregular = periods.map(() => false);
    const locked = periods.map(() => true);
    const water: UtilityData = { units: new Map(), masters: new Map() };
    for (const u of units)
      water.units.set(
        u.unitId,
        periods.map(() => null),
      );
    for (const [b, s] of perBuilding) {
      const master: (number | null)[] = periods.map(() => null);
      for (const p of s) {
        const i = at.get(p.code)!;
        if (p.irregular) irregular[i] = true;
        if (!p.locked) locked[i] = false;
        master[i] = p.masterM3x1000 === null ? null : p.masterM3x1000 / 1000;
        for (const u of p.units) {
          const arr = water.units.get(u.unitId);
          if (arr) arr[i] = u.consumptionM3x1000 === null ? null : u.consumptionM3x1000 / 1000;
        }
      }
      water.masters.set(b, master);
    }

    const elec: UtilityData = { units: new Map(), masters: new Map() };
    for (const u of units)
      elec.units.set(
        u.unitId,
        periods.map(() => null),
      );
    const er = await tx.db
      .selectFrom('v_analytics_elec')
      .select(['unit_id', 'period_code', 'kwh_x1000'])
      .execute();
    for (const r of er) {
      const i = at.get(String(r.period_code));
      const arr = elec.units.get(String(r.unit_id));
      if (i !== undefined && arr) arr[i] = Number(r.kwh_x1000) / 1000;
    }
    return new Snapshot(units, periods, locked, irregular, water, elec, await this.thresholds(tx));
  }

  /** `ai.a3.vacant_m3` and `ai.a3.peer_ratio`; a key with no value yet falls back to the proposal (1 m³, 2.5). */
  private async thresholds(tx: TxContext): Promise<Thresholds> {
    const date = this.clock.today();
    const read = async (key: string, fallback: number) => {
      try {
        return await this.config.decimal(tx, key, date);
      } catch {
        return fallback;
      }
    };
    return {
      vacantM3: await read('ai.a3.vacant_m3', DEFAULTS.vacantM3),
      peerRatio: await read('ai.a3.peer_ratio', DEFAULTS.peerRatio),
    };
  }
}
