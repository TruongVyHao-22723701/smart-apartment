import { Inject, Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { type Actor, PolicyEnforcer, ResidencyReader } from '../../auth';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type DB,
  type TxContext,
} from '../../platform';
import { NotificationPort } from '../ntf';
import { UnitAreaReader } from '../res';
import { effectiveStatus } from './access-pass.service';
import {
  type RequestInfo,
  conflict,
  featureOff,
  hashToken,
  invalid,
  localInstant,
  lockUnitPasses,
  moveToken,
  notFound,
  residentWindows,
  inWindows,
  resolveResidency,
} from './qr.common';
import {
  type AccessPassDto,
  type ApproveMoveRequestDto,
  type CreateMoveRequestDto,
  DEFAULT_LIMIT,
  ID,
  type ListMoveRequestsQuery,
  type MoveRequestDto,
  type MoveRequestListDto,
  type MoveShift,
  type RejectMoveRequestDto,
} from './qr.dto';
import { idempotent } from './qr.idempotency';
import { QR_HASH_KEY } from './qr.module-tokens';
import { QrSettings } from './qr.settings';

/** `planned_date` is read as text (YYYY-MM-DD, no time zone shift), like the other date columns of the app. */
type MoveRow = Omit<Selectable<DB['move_request']>, 'end_date'> & {
  planned_text: string;
  end_text: string | null;
  gate_name: string | null;
};
const plannedText = (alias: string) =>
  sql<string>`to_char(${sql.ref(`${alias}.planned_date`)}, 'YYYY-MM-DD')`.as('planned_text');
const endText = (alias: string) =>
  sql<string | null>`to_char(${sql.ref(`${alias}.end_date`)}, 'YYYY-MM-DD')`.as('end_text');
type PassRow = Selectable<DB['access_pass']>;

const OWNER = 'move_request';
const iso = (d: Date | null) => (d === null ? null : d.toISOString());
const encodeCursor = (id: string) => Buffer.from(`m:${id}`).toString('base64url');
function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('m:') ? text.slice(2) : '';
  if (!ID.test(id)) {
    throw new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [
      { field: 'cursor', code: 'invalid' },
    ]);
  }
  return id;
}

/** First and last hour (local) of a shift: morning = start..noon, afternoon = noon..end, all day = start..end. */
function shiftHours(
  shift: MoveShift,
  h: { dayStartHour: number; noonHour: number; dayEndHour: number },
): [number, number] {
  if (shift === 'morning') return [h.dayStartHour, h.noonHour];
  if (shift === 'afternoon') return [h.noonHour, h.dayEndHour];
  return [h.dayStartHour, h.dayEndHour];
}

/**
 * Move / construction requests (FR-QR-05, BR-744). The resident asks for a date, shift and gate; the building's
 * Hành chính or BQL approves and the same transaction issues the pass, so a request that is not approved has no QR.
 * The pass code is derived from the request id with an HMAC (domain-separated, key = the app hash key): only its
 * SHA-256 is stored, and the resident can be shown the QR again while it lives. Staff and guards never get the code.
 */
