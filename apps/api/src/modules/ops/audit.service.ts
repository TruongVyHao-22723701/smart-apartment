import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import { AuditReader, IdempotencyService, TxRunner } from '../../platform';
import type {
  AuditEntryDto,
  AuditLogListDto,
  CorrectAuditLogDto,
  ListAuditLogsQuery,
} from './audit.dto';
import {
  badField,
  DEFAULT_LIMIT,
  ID,
  decodeCursor,
  encodeCursor,
  maskAuditData,
  once,
  notFound,
  unprocessable,
  visibleFor,
  visibleOf,
  type RequestInfo,
} from './ops.common';

const READ = 'audit.read';
const SUMMARY = 'audit_summary.read';
const CORRECT = 'audit.correct';
export const CORRECTION_ACTION = 'audit.correction';

const vnStart = (day: string) => new Date(`${day}T00:00:00+07:00`);
const vnEndExclusive = (day: string) => new Date(vnStart(day).getTime() + 86_400_000);

/**
 * `GET /audit-logs` and `POST /audit-logs/{id}/corrections` (FR-AUD-01/02/07, BR-784). The log stays
 * append-only: a correction is a new row that points at the original; nothing is edited or deleted.
 */
@Injectable()
export class AuditLogService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly reader: AuditReader,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(
    actor: Actor,
    query: ListAuditLogsQuery,
    requestId?: string,
  ): Promise<AuditLogListDto> {
    const full = visibleOf([await this.policy.scopeFor(actor, READ)]);
    // A role holding only the summary action (BQT) gets counts and no row (BR-784).
    const visibility = full ?? (await visibleFor(this.policy, actor, [SUMMARY, READ], requestId));
    const limit = query.limit ?? DEFAULT_LIMIT;
    const filter = {
      visibility,
      buildingId: query.building_id,
      actorUserId: query.actor_user_id,
      action: query.action,
      objectType: query.object_type,
      objectId: query.object_id,
      from: query.from === undefined ? undefined : vnStart(query.from),
      toExclusive: query.to === undefined ? undefined : vnEndExclusive(query.to),
    };
    return this.tx.run(async (tx) => {
      if (full === undefined) {
        // BR-784: counts only. Filters that single out one person, object or day would rebuild activity.
        for (const f of ['actor_user_id', 'object_id', 'from', 'to'] as const)
          if (query[f] !== undefined) throw badField(f, 'not_allowed_for_summary');
        const rows = await this.reader.summary(tx, filter);
        return {
          items: [],
          next_cursor: null,
          summary: rows.map((r) => ({
            action: r.action,
            object_type: r.objectType,
            count: r.count,
          })),
        };
      }
      const rows = await this.reader.search(tx, {
        ...filter,
        afterId: query.cursor === undefined ? undefined : decodeCursor(query.cursor),
        limit: limit + 1,
      });
      const page = rows.slice(0, limit);
      const items: AuditEntryDto[] = page.map((r) => ({
        id: r.id,
        occurred_at: r.occurredAt.toISOString(),
        actor_user_id: r.actorUserId,
        action: r.action,
        object_type: r.objectType,
        object_id: r.objectId,
        building_id: r.buildingId,
        before: r.before === null ? null : (maskAuditData(r.before) as Record<string, unknown>),
        after: r.after === null ? null : (maskAuditData(r.after) as Record<string, unknown>),
        reason: r.reason,
        corrects_audit_id: r.correctsAuditId,
        corrected_by: r.correctedBy,
      }));
      return {
        items,
        next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.id) : null,
        summary: null,
      };
    });
  }

  /** Adds a linked entry; the original row is untouched (EX-781). Correcting a correction is refused: correct the original again. */
  async correct(
    actor: Actor,
    id: string,
    input: CorrectAuditLogDto,
    req: RequestInfo,
  ): Promise<{ id: string; corrects_audit_id: string }> {
    await this.policy.authorizeAction(actor, CORRECT, req.requestId);
    if (!ID.test(id)) throw notFound();
    return this.tx.run((tx) =>
      once(this.idempotency, tx, actor, req, { id, ...input }, 201, async () => {
        const original = await this.reader.find(tx, id);
        if (!original) throw notFound();
        // A row outside the caller's buildings answers like a missing one (S3).
        await this.policy.authorize(
          actor,
          CORRECT,
          { type: 'audit_entry', id, buildingId: original.buildingId ?? undefined },
          req.requestId,
        );
        if (original.correctsAuditId !== null)
          throw unprocessable(
            'AUDIT_CORRECTION_OF_CORRECTION',
            'Không đính chính một bản đính chính; đính chính bản ghi gốc',
          );
        const newId = await this.reader.appendCorrection(tx, {
          actorUserId: actor.userId,
          action: CORRECTION_ACTION,
          original,
          reason: input.reason,
          note: input.note,
          correlationId: req.requestId,
        });
        return { id: newId, corrects_audit_id: id };
      }),
    );
  }
}
