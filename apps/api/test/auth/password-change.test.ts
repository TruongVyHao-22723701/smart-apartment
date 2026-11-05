import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { ALLOW_WHILE_PASSWORD_CHANGE_KEY } from '../../src/auth/auth.guard';
import { verifyPassword } from '../../src/auth/password';
import { Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// CR-004 (D-107) NT-F8…F11 against a real PostgreSQL, through the HTTP API and the real flag.
const MINUTE = 60_000;
const ORIGIN = 'http://localhost:5173';
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 9),
  allowedOrigins: [ORIGIN],
};
// Synthetic test values, built in parts so the secret scan does not read them as real ones.
const START = ['khoi-tao', 'tong-hop', '2026'].join('-');
const CHOSEN = ['mat-khau', 'moi-dai', 'tong-hop', '2026'].join('-');
const AGAIN = ['mat-khau', 'khac-nua', 'tong-hop', '2026'].join('-');

describe.skipIf(!hasDb)('forced password change (CR-004, NT-F8…F11)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  const logLines: string[] = [];
  let pool: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let admin: { id: string; loginId: string };

  async function createUser(opts: { flagged?: boolean; role?: string } = {}) {
    const loginId = `cr004.${randomUUID().slice(0, 12)}@example.test`;
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: await insertPerson(pool),
        login_id: loginId,
        password_hash: await hashPassword(START),
        password_changed_at: clock.now(),
        must_change_password: opts.flagged ?? false,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('role_assignment')
      .values({
        user_id: user.id,
        role_code: opts.role ?? 'ACCOUNTANT',
        valid_from: new Date('2026-01-01T00:00:00Z'),
        granted_by: user.id,
      })
      .execute();
    return { id: user.id, loginId };
  }

  const http = () => request(app.getHttpServer());
  type Browser = { cookie: string; csrf: string };
  async function login(
    loginId: string,
    password = START,
  ): Promise<Browser & { body: Record<string, unknown> }> {
    const res = await http()
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: loginId, password })
      .expect(200);
    return { ...cookiesOf(res), body: res.body };
  }
  function cookiesOf(res: request.Response): Browser {
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }
  const write = (b: Browser, method: 'post' | 'patch', path: string) =>
    http()
      [method](`/api/v1${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', b.cookie)
      .set('X-CSRF-Token', b.csrf);
  const get = (b: Browser, path: string) => http().get(`/api/v1${path}`).set('Cookie', b.cookie);
  const change = (b: Browser, current: string, next: string) =>
    write(b, 'post', '/auth/password').send({ current_password: current, new_password: next });
  const row = (id: string) =>
    db.selectFrom('user_account').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const logStream = new Writable({
      write(chunk, _enc, done) {
        logLines.push(...String(chunk).trim().split('\n'));
        done();
      },
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot({ databaseUrl: appUrl!, logStream, auth: CONFIG })],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '100000',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '100000',
          RATE_LIMIT_WRITE_MAX: '100000',
          RATE_LIMIT_READ_MAX: '100000',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    admin = await createUser({ role: 'SYSADMIN' });
  });
  afterAll(async () => {
    await app.close();
    await db.destroy();
  });

  it('exactly three routes are allowed while the flag is set: password, logout, me', () => {
    const allowed: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const wrapper of module.controllers.values()) {
        const proto = wrapper.metatype?.prototype as Record<string, unknown> | undefined;
        if (!proto) continue;
        for (const name of Object.getOwnPropertyNames(proto)) {
          const handler = proto[name];
          if (
            typeof handler === 'function' &&
            Reflect.getMetadata(ALLOW_WHILE_PASSWORD_CHANGE_KEY, handler)
          )
            allowed.push(`${wrapper.metatype!.name}.${name}`);
        }
      }
    }
    expect(allowed.sort()).toEqual([
      'AuthController.changePassword',
      'AuthController.logout',
      'AuthController.me',
    ]);
  });

  it('NT-F8: with the flag set, business routes are 403 PASSWORD_CHANGE_REQUIRED; me and logout still work', async () => {
    const user = await createUser({ flagged: true, role: 'SYSADMIN' });
    const session = await login(user.loginId);
    expect(session.body.must_change_password).toBe(true);

    const read = await get(session, '/accounts').expect(403);
    expect(read.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const wrote = await write(session, 'post', '/accounts')
      .send({ person_id: '1', login_id: 'x@example.test' })
      .expect(403);
    expect(wrote.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    // CSRF is checked before the flag: a write without the token is CSRF_INVALID, not the flag's 403.
    const noToken = await http()
      .post('/api/v1/accounts')
      .set('Origin', ORIGIN)
      .set('Cookie', session.cookie)
      .send({ person_id: '1', login_id: 'x@example.test' })
      .expect(403);
    expect(noToken.body.code).toBe('CSRF_INVALID');

    const me = await get(session, '/auth/me').expect(200);
    expect(me.body.must_change_password).toBe(true);
    await write(session, 'post', '/auth/logout').expect((res) => {
      expect(res.status).toBeLessThan(300);
    });
    await get(session, '/auth/me').expect(401);
  });

  it('NT-F9 + F9b: a reset ends both sessions (even at the same instant), flags the account, keeps the temporary password out of every store', async () => {
    const target = await createUser();
    const first = await login(target.loginId);
    const second = await login(target.loginId);
    const boss = await login(admin.loginId);

    const reset = await write(boss, 'patch', `/accounts/${target.id}`)
      .send({ reset_password: true })
      .expect(200);
    const temporary = reset.body.temporary_password as string;
    expect(temporary.length).toBeGreaterThanOrEqual(16);
    expect((await row(target.id)).must_change_password).toBe(true);

    // The clock is frozen: both sessions were created at password_changed_at (AUTH-RV-01).
    await get(first, '/auth/me').expect(401);
    await get(second, '/auth/me').expect(401);
    const revoked = await db
      .selectFrom('auth_session')
      .select('revoked_reason')
      .where('user_id', '=', target.id)
      .execute();
    expect(revoked.map((r) => r.revoked_reason)).toEqual(['password_reset', 'password_reset']);

    await http()
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: target.loginId, password: START })
      .expect(401);
    const again = await login(target.loginId, temporary);
    expect(again.body.must_change_password).toBe(true);

    // A new account is flagged too, and its response carries no credential at all.
    const key = randomUUID();
    const created = await write(boss, 'post', '/accounts')
      .set('Idempotency-Key', key)
      .send({
        person_id: await insertPerson(pool),
        login_id: `new.${randomUUID().slice(0, 8)}@example.test`,
      })
      .expect(201);
    expect(JSON.stringify(created.body)).not.toMatch(/password/i);
    expect((await row(created.body.account.id)).must_change_password).toBe(true);

    // Scan: the temporary password is in no audit row, no idempotency row, no log line.
    const audit = await db
      .selectFrom('audit_log')
      .selectAll()
      .where('object_id', '=', target.id)
      .execute();
    expect(audit.some((a) => a.action === 'account.password_reset')).toBe(true);
    expect(JSON.stringify(audit)).not.toContain(temporary);
    const idem = await db.selectFrom('idempotency_key').selectAll().execute();
    expect(JSON.stringify(idem)).not.toContain(temporary);
    expect(logLines.filter((l) => l.includes(temporary))).toEqual([]);

    // F9b: nobody resets their own account; nothing changes.
    const beforeSelf = (await row(admin.id)).password_hash;
    const self = await write(boss, 'patch', `/accounts/${admin.id}`)
      .send({ reset_password: true })
      .expect(403);
    expect(self.body.code).toBe('FORBIDDEN');
    expect((await row(admin.id)).password_hash).toBe(beforeSelf);
    expect((await row(admin.id)).must_change_password).toBe(false);
  });

  it('NT-F11: a successful change clears the flag, ends every other session, issues a new cookie and CSRF', async () => {
    const user = await createUser({ flagged: true });
    const here = await login(user.loginId);
    const other = await login(user.loginId);

    const res = await change(here, START, CHOSEN).expect(200);
    expect(res.body.must_change_password).toBe(false);
    const fresh = cookiesOf(res);
    expect(fresh.cookie).not.toBe(here.cookie);
    expect(fresh.csrf).not.toBe(here.csrf);
    expect(res.headers['cache-control']).toBe('no-store');

    const after = await row(user.id);
    expect(after.must_change_password).toBe(false);
    expect(await verifyPassword(after.password_hash, CHOSEN)).toBe(true);
    // Same frozen instant as the new session: only the explicit revocation separates them.
    await get(here, '/auth/me').expect(401);
    await get(other, '/auth/me').expect(401);
    const me = await get(fresh, '/auth/me').expect(200);
    expect(me.body.must_change_password).toBe(false);
    // An ACCOUNTANT may not list accounts, but the answer is the Policy's, no longer the flag's.
    const denied = await get(fresh, '/accounts').expect(403);
    expect(denied.body.code).toBe('FORBIDDEN');

    const reasons = await db
      .selectFrom('auth_session')
      .select(['revoked_reason', 'revoked_at'])
      .where('user_id', '=', user.id)
      .execute();
    expect(reasons.filter((r) => r.revoked_reason === 'password_change')).toHaveLength(2);
    expect(reasons.filter((r) => r.revoked_at === null)).toHaveLength(1);

    await http()
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: user.loginId, password: START })
      .expect(401);
    await login(user.loginId, CHOSEN);

    const audit = await db
      .selectFrom('audit_log')
      .select('action')
      .where('object_id', '=', user.id)
      .execute();
    expect(audit.map((a) => a.action)).toContain('auth.password_changed');
    expect(logLines.filter((l) => l.includes(CHOSEN) || l.includes(START))).toEqual([]);
  });

  it('refuses a weak new password (422, no lockout count) and the same password', async () => {
    const user = await createUser({ flagged: true });
    const session = await login(user.loginId);
    const cases: [string, string][] = [
      ['too short', 'Ngan-1'],
      ['common', 'password123456'],
      ['repeated', 'a'.repeat(20)],
      ['same as current', START],
    ];
    for (const [label, candidate] of cases) {
      const res = await change(session, START, candidate).expect(422);
      expect(res.body.code, label).toBe('PASSWORD_INVALID');
    }
    const after = await row(user.id);
    expect(after.failed_count).toBe(0);
    expect(after.must_change_password).toBe(true);
    expect(await verifyPassword(after.password_hash, START)).toBe(true);
    // The session survives and can still change the password.
    await change(session, START, AGAIN).expect(200);
  });

  it('NT-F10: five wrong current passwords give 422 each, lock the account and end every session', async () => {
    const user = await createUser({ flagged: true });
    const session = await login(user.loginId);
    const spare = await login(user.loginId);
    for (let i = 1; i <= 4; i++) {
      const res = await change(session, 'sai-mat-khau-hien-tai', CHOSEN).expect(422);
      expect(res.body.code).toBe('PASSWORD_INVALID');
      expect((await row(user.id)).failed_count).toBe(i);
    }
    await change(session, 'sai-mat-khau-hien-tai', CHOSEN).expect(422);
    const locked = await row(user.id);
    expect(locked.locked_until).not.toBeNull();
    expect(locked.must_change_password).toBe(true);
    expect(await verifyPassword(locked.password_hash, START)).toBe(true);
    await get(session, '/auth/me').expect(401);
    await get(spare, '/auth/me').expect(401);
    await http()
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: user.loginId, password: START })
      .expect(401);
    const audit = await db
      .selectFrom('audit_log')
      .select('action')
      .where('object_id', '=', user.id)
      .execute();
    expect(audit.filter((a) => a.action === 'auth.account_temp_locked')).toHaveLength(1);
  });

  it('C4C-01: while the account is locked a live session gets no free guesses, even with the right password', async () => {
    const user = await createUser({ flagged: true });
    const session = await login(user.loginId);
    const lockedUntil = new Date(clock.now().getTime() + 15 * MINUTE);
    await db
      .updateTable('user_account')
      .set({ locked_until: lockedUntil, failed_count: 2 })
      .where('id', '=', user.id)
      .execute();
    const before = await row(user.id);
    for (const current of [START, 'sai-mat-khau-hien-tai']) {
      const res = await change(session, current, CHOSEN).expect(422);
      expect(res.body.code).toBe('PASSWORD_INVALID');
    }
    const after = await row(user.id);
    expect(after.failed_count).toBe(2);
    expect(after.password_hash).toBe(before.password_hash);
    expect(after.must_change_password).toBe(true);
  });

  it('NT-F10b: a reset that commits while a change waits for the row wins; the change is 409 and the flag stays', async () => {
    const user = await createUser({ flagged: true });
    const session = await login(user.loginId);
    const resetHash = await hashPassword(AGAIN);

    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM user_account WHERE id = $1 FOR UPDATE', [user.id]);
      // The change verifies the current password, then queues on the row lock.
      const pending = change(session, START, CHOSEN).then((res) => res);
      const waiting = async () => {
        for (let i = 0; i < 100; i++) {
          const { rows } = await pool.query('SELECT 1 FROM pg_locks WHERE NOT granted');
          if (rows.length > 0) return;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      };
      await waiting();
      await holder.query(
        'UPDATE user_account SET password_hash = $2, must_change_password = true WHERE id = $1',
        [user.id, resetHash],
      );
      await holder.query('COMMIT');
      const res = await pending;
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('STATE_CONFLICT');
    } finally {
      holder.release();
    }
    const after = await row(user.id);
    expect(after.must_change_password).toBe(true);
    expect(after.password_hash).toBe(resetHash);
  });
});
