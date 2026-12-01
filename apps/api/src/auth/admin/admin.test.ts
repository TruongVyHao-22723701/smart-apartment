import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../app.setup';
import {
  AuditService,
  Clock,
  FixedClock,
  IdempotencyService,
  type TxContext,
} from '../../platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../platform/ratelimit/rate-limit.config';
import type { DB } from '../../platform/db/schema';
import { PasswordChangeFlag } from '../password-change-flag';
import { hashPassword, verifyPassword } from '../password';
import { AccountAdminService } from './admin.service';
import { ActorLoader, type Actor, PolicyEnforcer, PolicyPort } from '../policy';
import { sha256 } from '../session.service';

const ORIGIN = 'https://smart-apartment.local';
const secret = ['synthetic', 'admin', 'integration', 'value'].join('-');
const COOKIE = '__Host-sa_sid=';
const FIXED_TIME = '2026-11-02T03:00:00Z';
// Intentionally fail, not skip: this is the task's explicit real-PG acceptance gate.
describe('L0B-1 real PostgreSQL: NT-I1/I2, AUTH-RV-01', { timeout: 30_000 }, () => {
  const clock = new FixedClock(new Date(FIXED_TIME));
  let pool: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let admin: { id: string; login: string };
  let normal: { id: string; login: string };
  const logs: string[] = [];
  const requireFlag = vi.fn<(tx: TxContext, userId: string) => Promise<void>>(async () => {});
  // The shared dev DB may already carry the person FK of a later slice; create the row when the table exists.
  async function person(): Promise<string> {
    const table = await sql<{
      t: string | null;
    }>`select to_regclass('public.person')::text as t`.execute(db);
    if (!table.rows[0]!.t)
      return String(BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 12)}`));
    const row = await sql<{
      id: string;
    }>`insert into person (full_name) values ('Test.Admin') returning id::text`.execute(db);
    return row.rows[0]!.id;
  }
  async function fixture(role?: string, scope: 'global' | 'building' = 'global') {
    const login = `synthetic.${randomUUID()}@example.test`;
    const row = await db
      .insertInto('user_account')
      .values({
        person_id: await person(),
        login_id: login,
        password_hash: await hashPassword(secret),
        password_changed_at: clock.now(),
        created_at: clock.now(),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    if (role) {
      const building =
        scope === 'building'
          ? await db.selectFrom('building').select('id').executeTakeFirstOrThrow()
          : undefined;
      await db
        .insertInto('role_assignment')
        .values({
          user_id: row.id,
          role_code: role,
          scope,
          building_id: building?.id ?? null,
          valid_from: new Date('2026-01-01T00:00:00Z'),
          granted_by: row.id,
        })
        .execute();
    }
    return { id: row.id, login };
  }
  async function login(user: { login: string }, password = secret) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: user.login, password })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    return {
      cookie: cookies.map((c) => c.split(';')[0]).join('; '),
      csrf: response.body.csrf_token as string,
    };
  }
  type Session = Awaited<ReturnType<typeof login>>;
  function write(session: Session, method: 'post' | 'patch' | 'delete', path: string) {
    return request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf);
  }
  async function actor(session: Session): Promise<Actor> {
    const token = session.cookie
      .split('; ')
      .find((c) => c.startsWith(COOKIE))!
      .slice(COOKIE.length);
    return app.get(ActorLoader).load({
      userId: admin.id,
      idHash: sha256(token),
      csrfHash: '',
      mustChangePassword: false,
    });
  }
  beforeAll(async () => {
    if (!process.env.DATABASE_URL)
      throw new Error('DATABASE_URL is required for the admin integration suite');
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const module = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: process.env.DATABASE_URL,
          logStream: new Writable({
            write(chunk, _enc, done) {
              logs.push(String(chunk));
              done();
            },
          }),
          auth: {
            hashKey: Buffer.alloc(32, 8),
            sessionIdleMs: 1_800_000,
            sessionAbsoluteMs: 43_200_000,
            lockMs: 900_000,
            maxFailedLogins: 5,
            allowedOrigins: [ORIGIN],
          },
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      // The frozen test clock never leaves the HTTP rate-limit window (L0B-3), which this suite does
      // not cover (test/auth/ratelimit.test.ts does).
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '100000',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '100000',
          RATE_LIMIT_WRITE_MAX: '100000',
          RATE_LIMIT_READ_MAX: '100000',
        }),
      )
      .overrideProvider(PasswordChangeFlag)
      .useValue({ require: requireFlag })
      .compile();
    app = module.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    admin = await fixture('SYSADMIN');
    normal = await fixture('ACCOUNTANT');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (db) await db.destroy();
  });

  it('NT-I1: refuses every admin route for non-SYSADMIN and a building-scoped SYSADMIN', async () => {
    for (const user of [normal, await fixture('SYSADMIN', 'building')]) {
      const session = await login(user);
      await request(app.getHttpServer())
        .get('/api/v1/accounts')
        .set('Cookie', session.cookie)
        .expect(403);
      await write(session, 'post', '/accounts')
        .send({ person_id: '9000001', login_id: 'no@example.test' })
        .expect(403);
      await write(session, 'patch', `/accounts/${normal.id}`)
        .send({ status: 'locked' })
        .expect(403);
      await request(app.getHttpServer())
        .get(`/api/v1/accounts/${normal.id}/roles`)
        .set('Cookie', session.cookie)
        .expect(403);
      await write(session, 'post', `/accounts/${normal.id}/roles`)
        .send({ role_code: 'SYSADMIN', scope: 'global', valid_from: '2026-01-01' })
        .expect(403);
      await write(session, 'delete', `/accounts/${normal.id}/roles/1`)
        .send({ valid_to: '2026-11-02' })
        .expect(403);
    }
  });
  it('creates/replays without exposing a credential and rejects duplicate/invalid input', async () => {
    const session = await login(admin);
    const key = randomUUID();
    const input = {
      person_id: await person(),
      login_id: `create.${randomUUID()}@example.test`,
    };
    requireFlag.mockClear();
    const created = await write(session, 'post', '/accounts')
      .set('Idempotency-Key', key)
      .send(input)
      .expect(201);
    expect(Object.keys(created.body)).toEqual(['account']);
    expect(requireFlag).toHaveBeenCalledTimes(1);
    expect(requireFlag.mock.calls[0]![0].db.isTransaction).toBe(true);
    const replay = await write(session, 'post', '/accounts')
      .set('Idempotency-Key', key)
      .send(input)
      .expect(201);
    expect(replay.body).toEqual(created.body);
    expect(requireFlag).toHaveBeenCalledTimes(1);
    await write(session, 'post', '/accounts').send(input).expect(409);
    await write(session, 'post', '/accounts')
      .send({ ...input, privileged: true })
      .expect(400);
    await write(session, 'patch', `/accounts/${created.body.account.id}`)
      .send({ status: 'active', reset_password: true })
      .expect(400);
    await write(session, 'patch', '/accounts/not-an-id').send({ status: 'active' }).expect(400);
    await write(session, 'patch', `/accounts/${created.body.account.id}`)
      .send({ status: null })
      .expect(400);
    const listed = await request(app.getHttpServer())
      .get('/api/v1/accounts?limit=1')
      .set('Cookie', session.cookie)
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.next_cursor).toBeTypeOf('string');
    await request(app.getHttpServer())
      .get('/api/v1/accounts?cursor=invalid!')
      .set('Cookie', session.cookie)
      .expect(400);
  });
  it('AUTH-RV-01: reset revokes same-timestamp sessions, clears temporary lock, keeps secrets out of stores/logs', async () => {
    const target = await fixture('TECH');
    const old = await login(target);
    const session = await login(admin);
    await db
      .updateTable('user_account')
      .set({ failed_count: 4, locked_until: new Date('2026-11-02T03:15:00Z') })
      .where('id', '=', target.id)
      .execute();
    requireFlag.mockClear();
    const reset = await write(session, 'patch', `/accounts/${target.id}`)
      .send({ reset_password: true })
      .expect(200);
    expect(reset.headers['cache-control']).toBe('no-store');
    const temporary = reset.body.temporary_password as string;
    expect(temporary.length).toBeGreaterThanOrEqual(16);
    expect(requireFlag).toHaveBeenCalledTimes(1);
    expect(requireFlag.mock.calls[0]![1]).toBe(target.id);
    expect(requireFlag.mock.calls[0]![0].db.isTransaction).toBe(true);
    const user = await db
      .selectFrom('user_account')
      .selectAll()
      .where('id', '=', target.id)
      .executeTakeFirstOrThrow();
    expect(user.failed_count).toBe(0);
    expect(user.locked_until).toBeNull();
    expect(await verifyPassword(user.password_hash, temporary)).toBe(true);
    const oldSessions = await db
      .selectFrom('auth_session')
      .selectAll()
      .where('user_id', '=', target.id)
      .execute();
    expect(
      oldSessions.every((s) => s.created_at.getTime() === user.password_changed_at.getTime()),
    ).toBe(true);
    expect(oldSessions.every((s) => s.revoked_reason === 'password_reset')).toBe(true);
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', old.cookie).expect(401);
    await login(target, temporary);
    await write(session, 'patch', `/accounts/${admin.id}`)
      .send({ reset_password: true })
      .expect(403);
    const audits = await db
      .selectFrom('audit_log')
      .selectAll()
      .where('object_id', '=', target.id)
      .where('object_type', '=', 'user_account')
      .execute();
    expect(audits.some((a) => a.action === 'account.password_reset')).toBe(true);
    const idem = await db.selectFrom('idempotency_key').selectAll().execute();
    const captured = JSON.stringify({ audits, idem, logs });
    expect(captured.includes(temporary)).toBe(false);
    expect(JSON.stringify(audits).includes(target.login)).toBe(false);
  });
  it('rolls back account/reset/audit when the flag port fails inside the transaction', async () => {
    const session = await login(admin);
    const target = await fixture('TECH');
    const before = await db
      .selectFrom('user_account')
      .select('password_hash')
      .where('id', '=', target.id)
      .executeTakeFirstOrThrow();
    requireFlag.mockRejectedValueOnce(new Error('synthetic flag failure'));
    await write(session, 'patch', `/accounts/${target.id}`)
      .send({ reset_password: true })
      .expect(500);
    const after = await db
      .selectFrom('user_account')
      .select('password_hash')
      .where('id', '=', target.id)
      .executeTakeFirstOrThrow();
    expect(after.password_hash === before.password_hash).toBe(true);
    const input = { person_id: await person(), login_id: `rollback.${randomUUID()}@example.test` };
    requireFlag.mockRejectedValueOnce(new Error('synthetic flag failure'));
    await write(session, 'post', '/accounts').send(input).expect(500);
    const rows = await db
      .selectFrom('user_account')
      .select('id')
      .where('login_id', '=', input.login_id)
      .execute();
    expect(rows).toHaveLength(0);
  });
  it('NT-I2: role changes audit and revoke sessions; D-093 dates remain inclusive', async () => {
    const session = await login(admin);
    const target = await fixture();
    const before = await login(target);
    const body = { role_code: 'TECH', scope: 'global', valid_from: '2026-01-01' };
    const key = randomUUID();
    const grant = await write(session, 'post', `/accounts/${target.id}/roles`)
      .set('Idempotency-Key', key)
      .send(body)
      .expect(201);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', before.cookie)
      .expect(401);
    const replay = await write(session, 'post', `/accounts/${target.id}/roles`)
      .set('Idempotency-Key', key)
      .send(body)
      .expect(201);
    expect(replay.body).toEqual(grant.body);
    const renewed = await login(target);
    await write(session, 'delete', `/accounts/${target.id}/roles/${grant.body.id}`)
      .send({ valid_to: '2026-11-02' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', renewed.cookie)
      .expect(401);
    const latest = await login(target);
    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', latest.cookie)
      .expect(200);
    expect(me.body.roles.some((r: { role_code: string }) => r.role_code === 'TECH')).toBe(true);
    await write(session, 'delete', `/accounts/${normal.id}/roles/${grant.body.id}`)
      .send({ valid_to: '2026-11-02' })
      .expect(404);
    const audits = await db
      .selectFrom('audit_log')
      .selectAll()
      .where('object_type', '=', 'role_assignment')
      .where('object_id', '=', grant.body.id)
      .execute();
    expect(audits.map((a) => a.action)).toEqual(['role.assign', 'role.revoke']);
    expect(JSON.stringify(audits).includes(target.login)).toBe(false);
  });
  it('rejects bad scope/date shape, unknown references, missing CSRF and a stale privileged actor', async () => {
    const session = await login(admin);
    await write(session, 'post', `/accounts/${normal.id}/roles`)
      .send({ role_code: 'TECH', scope: 'global', building_id: '1', valid_from: '2026-01-01' })
      .expect(400);
    await write(session, 'post', `/accounts/${normal.id}/roles`)
      .send({
        role_code: 'TECH',
        scope: 'building',
        building_id: '9223372036854775807',
        valid_from: '2026-01-01',
      })
      .expect(422);
    await request(app.getHttpServer())
      .patch(`/api/v1/accounts/${normal.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', session.cookie)
      .send({ status: 'locked' })
      .expect(403);
    const privileged = await actor(session);
    await db
      .updateTable('role_assignment')
      .set({ valid_to: new Date('2026-01-02T00:00:00Z') })
      .where('user_id', '=', admin.id)
      .execute();
    await expect(
      app.get(AccountAdminService).patch(privileged, normal.id, { status: 'locked' }),
    ).rejects.toMatchObject({ status: 403 });
    await db
      .updateTable('role_assignment')
      .set({ valid_to: null })
      .where('user_id', '=', admin.id)
      .execute();
  });
  it('locking an account revokes all sessions and unlocking permits login again', async () => {
    const session = await login(admin);
    const target = await fixture();
    const old = await login(target);
    await write(session, 'patch', `/accounts/${target.id}`).send({ status: 'locked' }).expect(200);
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', old.cookie).expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: target.login, password: secret })
      .expect(401);
    await write(session, 'patch', `/accounts/${target.id}`).send({ status: 'active' }).expect(200);
    await login(target);
  });

  it('L1-02: validates role/scope shape and references', async () => {
    const session = await login(admin);
    const target = await fixture();
    const post = (body: object) =>
      write(session, 'post', `/accounts/${target.id}/roles`).send({
        valid_from: '2026-01-01',
        ...body,
      });
    const building = await db.selectFrom('building').select('id').executeTakeFirstOrThrow();
    await post({ role_code: 'RESIDENT', scope: 'global' }).expect(422);
    await post({ role_code: 'SYSADMIN', scope: 'building', building_id: building.id }).expect(422);
    await post({ role_code: 'BQT_REP', scope: 'building', building_id: building.id }).expect(422);
    await post({ role_code: 'TECH', scope: 'unit', unit_id: '9223372036854775807' }).expect(422);
    const unit = await db
      .insertInto('unit')
      .values({ building_id: building.id, floor: 1, code: `Test.${randomUUID().slice(0, 12)}` })
      .returning(['id', 'building_id'])
      .executeTakeFirstOrThrow();
    await post({
      role_code: 'TECH',
      scope: 'unit',
      unit_id: unit.id,
      building_id: building.id,
    }).expect(422);
    const ok = await post({ role_code: 'TECH', scope: 'unit', unit_id: unit.id }).expect(201);
    expect(ok.body.unit_id).toBe(unit.id);
    await post({ role_code: 'TECH', scope: 'building', building_id: building.id }).expect(201);
  });

  it('L1-05: nobody changes their own roles', async () => {
    const session = await login(admin);
    await write(session, 'post', `/accounts/${admin.id}/roles`)
      .send({ role_code: 'TECH', scope: 'global', valid_from: '2026-01-01' })
      .expect(403)
      .expect((r) => expect(r.body.code).toBe('SEPARATION_OF_DUTIES'));
    const own = await db
      .selectFrom('role_assignment')
      .select('id')
      .where('user_id', '=', admin.id)
      .executeTakeFirstOrThrow();
    await write(session, 'delete', `/accounts/${admin.id}/roles/${own.id}`)
      .send({ valid_to: '2026-11-02' })
      .expect(403)
      .expect((r) => expect(r.body.code).toBe('SEPARATION_OF_DUTIES'));
  });

  it('L1-04: valid_to cannot be moved further back than yesterday', async () => {
    const session = await login(admin);
    const target = await fixture();
    const grant = await write(session, 'post', `/accounts/${target.id}/roles`)
      .send({ role_code: 'TECH', scope: 'global', valid_from: '2026-01-01' })
      .expect(201);
    const path = `/accounts/${target.id}/roles/${grant.body.id}`;
    await write(session, 'delete', path).send({ valid_to: '2026-03-01' }).expect(422);
    await write(session, 'delete', path).send({ valid_to: '2026-11-01' }).expect(200);
  });

  describe('L1-01: last SYSADMIN protection', () => {
    // Shared dev DB: the service runs in ONE transaction that first expires every other project-wide
    // SYSADMIN grant and is always rolled back, so nothing of other users is ever committed.
    class Rollback extends Error {}
    function isolatedService(keep: string[]) {
      const isolated = {
        run: async <T>(work: (tx: TxContext) => Promise<T>): Promise<T> => {
          let result!: { ok: true; value: T } | { ok: false; error: unknown };
          try {
            await db.transaction().execute(async (trx) => {
              await trx
                .updateTable('role_assignment')
                .set({ valid_to: new Date('2026-01-01T00:00:00Z') })
                .where('role_code', '=', 'SYSADMIN')
                .where('scope', '=', 'global')
                .where('user_id', 'not in', keep)
                .execute();
              try {
                result = { ok: true, value: await work({ db: trx }) };
              } catch (error) {
                result = { ok: false, error };
              }
              throw new Rollback();
            });
          } catch (error) {
            if (!(error instanceof Rollback)) throw error;
          }
          if (!result.ok) throw result.error;
          return result.value;
        },
      };
      const get = <C>(token: abstract new (...args: never[]) => C) => app.get(token as never) as C;
      return new AccountAdminService(
        isolated as never,
        get(PolicyEnforcer),
        get(Clock),
        get(AuditService),
        get(IdempotencyService),
        get(PasswordChangeFlag),
        get(PolicyPort),
      );
    }
    const asUser = (userId: string): Actor => ({ userId, personId: '1', assignments: [] });

    it('refuses self-lock/disable of the last SYSADMIN', async () => {
      const b = await fixture('SYSADMIN');
      const lone = isolatedService([b.id]);
      await expect(lone.patch(asUser(b.id), b.id, { status: 'locked' })).rejects.toMatchObject({
        status: 409,
        code: 'STATE_CONFLICT',
      });
      await expect(lone.patch(asUser(b.id), b.id, { status: 'disabled' })).rejects.toMatchObject({
        status: 409,
      });
      // Locking an unrelated account stays allowed, and a second holder lets B lock itself.
      await expect(
        lone.patch(asUser(b.id), normal.id, { status: 'locked' }),
      ).resolves.toMatchObject({ account: { status: 'locked' } });
      const a = await fixture('SYSADMIN');
      await expect(
        isolatedService([a.id, b.id]).patch(asUser(b.id), b.id, { status: 'locked' }),
      ).resolves.toMatchObject({ account: { status: 'locked' } });
    });
    it('refuses ending the grant that would leave nobody tomorrow', async () => {
      const a = await fixture('SYSADMIN');
      const b = await fixture('SYSADMIN');
      // B's own grant expires today, so after A's grant ends nobody holds it tomorrow.
      await db
        .updateTable('role_assignment')
        .set({ valid_to: new Date('2026-11-02T00:00:00Z') })
        .where('user_id', '=', b.id)
        .execute();
      const grantA = await db
        .selectFrom('role_assignment')
        .select('id')
        .where('user_id', '=', a.id)
        .executeTakeFirstOrThrow();
      await expect(
        isolatedService([a.id, b.id]).end(asUser(b.id), a.id, grantA.id, '2026-11-02'),
      ).rejects.toMatchObject({ status: 409, code: 'STATE_CONFLICT' });
      // With a third open-ended holder the same change is allowed.
      const c = await fixture('SYSADMIN');
      await expect(
        isolatedService([a.id, b.id, c.id]).end(asUser(b.id), a.id, grantA.id, '2026-11-02'),
      ).resolves.toMatchObject({ valid_to: '2026-11-02' });
    });
    it('mutual concurrent locks complete without deadlock and leave a holder', async () => {
      const a = await fixture('SYSADMIN');
      const b = await fixture('SYSADMIN');
      const [sa, sb] = [await login(a), await login(b)];
      const results = await Promise.all([
        write(sa, 'patch', `/accounts/${b.id}`).send({ status: 'locked' }),
        write(sb, 'patch', `/accounts/${a.id}`).send({ status: 'locked' }),
      ]);
      expect(results.every((r) => [200, 401].includes(r.status))).toBe(true);
      const active = await db
        .selectFrom('user_account')
        .select('id')
        .where('id', 'in', [a.id, b.id])
        .where('status', '=', 'active')
        .execute();
      expect(active.length).toBeGreaterThanOrEqual(1);
    });
  });
});
