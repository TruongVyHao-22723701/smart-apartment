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
