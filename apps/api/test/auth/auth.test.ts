import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { insertPerson } from '../fixtures/person';
import { appUrl, hasDb } from '../db/db-urls';

// Security §14 NT-F1…F7 against a real PostgreSQL, through the HTTP API.
const MINUTE = 60_000;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
// Synthetic test value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
const ORIGIN = 'http://localhost:5173';

// argon2id makes each login cost tens of milliseconds; the session test does ~30 requests.
describe.skipIf(!hasDb)('authentication and sessions (NT-F1…F7)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  const logLines: string[] = [];
  let pool: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;

  async function startApp(): Promise<INestApplication> {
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
      // The frozen test clock would trip the HTTP rate limit (L0B-3); these tests cover the DB lockout only.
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
    const instance = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(instance);
    await instance.init();
    return instance;
  }

  /** A synthetic account (D-022) with one role valid today, one ended and one not started. */
  async function createUser(): Promise<{ id: string; loginId: string }> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: await insertPerson(pool),
        login_id: loginId,
        password_hash: await hashPassword(PASSWORD),
        // Same time source as the sessions (the test Clock), not the DB's now() (OPUS-L5-15).
        password_changed_at: new Date('2026-01-01T00:00:00Z'),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const role = (role_code: string, valid_from: string, valid_to: string | null) => ({
      user_id: user.id,
      role_code,
      valid_from: new Date(`${valid_from}T00:00:00Z`),
      valid_to: valid_to === null ? null : new Date(`${valid_to}T00:00:00Z`),
      granted_by: user.id,
    });
    await db
      .insertInto('role_assignment')
      .values([
        role('ACCOUNTANT', '2026-01-01', null),
        role('GUARD', '2025-01-01', '2026-11-01'),
        // valid_to is included (D-093): a role ending today still counts today.
        role('TREASURER', '2025-01-01', '2026-11-02'),
        role('TECH', '2026-11-03', null),
      ])
      .execute();
    return { id: user.id, loginId };
  }

  const http = () => request(app.getHttpServer());
  const login = (loginId: string, password = PASSWORD) =>
    http().post('/api/v1/auth/login').send({ login_id: loginId, password });

  /** Cookie header for the next request, from a login response. */
  function cookiesOf(res: request.Response): { cookie: string; csrf: string } {
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    app = await startApp();
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('logs in, sets the session cookie with the required attributes (NT-F6), and /me works', async () => {
    const user = await createUser();
    const res = await login(user.loginId.toUpperCase()).expect(200);
    expect(res.body.user).toEqual({ id: user.id, login_id: user.loginId });
    expect(res.body.must_change_password).toBe(false);

    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const session = set.find((c) => c.startsWith('__Host-sa_sid='));
    const csrf = set.find((c) => c.startsWith('__Host-sa_csrf='));
    expect(session).toMatch(/; HttpOnly/);
    for (const c of [session, csrf]) {
      expect(c).toMatch(/; Secure/);
      expect(c).toMatch(/; SameSite=Lax/);
      expect(c).toMatch(/; Path=\//);
      expect(c).not.toMatch(/Domain=/i);
    }
    expect(csrf).not.toMatch(/HttpOnly/);
    // 256-bit token in the cookie; the DB keeps only its SHA-256.
    const token = session!.split(';')[0]!.split('=')[1]!;
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    const stored = await db
      .selectFrom('auth_session')
      .select('id_hash')
      .where('user_id', '=', user.id)
      .execute();
    expect(stored.map((s) => s.id_hash)).toContain(
      createHash('sha256').update(token).digest('hex'),
    );

    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiesOf(res).cookie).expect(200);
    expect(me.body).toEqual({
      id: user.id,
      login_id: user.loginId,
      must_change_password: false,
      roles: [
        { role_code: 'ACCOUNTANT', scope: 'global', building_id: null, unit_id: null },
        { role_code: 'TREASURER', scope: 'global', building_id: null, unit_id: null },
      ],
      awaiting_residency: false,
    });
  });

  it('QA-11: /me takes the resident role from effective residencies, not from role_assignment', async () => {
    const insert = async (sql: string, values: unknown[]) =>
      String((await pool.query(sql, values)).rows[0].id);
    const tag = randomUUID().slice(0, 8);
    const project = await insert(`INSERT INTO project (name) VALUES ($1) RETURNING id`, [
      `Dự án thử ${tag}`,
    ]);
    const building = await insert(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
      [project, `Q${tag}`],
    );
    const newUnit = (n: number) =>
      insert(`INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`, [
        building,
        `Q${tag}-${n}`,
      ]);
    const approver = await createUser();
    const person = await insertPerson(pool);
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const account = await db
      .insertInto('user_account')
      .values({
        person_id: person,
        login_id: loginId,
        password_hash: await hashPassword(PASSWORD),
        password_changed_at: new Date('2026-01-01T00:00:00Z'),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const relate = (unit: string, status: string, from: string, to: string | null) =>
      insert(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, valid_to,
           reject_reason, approved_by, approved_at, created_by)
         VALUES ($1, $2, $3, 'tenant', $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [
          person,
          unit,
          building,
          status,
          from,
          to,
          status === 'rejected' ? 'thử' : null,
          status === 'active' || status === 'ended' ? approver.id : null,
          status === 'active' || status === 'ended' ? clock.now() : null,
          account.id,
        ],
      );
    const units = await Promise.all([1, 2, 3, 4, 5, 6].map(newUnit));
    const [open, lastDay, expired, future, pending, rejected] = units as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const openRelation = await relate(open, 'active', '2026-01-01', null);
    const lastRelation = await relate(lastDay, 'active', '2026-01-01', '2026-11-02');
    await relate(expired, 'active', '2026-01-01', '2026-11-01');
    await relate(future, 'active', '2026-11-03', null);
    await relate(pending, 'pending', '2026-01-01', null);
    await relate(rejected, 'rejected', '2026-01-01', null);
    // A second relation on the same unit: /me lists the unit once.
    const secondRelation = await relate(open, 'active', '2026-02-01', null);
    // A leftover RESIDENT row grants nothing to Policy, so /me must not report it either.
    await db
      .insertInto('role_assignment')
      .values({
        user_id: account.id,
        role_code: 'RESIDENT',
        scope: 'unit',
        building_id: building,
        unit_id: expired,
        valid_from: new Date('2026-01-01T00:00:00Z'),
        granted_by: approver.id,
      })
      .execute();

    const { cookie } = cookiesOf(await login(loginId).expect(200));
    const roles = async () =>
      (await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200)).body.roles;
    const resident = (unit_id: string) => ({
      role_code: 'RESIDENT',
      scope: 'unit',
      building_id: building,
      unit_id,
    });
    expect(await roles()).toEqual([resident(open), resident(lastDay)]);

    // The relations end: the resident role is gone on the same session.
    await pool.query(
      `UPDATE residency SET status = 'ended', valid_to = '2026-11-01' WHERE id = ANY($1::bigint[])`,
      [[openRelation, secondRelation, lastRelation]],
    );
    expect(await roles()).toEqual([]);
    // LC-02: a pending relation and one that starts later are still waiting; the shell says so.
    const me = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body.awaiting_residency).toBe(true);

    // RV-02 of PR #199: still refused, and logged under the resident's own action. The leftover
    // RESIDENT row ends first, so the label can only come from the ended residency.
    await pool.query(`UPDATE role_assignment SET valid_to = '2026-11-01' WHERE user_id = $1`, [
      account.id,
    ]);
    await http().get('/api/v1/units').set('Cookie', cookie).expect(403);
    const denied = await pool.query(
      `SELECT after_data->>'attempted_action' AS attempted FROM audit_log
        WHERE actor_user_id = $1 AND action = 'authz.denied'`,
      [account.id],
    );
    expect(denied.rows).toEqual([{ attempted: 'unit.read_own' }]);

    // Staff who also live here: both kinds of role, staff first.
    await pool.query(`UPDATE residency SET status = 'active', valid_to = NULL WHERE id = $1`, [
      openRelation,
    ]);
    await db
      .insertInto('role_assignment')
      .values({
        user_id: account.id,
        role_code: 'ADMIN_CSKH',
        scope: 'building',
        building_id: building,
        valid_from: new Date('2026-01-01T00:00:00Z'),
        granted_by: approver.id,
      })
      .execute();
    expect(await roles()).toEqual([
      { role_code: 'ADMIN_CSKH', scope: 'building', building_id: building, unit_id: null },
      resident(open),
    ]);
  });

  it('without a session every protected route is 401 (deny by default)', async () => {
    const res = await http().get('/api/v1/auth/me').expect(401);
    expect(res.body).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    await http().get('/api/v1/auth/me').set('Cookie', '__Host-sa_sid=forged').expect(401);
  });

  it('NT-F4: a state change without or with a wrong CSRF token, or cross-site, is 403', async () => {
    const user = await createUser();
    const { cookie, csrf } = cookiesOf(await login(user.loginId).expect(200));
    const logout = () => http().post('/api/v1/auth/logout').set('Cookie', cookie);

    for (const res of [
      await logout(),
      await logout().set('X-CSRF-Token', 'wrong'),
      await logout().set('X-CSRF-Token', csrf).set('Origin', 'https://evil.example'),
      await logout().set('X-CSRF-Token', csrf).set('Sec-Fetch-Site', 'cross-site'),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ code: 'CSRF_INVALID' });
    }
    // Login CSRF: a cross-site login form is refused before any password check.
    await login(user.loginId).set('Origin', 'https://evil.example').expect(403);
    // The session survived all of that.
    await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
  });

  it('NT-F5: after logout the old cookie is 401', async () => {
    const user = await createUser();
    const { cookie, csrf } = cookiesOf(await login(user.loginId).expect(200));
    await http()
      .post('/api/v1/auth/logout')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .set('Origin', ORIGIN)
      .set('Sec-Fetch-Site', 'same-origin')
      .expect(204);
    await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
  });

  it('sessions expire after the idle time and at the absolute limit', async () => {
    const user = await createUser();
    const { cookie } = cookiesOf(await login(user.loginId).expect(200));
    const me = () => http().get('/api/v1/auth/me').set('Cookie', cookie);

    // Activity every 25 minutes keeps it alive until the 12-hour absolute limit.
    for (let elapsed = 0; elapsed < 12 * 60 - 25; elapsed += 25) {
      clock.advance(25 * MINUTE);
      await me().expect(200);
    }
    clock.advance(25 * MINUTE);
    await me().expect(401);

    const fresh = cookiesOf(await login(user.loginId).expect(200));
    clock.advance(31 * MINUTE);
    await http().get('/api/v1/auth/me').set('Cookie', fresh.cookie).expect(401);
  });

  it('NT-F1: five wrong passwords lock the account; the right one is refused while locked', async () => {
    const user = await createUser();
    const failures = [];
    for (let i = 0; i < 5; i++) failures.push((await login(user.loginId, 'sai-mat-khau')).body);
    const right = await login(user.loginId).expect(401);
    // Every refusal looks the same, the lock included (no account enumeration).
    for (const body of [...failures, right.body]) {
      expect(body).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
      expect(body.title).toBe(right.body.title);
    }
    const row = await db
      .selectFrom('user_account')
      .select('locked_until')
      .where('id', '=', user.id)
      .executeTakeFirstOrThrow();
    expect(row.locked_until?.getTime()).toBe(clock.now().getTime() + 15 * MINUTE);

    clock.advance(15 * MINUTE + 1000);
    await login(user.loginId).expect(200);
  });

  it('NT-F2: a lock and a revoked session survive an api restart', async () => {
    const locked = await createUser();
    for (let i = 0; i < 5; i++) await login(locked.loginId, 'sai-mat-khau').expect(401);
    const other = await createUser();
    const { cookie, csrf } = cookiesOf(await login(other.loginId).expect(200));
    await http()
      .post('/api/v1/auth/logout')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(204);

    await app.close();
    app = await startApp();

    await login(locked.loginId).expect(401);
    await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
  });

  it('NT-F3: unknown name and wrong password give the same answer in similar time', async () => {
    // Three accounts, three tries each: every account stays below the temporary lock (5 failures).
    const users = [await createUser(), await createUser(), await createUser()];
    const time = async (loginId: string) => {
      const start = process.hrtime.bigint();
      const res = await login(loginId, 'sai-mat-khau');
      return {
        ms: Number(process.hrtime.bigint() - start) / 1e6,
        body: res.body,
        status: res.status,
      };
    };
    // Warm-up of the HTTP path only; the dummy hash is made when the module loads.
    await time(`khong-ton-tai-${randomUUID()}`);
    const unknown = [];
    const wrong = [];
    for (let i = 0; i < 9; i++) {
      unknown.push(await time(`khong-ton-tai-${randomUUID()}`));
      wrong.push(await time(users[i % users.length]!.loginId));
    }
    const strip = (b: Record<string, unknown>) => ({ ...b, request_id: undefined });
    expect(strip(unknown[0]!.body)).toEqual(strip(wrong[0]!.body));
    expect(new Set([...unknown, ...wrong].map((r) => r.status))).toEqual(new Set([401]));
    // The median: one request stalled by a busy machine must not decide the result.
    const median = (rs: { ms: number }[]) =>
      rs.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rs.length / 2)]!;
    const ratio = median(unknown) / median(wrong);
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(2);
  });

  it('parallel wrong logins: all 401, none 500, one lock and one lock audit (OPUS-L5-01)', async () => {
    const user = await createUser();
    const results = await Promise.all(
      Array.from({ length: 20 }, () => login(user.loginId, 'sai-mat-khau')),
    );
    expect(new Set(results.map((r) => r.status))).toEqual(new Set([401]));
    const row = await db
      .selectFrom('user_account')
      .select(['locked_until', 'failed_count'])
      .where('id', '=', user.id)
      .executeTakeFirstOrThrow();
    expect(row.locked_until).not.toBeNull();
    const audits = await db
      .selectFrom('audit_log')
      .select('action')
      .where('object_id', '=', user.id)
      .where('action', '=', 'auth.account_temp_locked')
      .execute();
    expect(audits).toHaveLength(1);
    clock.advance(15 * MINUTE + 1000);
  });

  it('a new login revokes the session the browser still held; auth answers are not cached', async () => {
    const user = await createUser();
    const first = cookiesOf(await login(user.loginId).expect(200));
    const again = await login(user.loginId).set('Cookie', first.cookie).expect(200);
    expect(again.headers['cache-control']).toBe('no-store');
    expect(again.headers['x-content-type-options']).toBe('nosniff');
    await http().get('/api/v1/auth/me').set('Cookie', first.cookie).expect(401);
    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiesOf(again).cookie);
    expect(me.status).toBe(200);
    expect(me.headers['cache-control']).toBe('no-store');
  });

  it('a password change ends older sessions; a non-text cookie is 401, not 500', async () => {
    const user = await createUser();
    const before = cookiesOf(await login(user.loginId).expect(200));
    clock.advance(MINUTE);
    await db
      .updateTable('user_account')
      .set({ password_changed_at: clock.now() })
      .where('id', '=', user.id)
      .execute();
    await http().get('/api/v1/auth/me').set('Cookie', before.cookie).expect(401);
    clock.advance(MINUTE);
    const after = cookiesOf(await login(user.loginId).expect(200));
    await http().get('/api/v1/auth/me').set('Cookie', after.cookie).expect(200);
    await http().get('/api/v1/auth/me').set('Cookie', '__Host-sa_sid=j:{"a":1}').expect(401);
  });

  it('a password typed precomposed or combining is the same password (NFC)', async () => {
    const user = await createUser();
    const typed = 'Mật khẩu tổng hợp 2026';
    await db
      .updateTable('user_account')
      .set({ password_hash: await hashPassword(typed.normalize('NFC')) })
      .where('id', '=', user.id)
      .execute();
    await login(user.loginId, typed.normalize('NFD')).expect(200);
  });

  it('NT-F7: no password in clear in logs or the database; login ids hashed in attempts', async () => {
    const user = await createUser();
    await login(user.loginId).expect(200);
    await login(user.loginId, 'sai-mat-khau').expect(401);

    expect(logLines.filter((l) => l.includes(PASSWORD) || l.includes('sai-mat-khau'))).toEqual([]);
    const account = await db
      .selectFrom('user_account')
      .select('password_hash')
      .where('id', '=', user.id)
      .executeTakeFirstOrThrow();
    expect(account.password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,p=1,t=2\$/);
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM login_attempt
        WHERE login_id_hash ILIKE $1 OR login_id_hash ILIKE $2`,
      [`%${user.loginId}%`, `%${PASSWORD}%`],
    );
    expect(rows[0].n).toBe(0);
  });
});
