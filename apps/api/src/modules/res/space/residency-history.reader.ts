import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../../platform';

/** One relation of a unit as the debt history shows it: no name, no contact (PII stays in RES). */
export interface UnitResidencyItem {
  id: string;
  type: string;
  status: string;
  validFrom: string;
  validTo: string | null;
}

/**
 * RES port for PAY (FR-RES-07, FR-RES-16): does a person exist, and which relations a unit had over time. PAY
 * does not name the `person`/`residency` tables (data-model §6A rule 3). Read only, in the caller's transaction.
 */
export abstract class ResidencyHistoryReader {
  abstract personExists(tx: TxContext, personId: string): Promise<boolean>;
  abstract forUnit(tx: TxContext, unitId: string): Promise<UnitResidencyItem[]>;
  /**
   * First day of the person's relations with the unit that are effective on `today` (status `active`, `today` inside
   * [valid_from, valid_to]); `null` when there is none. PAY uses it so a household that moved in later does not read
   * what the previous household sent (P0-5 review M2). Dates are plain `YYYY-MM-DD` (Vietnam business day).
   */
  abstract effectiveSince(
    tx: TxContext,
    personId: string,
    unitId: string,
    today: string,
  ): Promise<string | null>;
  /**
   * LC-05: every approved relation (`active` or `ended`) of the person with the unit, oldest first, so a change of
   * relation on the same unit (owner to tenant) keeps the earlier periods. Dates are `YYYY-MM-DD`.
   */
  abstract personWindows(
    tx: TxContext,
    personId: string,
    unitId: string,
  ): Promise<{ validFrom: string; validTo: string | null }[]>;
}

@Injectable()
export class PgResidencyHistoryReader extends ResidencyHistoryReader {
  async personExists(tx: TxContext, personId: string): Promise<boolean> {
    const row = await tx.db
      .selectFrom('person')
      .select('id')
      .where('id', '=', personId)
      .executeTakeFirst();
    return row !== undefined;
  }

  async effectiveSince(
    tx: TxContext,
    personId: string,
    unitId: string,
    today: string,
  ): Promise<string | null> {
    const row = await tx.db
      .selectFrom('residency')
      .select(sql<string | null>`to_char(min(valid_from), 'YYYY-MM-DD')`.as('since'))
      .where('person_id', '=', personId)
      .where('unit_id', '=', unitId)
      .where('status', '=', 'active')
      .where('valid_from', '<=', sql<Date>`${today}::date`)
      .where((eb) =>
        eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', sql<Date>`${today}::date`)]),
      )
      .executeTakeFirst();
    return row?.since ?? null;
  }

  async personWindows(
    tx: TxContext,
    personId: string,
    unitId: string,
  ): Promise<{ validFrom: string; validTo: string | null }[]> {
    const rows = await tx.db
      .selectFrom('residency')
      .select([
        sql<string>`to_char(valid_from, 'YYYY-MM-DD')`.as('valid_from'),
        sql<string | null>`to_char(valid_to, 'YYYY-MM-DD')`.as('valid_to'),
      ])
      .where('person_id', '=', personId)
      .where('unit_id', '=', unitId)
      .where('status', 'in', ['active', 'ended'])
      .orderBy('valid_from')
      .execute();
    return rows.map((r) => ({ validFrom: r.valid_from, validTo: r.valid_to }));
  }

  async forUnit(tx: TxContext, unitId: string): Promise<UnitResidencyItem[]> {
    const rows = await tx.db
      .selectFrom('residency')
      .select([
        'id',
        'type',
        'status',
        sql<string>`to_char(valid_from, 'YYYY-MM-DD')`.as('valid_from'),
        sql<string | null>`to_char(valid_to, 'YYYY-MM-DD')`.as('valid_to'),
      ])
      .where('unit_id', '=', unitId)
      .where('status', 'in', ['active', 'ended'])
      .orderBy('valid_from')
      .orderBy('id')
      .execute();
    return rows.map((r) => ({
      id: String(r.id),
      type: r.type,
      status: r.status,
      validFrom: r.valid_from,
      validTo: r.valid_to,
    }));
  }
}
