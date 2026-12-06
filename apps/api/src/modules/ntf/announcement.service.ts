import { Inject, Injectable } from '@nestjs/common';
import { sql, type Expression, type ExpressionBuilder, type SqlBool } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { AttachmentPort, type AttachmentView } from '../../files';
import {
  AppError,
  ApprovalPort,
  AuditService,
  Clock,
  type DB,
  IdempotencyService,
  SeparationOfDutiesError,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { AudiencePort, type AudienceScope } from '../res';
import { DeliveryService, type Recipient } from './delivery.service';
import {
  DEFAULT_LIMIT,
  ID,
  KIND_CORRECTION,
  NOTICE_KINDS,
  SCOPE_BUILDING,
  SCOPE_FLOOR,
  SCOPE_PROJECT,
  SCOPE_UNIT,
  badField,
  conflict,
  decodeCursor,
  encodeCursor,
  notFound,
  pgCode,
  type RequestInfo,
} from './ntf.common';
import type {
  AnnouncementDto,
  AnnouncementKind,
  AnnouncementListDto,
  AnnouncementScope,
  AnnouncementStatus,
  CorrectAnnouncementDto,
  CreateAnnouncementDto,
  DeliveryDto,
  DeliveryListDto,
  ListAnnouncementsQuery,
  ListDeliveriesQuery,
  PublishResultDto,
  ReadResultDto,
} from './ntf.dto';

const SUBJECT = 'announcement';
const ATTACHMENT_PURPOSE = 'notice_attachment';
const STEP_ROLE = 'BQL_HEAD';

const COLUMNS = [
  'id',
  'kind',
  'scope',
  'building_id',
  'floor',
  'unit_id',
  'title',
  'body',
  'corrects_announcement_id',
  'valid_from',
  'valid_until',
  'status',
  'paper_posted_at',
  'published_at',
  'created_by',
  'created_at',
] as const;

interface Row {
  id: string;
  kind: string;
  scope: AnnouncementScope;
  building_id: string | null;
  floor: number | null;
  unit_id: string | null;
  title: string;
  body: string;
  corrects_announcement_id: string | null;
  valid_from: Date;
  valid_until: Date | null;
  status: string;
  paper_posted_at: Date | null;
  published_at: Date | null;
  created_by: string;
  created_at: Date;
}

/** The place a notice goes to, as a module outside NTF states it (`NotificationPort`). */
export type NoticeScope =
  | { kind: 'whole' }
  | { kind: 'tower'; buildingId: string }
  | { kind: 'floor'; buildingId: string; floor: number }
  | { kind: 'apartment'; unitId: string };

/** Builders for `NotificationPort` callers: the whole project, a building, one floor, one unit. */
export const noticeScope = {
  project: (): NoticeScope => ({ kind: 'whole' }),
  building: (buildingId: string): NoticeScope => ({ kind: 'tower', buildingId }),
  floor: (buildingId: string, floor: number): NoticeScope => ({ kind: 'floor', buildingId, floor }),
  unit: (unitId: string): NoticeScope => ({ kind: 'apartment', unitId }),
};

interface ScopeFields {
  scope: AnnouncementScope;
  building_id: string | null;
  floor: number | null;
  unit_id: string | null;
}

export interface NewNotice {
  /** Web Push topic of a notice whose kind does not say it (D-135). */
  pushTopic?: 'debt';
  /** One of `NOTICE_KINDS` (fee, adjustment, urgent, general). */
  kind: string;
  scope: NoticeScope;
  title: string;
  body: string;
  createdBy: string;
  validFrom?: Date;
  validUntil?: Date | null;
  feeNoticeId?: string;
}

const iso = (d: Date | null): string | null => (d === null ? null : d.toISOString());

function view(
  row: Row,
  attachments: AttachmentView[] = [],
  readAt: Date | null = null,
): AnnouncementDto {
  return {
    id: String(row.id),
    kind: row.kind as AnnouncementKind,
    scope: row.scope,
    building_id: row.building_id === null ? null : String(row.building_id),
    floor: row.floor,
    unit_id: row.unit_id === null ? null : String(row.unit_id),
    title: row.title,
    body: row.body,
    valid_from: row.valid_from.toISOString(),
    valid_until: iso(row.valid_until),
    status: row.status as AnnouncementStatus,
    corrects_announcement_id:
      row.corrects_announcement_id === null ? null : String(row.corrects_announcement_id),
    published_at: iso(row.published_at),
    paper_posted_at: iso(row.paper_posted_at),
    created_at: row.created_at.toISOString(),
    read_at: iso(readAt),
    attachments: attachments.map((a) => ({
      file_id: a.fileId,
      mime_type: a.mimeType,
      size_bytes: a.sizeBytes,
    })),
  };
}

/**
 * NTF / announcements (FR-NTF-01, 02, 03, 04, 07, 08; T08-S04-1/2). A notice is composed by HC,
 * a general one is approved by BQL (separation always on, D-072 style) and published by HC, an
 * urgent one is published at once. Publishing locks the row, snapshots the recipients (effective
 * residencies now, brief S04 Q1) and writes the delivery rows in the same transaction. Every
 * authorisation uses the stored building of the notice (NT-B5); a project-level notice needs a
 * global role (AF-013).
 */
@Injectable()
export class AnnouncementService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly approvals: ApprovalPort,
    private readonly attachments: AttachmentPort,
    private readonly audience: AudiencePort,
    private readonly deliveries: DeliveryService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  // ---------------------------------------------------------------- compose

  async create(
    actor: Actor,
    input: CreateAnnouncementDto,
    req: RequestInfo,
  ): Promise<AnnouncementDto> {
    const shape = this.scopeFromInput(input);
    const validFrom =
      input.valid_from === undefined ? this.clock.now() : new Date(input.valid_from);
    const validUntil = input.valid_until === undefined ? null : new Date(input.valid_until);
    if (validUntil !== null && validUntil <= validFrom)
      throw badField('valid_until', 'before_valid_from');
    const title = input.title.trim();
    const body = input.body.trim();
    if (title === '') throw badField('title', 'required');
    if (body === '') throw badField('body', 'required');
    try {
      return await this.tx.run(async (tx) => {
        // The building is read from the unit, never taken from the request body (NT-B5).
        const fields = await this.resolveScope(tx, shape);
        await this.enforcer.authorize(
          actor,
          'announcement.write',
          { type: SUBJECT, buildingId: fields.building_id ?? undefined },
          req.requestId,
        );
        const replay = await this.claim(tx, actor, req, {
          ...input,
          title,
          body,
          building_id: fields.building_id,
        });
        if (replay) return replay as AnnouncementDto;
        const status: AnnouncementStatus = input.kind === 'general' ? 'pending_approval' : 'draft';
        const row = await tx.db
          .insertInto('announcement')
          .values({
            ...fields,
            kind: input.kind,
            title,
            body,
            valid_from: validFrom,
            valid_until: validUntil,
            status,
            created_by: actor.userId,
          })
          .returning(COLUMNS)
          .executeTakeFirstOrThrow();
        const id = String(row.id);
        if (input.attachment_file_ids && input.attachment_file_ids.length > 0) {
          await this.attachments.attach(tx, {
            ownerType: SUBJECT,
            ownerId: id,
            callerId: actor.userId,
            purpose: ATTACHMENT_PURPOSE,
            buildingId: fields.building_id,
            fileIds: input.attachment_file_ids,
          });
        }
        if (input.kind === 'general') {
          await this.approvals.create(tx, {
            subjectType: SUBJECT,
            subjectId: id,
            buildingId: fields.building_id ?? undefined,
            stepRole: STEP_ROLE,
            requestedBy: actor.userId,
          });
        }
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'announcement.create',
          objectType: SUBJECT,
          objectId: id,
          buildingId: fields.building_id ?? undefined,
          // Title and body are free text: only the shape is logged.
          after: { kind: input.kind, scope: fields.scope, status },
          correlationId: req.requestId,
        });
        const out = view(row, await this.attachments.list(tx, SUBJECT, id));
        await this.complete(tx, req, 201, out);
        return out;
      });
    } catch (err) {
      // A building that does not exist is the same answer as one outside the scope.
      if (pgCode(err) === '23503') throw notFound();
      throw err;
    }
  }

  // --------------------------------------------------------------- approval

  async approve(actor: Actor, id: string, req: RequestInfo): Promise<AnnouncementDto> {
    return this.decide(actor, id, 'approved', undefined, req);
  }

  async reject(
    actor: Actor,
    id: string,
    reason: string,
    req: RequestInfo,
  ): Promise<AnnouncementDto> {
    const why = reason.trim();
    if (why === '') throw badField('reason', 'required');
    return this.decide(actor, id, 'rejected', why, req);
  }

  private async decide(
    actor: Actor,
    id: string,
    decision: 'approved' | 'rejected',
    reason: string | undefined,
    req: RequestInfo,
  ): Promise<AnnouncementDto> {
    const action = 'announcement.approve';
    const ref = await this.enforcer.authorizeObject(
      actor,
      action,
      () => this.ref(id),
      req.requestId,
    );
    const roles = actor.assignments
      .filter(
        (a) =>
          a.scope === 'global' || (ref.buildingId !== undefined && a.buildingId === ref.buildingId),
      )
      .map((a) => a.role as string);
    return this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, decision, reason: reason ?? null });
      if (replay) return replay as AnnouncementDto;
      const row = await this.lock(tx, id);
      if (row.status !== 'pending_approval') {
        throw conflict('Thông báo không ở trạng thái chờ duyệt', `trạng thái ${row.status}`);
      }
      // Always on for notices (maker ≠ approver), whatever the FR-AUTH-04 switch says.
      if (row.created_by === actor.userId) throw new SeparationOfDutiesError();
      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: SUBJECT, subjectId: id })
      )
        .filter((a) => a.status === 'pending')
        .sort((a, b) => a.step - b.step)[0];
      if (!pending) throw conflict('Thông báo không có yêu cầu duyệt đang chờ');
      await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision,
        actor: { userId: actor.userId, roles },
        reason,
      });
      if (decision === 'rejected') {
        await tx.db
          .updateTable('announcement')
          .set({ status: 'withdrawn' })
          .where('id', '=', id)
          .execute();
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: decision === 'approved' ? 'announcement.approve' : 'announcement.reject',
        objectType: SUBJECT,
        objectId: id,
        buildingId: row.building_id ?? undefined,
        before: { status: row.status },
        after: { status: decision === 'rejected' ? 'withdrawn' : row.status, approval: decision },
        reason,
        correlationId: req.requestId,
      });
      const out = await this.load(tx, id);
      await this.complete(tx, req, 200, out);
      return out;
    });
  }

  // ---------------------------------------------------------------- publish

  async publish(actor: Actor, id: string, req: RequestInfo): Promise<PublishResultDto> {
    await this.enforcer.authorizeObject(
      actor,
      'announcement.publish',
      () => this.ref(id),
      req.requestId,
    );
    return this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id });
      if (replay) return replay as PublishResultDto;
      const row = await this.lock(tx, id);
      if (row.status !== 'draft' && row.status !== 'pending_approval') {
        throw conflict(
          'Thông báo đã được phát hành hoặc không còn hiệu lực',
          `trạng thái ${row.status}`,
        );
      }
      if (row.kind === 'general' && !(await this.isApproved(tx, id))) {
        throw conflict('Thông báo chung cần được BQL duyệt trước khi phát hành');
      }
      if (row.valid_until !== null && row.valid_until <= this.clock.now()) {
        throw new AppError(422, 'VALIDATION', 'Thông báo đã hết hiệu lực', undefined, [
          { field: 'valid_until', code: 'in_the_past' },
        ]);
      }
      const recipients = await this.snapshot(tx, row);
      const count = await this.markPublished(tx, row, recipients);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'announcement.publish',
        objectType: SUBJECT,
        objectId: id,
        buildingId: row.building_id ?? undefined,
        before: { status: row.status },
        after: { status: 'published', recipients: count },
        correlationId: req.requestId,
      });
      const out: PublishResultDto = { id, status: 'published', recipients: count };
      await this.complete(tx, req, 200, out);
      return out;
    });
  }

  /**
   * Publishes a new notice at once in the caller's transaction, for FEE, PAY, TKT, EMG, AMN and QR
   * through `NotificationPort`. Approval, where a rule asks for it (FR-FEE-07), belongs to the caller.
   */
  async publishNew(
    tx: TxContext,
    notice: NewNotice,
  ): Promise<{ announcementId: string; recipients: number }> {
    if (!NOTICE_KINDS.includes(notice.kind) || notice.kind === KIND_CORRECTION) {
      throw new Error(`NotificationPort.announce: unknown kind ${notice.kind}`);
    }
    const fields = await this.resolveScope(tx, notice.scope);
    const validFrom = notice.validFrom ?? this.clock.now();
    const row = await tx.db
      .insertInto('announcement')
      .values({
        ...fields,
        kind: notice.kind,
        title: notice.title,
        body: notice.body,
        valid_from: validFrom,
        valid_until: notice.validUntil ?? null,
        fee_notice_id: notice.feeNoticeId ?? null,
        push_topic: notice.pushTopic ?? null,
        status: 'draft',
        created_by: notice.createdBy,
      })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    const recipients = await this.snapshot(tx, row);
    const count = await this.markPublished(tx, row, recipients);
    await this.audit.record(tx, {
      actorUserId: notice.createdBy,
      action: 'announcement.publish',
      objectType: SUBJECT,
      objectId: row.id,
      buildingId: row.building_id ?? undefined,
      after: { kind: notice.kind, status: 'published', recipients: count },
    });
    return { announcementId: String(row.id), recipients: count };
  }

  private async markPublished(
    tx: TxContext,
    row: Row,
    recipients: readonly Recipient[],
  ): Promise<number> {
    await tx.db
      .updateTable('announcement')
      .set({ status: 'published', published_at: this.clock.now() })
      .where('id', '=', row.id)
      .execute();
    return this.deliveries.open(tx, String(row.id), recipients);
  }

  private async snapshot(tx: TxContext, row: Row): Promise<Recipient[]> {
    const buildingId = String(row.building_id);
    // The kind names are the DB enum values, which AudienceScope uses too.
    let scope: unknown;
    if (row.scope === SCOPE_PROJECT) scope = { kind: SCOPE_PROJECT };
    else if (row.scope === SCOPE_BUILDING) scope = { kind: SCOPE_BUILDING, buildingId };
    else if (row.scope === SCOPE_FLOOR) {
      scope = { kind: SCOPE_FLOOR, buildingId, floor: Number(row.floor) };
    } else scope = { kind: SCOPE_UNIT, unitId: String(row.unit_id) };
    return (await this.audience.recipients(tx, scope as AudienceScope)).map((m) => ({
      residencyId: m.residencyId,
      personId: m.personId,
      buildingId: m.buildingId,
    }));
  }

  private async isApproved(tx: TxContext, id: string): Promise<boolean> {
    const rows = await this.approvals.listForSubject(tx, { subjectType: SUBJECT, subjectId: id });
    if (rows.length === 0) return false;
    const round = Math.max(...rows.map((r) => r.round));
    const current = rows.filter((r) => r.round === round);
    return current.every((r) => r.status === 'approved');
  }

  // ---------------------------------------------------------------- correct

  async correct(
    actor: Actor,
    id: string,
    input: CorrectAnnouncementDto,
    req: RequestInfo,
  ): Promise<AnnouncementDto> {
    const reason = input.reason.trim();
    if (reason === '') throw badField('reason', 'required');
    const title = input.title?.trim();
    const body = input.body?.trim();
    if (input.action === 'correct') {
      if (!title) throw badField('title', 'required');
      if (!body) throw badField('body', 'required');
    }
    await this.enforcer.authorizeObject(
      actor,
      'announcement.publish',
      () => this.ref(id),
      req.requestId,
    );
    return this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input, reason, title, body });
      if (replay) return replay as AnnouncementDto;
      const orig = await this.lock(tx, id);
      if (orig.status !== 'published') {
        throw conflict(
          'Chỉ thu hồi hoặc đính chính được thông báo đang phát hành',
          `trạng thái ${orig.status}`,
        );
      }
      await tx.db
        .updateTable('announcement')
        .set({ status: 'withdrawn' })
        .where('id', '=', id)
        .execute();
      let out: AnnouncementDto;
      if (input.action === 'withdraw') {
        out = await this.load(tx, id);
      } else {
        const now = this.clock.now();
        const stillValid =
          orig.valid_until !== null && orig.valid_until > now ? orig.valid_until : null;
        const fresh = await tx.db
          .insertInto('announcement')
          .values({
            kind: KIND_CORRECTION,
            scope: orig.scope,
            building_id: orig.building_id,
            floor: orig.floor,
            unit_id: orig.unit_id,
            title: title as string,
            body: body as string,
            corrects_announcement_id: id,
            valid_from: now,
            valid_until: stillValid,
            status: 'draft',
            created_by: actor.userId,
          })
          .returning(COLUMNS)
          .executeTakeFirstOrThrow();
        const freshId = String(fresh.id);
        if (input.attachment_file_ids && input.attachment_file_ids.length > 0) {
          await this.attachments.attach(tx, {
            ownerType: SUBJECT,
            ownerId: freshId,
            callerId: actor.userId,
            purpose: ATTACHMENT_PURPOSE,
            buildingId: fresh.building_id,
            fileIds: input.attachment_file_ids,
          });
        }
        // The people who got the original, not a new snapshot (FR-NTF-08).
        const recipients = await this.originalRecipients(tx, id);
        const count = await this.markPublished(tx, fresh, recipients);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'announcement.publish',
          objectType: SUBJECT,
          objectId: freshId,
          buildingId: fresh.building_id ?? undefined,
          after: { kind: KIND_CORRECTION, status: 'published', recipients: count, corrects: id },
          correlationId: req.requestId,
        });
        out = await this.load(tx, freshId);
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: input.action === 'withdraw' ? 'announcement.withdraw' : 'announcement.correct',
        objectType: SUBJECT,
        objectId: id,
        buildingId: orig.building_id ?? undefined,
        before: { status: 'published' },
        after: { status: 'withdrawn', replaced_by: input.action === 'correct' ? out.id : null },
        reason,
        correlationId: req.requestId,
      });
      await this.complete(tx, req, 200, out);
      return out;
    });
  }

  private async originalRecipients(tx: TxContext, announcementId: string): Promise<Recipient[]> {
    const rows = await tx.db
      .selectFrom('notice_delivery')
      .select(['residency_id', 'person_id', 'building_id'])
      .where('announcement_id', '=', announcementId)
      .where('channel', '=', 'in_app')
      .orderBy('id')
      .execute();
    return rows.map((r) => ({
      residencyId: String(r.residency_id),
      personId: String(r.person_id),
      buildingId: String(r.building_id),
    }));
  }

  // ------------------------------------------------------------- paper copy

  async paperPosted(actor: Actor, id: string, req: RequestInfo): Promise<AnnouncementDto> {
    await this.enforcer.authorizeObject(
      actor,
      'announcement.publish',
      () => this.ref(id),
      req.requestId,
    );
    return this.tx.run(async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status !== 'published' && row.status !== 'expired') {
        throw conflict('Thông báo chưa được phát hành', `trạng thái ${row.status}`);
      }
      if (row.paper_posted_at !== null) return this.load(tx, id);
      await tx.db
        .updateTable('announcement')
        .set({ paper_posted_at: this.clock.now(), paper_posted_by: actor.userId })
        .where('id', '=', id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'announcement.paper_posted',
        objectType: SUBJECT,
        objectId: id,
        buildingId: row.building_id ?? undefined,
        correlationId: req.requestId,
      });
      return this.load(tx, id);
    });
  }

  // ------------------------------------------------------------------ reads

  /**
   * `GET /announcements` serves three actions (api-contract §8.10): HC reads the notices of its
   * buildings (`announcement.write`), BQL the ones waiting for approval (`announcement.read_pending`),
   * a resident the notices delivered to them (`announcement.read_own`). Predicates are joined with OR.
   */
  async list(
    actor: Actor,
    query: ListAnnouncementsQuery,
    requestId?: string,
  ): Promise<AnnouncementListDto> {
    const [write, pending, own] = await Promise.all([
      this.enforcer.scopeFor(actor, 'announcement.write'),
      this.enforcer.scopeFor(actor, 'announcement.read_pending'),
      this.enforcer.scopeFor(actor, 'announcement.read_own'),
    ]);
    const personId = own.kind === 'self' ? own.personId : undefined;
    const staffWrite = write.kind === 'all' || write.kind === 'buildings';
    const staffPending = pending.kind === 'all' || pending.kind === 'buildings';
    if (!staffWrite && !staffPending && personId === undefined) {
      const resident = await this.enforcer.actsAsResident(actor);
      await this.enforcer.authorizeAction(
        actor,
        resident ? 'announcement.read_own' : 'announcement.write',
        requestId,
      );
      return { items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const now = this.clock.now();
    const rows = await this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('announcement')
        .select(COLUMNS)
        .where((eb) => {
          const ors: Expression<SqlBool>[] = [];
          if (staffWrite) ors.push(buildingFilter(eb, write));
          if (staffPending) {
            ors.push(
              eb.and([
                buildingFilter(eb, pending),
                eb('announcement.status', '=', 'pending_approval'),
              ]),
            );
          }
          if (personId !== undefined) ors.push(deliveredTo(eb, personId, now));
          return eb.or(ors);
        })
        .orderBy('announcement.id', 'desc')
        .limit(limit + 1);
      if (query.status !== undefined) q = q.where('announcement.status', '=', query.status);
      if (after !== undefined) q = q.where('announcement.id', '<', after);
      const found = await q.execute();
      const page = found.slice(0, limit);
      const ids = page.map((r) => String(r.id));
      const files = await this.attachments.listMany(tx, SUBJECT, ids);
      const reads =
        personId === undefined ? new Map<string, Date>() : await this.readTimes(tx, personId, ids);
      return { found, page, files, reads };
    });
    const last = rows.page.at(-1);
    return {
      items: rows.page.map((r) =>
        view(r, rows.files.get(String(r.id)), rows.reads.get(String(r.id)) ?? null),
      ),
      next_cursor: rows.found.length > limit && last ? encodeCursor(String(last.id)) : null,
    };
  }

  /** When the person read each notice (in-app channel), by notice id. */
  private async readTimes(
    tx: TxContext,
    personId: string,
    ids: readonly string[],
  ): Promise<Map<string, Date>> {
    const out = new Map<string, Date>();
    if (ids.length === 0) return out;
    const rows = await tx.db
      .selectFrom('notice_delivery')
      .select(['announcement_id', 'read_at'])
      .where('person_id', '=', personId)
      .where('channel', '=', 'in_app')
      .where('status', '=', 'read')
      .where('announcement_id', 'in', [...ids])
      .execute();
    for (const r of rows) {
      const key = String(r.announcement_id);
      if (r.read_at !== null && !out.has(key)) out.set(key, r.read_at);
    }
    return out;
  }

  /** `GET /me/notifications`: the caller's unread notices that are valid now; marks them delivered. */
  async myNotices(actor: Actor): Promise<{ items: AnnouncementDto[]; unread_count: number }> {
    const personId = actor.personId;
    if (personId === undefined) throw notFound();
    const now = this.clock.now();
    return this.tx.run(async (tx) => {
      const rows = await this.unreadNotices(tx, personId, now)
        .select(COLUMNS)
        .orderBy('announcement.id', 'desc')
        .limit(100)
        .execute();
      const ids = rows.map((r) => String(r.id));
      if (ids.length > 0) {
        await tx.db
          .updateTable('notice_delivery')
          .set({ status: 'delivered', delivered_at: now })
          .where('person_id', '=', personId)
          .where('channel', '=', 'in_app')
          .where('status', '=', 'sent')
          .where('announcement_id', 'in', ids)
          .execute();
      }
      const files = await this.attachments.listMany(tx, SUBJECT, ids);
      return {
        items: rows.map((r) => view(r, files.get(String(r.id)))),
        unread_count: rows.length,
      };
    });
  }

  /** Published, still valid notices delivered to the person and not yet read. */
  private unreadNotices(tx: TxContext, personId: string, now: Date) {
    return tx.db
      .selectFrom('announcement')
      .where('announcement.status', '=', 'published')
      .where((eb) => deliveredTo(eb, personId, now))
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('notice_delivery as d')
            .select('d.id')
            .whereRef('d.announcement_id', '=', 'announcement.id')
            .where('d.person_id', '=', personId)
            .where('d.channel', '=', 'in_app')
            .where('d.status', '!=', 'read'),
        ),
      )
      .where((eb) =>
        eb.or([
          eb('announcement.valid_until', 'is', null),
          eb('announcement.valid_until', '>', now),
        ]),
      );
  }

  /** Counter only: nothing is marked as delivered. */
  async unreadNoticeCount(actor: Actor): Promise<number> {
    const personId = actor.personId;
    if (personId === undefined) return 0;
    return this.tx.run(async (tx) => {
      const row = await this.unreadNotices(tx, personId, this.clock.now())
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow();
      return Number(row.n);
    });
  }

  /** `POST /announcements/{id}/read`: only the person the notice was delivered to (FR-NTF-03). */
  async markRead(actor: Actor, id: string, req: RequestInfo): Promise<ReadResultDto> {
    const personId = actor.personId;
    await this.enforcer.authorizeObject(
      actor,
      'announcement.read_own',
      async () => {
        if (!ID.test(id) || personId === undefined) return undefined;
        const mine = await this.tx.run(({ db }) =>
          db
            .selectFrom('notice_delivery')
            .select('person_id')
            .where('announcement_id', '=', id)
            .where('person_id', '=', personId)
            .where('channel', '=', 'in_app')
            .executeTakeFirst(),
        );
        return mine ? { type: 'notice_delivery', id, personId: String(mine.person_id) } : undefined;
      },
      req.requestId,
    );
    const now = this.clock.now();
    return this.tx.run(async (tx) => {
      // sent_at is kept; a row never goes back from read.
      const rows = await tx.db
        .updateTable('notice_delivery')
        .set({ status: 'read', read_at: now })
        .where('announcement_id', '=', id)
        .where('person_id', '=', personId as string)
        .where('channel', '=', 'in_app')
        .where('status', '!=', 'read')
        .returning('id')
        .execute();
      const done = await tx.db
        .selectFrom('notice_delivery')
        .select('read_at')
        .where('announcement_id', '=', id)
        .where('person_id', '=', personId as string)
        .where('channel', '=', 'in_app')
        .where('status', '=', 'read')
        .orderBy('read_at')
        .limit(1)
        .executeTakeFirstOrThrow();
      if (rows.length > 0) {
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'announcement.read',
          objectType: SUBJECT,
          objectId: id,
          correlationId: req.requestId,
        });
      }
      return { announcement_id: id, read_at: (done.read_at ?? now).toISOString() };
    });
  }

  /** `GET /announcements/{id}/deliveries` (FR-NTF-03, 06): state per recipient and channel. */
  async deliveriesOf(
    actor: Actor,
    id: string,
    query: ListDeliveriesQuery,
    requestId?: string,
  ): Promise<DeliveryListDto> {
    await this.enforcer.authorizeObject(actor, 'announcement.write', () => this.ref(id), requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('notice_delivery')
        .selectAll()
        .where('announcement_id', '=', id)
        .orderBy('id')
        .limit(limit + 1);
      if (query.unread === true)
        q = q.where('channel', '=', 'in_app').where('status', '!=', 'read');
      if (query.status !== undefined) q = q.where('status', '=', query.status);
      if (after !== undefined) q = q.where('id', '>', after);
      const found = await q.execute();
      const page = found.slice(0, limit);
      const codes = await this.audience.unitCodes(
        tx,
        page.map((r) => String(r.residency_id)),
      );
      const totals = await tx.db
        .selectFrom('notice_delivery')
        .select(['channel', 'status', sql<string>`count(*)`.as('n')])
        .where('announcement_id', '=', id)
        .groupBy(['channel', 'status'])
        .execute();
      const sums: Record<string, number> = {};
      for (const t of totals) sums[`${t.channel}.${t.status}`] = Number(t.n);
      const last = page.at(-1);
      const items: DeliveryDto[] = page.map((r) => ({
        id: String(r.id),
        residency_id: String(r.residency_id),
        person_id: String(r.person_id),
        building_id: String(r.building_id),
        unit_code: codes.get(String(r.residency_id)) ?? null,
        channel: r.channel,
        status: r.status,
        attempts: r.attempts,
        last_error: r.last_error,
        sent_at: iso(r.sent_at),
        delivered_at: iso(r.delivered_at),
        read_at: iso(r.read_at),
      }));
      return {
        items,
        next_cursor: found.length > limit && last ? encodeCursor(String(last.id)) : null,
        totals: sums,
      };
    });
  }

  // ---------------------------------------------------------------- helpers

  /** The resource Policy decides on, from the stored row. `undefined` = not found. */
  private async ref(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db.selectFrom('announcement').select('building_id').where('id', '=', id).executeTakeFirst(),
    );
    return row
      ? {
          type: SUBJECT,
          id,
          buildingId: row.building_id === null ? undefined : String(row.building_id),
        }
      : undefined;
  }

  private async lock(tx: TxContext, id: string): Promise<Row> {
    const row = await tx.db
      .selectFrom('announcement')
      .select(COLUMNS)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  async load(tx: TxContext, id: string): Promise<AnnouncementDto> {
    const row = await tx.db
      .selectFrom('announcement')
      .select(COLUMNS)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw notFound();
    return view(row, await this.attachments.list(tx, SUBJECT, id));
  }

  private scopeFromInput(input: CreateAnnouncementDto): NoticeScope {
    const hasBuilding = input.building_id !== undefined;
    const hasFloor = input.floor !== undefined;
    const hasUnit = input.unit_id !== undefined;
    switch (input.scope) {
      case SCOPE_PROJECT:
        if (hasBuilding || hasFloor || hasUnit) throw badField('scope', 'no_target_allowed');
        return noticeScope.project();
      case SCOPE_BUILDING:
        if (!hasBuilding) throw badField('building_id', 'required');
        if (hasFloor || hasUnit) throw badField('scope', 'only_building_allowed');
        return noticeScope.building(input.building_id as string);
      case SCOPE_FLOOR:
        if (!hasBuilding) throw badField('building_id', 'required');
        if (!hasFloor) throw badField('floor', 'required');
        if (hasUnit) throw badField('unit_id', 'not_allowed');
        return noticeScope.floor(input.building_id as string, input.floor as number);
      default:
        if (!hasUnit) throw badField('unit_id', 'required');
        if (hasFloor) throw badField('floor', 'not_allowed');
        return noticeScope.unit(input.unit_id as string);
    }
  }

  /** Columns of a scope; a unit-scope notice also stores the building of the unit. */
  private async resolveScope(tx: TxContext, scope: NoticeScope): Promise<ScopeFields> {
    switch (scope.kind) {
      case 'whole':
        return { scope: SCOPE_PROJECT, building_id: null, floor: null, unit_id: null };
      case 'tower':
        return { scope: SCOPE_BUILDING, building_id: scope.buildingId, floor: null, unit_id: null };
      case 'floor':
        return {
          scope: SCOPE_FLOOR,
          building_id: scope.buildingId,
          floor: scope.floor,
          unit_id: null,
        };
      case 'apartment': {
        const building = await this.audience.buildingOfUnit(tx, scope.unitId);
        if (building === undefined) throw notFound();
        return { scope: SCOPE_UNIT, building_id: building, floor: null, unit_id: scope.unitId };
      }
    }
  }

  private async claim(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    hash: unknown,
  ): Promise<unknown> {
    if (req.idempotencyKey === undefined) return undefined;
    const claim = await this.idempotency.claim(tx, {
      key: req.idempotencyKey,
      userId: actor.userId,
      endpoint: normalizeEndpoint(req.method, req.url),
      requestHash: requestHash(hash),
    });
    return claim.kind === 'replay' ? claim.body : undefined;
  }

  private async complete(
    tx: TxContext,
    req: RequestInfo,
    status: number,
    body: unknown,
  ): Promise<void> {
    if (req.idempotencyKey !== undefined) {
      await this.idempotency.complete(tx, req.idempotencyKey, status, body);
    }
  }
}

type Eb = ExpressionBuilder<DB, 'announcement'>;

/** Notices of the buildings in a staff scope, plus project-level ones (read only for building staff). */
function buildingFilter(eb: Eb, scope: { kind: string; ids?: string[] }): Expression<SqlBool> {
  if (scope.kind === 'all') return sql<SqlBool>`true`;
  return eb.or([
    eb('announcement.building_id', 'in', scope.ids ?? []),
    eb('announcement.building_id', 'is', null),
  ]);
}

/** A notice delivered in-app to the person, published or in the history, already valid. */
function deliveredTo(eb: Eb, personId: string, now: Date) {
  return eb.and([
    eb('announcement.status', 'in', ['published', 'expired']),
    eb('announcement.valid_from', '<=', now),
    eb.exists(
      eb
        .selectFrom('notice_delivery as d')
        .select('d.id')
        .whereRef('d.announcement_id', '=', 'announcement.id')
        .where('d.person_id', '=', personId)
        .where('d.channel', '=', 'in_app'),
    ),
  ]);
}
