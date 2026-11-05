import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../../platform';

/**
 * RES port for FEE (S06-2, FR-RES-13, BR-605): how many vehicles of each type a unit has at the cutoff
 * date of a billing period. A vehicle counts when `valid_from <= cutoff` and (`valid_to` is empty or
 * `valid_to >= cutoff`) and its status is `active` or `ended` (a stopped vehicle still counts for the
 * days before it stopped; one stopped after the cutoff applies from the next period). Read only: ids and
 * counts, never plates (PII). Runs in the caller's transaction so the count is consistent with its read.
 */
export abstract class VehicleCountReader {
  /** Count per vehicle type for one unit; a type with no vehicle is absent. */
  abstract countByType(
    tx: TxContext,
    unitId: string,
    cutoff: string,
  ): Promise<Record<string, number>>;

  /** Count per unit and type for every unit of a building that has at least one counted vehicle. */
  abstract countByUnit(
    tx: TxContext,
    buildingId: string,
    cutoff: string,
  ): Promise<Map<string, Record<string, number>>>;
}

@Injectable()
export class PgVehicleCountReader extends VehicleCountReader {
  async countByType(tx: TxContext, unitId: string, cutoff: string) {
    const rows = await tx.db
      .selectFrom('vehicle')
      .select(['vehicle_type', sql<string>`count(*)`.as('n')])
      .where('unit_id', '=', unitId)
      .where('status', 'in', ['active', 'ended'])
      .where(sql<boolean>`valid_from <= ${cutoff}::date`)
      .where(sql<boolean>`(valid_to is null or valid_to >= ${cutoff}::date)`)
      .groupBy('vehicle_type')
      .execute();
    return Object.fromEntries(rows.map((r) => [r.vehicle_type, Number(r.n)]));
  }

  async countByUnit(tx: TxContext, buildingId: string, cutoff: string) {
    const rows = await tx.db
      .selectFrom('vehicle')
      .select(['unit_id', 'vehicle_type', sql<string>`count(*)`.as('n')])
      .where('building_id', '=', buildingId)
      .where('status', 'in', ['active', 'ended'])
      .where(sql<boolean>`valid_from <= ${cutoff}::date`)
      .where(sql<boolean>`(valid_to is null or valid_to >= ${cutoff}::date)`)
      .groupBy(['unit_id', 'vehicle_type'])
      .orderBy('unit_id')
      .execute();
    const out = new Map<string, Record<string, number>>();
    for (const r of rows) {
      const entry = out.get(r.unit_id) ?? {};
      entry[r.vehicle_type] = Number(r.n);
      out.set(r.unit_id, entry);
    }
    return out;
  }
}

/**
 * Where the per-unit vehicle limit comes from (FR-RES-14). RES (L2) may not import CFG (same layer), so
 * the app wires an adapter over `ConfigReader`. `null` = no limit configured: no limit warning.
 */
export abstract class VehicleLimitSource {
  abstract maxPerUnit(tx: TxContext, buildingId: string, date: string): Promise<number | null>;
}
