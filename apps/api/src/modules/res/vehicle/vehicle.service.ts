import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import {
  type Actor,
  PolicyEnforcer,
  type Resource,
  type RoleCode,
  presentPii,
} from '../../../auth';
import {
  ApprovalPort,
  AppError,
  AuditService,
  Clock,
  EventBus,
  IdempotencyService,
  SeparationOfDutiesError,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../../platform';
import { VehicleCountReader, VehicleLimitSource } from './vehicle-count.reader';
import {
  type RequestInfo,
  badField,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  invalid,
  isRealDate,
  normalizePlate,
  notFound,
  pgCode,
  plateNormSql,
} from './vehicle.common';
import {
  type CardStatus,
  type CreateVehicleDto,
  DEFAULT_LIMIT,
  type EndVehicleDto,
  ID,
  type ListVehiclesQuery,
  type VehicleCountsDto,
  type VehicleDto,
  type VehicleListDto,
  type VehicleStatus,
  type VehicleType,
} from './vehicle.dto';

/** Step 1 of a vehicle approval: Hành chính (FR-RES-14 hands duplicate plates to them); BQL head may decide it too. */
const APPROVER_ROLE = 'ADMIN_CSKH';
const SUBJECT = 'vehicle';

interface Row {
  id: string;
  residency_id: string;
  unit_id: string;
  unit_code: string;
  building_id: string;
  vehicle_type: string;
  plate_no: string;
  brand: string | null;
  color: string | null;
  status: VehicleStatus;
  valid_from: string;
  valid_to: string | null;
  warning_note: string | null;
  created_by: string;
  created_at: Date;
}

interface CardRow {
  id: string;
  vehicle_id: string | null;
  card_no: string;
  status: CardStatus;
}

/** Who may see what of a row: staff of the building, the unit's own residents, or the guard's lookup. */
type Audience = 'full' | 'self' | 'lookup';

/**
 * RES / vehicle (FR-RES-11, 13, 14, 15; T08-S03-1). A resident registers a vehicle on a unit where they
 * hold an effective relation (the server derives the relation, never trusts one from the body); it stays
 * `pending` until Hành chính or the BQL head approves (a one-step `approval_request`; the maker never
 * decides their own request). A duplicate plate or too many vehicles only warns (FR-RES-14). The guard
 * looks vehicles up read-only with the minimal fields (FR-RES-15); the plate is hidden from roles that
 * may not see it (FR-AUTH-06, `presentPii`).
 */
@Injectable()
export class VehicleService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly approvals: ApprovalPort,
    private readonly counts: VehicleCountReader,
    private readonly limits: VehicleLimitSource,
    private readonly clock: Clock,
    private readonly events: EventBus,
  ) {}

  async list(actor: Actor, query: ListVehiclesQuery, requestId?: string): Promise<VehicleListDto> {
    const [staff, own, lookup] = await Promise.all([
      this.enforcer.scopeFor(actor, 'vehicle.read'),
      this.enforcer.scopeFor(actor, 'vehicle.read_own'),
      this.enforcer.scopeFor(actor, 'vehicle.lookup'),
    ]);
    const staffAll = staff.kind === 'all';
    const staffIds = staff.kind === 'buildings' ? staff.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    const lookupAll = lookup.kind === 'all';
    const lookupIds = lookup.kind === 'buildings' ? lookup.ids : [];
    if (
      !staffAll &&
      staffIds.length === 0 &&
      unitIds.length === 0 &&
      !lookupAll &&
      lookupIds.length === 0
    ) {
      const roles = actor.assignments.map((a) => a.role);
      const action = (await this.enforcer.actsAsResident(actor))
        ? 'vehicle.read_own'
        : roles.includes('GUARD')
          ? 'vehicle.lookup'
          : 'vehicle.read';
      await this.enforcer.authorizeAction(actor, action, requestId);
      return { items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const plate = query.plate === undefined ? '' : normalizePlate(query.plate);
    const rows = await this.tx.run(async (tx) => {
      let q = selectVehicle(tx.db)
        .orderBy('v.id')
        .limit(limit + 1);
      q = q.where((eb) =>
        eb.or([
          ...(staffAll ? [eb.val(true)] : []),
          ...(staffIds.length > 0 ? [eb('v.building_id', 'in', staffIds)] : []),
          ...(unitIds.length > 0 ? [eb('v.unit_id', 'in', unitIds)] : []),
          // The guard only looks up vehicles in use.
          ...(lookupAll ? [eb('v.status', '=', 'active')] : []),
          ...(lookupIds.length > 0
            ? [eb.and([eb('v.building_id', 'in', lookupIds), eb('v.status', '=', 'active')])]
            : []),
        ]),
      );
      if (query.unit_id !== undefined) q = q.where('v.unit_id', '=', query.unit_id);
      if (query.status !== undefined) q = q.where('v.status', '=', query.status);
      if (plate !== '') q = q.where(sql<boolean>`${plateNormSql} like ${`%${plate}%`}`);
      if (after !== undefined) q = q.where('v.id', '>', after);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const cards = await this.cardsOf(page.map((r) => r.id));
    const last = page.at(-1);
    return {
      items: page.map((r) => {
        const staffRow = staffAll || staffIds.includes(r.building_id);
        const mode: Audience = staffRow ? 'full' : unitIds.includes(r.unit_id) ? 'self' : 'lookup';
        return this.view(actor, r, cards.get(r.id) ?? [], mode);
      }),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async register(actor: Actor, input: CreateVehicleDto, req: RequestInfo): Promise<VehicleDto> {
    if (input.valid_from !== undefined && !isRealDate(input.valid_from)) {
      throw badField('valid_from', 'invalid');
    }
    // Policy decides on the stored unit (NT-B5): a unit outside the caller's own and a missing one are the same 404.
    const unit = await this.enforcer.authorizeObject(
      actor,
      'vehicle.register',
      () => this.unitRef(input.unit_id),
      req.requestId,
    );
    const plateNo = input.plate_no.trim().toUpperCase();
    try {
      const row = await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash({ ...input, plate_no: plateNo }),
          });
          if (claim.kind === 'replay') return this.load(tx, (claim.body as { id: string }).id);
        }
        const today = this.clock.today();
        const residency = await this.effectiveResidency(tx, actor, input, today);
        const validFrom = input.valid_from ?? today;
        if (validFrom < residency.valid_from) throw invalid('valid_from', 'BEFORE_RESIDENCY');
        // Serialises concurrent registrations on one unit, so the limit count below is exact.
        await tx.db
          .selectFrom('unit')
          .select('id')
          .where('id', '=', input.unit_id)
          .forUpdate()
          .execute();
        const warnings = await this.warnings(tx, {
          unitId: input.unit_id,
          buildingId: unit.buildingId as string,
          plate: plateNo,
          today,
        });
        const inserted = await tx.db
          .insertInto('vehicle')
          .values({
            residency_id: residency.id,
            unit_id: input.unit_id,
            building_id: unit.buildingId as string,
            vehicle_type: input.vehicle_type,
            plate_no: plateNo,
            brand: input.brand || null,
            color: input.color || null,
            status: 'pending',
            valid_from: validFrom,
            warning_note: warnings.length > 0 ? warnings.join(' ') : null,
            created_by: actor.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.approvals.create(tx, {
          subjectType: SUBJECT,
          subjectId: inserted.id,
          buildingId: unit.buildingId as string,
          stepRole: APPROVER_ROLE,
          requestedBy: actor.userId,
        });
        const created = await this.load(tx, inserted.id);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'vehicle.register',
          objectType: 'vehicle',
          objectId: created.id,
          buildingId: created.building_id,
          // The plate is personal data (FR-AUTH-06): it is never written to the audit trail.
          after: {
            unit_id: created.unit_id,
            vehicle_type: created.vehicle_type,
            status: created.status,
            valid_from: created.valid_from,
            warned: warnings.length > 0,
          },
          correlationId: req.requestId,
        });
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: created.id });
        }
        return created;
      });
      return this.view(actor, row, [], 'self');
    } catch (err) {
      throw this.mapDbError(err);
    }
  }

  approve(actor: Actor, id: string, req: RequestInfo): Promise<VehicleDto> {
    return this.decide(actor, id, 'approved', undefined, req);
  }

  /**
   * `POST /vehicles/{id}/end` (api §8.2, action `vehicle.approve`): stops an active vehicle (from the date
   * given, never later than today) or, for one still pending, refuses it with a reason (`rejected`).
   */
  async end(actor: Actor, id: string, input: EndVehicleDto, req: RequestInfo): Promise<VehicleDto> {
    if (input.valid_to !== undefined && !isRealDate(input.valid_to)) {
      throw badField('valid_to', 'invalid');
    }
    const ref = await this.enforcer.authorizeObject(
      actor,
      'vehicle.approve',
      () => this.vehicleRef(id),
      req.requestId,
    );
    const reason = input.reason?.trim() || undefined;
    const row = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ valid_to: input.valid_to ?? null, reason: reason ?? null }),
        });
        if (claim.kind === 'replay') return this.load(tx, (claim.body as { id: string }).id);
      }
      const before = await this.load(tx, id, true);
      if (before.status === 'pending') return this.reject(tx, actor, ref, before, reason, req);
      if (before.status !== 'active') {
        throw conflict('Chỉ xe đang hiệu lực mới ngừng được', `trạng thái ${before.status}`);
      }
      const today = this.clock.today();
      const validTo = input.valid_to ?? today;
      if (validTo < before.valid_from) throw invalid('valid_to', 'BEFORE_VALID_FROM');
      if (validTo > today) throw invalid('valid_to', 'IN_THE_FUTURE');
      await tx.db
        .updateTable('vehicle')
        .set({ status: 'ended', valid_to: validTo })
        .where('id', '=', id)
        .execute();
      // A vehicle card has no use once its vehicle stops (FR-RES-12: status only, no device call).
      await tx.db
        .updateTable('card')
        .set({ status: 'expired' })
        .where('vehicle_id', '=', id)
        .where('status', '=', 'issued')
        .execute();
      const after = await this.load(tx, id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'vehicle.end',
        objectType: 'vehicle',
        objectId: id,
        buildingId: after.building_id,
        before: { status: before.status, valid_to: before.valid_to },
        after: { status: after.status, valid_to: after.valid_to },
        reason,
        correlationId: req.requestId,
      });
      await this.publishDecided(tx, actor, after, 'ended', reason);
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return after;
    });
    return this.view(actor, row, await this.cardsFor(row.id), 'full');
  }

  /** G1: the resident who owns the vehicle is told in the same transaction (NTF subscribes). */
  private async publishDecided(
    tx: TxContext,
    actor: Actor,
    row: Row,
    status: 'approved' | 'rejected' | 'ended',
    reason?: string,
  ): Promise<void> {
    await this.events.publish(tx, 'VehicleDecided', {
      vehicleId: row.id,
      residencyId: row.residency_id,
      status,
      actorUserId: actor.userId,
      reason,
    });
  }

  /** `GET /units/{id}/vehicle-counts`: vehicles by type at a cutoff date (FR-RES-13); no plates. */
  async countsFor(
    actor: Actor,
    unitId: string,
    cutoff: string | undefined,
    requestId?: string,
  ): Promise<VehicleCountsDto> {
    if (cutoff !== undefined && !isRealDate(cutoff)) throw badField('cutoff', 'invalid');
    await this.enforcer.authorizeObject(
      actor,
      'vehicle.read',
      () => this.unitRef(unitId),
      requestId,
    );
    const day = cutoff ?? this.clock.today();
    const counts = await this.tx.run((tx) => this.counts.countByType(tx, unitId, day));
    return { unit_id: unitId, cutoff: day, counts };
  }

  private async decide(
    actor: Actor,
    id: string,
    decision: 'approved' | 'rejected',
    reason: string | undefined,
    req: RequestInfo,
  ): Promise<VehicleDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'vehicle.approve',
      () => this.vehicleRef(id),
      req.requestId,
    );
    const row = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ decision, reason: reason ?? null }),
        });
        if (claim.kind === 'replay') return this.load(tx, (claim.body as { id: string }).id);
      }
      const before = await this.load(tx, id, true);
      if (before.status !== 'pending') {
        throw conflict('Xe không ở trạng thái chờ duyệt', `trạng thái ${before.status}`);
      }
      if (before.created_by === actor.userId) throw new SeparationOfDutiesError();
      const result = await this.decideStep(tx, actor, ref, id, 'approved', undefined);
      if (result.chainApproved) {
        await tx.db.updateTable('vehicle').set({ status: 'active' }).where('id', '=', id).execute();
      }
      const after = await this.load(tx, id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'vehicle.approve',
        objectType: 'vehicle',
        objectId: id,
        buildingId: after.building_id,
        before: { status: before.status },
        after: { status: after.status },
        correlationId: req.requestId,
      });
      if (after.status === 'active') await this.publishDecided(tx, actor, after, 'approved');
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return after;
    });
    return this.view(actor, row, await this.cardsFor(row.id), 'full');
  }

  /** Refuses a pending vehicle in the caller's transaction; `before` is locked and `pending`. */
  private async reject(
    tx: TxContext,
    actor: Actor,
    ref: Resource,
    before: Row,
    reason: string | undefined,
    req: RequestInfo,
  ): Promise<Row> {
    if (!reason) {
      throw new AppError(422, 'REASON_REQUIRED', 'Cần nhập lý do từ chối', undefined, [
        { field: 'reason', code: 'REQUIRED' },
      ]);
    }
    if (before.created_by === actor.userId) throw new SeparationOfDutiesError();
    await this.decideStep(tx, actor, ref, before.id, 'rejected', reason);
    await tx.db
      .updateTable('vehicle')
      .set({ status: 'rejected' })
      .where('id', '=', before.id)
      .execute();
    const after = await this.load(tx, before.id);
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'vehicle.reject',
      objectType: 'vehicle',
      objectId: before.id,
      buildingId: after.building_id,
      before: { status: before.status },
      after: { status: after.status },
      reason,
      correlationId: req.requestId,
    });
    await this.publishDecided(tx, actor, after, 'rejected', reason);
    if (req.idempotencyKey !== undefined) {
      await this.idempotency.complete(tx, req.idempotencyKey, 200, { id: before.id });
    }
    return after;
  }

  private async decideStep(
    tx: TxContext,
    actor: Actor,
    ref: Resource,
    vehicleId: string,
    decision: 'approved' | 'rejected',
    reason: string | undefined,
  ) {
    const pending = (
      await this.approvals.listForSubject(tx, { subjectType: SUBJECT, subjectId: vehicleId })
    )
      .filter((a) => a.status === 'pending')
      .sort((a, b) => a.step - b.step)[0];
    if (!pending) throw conflict('Xe không có yêu cầu duyệt đang chờ');
    // Policy already accepted `vehicle.approve` here (Hành chính or the BQL head): either may decide step 1.
    const roles: string[] = actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === ref.buildingId)
      .map((a) => a.role as string);
    if (!roles.includes(APPROVER_ROLE)) roles.push(APPROVER_ROLE);
    return this.approvals.decide(tx, {
      approvalId: pending.id,
      decision,
      actor: { userId: actor.userId, roles },
      reason,
    });
  }

  /** The caller's effective relation on the unit today; none ⇒ 404, several without a hint ⇒ 422. */
  private async effectiveResidency(
    tx: TxContext,
    actor: Actor,
    input: CreateVehicleDto,
    today: string,
  ): Promise<{ id: string; valid_from: string }> {
    if (actor.personId === undefined || !ID.test(actor.personId)) throw notFound();
    const rows = await tx.db
      .selectFrom('residency')
      .select(['id', dateText('valid_from').as('valid_from')])
      .where('person_id', '=', actor.personId)
      .where('unit_id', '=', input.unit_id)
      .where('status', '=', 'active')
      .where('valid_from', '<=', today as unknown as Date)
      .where((eb) =>
        eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', today as unknown as Date)]),
      )
      .orderBy('id')
      .execute();
    if (input.residency_id !== undefined) {
      const hit = rows.find((r) => r.id === input.residency_id);
      if (!hit) throw notFound();
      return hit;
    }
    if (rows.length === 0) throw notFound();
    if (rows.length > 1) {
      throw new AppError(
        422,
        'RESIDENCY_AMBIGUOUS',
        'Có nhiều quan hệ cư trú hiệu lực ở căn này',
        undefined,
        [{ field: 'residency_id', code: 'REQUIRED' }],
      );
    }
    const only = rows[0];
    if (!only) throw notFound();
    return only;
  }

  /** FR-RES-14: a plate already registered, or too many vehicles on the unit. Warn only, never block. */
  private async warnings(
    tx: TxContext,
    p: { unitId: string; buildingId: string; plate: string; today: string },
  ): Promise<string[]> {
    const out: string[] = [];
    const same = await tx.db
      .selectFrom('vehicle')
      .select(['unit_id'])
      .where(sql<boolean>`${plateNormSql} = ${normalizePlate(p.plate)}`)
      .where('status', 'in', ['pending', 'active'])
      .execute();
    if (same.some((r) => r.unit_id !== p.unitId)) {
      out.push('Biển số đã được đăng ký ở căn khác: Hành chính cần xác minh.');
    }
    if (same.some((r) => r.unit_id === p.unitId)) {
      out.push('Biển số đã được đăng ký ở căn này.');
    }
    const max = await this.limits.maxPerUnit(tx, p.buildingId, p.today);
    if (max !== null) {
      const row = await tx.db
        .selectFrom('vehicle')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('unit_id', '=', p.unitId)
        .where('status', 'in', ['pending', 'active'])
        .executeTakeFirstOrThrow();
      if (Number(row.n) + 1 > max) out.push(`Căn vượt giới hạn ${max} xe.`);
    }
    return out;
  }

  /** The caller's view of a row (minimal for the guard, plate by role). */
  private view(actor: Actor, row: Row, cards: CardRow[], mode: Audience): VehicleDto {
    const roles = actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === row.building_id)
      .map((a) => a.role as RoleCode);
    const plate = presentPii(roles, 'plate_no', row.plate_no, { self: mode === 'self' });
    const live = cards.filter((c) => c.status !== 'expired');
    const cardStatus = (live.at(-1) ?? cards.at(-1))?.status ?? null;
    if (mode === 'lookup') {
      return {
        id: row.id,
        unit_id: row.unit_id,
        unit_code: row.unit_code,
        plate_no: plate,
        brand: row.brand,
        color: row.color,
        status: row.status,
        card_status: cardStatus,
      };
    }
    return {
      id: row.id,
      unit_id: row.unit_id,
      unit_code: row.unit_code,
      building_id: row.building_id,
      residency_id: row.residency_id,
      vehicle_type: row.vehicle_type as VehicleType,
      plate_no: plate,
      brand: row.brand,
      color: row.color,
      status: row.status,
      valid_from: row.valid_from,
      valid_to: row.valid_to,
      warning_note: row.warning_note,
      card_status: cardStatus,
      cards: cards.map((c) => ({ id: c.id, card_no: c.card_no, status: c.status })),
      created_at: row.created_at.toISOString(),
    };
  }

  private async cardsOf(vehicleIds: string[]): Promise<Map<string, CardRow[]>> {
    const out = new Map<string, CardRow[]>();
    if (vehicleIds.length === 0) return out;
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('card')
        .select(['id', 'vehicle_id', 'card_no', 'status'])
        .where('vehicle_id', 'in', vehicleIds)
        .orderBy('id')
        .execute(),
    );
    for (const r of rows) {
      const list = out.get(r.vehicle_id as string) ?? [];
      list.push(r);
      out.set(r.vehicle_id as string, list);
    }
    return out;
  }

  private async cardsFor(vehicleId: string): Promise<CardRow[]> {
    return (await this.cardsOf([vehicleId])).get(vehicleId) ?? [];
  }

  private mapDbError(err: unknown): unknown {
    switch (pgCode(err)) {
      case '23503':
        return notFound();
      case '23514':
        return invalid('body', 'CONSTRAINT');
      default:
        return err;
    }
  }

  /** The stored scope of a unit, for object authorisation; undefined for an unknown id. */
  async unitRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db.selectFrom('unit').select(['id', 'building_id']).where('id', '=', id).executeTakeFirst(),
    );
    return row && { type: 'unit', id: row.id, buildingId: row.building_id, unitId: row.id };
  }

  /** The stored scope of a vehicle, for object authorisation; undefined for an unknown id. */
  async vehicleRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('vehicle')
        .select(['id', 'building_id', 'unit_id'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    return row && { type: 'vehicle', id: row.id, buildingId: row.building_id, unitId: row.unit_id };
  }

  private async load(tx: TxContext, id: string, lock = false): Promise<Row> {
    // Lock the vehicle row alone (a join with `unit` would lock the unit row as well).
    if (lock)
      await tx.db.selectFrom('vehicle').select('id').where('id', '=', id).forUpdate().execute();
    const q = selectVehicle(tx.db).where('v.id', '=', id);
    const row = await q.executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }
}

export const selectVehicle = (db: TxContext['db']) =>
  db
    .selectFrom('vehicle as v')
    .innerJoin('unit as u', 'u.id', 'v.unit_id')
    .select([
      'v.id',
      'v.residency_id',
      'v.unit_id',
      'u.code as unit_code',
      'v.building_id',
      'v.vehicle_type',
      'v.plate_no',
      'v.brand',
      'v.color',
      'v.status',
      dateText('v.valid_from').as('valid_from'),
      dateText('v.valid_to').as('valid_to'),
      'v.warning_note',
      'v.created_by',
      'v.created_at',
    ]);
