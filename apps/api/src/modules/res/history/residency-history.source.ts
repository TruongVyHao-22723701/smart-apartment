import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Actor } from '../../../auth';
import { AppError, Clock, type TxContext } from '../../../platform';
import type { HistorySource } from './history-source';
import type { HistoryQuery } from './history.dto';

const TITLES = { owner: 'Chủ sở hữu', tenant: 'Người thuê', cohabitant: 'Ở cùng' };

@Injectable()
export class ResidencyHistorySource implements HistorySource {
  readonly key = 'residency';
  constructor(private readonly clock: Clock) {}

  async list(tx: TxContext, actor: Actor, query: HistoryQuery) {
    if (!actor.personId) return { items: [], next_cursor: null };
    const limit = query.limit ?? 25;
    const after = query.cursor === undefined ? undefined : decodeHistoryCursor(query.cursor);
    let q = tx.db
      .selectFrom('residency as r')
      .innerJoin('unit as u', 'u.id', 'r.unit_id')
      .select([
        'r.id',
        'r.person_id',
        'r.unit_id',
        'r.building_id',
        'r.type',
        'r.status',
        'u.code as unit_code',
        sql<string>`to_char(r.valid_from, 'YYYY-MM-DD')`.as('valid_from'),
        sql<string | null>`to_char(r.valid_to, 'YYYY-MM-DD')`.as('valid_to'),
      ])
      .where('r.person_id', '=', actor.personId)
      .where('r.status', 'in', ['active', 'ended'])
      .orderBy('r.id')
      .limit(limit + 1);
    if (query.unit_id !== undefined) q = q.where('r.unit_id', '=', query.unit_id);
    if (after !== undefined) q = q.where('r.id', '>', after);
    const rows = await q.execute();
    const page = rows.slice(0, limit);
    const today = this.clock.today();
    return {
      items: page.map((r) => ({
        view: {
          id: r.id,
          source: this.key,
          unit_id: r.unit_id,
          unit_code: r.unit_code,
          building_id: r.building_id,
          title: TITLES[r.type as keyof typeof TITLES],
          valid_from: r.valid_from,
          valid_to: r.valid_to,
          effective:
            r.status === 'active' &&
            r.valid_from <= today &&
            (r.valid_to === null || today <= r.valid_to),
        },
        resource: {
          type: 'residency',
          id: r.id,
          unitId: r.unit_id,
          buildingId: r.building_id,
          personId: r.person_id,
          recordDate: r.valid_from,
          directlyVerified: true,
        },
      })),
      next_cursor:
        rows.length > limit ? Buffer.from(`hr:${page.at(-1)!.id}`).toString('base64url') : null,
    };
  }
}

function decodeHistoryCursor(cursor: string): string {
  const match = /^hr:(\d{1,18})$/.exec(Buffer.from(cursor, 'base64url').toString());
  if (!match) throw new AppError(400, 'BAD_REQUEST', 'Con trỏ lịch sử không hợp lệ');
  return match[1]!;
}
