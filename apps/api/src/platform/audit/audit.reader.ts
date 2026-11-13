import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { TxContext } from '../tx/tx-context';

type Data = Record<string, unknown>;

/** Which rows a caller may see: everything, or the listed buildings (rows without a building need `all`). */
export type AuditVisibility = { kind: 'all' } | { kind: 'buildings'; ids: string[] };

export interface AuditSearch {
  visibility: AuditVisibility;
  buildingId?: string;
  actorUserId?: string;
  action?: string;
  objectType?: string;
  objectId?: string;
  from?: Date;
  toExclusive?: Date;
  /** Page after this id (newest first). */
  afterId?: string;
  limit: number;
}

export interface AuditRow {
  id: string;
  occurredAt: Date;
  actorUserId: string | null;
  action: string;
  objectType: string;
  objectId: string | null;
  buildingId: string | null;
  before: Data | null;
  after: Data | null;
  reason: string | null;
  correctsAuditId: string | null;
  correctedBy: string[];
}

const json = (v: unknown): Data | null =>
  v === null || v === undefined ? null : ((typeof v === 'string' ? JSON.parse(v) : v) as Data);

function conditions(f: Omit<AuditSearch, 'afterId' | 'limit'>): RawBuilder<boolean> {
  const c: RawBuilder<boolean>[] = [];
  const v = f.visibility;
  if (v.kind === 'buildings') {
    if (f.buildingId !== undefined && !v.ids.includes(f.buildingId)) c.push(sql<boolean>`false`);
    else c.push(sql<boolean>`a.building_id = ANY(${sql.val(v.ids)}::bigint[])`);
  }
  if (f.buildingId !== undefined) c.push(sql<boolean>`a.building_id = ${f.buildingId}::bigint`);
  if (f.actorUserId !== undefined) c.push(sql<boolean>`a.actor_user_id = ${f.actorUserId}::bigint`);
  if (f.action !== undefined) c.push(sql<boolean>`a.action = ${f.action}`);
  if (f.objectType !== undefined) c.push(sql<boolean>`a.object_type = ${f.objectType}`);
  if (f.objectId !== undefined) c.push(sql<boolean>`a.object_id = ${f.objectId}::bigint`);
  if (f.from !== undefined) c.push(sql<boolean>`a.occurred_at >= ${f.from}`);
  if (f.toExclusive !== undefined) c.push(sql<boolean>`a.occurred_at < ${f.toExclusive}`);
  return c.length === 0 ? sql<boolean>`true` : sql<boolean>`${sql.join(c, sql` AND `)}`;
}

/**
 * Read side of the audit log for the AUD screens (FR-AUD-01/02/07) and the append of a correction. Read only
 * apart from `appendCorrection`, which adds a row linked to the original: the original is never changed.
 */
@Injectable()
export class AuditReader {
  async search(tx: TxContext, f: AuditSearch): Promise<AuditRow[]> {
    const { rows } = await sql<{
      id: string;
      occurred_at: Date;
      actor_user_id: string | null;
      action: string;
      object_type: string;
      object_id: string | null;
      building_id: string | null;
      before_data: unknown;
      after_data: unknown;
      reason: string | null;
      corrects_audit_id: string | null;
      corrected_by: string[] | null;
    }>`
      SELECT a.id::text, a.occurred_at, a.actor_user_id::text, a.action, a.object_type,
             a.object_id::text, a.building_id::text, a.before_data, a.after_data, a.reason,
             a.corrects_audit_id::text,
             (SELECT array_agg(c.id::text ORDER BY c.id) FROM audit_log c
               WHERE c.corrects_audit_id = a.id) AS corrected_by
        FROM audit_log a
       WHERE ${conditions(f)} ${f.afterId === undefined ? sql`` : sql`AND a.id < ${f.afterId}::bigint`}
       ORDER BY a.id DESC LIMIT ${f.limit}`.execute(tx.db);
    return rows.map((r) => ({
      id: r.id,
      occurredAt: r.occurred_at,
      actorUserId: r.actor_user_id,
      action: r.action,
      objectType: r.object_type,
      objectId: r.object_id,
      buildingId: r.building_id,
      before: json(r.before_data),
      after: json(r.after_data),
      reason: r.reason,
      correctsAuditId: r.corrects_audit_id,
      correctedBy: r.corrected_by ?? [],
    }));
  }

  /** Counts per action and object type: no actor, no data, no reason (the BQT view, BR-784). */
  async summary(
    tx: TxContext,
    f: Omit<AuditSearch, 'afterId' | 'limit'>,
  ): Promise<{ action: string; objectType: string; count: number }[]> {
    const { rows } = await sql<{ action: string; object_type: string; n: string }>`
      SELECT a.action, a.object_type, count(*) AS n FROM audit_log a WHERE ${conditions(f)}
       GROUP BY a.action, a.object_type ORDER BY a.action, a.object_type`.execute(tx.db);
    return rows.map((r) => ({ action: r.action, objectType: r.object_type, count: Number(r.n) }));
  }

  async find(
    tx: TxContext,
    id: string,
  ): Promise<
    { id: string; buildingId: string | null; correctsAuditId: string | null } | undefined
  > {
    const row = await tx.db
      .selectFrom('audit_log')
      .select(['id', 'building_id', 'corrects_audit_id'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row
      ? {
          id: String(row.id),
          buildingId: row.building_id === null ? null : String(row.building_id),
          correctsAuditId: row.corrects_audit_id === null ? null : String(row.corrects_audit_id),
        }
      : undefined;
  }

  /** FR-AUD-07 / EX-781: a new row linked to the wrong one. Returns its id. */
  async appendCorrection(
    tx: TxContext,
    entry: {
      actorUserId: string;
      action: string;
      original: { id: string; buildingId: string | null };
      reason: string;
      note?: string;
      correlationId?: string;
    },
  ): Promise<string> {
    const row = await tx.db
      .insertInto('audit_log')
      .values({
        actor_user_id: entry.actorUserId,
        action: entry.action,
        object_type: 'audit_log',
        object_id: entry.original.id,
        building_id: entry.original.buildingId,
        after_data: entry.note === undefined ? null : JSON.stringify({ note: entry.note }),
        reason: entry.reason,
        corrects_audit_id: entry.original.id,
        correlation_id: entry.correlationId ?? null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return String(row.id);
  }
}
