import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../app.setup';
import { Clock, FixedClock, type TxContext } from '../../platform';
import type { DB } from '../../platform/db/schema';
import { PasswordChangeFlag } from '../password-change-flag';
import { hashPassword, verifyPassword } from '../password';
import { AccountAdminService } from './admin.service';
import { ActorLoader, type Actor } from '../policy';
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
  async function fixture(role?: string, scope: 'global' | 'building' = 'global') {
    const login = `synthetic.${randomUUID()}@example.test`;
    const row = await db
      .insertInto('user_account')
      .values({
        person_id: String(BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 12)}`)),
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
    return app.get(ActorLoader).load({ userId: admin.id, idHash: sha256(token), csrfHash: '' });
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
      person_id: String(BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 12)}`)),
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
    const input = { person_id: '9200000001', login_id: `rollback.${randomUUID()}@example.test` };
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
});
