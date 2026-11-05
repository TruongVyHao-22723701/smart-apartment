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
import { Clock, FixedClock } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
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

describe.skipIf(!hasDb)('CFG proposals and approval (T08-S02-2)', { timeout: 90_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-05T03:00:00Z'));
  const tag = randomUUID().slice(0, 6);
  // A far-future year per run, so reruns on the same database never meet an earlier version.
  const year = 3000 + Math.floor(Math.random() * 6000);
  const day = (md: string) => `${year}-${md}`;
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let sysadmin: Session;
  let accountant: Session;
  let bql: Session;
  let bqt: Session;
  let both: Session; // ACCOUNTANT + BQL_HEAD: proposes and could approve (separation of duties)

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const post = (s: Session, url: string, body: object, key?: string) => {
    const req = http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const propose = (s: Session, body: object, key?: string) =>
    post(s, '/config/change-requests', body, key);
  const decide = (s: Session, id: string, body: object) =>
    post(s, `/config/change-requests/${id}/approve`, body);

  async function newSession(roles: string[]): Promise<Session> {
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
    for (const role of roles) {
      await db
        .insertInto('role_assignment')
        .values({
          user_id: user.id,
          role_code: role,
          scope: 'global',
          building_id: null,
          unit_id: null,
          valid_from: new Date('2026-01-01T00:00:00Z'),
          granted_by: user.id,
        })
        .execute();
    }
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

  const valueAt = async (key: string, date: string) => {
    const res = await get(accountant, `/config/values?key=${key}&at=${date}`).expect(200);
    return res.body.items[0]?.value_text as string | undefined;
  };
  const tiers = [
    { tier_no: 1, from_m3: 0, to_m3: 10, price_vnd_per_m3: 6500 },
    { tier_no: 2, from_m3: 10, to_m3: null, price_vnd_per_m3: 8000 },
  ];

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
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
    sysadmin = await newSession(['SYSADMIN']);
    accountant = await newSession(['ACCOUNTANT']);
    bql = await newSession(['BQL_HEAD']);
    bqt = await newSession(['BQT_REP']);
    both = await newSession(['ACCOUNTANT', 'BQL_HEAD']);
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('FR-CFG-01: a proposal changes nothing until approved; then it takes effect on its date', async () => {
    const key = `test.${tag}.rule`;
    const res = await propose(accountant, {
      param_key: key,
      value_type: 'int',
      value_text: '7',
      effective_from: day('01-01'),
    }).expect(201);
    expect(res.body.request).toMatchObject({ status: 'pending', category: 'unclassified' });
    expect(res.body.request.approvals[0]).toMatchObject({
      step_role: 'BQL_HEAD',
      status: 'pending',
    });
    expect(await valueAt(key, day('01-02'))).toBeUndefined();
    const id = res.body.request.id as string;
    const done = await decide(bql, id, { decision: 'approved' }).expect(200);
    expect(done.body.status).toBe('approved');
    expect(await valueAt(key, day('01-01'))).toBe('7');
    expect(await valueAt(key, `${year - 1}-12-31`)).toBeUndefined();
    await decide(bql, id, { decision: 'approved' }).expect(409);
    const audit = await owner.query(
      `SELECT action FROM audit_log WHERE object_type = 'config_change_request' AND object_id = $1`,
      [id],
    );
    expect(audit.rows.map((r) => r.action).sort()).toEqual(['config.approve', 'config.request']);
  });

  it('D-072: the proposer cannot approve their own request, nor can a role without approval', async () => {
    const key = `test.${tag}.sod`;
    const res = await propose(both, {
      param_key: key,
      value_type: 'int',
      value_text: '1',
      effective_from: day('02-01'),
    }).expect(201);
    const id = res.body.request.id as string;
    await decide(both, id, { decision: 'approved' }).expect(403);
    await decide(accountant, id, { decision: 'approved' }).expect(403);
    await decide(bqt, id, { decision: 'approved' }).expect(403); // approve_bqt is off (D-018)
    await decide(bql, id, { decision: 'rejected' }).expect(422); // reason required
    const rej = await decide(bql, id, { decision: 'rejected', reason: 'Sai căn cứ' }).expect(200);
    expect(rej.body.status).toBe('rejected');
    expect(await valueAt(key, day('02-02'))).toBeUndefined();
  });

  it('D-062: no retroactive date, money needs a basis, values are typed, one pending per key', async () => {
    const base = { param_key: 'fee.parking.bicycle', value_type: 'int', value_text: '60000' };
    await propose(accountant, {
      ...base,
      basis_type: 'tariff_decision',
      effective_from: '2026-11-04',
    }).expect(422);
    await propose(accountant, { ...base, effective_from: day('03-01') }).expect(422); // no basis
    await propose(accountant, {
      ...base,
      value_text: '6e4',
      basis_type: 'other',
      effective_from: day('03-01'),
    }).expect(400);
    await propose(accountant, {
      ...base,
      value_type: 'text',
      value_text: 'x',
      basis_type: 'other',
      effective_from: day('03-01'),
    }).expect(422); // type flip
    const ok = await propose(accountant, {
      ...base,
      basis_type: 'contract',
      effective_from: day('03-01'),
    }).expect(201);
    expect(ok.body.request.category).toBe('money');
    await propose(accountant, {
      ...base,
      basis_type: 'contract',
      effective_from: day('04-01'),
    }).expect(409);
    await decide(bql, ok.body.request.id, { decision: 'rejected', reason: 'Thử' }).expect(200);
  });

  it('NT-I5: technical keys are changed by QT only, directly and audited; money is never direct', async () => {
    const body = {
      param_key: 'max_delivery_attempts',
      value_type: 'int',
      value_text: '4',
      effective_from: day('05-01'),
    };
    await propose(accountant, body).expect(403);
    await propose(bql, body).expect(403);
    const ok = await propose(sysadmin, body).expect(201);
    expect(ok.body.request).toBeNull();
    expect(ok.body.value).toMatchObject({
      category: 'technical',
      change_request_id: null,
      value_text: '4',
    });
    const audit = await owner.query(
      `SELECT 1 FROM audit_log WHERE action = 'config.technical_set' AND actor_user_id = $1`,
      [sysadmin.userId],
    );
    expect(audit.rows.length).toBeGreaterThanOrEqual(1);
    await propose(sysadmin, body).expect(409); // same key, same date
    // QT cannot write money / deadline / unclassified keys directly: it can only propose them.
    for (const key of ['fee.mgmt.unit_price_vnd_per_m2', 'fee.due_days', `test.${tag}.other`]) {
      const res = await propose(sysadmin, {
        param_key: key,
        value_type: 'int',
        value_text: '5',
        effective_from: day('05-02'),
        basis_type: 'other',
      }).expect(201);
      expect(res.body.value).toBeNull();
      expect(res.body.request.status).toBe('pending');
      await decide(bql, res.body.request.id, { decision: 'rejected', reason: 'Thử' }).expect(200);
    }
    const direct = await owner.query(
      `SELECT 1 FROM config_value WHERE param_key IN ('fee.mgmt.unit_price_vnd_per_m2', 'fee.due_days') AND effective_from = $1`,
      [day('05-02')],
    );
    expect(direct.rows).toHaveLength(0);
  });

  it('FR-FEE-04: a tier set must be continuous; an approved set takes effect whole on its date', async () => {
    const base = {
      param_key: 'fee.water.tiers',
      value_type: 'water_tier',
      basis_type: 'tariff_decision',
    };
    const gap = [tiers[0], { ...tiers[1], from_m3: 12 }];
    await propose(accountant, { ...base, tiers: gap, effective_from: day('06-01') }).expect(422);
    await propose(accountant, {
      ...base,
      tiers: [{ ...tiers[0], to_m3: 10 }],
      effective_from: day('06-01'),
    }).expect(422); // the last tier must be open-ended
    await propose(accountant, {
      ...base,
      value_text: '1',
      tiers,
      effective_from: day('06-01'),
    }).expect(400);
    const ok = await propose(accountant, { ...base, tiers, effective_from: day('06-01') }).expect(
      201,
    );
    expect(ok.body.request.tiers).toHaveLength(2);
    const before = await get(accountant, `/config/water-tiers?at=${day('06-01')}`).expect(200);
    expect(before.body.current?.effective_from).not.toBe(day('06-01')); // a draft is not billed
    await decide(bql, ok.body.request.id, { decision: 'approved' }).expect(200);
    const after = await get(accountant, `/config/water-tiers?at=${day('06-01')}`).expect(200);
    expect(after.body.current.effective_from).toBe(day('06-01'));
    expect(
      after.body.current.tiers.map((t: { price_vnd_per_m3: number }) => t.price_vnd_per_m3),
    ).toEqual([6500, 8000]);
  });

  it('Idempotency-Key: a replay returns the same request, not a second one', async () => {
    const key = randomUUID();
    const body = {
      param_key: `test.${tag}.idem`,
      value_type: 'bool',
      value_text: 'true',
      effective_from: day('07-01'),
    };
    const a = await propose(accountant, body, key).expect(201);
    const b = await propose(accountant, body, key).expect(201);
    expect(b.body.request.id).toBe(a.body.request.id);
    await decide(bql, a.body.request.id, { decision: 'rejected', reason: 'Thử' }).expect(200);
  });
});
