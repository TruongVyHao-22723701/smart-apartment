import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { Clock, TxRunner } from '../../platform';
import { ConfigReader, type WaterTierSet } from './config.reader';

/** One public fee parameter (a unit price or a percentage) in force today. */
export interface PublicFeeRate {
  key: string;
  buildingId: string | null;
  text: string;
  type: string;
}

export interface PublicFeeSchedule {
  rates: PublicFeeRate[];
  feeTypes: { code: string; name: string }[];
  water?: WaterTierSet;
}

/**
 * The public price list for the resident assistant (D-184): `fee.*` parameters in force today (project-wide, plus the
 * given buildings), enabled fee types and the water tiers. Rates only: no per-unit amounts, nothing personal.
 */
@Injectable()
export class PublicFeeReader {
  constructor(
    private readonly tx: TxRunner,
    private readonly clock: Clock,
    private readonly config: ConfigReader,
  ) {}

  async schedule(buildingIds: readonly string[]): Promise<PublicFeeSchedule> {
    const today = this.clock.today();
    return this.tx.run(async (tx) => {
      const rows = await sql<{
        param_key: string;
        building_id: string | null;
        value_text: string;
        value_type: string;
      }>`
        select distinct on (param_key, building_id) param_key, building_id::text as building_id, value_text, value_type
        from config_value
        where param_key like 'fee.%' and effective_from <= ${today}::date
        order by param_key, building_id nulls first, effective_from desc`.execute(tx.db);
      const allowed = new Set(buildingIds);
      const types = await this.config.feeTypes(tx, { enabledOnly: true });
      return {
        rates: rows.rows
          .filter((r) => r.building_id === null || allowed.has(r.building_id))
          .map((r) => ({
            key: r.param_key,
            buildingId: r.building_id,
            text: r.value_text,
            type: r.value_type,
          })),
        feeTypes: types.map((t) => ({ code: t.code, name: t.name })),
        water: await this.config.waterTiers(tx, today),
      };
    });
  }
}
