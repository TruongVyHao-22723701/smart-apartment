import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  requestHash,
  TxRunner,
  type TxContext,
} from '../../platform';
import { hashPassword } from '../password';
import { PasswordChangeFlag } from '../password-change-flag';
import { type Actor, isRoleCode, PolicyEnforcer, PolicyPort } from '../policy';
import {
  ADMIN_SCOPES,
  type AccountQueryDto,
  type CreateAccountDto,
  type GrantRoleDto,
  type PatchAccountDto,
  type PageDto,
} from './admin.dto';

const ACCOUNT_COLUMNS = ['id', 'person_id', 'login_id', 'status'] as const;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
const bad = () => new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ');
const conflict = () =>
  new AppError(409, 'STATE_CONFLICT', 'Dữ liệu đã tồn tại hoặc trạng thái đã thay đổi');
const id = (value: string) => {
  if (!/^[1-9][0-9]{0,18}$/.test(value) || BigInt(value) > 9_223_372_036_854_775_807n) throw bad();
  return value;
};
const date = (value: string) => sql<Date>`${value}::date`;
const invalid = (message = 'Tham chiếu hoặc phạm vi không hợp lệ') =>
  new AppError(422, 'VALIDATION_FAILED', message);
const addDays = (day: string, days: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
// One fixed key serializes every admin mutation so the "last SYSADMIN" count cannot be raced.
const ADMIN_MUTATION_LOCK = 7_608_001;
// Roles whose actions are all project-wide (P): a building/unit scope would grant nothing.
const GLOBAL_ONLY_ROLES: ReadonlySet<string> = new Set(['SYSADMIN', 'BQT_REP']);
class LatePolicyDenial extends Error {
  constructor(
    readonly actor: Actor,
    readonly action: string,
    readonly target?: string,
  ) {
    super('Authorization changed');
  }
}
function afterCursor(cursor?: string): string {
  if (cursor === undefined) return '0';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(cursor)) throw bad();
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  if (Buffer.from(text).toString('base64url') !== cursor) throw bad();
  return id(text);
}
function page<T extends { id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return {
    items,
    next_cursor:
      rows.length > limit ? Buffer.from(items[items.length - 1]!.id).toString('base64url') : null,
  };
}

