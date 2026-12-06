import { Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import {
  type Actor,
  PolicyEnforcer,
  PolicyPort,
  type Resource,
  type RoleCode,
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
import { PersonNameReader, ProjectReader } from '../res';
import {
  type AssignResponderDto,
  type CloseIncidentDto,
  type ConfirmerListDto,
  type DesignateConfirmerDto,
  type DowngradeDecisionDto,
  type DowngradeRequestDto,
  type ReopenIncidentDto,
  type EmergencyContactDto,
  type ManagementContactsDto,
  INCIDENT_DEFAULT_LIMIT,
  type IncidentDetailDto,
  type IncidentDto,
  type IncidentListDto,
  type IncidentLogDto,
  type IncidentStatus,
  type LinkTicketDto,
  type ListIncidentsQuery,
  type LogIncidentDto,
  type OpenIncidentDto,
} from './emg.dto';
import { type RequestInfo, badField, conflict, invalid, notFound } from './tkt.common';
import { ID } from './tkt.dto';

type IncidentRow = Selectable<DB['incident']>;
type LogRow = Selectable<DB['incident_log']>;

const OWNER = 'incident';
const iso = (d: Date | null) => (d === null ? null : d.toISOString());
const forbidden = () => new AppError(403, 'FORBIDDEN', 'Không có quyền thực hiện thao tác này');

/** Staff who may be a lead or a responder (the `incident.open` roles; FR-EMG-01). */
const STAFF_ROLES: readonly RoleCode[] = ['ADMIN_CSKH', 'BQL_HEAD', 'TECH', 'GUARD'];
/** Who may be designated to confirm recovery (the `incident.confirm_recovery` roles; D-061). */
const CONFIRMER_ROLES: readonly RoleCode[] = ['BQL_HEAD', 'TECH'];
/** Who gets an alert when an incident opens or a report arrives (AF-011). */
const ALERT_ROLES: readonly RoleCode[] = ['BQL_HEAD', 'ADMIN_CSKH'];

const OPEN_STATES: readonly IncidentStatus[] = [
  'open',
  'in_progress',
  'pending_downgrade',
  'recovered',
];
const WORKING_STATES: readonly IncidentStatus[] = ['open', 'in_progress'];
/** States in which the board may still choose or change who confirms recovery. */
const CONFIRMER_STATES: readonly string[] = [...WORKING_STATES, 'pending_downgrade'];

function assertConfirmerOpen(status: string): void {
  if (!CONFIRMER_STATES.includes(status)) {
    throw conflict('Không đổi được người xác nhận ở trạng thái này', `trạng thái ${status}`);
  }
}

export const CLEARANCE_KEY = 'incident.external_clearance_types';
export const CONTACT_KEY = 'emergency.contact_phone';
/** Placeholder until the board answers (D-077: PCCC, rescue, serious hazard); the key adds to it. */
export const FALLBACK_CLEARANCE_TYPES: readonly string[] = ['fire', 'rescue', 'serious_hazard'];
export const CONTACT_NOTICE =
  'Kênh khẩn chính là điện thoại trực, ngoài hệ thống. Ứng dụng chỉ ghi nhận và thông báo bổ sung, không bảo đảm mọi cư dân nhận được cảnh báo.';

const encodeCursor = (id: string) => Buffer.from(`i:${id}`).toString('base64url');
function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('i:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}

/**
 * EMG / incidents (FR-EMG-01…05; T08-S10-1). An emergency runs its own flow and never calls AI
 * (BR-711, SC-111). The opener names a lead at once. Only the lead, the responders and the board
 * write the log; only the person the board designated confirms recovery; only the board closes,
 * and never before recovery is confirmed (D-061, D-066). A type that needs an outside clearance
 * (D-077) cannot be closed or downgraded without the evidence file: the system records evidence,
 * it never concludes that the place is safe (BR-717). Log text is free text and may hold PII: it
 * never reaches audit or logs, and never an external service (D-022).
 */
@Injectable()
export class IncidentService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly policy: PolicyPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly attachments: AttachmentPort,
    private readonly staff: StaffDirectoryPort,
    private readonly config: ConfigReader,
    private readonly notify: NotificationPort,
    private readonly projects: ProjectReader,
    private readonly names: PersonNameReader,
    private readonly clock: Clock,
  ) {}

  // ------------------------------------------------------------------ open

  async open(actor: Actor, input: OpenIncidentDto, req: RequestInfo): Promise<IncidentDetailDto> {
    await this.enforcer.authorizeAction(actor, 'incident.open', req.requestId);
    if (!(await this.buildingExists(input.building_id))) throw notFound();
    const res = this.resource(input.building_id);
    await this.enforcer.authorize(actor, 'incident.open', res, req.requestId);
    const board = await this.allowed(actor, 'incident.assign', res);
    const reason = input.assign_reason?.trim();
    if (!board && input.lead_user_id !== actor.userId && !reason) {
      throw invalid('assign_reason', 'required');
    }
    const id = await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, input);
      if (replay !== undefined) return replay;
      const staffIds = await this.staff.userIdsWithRole(tx, STAFF_ROLES, input.building_id);
      if (!staffIds.includes(input.lead_user_id))
        throw invalid('lead_user_id', 'NOT_STAFF_OF_BUILDING');
      const now = this.clock.now();
      const types = await this.clearanceTypes(tx);
      const inserted = await tx.db
        .insertInto('incident')
        .values({
          building_id: input.building_id,
          incident_type: input.incident_type,
          location_text: input.location_text ?? null,
          lead_user_id: input.lead_user_id,
          status: 'open',
          opened_by: actor.userId,
          requires_external_clearance: types.includes(input.incident_type),
          opened_at: now,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx.db
        .insertInto('incident_responder')
        .values({
          incident_id: inserted.id,
          user_id: input.lead_user_id,
          assigned_by: actor.userId,
          assigned_reason: input.lead_user_id === actor.userId ? null : (reason ?? null),
          assigned_at: now,
        })
        .execute();
      if (input.first_step !== undefined) {
        await this.insertLog(tx, inserted.id, actor.userId, input.first_step, null, now, false);
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.open',
        objectType: OWNER,
        objectId: inserted.id,
        buildingId: input.building_id,
        after: {
          incident_type: input.incident_type,
          lead_user_id: input.lead_user_id,
          by_board: board,
        },
        reason: input.lead_user_id === actor.userId ? undefined : reason,
        correlationId: req.requestId,
      });
      await this.notify.raiseStaffAlert(tx, {
        kind: 'urgent_report',
        objectType: OWNER,
        objectId: inserted.id,
        buildingId: input.building_id,
        roles: ALERT_ROLES,
        slot: 'open',
      });
      await this.finish(tx, req, 201, inserted.id);
      return inserted.id;
    });
    return this.detail(actor, id);
  }

  // ------------------------------------------------------------------ read

  async list(
    actor: Actor,
    query: ListIncidentsQuery,
    requestId?: string,
  ): Promise<IncidentListDto> {
    const [staff, summary] = await Promise.all([
      this.enforcer.scopeFor(actor, 'incident.open'),
      this.enforcer.scopeFor(actor, 'incident_summary.read'),
    ]);
    const full = staff.kind === 'all' || (staff.kind === 'buildings' && staff.ids.length > 0);
    const sum = summary.kind === 'all' || (summary.kind === 'buildings' && summary.ids.length > 0);
    if (!full && !sum) {
      await this.enforcer.authorizeAction(actor, 'incident.open', requestId);
      return { items: [], next_cursor: null };
    }
    const scope = full ? staff : summary;
    const buildingIds = scope.kind === 'buildings' ? scope.ids : undefined;
    const limit = query.limit ?? INCIDENT_DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('incident as i')
        .selectAll('i')
        .orderBy('i.id', 'desc')
        .limit(limit + 1);
      if (buildingIds !== undefined) q = q.where('i.building_id', 'in', buildingIds);
      if (query.status !== undefined) q = q.where('i.status', '=', query.status);
      if (query.building_id !== undefined) q = q.where('i.building_id', '=', query.building_id);
      if (query.active === true) q = q.where('i.status', 'in', [...OPEN_STATES]);
      if (after !== undefined) q = q.where('i.id', '<', after);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((r) => this.dto(r, !full)),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<IncidentDetailDto> {
    const row = await this.ref(id);
    if (!row) throw notFound();
    const res = this.resource(row.building_id, row.id);
    if (await this.allowed(actor, 'incident.open', res)) return this.detail(actor, id);
    if (await this.allowed(actor, 'incident_summary.read', res))
      return this.detail(actor, id, true);
    await this.enforcer.authorize(actor, 'incident.open', res, requestId);
    throw notFound();
  }

  /** `GET /emergency-contact` (FR-EMG-04): the duty phone is configuration; the notice is fixed text. */
  async emergencyContact(buildingId?: string): Promise<EmergencyContactDto> {
    if (buildingId !== undefined && !ID.test(buildingId)) throw badField('building_id', 'invalid');
    const entry = await this.tx.run((tx) =>
      this.config.find(tx, CONTACT_KEY, this.clock.today(), buildingId ?? null),
    );
    return { phone: entry?.text ?? null, notice: CONTACT_NOTICE };
  }

  /** `GET /management-contacts` (G10): duty phone, office phone and hours; each is configuration with an effective date. */
  async managementContacts(buildingId?: string): Promise<ManagementContactsDto> {
    if (buildingId !== undefined && !ID.test(buildingId)) throw badField('building_id', 'invalid');
    return this.tx.run(async (tx) => {
      const today = this.clock.today();
      const text = async (key: string) =>
        (await this.config.find(tx, key, today, buildingId ?? null))?.text ?? null;
      return {
        hotline: await text(CONTACT_KEY),
        office_phone: await text('contact.office_phone'),
        office_hours: await text('contact.office_hours'),
        notice: CONTACT_NOTICE,
      };
    });
  }

  // ------------------------------------------------------------------- log

  /** `POST /incidents/{id}/log` (FR-EMG-02, FR-EMG-03). */
  async log(
    actor: Actor,
    id: string,
    input: LogIncidentDto,
    req: RequestInfo,
  ): Promise<IncidentLogDto> {
    const row = await this.requireRef(id);
    const res = this.resource(row.building_id, row.id);
    const board = await this.mayLog(actor, row, res, req.requestId);
    const notice = input.resident_notice;
    const notifyResidents = notice !== undefined;
    if (notifyResidents && !board) throw forbidden();
    const backfill = input.is_backfill === true;
    if (backfill !== (input.occurred_at !== undefined)) {
      throw invalid('occurred_at', backfill ? 'required' : 'only_for_backfill');
    }
    if (input.external_clearance === true && input.evidence_file_id === undefined) {
      throw invalid('evidence_file_id', 'required');
    }
    const logId = await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return replay;
      const inc = await this.load(tx, id, true);
      const now = this.clock.now();
      let actual = now;
      if (backfill) {
        actual = new Date(input.occurred_at as string);
        if (actual.getTime() > now.getTime()) throw invalid('occurred_at', 'in_future');
      } else if (!OPEN_STATES.includes(inc.status)) {
        throw conflict('Sự cố đã khép lại', `trạng thái ${inc.status}`);
      }
      if (input.evidence_file_id !== undefined) {
        await this.attachments.attach(tx, {
          ownerType: OWNER,
          ownerId: inc.id,
          callerId: actor.userId,
          purpose: 'incident_evidence',
          buildingId: inc.building_id,
          fileIds: [input.evidence_file_id],
          role: input.external_clearance === true ? 'clearance' : 'evidence',
        });
      }
      const row2 = await this.insertLog(
        tx,
        inc.id,
        actor.userId,
        input.step_text,
        input.evidence_file_id ?? null,
        actual,
        backfill,
        now,
      );
      const patch: Partial<IncidentRow> = {};
      if (input.external_clearance === true && inc.clearance_file_id !== null && !board) {
        throw conflict('Chỉ Trưởng/phó BQL thay được bằng chứng xác nhận đã có');
      }
      if (input.external_clearance === true && OPEN_STATES.includes(inc.status)) {
        patch.clearance_file_id = input.evidence_file_id as string;
      }
      if (inc.status === 'open') patch.status = 'in_progress';
      if (Object.keys(patch).length > 0) await this.update(tx, inc.id, patch);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.log',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        // step_text may hold personal data: ids and flags only.
        after: {
          log_id: row2.id,
          is_backfill: backfill,
          evidence: input.evidence_file_id !== undefined,
          clearance: input.external_clearance === true,
        },
        correlationId: req.requestId,
      });
      if (notifyResidents) {
        await this.notify.announce(tx, {
          kind: 'urgent',
          scope: noticeScope.building(inc.building_id),
          title: 'Thông báo sự cố khẩn',
          body: notice as string,
          createdBy: actor.userId,
        });
      }
      await this.finish(tx, req, 201, row2.id);
      return row2.id;
    });
    const out = await this.tx.run((tx) =>
      tx.db
        .selectFrom('incident_log')
        .selectAll()
        .where('id', '=', logId)
        .executeTakeFirstOrThrow(),
    );
    return this.logDto(out);
  }

  // ------------------------------------------------------------- assigning

  /**
   * `POST /incidents/{id}/responders`. The board assigns any staff of the building. The person who
   * opened the incident may assign only inside the building and only with a reason, while the board
   * is away; the row and the audit entry keep the reason (D-066).
   */
  async assign(
    actor: Actor,
    id: string,
    input: AssignResponderDto,
    req: RequestInfo,
  ): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    const res = this.resource(row.building_id, row.id);
    const board = await this.allowed(actor, 'incident.assign', res);
    const reason = input.reason?.trim();
    if (!board) {
      await this.enforcer.authorize(actor, 'incident.assign_when_bql_absent', res, req.requestId);
      if (row.opened_by !== actor.userId) throw forbidden();
      if (!reason) throw invalid('reason', 'required');
    }
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      if (!OPEN_STATES.includes(inc.status)) throw conflict('Sự cố đã khép lại');
      const staffIds = await this.staff.userIdsWithRole(tx, STAFF_ROLES, inc.building_id);
      if (!staffIds.includes(input.user_id)) throw invalid('user_id', 'NOT_STAFF_OF_BUILDING');
      const added = await tx.db
        .insertInto('incident_responder')
        .values({
          incident_id: inc.id,
          user_id: input.user_id,
          assigned_by: actor.userId,
          assigned_reason: reason ?? null,
          assigned_at: this.clock.now(),
        })
        .onConflict((oc) => oc.columns(['incident_id', 'user_id']).doNothing())
        .returning('id')
        .executeTakeFirst();
      if (added) {
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'incident.assign',
          objectType: OWNER,
          objectId: inc.id,
          buildingId: inc.building_id,
          after: { user_id: input.user_id, by_board: board },
          reason,
          correlationId: req.requestId,
        });
      }
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  /**
   * `GET /incidents/{id}/confirmers` (QA-13): the accounts `designateConfirmer` would accept,
   * with the full name only (D-022: it stays inside the system and is never written to audit or logs).
   */
  async confirmers(actor: Actor, id: string, requestId?: string): Promise<ConfirmerListDto> {
    const row = await this.requireRef(id);
    await this.enforcer.authorize(
      actor,
      'incident.designate_confirmer',
      this.resource(row.building_id, row.id),
      requestId,
    );
    const roles = [...new Set(actor.assignments.map((a) => a.role))];
    return this.tx.run(async (tx) => {
      const inc = await this.load(tx, id);
      assertConfirmerOpen(inc.status);
      const members = await this.staff.membersWithRole(tx, CONFIRMER_ROLES, inc.building_id);
      const names = await this.names.namesOf(
        tx,
        members.map((m) => m.personId),
      );
      return {
        items: members.map((m) => ({
          user_id: m.userId,
          full_name: presentPii(roles, 'full_name', names.get(m.personId)),
        })),
      };
    });
  }

  async designateConfirmer(
    actor: Actor,
    id: string,
    input: DesignateConfirmerDto,
    req: RequestInfo,
  ): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    await this.enforcer.authorize(
      actor,
      'incident.designate_confirmer',
      this.resource(row.building_id, row.id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      assertConfirmerOpen(inc.status);
      const ok = await this.staff.userIdsWithRole(tx, CONFIRMER_ROLES, inc.building_id);
      if (!ok.includes(input.user_id)) throw invalid('user_id', 'NOT_ELIGIBLE_CONFIRMER');
      await this.update(tx, inc.id, { recovery_confirmer_id: input.user_id });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.designate_confirmer',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        before: { recovery_confirmer_id: inc.recovery_confirmer_id },
        after: { recovery_confirmer_id: input.user_id },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  // -------------------------------------------------------------- recovery

  /** `POST /incidents/{id}/confirm-recovery`: only the person the board designated (D-061, D-066). */
  async confirmRecovery(actor: Actor, id: string, req: RequestInfo): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    await this.enforcer.authorize(
      actor,
      'incident.confirm_recovery',
      this.resource(row.building_id, row.id),
      req.requestId,
    );
    if (row.recovery_confirmer_id !== actor.userId) throw forbidden();
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      if (inc.recovery_confirmer_id !== actor.userId) throw forbidden();
      if (!WORKING_STATES.includes(inc.status)) {
        throw conflict('Chỉ xác nhận phục hồi khi sự cố đang xử lý', `trạng thái ${inc.status}`);
      }
      const now = this.clock.now();
      await this.update(tx, inc.id, {
        status: 'recovered',
        recovery_confirmed_by: actor.userId,
        recovery_confirmed_at: now,
      });
      await this.insertLog(tx, inc.id, actor.userId, 'Đã xác nhận phục hồi', null, now, false);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.confirm_recovery',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  /** `POST /incidents/{id}/close`: the board only, after recovery is confirmed (BR-712/713; D-077). */
  async close(
    actor: Actor,
    id: string,
    input: CloseIncidentDto,
    req: RequestInfo,
  ): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    await this.enforcer.authorize(
      actor,
      'incident.close',
      this.resource(row.building_id, row.id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      if (inc.status === 'recovered') {
        // fall through to the checks below
      } else if (WORKING_STATES.includes(inc.status)) {
        throw new AppError(
          409,
          'RECOVERY_NOT_CONFIRMED',
          'Chưa có xác nhận phục hồi',
          inc.recovery_confirmer_id === null
            ? 'Chưa chỉ định người xác nhận phục hồi'
            : 'Người được chỉ định chưa xác nhận phục hồi',
        );
      } else {
        throw conflict('Sự cố không đóng được ở trạng thái này', `trạng thái ${inc.status}`);
      }
      if (inc.recovery_confirmed_by === actor.userId) {
        throw new AppError(
          409,
          'CLOSER_MUST_DIFFER',
          'Người đóng phải khác người xác nhận phục hồi',
        );
      }
      this.requireClearance(inc, input.clearance_file_id);
      const now = this.clock.now();
      await this.update(tx, inc.id, { status: 'closed', closed_by: actor.userId, closed_at: now });
      await this.insertLog(tx, inc.id, actor.userId, 'Đã đóng hồ sơ sự cố', null, now, false);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.close',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  /** `POST /incidents/{id}/reopen`: the board takes back a recovery confirmed by mistake (RV-02). */
  async reopen(
    actor: Actor,
    id: string,
    input: ReopenIncidentDto,
    req: RequestInfo,
  ): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    await this.enforcer.authorize(
      actor,
      'incident.close',
      this.resource(row.building_id, row.id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      if (inc.status !== 'recovered') {
        throw conflict('Chỉ mở lại khi đã xác nhận phục hồi', `trạng thái ${inc.status}`);
      }
      await this.update(tx, inc.id, {
        status: 'in_progress',
        recovery_confirmed_by: null,
        recovery_confirmed_at: null,
      });
      await this.insertLog(
        tx,
        inc.id,
        actor.userId,
        `Mở lại xử lý: ${input.reason}`,
        null,
        this.clock.now(),
        false,
      );
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.reopen',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        reason: input.reason,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  // ----------------------------------------------------------------- links

  /** `POST /incidents/{id}/links` (FR-EMG-05): a ticket of the same building joins the file. */
  async link(
    actor: Actor,
    id: string,
    input: LinkTicketDto,
    req: RequestInfo,
  ): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    await this.mayLog(actor, row, this.resource(row.building_id, row.id), req.requestId);
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      if (!OPEN_STATES.includes(inc.status)) throw conflict('Sự cố đã khép lại');
      const t = await tx.db
        .selectFrom('ticket')
        .select(['id', 'building_id', 'incident_id'])
        .where('id', '=', input.ticket_id)
        .forUpdate()
        .executeTakeFirst();
      if (!t || t.building_id !== inc.building_id) throw notFound();
      if (t.incident_id === inc.id) {
        await this.finish(tx, req, 200, inc.id);
        return;
      }
      if (t.incident_id !== null) {
        throw conflict('Ticket đã thuộc một hồ sơ sự cố khác');
      }
      await tx.db
        .updateTable('ticket')
        .set({ incident_id: inc.id })
        .where('id', '=', t.id)
        .execute();
      await this.insertLog(
        tx,
        inc.id,
        actor.userId,
        `Liên kết ticket #${t.id}`,
        null,
        this.clock.now(),
        false,
      );
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.link',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        after: { ticket_id: t.id },
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  // ------------------------------------------------------------- downgrade

  /** `POST /incidents/{id}/downgrade-request` (FR-EMG-05, EX-712): Hành chính or the board asks. */
  async requestDowngrade(
    actor: Actor,
    id: string,
    input: DowngradeRequestDto,
    req: RequestInfo,
  ): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    await this.enforcer.authorize(
      actor,
      'incident.downgrade_request',
      this.resource(row.building_id, row.id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      if (!WORKING_STATES.includes(inc.status)) {
        throw conflict('Chỉ đề nghị hạ mức khi sự cố đang xử lý', `trạng thái ${inc.status}`);
      }
      const now = this.clock.now();
      await this.update(tx, inc.id, {
        status: 'pending_downgrade',
        downgrade_requested_by: actor.userId,
        downgrade_reason: input.reason,
      });
      await this.insertLog(
        tx,
        inc.id,
        actor.userId,
        `Đề nghị hạ mức: ${input.reason}`,
        null,
        now,
        false,
      );
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.downgrade_request',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        reason: input.reason,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  /**
   * `POST /incidents/{id}/downgrade` (FR-EMG-05): the board decides. Approving opens a ticket and
   * keeps the incident, its log and its links; a type that needs an outside clearance is refused
   * until the evidence is on file (D-066). Rejecting returns the incident to work.
   */
  async decideDowngrade(
    actor: Actor,
    id: string,
    input: DowngradeDecisionDto,
    req: RequestInfo,
  ): Promise<IncidentDetailDto> {
    const row = await this.requireRef(id);
    await this.enforcer.authorize(
      actor,
      'incident.downgrade_decide',
      this.resource(row.building_id, row.id),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await this.claim(tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const inc = await this.load(tx, id, true);
      if (inc.status !== 'pending_downgrade') {
        throw conflict('Chưa có đề nghị hạ mức đang chờ', `trạng thái ${inc.status}`);
      }
      // The requester may withdraw (reject) their own request, but never approve it (Q1, D-126).
      if (input.decision === 'approve' && inc.downgrade_requested_by === actor.userId) {
        throw new AppError(409, 'SAME_PERSON', 'Người quyết định phải khác người đề nghị hạ mức');
      }
      const now = this.clock.now();
      if (input.decision === 'approve') {
        this.requireClearance(inc, input.clearance_file_id);
        const ticket = await tx.db
          .insertInto('ticket')
          .values({
            building_id: inc.building_id,
            location_text: inc.location_text,
            entered_by: actor.userId,
            description:
              `Hạ mức từ hồ sơ sự cố #${inc.id} (${inc.incident_type}): ${inc.downgrade_reason ?? ''}`.trim(),
            status: 'new',
            incident_id: inc.id,
            created_by: actor.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await tx.db
          .insertInto('ticket_status_history')
          .values({
            ticket_id: ticket.id,
            from_status: null,
            to_status: 'new',
            actor_id: actor.userId,
            reason: 'downgraded_incident',
          })
          .execute();
        await this.update(tx, inc.id, {
          status: 'downgraded',
          ticket_id: ticket.id,
          downgraded_by: actor.userId,
        });
        await this.insertLog(
          tx,
          inc.id,
          actor.userId,
          `Đã hạ mức thành ticket #${ticket.id}: ${input.reason}`,
          null,
          now,
          false,
        );
      } else {
        await this.update(tx, inc.id, {
          status: 'in_progress',
          downgrade_requested_by: null,
          downgrade_reason: null,
        });
        await this.insertLog(
          tx,
          inc.id,
          actor.userId,
          `Từ chối hạ mức (đề nghị: ${inc.downgrade_reason ?? ''}): ${input.reason}`,
          null,
          now,
          false,
        );
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'incident.downgrade',
        objectType: OWNER,
        objectId: inc.id,
        buildingId: inc.building_id,
        after: { decision: input.decision },
        reason: input.reason,
        correlationId: req.requestId,
      });
      await this.finish(tx, req, 200, inc.id);
    });
    return this.detail(actor, id);
  }

  // --------------------------------------------------------------- helpers

  /** A type that needs an outside clearance stays open without the evidence file (D-077). */
  private requireClearance(inc: IncidentRow, seen?: string): void {
    if (!inc.requires_external_clearance) return;
    if (inc.clearance_file_id !== null && seen !== inc.clearance_file_id) {
      throw new AppError(
        409,
        'CLEARANCE_MISMATCH',
        'Bằng chứng xác nhận đã thay đổi hoặc chưa được xem',
        'Gửi clearance_file_id của bằng chứng đã xem xét.',
      );
    }
    if (inc.clearance_file_id === null) {
      throw new AppError(
        409,
        'CLEARANCE_EVIDENCE_REQUIRED',
        'Thiếu bằng chứng xác nhận an toàn của bên ngoài',
        'Loại sự cố này cần xác nhận bên ngoài (ví dụ PCCC, cứu nạn); hệ thống chỉ ghi nhận bằng chứng.',
      );
    }
  }

  /** The board writes any log; a responder only on an incident assigned to them (D-066). Returns "board". */
  private async mayLog(
    actor: Actor,
    row: IncidentRow,
    res: Resource,
    requestId?: string,
  ): Promise<boolean> {
    if (await this.allowed(actor, 'incident.log', res)) return true;
    await this.enforcer.authorize(actor, 'incident.log_assigned', res, requestId);
    const mine = await this.tx.run((tx) =>
      tx.db
        .selectFrom('incident_responder')
        .select('id')
        .where('incident_id', '=', row.id)
        .where('user_id', '=', actor.userId)
        .executeTakeFirst(),
    );
    if (!mine) throw forbidden();
    return false;
  }

  private async allowed(actor: Actor, action: string, res: Resource): Promise<boolean> {
    return (await this.policy.decide(actor, action, res)).effect === 'allow';
  }

  private resource(buildingId: string, id?: string): Resource {
    return { type: 'incident', ...(id === undefined ? {} : { id }), buildingId };
  }

  private async buildingExists(id: string): Promise<boolean> {
    if (!ID.test(id)) return false;
    return (await this.tx.run((tx) => this.projects.projectOfBuilding(tx, id))) !== undefined;
  }

  private async clearanceTypes(tx: TxContext): Promise<readonly string[]> {
    // The key is project-level (scope_level 'project'): never read a building override.
    const entry = await this.config.find(tx, CLEARANCE_KEY, this.clock.today(), null);
    // The configured list adds to the three types D-061 names; it cannot remove them.
    const configured = (entry?.text ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '');
    return [...new Set([...FALLBACK_CLEARANCE_TYPES, ...configured])];
  }

  private async insertLog(
    tx: TxContext,
    incidentId: string,
    actorId: string,
    text: string,
    evidenceFileId: string | null,
    actualAt: Date,
    backfill: boolean,
    recordedAt: Date = actualAt,
  ): Promise<LogRow> {
    return tx.db
      .insertInto('incident_log')
      .values({
        incident_id: incidentId,
        step_text: text,
        evidence_file_id: evidenceFileId,
        actor_id: actorId,
        actual_at: actualAt,
        recorded_at: recordedAt,
        is_backfill: backfill,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  private async update(
    tx: TxContext,
    id: string,
    patch: Partial<Selectable<DB['incident']>>,
  ): Promise<void> {
    await tx.db.updateTable('incident').set(patch).where('id', '=', id).execute();
  }

  private async ref(id: string): Promise<IncidentRow | undefined> {
    if (!ID.test(id)) return undefined;
    return this.tx.run((tx) =>
      tx.db.selectFrom('incident').selectAll().where('id', '=', id).executeTakeFirst(),
    );
  }

  private async requireRef(id: string): Promise<IncidentRow> {
    const row = await this.ref(id);
    if (!row) throw notFound();
    return row;
  }

  private async load(tx: TxContext, id: string, lock = false): Promise<IncidentRow> {
    let q = tx.db.selectFrom('incident').selectAll().where('id', '=', id);
    if (lock) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private async detail(actor: Actor, id: string, summaryOnly = false): Promise<IncidentDetailDto> {
    void actor;
    return this.tx.run(async (tx) => {
      const inc = await this.load(tx, id);
      const [responders, logs, tickets] = summaryOnly
        ? [[], [], []]
        : await Promise.all([
            tx.db
              .selectFrom('incident_responder')
              .selectAll()
              .where('incident_id', '=', id)
              .orderBy('id')
              .execute(),
            tx.db
              .selectFrom('incident_log')
              .selectAll()
              .where('incident_id', '=', id)
              .orderBy('actual_at')
              .orderBy('id')
              .execute(),
            tx.db
              .selectFrom('ticket')
              .select('id')
              .where('incident_id', '=', id)
              .orderBy('id')
              .execute(),
          ]);
      const setLog =
        inc.clearance_file_id === null || summaryOnly
          ? undefined
          : [...logs].reverse().find((l) => l.evidence_file_id === inc.clearance_file_id);
      return {
        ...this.dto(inc, summaryOnly),
        clearance_set_by: setLog?.actor_id ?? null,
        clearance_set_at: setLog === undefined ? null : setLog.recorded_at.toISOString(),
        responders: responders.map((r) => ({
          user_id: r.user_id,
          assigned_by: r.assigned_by,
          assigned_reason: r.assigned_reason,
          assigned_at: r.assigned_at.toISOString(),
        })),
        log: logs.map((l) => this.logDto(l)),
        linked_ticket_ids: tickets.map((t) => t.id),
      };
    });
  }

  /** BQT sees the summary only: no free text, no names (`incident_summary.read`). */
  private dto(i: IncidentRow, summaryOnly = false): IncidentDto {
    return {
      id: i.id,
      building_id: i.building_id,
      incident_type: i.incident_type,
      location_text: summaryOnly ? null : i.location_text,
      lead_user_id: summaryOnly ? null : i.lead_user_id,
      status: i.status,
      ticket_id: i.ticket_id,
      opened_by: summaryOnly ? null : i.opened_by,
      recovery_confirmer_id: summaryOnly ? null : i.recovery_confirmer_id,
      requires_external_clearance: i.requires_external_clearance,
      clearance_file_id: summaryOnly ? null : i.clearance_file_id,
      downgrade_requested_by: summaryOnly ? null : i.downgrade_requested_by,
      downgrade_reason: summaryOnly ? null : i.downgrade_reason,
      recovery_confirmed_by: summaryOnly ? null : i.recovery_confirmed_by,
      recovery_confirmed_at: iso(i.recovery_confirmed_at),
      opened_at: i.opened_at.toISOString(),
      closed_at: iso(i.closed_at),
    };
  }

  private logDto(l: LogRow): IncidentLogDto {
    return {
      id: l.id,
      step_text: l.step_text,
      evidence_file_id: l.evidence_file_id,
      actor_id: l.actor_id,
      actual_at: l.actual_at.toISOString(),
      recorded_at: l.recorded_at.toISOString(),
      is_backfill: l.is_backfill,
    };
  }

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
}
