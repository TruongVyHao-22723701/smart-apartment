import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { TxContext } from '../../../platform';

/**
 * RES port for PAY (T08-S07-2, FR-PAY-07): finds the units of one building by their printed code, so the
 * simulated statement adapter can suggest a match without PAY naming the `unit` table (data-model §6A rule 3).
 * Read only, in the caller's transaction.
 */
export abstract class UnitCodeReader {
  /**
   * Maps the upper-cased code to the unit id for every code that exists in the building (comparison ignores
   * case). A code used by two units cannot happen (`UNIQUE (building_id, code)`).
   */
  abstract findByCodes(
    tx: TxContext,
    buildingId: string,
    codes: readonly string[],
  ): Promise<Map<string, string>>;

  /** The printed code of each unit that exists (unit id → code), for report labels (S07-3). */
  abstract codesOf(tx: TxContext, unitIds: readonly string[]): Promise<Map<string, string>>;
}

@Injectable()
export class PgUnitCodeReader extends UnitCodeReader {
  async findByCodes(
    tx: TxContext,
    buildingId: string,
    codes: readonly string[],
  ): Promise<Map<string, string>> {
    const upper = [...new Set(codes.map((c) => c.toUpperCase()))];
    if (upper.length === 0) return new Map();
    const rows = await tx.db
      .selectFrom('unit')
      .select(['id', 'code'])
      .where('building_id', '=', buildingId)
      .where(sql<boolean>`upper(code) = ANY(${upper}::text[])`)
      .execute();
    return new Map(rows.map((r) => [r.code.toUpperCase(), String(r.id)] as const));
  }

  async codesOf(tx: TxContext, unitIds: readonly string[]): Promise<Map<string, string>> {
    if (unitIds.length === 0) return new Map();
    const rows = await tx.db
      .selectFrom('unit')
      .select(['id', 'code'])
      .where('id', 'in', [...unitIds])
      .execute();
    return new Map(rows.map((r) => [String(r.id), r.code] as const));
  }
}
