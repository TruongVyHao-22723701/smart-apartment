import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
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
import { ConfigMissingError, ConfigReader } from '../../src/modules/cfg';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S02-1: CFG read side (FR-CFG-01/02) against a real PostgreSQL, through the HTTP API.
const MINUTE = 60_000;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
const ORIGIN = 'http://localhost:5173';
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('CFG read side (T08-S02-1)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-05T03:00:00Z'));
  const tag = randomUUID().slice(0, 6);
  const KEY = `test.${tag}.price`;
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let sysadmin: Session;
  let accountant: Session;
  let bql: Session;
  let tech: Session;
  let cskh: Session;

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const patch = (s: Session, url: string, body: object) =>
    http()
      .patch(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .send(body);

  async function newSession(
    role: string,
    scope: 'global' | { building: string },
  ): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: await insertPerson(pool),
        login_id: loginId,
        password_hash: await hashPassword(PASSWORD),
        password_changed_at: new Date('2026-01-01T00:00:00Z'),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('role_assignment')
      .values({
        user_id: user.id,
        role_code: role,
        scope: scope === 'global' ? 'global' : 'building',
        building_id: scope === 'global' ? null : scope.building,
        unit_id: null,
        valid_from: new Date('2026-01-01T00:00:00Z'),
        granted_by: user.id,
      })
      .execute();
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: loginId, password: PASSWORD })
      .expect(200);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      userId: String(user.id),
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  const version = (text: string, from: string, building?: string) =>
    owner.query(
      `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
       VALUES ($1, $2, $3, 'int', $4, $5)`,
      [KEY, building ?? null, text, from, sysadmin.userId],
    );

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const project = await owner.query(
      `INSERT INTO project (name) VALUES ('Dự án thử') RETURNING id`,
    );
    const b = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
      [project.rows[0].id, `A${tag}`],
    );
    buildingA = String(b.rows[0].id);
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    sysadmin = await newSession('SYSADMIN', 'global');
    accountant = await newSession('ACCOUNTANT', 'global');
    bql = await newSession('BQL_HEAD', 'global');
    tech = await newSession('TECH', { building: buildingA });
    cskh = await newSession('ADMIN_CSKH', { building: buildingA });
    await version('100', '2026-01-01');
    await version('120', '2026-12-01');
    await version('150', '2026-01-01', buildingA);
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  const at = async (s: Session, date: string, building?: string) => {
    const q = `key=${encodeURIComponent(KEY)}&at=${date}${building ? `&building_id=${building}` : ''}`;
    const res = await get(s, `/config/values?${q}`).expect(200);
    return res.body.items as { value_text: string; effective_from: string }[];
  };

  it('FR-CFG-01: the value in force follows the effective date (before / on / after)', async () => {
    expect(await at(accountant, '2025-12-31')).toEqual([]);
    expect((await at(accountant, '2026-01-01'))[0]?.value_text).toBe('100');
    expect((await at(accountant, '2026-11-30'))[0]?.value_text).toBe('100');
    expect((await at(accountant, '2026-12-01'))[0]?.value_text).toBe('120');
    // The default is today (Vietnam business day of the clock): 2026-11-05 -> first version.
    const res = await get(accountant, `/config/values?key=${encodeURIComponent(KEY)}`).expect(200);
    expect(res.body.items[0].value_text).toBe('100');
  });

  it('data-model §3: a building-level version wins over the project-wide one', async () => {
    expect((await at(bql, '2026-11-30', buildingA))[0]?.value_text).toBe('150');
    expect((await at(bql, '2026-11-30'))[0]?.value_text).toBe('100');
  });

  it('history=true lists every version, newest first', async () => {
    const res = await get(bql, `/config/values?key=${encodeURIComponent(KEY)}&history=true`).expect(
      200,
    );
    expect(res.body.items.map((i: { value_text: string }) => i.value_text)).toEqual(['120', '100']);
  });

  it('a later price does not alter a document dated before it (SC-117)', async () => {
    const reader = app.get(ConfigReader);
    const tx = app.get(TxRunner);
    const issued = await tx.run((t) => reader.int(t, KEY, '2026-11-30'));
    await version('999', '2027-01-01');
    expect(await tx.run((t) => reader.int(t, KEY, '2026-11-30'))).toBe(issued);
    expect(await tx.run((t) => reader.int(t, KEY, '2027-01-01'))).toBe(999);
    await expect(tx.run((t) => reader.require(t, KEY, '2025-01-01'))).rejects.toBeInstanceOf(
      ConfigMissingError,
    );
  });

  it('the seeded baseline resolves, with its catalogue category', async () => {
    const res = await get(accountant, '/config/values?key=fee.due_days').expect(200);
    expect(res.body.items[0]).toMatchObject({ category: 'deadline', value_type: 'int' });
    const t = await get(sysadmin, '/config/values?key=ai.a3.zscore').expect(200);
    expect(t.body.items[0]).toMatchObject({ category: 'technical', change_request_id: null });
  });

  it('rejects a malformed date and a caller with no config action', async () => {
    await get(accountant, '/config/values?at=2026-02-30').expect(400);
    await get(tech, '/config/values').expect(403);
    await get(tech, '/config/change-requests').expect(403);
    await http().get('/api/v1/config/values').expect(401);
  });

  it('FR-FEE-04: water tiers come as whole sets; the current one is in force at `at`', async () => {
    const res = await get(accountant, '/config/water-tiers?at=2026-11-05').expect(200);
    expect(res.body.current.effective_from).toBe('2026-01-01');
    expect(
      res.body.current.tiers.map((t: { price_vnd_per_m3: number }) => t.price_vnd_per_m3),
    ).toEqual([6000, 7500, 9000]);
    const before = await get(accountant, '/config/water-tiers?at=2025-01-01').expect(200);
    expect(before.body.current).toBeNull();
    await get(bql, '/config/water-tiers').expect(403); // config.fee.write only
  });

  it('lists the seeded approved requests with their approval step', async () => {
    const res = await get(
      bql,
      '/config/change-requests?status=approved&param_key=fee.due_days',
    ).expect(200);
    const item = res.body.items[0];
    expect(item).toMatchObject({ status: 'approved', param_key: 'fee.due_days', tiers: [] });
    expect(item.approvals[0]).toMatchObject({ step_role: 'BQL_HEAD', status: 'approved' });
    expect(item.approvals[0].decided_by).not.toBe(item.requested_by);
    const tiers = await get(bql, '/config/change-requests?param_key=fee.water.tiers').expect(200);
    expect(tiers.body.items.some((i: { tiers: unknown[] }) => i.tiers.length === 3)).toBe(true);
  });

  it('QT-04: fee types are readable by fee staff; only the system admin switches one', async () => {
    const list = await get(cskh, '/fee-types').expect(200);
    const water = list.body.items.find((f: { code: string }) => f.code === 'water');
    expect(water).toMatchObject({ enabled: true });
    await get(tech, '/fee-types').expect(403);
    await patch(accountant, `/fee-types/${water.id}`, { enabled: false }).expect(403);
    await patch(sysadmin, '/fee-types/999999', { enabled: false }).expect(404);
    const other = list.body.items.find((f: { code: string }) => f.code === 'other');
    await patch(sysadmin, `/fee-types/${other.id}`, { enabled: false }).expect(200);
    const audit = await owner.query(
      `SELECT 1 FROM audit_log WHERE object_type = 'fee_type' AND object_id = $1
       AND action = 'fee_type.update'`,
      [other.id],
    );
    expect(audit.rows.length).toBeGreaterThanOrEqual(1);
    await patch(sysadmin, `/fee-types/${other.id}`, { enabled: true }).expect(200);
  });

  it('NFR: sa_app cannot rewrite or delete configuration history', async () => {
    for (const sqlText of [
      `UPDATE config_value SET value_text = '1' WHERE param_key = '${KEY}'`,
      `DELETE FROM config_value WHERE param_key = '${KEY}'`,
      `UPDATE water_tier SET price_vnd_per_m3 = 1`,
      `DELETE FROM water_tier`,
      `UPDATE config_key SET requires_approval = false`,
    ]) {
      expect(await sqlState(() => pool.query(sqlText)), sqlText).toBe('42501');
    }
    // Even the owner cannot rewrite a version (append-only trigger).
    await expect(
      owner.query(`UPDATE config_value SET value_text = '1' WHERE param_key = $1`, [KEY]),
    ).rejects.toBeTruthy();
  });
});
