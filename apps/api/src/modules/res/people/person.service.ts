import { Injectable } from '@nestjs/common';
import { type Expression, type ExpressionBuilder, type SqlBool, sql } from 'kysely';
import { type Actor, PolicyEnforcer, type RoleCode, presentPii } from '../../../auth';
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
  type Db,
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
  type CreatePersonDto,
  DEFAULT_LIMIT,
  ID,
  type ListPersonsQuery,
  type PersonDto,
  type PersonListDto,
  type UpdatePersonDto,
} from './people.dto';

interface PersonRow {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  birth_date: string | null;
  gender: string | null;
  national_id: string | null;
  hometown: string | null;
  created_at: Date;
}

const PERSON_COLUMNS = [
  'id',
  'full_name',
  'phone',
  'email',
  dateText('birth_date').as('birth_date'),
  'gender',
  'national_id',
  'hometown',
  'created_at',
] as const;
/** Fields of a person that hold personal data: the audit keeps only that they changed (security §9). */
const PII_FIELDS = [
  'full_name',
  'phone',
  'email',
  'birth_date',
  'gender',
  'national_id',
  'hometown',
] as const;
const EDITABLE = PII_FIELDS;

export type Scope = { all: true } | { all: false; buildingIds: string[]; userId: string };

/**
 * RES / person (FR-RES-02, FR-AUTH-06, T08-S01-2). Person is project-level data (no building column,
 * data-model §4A), so the scope of the staff caller is applied to who the person lives with
 * (PROPOSAL, D-113): a building-scoped staff member sees a person they created and that has no relation yet, or one
 * with a relation in their buildings, and a person known only in another building answers 404.
 * PII is shown by role through `presentPii` (D-103); audit rows never hold a name, phone or email.
 */
