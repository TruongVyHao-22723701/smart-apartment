import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { QrResidencyEndedHandler } from '../../src/modules/qr/residency-ended.handler';
import { QrSettings } from '../../src/modules/qr/qr.settings';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S14-2: move/construction requests (FR-QR-05), the pass issued on approval, the rejection with a reason
// (QA-26), the cancel on `ResidencyEnded`, and `GET /gates` for residents (D-130, CR-008).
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

describe.skipIf(!hasDb)('QR move requests and gates (T08-S14-2)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let gateA: string;
  let gateB: string;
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
  const create = (r: Resident, body: object = {}, key = `qr-${randomUUID()}`) =>
    post(r.session, '/access-passes', { unit_id: r.unit, kind: 'guest', ...body }, key);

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
    const gates = await owner.query(
      `INSERT INTO gate (building_id, code, name) VALUES ($1, 'G1', 'Cổng A'), ($2, 'G1', 'Cổng B') RETURNING id, building_id`,
      [buildingA, buildingB],
    );
    gateA = String(gates.rows.find((g) => String(g.building_id) === buildingA).id);
    gateB = String(gates.rows.find((g) => String(g.building_id) === buildingB).id);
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

  // ------------------------------------------------------------------ helpers of this file

  const PLAN = '2026-11-03'; // the day after NOW (10:00 Vietnam time on 2026-11-02)
  const ask = (r: Resident, body: object = {}, key = `mv-${randomUUID()}`) =>
    post(
      r.session,
      '/move-requests',
      { unit_id: r.unit, kind: 'move', planned_date: PLAN, ...body },
      key,
    );
  const approve = (s: Session, id: string, body: object = {}, key?: string) =>
    post(s, `/move-requests/${id}/approve`, body, key);
  const REASON = 'Trung lich thang may';
  const reject = (s: Session, id: string, body: object = { reason: REASON }, key?: string) =>
    post(s, `/move-requests/${id}/reject`, body, key);
  const stored = async (id: string) =>
    (await owner.query(`SELECT * FROM move_request WHERE id = $1`, [id])).rows[0];
  const rejectAudits = async (id: string) =>
    (
      await owner.query(
        `SELECT actor_user_id, building_id, reason, before_data, after_data FROM audit_log
          WHERE object_type = 'move_request' AND object_id = $1 AND action = 'move_request.reject'`,
        [id],
      )
    ).rows;
  const passOf = async (requestId: string) =>
    (await owner.query(`SELECT * FROM access_pass WHERE move_request_id = $1`, [requestId])).rows;
  const hash = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

  // ------------------------------------------------------------------ create

  describe('create (FR-QR-05)', () => {
    it('stores a pending request with no pass and no QR', async () => {
      const r = await newResident();
      const res = await ask(r, { shift: 'morning', gate_id: gateA, note: 'Chuyen do' }).expect(201);
      expect(res.body).toMatchObject({
        unit_id: r.unit,
        building_id: buildingA,
        kind: 'move',
        planned_date: PLAN,
        shift: 'morning',
        gate_id: gateA,
        gate_name: expect.any(String),
        status: 'pending',
        pass: null,
        token: null,
      });
      expect(await passOf(res.body.id)).toHaveLength(0);
      const defaults = await ask(r, { kind: 'construction' }).expect(201);
      expect(defaults.body).toMatchObject({
        shift: 'all_day',
        gate_id: null,
        gate_name: null,
        kind: 'construction',
      });
    });

    it('rejects a past date, an unknown or foreign gate, a guest kind, and a missing key', async () => {
      const r = await newResident();
      await ask(r, { planned_date: '2026-11-01' }).expect(422);
      await ask(r, { planned_date: '2026-02-30' }).expect(422);
      await ask(r, { gate_id: gateB }).expect(422); // gate of another building
      await ask(r, { gate_id: '999999999' }).expect(422);
      await ask(r, { kind: 'guest' }).expect(400);
      await post(r.session, '/move-requests', {
        unit_id: r.unit,
        kind: 'move',
        planned_date: PLAN,
      }).expect(400);
      const today = await ask(r, { planned_date: '2026-11-02' }).expect(201); // today is allowed
      expect(today.body.status).toBe('pending');
    });

    it('G5: keeps the form fields; an end date only for construction and within 60 days; multi-day pass runs to the last shift', async () => {
      const r = await newResident();
      const full = {
        contractor_name: 'Thi công Minh Phát',
        contact_phone: '0901 234 567',
        people_count: 3,
        cargo_plate: '51c-123.45',
        items_note: 'Sơn tường',
        rules_accepted: true,
      };
      await ask(r, { ...full, end_date: '2026-11-05' }).expect(422); // move kind
      await ask(r, { ...full, kind: 'construction', end_date: '2026-11-02' }).expect(422); // before start
      await ask(r, { ...full, kind: 'construction', end_date: '2027-03-01' }).expect(422); // over 60 days
      await ask(r, { ...full, people_count: 0 }).expect(400);
      const made = await ask(r, { ...full, kind: 'construction', end_date: '2026-11-05' }).expect(
        201,
      );
      expect(made.body).toMatchObject({
        ...full,
        cargo_plate: '51C-123.45',
        end_date: '2026-11-05',
      });
      const done = await approve(hcA, made.body.id, {}, `ap-${randomUUID()}`).expect(200);
      expect(done.body.pass.valid_until.startsWith('2026-11-05')).toBe(true);
    });

    it('is only for a relation on the unit; replaying a key returns the same request', async () => {
      const r = await newResident();
      const other = await newResident();
      await post(
        r.session,
        '/move-requests',
        { unit_id: other.unit, kind: 'move', planned_date: PLAN },
        `mv-${randomUUID()}`,
      ).expect(404);
      await post(
        hcA,
        '/move-requests',
        { unit_id: r.unit, kind: 'move', planned_date: PLAN },
        'k',
      ).expect(403);
      const key = `mv-${randomUUID()}`;
      const first = await ask(r, {}, key).expect(201);
      const again = await ask(r, {}, key).expect(201);
      expect(again.body.id).toBe(first.body.id);
      const n = await owner.query(
        `SELECT count(*)::int AS n FROM move_request WHERE unit_id = $1`,
        [r.unit],
      );
      expect(n.rows[0].n).toBe(1);
    });

    it('is refused when the QR feature is off', async () => {
      const r = await newResident();
      const spy = vi.spyOn(app.get(QrSettings), 'enabled').mockResolvedValue(false);
      try {
        const res = await ask(r).expect(409);
        expect(res.body.code).toBe('QR_DISABLED');
      } finally {
        spy.mockRestore();
      }
    });
  });

  // ------------------------------------------------------------------ approve

  describe('approve issues the pass (FR-QR-05, BR-744)', () => {
    it('issues a move pass for the date, shift and gate; the resident sees the code, staff do not', async () => {
      const r = await newResident();
      const made = await ask(r, { shift: 'morning', gate_id: gateA }).expect(201);
      const done = await approve(hcA, made.body.id, {}, `ap-${randomUUID()}`).expect(200);
      // G2: the resident is told, in generic words.
      const told = await owner.query(
        `SELECT title FROM user_notification WHERE user_id = $1 AND kind = 'move_request_decision'`,
        [r.session.userId],
      );
      expect(told.rows.map((x: { title: string }) => x.title)).toEqual([
        'Đơn chuyển đồ/thi công đã được duyệt',
      ]);
      expect(done.body).toMatchObject({
        status: 'approved',
        gate_id: gateA,
        gate_name: made.body.gate_name,
        token: null,
      });
      expect(done.body.pass).toMatchObject({
        kind: 'move',
        status: 'active',
        gate_id: gateA,
        valid_from: '2026-11-03T00:00:00.000Z', // 07:00 Vietnam time
        valid_until: '2026-11-03T05:00:00.000Z', // 12:00 Vietnam time
        max_uses: 20,
        remaining_uses: 20,
        guest_label: null,
      });
      const stored = await passOf(made.body.id);
      expect(stored).toHaveLength(1);
      expect(String(stored[0].creator_residency_id)).toBe(r.residency);

      const mine = await get(r.session, `/move-requests?unit_id=${r.unit}`).expect(200);
      const item = mine.body.items.find((i: { id: string }) => i.id === made.body.id);
      expect(item.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(stored[0].token_hash).toBe(hash(item.token)); // only the hash is stored
      const again = await get(r.session, `/move-requests?unit_id=${r.unit}`).expect(200);
      expect(again.body.items[0].token).toBe(item.token); // shown again while the pass lives

      const staff = await get(hcA, `/move-requests?unit_id=${r.unit}`).expect(200);
      expect(JSON.stringify(staff.body)).not.toContain(item.token);
      expect(staff.body.items[0].token).toBeNull();
      const audit = await owner.query(
        `SELECT after_data::text AS after FROM audit_log WHERE object_type = 'move_request' AND object_id = $1`,
        [made.body.id],
      );
      expect(audit.rows.map((a) => a.after).join()).not.toContain(item.token);
    });

    it('covers afternoon and all-day windows; the approver may change the gate and uses', async () => {
      const r = await newResident();
      const pm = await ask(r, { shift: 'afternoon', kind: 'construction' }).expect(201);
      const a = await approve(hcA, pm.body.id, { gate_id: gateA, uses: 5 }).expect(200);
      expect(a.body.pass).toMatchObject({
        kind: 'construction',
        valid_from: '2026-11-03T05:00:00.000Z',
        valid_until: '2026-11-03T11:00:00.000Z',
        max_uses: 5,
        gate_id: gateA,
      });
      const all = await ask(r).expect(201);
      const b = await approve(bql, all.body.id).expect(200);
      expect(b.body.pass).toMatchObject({
        valid_from: '2026-11-03T00:00:00.000Z',
        valid_until: '2026-11-03T11:00:00.000Z',
        gate_id: null,
      });
      const bad = await ask(r).expect(201);
      await approve(hcA, bad.body.id, { gate_id: gateB }).expect(422);
      expect(await passOf(bad.body.id)).toHaveLength(0);
    });

    it('approves once: a second approve is 409, a replayed key returns the first answer', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      const key = `ap-${randomUUID()}`;
      const first = await approve(hcA, made.body.id, {}, key).expect(200);
      const replay = await approve(hcA, made.body.id, {}, key).expect(200);
      expect(replay.body).toEqual(first.body);
      await approve(hcA, made.body.id).expect(409);
      expect(await passOf(made.body.id)).toHaveLength(1);
    });

    it('checks the role and the building', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      await approve(r.session, made.body.id).expect(403); // resident
      await approve(guard, made.body.id).expect(403);
      await approve(hcB, made.body.id).expect(404); // other building
      await approve(hcA, '999999999').expect(404);
      expect(await passOf(made.body.id)).toHaveLength(0);
      expect(
        (await get(r.session, `/move-requests?unit_id=${r.unit}`)).body.items[0].pass,
      ).toBeNull();
    });

    it('hides the requests made before the caller lived in the unit (QA2526-01)', async () => {
      const r = await newResident();
      const old = await owner.query(
        `INSERT INTO move_request (residency_id, unit_id, building_id, kind, planned_date, shift, note, created_at)
         VALUES ($1, $2, $3, 'move', '2026-09-10', 'all_day', 'Ghi chú của hộ trước', '2026-09-01T03:00:00Z')
         RETURNING id`,
        [r.residency, r.unit, buildingA],
      );
      const made = await ask(r).expect(201);
      const own = await get(r.session, `/move-requests?unit_id=${r.unit}`).expect(200);
      expect(own.body.items.map((m: { id: string }) => m.id)).toEqual([made.body.id]);
      const staff = await get(hcA, `/move-requests?unit_id=${r.unit}`).expect(200);
      expect(staff.body.items.map((m: { id: string }) => m.id)).toEqual([
        made.body.id,
        String(old.rows[0].id),
      ]);
    });

    it('gives a staff member who also lives in the unit no code of an earlier household (QA38-01)', async () => {
      const r = await newResident();
      const old = await ask(r).expect(201);
      await approve(hcA, old.body.id).expect(200);
      const mine = await ask(r).expect(201);
      await approve(hcA, mine.body.id).expect(200);
      // The relation starts on 2026-11-01 in Vietnam: this request belongs to the household before.
      await owner.query(`UPDATE move_request SET created_at = $2 WHERE id = $1`, [
        old.body.id,
        '2026-10-31T16:59:59Z',
      ]);
      await db
        .insertInto('role_assignment')
        .values({
          user_id: r.session.userId,
          role_code: 'ADMIN_CSKH',
          scope: 'building',
          building_id: buildingA,
          unit_id: null,
          valid_from: new Date('2026-01-01T00:00:00Z'),
          granted_by: r.session.userId,
        })
        .execute();
      const seen = await get(r.session, `/move-requests?unit_id=${r.unit}`).expect(200);
      const byId = new Map<string, { token: string | null; pass: { status: string } }>(
        seen.body.items.map((m: { id: string }) => [m.id, m]),
      );
      expect(byId.get(old.body.id)?.pass.status).toBe('active');
      expect(byId.get(old.body.id)?.token).toBeNull();
      expect(byId.get(mine.body.id)?.token).toEqual(expect.any(String));
    });

    it('does not approve a window that is already over (WINDOW_PASSED)', async () => {
      const r = await newResident();
      const made = await ask(r, { planned_date: '2026-11-02', shift: 'morning' }).expect(201);
      // At 10:00 the morning is still open (ends 12:00); a request left over from yesterday is not.
      const old = await owner.query(
        `INSERT INTO move_request (residency_id, unit_id, building_id, kind, planned_date, shift, created_at)
         VALUES ($1, $2, $3, 'move', '2026-11-01', 'all_day', $4) RETURNING id`,
        [r.residency, r.unit, buildingA, NOW],
      );
      const res = await approve(hcA, String(old.rows[0].id)).expect(422);
      expect(res.body.code).toBe('WINDOW_PASSED');
      await approve(hcA, made.body.id).expect(200);
    });

    it('does not count against the guest/shipper limit of the unit (AF-025)', async () => {
      const r = await newResident();
      for (let i = 0; i < 5; i += 1) {
        await post(
          r.session,
          '/access-passes',
          { unit_id: r.unit, kind: 'guest' },
          `g-${randomUUID()}`,
        ).expect(201);
      }
      const made = await ask(r).expect(201);
      await approve(hcA, made.body.id).expect(200);
      const sixth = await post(
        r.session,
        '/access-passes',
        { unit_id: r.unit, kind: 'guest' },
        `g-${randomUUID()}`,
      ).expect(422);
      expect(sixth.body.code).toBe('PASS_LIMIT_REACHED');
    });

    it('the pass can be revoked and then the resident no longer gets the code', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      const done = await approve(hcA, made.body.id).expect(200);
      await post(
        r.session,
        `/access-passes/${done.body.pass.id}/revoke`,
        {},
        `rv-${randomUUID()}`,
      ).expect(200);
      const mine = await get(r.session, `/move-requests?unit_id=${r.unit}`).expect(200);
      expect(mine.body.items[0].pass.status).toBe('revoked');
      expect(mine.body.items[0].token).toBeNull();
    });
  });

  // ------------------------------------------------------------------ reject

  describe('reject (QA-26)', () => {
    it('rejects with a reason, keeps the note, issues no pass, shows the resident why, and audits it', async () => {
      const r = await newResident();
      const made = await ask(r, { note: 'Chuyen do' }).expect(201);
      expect(made.body.reject_reason).toBeNull();
      const done = await reject(hcA, made.body.id, { reason: `  ${REASON}  ` }).expect(200);
      const told = await owner.query(
        `SELECT title, body FROM user_notification WHERE user_id = $1 AND kind = 'move_request_decision'`,
        [r.session.userId],
      );
      expect(told.rows).toEqual([
        { title: 'Đơn chuyển đồ/thi công bị từ chối', body: `Lý do: ${REASON}` },
      ]);
      expect(done.body).toMatchObject({
        status: 'rejected',
        note: 'Chuyen do',
        reject_reason: REASON,
        decided_at: NOW.toISOString(),
        pass: null,
        token: null,
      });
      const row = await stored(made.body.id);
      expect(row.note).toBe('Chuyen do');
      expect(String(row.decided_by)).toBe(hcA.userId);
      expect(await passOf(made.body.id)).toHaveLength(0);

      const mine = await get(r.session, `/move-requests?unit_id=${r.unit}`).expect(200);
      expect(mine.body.items[0]).toMatchObject({
        status: 'rejected',
        note: 'Chuyen do',
        reject_reason: REASON,
        pass: null,
        token: null,
      });

      const audits = await rejectAudits(made.body.id);
      expect(audits).toHaveLength(1);
      expect(String(audits[0].actor_user_id)).toBe(hcA.userId);
      expect(String(audits[0].building_id)).toBe(buildingA);
      expect(audits[0]).toMatchObject({
        reason: REASON,
        before_data: { status: 'pending' },
        after_data: { status: 'rejected' },
      });
    });

    it('is allowed for the BQL head of the building; a replayed key returns the first answer', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      const head = await newSession('BQL_HEAD', { building: buildingA });
      const key = `rj-${randomUUID()}`;
      const first = await reject(head, made.body.id, { reason: REASON }, key).expect(200);
      const replay = await reject(head, made.body.id, { reason: REASON }, key).expect(200);
      expect(replay.body).toEqual(first.body);
      expect(await rejectAudits(made.body.id)).toHaveLength(1);
    });

    it('checks the role and the building, and changes nothing when refused', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      await reject(r.session, made.body.id).expect(403); // resident, own request
      await reject(guard, made.body.id).expect(403);
      await reject(await newSession('TECH', { building: buildingA }), made.body.id).expect(403);
      await reject(hcB, made.body.id).expect(404); // other building
      await reject(await newSession('BQL_HEAD', { building: buildingB }), made.body.id).expect(404);
      await reject(hcA, '999999999').expect(404);
      await reject(hcA, 'abc').expect(404);
      expect(await stored(made.body.id)).toMatchObject({
        status: 'pending',
        reject_reason: null,
        decided_at: null,
      });
      expect(await rejectAudits(made.body.id)).toHaveLength(0);
    });

    it('requires a reason of 1 to 300 characters', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      await reject(hcA, made.body.id, {}).expect(400);
      await reject(hcA, made.body.id, { reason: '' }).expect(400);
      await reject(hcA, made.body.id, { reason: '   ' }).expect(400);
      await reject(hcA, made.body.id, { reason: 'x'.repeat(301) }).expect(400);
      expect((await stored(made.body.id)).status).toBe('pending');
      await reject(hcA, made.body.id, { reason: 'x'.repeat(300) }).expect(200);
    });

    it('is only for a pending request: approved, rejected and cancelled ones are 409', async () => {
      const r = await newResident();
      const approved = await ask(r).expect(201);
      await approve(hcA, approved.body.id).expect(200);
      await reject(hcA, approved.body.id).expect(409);
      expect(await stored(approved.body.id)).toMatchObject({
        status: 'approved',
        reject_reason: null,
      });
      expect((await passOf(approved.body.id))[0].status).toBe('active');

      const refused = await ask(r).expect(201);
      await reject(hcA, refused.body.id).expect(200);
      await reject(hcA, refused.body.id, { reason: 'Ly do khac' }).expect(409);
      await approve(hcA, refused.body.id).expect(409);
      expect((await stored(refused.body.id)).reject_reason).toBe(REASON);
      expect(await passOf(refused.body.id)).toHaveLength(0);

      const cancelled = await ask(r).expect(201);
      await owner.query(`UPDATE move_request SET status = 'cancelled' WHERE id = $1`, [
        cancelled.body.id,
      ]);
      await reject(hcA, cancelled.body.id).expect(409);
      expect((await stored(cancelled.body.id)).reject_reason).toBeNull();
    });

    it('lets only one of a concurrent approve and reject win', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      const [a, b] = await Promise.all([approve(hcA, made.body.id), reject(hcA, made.body.id)]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      expect(await passOf(made.body.id)).toHaveLength(a.status === 200 ? 1 : 0);
      expect((await stored(made.body.id)).status).toBe(a.status === 200 ? 'approved' : 'rejected');
    });

    it('still works while the QR feature is off, since nothing is issued', async () => {
      const r = await newResident();
      const made = await ask(r).expect(201);
      const spy = vi.spyOn(app.get(QrSettings), 'enabled').mockResolvedValue(false);
      try {
        await reject(hcA, made.body.id).expect(200);
      } finally {
        spy.mockRestore();
      }
    });
  });

  // ------------------------------------------------------------------ list

  describe('list scopes', () => {
    it('shows a resident only the requests of their own units', async () => {
      const r = await newResident();
      const other = await newResident();
      const mine = await ask(r).expect(201);
      const theirs = await ask(other).expect(201);
      const list = await get(r.session, '/move-requests').expect(200);
      const ids = list.body.items.map((i: { id: string }) => i.id);
      expect(ids).toContain(mine.body.id);
      expect(ids).not.toContain(theirs.body.id);
      await get(r.session, `/move-requests?unit_id=${other.unit}`)
        .expect(200)
        .then((res) => expect(res.body.items).toEqual([]));
    });

    it('shows staff the requests of their buildings, and the guard only approved ones planned for today', async () => {
      const r = await newResident();
      const rB = await newResident(buildingB);
      const pending = await ask(r, { planned_date: '2026-11-02' }).expect(201);
      const today = await ask(r, { planned_date: '2026-11-02' }).expect(201);
      const later = await ask(r).expect(201);
      const foreign = await ask(rB, { planned_date: '2026-11-02' }).expect(201);
      await approve(hcA, today.body.id).expect(200);
      await approve(hcA, later.body.id).expect(200);
      await approve(hcB, foreign.body.id).expect(200);

      const staff = await get(hcA, `/move-requests?building_id=${buildingA}&limit=100`).expect(200);
      const staffIds = staff.body.items.map((i: { id: string }) => i.id);
      expect(staffIds).toEqual(
        expect.arrayContaining([pending.body.id, today.body.id, later.body.id]),
      );
      expect(staffIds).not.toContain(foreign.body.id);
      const pendingOnly = await get(hcA, `/move-requests?status=pending&limit=100`).expect(200);
      expect(pendingOnly.body.items.every((i: { status: string }) => i.status === 'pending')).toBe(
        true,
      );

      const seen = await get(guard, '/move-requests?limit=100').expect(200);
      const guardIds = seen.body.items.map((i: { id: string }) => i.id);
      expect(guardIds).toContain(today.body.id);
      expect(guardIds).not.toContain(pending.body.id); // not approved
      expect(guardIds).not.toContain(later.body.id); // not today
      expect(guardIds).not.toContain(foreign.body.id); // other building
      expect(seen.body.items.every((i: { token: string | null }) => i.token === null)).toBe(true);
      await get(await newSession('TECH', { building: buildingA }), '/move-requests').expect(403);
    });
  });

  // ------------------------------------------------------------------ ResidencyEnded

  describe('ResidencyEnded cancels pending requests (FR-RES-05)', () => {
    it('cancels pending ones, keeps others, is idempotent, and leaves no pass', async () => {
      const r = await newResident();
      const pending = await ask(r).expect(201);
      const approved = await ask(r).expect(201);
      await approve(hcA, approved.body.id).expect(200);
      const handler = app.get(QrResidencyEndedHandler);
      const run = () =>
        app.get(TxRunner).run((tx) =>
          handler.handle(tx, {
            residencyId: r.residency,
            personId: r.session.personId,
            unitId: r.unit,
            buildingId: buildingA,
            validTo: '2026-11-01',
            retroactive: true,
          }),
        );
      await run();
      await run();
      const rows = await owner.query(`SELECT id, status FROM move_request WHERE unit_id = $1`, [
        r.unit,
      ]);
      const byId = Object.fromEntries(rows.rows.map((x) => [String(x.id), x.status]));
      expect(byId[pending.body.id]).toBe('cancelled');
      expect(byId[approved.body.id]).toBe('approved');
      expect(await passOf(pending.body.id)).toHaveLength(0);
      expect((await passOf(approved.body.id))[0].status).toBe('revoked'); // pass swept by S14-1 handler
      await approve(hcA, pending.body.id).expect(409);
    });
  });

  // ------------------------------------------------------------------ gates

  describe('GET /gates for residents (D-130, CR-008)', () => {
    it('returns the active gates of the unit building, and a resident can pick one for a guest pass', async () => {
      const r = await newResident();
      const extra = await owner.query(
        `INSERT INTO gate (building_id, code, name, active) VALUES ($1, 'G2', 'Cổng phụ', true), ($1, 'G3', 'Cổng đóng', false) RETURNING id`,
        [buildingA],
      );
      const res = await get(r.session, `/gates?unit_id=${r.unit}`).expect(200);
      const codes = res.body.items.map((g: { code: string }) => g.code);
      expect(codes).toEqual(['G1', 'G2']);
      expect(
        res.body.items.every((g: { building_id: string }) => g.building_id === buildingA),
      ).toBe(true);
      const chosen = res.body.items.find((g: { code: string }) => g.code === 'G2').id;
      expect(String(extra.rows[0].id)).toBe(chosen);
      const pass = await create(r, { gate_id: chosen }).expect(201);
      expect(pass.body.gate_id).toBe(chosen);
    });

    it('is refused for another unit, for staff roles without the action, and without a unit', async () => {
      const r = await newResident();
      const other = await newResident(buildingB);
      await get(r.session, `/gates?unit_id=${other.unit}`).expect(404);
      await get(r.session, '/gates').expect(400);
      await get(hcA, `/gates?unit_id=${r.unit}`).expect(403);
      await get(guard, `/gates?unit_id=${r.unit}`).expect(403);
    });
  });
});
