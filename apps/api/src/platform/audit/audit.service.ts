import { Injectable } from '@nestjs/common';
import type { TxContext } from '../tx/tx-context';

type Id = string | number | bigint;
type Data = Record<string, unknown>;

export interface AuditEntry {
  /** null = the system (a job). */
  actorUserId: Id | null;
  action: string;
  objectType: string;
  objectId?: Id;
  buildingId?: Id;
  before?: Data;
  after?: Data;
  reason?: string;
  correlationId?: string;
  /** Fields holding personal data (data-model §9): only the fact of a change is logged. */
  pii?: readonly string[];
}

export interface AuditLatest {
  occurredAt: Date;
  after: Data | null;
}

/** Appends to `audit_log` inside the caller's transaction (FR-AUD-01/02, ADR-P10). */
@Injectable()
export class AuditService {
  async record(tx: TxContext, entry: AuditEntry): Promise<void> {
    const { before, after } = redact(entry.before, entry.after, entry.pii ?? []);
    await tx.db
      .insertInto('audit_log')
      .values({
        actor_user_id: entry.actorUserId === null ? null : String(entry.actorUserId),
        action: entry.action,
        object_type: entry.objectType,
        object_id: entry.objectId === undefined ? null : String(entry.objectId),
        building_id: entry.buildingId === undefined ? null : String(entry.buildingId),
        before_data: before === undefined ? null : JSON.stringify(before),
        after_data: after === undefined ? null : JSON.stringify(after),
        reason: entry.reason ?? null,
        correlation_id: entry.correlationId ?? null,
      })
      .execute();
  }

  /**
   * The newest entry of one action on one object, or `undefined`. Lets a module use its own audit
   * rows as the record of "the last time X happened" (for example the residency review of
   * FR-RES-08) without naming the table. Read only.
   */
  async latest(
    tx: TxContext,
    query: { action: string; objectType: string; objectId: Id },
  ): Promise<AuditLatest | undefined> {
    const row = await tx.db
      .selectFrom('audit_log')
      .select(['occurred_at', 'after_data'])
      .where('action', '=', query.action)
      .where('object_type', '=', query.objectType)
      .where('object_id', '=', String(query.objectId))
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirst();
    if (!row) return undefined;
    const after = typeof row.after_data === 'string' ? JSON.parse(row.after_data) : row.after_data;
    return { occurredAt: row.occurred_at, after: (after as Data | null) ?? null };
  }
}

/**
 * PII values never reach the audit log: a changed PII field appears in `after` as
 * `{"changed": true}`, an unchanged one is left out of both sides.
 */
export function redact(
  before: Data | undefined,
  after: Data | undefined,
  pii: readonly string[],
): { before?: Data; after?: Data } {
  if (pii.length === 0) return { before, after };
  const b = before && { ...before };
  const a = after && { ...after };
  for (const field of pii) {
    const changed = JSON.stringify(before?.[field]) !== JSON.stringify(after?.[field]);
    if (b) delete b[field];
    if (a) delete a[field];
    if (changed && a) a[field] = { changed: true };
  }
  return { before: b, after: a };
}