@Injectable()
export class PersonService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /** `GET /persons`: staff with `person.read` get the profile, `person.read_min` only id and name. */
  async list(actor: Actor, query: ListPersonsQuery, requestId?: string): Promise<PersonListDto> {
    const full = await this.staffScope(actor, 'person.read');
    const min = full ? undefined : await this.staffScope(actor, 'person.read_min');
    const scope = full ?? min;
    if (!scope) {
      await this.enforcer.authorizeAction(actor, 'person.read', requestId); // 403 + authz.denied
      return { items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.tx.run(({ db }) => {
      let q = db
        .selectFrom('person')
        .select(PERSON_COLUMNS)
        .where(visible(scope))
        .orderBy('id')
        .limit(limit + 1);
      if (query.q !== undefined) {
        q = q.where(sql<SqlBool>`position(lower(${query.q}) in lower(full_name)) > 0`);
      }
      if (after !== undefined) q = q.where('id', '>', after);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((r) => this.present(actor, r, { minimal: !full })),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  /** `GET /persons/{id}`: staff (`person.read`) or the person themselves (`person.read_own`). */
  async get(actor: Actor, id: string, requestId?: string): Promise<PersonDto> {
    const staff = await this.staffScope(actor, 'person.read');
    const own = await this.enforcer.scopeFor(actor, 'person.read_own');
    const self = own.kind === 'self' && own.personId === id;
    if (!staff && own.kind !== 'self') {
      await this.enforcer.authorizeAction(actor, 'person.read', requestId); // 403 + authz.denied
      throw notFound();
    }
    if (!staff && !self) throw notFound(); // another person's profile: same answer as a missing one
    const row = await this.find(id, self ? undefined : staff);
    if (!row) throw notFound();
    return this.present(actor, row, { self });
  }

  async create(actor: Actor, input: CreatePersonDto, req: RequestInfo): Promise<PersonDto> {
    await this.enforcer.authorizeAction(actor, 'person.write', req.requestId);
    const values = {
      full_name: input.full_name,
      phone: input.phone ?? null,
      email: input.email ?? null,
      birth_date: input.birth_date ?? null,
      gender: input.gender ?? null,
      national_id: input.national_id ?? null,
      hometown: input.hometown ?? null,
    };
    checkBirthDate(values.birth_date);
    const created = this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash(values),
        });
        // The stored answer holds only the id, so personal data never rests in the key table.
        if (claim.kind === 'replay') {
          const id = (claim.body as { id: string }).id;
          return tx.db
            .selectFrom('person')
            .select(PERSON_COLUMNS)
            .where('id', '=', id)
            .executeTakeFirstOrThrow();
        }
      }
      const created = await tx.db
        .insertInto('person')
        .values({ ...values, created_by: actor.userId })
        .returning(PERSON_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.record(tx, actor, 'person.create', created.id, undefined, values, req);
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: created.id });
      }
      return created;
    });
    const row = await created.catch(duplicateNationalId);
    return this.present(actor, row, {});
  }

  async update(
    actor: Actor,
    id: string,
    input: UpdatePersonDto,
    req: RequestInfo,
  ): Promise<PersonDto> {
    const changes = Object.fromEntries(
      EDITABLE.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]),
    );
    if (Object.keys(changes).length === 0) {
      throw new AppError(400, 'BAD_REQUEST', 'Không có trường nào để cập nhật');
    }
    await this.enforcer.authorizeAction(actor, 'person.write', req.requestId);
    const scope = await this.staffScope(actor, 'person.write');
    if (!scope || !ID.test(id)) throw notFound();
    checkBirthDate(input.birth_date);
    const updated = this.tx.run(async (tx) => {
      const before = await tx.db
        .selectFrom('person')
        .select(PERSON_COLUMNS)
        .where('id', '=', id)
        .where(visible(scope))
        .forUpdate()
        .executeTakeFirst();
      if (!before) throw notFound();
      const after = await tx.db
        .updateTable('person')
        .set(changes)
        .where('id', '=', id)
        .returning(PERSON_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.record(tx, actor, 'person.update', id, pick(before), pick(after), req);
      return after;
    });
    const row = await updated.catch(duplicateNationalId);
    return this.present(actor, row, {});
  }

  /**
   * Does the person exist and may this staff caller see them (used when a relation is created)? A
   * person outside the caller's buildings and a missing one are the same answer (NT-B).
   */
  async visibleTo(tx: TxContext, scope: Scope, id: string): Promise<boolean> {
    if (!ID.test(id)) return false;
    const row = await tx.db
      .selectFrom('person')
      .select('id')
      .where('id', '=', id)
      .where(visible(scope))
      .executeTakeFirst();
    return row !== undefined;
  }

  /** Staff scope of an action as buildings, or undefined when the caller holds the action nowhere. */
  async staffScope(actor: Actor, action: string): Promise<Scope | undefined> {
    const scope = await this.enforcer.scopeFor(actor, action);
    if (scope.kind === 'all') return { all: true };
    if (scope.kind === 'buildings' && scope.ids.length > 0) {
      return { all: false, buildingIds: scope.ids, userId: actor.userId };
    }
    return undefined;
  }

  private async find(id: string, scope: Scope | undefined): Promise<PersonRow | undefined> {
    if (!ID.test(id)) return undefined;
    return this.tx.run(({ db }) => {
      let q = db.selectFrom('person').select(PERSON_COLUMNS).where('id', '=', id);
      if (scope) q = q.where(visible(scope));
      return q.executeTakeFirst();
    });
  }

  /** The person as the caller's roles may see them (D-103); `minimal` = id and name only. */
  private present(
    actor: Actor,
    row: PersonRow,
    opts: { self?: boolean; minimal?: boolean },
  ): PersonDto {
    const roles = [...new Set(actor.assignments.map((a) => a.role))] as RoleCode[];
    const ctx = { self: opts.self === true };
    const name = presentPii(roles, 'full_name', row.full_name, ctx) ?? '***';
    if (opts.minimal) return { id: row.id, full_name: name };
    return {
      id: row.id,
      full_name: name,
      phone: presentPii(roles, 'phone', row.phone, ctx),
      email: presentPii(roles, 'email', row.email, ctx),
      // Only a full profile reaches this point (staff with `person.read`, or the person themselves).
      birth_date: row.birth_date,
      gender: row.gender,
      national_id_masked: presentPii(roles, 'national_id', row.national_id, ctx),
      hometown: row.hometown,
      created_at: row.created_at.toISOString(),
    };
  }

  private record(
    tx: TxContext,
    actor: Actor,
    action: string,
    id: string,
    before: Record<string, unknown> | undefined,
    after: Record<string, unknown>,
    req: RequestInfo,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorUserId: actor.userId,
      action,
      objectType: 'person',
      objectId: id,
      before,
      after,
      pii: PII_FIELDS,
      correlationId: req.requestId,
    });
  }
}

const pick = (row: PersonRow) =>
  Object.fromEntries(PII_FIELDS.map((k) => [k, row[k]])) as Record<string, unknown>;

function checkBirthDate(value: string | null | undefined): void {
  if (value === undefined || value === null) return;
  if (!isRealDate(value) || value < '1900-01-01') throw badField('birth_date', 'invalid');
}

function duplicateNationalId(err: unknown): never {
  if (pgCode(err) === '23505') {
    throw new AppError(409, 'STATE_CONFLICT', 'Số CCCD đã thuộc hồ sơ khác');
  }
  throw err;
}

/**
 * Which persons a staff scope sees: all, or those with a relation in one of the buildings, or
 * those with no relation yet that the caller created (D-113). Written as a WHERE fragment on `person`, so list, read and write share it.
 */
function visible(scope: Scope): (eb: ExpressionBuilder<Db, 'person'>) => Expression<SqlBool> {
  return (eb) => {
    if (scope.all) return eb.val(true);
    const relations = eb
      .selectFrom('residency')
      .select('residency.id')
      .whereRef('residency.person_id', '=', 'person.id');
    return eb.or([
      eb.and([eb.not(eb.exists(relations)), eb('person.created_by', '=', scope.userId)]),
      eb.exists(relations.where('residency.building_id', 'in', scope.buildingIds)),
    ]);
  };
}
