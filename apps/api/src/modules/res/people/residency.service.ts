import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource } from '../../../auth';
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
import {
  type RequestInfo,
  badField,
  dateText,
  decodeCursor,
  encodeCursor,
  isRealDate,
  notFound,
  pgCode,
} from './people.common';
import {
  type CreateResidencyDto,
  DEFAULT_LIMIT,
  ID,
  type ListResidenciesQuery,
  type RejectResidencyDto,
  type ResidencyDto,
  type ResidencyListDto,
  type ResidencyStatus,
  type ResidencyType,
  type TenancyNoteDto,
} from './people.dto';
import { PersonService } from './person.service';

/** Role that decides step 1 of a residency approval (D-072: Trưởng/phó BQL). One step, no BQT step. */
const APPROVER_ROLE = 'BQL_HEAD';
const SUBJECT = 'residency';

export interface Row {
  id: string;
  person_id: string;
  unit_id: string;
  building_id: string;
  type: ResidencyType;
  status: ResidencyStatus;
  valid_from: string;
  valid_to: string | null;
  co_ownership_note: string | null;
  replaces_residency_id: string | null;
  reject_reason: string | null;
  tenancy_registration_note: string | null;
  retro_end_reason: string | null;
  approved_by: string | null;
  approved_at: Date | null;
  created_by: string;
  created_at: Date;
}

const TYPE_LABEL: Record<ResidencyType, string> = {
  owner: 'Chủ sở hữu',
  tenant: 'Người thuê',
  cohabitant: 'Người ở cùng',
};

const conflict = (title: string, detail?: string) =>
  new AppError(409, 'STATE_CONFLICT', title, detail);

/**
 * RES / residency (FR-RES-02, 03, 06, 09, FR-AUTH-03; T08-S01-2). A relation is created `pending` with
 * no rights until the BQL head approves it (D-072). The maker never approves or rejects their own
 * request: checked here (always on, D-108 Q5, not a configuration switch), in `ApprovalService` and by
 * a CHECK in the table. Overlapping owners are refused by an EXCLUDE constraint in the database.
 */
