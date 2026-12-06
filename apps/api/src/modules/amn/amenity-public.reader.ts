import { Injectable } from '@nestjs/common';
import { Clock, TxRunner } from '../../platform';
import { rulesOn } from './amn.rules';

/** One amenity with the rule version in force today: public house rules only, no booking or person data. */
export interface PublicAmenityRule {
  id: string;
  name: string;
  buildingId: string | null;
  openState: string;
  mode: string | null;
  openTime: string | null;
  closeTime: string | null;
  slotMinutes: number | null;
  capacity: number | null;
  quotaCount: number | null;
  quotaPeriod: string | null;
  requiresApproval: boolean | null;
  cancelBeforeMinutes: number | null;
  rulesText: string | null;
}

/**
 * Read-only view of the amenity catalogue for the resident assistant (D-184): the amenities of the given buildings
 * plus the project-wide ones, each with its current rule. The caller resolves which buildings the asker may see.
 */
@Injectable()
export class AmenityPublicReader {
  constructor(
    private readonly tx: TxRunner,
    private readonly clock: Clock,
  ) {}

  async rules(buildingIds: readonly string[]): Promise<PublicAmenityRule[]> {
    const today = this.clock.today();
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('amenity')
        .select(['id', 'name', 'building_id', 'open_state'])
        .orderBy('name')
        .orderBy('id')
        .limit(60);
      q = buildingIds.length
        ? q.where((eb) =>
            eb.or([eb('building_id', 'is', null), eb('building_id', 'in', [...buildingIds])]),
          )
        : q.where('building_id', 'is', null);
      const rows = await q.execute();
      const current = await rulesOn(
        tx,
        rows.map((r) => r.id),
        today,
      );
      return rows.map((r): PublicAmenityRule => {
        const rule = current.get(r.id);
        return {
          id: r.id,
          name: r.name,
          buildingId: r.building_id,
          openState: r.open_state,
          mode: rule?.mode ?? null,
          openTime: rule?.open_time?.slice(0, 5) ?? null,
          closeTime: rule?.close_time?.slice(0, 5) ?? null,
          slotMinutes: rule?.slot_minutes ?? null,
          capacity: rule?.capacity ?? null,
          quotaCount: rule?.quota_count ?? null,
          quotaPeriod: rule?.quota_period ?? null,
          requiresApproval: rule?.requires_approval ?? null,
          cancelBeforeMinutes: rule?.cancel_before_minutes ?? null,
          rulesText: rule?.rules_text ?? null,
        };
      });
    });
  }
}
