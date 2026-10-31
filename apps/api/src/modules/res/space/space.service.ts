import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type Resource } from '../../../auth';
import {
  AppError,
  AuditService,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../../platform';
import {
  type AreaType,
  type BuildingDto,
  type CreateUnitDto,
  DEFAULT_LIMIT,
  type ListUnitsQuery,
  type OccupancyStatus,
  type UnitDto,
  type UnitListDto,
  type UpdateUnitDto,
} from './space.dto';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

const UNIT_COLUMNS = [
  'id',
  'building_id',
  'floor',
  'code',
  'area_m2_x100',
  'area_type',
  'occupancy_status',
] as const;
/** Fields a PATCH may change; the unit holds no PII (security §9), so the audit keeps them all. */
const EDITABLE = ['floor', 'code', 'area_m2_x100', 'area_type', 'occupancy_status'] as const;
type Editable = (typeof EDITABLE)[number];

interface UnitRow {
  id: string;
  building_id: string;
  floor: number;
  code: string;
  area_m2_x100: number | null;
  area_type: string | null;
  occupancy_status: string;
}

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
const codeTaken = () =>
  new AppError(409, 'STATE_CONFLICT', 'Mã căn đã tồn tại trong tòa', 'Hãy dùng mã căn khác.');
const pgCode = (err: unknown) => (err as { code?: string }).code;
const ID = /^\d{1,18}$/;

/**
 * RES / space (FR-RES-01, T08-S01-1): buildings are read-only (AF-026, seeded), units are created
 * and edited by HC/BQL. Every list is filtered by the Policy scope in the query (security §4), and a
 * single unit is authorised on its stored building (NT-B5), so a body field never widens the scope.
 */
@Injectable()
export class SpaceService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async listBuildings(actor: Actor): Promise<BuildingDto[]> {
    const scope = await this.enforcer.scopeFor(actor, 'unit.read');
    if (scope.kind !== 'all' && scope.kind !== 'buildings') return [];
    return this.tx.run(({ db }) => {
      let q = db
        .selectFrom('building as b')
        .innerJoin('project as p', 'p.id', 'b.project_id')
        .select(['b.id', 'b.project_id', 'p.name as project_name', 'b.code', 'b.name'])
        .orderBy('b.id');
      if (scope.kind === 'buildings') q = q.where('b.id', 'in', scope.ids);
      return q.execute();
    });
  }

  /**
   * `GET /units` serves two actions (api-contract §8.2): staff read the units of their buildings
   * (`unit.read`), a resident reads the units of their effective residencies (`unit.read_own`).
   * Both scopes are joined, so a staff member who also lives in another building sees that unit.
   */
  async listUnits(actor: Actor, query: ListUnitsQuery, requestId?: string): Promise<UnitListDto> {
    const [staff, own] = await Promise.all([
      this.enforcer.scopeFor(actor, 'unit.read'),
      this.enforcer.scopeFor(actor, 'unit.read_own'),
    ]);
    const all = staff.kind === 'all';
    const buildingIds = staff.kind === 'buildings' ? staff.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    if (!all && buildingIds.length === 0 && unitIds.length === 0) {
      // No scope at all: 403 and authz.denied, under the action the caller was after. Policy grants
      // a resident nothing without an effective residency (NT-C2), so that is a 403 too.
      const resident = actor.assignments.some((a) => a.role === 'RESIDENT');
      await this.enforcer.authorizeAction(
        actor,
        resident ? 'unit.read_own' : 'unit.read',
        requestId,
      );
      return { items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.tx.run(({ db }) => {
      let q = db
        .selectFrom('unit')
        .select(UNIT_COLUMNS)
        .orderBy('id')
        .limit(limit + 1);
      if (!all) {
        q = q.where((eb) =>
          eb.or([
            ...(buildingIds.length > 0 ? [eb('building_id', 'in', buildingIds)] : []),
            ...(unitIds.length > 0 ? [eb('id', 'in', unitIds)] : []),
          ]),
        );
      }
      // Filters narrow the scope, never widen it: a building outside it simply lists nothing.
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      if (query.floor !== undefined) q = q.where('floor', '=', query.floor);
      if (after !== undefined) q = q.where('id', '>', after);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(view),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async createUnit(actor: Actor, input: CreateUnitDto, req: RequestInfo): Promise<UnitDto> {
    // The building is the target here, not a stored object: a building outside the scope and one
    // that does not exist both answer 404 (the latter through the FK error below).
    await this.enforcer.authorize(
      actor,
      'unit.write',
      { type: 'building', id: input.building_id, buildingId: input.building_id },
      req.requestId,
    );
    const values = {
      building_id: input.building_id,
      floor: input.floor,
      code: input.code,
      area_m2_x100: input.area_m2_x100 ?? null,
      area_type: input.area_type ?? null,
      occupancy_status: input.occupancy_status ?? 'vacant',
    };
    try {
      return await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash(values),
          });
          if (claim.kind === 'replay') return claim.body as UnitDto;
        }
        const row = await tx.db
          .insertInto('unit')
          .values(values)
          .returning(UNIT_COLUMNS)
          .executeTakeFirstOrThrow();
        const unit = view(row);
        await this.record(tx, actor, 'unit.create', unit, undefined, editable(unit), req);
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, unit);
        }
        return unit;
      });
    } catch (err) {
      if (pgCode(err) === '23503') throw notFound();
      if (pgCode(err) === '23505') throw codeTaken();
      throw err;
    }
  }

  async updateUnit(
    actor: Actor,
    id: string,
    input: UpdateUnitDto,
    req: RequestInfo,
  ): Promise<UnitDto> {
    const changes = Object.fromEntries(
      EDITABLE.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]),
    );
    if (Object.keys(changes).length === 0) {
      throw new AppError(400, 'BAD_REQUEST', 'Không có trường nào để cập nhật');
    }
    // The building of a unit never changes, so authorising before the transaction stays valid.
    await this.enforcer.authorizeObject(actor, 'unit.write', () => this.unitRef(id), req.requestId);
    try {
      return await this.tx.run(async (tx) => {
        const before = await tx.db
          .selectFrom('unit')
          .select(UNIT_COLUMNS)
          .where('id', '=', id)
          .forUpdate()
          .executeTakeFirst();
        if (!before) throw notFound();
        const row = await tx.db
          .updateTable('unit')
          .set(changes)
          .where('id', '=', id)
          .returning(UNIT_COLUMNS)
          .executeTakeFirstOrThrow();
        const unit = view(row);
        const old = editable(view(before));
        const now = editable(unit);
        const changed = EDITABLE.filter((k) => old[k] !== now[k]);
        if (changed.length > 0) {
          await this.record(
            tx,
            actor,
            'unit.update',
            unit,
            only(old, changed),
            only(now, changed),
            req,
          );
        }
        return unit;
      });
    } catch (err) {
      if (pgCode(err) === '23505') throw codeTaken();
      throw err;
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

  private record(
    tx: TxContext,
    actor: Actor,
    action: string,
    unit: UnitDto,
    before: Record<string, unknown> | undefined,
    after: Record<string, unknown>,
    req: RequestInfo,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorUserId: actor.userId,
      action,
      objectType: 'unit',
      objectId: unit.id,
      buildingId: unit.building_id,
      before,
      after,
      correlationId: req.requestId,
    });
  }
}

function view(row: UnitRow): UnitDto {
  return {
    id: row.id,
    building_id: row.building_id,
    floor: row.floor,
    code: row.code,
    area_m2_x100: row.area_m2_x100,
    area_type: row.area_type as AreaType | null,
    occupancy_status: row.occupancy_status as OccupancyStatus,
  };
}

const editable = (unit: UnitDto): Record<Editable, unknown> => ({
  floor: unit.floor,
  code: unit.code,
  area_m2_x100: unit.area_m2_x100,
  area_type: unit.area_type,
  occupancy_status: unit.occupancy_status,
});

const only = (values: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.map((k) => [k, values[k]]));

/** Opaque to the client (api-contract §4); inside it is the last id of the page. */
const encodeCursor = (id: string) => Buffer.from(`u:${id}`).toString('base64url');

function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('u:') ? text.slice(2) : '';
  if (!ID.test(id)) {
    throw new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [
      { field: 'cursor', code: 'invalid' },
    ]);
  }
  return id;
}