@Injectable()
export class AccountAdminService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly idem: IdempotencyService,
    private readonly flag: PasswordChangeFlag,
    private readonly decider: PolicyPort,
  ) {}

  /** Mutations serialize against login and other admin writes. Lock ids in numeric order. */
  private async authorize(tx: TxContext, actor: Actor, action: string, target?: string) {
    const ids = [...new Set([id(actor.userId), ...(target ? [id(target)] : [])])];
    await sql`select pg_advisory_xact_lock(${ADMIN_MUTATION_LOCK})`.execute(tx.db);
    const users = await tx.db
      .selectFrom('user_account')
      .select(['id', 'person_id', 'status'])
      .where('id', 'in', ids)
      .orderBy('id')
      .forUpdate()
      .execute();
    const caller = users.find((u) => u.id === actor.userId);
    if (!caller || caller.status !== 'active')
      throw new AppError(401, 'UNAUTHENTICATED', 'Phiên không còn hiệu lực');
    // Refresh grants in this transaction: never trust the pre-lock route snapshot after a revoke.
    const grants = await tx.db
      .selectFrom('role_assignment')
      .selectAll()
      .where('user_id', '=', actor.userId)
      .where('valid_from', '<=', date(this.clock.today()))
      .where((eb) =>
        eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', date(this.clock.today()))]),
      )
      .execute();
    const fresh: Actor = {
      userId: caller.id,
      personId: caller.person_id,
      assignments: grants.flatMap((g) =>
        isRoleCode(g.role_code)
          ? [
              {
                role: g.role_code,
                scope: g.scope,
                buildingId: g.building_id ?? undefined,
                unitId: g.unit_id ?? undefined,
                validFrom: this.clock.today(),
                validTo: null,
              },
            ]
          : [],
      ),
    };
    const decision = await this.decider.decide(fresh, action, { type: 'user_account', id: target });
    if (decision.effect === 'deny') throw new LatePolicyDenial(fresh, action, target);
    if (target && !users.some((u) => u.id === target)) throw notFound();
  }
  private async run<T>(work: (tx: TxContext) => Promise<T>): Promise<T> {
    try {
      return await this.tx.run(work);
    } catch (error) {
      // Audit the denial only after rollback: its separate transaction must not wait on our locks.
      if (error instanceof LatePolicyDenial) {
        await this.policy.authorize(error.actor, error.action, {
          type: 'user_account',
          id: error.target,
        });
        throw new AppError(403, 'FORBIDDEN', 'Không có quyền thực hiện thao tác này');
      }
      const code = (error as { code?: string }).code;
      if (code === '23505') throw conflict();
      if (code === '23503' || code === '23514')
        throw new AppError(422, 'VALIDATION_FAILED', 'Tham chiếu hoặc phạm vi không hợp lệ');
      throw error;
    }
  }
  /** Throws when no active account would keep a project-wide SYSADMIN on `checkDate`. */
  private async assertSysadminRemains(tx: TxContext, checkDate: string) {
    const row = await tx.db
      .selectFrom('role_assignment as r')
      .innerJoin('user_account as u', 'u.id', 'r.user_id')
      .select(sql<string>`count(*)`.as('n'))
      .where('r.role_code', '=', 'SYSADMIN')
      .where('r.scope', '=', 'global')
      .where('u.status', '=', 'active')
      .where('r.valid_from', '<=', date(checkDate))
      .where((eb) => eb.or([eb('r.valid_to', 'is', null), eb('r.valid_to', '>=', date(checkDate))]))
      .executeTakeFirstOrThrow();
    if (Number(row.n) === 0)
      throw new AppError(
        409,
        'STATE_CONFLICT',
        'Không thể thực hiện: hệ thống phải còn ít nhất một quản trị viên đang hoạt động',
      );
  }
  private async revoke(tx: TxContext, userId: string, reason: string) {
    await tx.db
      .updateTable('auth_session')
      .set({ revoked_at: this.clock.now(), revoked_reason: reason })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute();
  }
  private async replay(tx: TxContext, actor: Actor, endpoint: string, body: unknown, key?: string) {
    return key === undefined
      ? undefined
      : this.idem.claim(tx, {
          key,
          userId: actor.userId,
          endpoint,
          requestHash: requestHash(body),
        });
  }
  async list(actor: Actor, query: AccountQueryDto) {
    await this.policy.authorize(actor, 'account.manage', { type: 'user_account' });
    const scope = await this.policy.scopeFor(actor, 'account.manage');
    if (scope.kind !== 'all') return { items: [], next_cursor: null };
    const cursor = afterCursor(query.cursor);
    return this.run(async (tx) => {
      let select = tx.db
        .selectFrom('user_account')
        .select(ACCOUNT_COLUMNS)
        .where('id', '>', cursor);
      if (query.q)
        select = select.where(
          'login_id',
          'ilike',
          `%${query.q.normalize('NFC').replace(/[\\%_]/g, '\\$&')}%`,
        );
      return page(
        await select
          .orderBy('id')
          .limit(query.limit + 1)
          .execute(),
        query.limit,
      );
    });
  }
  private selfRoleChange() {
    return new AppError(
      403,
      'SEPARATION_OF_DUTIES',
      'Không tự thay đổi vai trò của chính mình; nhờ quản trị viên khác',
    );
  }
  async create(actor: Actor, body: CreateAccountDto, key?: string, requestId?: string) {
    id(body.person_id);
    const login = body.login_id.normalize('NFC').trim().toLowerCase();
    if (!login || login.length > 100) throw bad();
    // Nobody receives this random credential. First usable credential comes from PATCH reset.
    const passwordHash = await hashPassword(randomBytes(24).toString('base64url'));
    return this.run(async (tx) => {
      await this.authorize(tx, actor, 'account.manage');
      const replay = await this.replay(tx, actor, 'POST /api/v1/accounts', body, key);
      if (replay?.kind === 'replay')
        return replay.body as {
          account: {
            id: string;
            person_id: string;
            login_id: string;
            status: 'active' | 'locked' | 'disabled';
          };
        };
      const account = await tx.db
        .insertInto('user_account')
        .values({
          person_id: body.person_id,
          login_id: login,
          password_hash: passwordHash,
          password_changed_at: this.clock.now(),
          created_at: this.clock.now(),
          created_by: actor.userId,
        })
        .returning(ACCOUNT_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.flag.require(tx, account.id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'account.create',
        objectType: 'user_account',
        objectId: account.id,
        correlationId: requestId,
        after: { status: account.status },
      });
      const result = { account };
      if (key !== undefined) await this.idem.complete(tx, key, 201, result);
      return result;
    });
  }
  async patch(actor: Actor, accountId: string, body: PatchAccountDto, requestId?: string) {
    id(accountId);
    const reset = body.reset_password === true;
    if (
      (reset ? 1 : 0) + (body.status !== undefined ? 1 : 0) !== 1 ||
      (body.reset_password !== undefined && !reset)
    )
      throw bad();
    if (reset && accountId === actor.userId)
      throw new AppError(403, 'FORBIDDEN', 'Dùng chức năng đổi mật khẩu cho tài khoản của mình');
    return this.run(async (tx) => {
      await this.authorize(tx, actor, 'account.manage', accountId);
      const before = await tx.db
        .selectFrom('user_account')
        .select(ACCOUNT_COLUMNS)
        .where('id', '=', accountId)
        .executeTakeFirstOrThrow();
      const temporary = reset ? randomBytes(24).toString('base64url') : undefined;
      const account = await tx.db
        .updateTable('user_account')
        .set(
          reset
            ? {
                password_hash: await hashPassword(temporary!),
                password_changed_at: this.clock.now(),
                failed_count: 0,
                locked_until: null,
              }
            : {
                status: body.status!,
                ...(body.status === 'active' ? { failed_count: 0, locked_until: null } : {}),
              },
        )
        .where('id', '=', accountId)
        .returning(ACCOUNT_COLUMNS)
        .executeTakeFirstOrThrow();
      if (!reset && before.status === 'active' && account.status !== 'active')
        await this.assertSysadminRemains(tx, this.clock.today());
      await this.revoke(tx, accountId, reset ? 'password_reset' : 'account_status_change');
      if (reset) await this.flag.require(tx, accountId);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: reset
          ? 'account.password_reset'
          : body.status === 'active'
            ? 'account.unlock'
            : 'account.lock',
        objectType: 'user_account',
        objectId: accountId,
        correlationId: requestId,
        ...(reset ? {} : { before: { status: before.status }, after: { status: account.status } }),
      });
      return { account, ...(temporary === undefined ? {} : { temporary_password: temporary }) };
    });
  }
  async roles(actor: Actor, accountId: string, query: PageDto) {
    id(accountId);
    await this.policy.authorize(actor, 'role.assign', { type: 'user_account', id: accountId });
    const scope = await this.policy.scopeFor(actor, 'role.assign');
    if (scope.kind !== 'all') return { items: [], next_cursor: null };
    const cursor = afterCursor(query.cursor);
    return this.run(async (tx) => {
      const user = await tx.db
        .selectFrom('user_account')
        .select('id')
        .where('id', '=', accountId)
        .executeTakeFirst();
      if (!user) throw notFound();
      const rows = await this.roleSelect(tx)
        .where('user_id', '=', accountId)
        .where('id', '>', cursor)
        .orderBy('id')
        .limit(query.limit + 1)
        .execute();
      return page(rows, query.limit);
    });
  }
  private roleSelect(tx: TxContext) {
    return tx.db
      .selectFrom('role_assignment')
      .select([
        'id',
        'user_id',
        'role_code',
        'scope',
        'building_id',
        'unit_id',
        sql<string>`to_char(valid_from, 'YYYY-MM-DD')`.as('valid_from'),
        sql<string | null>`to_char(valid_to, 'YYYY-MM-DD')`.as('valid_to'),
      ]);
  }
  async grant(
    actor: Actor,
    accountId: string,
    body: GrantRoleDto,
    key?: string,
    requestId?: string,
  ) {
    id(accountId);
    if (
      (body.scope === 'global' && (body.building_id !== undefined || body.unit_id !== undefined)) ||
      (body.scope === ADMIN_SCOPES.building && (!body.building_id || body.unit_id !== undefined)) ||
      (body.scope === ADMIN_SCOPES.unit && !body.unit_id) ||
      (body.valid_to && body.valid_to < body.valid_from)
    )
      throw bad();
    if (body.building_id !== undefined) id(body.building_id);
    if (body.unit_id !== undefined) id(body.unit_id);
    if (accountId === actor.userId) throw this.selfRoleChange();
    // Resident rights come from `residency` (S01-2); Policy ignores RESIDENT in role_assignment.
    if (body.role_code === 'RESIDENT') throw invalid('Quyền cư dân được cấp theo cư trú');
    if (GLOBAL_ONLY_ROLES.has(body.role_code) && body.scope !== ADMIN_SCOPES.global)
      throw invalid('Vai trò này chỉ có phạm vi toàn dự án');
    // Existence of the building/unit is enforced by the FKs (23503 -> 422): auth must not read res tables.
    // A unit scope carries the unit only; Policy ignores a building on it, so none is accepted.
    if (body.scope === ADMIN_SCOPES.unit && body.building_id !== undefined) throw invalid();
    return this.run(async (tx) => {
      await this.authorize(tx, actor, 'role.assign', accountId);
      const replay = await this.replay(
        tx,
        actor,
        `POST /api/v1/accounts/${accountId}/roles`,
        body,
        key,
      );
      if (replay?.kind === 'replay') return replay.body;
      const inserted = await tx.db
        .insertInto('role_assignment')
        .values({
          user_id: accountId,
          role_code: body.role_code,
          scope: body.scope,
          building_id: body.building_id ?? null,
          unit_id: body.unit_id ?? null,
          valid_from: date(body.valid_from),
          valid_to: body.valid_to ? date(body.valid_to) : null,
          granted_by: actor.userId,
          created_at: this.clock.now(),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.revoke(tx, accountId, 'role_change');
      const role = await this.roleSelect(tx)
        .where('id', '=', inserted.id)
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'role.assign',
        objectType: 'role_assignment',
        objectId: role.id,
        correlationId: requestId,
        after: { ...body, user_id: accountId },
      });
      if (key !== undefined) await this.idem.complete(tx, key, 201, role);
      return role;
    });
  }
  async end(
    actor: Actor,
    accountId: string,
    assignmentId: string,
    validTo: string,
    requestId?: string,
  ) {
    id(accountId);
    id(assignmentId);
    if (accountId === actor.userId) throw this.selfRoleChange();
    return this.run(async (tx) => {
      await this.authorize(tx, actor, 'role.assign', accountId);
      const before = await this.roleSelect(tx)
        .where('id', '=', assignmentId)
        .where('user_id', '=', accountId)
        .executeTakeFirst();
      if (!before) throw notFound();
      if (validTo < before.valid_from || (before.valid_to && validTo > before.valid_to))
        throw conflict();
      // No silent rewrite of history: at most yesterday (or the start date when later).
      const earliest = addDays(this.clock.today(), -1);
      if (validTo < (before.valid_from > earliest ? before.valid_from : earliest))
        throw invalid('Ngày kết thúc không được lùi quá ngày hôm qua');
      await tx.db
        .updateTable('role_assignment')
        .set({ valid_to: date(validTo) })
        .where('id', '=', assignmentId)
        .where('user_id', '=', accountId)
        .execute();
      if (before.role_code === 'SYSADMIN' && before.scope === 'global') {
        const next = addDays(validTo, 1);
        await this.assertSysadminRemains(tx, next > this.clock.today() ? next : this.clock.today());
      }
      await this.revoke(tx, accountId, 'role_change');
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'role.revoke',
        objectType: 'role_assignment',
        objectId: assignmentId,
        correlationId: requestId,
        before: { valid_to: before.valid_to },
        after: { valid_to: validTo },
      });
      return { ...before, valid_to: validTo };
    });
  }
}
