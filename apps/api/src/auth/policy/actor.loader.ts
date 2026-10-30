import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AppError, Clock, TxRunner } from '../../platform';
import type { SessionInfo } from '../session.service';
import { isRoleCode } from './roles';
import type { Actor, RoleGrant } from './types';

/** Builds the Actor of a live session: person and the role assignments valid today. */
@Injectable()
export class ActorLoader {
  constructor(
    private readonly tx: TxRunner,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async load(session: SessionInfo): Promise<Actor> {
    // Business date in Vietnam as a SQL date; valid_to is included (D-093).
    const today = sql<Date>`${this.clock.today()}::date`;
    return this.tx.run(async (tx) => {
      const user = await tx.db
        .selectFrom('user_account')
        .select(['id', 'person_id', 'status'])
        .where('id', '=', session.userId)
        .executeTakeFirst();
      // Sessions of a disabled account are revoked elsewhere; Policy still refuses to build an actor.
      if (!user || user.status === 'disabled') {
        throw new AppError(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
      }
      const rows = await tx.db
        .selectFrom('role_assignment')
        .select([
          'role_code',
          'scope',
          'building_id',
          'unit_id',
          sql<string>`to_char(valid_from, 'YYYY-MM-DD')`.as('valid_from'),
          sql<string | null>`to_char(valid_to, 'YYYY-MM-DD')`.as('valid_to'),
        ])
        .where('user_id', '=', session.userId)
        .where('valid_from', '<=', today)
        .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', today)]))
        .orderBy('id')
        .execute();
      const assignments: RoleGrant[] = [];
      for (const r of rows) {
        // An unknown role code in the table grants nothing.
        if (!isRoleCode(r.role_code)) continue;
        assignments.push({
          role: r.role_code,
          scope: r.scope,
          buildingId: r.building_id ?? undefined,
          unitId: r.unit_id ?? undefined,
          validFrom: r.valid_from,
          validTo: r.valid_to,
        });
      }
      return { userId: user.id, personId: user.person_id, assignments };
    });
  }
}
