import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, type RoleCode, StaffDirectoryPort } from '../../auth';
import { Clock, TxRunner, type TxContext } from '../../platform';
import { AudiencePort } from '../res';
import { DEFAULT_LIMIT, ID, decodeCursor, encodeCursor, notFound } from './ntf.common';
import type { UserNotificationDto, UserNotificationPageDto } from './ntf.dto';

/** What a business module says; the text is shown to the recipient as is (no other person's PII, D-022). */
export interface UserMessage {
  /** Short snake_case code of the event, e.g. `residency_request`, `ticket_comment`. */
  kind: string;
  title: string;
  body: string;
  /** Page of the web app to open, starting with `/`. */
  link?: string;
  /** Who caused it; that account is not told about its own action. */
  actorUserId?: string | null;
}

/** One recipient: an account, or the person of a residency that is in force today. */
export type NotifyUserRequest = UserMessage & ({ userId: string } | { residencyId: string });

/** Everybody who holds one of `roles` in the building today (`null` = project level). */
export type NotifyRolesRequest = UserMessage & {
  roles: readonly RoleCode[];
  buildingId: string | null;
};

/** D-171: personal in-app notifications. Writes run in the caller's transaction. */
@Injectable()
export class UserNotificationService {
  constructor(
    private readonly tx: TxRunner,
    private readonly clock: Clock,
    private readonly audience: AudiencePort,
    private readonly staff: StaffDirectoryPort,
  ) {}

  async notifyUser(tx: TxContext, request: NotifyUserRequest): Promise<number> {
    if ('userId' in request) return this.insert(tx, [request.userId], request);
    const personId = await this.audience.effectivePersonOf(tx, request.residencyId);
    if (personId === undefined) return 0;
    return this.insert(tx, await this.staff.accountIdsOfPerson(tx, personId), request);
  }

  async notifyRoles(tx: TxContext, request: NotifyRolesRequest): Promise<number> {
    const users = await this.staff.userIdsWithRole(tx, request.roles, request.buildingId);
    return this.insert(tx, users, request);
  }

  private async insert(tx: TxContext, userIds: string[], message: UserMessage): Promise<number> {
    const targets = [...new Set(userIds)].filter((id) => id !== message.actorUserId);
    if (targets.length === 0) return 0;
    const now = this.clock.now();
    await tx.db
      .insertInto('user_notification')
      .values(
        targets.map((userId) => ({
          user_id: userId,
          kind: message.kind,
          title: message.title.slice(0, 200),
          body: message.body.slice(0, 1000),
          link: message.link ?? null,
          created_at: now,
        })),
      )
      .execute();
    return targets.length;
  }

  /** Newest first, the caller's rows only. */
  async page(
    actor: Actor,
    query: { cursor?: string; limit?: number; unread_only?: boolean },
  ): Promise<UserNotificationPageDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async ({ db }) => {
      let q = db
        .selectFrom('user_notification')
        .selectAll()
        .where('user_id', '=', actor.userId)
        .orderBy('id', 'desc')
        .limit(limit + 1);
      if (query.unread_only === true) q = q.where('read_at', 'is', null);
      if (after !== undefined) q = q.where('id', '<', after);
      const found = await q.execute();
      const page = found.slice(0, limit);
      const last = page.at(-1);
      return {
        items: page.map((r): UserNotificationDto => ({
          id: String(r.id),
          kind: r.kind,
          title: r.title,
          body: r.body,
          link: r.link,
          created_at: r.created_at.toISOString(),
          read_at: r.read_at === null ? null : r.read_at.toISOString(),
        })),
        next_cursor: found.length > limit && last ? encodeCursor(String(last.id)) : null,
      };
    });
  }

  async unreadCount(tx: TxContext, userId: string): Promise<number> {
    const row = await tx.db
      .selectFrom('user_notification')
      .select(sql<string>`count(*)`.as('n'))
      .where('user_id', '=', userId)
      .where('read_at', 'is', null)
      .executeTakeFirstOrThrow();
    return Number(row.n);
  }

  /** Someone else's row and a missing one are the same 404. Reading twice keeps the first time. */
  async markRead(actor: Actor, id: string): Promise<{ id: string; read_at: string }> {
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async ({ db }) => {
      const row = await db
        .selectFrom('user_notification')
        .select(['id', 'read_at'])
        .where('id', '=', id)
        .where('user_id', '=', actor.userId)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      if (row.read_at !== null) return { id, read_at: row.read_at.toISOString() };
      const now = this.clock.now();
      await db
        .updateTable('user_notification')
        .set({ read_at: now })
        .where('id', '=', id)
        .execute();
      return { id, read_at: now.toISOString() };
    });
  }

  async markAllRead(actor: Actor): Promise<{ updated: number }> {
    return this.tx.run(async ({ db }) => {
      const rows = await db
        .updateTable('user_notification')
        .set({ read_at: this.clock.now() })
        .where('user_id', '=', actor.userId)
        .where('read_at', 'is', null)
        .returning('id')
        .execute();
      return { updated: rows.length };
    });
  }
}
