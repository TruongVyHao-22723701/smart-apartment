import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../platform';
import {
  ConfigReader,
  type ConfigEntry,
  type FeeTypeEntry,
  type WaterTierSet,
} from './config.reader';
import type { ConfigValueType } from './config.values';

/** `DATE` as `YYYY-MM-DD` text (never a JS Date: a time zone must not move the day). */
export const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

/** ConfigReader over PostgreSQL. Reads only; every write goes through the change-request flow. */
@Injectable()
export class PgConfigReader extends ConfigReader {
  async find(
    tx: TxContext,
    key: string,
    date: string,
    buildingId?: string | null,
  ): Promise<ConfigEntry | undefined> {
    const base = () =>
      tx.db
        .selectFrom('config_value')
        .select([
          'param_key',
          'building_id',
          'value_text',
          'value_type',
          dateText('effective_from').as('effective_from'),
          'change_request_id',
        ])
        .where('param_key', '=', key)
        .where(sql<boolean>`effective_from <= ${date}::date`)
        .orderBy('effective_from', 'desc')
        .limit(1);
    // A building-level version wins over the project-wide one (data-model §3).
    let row =
      buildingId === undefined || buildingId === null
        ? undefined
        : await base().where('building_id', '=', buildingId).executeTakeFirst();
    row ??= await base().where('building_id', 'is', null).executeTakeFirst();
    if (!row) return undefined;
    return {
      key: row.param_key,
      buildingId: row.building_id,
      text: row.value_text,
      type: row.value_type as ConfigValueType,
      effectiveFrom: row.effective_from,
      changeRequestId: row.change_request_id,
    };
  }

  async waterTiers(tx: TxContext, date: string): Promise<WaterTierSet | undefined> {
    // One set = the rows sharing the largest effective_from <= date (a set is approved whole).
    const latest = await tx.db
      .selectFrom('water_tier')
      .select(['effective_from'])
      .where(sql<boolean>`effective_from <= ${date}::date`)
      .orderBy('effective_from', 'desc')
      .limit(1)
      .executeTakeFirst();
    if (!latest) return undefined;
    const rows = await tx.db
      .selectFrom('water_tier')
      .select([
        'tier_no',
        'from_m3',
        'to_m3',
        'price_vnd_per_m3',
        'norm_basis',
        'change_request_id',
        dateText('effective_from').as('effective_from'),
      ])
      .where('effective_from', '=', latest.effective_from)
      .orderBy('tier_no')
      .execute();
    const first = rows[0];
    if (!first) return undefined;
    return {
      effectiveFrom: first.effective_from,
      normBasis: first.norm_basis,
      changeRequestId: first.change_request_id,
      tiers: rows.map((r) => ({
        tierNo: r.tier_no,
        fromM3: r.from_m3,
        toM3: r.to_m3,
        priceVndPerM3: Number(r.price_vnd_per_m3),
      })),
    };
  }

  async feeTypes(tx: TxContext, opts?: { enabledOnly?: boolean }): Promise<FeeTypeEntry[]> {
    let q = tx.db
      .selectFrom('fee_type')
      .select(['id', 'code', 'name', 'enabled', 'alloc_priority'])
      .orderBy('alloc_priority')
      .orderBy('id');
    if (opts?.enabledOnly === true) q = q.where('enabled', '=', true);
    const rows = await q.execute();
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      enabled: r.enabled,
      allocPriority: r.alloc_priority,
    }));
  }
}
