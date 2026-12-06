import { Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import {
  type Actor,
  PolicyEnforcer,
  PolicyPort,
  type Resource,
  ResidencyReader,
  StaffDirectoryPort,
  presentPii,
} from '../../auth';
import { AttachmentPort } from '../../files';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type DB,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { ConfigReader } from '../cfg';
import { NotificationPort, noticeScope } from '../ntf';
import { PersonNameReader, UnitAreaReader } from '../res';
import {
  AUTOCLOSE_KEY,
  FALLBACK_SECONDS,
  OPEN_STATUSES,
  REOPEN_KEY,
  type RequestInfo,
  SLA_KEYS,
  TRANSITIONS,
  badField,
  conflict,
  decodeCursor,
  encodeCursor,
  invalid,
  notFound,
} from './tkt.common';
import { TicketHooks } from './ticket-hooks';
import {
  type AssignTicketDto,
  type AssigneeListDto,
  type CommentRole,
  type ConfirmTicketDto,
  type ContractorRecordDto,
  type ContractorRecordViewDto,
  type CreateTicketCommentDto,
  type CreateTicketDto,
  DEFAULT_LIMIT,
  type HandoverCheckDto,
  ID,
  type ListTicketsQuery,
  type MergeDto,
  type PatchTicketDto,
  type Priority,
  type ProgressDto,
  type ReopenDto,
  type StatusHistoryDto,
  type TicketCommentDto,
  type TicketCommentListDto,
  type TicketDetailDto,
  type TicketDto,
  type TicketListDto,
  type TicketStatus,
  type WorkOrderDto,
} from './tkt.dto';

type TicketRow = Selectable<DB['ticket']>;
type WorkOrderRow = Selectable<DB['work_order']>;

const OWNER = 'ticket';
/** A thread longer than this keeps its newest messages. */
const MAX_COMMENTS = 200;
/** Object type of a ticket in alerts and audit rows; other modules use this instead of naming the table. */
export const TICKET_OBJECT_TYPE = OWNER;
/** Ticket actions other modules check (a bare 'ticket.x' literal there trips deps:check). */
export const TICKET_ACTIONS = {
  create: 'ticket.create',
  createOnBehalf: 'ticket.create_on_behalf',
} as const;

/** What `triageFacts` returns to the AI module. */
export interface TriageFacts {
  ticketId: string;
  buildingId: string;
  description: string;
  /** When the ticket was filed (the duplicate classifier uses the time between two reports). */
  createdAt: Date;
  /** false once the ticket is closed (no new suggestion is generated). */
  open: boolean;
  emergency: boolean;
}
const iso = (d: Date | null) => (d === null ? null : d.toISOString());

/** FR-TKT-03: only a received or reopened ticket takes an assignment (and lists who may take it). */
function assertAssignable(status: string): void {
  if (status === 'triaged' || status === 'reopened') return;
  throw conflict('Chỉ ticket đã tiếp nhận hoặc mở lại mới phân công được', `trạng thái ${status}`);
}

/**
 * TKT / tickets and work orders (FR-TKT-01…09; T08-S09-1…3). A resident files a ticket on a unit
 * where they hold an effective relation (derived on the server); the Hành chính desk can file for
 * them (FR-TKT-01). Every status change goes through `move`, which checks ST-07 and appends the
 * history row in the same transaction. The description is free text and may hold PII (EX-707): it
 * is never written to audit or logs and never sent to an external service (D-022).
 */
@Injectable()
export class TicketService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly policy: PolicyPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly attachments: AttachmentPort,
    private readonly staff: StaffDirectoryPort,
    private readonly residencies: ResidencyReader,
    private readonly config: ConfigReader,
    private readonly notify: NotificationPort,
    private readonly units: UnitAreaReader,
    private readonly clock: Clock,
    private readonly names: PersonNameReader,
    private readonly hooks: TicketHooks,
  ) {}

  // ---------------------------------------------------------------- create

  /**
   * `opts` serves `POST /incident-reports` (FR-EMG-01): the caller is checked against
   * `incident.report`, the ticket is filed as an urgent report and the desk and board are alerted
   * in the same transaction. No AI is involved (BR-711).
   */
  async create(
    actor: Actor,
    input: CreateTicketDto,
    req: RequestInfo,
    opts: { action?: string; urgent?: boolean } = {},
  ): Promise<TicketDto> {
    // Staff file on behalf of a resident unless the flat is their own. Who lives where comes from
    // Policy (effective residency), not from role_assignment: a new resident has no row there.
    const homes = await this.enforcer.scopeFor(actor, 'ticket.create');
    const ownFlat = homes.kind === 'units' && homes.ids.includes(input.unit_id ?? '');
    const onBehalf = !ownFlat && actor.assignments.some((a) => a.role !== 'RESIDENT');
    const action = opts.action ?? (onBehalf ? 'ticket.create_on_behalf' : 'ticket.create');
    await this.enforcer.authorizeAction(actor, action, req.requestId);
    let resource: Resource;
    if (input.unit_id !== undefined) {
      const unit = await this.unitRef(input.unit_id);
      if (!unit) throw notFound();
      resource = unit;
    } else if (onBehalf && input.building_id !== undefined) {
      // A public area: no unit, the building comes from the staff's own scope (checked below).
      resource = { type: 'common_area', id: input.building_id, buildingId: input.building_id };
    } else {
      throw badField('unit_id', 'required');
    }
    await this.enforcer.authorize(actor, action, resource, req.requestId);
    const buildingId = resource.buildingId as string;
    const unitId = input.unit_id ?? null;
    const id = await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, input);
      if (replay !== undefined) return replay;
      let residencyId: string | null = null;
      if (!onBehalf) residencyId = await this.reporterResidency(actor, input, unitId as string);
      const inserted = await tx.db
        .insertInto('ticket')
        .values({
          building_id: buildingId,
          unit_id: unitId,
          location_text: input.location_text ?? null,
          reporter_residency_id: residencyId,
          entered_by: onBehalf ? actor.userId : null,
          description: input.description,
          category: input.category ?? null,
          priority_selected: opts.urgent === true ? 'urgent' : (input.priority_selected ?? null),
          status: 'new',
          created_by: actor.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.history(tx, inserted.id, null, 'new', actor.userId, null);
      if (opts.urgent === true) {
        await this.notify.raiseStaffAlert(tx, {
          kind: 'urgent_report',
          objectType: OWNER,
          objectId: inserted.id,
          buildingId,
          roles: ['ADMIN_CSKH', 'BQL_HEAD'],
          slot: 'report',
        });
      }
      if (input.attachment_file_ids?.length) {
        await this.attachments.attach(tx, {
          ownerType: OWNER,
          ownerId: inserted.id,
          callerId: actor.userId,
          purpose: 'ticket_photo',
          buildingId,
          fileIds: input.attachment_file_ids,
        });
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.create',
        objectType: OWNER,
        objectId: inserted.id,
        buildingId,
        // The description may hold personal data (EX-707): ids and flags only.
        after: {
          unit_id: unitId,
          on_behalf: onBehalf,
          priority_selected: opts.urgent === true ? 'urgent' : (input.priority_selected ?? null),
          urgent_report: opts.urgent === true,
        },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 201, inserted.id);
      return inserted.id;
    });
    return this.tx.run(async (tx) => {
      const files = await this.attachments.list(tx, OWNER, id);
      return this.dto(
        actor,
        await this.load(tx, id),
        files.map((f) => f.fileId),
      );
    });
  }

  /** The relation the ticket is filed under: derived from the caller, never taken from the body. */
  private async reporterResidency(
    actor: Actor,
    input: CreateTicketDto,
    unitId: string,
  ): Promise<string> {
    if (actor.personId === undefined) throw notFound();
    const today = this.clock.today();
    const rows = (await this.residencies.forPerson(actor.personId)).filter(
      (r) =>
        r.unitId === unitId &&
        r.status === 'active' &&
        r.validFrom <= today &&
        (r.validTo === null || r.validTo >= today),
    );
    if (input.residency_id !== undefined) {
      const hit = rows.find((r) => r.id === input.residency_id);
      if (!hit) throw notFound();
      return hit.id;
    }
    if (rows.length === 0) throw notFound();
    if (rows.length > 1) {
      throw new AppError(
        422,
        'RESIDENCY_AMBIGUOUS',
        'Có nhiều quan hệ cư trú hiệu lực trên căn này',
        'Gửi residency_id',
      );
    }
    return (rows[0] as { id: string }).id;
  }

  // ------------------------------------------------------------------ read

  async list(actor: Actor, query: ListTicketsQuery, requestId?: string): Promise<TicketListDto> {
    const [staff, own, assigned] = await Promise.all([
      this.enforcer.scopeFor(actor, 'ticket.read'),
      this.enforcer.scopeFor(actor, 'ticket.read_own'),
      this.enforcer.scopeFor(actor, 'ticket.read_assigned'),
    ]);
    const staffAll = staff.kind === 'all';
    const staffIds = staff.kind === 'buildings' ? staff.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    const techAll = assigned.kind === 'all';
    const techIds = assigned.kind === 'buildings' ? assigned.ids : [];
    if (
      !staffAll &&
      staffIds.length === 0 &&
      unitIds.length === 0 &&
      !techAll &&
      techIds.length === 0
    ) {
      const roles = actor.assignments.map((a) => a.role);
      const resident = await this.enforcer.actsAsResident(actor);
      await this.enforcer.authorizeAction(
        actor,
        resident
          ? 'ticket.read_own'
          : roles.includes('TECH')
            ? 'ticket.read_assigned'
            : 'ticket.read',
        requestId,
      );
      return { items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const now = this.clock.now();
    const rows = await this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('ticket as t')
        .selectAll('t')
        .orderBy('t.id', 'desc')
        .limit(limit + 1);
      q = q.where((eb) =>
        eb.or([
          ...(staffAll ? [eb.val(true)] : []),
          ...(staffIds.length > 0 ? [eb('t.building_id', 'in', staffIds)] : []),
          ...(unitIds.length > 0 ? [eb('t.unit_id', 'in', unitIds)] : []),
          ...(techAll || techIds.length > 0
            ? [
                eb.and([
                  ...(techAll ? [] : [eb('t.building_id', 'in', techIds)]),
                  eb.exists(
                    eb
                      .selectFrom('work_order as w')
                      .select('w.id')
                      .whereRef('w.ticket_id', '=', 't.id')
                      .where('w.assignee_id', '=', actor.userId),
                  ),
                ]),
              ]
            : []),
        ]),
      );
      if (query.status !== undefined) q = q.where('t.status', '=', query.status);
      if (query.intake === true) q = q.where('t.status', 'in', ['new', 'reopened']);
      if (query.unit_id !== undefined) q = q.where('t.unit_id', '=', query.unit_id);
      if (query.building_id !== undefined) q = q.where('t.building_id', '=', query.building_id);
      if (query.overdue === true) {
        q = q
          .where('t.due_at', '<', now)
          .where('t.status', 'in', ['triaged', 'assigned', 'in_progress', 'reopened']);
      }
      if (after !== undefined) q = q.where('t.id', '<', after);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const files = await this.tx.run((tx) =>
      this.attachments.listMany(
        tx,
        OWNER,
        page.map((r) => r.id),
      ),
    );
    const last = page.at(-1);
    return {
      items: page.map((r) => this.dto(actor, r, files.get(r.id)?.map((f) => f.fileId) ?? [])),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<TicketDetailDto> {
    const ref = await this.ticketRef(id);
    if (!ref) throw notFound();
    await this.authorizeRead(actor, ref, requestId);
    return this.tx.run(async (tx) => {
      const t = await this.load(tx, id);
      const history = await tx.db
        .selectFrom('ticket_status_history')
        .selectAll()
        .where('ticket_id', '=', id)
        .orderBy('id')
        .execute();
      const wos = await tx.db
        .selectFrom('work_order')
        .selectAll()
        .where('ticket_id', '=', id)
        .orderBy('id')
        .execute();
      const files = await this.attachments.list(tx, OWNER, id);
      return {
        ...this.dto(
          actor,
          t,
          files.map((f) => f.fileId),
        ),
        history: history.map((h): StatusHistoryDto => ({
          from_status: h.from_status,
          to_status: h.to_status,
          actor_id: h.actor_id,
          reason: h.reason,
          at: h.at.toISOString(),
        })),
        work_orders: wos.map((w) => this.woDto(w)),
      };
    });
  }

  /**
   * ticket.read (staff of the building), ticket.read_own (the unit's resident), ticket.read_assigned (its Kỹ thuật).
   * Returns the action that allowed it, so the thread can say in which capacity someone wrote.
   */
  private async authorizeRead(actor: Actor, ref: Resource, requestId?: string): Promise<string> {
    let status404 = false;
    for (const action of ['ticket.read', 'ticket.read_own', 'ticket.read_assigned']) {
      const d = await this.policy.decide(actor, action, ref);
      if (d.effect === 'allow') {
        if (action !== 'ticket.read_assigned') return action;
        if (await this.isAssignee(actor.userId, ref.id as string)) return action;
        status404 = true;
      } else if (d.status === 404) status404 = true;
    }
    if (status404) throw notFound();
    await this.enforcer.authorize(actor, 'ticket.read', ref, requestId);
    return 'ticket.read';
  }

  // -------------------------------------------------------------- comments

  /** `GET /tickets/{id}/comments` (D-171): the thread of one ticket, oldest first. */
  async comments(actor: Actor, id: string, requestId?: string): Promise<TicketCommentListDto> {
    const ref = await this.ticketRef(id);
    if (!ref) throw notFound();
    await this.authorizeRead(actor, ref, requestId);
    return this.tx.run(async (tx) => {
      const t = await this.load(tx, id);
      const rows = await tx.db
        .selectFrom('ticket_comment')
        .selectAll()
        .where('ticket_id', '=', id)
        .orderBy('id', 'desc')
        .limit(MAX_COMMENTS)
        .execute();
      return {
        items: rows.reverse().map((r) => this.commentDto(actor, r)),
        can_comment: t.status !== 'closed',
      };
    });
  }

  /** `POST /tickets/{id}/comments` (D-171): residents of the unit, the desk, the board, the assigned Kỹ thuật. */
  async addComment(
    actor: Actor,
    id: string,
    input: CreateTicketCommentDto,
    req: RequestInfo,
  ): Promise<TicketCommentDto> {
    const ref = await this.ticketRef(id);
    if (!ref) throw notFound();
    const via = await this.authorizeRead(actor, ref, req.requestId);
    const role: CommentRole =
      via === 'ticket.read_own'
        ? 'RESIDENT'
        : via === 'ticket.read_assigned'
          ? 'TECH'
          : actor.assignments.some((a) => a.role === 'BQL_HEAD')
            ? 'BQL_HEAD'
            : 'ADMIN_CSKH';
    return this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) {
        const old = await tx.db
          .selectFrom('ticket_comment')
          .selectAll()
          .where('id', '=', replay)
          .executeTakeFirstOrThrow();
        return this.commentDto(actor, old);
      }
      const t = await this.load(tx, id, true);
      if (t.status === 'closed')
        throw conflict('Phản ánh đã đóng', 'Gửi phản ánh mới nếu cần trao đổi thêm');
      const row = await tx.db
        .insertInto('ticket_comment')
        .values({
          ticket_id: id,
          author_user_id: actor.userId,
          author_role: role,
          body: input.body,
          created_at: this.clock.now(),
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      // The text stays out of the audit entry: it may hold personal data.
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.comment',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        correlationId: req.requestId,
      });
      await this.notifyComment(tx, t, role, actor.userId);
      await this.finish(tx, req, 201, row.id);
      return this.commentDto(actor, row);
    });
  }

  /** D-171: the other side hears about a new comment: residents tell the desk, staff tell the reporter. */
  private async notifyComment(
    tx: TxContext,
    t: TicketRow,
    role: CommentRole,
    actorUserId: string,
  ): Promise<void> {
    const message = {
      kind: 'ticket_comment',
      title: 'Phản ánh có bình luận mới',
      body: 'Có bình luận mới trong phản ánh.',
      link: `/tickets/${t.id}`,
      actorUserId,
    };
    if (role === 'RESIDENT') {
      await this.notify.notifyRoles(tx, {
        ...message,
        roles: ['ADMIN_CSKH'],
        buildingId: String(t.building_id),
      });
    } else if (t.reporter_residency_id !== null) {
      await this.notify.notifyUser(tx, {
        ...message,
        residencyId: String(t.reporter_residency_id),
      });
    }
  }

  private commentDto(actor: Actor, r: Selectable<DB['ticket_comment']>): TicketCommentDto {
    return {
      id: r.id,
      author_role: r.author_role as CommentRole,
      mine: String(r.author_user_id) === String(actor.userId),
      body: r.body,
      created_at: r.created_at.toISOString(),
    };
  }

  private async isAssignee(userId: string, ticketId: string): Promise<boolean> {
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('work_order')
        .select('id')
        .where('ticket_id', '=', ticketId)
        .where('assignee_id', '=', userId)
        .limit(1)
        .executeTakeFirst(),
    );
    return row !== undefined;
  }

  // --------------------------------------------------------------- triage

  /** `PATCH /tickets/{id}` (FR-TKT-02, 09): receive, classify, close out-of-scope. Needs `If-Match` (row_version). */
  async patch(
    actor: Actor,
    id: string,
    input: PatchTicketDto,
    version: number | undefined,
    req: RequestInfo,
  ): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.triage',
      () => this.ticketRef(id),
      req.requestId,
    );
    let categoryChanged = false;
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      let t = await this.load(tx, id, true);
      categoryChanged = input.category !== undefined && input.category !== t.category;
      if (version !== undefined && t.row_version !== version) {
        throw new AppError(
          412,
          'PRECONDITION_FAILED',
          'Ticket đã được người khác sửa',
          `phiên bản ${t.row_version}`,
        );
      }
      if (t.status === 'closed') throw conflict('Ticket đã đóng');
      const now = this.clock.now();
      const patch: Partial<Selectable<DB['ticket']>> = {};
      if (input.location_text !== undefined) patch.location_text = input.location_text;
      if (input.category !== undefined) patch.category = input.category;
      const closing = input.scope === 'outside' || input.spam === true;
      if (closing && (input.guidance === undefined || input.guidance === '')) {
        throw invalid('guidance', 'required');
      }
      if (input.scope !== undefined) patch.scope = input.scope;
      if (t.status === 'new') {
        // First touch: receive the ticket (Mới → Đã tiếp nhận). The class decides the deadline.
        const priority = (input.priority ?? t.priority_selected ?? 'normal') as Priority;
        patch.priority = priority;
        if (!closing) patch.due_at = await this.dueAt(tx, t.building_id, priority, now);
        t = await this.move(tx, t, 'triaged', actor.userId, null, patch);
      } else if (Object.keys(patch).length > 0 || input.priority !== undefined) {
        if (input.priority !== undefined) {
          patch.priority = input.priority;
          if (t.status === 'triaged' || t.status === 'reopened') {
            patch.due_at = await this.dueAt(tx, t.building_id, input.priority, now);
          }
        }
        t = await this.touch(tx, t, patch);
      }
      if (closing && (t.status === 'triaged' || t.status === 'new')) {
        t = await this.close(
          tx,
          t,
          actor.userId,
          input.spam === true ? 'spam' : 'out_of_scope',
          input.guidance as string,
        );
      } else if (closing) {
        throw conflict(
          'Chỉ ticket vừa tiếp nhận mới đóng bằng phân loại này',
          `trạng thái ${t.status}`,
        );
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.triage',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        after: { status: t.status, scope: t.scope, priority: t.priority, category: t.category },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    if (categoryChanged && input.category !== undefined) {
      await this.hooks.categorySet({
        ticketId: id,
        category: input.category,
        actorUserId: actor.userId,
      });
    }
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  // ------------------------------------------------------------ assignment

  /**
   * `GET /tickets/{id}/assignees` (QA-12): the accounts `assign` would accept for this ticket, with
   * the full name only (D-022: it stays inside the system and is never written to audit or logs).
   */
  async assignees(actor: Actor, id: string, requestId?: string): Promise<AssigneeListDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.assign',
      () => this.ticketRef(id),
      requestId,
    );
    const roles = [...new Set(actor.assignments.map((a) => a.role))];
    return this.tx.run(async (tx) => {
      assertAssignable((await this.load(tx, id)).status);
      const techs = await this.staff.membersWithRole(tx, ['TECH'], ref.buildingId as string);
      const names = await this.names.namesOf(
        tx,
        techs.map((m) => m.personId),
      );
      return {
        items: techs.map((m) => ({
          id: m.userId,
          full_name: presentPii(roles, 'full_name', names.get(m.personId)),
        })),
      };
    });
  }

  /** `POST /tickets/{id}/assign` (FR-TKT-03): a Kỹ thuật gets a work order, or an outside party is recorded. */
  async assign(
    actor: Actor,
    id: string,
    input: AssignTicketDto,
    req: RequestInfo,
  ): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.assign',
      () => this.ticketRef(id),
      req.requestId,
    );
    const external = input.external_party?.trim();
    if ((input.assignee_id === undefined) === (external === undefined || external === '')) {
      throw badField('assignee_id', 'exactly_one_of_assignee_or_external');
    }
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const t = await this.load(tx, id, true);
      assertAssignable(t.status);
      const now = this.clock.now();
      const patch: Partial<Selectable<DB['ticket']>> = {};
      if (input.assignee_id !== undefined) {
        if (!ID.test(input.assignee_id)) throw badField('assignee_id', 'invalid');
        const techs = await this.staff.userIdsWithRole(tx, ['TECH'], t.building_id);
        if (!techs.includes(input.assignee_id))
          throw invalid('assignee_id', 'NOT_TECH_OF_BUILDING');
        await tx.db
          .insertInto('work_order')
          .values({
            building_id: t.building_id,
            ticket_id: t.id,
            assignee_id: input.assignee_id,
            shift: input.shift ?? null,
          })
          .execute();
      } else {
        patch.external_party = external;
        if (input.expected_at !== undefined) patch.due_at = new Date(input.expected_at);
      }
      // A Kỹ thuật takes over from an outside party of an earlier round: the ticket is no longer outside.
      if (input.assignee_id !== undefined) patch.external_party = null;
      if (t.status === 'reopened') {
        patch.due_at ??= await this.dueAt(
          tx,
          t.building_id,
          (t.priority ?? 'normal') as Priority,
          now,
        );
        patch.confirm_deadline_at = null;
        patch.handover_checked_by = null;
        patch.handover_checked_at = null;
      }
      await this.move(tx, t, 'assigned', actor.userId, null, patch);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.assign',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        after: { assignee_id: input.assignee_id ?? null, external: external !== undefined },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    // After commit: F5 tells the other residents of the ticket's incident cluster once (a replay is a no-op there).
    await this.hooks.statusChanged({ ticketId: id, status: 'assigned', actorUserId: actor.userId });
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  /** `POST /tickets/{id}/assign-approve`: the BQL head confirms the assignment (recorded, no status change). */
  async approveAssignment(actor: Actor, id: string, req: RequestInfo): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.assign_approve',
      () => this.ticketRef(id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id });
      if (replay !== undefined) return;
      const t = await this.load(tx, id, true);
      if (!['assigned', 'in_progress', 'waiting_material'].includes(t.status)) {
        throw conflict('Ticket chưa được phân công', `trạng thái ${t.status}`);
      }
      await this.touch(tx, t, { assign_approved_by: actor.userId });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.assign_approve',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  // -------------------------------------------------------------- progress

  /** `POST /tickets/{id}/progress` (FR-TKT-04, 06): the assigned Kỹ thuật starts, waits for material, resumes, finishes. */
  async progress(
    actor: Actor,
    id: string,
    input: ProgressDto,
    req: RequestInfo,
  ): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.update_progress',
      () => this.ticketRef(id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const t = await this.load(tx, id, true);
      const wo = await tx.db
        .selectFrom('work_order')
        .selectAll()
        .where('ticket_id', '=', id)
        .where('assignee_id', '=', actor.userId)
        .where('status', 'in', ['assigned', 'in_progress'])
        .orderBy('id', 'desc')
        .forUpdate()
        .executeTakeFirst();
      // A Kỹ thuật who is not on this ticket sees the same 404 as for a ticket that does not exist.
      if (!wo) throw notFound();
      switch (input.action) {
        case 'start':
          await this.move(tx, t, 'in_progress', actor.userId, null, {});
          await tx.db
            .updateTable('work_order')
            .set({ status: 'in_progress' })
            .where('id', '=', wo.id)
            .execute();
          break;
        case 'wait_material': {
          if (!input.waiting_reason) throw invalid('waiting_reason', 'required');
          await this.move(tx, t, 'waiting_material', actor.userId, input.waiting_reason, {
            waiting_reason: input.waiting_reason,
            waiting_until: input.waiting_until
              ? new Date(`${input.waiting_until}T00:00:00+07:00`)
              : null,
          });
          break;
        }
        case 'resume':
          await this.move(tx, t, 'in_progress', actor.userId, null, {
            waiting_reason: null,
            waiting_until: null,
          });
          break;
        case 'done': {
          // The work is finished: photos before and after are required (BR-704). The ticket moves on only
          // after the BQL preliminary check (FR-TKT-07, `handover-check`).
          if (t.status !== 'in_progress')
            throw conflict('Ticket chưa ở trạng thái Đang xử lý', `trạng thái ${t.status}`);
          if (!input.before_file_id || !input.after_file_id)
            throw invalid('before_file_id', 'PHOTOS_REQUIRED');
          if (wo.status !== 'in_progress') throw conflict('Work order chưa bắt đầu');
          for (const [fileId, role] of [
            [input.before_file_id, 'before'],
            [input.after_file_id, 'after'],
          ] as const) {
            await this.attachments.attach(tx, {
              ownerType: 'work_order',
              ownerId: wo.id,
              callerId: actor.userId,
              purpose: 'wo_photo',
              buildingId: t.building_id,
              fileIds: [fileId],
              role,
            });
          }
          await tx.db
            .updateTable('work_order')
            .set({
              status: 'submitted',
              result: input.result ?? null,
              before_file_id: input.before_file_id,
              after_file_id: input.after_file_id,
            })
            .where('id', '=', wo.id)
            .execute();
          await this.touch(tx, t, {});
          await this.history(
            tx,
            t.id,
            t.status,
            t.status,
            actor.userId,
            'Kỹ thuật báo xong, chờ BQL kiểm',
          );
          break;
        }
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.progress',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        after: { action: input.action },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  /**
   * `POST /tickets/{id}/handover-check` (FR-TKT-07): the BQL head checks the finished work; pass → Chờ xác nhận.
   * An outside party has no account and no work order (FR-TKT-03, BR-710): its ticket is checked from Đã phân
   * công on the contractor report, and a pass records Đang xử lý on its behalf.
   */
  async handoverCheck(
    actor: Actor,
    id: string,
    input: HandoverCheckDto,
    req: RequestInfo,
  ): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.confirm_handover',
      () => this.ticketRef(id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const t = await this.load(tx, id, true);
      const wo = await tx.db
        .selectFrom('work_order')
        .selectAll()
        .where('ticket_id', '=', id)
        .where('status', '=', 'submitted')
        .orderBy('id', 'desc')
        .forUpdate()
        .executeTakeFirst();
      const outside = await this.isOutsideAssignment(tx, t);
      if (outside) await this.requireContractorReport(tx, t.id);
      else if (t.status !== 'in_progress' || !wo) {
        throw conflict('Chưa có work order nào được nộp để kiểm', `trạng thái ${t.status}`);
      }
      const now = this.clock.now();
      if (input.passed) {
        const autoclose = await this.seconds(
          tx,
          AUTOCLOSE_KEY,
          t.building_id,
          FALLBACK_SECONDS.autoclose,
        );
        let working = t;
        if (outside) {
          // Not `move`: the reporter gets one push for the whole step, the one to Chờ xác nhận.
          working = await this.touch(tx, t, { status: 'in_progress' });
          await this.history(
            tx,
            t.id,
            t.status,
            'in_progress',
            actor.userId,
            'BQL cập nhật hộ đơn vị ngoài',
          );
        } else if (wo) {
          await tx.db
            .updateTable('work_order')
            .set({ status: 'confirmed', confirmed_by: actor.userId })
            .where('id', '=', wo.id)
            .execute();
        }
        await this.move(tx, working, 'pending_confirm', actor.userId, input.note ?? null, {
          handover_checked_by: actor.userId,
          handover_checked_at: now,
          confirm_deadline_at: new Date(now.getTime() + autoclose * 1000),
        });
      } else {
        if (!outside && wo) {
          await tx.db
            .updateTable('work_order')
            .set({ status: 'in_progress' })
            .where('id', '=', wo.id)
            .execute();
        }
        await this.touch(tx, t, {});
        await this.history(
          tx,
          t.id,
          t.status,
          t.status,
          actor.userId,
          input.note ?? 'BQL trả lại làm lại',
        );
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.handover_check',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        after: { passed: input.passed, external: outside },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  /** Đã phân công to an outside party: its name is on the ticket and no Kỹ thuật holds a work order. */
  private async isOutsideAssignment(tx: TxContext, t: TicketRow): Promise<boolean> {
    if (t.status !== 'assigned' || t.external_party === null) return false;
    const open = await tx.db
      .selectFrom('work_order')
      .select('id')
      .where('ticket_id', '=', t.id)
      .where('status', 'in', ['assigned', 'in_progress', 'submitted'])
      .limit(1)
      .executeTakeFirst();
    return open === undefined;
  }

  /** BR-710: the report attached for this round; one from before the latest assignment does not count. */
  private async requireContractorReport(tx: TxContext, ticketId: string): Promise<void> {
    const assignment = await tx.db
      .selectFrom('ticket_status_history')
      .select('at')
      .where('ticket_id', '=', ticketId)
      .where('from_status', 'in', ['triaged', 'reopened'])
      .where('to_status', '=', 'assigned')
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirstOrThrow();
    const report = await tx.db
      .selectFrom('contractor_record')
      .select('id')
      .where('ticket_id', '=', ticketId)
      .where('entered_at', '>=', assignment.at)
      .limit(1)
      .executeTakeFirst();
    if (!report) {
      throw new AppError(
        409,
        'CONTRACTOR_REPORT_REQUIRED',
        'Chưa có biên bản nhà thầu cho lần giao này',
        'Ghi biên bản nhà thầu rồi kiểm lại',
      );
    }
  }

  // ------------------------------------------------- resident confirmation

  /** `POST /tickets/{id}/confirm` (FR-TKT-06): the resident of the unit accepts the work; the ticket closes. */
  async confirm(
    actor: Actor,
    id: string,
    input: ConfirmTicketDto,
    req: RequestInfo,
  ): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.confirm',
      () => this.ticketRef(id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const t = await this.load(tx, id, true);
      if (t.status !== 'pending_confirm')
        throw conflict('Ticket chưa ở trạng thái Chờ xác nhận', `trạng thái ${t.status}`);
      await this.close(tx, t, actor.userId, 'resident_confirmed', null);
      if (input.rating !== undefined) {
        await tx.db
          .updateTable('ticket')
          .set({ rating: input.rating, rating_comment: input.rating_comment || null })
          .where('id', '=', id)
          .execute();
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.confirm',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  /**
   * `POST /tickets/{id}/reopen` (FR-TKT-04): the resident did not accept the result. Allowed from
   * Chờ xác nhận, and from Đóng until `reopen_until` (a ticket auto-closed for no reply included, EX-703).
   */
  async reopen(actor: Actor, id: string, input: ReopenDto, req: RequestInfo): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.reopen',
      () => this.ticketRef(id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const t = await this.load(tx, id, true);
      if (t.status === 'closed') {
        if (t.reopen_until === null || t.reopen_until.getTime() < this.clock.now().getTime()) {
          throw new AppError(
            409,
            'REOPEN_WINDOW_PASSED',
            'Đã quá hạn mở lại ticket',
            'Gửi phản ánh mới',
          );
        }
      } else if (t.status !== 'pending_confirm') {
        throw conflict('Ticket không mở lại được ở trạng thái này', `trạng thái ${t.status}`);
      }
      await this.move(tx, t, 'reopened', actor.userId, input.reason, {
        reopen_until: null,
        confirm_deadline_at: null,
        closed_reason: null,
        // The rating spoke about work that is now refused.
        rating: null,
        rating_comment: null,
      });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.reopen',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  // ------------------------------------------------------------ merge, B

  /** `POST /tickets/{id}/merge` (FR-TKT-08): attach a duplicate to the root ticket of the same building. */
  async merge(actor: Actor, id: string, input: MergeDto, req: RequestInfo): Promise<TicketDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'ticket.triage',
      () => this.ticketRef(id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      if (input.parent_ticket_id === id) throw invalid('parent_ticket_id', 'SELF');
      const [child, parent] = await Promise.all([
        this.load(tx, id, true),
        this.load(tx, input.parent_ticket_id, true),
      ]);
      if (parent.building_id !== child.building_id) throw notFound();
      if (!OPEN_STATUSES.includes(child.status) || !OPEN_STATUSES.includes(parent.status)) {
        throw conflict('Chỉ gắn được ticket đang mở');
      }
      if (parent.parent_ticket_id !== null) throw invalid('parent_ticket_id', 'PARENT_IS_CHILD');
      const hasChildren = await tx.db
        .selectFrom('ticket')
        .select('id')
        .where('parent_ticket_id', '=', id)
        .limit(1)
        .executeTakeFirst();
      if (hasChildren) throw invalid('parent_ticket_id', 'TICKET_HAS_CHILDREN');
      await this.touch(tx, child, { parent_ticket_id: parent.id });
      await this.history(
        tx,
        child.id,
        child.status,
        child.status,
        actor.userId,
        `Gắn vào ticket gốc ${parent.id}`,
      );
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ticket.merge',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        after: { parent_ticket_id: parent.id },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, id);
    });
    return this.dto(actor, await this.tx.run((tx) => this.load(tx, id)));
  }

  // ------------------------------------------------------------ contractor

  /** `POST /tickets/{id}/contractor-records` (FR-TKT-03, BR-710): the BQL records a contractor's report for them. */
  async addContractorRecord(
    actor: Actor,
    id: string,
    input: ContractorRecordDto,
    req: RequestInfo,
  ): Promise<ContractorRecordViewDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'contractor_record.write',
      () => this.ticketRef(id),
      req.requestId,
    );
    return this.tx.run(async (tx) => {
      const t = await this.load(tx, id, true);
      if (!OPEN_STATUSES.includes(t.status) && t.status !== 'closed') throw notFound();
      // Claim first: once a record points at the file, FILES counts it as taken (AF-014).
      await this.attachments.attach(tx, {
        ownerType: OWNER,
        ownerId: id,
        callerId: actor.userId,
        purpose: 'contractor_report',
        buildingId: t.building_id,
        fileIds: [input.report_file_id],
        role: 'contractor_report',
      });
      const row = await tx.db
        .insertInto('contractor_record')
        .values({
          ticket_id: id,
          contractor_name: input.contractor_name,
          report_file_id: input.report_file_id,
          entered_by: actor.userId,
          entered_at: this.clock.now(),
        })
        .returning(['id', 'ticket_id', 'entered_at'])
        .executeTakeFirstOrThrow();
      if (input.external_party !== undefined)
        await this.touch(tx, t, { external_party: input.external_party });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'contractor_record.write',
        objectType: OWNER,
        objectId: id,
        buildingId: ref.buildingId,
        // The contractor's name is business personal data: not in the audit trail.
        after: { record_id: row.id },
        correlationId: req.requestId,
      });
      return {
        id: row.id,
        ticket_id: row.ticket_id as string,
        entered_at: row.entered_at.toISOString(),
      };
    });
  }

  // ------------------------------------------------- from maintenance (S11)

  /**
   * FR-MNT-08: a checklist item that failed opens a ticket for the desk to triage (`new`). Called by MNT in
   * its own transaction; the ticket is filed by the Kỹ thuật who submitted the checklist, on a common area.
   * `description` is built by MNT from the asset and item text (no resident data).
   */
  async openFromMaintenance(
    tx: TxContext,
    input: {
      buildingId: string;
      description: string;
      locationText: string | null;
      actorId: string;
    },
  ): Promise<string> {
    const row = await tx.db
      .insertInto('ticket')
      .values({
        building_id: input.buildingId,
        location_text: input.locationText,
        entered_by: input.actorId,
        description: input.description,
        category: 'maintenance',
        status: 'new',
        created_by: input.actorId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.history(tx, row.id, null, 'new', input.actorId, 'Lỗi phát hiện khi bảo trì định kỳ');
    return row.id;
  }

  // ----------------------------------------------------- shared mechanics

  /** Moves a ticket along ST-07 and appends the history row. `actorId` null = the system (auto-close). */
  async move(
    tx: TxContext,
    t: TicketRow,
    to: TicketStatus,
    actorId: string | null,
    reason: string | null,
    patch: Partial<Selectable<DB['ticket']>>,
  ): Promise<TicketRow> {
    if (!TRANSITIONS[t.status].includes(to)) {
      throw conflict('Chuyển trạng thái không hợp lệ', `${t.status} → ${to}`);
    }
    const updated = await this.touch(tx, t, { ...patch, status: to });
    await this.history(tx, t.id, t.status, to, actorId, reason);
    await this.pushUpdate(tx, updated, actorId);
    return updated;
  }

  /** Web Push to the reporter after a status change (D-135); a ticket entered by staff has no reporter. */
  private async pushUpdate(tx: TxContext, t: TicketRow, actorId: string | null): Promise<void> {
    if (t.reporter_residency_id === null) return;
    await this.notify.pushTicketUpdate(tx, {
      ticketId: String(t.id),
      residencyId: String(t.reporter_residency_id),
      actorUserId: actorId === null ? null : String(actorId),
    });
    await this.notify.notifyUser(tx, {
      residencyId: String(t.reporter_residency_id),
      kind: 'ticket_status',
      title: 'Phản ánh có cập nhật',
      body: 'Phản ánh của bạn vừa đổi trạng thái.',
      link: `/tickets/${t.id}`,
      actorUserId: actorId === null ? null : String(actorId),
    });
  }

  /** Updates fields (no status change unless the patch carries one) and bumps `row_version`. */
  private async touch(
    tx: TxContext,
    t: TicketRow,
    patch: Partial<Selectable<DB['ticket']>>,
  ): Promise<TicketRow> {
    const fields = { ...patch };
    delete fields.id;
    delete fields.row_version;
    return tx.db
      .updateTable('ticket')
      .set({ ...fields, row_version: t.row_version + 1 })
      .where('id', '=', t.id)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  private history(
    tx: TxContext,
    ticketId: string,
    from: TicketStatus | null,
    to: TicketStatus,
    actorId: string | null,
    reason: string | null,
  ) {
    return tx.db
      .insertInto('ticket_status_history')
      .values({
        ticket_id: ticketId,
        from_status: from,
        to_status: to,
        actor_id: actorId,
        reason,
        at: this.clock.now(),
      })
      .execute();
  }

  /**
   * Closes a ticket and, when it is a root, its still-open duplicates with a notice to their units
   * (FR-TKT-08, EX-704). Closing sets the reopen deadline (BR-706).
   */
  async close(
    tx: TxContext,
    t: TicketRow,
    actorId: string | null,
    reason: string,
    note: string | null,
  ): Promise<TicketRow> {
    const now = this.clock.now();
    const window = await this.seconds(tx, REOPEN_KEY, t.building_id, FALLBACK_SECONDS.reopenWindow);
    const closed = await this.moveToClosed(
      tx,
      t,
      actorId,
      reason,
      note,
      new Date(now.getTime() + window * 1000),
    );
    const children = await tx.db
      .selectFrom('ticket')
      .selectAll()
      .where('parent_ticket_id', '=', t.id)
      .where('status', 'in', OPEN_STATUSES as TicketStatus[])
      .forUpdate()
      .execute();
    for (const child of children) {
      await this.moveToClosed(
        tx,
        child,
        actorId,
        'parent_closed',
        `Đóng theo ticket gốc ${t.id}`,
        new Date(now.getTime() + window * 1000),
      );
      if (child.unit_id !== null && actorId !== null) {
        await this.notify.announce(tx, {
          kind: 'general',
          scope: noticeScope.unit(child.unit_id),
          title: 'Phản ánh của bạn đã được xử lý',
          body: `Phản ánh số ${child.id} được gộp vào phản ánh số ${t.id} và đã đóng cùng lúc. Bạn có thể mở lại trong hạn.`,
          createdBy: actorId,
        });
      }
    }
    return closed;
  }

  private async moveToClosed(
    tx: TxContext,
    t: TicketRow,
    actorId: string | null,
    reason: string,
    note: string | null,
    reopenUntil: Date,
  ): Promise<TicketRow> {
    const patch = {
      closed_reason: reason,
      reopen_until: reason === 'spam' ? null : reopenUntil,
      confirm_deadline_at: null,
    };
    if (reason === 'parent_closed') {
      const updated = await this.touch(tx, t, { ...patch, status: 'closed' });
      await this.history(tx, t.id, t.status, 'closed', actorId, note);
      await this.pushUpdate(tx, updated, actorId);
      return updated;
    }
    return this.move(tx, t, 'closed', actorId, note, patch);
  }

  /** Configured deadline in seconds at today's date, or the placeholder (BR-706/707, EX-703). */
  async seconds(tx: TxContext, key: string, buildingId: string, fallback: number): Promise<number> {
    const entry = await this.config.find(tx, key, this.clock.today(), buildingId);
    return entry ? this.config.duration(tx, key, this.clock.today(), buildingId) : fallback;
  }

  private async dueAt(
    tx: TxContext,
    buildingId: string,
    priority: Priority,
    from: Date,
  ): Promise<Date> {
    const sec = await this.seconds(
      tx,
      SLA_KEYS[priority],
      buildingId,
      FALLBACK_SECONDS.sla[priority],
    );
    return new Date(from.getTime() + sec * 1000);
  }

  async load(tx: TxContext, id: string, lock = false): Promise<TicketRow> {
    if (!ID.test(id)) throw notFound();
    let q = tx.db.selectFrom('ticket').selectAll().where('id', '=', id);
    if (lock) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  async ticketRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('ticket')
        .select(['id', 'building_id', 'unit_id'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    return (
      row && {
        type: OWNER,
        id: row.id,
        buildingId: row.building_id,
        ...(row.unit_id === null ? {} : { unitId: row.unit_id }),
      }
    );
  }

  /**
   * What the AI module (A1, S16-2) may read about a ticket: the text and the facts that decide whether AI
   * may touch it at all. NO authorization here: the caller must have passed `authorizeObject` with
   * `ticket.triage` on `ticketRef(id)` first. `emergency` = filed as an urgent report, linked to an incident
   * or already at urgent priority (FR-AI-03, BR-753: an emergency never goes through AI).
   */
  async triageFacts(id: string): Promise<TriageFacts | undefined> {
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('ticket')
        .select([
          'id',
          'building_id',
          'description',
          'created_at',
          'status',
          'priority',
          'priority_selected',
          'incident_id',
        ])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    return (
      row && {
        ticketId: row.id,
        buildingId: row.building_id,
        description: row.description,
        createdAt: row.created_at,
        open: row.status !== 'closed',
        emergency:
          row.incident_id !== null ||
          row.priority === 'urgent' ||
          row.priority_selected === 'urgent',
      }
    );
  }

  /**
   * Open tickets of a building that a new one may duplicate (P1-2): not closed, not already attached to a root,
   * last 45 days, newest first. NO authorization: the caller passed `ticket.triage` on the ticket in this building.
   */
  async openForDuplicates(
    buildingId: string,
    excludeId: string,
    limit = 40,
  ): Promise<Array<{ id: string; description: string; status: string; createdAt: Date }>> {
    const since = new Date(this.clock.now().getTime() - 45 * 86_400_000);
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('ticket')
        .select(['id', 'description', 'status', 'created_at'])
        .where('building_id', '=', buildingId)
        .where('id', '<>', excludeId)
        .where('status', '<>', 'closed')
        .where('parent_ticket_id', 'is', null)
        // BR-753: an urgent or incident ticket never goes through AI, not even as a candidate.
        .where('incident_id', 'is', null)
        .where((eb) => eb.or([eb('priority', 'is', null), eb('priority', '<>', 'urgent')]))
        .where((eb) =>
          eb.or([eb('priority_selected', 'is', null), eb('priority_selected', '<>', 'urgent')]),
        )
        .where('created_at', '>=', since)
        .orderBy('created_at', 'desc')
        .limit(limit)
        .execute(),
    );
    return rows.map((r) => ({
      id: r.id,
      description: r.description,
      status: r.status,
      createdAt: r.created_at,
    }));
  }

  private async unitRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const unit = await this.tx.run((tx) => this.units.get(tx, id));
    return (
      unit && {
        type: 'apartment',
        id: unit.unitId,
        buildingId: unit.buildingId,
        unitId: unit.unitId,
      }
    );
  }

  /** Idempotency-Key (api-contract §5): a replay returns the ticket id of the first call. */
  private async claim(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    body: unknown,
  ): Promise<string | undefined> {
    if (req.idempotencyKey === undefined) return undefined;
    const claim = await this.idempotency.claim(tx, {
      key: req.idempotencyKey,
      userId: actor.userId,
      endpoint: normalizeEndpoint(req.method, req.url),
      requestHash: requestHash(body),
    });
    return claim.kind === 'replay' ? (claim.body as { id: string }).id : undefined;
  }

  private async finish(tx: TxContext, req: RequestInfo, status: number, id: string): Promise<void> {
    if (req.idempotencyKey !== undefined)
      await this.idempotency.complete(tx, req.idempotencyKey, status, { id });
  }

  private isOverdue(t: TicketRow): boolean {
    return (
      t.due_at !== null &&
      t.due_at.getTime() < this.clock.now().getTime() &&
      ['triaged', 'assigned', 'in_progress', 'reopened'].includes(t.status)
    );
  }

  private dto(_actor: Actor, t: TicketRow, files: string[] = []): TicketDto {
    return {
      id: t.id,
      building_id: t.building_id,
      unit_id: t.unit_id,
      location_text: t.location_text,
      description: t.description,
      category: t.category,
      priority_selected: t.priority_selected as Priority | null,
      priority: t.priority as Priority | null,
      scope: t.scope,
      status: t.status,
      parent_ticket_id: t.parent_ticket_id,
      external_party: t.external_party,
      due_at: iso(t.due_at),
      waiting_reason: t.waiting_reason,
      waiting_until: iso(t.waiting_until),
      confirm_deadline_at: iso(t.confirm_deadline_at),
      reopen_until: iso(t.reopen_until),
      closed_reason: t.closed_reason,
      rating: t.rating,
      rating_comment: t.rating_comment,
      handover_checked_at: iso(t.handover_checked_at),
      overdue: this.isOverdue(t),
      created_at: t.created_at.toISOString(),
      row_version: t.row_version,
      attachment_file_ids: files,
    };
  }

  private woDto(w: WorkOrderRow): WorkOrderDto {
    return {
      id: w.id,
      assignee_id: w.assignee_id,
      status: w.status,
      shift: w.shift,
      result: w.result,
      before_file_id: w.before_file_id,
      after_file_id: w.after_file_id,
      created_at: w.created_at.toISOString(),
    };
  }
}
