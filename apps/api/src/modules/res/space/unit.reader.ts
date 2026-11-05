import { Injectable } from '@nestjs/common';
import type { TxContext } from '../../../platform';

/** What FEE needs of a unit: its building and area (FR-FEE-02), never owner or resident data. */
export interface UnitArea {
  unitId: string;
  buildingId: string;
  /** Area × 100 (`unit.area_m2_x100`); null = not recorded (FR-FEE-09 blocks such a unit). */
  areaM2x100: number | null;
  occupancyStatus: string;
}

/**
 * RES port for FEE (T08-S06-3, FR-FEE-06): the units of a building and their area, without FEE naming the
 * `unit` table (data-model §6A rule 3). Read only, in the caller's transaction.
 */
export abstract class UnitAreaReader {
  /** One unit, or `undefined` when it does not exist. */
  abstract get(tx: TxContext, unitId: string): Promise<UnitArea | undefined>;

  /**
   * Units of a building by ascending id after `afterId` (keyset paging for chunked jobs, data-model §6:
   * ~50 units per chunk). Pass `afterId` = the last id of the previous page; omit for the first page.
   */
  abstract listByBuilding(
    tx: TxContext,
    buildingId: string,
    opts?: { afterId?: string; limit?: number },
  ): Promise<UnitArea[]>;
}

type Row = {
  id: string;
  building_id: string;
  area_m2_x100: number | null;
  occupancy_status: string;
};
const toUnitArea = (r: Row): UnitArea => ({
  unitId: String(r.id),
  buildingId: String(r.building_id),
  areaM2x100: r.area_m2_x100,
  occupancyStatus: r.occupancy_status,
});

@Injectable()
export class PgUnitAreaReader extends UnitAreaReader {
  async get(tx: TxContext, unitId: string): Promise<UnitArea | undefined> {
    const row = await tx.db
      .selectFrom('unit')
      .select(['id', 'building_id', 'area_m2_x100', 'occupancy_status'])
      .where('id', '=', unitId)
      .executeTakeFirst();
    return row ? toUnitArea(row) : undefined;
  }

  async listByBuilding(
    tx: TxContext,
    buildingId: string,
    opts: { afterId?: string; limit?: number } = {},
  ): Promise<UnitArea[]> {
    let q = tx.db
      .selectFrom('unit')
      .select(['id', 'building_id', 'area_m2_x100', 'occupancy_status'])
      .where('building_id', '=', buildingId)
      .orderBy('id');
    if (opts.afterId !== undefined) q = q.where('id', '>', opts.afterId);
    if (opts.limit !== undefined) q = q.limit(opts.limit);
    return (await q.execute()).map(toUnitArea);
  }
}
