import { Injectable } from '@nestjs/common';
import type { TxContext } from '../../platform';
import { readingDeltas } from './correction.gate';

/** One unit's water consumption in one locked period, for the A3 job (S18). */
export interface UnitSeriesPoint {
  unitId: string;
  /** Closing reading of the period, the reading A3 flags. */
  readingId: string;
  /** m³ × 1000, effective (approved corrections applied). `null` = no usable value (missing reading, baseline). */
  consumptionM3x1000: number | null;
}

export interface WaterSeriesPeriod {
  periodId: string;
  /** `YYYY-MM`. */
  code: string;
  /** Readings of the period are locked (FR-MTR-07). `false` only when `includeOpen` was asked: the figures are provisional. */
  locked: boolean;
  /**
   * The period is not comparable with the others: not a `regular` period, or a meter was replaced in it
   * (FR-MTR-03). A3 neither judges it nor learns from it (BR-772: no false alarm on a known exception).
   */
  irregular: boolean;
  /** `synthetic` unless every reading of the period says otherwise; copied to the flag (D-116). */
  dataOrigin: string;
  units: UnitSeriesPoint[];
  /** Effective consumption of the building's master meter (m³ × 1000); `null` = no usable master reading. */
  masterM3x1000: number | null;
}

/**
 * MTR port for A3 (T08-S18-1): the water consumption of one building (units and master meter), locked periods only,
 * oldest first. Analytics may ask for the open periods too (`includeOpen`, flagged `locked: false`): their readings are
 * the ones entered so far, rejected readings left out; A3 and the forecast never pass it.
 * Water only (BR-771); the A3 module never reads the meter tables (data-model §6A). Read only.
 */
export abstract class WaterSeriesReader {
  /** Buildings that have at least one meter. */
  abstract buildings(tx: TxContext): Promise<string[]>;
  abstract series(
    tx: TxContext,
    buildingId: string,
    opts?: { includeOpen?: boolean },
  ): Promise<WaterSeriesPeriod[]>;
}

@Injectable()
export class PgWaterSeriesReader extends WaterSeriesReader {
  async buildings(tx: TxContext): Promise<string[]> {
    const rows = await tx.db
      .selectFrom('meter')
      .select('building_id')
      .distinct()
      .orderBy('building_id')
      .execute();
    return rows.map((r) => String(r.building_id));
  }

  async series(
    tx: TxContext,
    buildingId: string,
    opts: { includeOpen?: boolean } = {},
  ): Promise<WaterSeriesPeriod[]> {
    let query = tx.db
      .selectFrom('meter_reading as r')
      .innerJoin('meter as m', 'm.id', 'r.meter_id')
      .innerJoin('billing_period as bp', 'bp.id', 'r.period_id')
      .select([
        'r.id',
        'r.period_id',
        'r.meter_id',
        'r.unit_id',
        'r.status',
        'r.reading_kind',
        'r.consumption_m3_x1000',
        'r.prev_reading_id',
        'r.data_origin',
        'm.kind as meter_kind',
        'bp.code',
        'bp.kind as period_kind',
        'bp.cutoff_date',
        'bp.reading_locked_at',
      ])
      .where('r.building_id', '=', buildingId);
    query =
      opts.includeOpen === true
        ? query.where((eb) =>
            eb.or([eb('bp.reading_locked_at', 'is not', null), eb('r.status', '<>', 'rejected')]),
          )
        : query.where('bp.reading_locked_at', 'is not', null);
    const rows = await query.orderBy('bp.cutoff_date').orderBy('r.measured_on').execute();
    if (rows.length === 0) return [];
    const replaced = await tx.db
      .selectFrom('meter_replacement as x')
      .innerJoin('meter as m', 'm.id', 'x.meter_id')
      .select(['x.period_id'])
      .where('m.building_id', '=', buildingId)
      .execute();
    const replacedPeriods = new Set(replaced.map((r) => String(r.period_id)));
    const real = rows.filter((r) => r.status !== 'missing');
    const deltas = await readingDeltas(tx, [
      ...real.map((r) => String(r.id)),
      ...real.map((r) => (r.prev_reading_id === null ? null : String(r.prev_reading_id))),
    ]);
    const delta = (id: string | null) => (id === null ? 0 : (deltas.get(id) ?? 0));

    const periods = new Map<string, WaterSeriesPeriod>();
    const units = new Map<string, Map<string, UnitSeriesPoint>>();
    const origins = new Map<string, Set<string>>();
    for (const r of rows) {
      const pid = String(r.period_id);
      let period = periods.get(pid);
      if (!period) {
        period = {
          periodId: pid,
          code: r.code,
          locked: r.reading_locked_at !== null,
          irregular: r.period_kind !== 'regular' || replacedPeriods.has(pid),
          dataOrigin: 'synthetic',
          units: [],
          masterM3x1000: null,
        };
        periods.set(pid, period);
        units.set(pid, new Map());
        origins.set(pid, new Set());
      }
      origins.get(pid)!.add(String(r.data_origin));
      if (String(r.meter_kind) === 'master') {
        if (r.status !== 'missing' && r.consumption_m3_x1000 !== null)
          period.masterM3x1000 =
            (period.masterM3x1000 ?? 0) +
            Number(r.consumption_m3_x1000) +
            delta(String(r.id)) -
            delta(r.prev_reading_id === null ? null : String(r.prev_reading_id));
        continue;
      }
      if (r.unit_id === null) continue;
      const uid = String(r.unit_id);
      const byUnit = units.get(pid)!;
      const point = byUnit.get(uid) ?? {
        unitId: uid,
        readingId: String(r.id),
        consumptionM3x1000: null,
      };
      if (r.reading_kind === 'period_close') point.readingId = String(r.id);
      if (r.status !== 'missing' && r.consumption_m3_x1000 !== null) {
        const value =
          Number(r.consumption_m3_x1000) +
          delta(String(r.id)) -
          delta(r.prev_reading_id === null ? null : String(r.prev_reading_id));
        point.consumptionM3x1000 = (point.consumptionM3x1000 ?? 0) + value;
      }
      byUnit.set(uid, point);
    }
    return [...periods.values()].map((p) => {
      const set = origins.get(p.periodId)!;
      return {
        ...p,
        dataOrigin: set.size === 1 ? [...set][0]! : set.has('real') ? 'real' : 'synthetic',
        units: [...units.get(p.periodId)!.values()],
      };
    });
  }
}