@Injectable()
export class MoveRequestService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly residencies: ResidencyReader,
    private readonly units: UnitAreaReader,
    private readonly settings: QrSettings,
    private readonly clock: Clock,
    private readonly notify: NotificationPort,
    @Inject(QR_HASH_KEY) private readonly key: Buffer,
  ) {}

  // ---------------------------------------------------------------- create

  async create(
    actor: Actor,
    input: CreateMoveRequestDto,
    req: RequestInfo,
  ): Promise<MoveRequestDto> {
    await this.enforcer.authorizeAction(actor, 'move_request.create', req.requestId);
    const unit = await this.tx.run((tx) => this.units.get(tx, input.unit_id));
    if (!unit) throw notFound();
    await this.enforcer.authorize(
      actor,
      'move_request.create',
      { type: 'apartment', id: unit.unitId, buildingId: unit.buildingId, unitId: unit.unitId },
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(
        this.idempotency,
        tx,
        actor,
        req,
        input,
        201,
        () => this.createIn(tx, actor, input, unit, req),
        true,
      ),
    );
  }

  private async createIn(
    tx: TxContext,
    actor: Actor,
    input: CreateMoveRequestDto,
    unit: { unitId: string; buildingId: string },
    req: RequestInfo,
  ): Promise<MoveRequestDto> {
    const today = this.clock.today();
    if (!(await this.settings.enabled(tx, today, unit.buildingId))) throw featureOff();
    if (Number.isNaN(Date.parse(`${input.planned_date}T00:00:00Z`))) {
      throw invalid('planned_date', 'invalid_date');
    }
    if (input.planned_date < today) throw invalid('planned_date', 'in_the_past');
    if (input.gate_id !== undefined) await this.requireGate(tx, input.gate_id, unit.buildingId);
    const residencyId = await resolveResidency(
      this.residencies,
      today,
      actor,
      unit.unitId,
      input.residency_id,
    );
    const note = input.note === undefined || input.note === '' ? null : input.note;
    const text = (v: string | undefined) => (v === undefined || v === '' ? null : v);
    if (input.end_date !== undefined) {
      if (input.kind !== 'construction') throw invalid('end_date', 'only_for_construction');
      if (Number.isNaN(Date.parse(`${input.end_date}T00:00:00Z`))) {
        throw invalid('end_date', 'invalid_date');
      }
      const days = (Date.parse(input.end_date) - Date.parse(input.planned_date)) / 86_400_000;
      if (days < 0 || days > 60) throw invalid('end_date', 'out_of_range');
    }
    const row = await tx.db
      .insertInto('move_request')
      .values({
        residency_id: residencyId,
        created_at: this.clock.now(),
        unit_id: unit.unitId,
        building_id: unit.buildingId,
        kind: input.kind,
        planned_date: input.planned_date,
        shift: input.shift ?? 'all_day',
        gate_id: input.gate_id ?? null,
        note,
        contractor_name: text(input.contractor_name),
        contact_phone: text(input.contact_phone),
        people_count: input.people_count ?? null,
        cargo_plate: text(input.cargo_plate)?.toUpperCase() ?? null,
        items_note: text(input.items_note),
        end_date: text(input.end_date),
        rules_accepted: input.rules_accepted ?? null,
        status: 'pending',
      })
      .returning('id')
      .executeTakeFirstOrThrow()
      .then((r) => this.load(tx, r.id));
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'move_request.create',
      objectType: OWNER,
      objectId: row.id,
      buildingId: unit.buildingId,
      after: {
        unit_id: unit.unitId,
        kind: row.kind,
        planned_date: row.planned_text,
        shift: row.shift,
        gate_id: row.gate_id,
      },
      correlationId: req.requestId,
    });
    return this.dto(row, null, null, this.clock.now());
  }

  private async requireGate(tx: TxContext, gateId: string, buildingId: string): Promise<void> {
    const gate = await tx.db
      .selectFrom('gate')
      .select('id')
      .where('id', '=', gateId)
      .where('building_id', '=', buildingId)
      .where('active', '=', true)
      .executeTakeFirst();
    if (!gate) throw invalid('gate_id', 'unknown_gate');
  }

  // ---------------------------------------------------------------- approve

  /**
   * FR-QR-05: staff of the building approve a `pending` request and the pass is issued in the same transaction
   * (kind from the request, window = planned date and shift, gate from the request or the approver). Another
   * status ⇒ 409; a window that is already over ⇒ 422 `WINDOW_PASSED`. The per-unit lock orders this against the
   * `ResidencyEnded` sweep, which cancels pending requests.
   */
  async approve(
    actor: Actor,
    id: string,
    input: ApproveMoveRequestDto,
    req: RequestInfo,
  ): Promise<MoveRequestDto> {
    if (!ID.test(id)) throw notFound();
    await this.enforcer.authorizeAction(actor, 'move_request.approve', req.requestId);
    const found = await this.tx.run((tx) => this.load(tx, id));
    await this.enforcer.authorize(
      actor,
      'move_request.approve',
      { type: OWNER, id: found.id, buildingId: found.building_id, unitId: found.unit_id },
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id, ...input }, 200, () =>
        this.approveIn(tx, actor, id, input, req),
      ),
    );
  }

  private async approveIn(
    tx: TxContext,
    actor: Actor,
    id: string,
    input: ApproveMoveRequestDto,
    req: RequestInfo,
  ): Promise<MoveRequestDto> {
    const now = this.clock.now();
    const today = this.clock.today();
    const first = await this.load(tx, id);
    await lockUnitPasses(tx, first.unit_id);
    const locked = await tx.db
      .selectFrom('move_request as m')
      .selectAll('m')
      .select([plannedText('m'), endText('m')])
      .where('m.id', '=', id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (locked.status !== 'pending') {
      throw conflict('Yêu cầu không còn ở trạng thái chờ duyệt');
    }
    if (!(await this.settings.enabled(tx, today, locked.building_id))) throw featureOff();
    const cfg = await this.settings.move(tx, today, locked.building_id);
    const [startHour, endHour] = shiftHours(locked.shift as MoveShift, cfg);
    const validFrom = localInstant(locked.planned_text, startHour);
    const validUntil = localInstant(locked.end_text ?? locked.planned_text, endHour);
    if (validUntil.getTime() <= now.getTime()) {
      throw new AppError(
        422,
        'WINDOW_PASSED',
        'Ca đã qua, không thể duyệt',
        'Yêu cầu cư dân gửi lại với ngày khác',
      );
    }
    const gateId = input.gate_id ?? locked.gate_id;
    if (input.gate_id !== undefined) await this.requireGate(tx, input.gate_id, locked.building_id);
    const uses = input.uses ?? cfg.uses;
    const token = moveToken(this.key, id);
    const pass = await tx.db
      .insertInto('access_pass')
      .values({
        unit_id: locked.unit_id,
        building_id: locked.building_id,
        creator_residency_id: locked.residency_id,
        created_at: now,
        move_request_id: id,
        kind: locked.kind,
        token_hash: hashToken(token),
        guest_label: null,
        valid_from: validFrom,
        valid_until: validUntil,
        max_uses: uses,
        remaining_uses: uses,
        gate_id: gateId,
        status: 'active',
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await tx.db
      .updateTable('move_request')
      .set({ status: 'approved', decided_by: actor.userId, decided_at: now, gate_id: gateId })
      .where('id', '=', id)
      .execute();
    // Audit carries ids and statuses only (never the code).
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'move_request.approve',
      objectType: OWNER,
      objectId: id,
      buildingId: locked.building_id,
      before: { status: 'pending' },
      after: { status: 'approved', pass_id: pass.id, gate_id: gateId, max_uses: uses },
      correlationId: req.requestId,
    });
    // G2: tell the resident, generic text (D-022).
    await this.notify.notifyUser(tx, {
      residencyId: String(locked.residency_id),
      kind: 'move_request_decision',
      title: 'Đơn chuyển đồ/thi công đã được duyệt',
      body: 'Mở trang Mã ra vào để lấy mã QR cho ca đã đăng ký.',
      link: '/access-passes',
      actorUserId: actor.userId,
    });
    return this.dto(await this.load(tx, id), pass, null, now);
  }

  // ---------------------------------------------------------------- reject

  /**
   * QA-26: the other outcome of the same decision, so the same action (`move_request.approve`) and building scope
   * as `approve`. Only a `pending` request (else 409); the reason is required and kept apart from the resident's
   * `note`; no pass is issued. Allowed while the feature is off (nothing is created). Same per-unit lock as
   * `approve`, so only one of two concurrent decisions wins.
   */
  async reject(
    actor: Actor,
    id: string,
    input: RejectMoveRequestDto,
    req: RequestInfo,
  ): Promise<MoveRequestDto> {
    if (!ID.test(id)) throw notFound();
    await this.enforcer.authorizeAction(actor, 'move_request.approve', req.requestId);
    const found = await this.tx.run((tx) => this.load(tx, id));
    await this.enforcer.authorize(
      actor,
      'move_request.approve',
      { type: OWNER, id: found.id, buildingId: found.building_id, unitId: found.unit_id },
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id, ...input }, 200, () =>
        this.rejectIn(tx, actor, id, input.reason, req),
      ),
    );
  }

  private async rejectIn(
    tx: TxContext,
    actor: Actor,
    id: string,
    reason: string,
    req: RequestInfo,
  ): Promise<MoveRequestDto> {
    const now = this.clock.now();
    const first = await this.load(tx, id);
    await lockUnitPasses(tx, first.unit_id);
    const locked = await tx.db
      .selectFrom('move_request')
      .select(['status', 'building_id', 'residency_id'])
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (locked.status !== 'pending') {
      throw conflict('Yêu cầu không còn ở trạng thái chờ duyệt');
    }
    await tx.db
      .updateTable('move_request')
      .set({ status: 'rejected', decided_by: actor.userId, decided_at: now, reject_reason: reason })
      .where('id', '=', id)
      .execute();
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'move_request.reject',
      objectType: OWNER,
      objectId: id,
      buildingId: locked.building_id,
      before: { status: 'pending' },
      after: { status: 'rejected' },
      reason,
      correlationId: req.requestId,
    });
    await this.notify.notifyUser(tx, {
      residencyId: String(locked.residency_id),
      kind: 'move_request_decision',
      title: 'Đơn chuyển đồ/thi công bị từ chối',
      body: `Lý do: ${reason}`,
      link: '/access-passes',
      actorUserId: actor.userId,
    });
    return this.dto(await this.load(tx, id), null, null, now);
  }

  // ---------------------------------------------------------------- list

  /**
   * Staff (`move_request.approve`) see every request of their buildings. The guard (`move_request.read`) sees only
   * approved requests planned for today. A resident sees the requests of their own units, with the QR code while the
   * pass lives.
   */
  async list(
    actor: Actor,
    query: ListMoveRequestsQuery,
    requestId?: string,
  ): Promise<MoveRequestListDto> {
    const [staff, guard, own] = await Promise.all([
      this.enforcer.scopeFor(actor, 'move_request.approve'),
      this.enforcer.scopeFor(actor, 'move_request.read'),
      this.enforcer.scopeFor(actor, 'move_request.create'),
    ]);
    const staffAll = staff.kind === 'all';
    const staffIds = staff.kind === 'buildings' ? staff.ids : [];
    const guardAll = guard.kind === 'all';
    const guardIds = guard.kind === 'buildings' ? guard.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    const now = this.clock.now();
    const today = this.clock.today();
    const enabled = await this.tx.run((tx) => this.settings.enabled(tx, today));
    if (
      !staffAll &&
      !guardAll &&
      staffIds.length === 0 &&
      guardIds.length === 0 &&
      unitIds.length === 0
    ) {
      const resident = await this.enforcer.actsAsResident(actor);
      await this.enforcer.authorizeAction(
        actor,
        resident ? 'move_request.create' : 'move_request.approve',
        requestId,
      );
      return { enabled, items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const windows = await residentWindows(this.residencies, actor, unitIds);
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('move_request as m')
        .leftJoin('gate as g', 'g.id', 'm.gate_id')
        .selectAll('m')
        .select([plannedText('m'), endText('m'), 'g.name as gate_name'])
        .orderBy('m.id', 'desc')
        .limit(limit + 1);
      q = q.where((eb) =>
        eb.or([
          ...(staffAll ? [eb.val(true)] : []),
          ...(staffIds.length > 0 ? [eb('m.building_id', 'in', staffIds)] : []),
          ...(guardAll
            ? [
                eb.and([
                  eb('m.status', '=', 'approved'),
                  sql<boolean>`${today}::date BETWEEN m.planned_date AND COALESCE(m.end_date, m.planned_date)`,
                ]),
              ]
            : []),
          ...(guardIds.length > 0
            ? [
                eb.and([
                  eb('m.building_id', 'in', guardIds),
                  eb('m.status', '=', 'approved'),
                  sql<boolean>`${today}::date BETWEEN m.planned_date AND COALESCE(m.end_date, m.planned_date)`,
                ]),
              ]
            : []),
          ...windows.map((w) =>
            eb.and([
              eb('m.unit_id', '=', w.unitId),
              eb('m.created_at', '>=', w.from),
              ...(w.before === null ? [] : [eb('m.created_at', '<', w.before)]),
            ]),
          ),
        ]),
      );
      if (query.unit_id !== undefined) q = q.where('m.unit_id', '=', query.unit_id);
      if (query.building_id !== undefined) q = q.where('m.building_id', '=', query.building_id);
      if (query.status !== undefined) q = q.where('m.status', '=', query.status);
      if (after !== undefined) q = q.where('m.id', '<', after);
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      const passes =
        page.length === 0
          ? []
          : await tx.db
              .selectFrom('access_pass')
              .selectAll()
              .where(
                'move_request_id',
                'in',
                page.map((r) => r.id),
              )
              .execute();
      const byRequest = new Map(passes.map((p) => [String(p.move_request_id), p]));
      return {
        enabled,
        // QA38-01: the code follows the caller's own window, also for rows seen through a staff role.
        items: page.map((r) => {
          const mine = inWindows(windows, r.unit_id, r.created_at);
          return this.dto(r, byRequest.get(r.id) ?? null, mine ? this.key : null, now);
        }),
        next_cursor:
          rows.length > limit ? encodeCursor((page[page.length - 1] as MoveRow).id) : null,
      };
    });
  }

  // ---------------------------------------------------------------- helpers

  private async load(tx: TxContext, id: string): Promise<MoveRow> {
    const row = await tx.db
      .selectFrom('move_request as m')
      .leftJoin('gate as g', 'g.id', 'm.gate_id')
      .selectAll('m')
      .select([plannedText('m'), endText('m'), 'g.name as gate_name'])
      .where('m.id', '=', id)
      .executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  /** `tokenKey` is set only for a row of the caller's own residency window: the code is shown while the pass is active. */
  private dto(
    m: MoveRow,
    pass: PassRow | null,
    tokenKey: Buffer | null,
    now: Date,
  ): MoveRequestDto {
    const passDto: AccessPassDto | null =
      pass === null
        ? null
        : {
            id: pass.id,
            unit_id: pass.unit_id,
            building_id: pass.building_id,
            kind: pass.kind,
            guest_label: pass.guest_label,
            guest_count: pass.guest_count,
            guest_plate: pass.guest_plate,
            visit_purpose: pass.visit_purpose,
            valid_from: pass.valid_from.toISOString(),
            valid_until: pass.valid_until.toISOString(),
            max_uses: pass.max_uses,
            remaining_uses: pass.remaining_uses,
            gate_id: pass.gate_id,
            status: effectiveStatus(pass, now),
            revoked_at: iso(pass.revoked_at),
            revoke_reason: pass.revoke_reason,
          };
    return {
      id: m.id,
      unit_id: m.unit_id,
      building_id: m.building_id,
      kind: m.kind as MoveRequestDto['kind'],
      planned_date: m.planned_text,
      shift: m.shift as MoveShift,
      gate_id: m.gate_id,
      gate_name: m.gate_name,
      status: m.status as MoveRequestDto['status'],
      note: m.note,
      contractor_name: m.contractor_name,
      contact_phone: m.contact_phone,
      people_count: m.people_count,
      cargo_plate: m.cargo_plate,
      items_note: m.items_note,
      end_date: m.end_text,
      rules_accepted: m.rules_accepted,
      reject_reason: m.reject_reason,
      created_at: m.created_at.toISOString(),
      decided_at: iso(m.decided_at),
      pass: passDto,
      token:
        tokenKey !== null && passDto !== null && passDto.status === 'active'
          ? moveToken(tokenKey, m.id)
          : null,
    };
  }
}
