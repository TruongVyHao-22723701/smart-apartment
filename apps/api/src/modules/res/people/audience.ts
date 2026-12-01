import { Inject, Injectable, Module } from '@nestjs/common';
import { sql } from 'kysely';
import { Clock, type TxContext } from '../../../platform';

export type AudienceScope =
  | { kind: 'project' }
  | { kind: 'building'; buildingId: string }
  | { kind: 'floor'; buildingId: string; floor: number }
  | { kind: 'unit'; unitId: string };

export interface AudienceMember {
  residencyId: string;
  personId: string;
  unitId: string;
  buildingId: string;
}

/**
 * RES port for NTF (brief S04 Q1, DN-1): who is a recipient of a notice. A recipient is an
 * effective residency today: status active and today inside [valid_from, valid_to] (FR-AUTH-03).
 * Read only; it returns ids, never names or contacts (PII stays in the people module).
 */
export abstract class AudiencePort {
  /** Effective residencies in the scope, one row per residency, ordered by id. */
  abstract recipients(tx: TxContext, scope: AudienceScope): Promise<AudienceMember[]>;
  /** Person of a residency that is in force today, or `undefined`. */
  abstract effectivePersonOf(tx: TxContext, residencyId: string): Promise<string | undefined>;
  /** Whether the person has any residency in force today. */
  abstract hasEffectiveResidency(tx: TxContext, personId: string): Promise<boolean>;
  /** Building of a unit, or `undefined` when the unit does not exist. */
  abstract buildingOfUnit(tx: TxContext, unitId: string): Promise<string | undefined>;
  /** Ids of all buildings, ordered. */
  abstract buildingIds(tx: TxContext): Promise<string[]>;
  /** Unit code of each residency (any status), for staff screens that show where a notice went. */
  abstract unitCodes(tx: TxContext, residencyIds: readonly string[]): Promise<Map<string, string>>;
}

@Injectable()
export class PgAudience extends AudiencePort {
  constructor(@Inject(Clock) private readonly clock: Clock) {
    super();
  }

  /** Residencies in force today: status active and today inside [valid_from, valid_to]. */
  private effective(tx: TxContext) {
    const today = sql<Date>`${this.clock.today()}::date`;
    return tx.db
      .selectFrom('residency as r')
      .where('r.status', '=', 'active')
      .where('r.valid_from', '<=', today)
      .where((eb) => eb.or([eb('r.valid_to', 'is', null), eb('r.valid_to', '>=', today)]));
  }

  async effectivePersonOf(tx: TxContext, residencyId: string): Promise<string | undefined> {
    const row = await this.effective(tx)
      .select('r.person_id')
      .where('r.id', '=', residencyId)
      .executeTakeFirst();
    return row ? String(row.person_id) : undefined;
  }

  async hasEffectiveResidency(tx: TxContext, personId: string): Promise<boolean> {
    const row = await this.effective(tx)
      .select('r.id')
      .where('r.person_id', '=', personId)
      .limit(1)
      .executeTakeFirst();
    return row !== undefined;
  }

  async recipients(tx: TxContext, scope: AudienceScope): Promise<AudienceMember[]> {
    let query = this.effective(tx)
      .innerJoin('unit as u', 'u.id', 'r.unit_id')
      .select(['r.id', 'r.person_id', 'r.unit_id', 'r.building_id'])
      .orderBy('r.id');
    if (scope.kind === 'building' || scope.kind === 'floor') {
      query = query.where('r.building_id', '=', scope.buildingId);
    }
    if (scope.kind === 'floor') query = query.where('u.floor', '=', scope.floor);
    if (scope.kind === 'unit') query = query.where('r.unit_id', '=', scope.unitId);
    const rows = await query.execute();
    return rows.map((r) => ({
      residencyId: String(r.id),
      personId: String(r.person_id),
      unitId: String(r.unit_id),
      buildingId: String(r.building_id),
    }));
  }

  async buildingOfUnit(tx: TxContext, unitId: string): Promise<string | undefined> {
    if (!/^\d{1,18}$/.test(unitId)) return undefined;
    const row = await tx.db
      .selectFrom('unit')
      .select('building_id')
      .where('id', '=', unitId)
      .executeTakeFirst();
    return row ? String(row.building_id) : undefined;
  }

  async unitCodes(tx: TxContext, residencyIds: readonly string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (residencyIds.length === 0) return out;
    const rows = await tx.db
      .selectFrom('residency as r')
      .innerJoin('unit as u', 'u.id', 'r.unit_id')
      .select(['r.id', 'u.code'])
      .where('r.id', 'in', [...residencyIds])
      .execute();
    for (const r of rows) out.set(String(r.id), r.code);
    return out;
  }

  async buildingIds(tx: TxContext): Promise<string[]> {
    const rows = await tx.db.selectFrom('building').select('id').orderBy('id').execute();
    return rows.map((r) => String(r.id));
  }
}

/** Exports the port. NTF imports this module; it does not import `PeopleModule` a second time. */
@Module({
  providers: [PgAudience, { provide: AudiencePort, useExisting: PgAudience }],
  exports: [AudiencePort],
})
export class AudienceModule {}
