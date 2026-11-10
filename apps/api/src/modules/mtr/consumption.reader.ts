import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../platform';
import { readingDeltas } from './correction.gate';
import { UNIT_KIND, dateText } from './mtr.common';

/** One stretch of consumption inside a period (a mid-period reading splits the period in two, FR-MTR-08). */
export interface ConsumptionSegment {
  readingId: string;
  kind: 'period_close' | 'mid_period';
  /** Day the reading was taken (`YYYY-MM-DD`). */
  measuredOn: string;
  /** m³ × 1000; `null` for a baseline (the meter's first reading has nothing to subtract). */
  consumptionM3x1000: number | null;
}

/** Result of the consumption gate for one unit and period (S06 reads only through this). */
export type UnitConsumption =
  /** Readings of the period are not locked yet: FEE must not price the period (FR-MTR-07). */
  | { state: 'not_locked' }
  /** The unit has no active meter in the period. */
  | { state: 'no_meter' }
  /** FR-MTR-06: no closing reading; never an implicit 0 (BR-206). */
  | { state: 'missing' }
  | {
      state: 'ok';
      /** Sum of the segments with a value, m³ × 1000. */
      totalM3x1000: number;
      segments: ConsumptionSegment[];
    };

/**
 * The consumption gate of MTR (DoD of S05, data-model §6A): FEE and the other consumers read consumption
 * per period and unit through this class and never touch the meter tables. It answers only for periods whose
 * readings are locked, so a fee is never priced from a number that can still change. Consumption is the effective
 * one (FR-MTR-07, S08-4): a reading and its predecessor count with their newest approved correction.
 */
export abstract class ConsumptionReader {
  abstract unitConsumption(
    tx: TxContext,
    periodId: string,
    unitId: string,
  ): Promise<UnitConsumption>;
}

@Injectable()
export class PgConsumptionReader extends ConsumptionReader {
  async unitConsumption(tx: TxContext, periodId: string, unitId: string): Promise<UnitConsumption> {
    const period = await tx.db
      .selectFrom('billing_period')
      .select('reading_locked_at')
      .where('id', '=', periodId)
      .executeTakeFirst();
    if (!period || period.reading_locked_at === null) return { state: 'not_locked' };
    const rows = await tx.db
      .selectFrom('meter_reading as r')
      .innerJoin('meter as m', 'm.id', 'r.meter_id')
      .select([
        'r.id',
        'r.reading_kind',
        'r.status',
        'r.consumption_m3_x1000',
        'r.prev_reading_id',
        dateText('r.measured_on').as('measured_on'),
      ])
      .where('r.period_id', '=', periodId)
      .where('m.unit_id', '=', unitId)
      .where(sql<boolean>`m.kind::text = ${UNIT_KIND}`)
      .orderBy('r.measured_on')
      .execute();
    const real = rows.filter((r) => r.status !== 'missing');
    if (rows.length === 0) {
      const meter = await tx.db
        .selectFrom('meter')
        .select('id')
        .where('unit_id', '=', unitId)
        .where('active', '=', true)
        .limit(1)
        .executeTakeFirst();
      return meter ? { state: 'missing' } : { state: 'no_meter' };
    }
    if (!real.some((r) => r.reading_kind === 'period_close')) return { state: 'missing' };
    // stored = value − previous value (at record time); effective = stored + δ(reading) − δ(previous).
    const deltas = await readingDeltas(tx, [
      ...real.map((r) => r.id),
      ...real.map((r) => r.prev_reading_id),
    ]);
    const delta = (id: string | null) => (id === null ? 0 : (deltas.get(id) ?? 0));
    const segments = real.map((r): ConsumptionSegment => ({
      readingId: r.id,
      kind: r.reading_kind as ConsumptionSegment['kind'],
      measuredOn: r.measured_on,
      consumptionM3x1000:
        r.consumption_m3_x1000 === null
          ? null
          : Number(r.consumption_m3_x1000) + delta(r.id) - delta(r.prev_reading_id),
    }));
    return {
      state: 'ok',
      totalM3x1000: segments.reduce((sum, s) => sum + (s.consumptionM3x1000 ?? 0), 0),
      segments,
    };
  }
}
