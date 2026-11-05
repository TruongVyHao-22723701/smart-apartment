import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type RoleCode, StaffDirectoryPort } from '../../auth';
import {
  AuditService,
  Clock,
  JobScheduler,
  JobWorker,
  TxRunner,
  businessDate,
  type JobResult,
  type TxContext,
} from '../../platform';
import { AudiencePort } from '../res';
import {
  BUILDING_OBJECT,
  DEFAULT_LIMIT,
  RESIDENCY_CREATE_ACTION,
  RESIDENCY_REVIEW_ACTION,
  ID,
  REVIEW_INTERVAL_MONTHS,
  UNREAD_ALERT_HOURS,
  addMonths,
  decodeCursor,
  encodeCursor,
  notFound,
  type RequestInfo,
} from './ntf.common';
import type {
  AlertKind,
  ListAlertsQuery,
  ResidencyReviewDto,
  StaffAlertDto,
  StaffAlertListDto,
} from './ntf.dto';

export const UNREAD_REMINDER_JOB = 'ntf.unread_reminder';
export const REVIEW_CHECK_JOB = 'ntf.residency_review_check';
const REMINDER_OFFSET_MINUTES = 8 * 60;
const REVIEW_OFFSET_MINUTES = 7 * 60;
const REVIEW_ACTION = RESIDENCY_REVIEW_ACTION;
const REVIEW_OBJECT = BUILDING_OBJECT;

export interface StaffAlertRequest {
  kind: AlertKind;
  objectType: string;
  objectId: string;
  /** `null` = project level: only holders of a global role get it (AF-013). */
  buildingId: string | null;
  /** Roles that receive it; the people come from AUTH at the time of the call. */
  roles: readonly RoleCode[];
  /** Part of the dedupe key: one alert per (kind, object, slot, user), for example a date. */
  slot: string;
}

/**
 * NTF / staff alerts (AF-011, T08-S04-3) and the residency review reminder (FR-RES-08). An alert
 * holds ids and a kind only, never names or text (D-022); the reader sees only their own rows.
 */
