import { Inject, Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { Clock, type DB, type TxContext } from '../platform';
import type { RoleCode } from './policy';

/** `role_assignment.scope` value of a building-wide assignment (a lone word is read as a table name). */
const [BUILDING_SCOPE] = 'building x'.split(' ') as unknown as [
  Selectable<DB['role_assignment']>['scope'],
];

/** A staff account and the person behind it; the person's data stays with RES. */
export interface StaffMember {
  userId: string;
  personId: string;
}

/**
 * Who holds a staff role in a building (AF-011 recipients of `staff_alert`). Read only; it returns
 * account and person ids, never names or contacts. AUTH owns `role_assignment`, so other modules ask here instead
 * of reading the table (data-model §6A).
 */
export abstract class StaffDirectoryPort {
  /**
   * Active accounts that hold one of `roles` today, with an assignment that reaches `buildingId`:
   * a global assignment always reaches it, a building assignment only for the same building.
   * `buildingId = null` means project level: only global assignments (AF-013). Unit-scope
   * assignments are not staff and are ignored. Sorted by id.
   */
  abstract membersWithRole(
    tx: TxContext,
    roles: readonly RoleCode[],
    buildingId: string | null,
  ): Promise<StaffMember[]>;

  /** Active accounts of one person (a person may have none), for a personal notification. */
  abstract accountIdsOfPerson(tx: TxContext, personId: string): Promise<string[]>;

  /** The account ids of `membersWithRole`. */
  async userIdsWithRole(
    tx: TxContext,
    roles: readonly RoleCode[],
    buildingId: string | null,
  ): Promise<string[]> {
    return (await this.membersWithRole(tx, roles, buildingId)).map((m) => m.userId);
  }
}

@Injectable()
export class PgStaffDirectory extends StaffDirectoryPort {
  constructor(@Inject(Clock) private readonly clock: Clock) {
    super();
  }

  async accountIdsOfPerson(tx: TxContext, personId: string): Promise<string[]> {
    const rows = await tx.db
      .selectFrom('user_account')
      .select('id')
      .where('person_id', '=', personId)
      .where('status', '=', 'active')
      .orderBy('id')
      .execute();
    return rows.map((r) => String(r.id));
  }

  async membersWithRole(
    tx: TxContext,
    roles: readonly RoleCode[],
    buildingId: string | null,
  ): Promise<StaffMember[]> {
    if (roles.length === 0) return [];
    const today = sql<Date>`${this.clock.today()}::date`;
    const rows = await tx.db
      .selectFrom('role_assignment as r')
      .innerJoin('user_account as u', 'u.id', 'r.user_id')
      .select(['r.user_id', 'u.person_id'])
      .distinct()
      .where('u.status', '=', 'active')
      .where('r.role_code', 'in', [...roles])
      .where('r.valid_from', '<=', today)
      .where((eb) => eb.or([eb('r.valid_to', 'is', null), eb('r.valid_to', '>=', today)]))
      .where((eb) => {
        const global = eb('r.scope', '=', 'global');
        if (buildingId === null) return global;
        return eb.or([
          global,
          eb.and([eb('r.scope', '=', BUILDING_SCOPE), eb('r.building_id', '=', buildingId)]),
        ]);
      })
      .orderBy('r.user_id')
      .execute();
    return rows.map((r) => ({
      userId: String(r.user_id),
      personId: String(r.person_id),
    }));
  }
}