@Injectable()
export class ResidencyService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly approvals: ApprovalPort,
    private readonly people: PersonService,
    private readonly clock: Clock,
    private readonly events: EventBus,
  ) {}

  /**
   * `GET /residencies` serves two actions (api-contract §8.2): staff read the relations of their
   * buildings (`unit.read`), a resident reads only their own relations on units they hold today
   * (`unit.read_own`): never the other people of the flat (NT-B2, NT-B6).
   */
  async list(
    actor: Actor,
    query: ListResidenciesQuery,
    requestId?: string,
  ): Promise<ResidencyListDto> {
    const [staff, own] = await Promise.all([
      this.enforcer.scopeFor(actor, 'unit.read'),
      this.enforcer.scopeFor(actor, 'unit.read_own'),
    ]);
    const all = staff.kind === 'all';
    const buildingIds = staff.kind === 'buildings' ? staff.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    if (!all && buildingIds.length === 0 && unitIds.length === 0) {
      const resident = await this.enforcer.actsAsResident(actor);
      await this.enforcer.authorizeAction(
        actor,
        resident ? 'unit.read_own' : 'unit.read',
        requestId,
      );
      return { items: [], next_cursor: null };
    }
    const personId = actor.personId;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.tx.run(({ db }) => {
      let q = selectResidency(db)
        .orderBy('id')
        .limit(limit + 1);
      if (!all) {
        q = q.where((eb) =>
          eb.or([
            ...(buildingIds.length > 0 ? [eb('building_id', 'in', buildingIds)] : []),
            ...(unitIds.length > 0 && personId !== undefined
              ? [eb.and([eb('unit_id', 'in', unitIds), eb('person_id', '=', personId)])]
              : []),
          ]),
        );
      }
      // Filters narrow the scope, never widen it.
      if (query.person_id !== undefined) q = q.where('person_id', '=', query.person_id);
      if (query.unit_id !== undefined) q = q.where('unit_id', '=', query.unit_id);
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      if (query.status !== undefined) q = q.where('status', '=', query.status);
      if (after !== undefined) q = q.where('id', '>', after);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((r) => view(r, all || buildingIds.includes(r.building_id))),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async create(actor: Actor, input: CreateResidencyDto, req: RequestInfo): Promise<ResidencyDto> {
    this.checkDates(input.valid_from, input.valid_to);
    if (input.co_ownership_note && input.type !== 'owner') {
      throw badField('co_ownership_note', 'owner_only');
    }
    // The unit is loaded, and Policy decides on its stored building (NT-B5): a missing unit and one
    // outside the scope are the same 404. The role-level 403 comes first.
    const unit = await this.enforcer.authorizeObject(
      actor,
      'residency.create',
      () => this.unitRef(input.unit_id),
      req.requestId,
    );
    const scope = await this.people.staffScope(actor, 'residency.create');
    const values = {
      person_id: input.person_id,
      unit_id: input.unit_id,
      type: input.type,
      valid_from: input.valid_from,
      valid_to: input.valid_to ?? null,
      co_ownership_note: input.co_ownership_note ?? null,
      replaces_residency_id: input.replaces_residency_id ?? null,
    };
    try {
      const row = await this.tx.run(async (tx) => {
        if (!scope || !(await this.people.visibleTo(tx, scope, input.person_id))) {
          throw notFound(); // unknown person, or one the caller may not see
        }
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash(values),
          });
          if (claim.kind === 'replay') return this.load(tx, (claim.body as { id: string }).id);
        }
        if (values.replaces_residency_id !== null) {
          // The replaced relation must be of the same unit (so it is inside the scope Policy checked).
          const old = await tx.db
            .selectFrom('residency')
            .select(['id', 'status', dateText('valid_from').as('valid_from')])
            .where('id', '=', values.replaces_residency_id)
            .where('unit_id', '=', values.unit_id)
            .where('status', '=', 'active') // a pending relation must be decided first
            .executeTakeFirst();
          if (!old) throw badField('replaces_residency_id', 'invalid');
          // The old relation ends the day before the new one starts (see `endReplaced`): that day must
          // not come before the old start, or the table CHECK (valid_to >= valid_from) would fail.
          if (values.valid_from <= old.valid_from) {
            throw badField('valid_from', 'before_replaced');
          }
        }
        await this.requireNoPersonOverlap(tx, values);
        await this.requireMutualNote(tx, values);
        const inserted = await tx.db
          .insertInto('residency')
          .values({
            ...values,
            building_id: unit.buildingId as string,
            status: 'pending',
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
        const row = await this.load(tx, inserted.id);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'residency.create',
          objectType: 'residency',
          objectId: row.id,
          buildingId: row.building_id,
          after: {
            person_id: row.person_id,
            unit_id: row.unit_id,
            type: row.type,
            status: row.status,
            valid_from: row.valid_from,
            valid_to: row.valid_to,
            // The note is free text and may name people: only the fact that it exists is logged.
            has_co_ownership_note: row.co_ownership_note !== null,
          },
          correlationId: req.requestId,
        });
        await this.events.publish(tx, 'ResidencyRequested', {
          residencyId: String(row.id),
          buildingId: String(row.building_id),
          actorUserId: actor.userId,
        });
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: row.id });
        }
        return row;
      });
      return view(row, true);
    } catch (err) {
      throw this.mapDbError(err);
    }
  }

  approve(actor: Actor, id: string, req: RequestInfo): Promise<ResidencyDto> {
    return this.decide(actor, id, 'approved', undefined, req);
  }

  async reject(
    actor: Actor,
    id: string,
    input: RejectResidencyDto,
    req: RequestInfo,
  ): Promise<ResidencyDto> {
    return this.decide(actor, id, 'rejected', input.reason, req);
  }

  /** FR-RES-09: guidance / confirmation of temporary residence; BQL level, no call to any state service. */
  async setTenancyNote(
    actor: Actor,
    id: string,
    input: TenancyNoteDto,
    req: RequestInfo,
  ): Promise<ResidencyDto> {
    await this.enforcer.authorizeObject(
      actor,
      'residency.create',
      () => this.residencyRef(id),
      req.requestId,
    );
    const row = await this.tx.run(async (tx) => {
      const before = await this.load(tx, id, true);
      if (before.status !== 'pending' && before.status !== 'active') {
        throw conflict('Quan hệ cư trú đã kết thúc hoặc bị từ chối');
      }
      await tx.db
        .updateTable('residency')
        .set({ tenancy_registration_note: input.note })
        .where('id', '=', id)
        .execute();
      // Date and person are the audit row's own time and actor; the note text may name people.
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'residency.tenancy_note',
        objectType: 'residency',
        objectId: id,
        buildingId: before.building_id,
        before: { has_note: before.tenancy_registration_note !== null },
        after: { has_note: true, noted_on: this.clock.today() },
        correlationId: req.requestId,
      });
      return this.load(tx, id);
    });
    return view(row, true);
  }

  private async decide(
    actor: Actor,
    id: string,
    decision: 'approved' | 'rejected',
    reason: string | undefined,
    req: RequestInfo,
  ): Promise<ResidencyDto> {
    const action = decision === 'approved' ? 'residency.approve' : 'residency.reject';
    // 403 for a role that never decides (HC approving its own request is NT-D5); 404 outside the scope.
    const ref = await this.enforcer.authorizeObject(
      actor,
      action,
      () => this.residencyRef(id),
      req.requestId,
    );
    const why = reason?.trim();
    if (decision === 'rejected' && !why) {
      throw new AppError(422, 'REASON_REQUIRED', 'Cần nhập lý do từ chối', undefined, [
        { field: 'reason', code: 'REQUIRED' },
      ]);
    }
    const roles = actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === ref.buildingId)
      .map((a) => a.role as string);
    const row = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ decision, reason: why ?? null }),
        });
        if (claim.kind === 'replay') return this.load(tx, (claim.body as { id: string }).id);
      }
      // Lock order: the relation first, then the approval rows (ApprovalPort locks its own chain).
      const before = await this.load(tx, id, true);
      if (before.status !== 'pending') {
        throw conflict(
          'Quan hệ cư trú không ở trạng thái chờ duyệt',
          `trạng thái ${before.status}`,
        );
      }
      // Always on for residencies (D-072, D-108 Q5), whatever FR-AUTH-04 switch says.
      if (before.created_by === actor.userId) throw new SeparationOfDutiesError();
      // D-183 again at approval: old data (or a race) may hold an active relation of the same person.
      if (decision === 'approved') {
        await this.requireNoPersonOverlap(tx, before, ['active'], before.id);
      }
      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: SUBJECT, subjectId: id })
      )
        .filter((a) => a.status === 'pending')
        .sort((a, b) => a.step - b.step)[0];
      if (!pending) throw conflict('Quan hệ cư trú không có yêu cầu duyệt đang chờ');
      const result = await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision,
        actor: { userId: actor.userId, roles },
        reason: why,
      });
      if (decision === 'rejected') {
        await tx.db
          .updateTable('residency')
          .set({ status: 'rejected', reject_reason: why })
          .where('id', '=', id)
          .execute();
      } else if (result.chainApproved) {
        await tx.db
          .updateTable('residency')
          .set({ status: 'active', approved_by: actor.userId, approved_at: this.clock.now() })
          .where('id', '=', id)
          .execute();
        await this.endReplaced(tx, before, actor.userId);
        await this.syncOccupancy(tx, before.unit_id);
      }
      const after = await this.load(tx, id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: decision === 'approved' ? 'residency.approve' : 'residency.reject',
        objectType: 'residency',
        objectId: id,
        buildingId: after.building_id,
        before: { status: before.status },
        after: { status: after.status },
        reason: why,
        correlationId: req.requestId,
      });
      if (after.status === 'active' || after.status === 'rejected') {
        await this.events.publish(tx, 'ResidencyDecided', {
          residencyId: id,
          personId: String(after.person_id),
          status: after.status,
          createdByUserId: String(after.created_by),
          actorUserId: actor.userId,
          reason: why,
        });
      }
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return after;
    });
    return view(row, true);
  }

  /**
   * LC-04: `unit.occupancy_status` follows the relations: `occupied` while the unit has an active relation,
   * `vacant` once none is left. `renovating` is set by hand and is never overwritten here. Runs in the
   * caller's transaction, right after the relation changed state.
   */
  async syncOccupancy(tx: TxContext, unitId: string): Promise<void> {
    await tx.db
      .updateTable('unit')
      .set({
        occupancy_status: sql<string>`case when exists (
          select 1 from residency r where r.unit_id = ${unitId} and r.status = 'active'
        ) then 'occupied' else 'vacant' end`,
      })
      .where('id', '=', unitId)
      .where('occupancy_status', '<>', 'renovating')
      .execute();
  }

  /**
   * D-183: one person holds one relation per unit at a time. Refuses a `pending`/`active` relation of the
   * same person on the same unit whose dates overlap the new one, except the relation being replaced
   * (changing type = replace the old relation). Service rule only, no EXCLUDE: prod data may already hold
   * such a pair (A-0401) and a new constraint would break the migration. The unit row is locked, so two
   * concurrent creates for the same unit are checked one after the other.
   */
  private async requireNoPersonOverlap(
    tx: TxContext,
    v: {
      person_id: string;
      unit_id: string;
      valid_from: string;
      valid_to: string | null;
      replaces_residency_id: string | null;
    },
    /** On create: pending and active clash. On approval: only active ones (a pending one cannot deadlock). */
    statuses: ('pending' | 'active')[] = ['pending', 'active'],
    selfId?: string,
  ): Promise<void> {
    await tx.db.selectFrom('unit').select('id').where('id', '=', v.unit_id).forUpdate().execute();
    let q = tx.db
      .selectFrom('residency')
      .select(['id', 'type', 'status'])
      .where('unit_id', '=', v.unit_id)
      .where('person_id', '=', v.person_id)
      .where('status', 'in', statuses)
      .where(
        sql<boolean>`daterange(valid_from, valid_to, '[]') && daterange(${v.valid_from}::date, ${v.valid_to}::date, '[]')`,
      );
    if (selfId !== undefined) q = q.where('id', '<>', selfId);
    if (v.replaces_residency_id !== null) q = q.where('id', '<>', v.replaces_residency_id);
    const clash = await q.orderBy('id').limit(1).executeTakeFirst();
    if (clash) {
      const type = TYPE_LABEL[clash.type];
      const state = clash.status === 'pending' ? 'đang chờ duyệt' : 'đang hiệu lực';
      // The client shows `detail` before `title`, so the detail repeats the facts.
      const head = `Người này đã có quan hệ cư trú #${clash.id} (${type}, ${state}) trên căn này trong khoảng thời gian trùng.`;
      throw conflict(
        head,
        `${head} ${
          clash.status === 'active'
            ? `Muốn đổi loại quan hệ, hãy thay thế quan hệ #${clash.id}.`
            : `Hãy duyệt hoặc từ chối quan hệ #${clash.id} trước khi tạo quan hệ mới.`
        }`,
      );
    }
  }

  /**
   * D-183: approving a replacement closes the old relation the day before the new one starts (`valid_to`),
   * keeps it as history and audits it. It becomes `ended` at once when that day is already past; when the
   * new relation starts later, the old one stays `active` until its last day and the daily sweep ends it.
   */
  private async endReplaced(tx: TxContext, approved: Row, byUserId: string): Promise<void> {
    if (approved.replaces_residency_id === null) return;
    const old = await this.load(tx, approved.replaces_residency_id, true);
    if (old.status !== 'active') return; // already ended or never approved: nothing to close
    const last = sql<string>`(${approved.valid_from}::date - 1)`;
    await tx.db
      .updateTable('residency')
      .set({ valid_to: sql<string>`least(coalesce(valid_to, ${last}), ${last})` })
      .where('id', '=', old.id)
      .execute();
    let after = await this.load(tx, old.id);
    const ended = after.valid_to !== null && after.valid_to < this.clock.today();
    if (ended) {
      await tx.db
        .updateTable('residency')
        .set({ status: 'ended' })
        .where('id', '=', old.id)
        .execute();
      after = await this.load(tx, old.id);
    }
    await this.audit.record(tx, {
      actorUserId: byUserId,
      action: 'residency.replaced',
      objectType: 'residency',
      objectId: old.id,
      buildingId: old.building_id,
      before: { status: old.status, valid_to: old.valid_to },
      after: { status: after.status, valid_to: after.valid_to, replaced_by: approved.id },
    });
    if (ended) {
      await this.events.publish(tx, 'ResidencyEnded', {
        residencyId: old.id,
        personId: old.person_id,
        unitId: old.unit_id,
        buildingId: old.building_id,
        validTo: after.valid_to as string,
        retroactive: false,
      });
    }
  }

  /**
   * FR-RES-06: a co-ownership note is needed on both sides (a service rule; the table allows either).
   * Overlapping owners must both carry a note or both lack one (the EXCLUDE then refuses). The unit
   * row is locked first, so two concurrent creates on the same unit are checked one after the other.
   */
  private async requireMutualNote(
    tx: TxContext,
    v: {
      unit_id: string;
      type: string;
      valid_from: string;
      valid_to: string | null;
      co_ownership_note: string | null;
    },
  ): Promise<void> {
    if (v.type !== 'owner') return;
    await tx.db.selectFrom('unit').select('id').where('id', '=', v.unit_id).forUpdate().execute();
    const hasNote = v.co_ownership_note !== null;
    const clash = await tx.db
      .selectFrom('residency')
      .select('id')
      .where('unit_id', '=', v.unit_id)
      .where('type', '=', 'owner')
      .where('status', 'in', ['pending', 'active'])
      .where('co_ownership_note', hasNote ? 'is' : 'is not', null)
      .where(
        sql<boolean>`daterange(valid_from, valid_to, '[]') && daterange(${v.valid_from}::date, ${v.valid_to}::date, '[]')`,
      )
      .limit(1)
      .executeTakeFirst();
    if (clash) {
      throw conflict(
        hasNote
          ? 'Chủ sở hữu hiện tại chưa có ghi chú đồng sở hữu'
          : 'Chủ sở hữu hiện tại đã có ghi chú đồng sở hữu',
        'Đồng sở hữu cần ghi chú ở cả hai bên: chuyển Trưởng/phó BQL xử lý.',
      );
    }
  }

  private mapDbError(err: unknown): unknown {
    switch (pgCode(err)) {
      case '23P01':
        return conflict(
          'Căn đã có chủ sở hữu trong khoảng thời gian này',
          'Đồng sở hữu cần ghi chú đồng sở hữu; nếu không, chuyển Trưởng/phó BQL xử lý (FR-RES-06).',
        );
      case '23503':
        return notFound();
      case '23514': {
        const constraint = (err as { constraint?: string }).constraint ?? '';
        const detail = constraint.includes('valid')
          ? { field: 'valid_to', code: 'BEFORE_VALID_FROM' }
          : { field: 'body', code: 'CONSTRAINT' };
        return new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ', undefined, [detail]);
      }
      default:
        return err;
    }
  }

  private checkDates(from: string, to: string | null | undefined): void {
    if (!isRealDate(from)) throw badField('valid_from', 'invalid');
    if (to === undefined || to === null) return;
    if (!isRealDate(to)) throw badField('valid_to', 'invalid');
    if (to < from) {
      throw new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ', undefined, [
        { field: 'valid_to', code: 'BEFORE_VALID_FROM' },
      ]);
    }
  }

  /** The stored scope of a unit, for object authorisation; undefined for an unknown id. */
  private async unitRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db.selectFrom('unit').select(['id', 'building_id']).where('id', '=', id).executeTakeFirst(),
    );
    return row && { type: 'unit', id: row.id, buildingId: row.building_id, unitId: row.id };
  }

  /** The stored scope of a relation, for object authorisation; undefined for an unknown id. */
  async residencyRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('residency')
        .select(['id', 'building_id', 'unit_id', 'person_id'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    return (
      row && {
        type: 'residency',
        id: row.id,
        buildingId: row.building_id,
        unitId: row.unit_id,
        personId: row.person_id,
      }
    );
  }

  async load(tx: TxContext, id: string, lock = false): Promise<Row> {
    let q = selectResidency(tx.db).where('id', '=', id);
    if (lock) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }
}

/** Columns of a relation with the dates as plain text. */
export const selectResidency = (db: TxContext['db']) =>
  db
    .selectFrom('residency')
    .select([
      'id',
      'person_id',
      'unit_id',
      'building_id',
      'type',
      'status',
      dateText('valid_from').as('valid_from'),
      dateText('valid_to').as('valid_to'),
      'co_ownership_note',
      'replaces_residency_id',
      'reject_reason',
      'tenancy_registration_note',
      'retro_end_reason',
      'approved_by',
      'approved_at',
      'created_by',
      'created_at',
    ]);

/** `full` = staff of the building; a resident sees the plain facts of their own relation only. */
export function view(row: Row, full: boolean): ResidencyDto {
  return {
    id: row.id,
    person_id: row.person_id,
    unit_id: row.unit_id,
    building_id: row.building_id,
    type: row.type,
    status: row.status,
    valid_from: row.valid_from,
    valid_to: row.valid_to,
    co_ownership_note: full ? row.co_ownership_note : null,
    replaces_residency_id: row.replaces_residency_id,
    reject_reason: full ? row.reject_reason : null,
    tenancy_registration_note: full ? row.tenancy_registration_note : null,
    retro_end_reason: full ? row.retro_end_reason : null,
    approved_by: full ? row.approved_by : null,
    approved_at: full ? (row.approved_at?.toISOString() ?? null) : null,
    created_by: full ? row.created_by : null,
    created_at: row.created_at.toISOString(),
  };
}