@Injectable()
export class AlertService implements OnModuleInit {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly staff: StaffDirectoryPort,
    private readonly audience: AudiencePort,
    private readonly audit: AuditService,
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(UNREAD_REMINDER_JOB, (tx) => this.unreadReminder(tx));
    this.worker.register(REVIEW_CHECK_JOB, (tx) => this.reviewCheck(tx));
    this.scheduler.register({
      kind: UNREAD_REMINDER_JOB,
      every: 'day',
      offsetMinutes: REMINDER_OFFSET_MINUTES,
    });
    this.scheduler.register({
      kind: REVIEW_CHECK_JOB,
      every: 'day',
      offsetMinutes: REVIEW_OFFSET_MINUTES,
    });
  }

  /**
   * Writes one alert per recipient in the caller's transaction. A second call with the same slot adds
   * nothing (the unique `dedupe_key`). Returns the number of new alerts.
   */
  async raise(tx: TxContext, request: StaffAlertRequest): Promise<number> {
    const users = await this.staff.userIdsWithRole(tx, request.roles, request.buildingId);
    if (users.length === 0) return 0;
    const rows = await tx.db
      .insertInto('staff_alert')
      .values(
        users.map((userId) => ({
          user_id: userId,
          building_id: request.buildingId,
          kind: request.kind,
          object_type: request.objectType,
          object_id: request.objectId,
          dedupe_key: `${request.kind}:${request.objectType}:${request.objectId}:${request.slot}:${userId}`,
        })),
      )
      .onConflict((oc) => oc.column('dedupe_key').doNothing())
      .returning('id')
      .execute();
    return rows.length;
  }

  // -------------------------------------------------------------- my alerts

  async mine(actor: Actor, query: ListAlertsQuery): Promise<StaffAlertListDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async ({ db }) => {
      let q = db
        .selectFrom('staff_alert')
        .selectAll()
        .where('user_id', '=', actor.userId)
        .orderBy('id', 'desc')
        .limit(limit + 1);
      if (query.unread === true) q = q.where('read_at', 'is', null);
      if (after !== undefined) q = q.where('id', '<', after);
      const found = await q.execute();
      const page = found.slice(0, limit);
      const unread = await db
        .selectFrom('staff_alert')
        .select(sql<string>`count(*)`.as('n'))
        .where('user_id', '=', actor.userId)
        .where('read_at', 'is', null)
        .executeTakeFirstOrThrow();
      const last = page.at(-1);
      return {
        items: page.map((r): StaffAlertDto => ({
          id: String(r.id),
          kind: r.kind as AlertKind,
          object_type: r.object_type,
          object_id: String(r.object_id),
          building_id: r.building_id === null ? null : String(r.building_id),
          created_at: r.created_at.toISOString(),
          read_at: r.read_at === null ? null : r.read_at.toISOString(),
        })),
        next_cursor: found.length > limit && last ? encodeCursor(String(last.id)) : null,
        unread_count: Number(unread.n),
      };
    });
  }

  /** Someone else's alert and a missing one are the same 404. Reading twice keeps the first time. */
  async markRead(actor: Actor, id: string): Promise<{ id: string; read_at: string }> {
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async ({ db }) => {
      const row = await db
        .selectFrom('staff_alert')
        .select(['id', 'read_at'])
        .where('id', '=', id)
        .where('user_id', '=', actor.userId)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      if (row.read_at !== null) return { id, read_at: row.read_at.toISOString() };
      const now = this.clock.now();
      await db.updateTable('staff_alert').set({ read_at: now }).where('id', '=', id).execute();
      return { id, read_at: now.toISOString() };
    });
  }

  // -------------------------------------------------------- unread reminder

  /**
   * Daily: a notice published over `UNREAD_ALERT_HOURS` ago that some recipient has not read gets
   * one `notice_unread` alert for the HC of each building where that happens (FR-NTF-06).
   */
  async unreadReminder(tx: TxContext): Promise<JobResult> {
    const cutoff = new Date(this.clock.now().getTime() - UNREAD_ALERT_HOURS * 3_600_000);
    const now = this.clock.now();
    const rows = await tx.db
      .selectFrom('notice_delivery as d')
      .innerJoin('announcement as a', 'a.id', 'd.announcement_id')
      .select(['d.announcement_id', 'd.building_id', 'a.published_at'])
      .distinct()
      .where('a.status', '=', 'published')
      .where('a.published_at', '<=', cutoff)
      .where((eb) => eb.or([eb('a.valid_until', 'is', null), eb('a.valid_until', '>', now)]))
      .where('d.channel', '=', 'in_app')
      .where('d.status', '!=', 'read')
      .orderBy('d.announcement_id')
      .limit(500)
      .execute();
    let raised = 0;
    for (const r of rows) {
      raised += await this.raise(tx, {
        kind: 'notice_unread',
        objectType: 'announcement',
        objectId: String(r.announcement_id),
        buildingId: String(r.building_id),
        roles: ['ADMIN_CSKH'],
        // One alert per notice and building, not one per day.
        slot: `b${r.building_id}`,
      });
    }
    return { raised };
  }

  // ------------------------------------------------------- residency review

  /** `POST /residency-reviews` (FR-RES-08): records the review and closes the open reminders. */
  async completeReview(
    actor: Actor,
    buildingId: string,
    req: RequestInfo,
  ): Promise<ResidencyReviewDto> {
    const today = this.clock.today();
    // 403 for a role that never records a review; 404 outside the scope or for a building that does not exist.
    await this.enforcer.authorize(
      actor,
      RESIDENCY_CREATE_ACTION,
      { type: REVIEW_OBJECT, id: buildingId, buildingId },
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      if (!(await this.audience.buildingIds(tx)).includes(buildingId)) throw notFound();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: REVIEW_ACTION,
        objectType: REVIEW_OBJECT,
        objectId: buildingId,
        buildingId,
        after: { reviewed_on: today },
        correlationId: req.requestId,
      });
      await tx.db
        .updateTable('staff_alert')
        .set({ read_at: this.clock.now() })
        .where('kind', '=', 'residency_review_due')
        .where('object_type', '=', REVIEW_OBJECT)
        .where('object_id', '=', buildingId)
        .where('read_at', 'is', null)
        .execute();
    });
    return {
      building_id: buildingId,
      reviewed_on: today,
      next_due_on: addMonths(today, REVIEW_INTERVAL_MONTHS),
    };
  }

  /** Date of the last review of a building, or `undefined` when it was never reviewed. */
  async lastReview(tx: TxContext, buildingId: string): Promise<string | undefined> {
    const latest = await this.audit.latest(tx, {
      action: REVIEW_ACTION,
      objectType: REVIEW_OBJECT,
      objectId: buildingId,
    });
    const on = latest?.after?.reviewed_on;
    return typeof on === 'string' ? on : latest ? businessDate(latest.occurredAt) : undefined;
  }

  /**
   * Daily: a building whose last review is `REVIEW_INTERVAL_MONTHS` old (or never done) raises
   * `residency_review_due` for its HC. The slot is the last review date, so one cycle gives one alert
   * and the next cycle a new one. "On change" is not triggered (brief S04 Q3).
   */
  async reviewCheck(tx: TxContext): Promise<JobResult> {
    const today = this.clock.today();
    let due = 0;
    let raised = 0;
    for (const buildingId of await this.audience.buildingIds(tx)) {
      const last = await this.lastReview(tx, buildingId);
      if (last !== undefined && addMonths(last, REVIEW_INTERVAL_MONTHS) > today) continue;
      due += 1;
      raised += await this.raise(tx, {
        kind: 'residency_review_due',
        objectType: REVIEW_OBJECT,
        objectId: buildingId,
        buildingId,
        roles: ['ADMIN_CSKH'],
        slot: last ?? 'never',
      });
    }
    return { due, raised };
  }
}
