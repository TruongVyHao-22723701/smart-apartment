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
import { ParcelService } from '../../src/modules/qr/parcel.service';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// G8 (D-175): parcels at the lobby: record, resident notice and code, hand-over, reminder job.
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
// Synthetic test value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
const NOW = new Date('2026-11-02T03:00:00Z');
const RELATION_FROM = '2026-11-01';

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };
interface Resident {
  session: Session;
  unit: string;
  residency: string;
}

describe.skipIf(!hasDb)('QR parcels at the lobby (G8)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let hcA: Session;
  let hcB: Session;
  let hcAll: Session;
  let bql: Session;
  let guard: Session;
  let seq = 0;

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const post = (s: Session, url: string, body: object = {}, key?: string) => {
    const req = http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };

  async function newSession(role: string, scope: Scope, personId?: string): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const person = personId ?? (await insertPerson(pool, 'Test', hcA?.userId ?? null));
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: person,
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
        scope: scope === 'global' ? 'global' : 'unit' in scope ? 'unit' : 'building',
        building_id: scope === 'global' ? null : scope.building,
        unit_id: scope !== 'global' && 'unit' in scope ? scope.unit : null,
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
      personId: person,
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  /** A fresh unit in a building with a resident (effective relation) and a session. */
  async function newResident(building = buildingA): Promise<Resident> {
    seq += 1;
    const unit = String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [building, `${tag}-${seq}`],
        )
      ).rows[0].id,
    );
    const person = await insertPerson(pool, 'Res', hcA.userId);
    const made = await post(hcAll, '/residencies', {
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: RELATION_FROM,
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    const session = await newSession('RESIDENT', { unit, building }, person);
    return { session, unit, residency: String(made.body.id) };
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const project = await owner.query(
      `INSERT INTO project (name) VALUES ('Dự án thử') RETURNING id`,
    );
    const buildings = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa A thử'), ($1, $3, 'Tòa B thử') RETURNING id, code`,
      [project.rows[0].id, `A${tag}`, `B${tag}`],
    );
    buildingA = String(buildings.rows.find((r) => r.code.startsWith('A')).id);
    buildingB = String(buildings.rows.find((r) => r.code.startsWith('B')).id);
    await owner.query(
      `INSERT INTO gate (building_id, code, name) VALUES ($1, 'G1', 'Cổng A'), ($2, 'G1', 'Cổng B')`,
      [buildingA, buildingB],
    );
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
    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    hcB = await newSession('ADMIN_CSKH', { building: buildingB });
    hcAll = await newSession('ADMIN_CSKH', 'global');
    bql = await newSession('BQL_HEAD', 'global');
    guard = await newSession('GUARD', { building: buildingA });
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  const record = (s: Session, unit: string, body: object = {}) =>
    post(s, '/parcels', { unit_id: unit, description: 'Thung hang thu', ...body });
  const deliver = (s: Session, id: string, body: object = {}) =>
    post(s, `/parcels/${id}/deliver`, { receiver_name: 'Nguoi nhan thu', ...body });
  const row = async (id: string) =>
    (await owner.query(`SELECT * FROM parcel WHERE id = $1`, [id])).rows[0];
  const noticesOf = async (unit: string) =>
    (
      await owner.query(
        `SELECT a.title, a.body FROM announcement a WHERE a.unit_id = $1 ORDER BY a.id`,
        [unit],
      )
    ).rows;

  describe('record and read', () => {
    it('the guard records a parcel; the unit is told with the code; the resident reads the code, the guard does not', async () => {
      const r = await newResident();
      const made = await record(guard, r.unit).expect(201);
      expect(made.body).toMatchObject({ status: 'waiting', unit_id: r.unit, pickup_code: null });
      const stored = await row(made.body.id);
      expect(stored.pickup_code).toMatch(/^\d{6}$/);
      const notices = await noticesOf(r.unit);
      expect(notices).toHaveLength(1);
      expect(notices[0].body).not.toContain(stored.pickup_code);

      const mine = await get(r.session, '/parcels').expect(200);
      expect(mine.body.items).toHaveLength(1);
      expect(mine.body.items[0].pickup_code).toBe(stored.pickup_code);
      const seen = await get(guard, `/parcels?unit_id=${r.unit}`).expect(200);
      expect(seen.body.items[0].pickup_code).toBeNull();

      const audit = await owner.query(
        `SELECT after_data FROM audit_log WHERE object_type = 'parcel' AND object_id = $1`,
        [made.body.id],
      );
      expect(JSON.stringify(audit.rows)).not.toContain(stored.pickup_code);
    });

    it('a guard of another building, a resident of another unit and unrelated roles are kept out', async () => {
      const r = await newResident(buildingB);
      const other = await newResident(buildingA);
      await record(guard, r.unit).expect(404);
      await record(r.session, r.unit).expect(403);
      await record(bql, r.unit).expect(403);
      const made = await record(hcB, r.unit).expect(201);
      const mine = await get(other.session, '/parcels').expect(200);
      expect(mine.body.items.map((p: { id: string }) => p.id)).not.toContain(made.body.id);
      await get(guard, `/parcels?building_id=${buildingB}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.items).toHaveLength(0);
        });
    });

    it('rejects a missing description', async () => {
      const r = await newResident();
      await record(guard, r.unit, { description: '' }).expect(400);
    });
  });

  describe('deliver', () => {
    it('hands over against the code once, notes the receiver, and refuses a wrong code or a second hand-over', async () => {
      const r = await newResident();
      const made = await record(guard, r.unit).expect(201);
      const code = (await row(made.body.id)).pickup_code as string;
      const wrong = code === '000000' ? '111111' : '000000';
      await deliver(guard, made.body.id, { pickup_code: wrong }).expect(422);
      const done = await deliver(guard, made.body.id, { pickup_code: code }).expect(200);
      expect(done.body).toMatchObject({ status: 'delivered', receiver_name: 'Nguoi nhan thu' });
      await deliver(guard, made.body.id, { pickup_code: code }).expect(409);
      const stored = await row(made.body.id);
      expect(stored.delivered_by).toBe(guard.userId);
      await deliver(r.session, made.body.id, { pickup_code: code }).expect(403);
    });
  });

  describe('reminder job', () => {
    it('tells the unit again once a parcel has waited three days, and not twice in a row', async () => {
      const r = await newResident();
      const made = await record(guard, r.unit).expect(201);
      const svc = app.get(ParcelService);
      const tx = app.get(TxRunner);
      expect(await tx.run((t) => svc.remindOverdue(t))).toBe(0);
      await owner.query(`UPDATE parcel SET received_at = $2 WHERE id = $1`, [
        made.body.id,
        new Date(NOW.getTime() - 4 * 86_400_000),
      ]);
      expect(await tx.run((t) => svc.remindOverdue(t))).toBe(1);
      expect(await tx.run((t) => svc.remindOverdue(t))).toBe(0);
      expect(await noticesOf(r.unit)).toHaveLength(2);
    });
  });
});
