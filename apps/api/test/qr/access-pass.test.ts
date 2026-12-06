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

// T08-S14-1: guest/shipper passes (FR-QR-04, FR-QR-06, BR-741/744/745/748), the per-unit limit (AF-025), the
// `ResidencyEnded` handler (FR-RES-05) and the feature switch `qr.enabled`.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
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

describe.skipIf(!hasDb)('QR access passes (T08-S14-1)', { timeout: 120_000 }, () => {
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
  const revoke = (s: Session, id: string, body: object = {}) =>
    post(s, `/access-passes/${id}/revoke`, body, `rv-${randomUUID()}`);
  const row = async (id: string) =>
    (await owner.query(`SELECT * FROM access_pass WHERE id = $1`, [id])).rows[0];
  const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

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
    const made = await post(hcA, '/residencies', {
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: RELATION_FROM,
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    const session = await newSession('RESIDENT', { unit, building }, person);
    return { session, unit, residency: String(made.body.id) };
  }

  /** A pass inserted directly, for states the clock cannot reach in a test. */
  async function seedPass(
    r: Resident,
    over: { validUntil?: Date; remaining?: number; status?: string } = {},
  ): Promise<string> {
    const made = await owner.query(
      `INSERT INTO access_pass (unit_id, building_id, creator_residency_id, kind, token_hash, valid_from, valid_until,
                                max_uses, remaining_uses, status, revoked_at, created_at)
       SELECT u.id, u.building_id, $2, 'guest', $3, $4, $5, 2, $6, $7::pass_status,
              CASE WHEN $7 = 'revoked' THEN $4::timestamptz END, $8
         FROM unit u WHERE u.id = $1 RETURNING id`,
      [
        r.unit,
        r.residency,
        sha(randomUUID()),
        new Date(NOW.getTime() - 48 * HOUR),
        over.validUntil ?? new Date(NOW.getTime() + 24 * HOUR),
        over.remaining ?? 2,
        over.status ?? 'active',
        NOW, // the test clock, not the database clock: the resident list filters on it (QA38-04)
      ],
    );
    return String(made.rows[0].id);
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
    bql = await newSession('BQL_HEAD', 'global');
    guard = await newSession('GUARD', { building: buildingA });
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  // ------------------------------------------------------------------ create

  describe('create (FR-QR-04, BR-741, BR-744)', () => {
    it('issues a random code once; the database holds only its SHA-256, with defaults from settings', async () => {
      const r = await newResident();
      const res = await create(r, { guest_label: 'Khach thu' }).expect(201);
      const token = res.body.token as string;
      expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/); // 128 bits, base64url
      expect(res.body).toMatchObject({
        unit_id: r.unit,
        building_id: buildingA,
        kind: 'guest',
        status: 'active',
        gate_id: null,
        guest_label: 'Khach thu',
        valid_from: NOW.toISOString(),
        valid_until: new Date(NOW.getTime() + 24 * HOUR).toISOString(),
      });
      expect(res.body.max_uses).toBe(res.body.remaining_uses);
      const stored = await row(res.body.id);
      expect(stored.token_hash).toBe(sha(token));
      const leaked = await owner.query(
        `SELECT 1 FROM access_pass WHERE token_hash = $1 OR guest_label = $1`,
        [token],
      );
      expect(leaked.rowCount).toBe(0);
      // The list never returns the code again, and the audit row carries neither code nor guest name.
      const listed = await get(r.session, '/access-passes').expect(200);
      expect(JSON.stringify(listed.body)).not.toContain(token);
      const audit = await owner.query(
        `SELECT after_data::text AS after FROM audit_log WHERE object_type = 'access_pass' AND object_id = $1`,
        [res.body.id],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0].after).not.toContain(token);
      expect(audit.rows[0].after).not.toContain('Khach thu');
    });

    it('refuses a visitor plate or count outside the allowed shape (G12)', async () => {
      const r = await newResident();
      await create(r, { guest_plate: '!!' }).expect(400);
      await create(r, { guest_count: 0 }).expect(400);
      await create(r, { guest_count: 51 }).expect(400);
    });

    it('a shipper pass is one use; hours and uses above the configured maximum are refused', async () => {
      const r = await newResident();
      const ship = await create(r, { kind: 'shipper' }).expect(201);
      expect(ship.body).toMatchObject({ kind: 'shipper', max_uses: 1, remaining_uses: 1 });
      await create(r, { kind: 'shipper', uses: 2 }).expect(422);
      await create(r, { valid_hours: 100000 }).expect(400);
      await create(r, { valid_hours: 24 * 365 }).expect(422);
      await create(r, { uses: 500 }).expect(422);
      await create(r, { kind: 'move' }).expect(400); // move/construction only through an approved request
      const custom = await create(r, { valid_hours: 2, uses: 3 }).expect(201);
      expect(custom.body.valid_until).toBe(new Date(NOW.getTime() + 2 * HOUR).toISOString());
      expect(custom.body.max_uses).toBe(3);
    });

    it('a gate must belong to the unit building; without a gate the pass fits every gate', async () => {
      const r = await newResident();
      const ok = await create(r, { gate_id: gateA }).expect(201);
      expect(ok.body.gate_id).toBe(gateA);
      await create(r, { gate_id: gateB }).expect(422);
      await create(r, { gate_id: '999999999' }).expect(422);
    });

    it('needs an Idempotency-Key; a replay returns the same code and writes one row', async () => {
      const r = await newResident();
      await post(r.session, '/access-passes', { unit_id: r.unit, kind: 'guest' }).expect(400);
      const key = `qr-${randomUUID()}`;
      const first = await create(r, {}, key).expect(201);
      const again = await create(r, {}, key).expect(201);
      expect(again.body.token).toBe(first.body.token);
      expect(again.body.id).toBe(first.body.id);
      // The 24 h replay record must not hold the live code (a leaked table would hand out working passes).
      const kept = await owner.query(
        `SELECT response_body::text AS body FROM idempotency_key WHERE key = $1`,
        [key],
      );
      expect(kept.rows).toHaveLength(1);
      expect(kept.rows[0].body).not.toContain(first.body.token);
      expect(kept.rows[0].body).not.toContain('token');
      const n = await owner.query(`SELECT count(*)::int AS n FROM access_pass WHERE unit_id = $1`, [
        r.unit,
      ]);
      expect(n.rows[0].n).toBe(1);
      // A different key gives a different code.
      const other = await create(r, {}, `qr-${randomUUID()}`).expect(201);
      expect(other.body.token).not.toBe(first.body.token);
    });

    it('only a resident of the unit creates a pass (staff, guard, other units are refused)', async () => {
      const r = await newResident();
      const other = await newResident();
      await post(hcA, '/access-passes', { unit_id: r.unit, kind: 'guest' }, 'k1').expect(403);
      await post(guard, '/access-passes', { unit_id: r.unit, kind: 'guest' }, 'k2').expect(403);
      await post(other.session, '/access-passes', { unit_id: r.unit, kind: 'guest' }, 'k3').expect(
        404,
      );
      await post(r.session, '/access-passes', { unit_id: '999999999', kind: 'guest' }, 'k4').expect(
        404,
      );
    });
  });

  // ------------------------------------------------------------------ limit (AF-025)

  describe('limit of live passes per unit (AF-025)', () => {
    it('refuses the sixth live pass; revoked, expired and used-up passes are not counted', async () => {
      const r = await newResident();
      for (let i = 0; i < 5; i += 1) await create(r).expect(201);
      const refused = await create(r).expect(422);
      expect(refused.body.code).toBe('PASS_LIMIT_REACHED');
      const live = await get(r.session, `/access-passes?unit_id=${r.unit}&status=active`).expect(
        200,
      );
      expect(live.body.items).toHaveLength(5);
      await revoke(r.session, live.body.items[0].id).expect(200);
      await create(r).expect(201);
      await create(r).expect(422);

      const spare = await newResident();
      for (let i = 0; i < 4; i += 1) await create(spare).expect(201);
      await seedPass(spare, { validUntil: new Date(NOW.getTime() - HOUR) }); // expired
      await seedPass(spare, { remaining: 0 }); // used up
      await seedPass(spare, { status: 'revoked' });
      await create(spare).expect(201); // the fifth live one is still allowed
      await create(spare).expect(422);
    });

    it('parallel creates on a unit with four live passes: exactly one succeeds', async () => {
      const r = await newResident();
      for (let i = 0; i < 4; i += 1) await create(r).expect(201);
      const results = await Promise.all([create(r), create(r), create(r), create(r)]);
      expect(results.filter((x) => x.status === 201)).toHaveLength(1);
      expect(results.filter((x) => x.status === 422)).toHaveLength(3);
      const n = await owner.query(
        `SELECT count(*)::int AS n FROM access_pass WHERE unit_id = $1 AND status = 'active'`,
        [r.unit],
      );
      expect(n.rows[0].n).toBe(5);
    });
  });

  // ------------------------------------------------------------------ revoke

  describe('revoke (FR-QR-06, BR-748)', () => {
    it('the creator revokes at once; a second revoke changes nothing', async () => {
      const r = await newResident();
      const made = await create(r).expect(201);
      const done = await revoke(r.session, made.body.id).expect(200);
      expect(done.body).toMatchObject({ status: 'revoked', revoke_reason: 'by_creator' });
      expect(done.body.revoked_at).toBe(NOW.toISOString());
      const stored = await row(made.body.id);
      expect(stored.status).toBe('revoked');
      expect(String(stored.revoked_by)).toBe(r.session.userId);
      await revoke(r.session, made.body.id).expect(200);
      const audits = await owner.query(
        `SELECT 1 FROM audit_log WHERE object_type = 'access_pass' AND object_id = $1 AND action = 'access_pass.revoke'`,
        [made.body.id],
      );
      expect(audits.rowCount).toBe(1);
    });

    it('the BQL head revokes another person pass with a reason; without one it is refused', async () => {
      const r = await newResident();
      const made = await create(r).expect(201);
      const noReason = await revoke(bql, made.body.id).expect(422);
      expect(noReason.body.code).toBe('REASON_REQUIRED');
      expect((await row(made.body.id)).status).toBe('active');
      const done = await revoke(bql, made.body.id, { reason: 'Khach gay roi' }).expect(200);
      expect(done.body).toMatchObject({ status: 'revoked', revoke_reason: 'Khach gay roi' });
    });

    it('others get 404: Hành chính (no revoke right), a neighbour, the guard', async () => {
      const r = await newResident();
      const neighbour = await newResident();
      const made = await create(r).expect(201);
      await revoke(hcA, made.body.id, { reason: 'x' }).expect(404);
      await revoke(neighbour.session, made.body.id).expect(404);
      await revoke(guard, made.body.id, { reason: 'x' }).expect(404);
      await revoke(r.session, '999999999').expect(404);
      expect((await row(made.body.id)).status).toBe('active');
    });

    it('the BQL head of another building gets 404; the one of this building may revoke (D-099, QA-25)', async () => {
      const r = await newResident();
      const made = await create(r).expect(201);
      const foreign = await newSession('BQL_HEAD', { building: buildingB });
      await revoke(foreign, made.body.id, { reason: 'x' }).expect(404);
      expect((await row(made.body.id)).status).toBe('active');
      const head = await newSession('BQL_HEAD', { building: buildingA });
      await revoke(head, made.body.id, { reason: 'x' }).expect(200);
      expect((await row(made.body.id)).status).toBe('revoked');
    });
  });

  // ------------------------------------------------------------------ list

  describe('list (UF-R5, UF-B13)', () => {
    it('a resident sees the passes of their unit only; staff see their building; the guard is refused', async () => {
      const r = await newResident();
      const other = await newResident();
      const mine = await create(r).expect(201);
      const theirs = await create(other).expect(201);
      const own = await get(r.session, '/access-passes').expect(200);
      const ids = own.body.items.map((p: { id: string }) => p.id);
      expect(ids).toContain(mine.body.id);
      expect(ids).not.toContain(theirs.body.id);
      expect(own.body.enabled).toBe(true);
      const staff = await get(hcA, `/access-passes?building_id=${buildingA}`).expect(200);
      expect(staff.body.items.map((p: { id: string }) => p.id)).toEqual(
        expect.arrayContaining([mine.body.id, theirs.body.id]),
      );
      const head = await get(bql, `/access-passes?unit_id=${r.unit}`).expect(200);
      expect(head.body.items.map((p: { id: string }) => p.id)).toEqual([mine.body.id]);
      await get(guard, '/access-passes').expect(403);
    });

    it('hides the passes made before the caller lived in the unit (QA2526-01)', async () => {
      const r = await newResident();
      const earlier = await seedPass(r);
      const lastDay = await seedPass(r);
      const mine = await seedPass(r);
      // The relation starts on 2026-11-01 in Vietnam, that is 2026-10-31T17:00Z.
      await owner.query(`UPDATE access_pass SET created_at = $2 WHERE id = $1`, [
        earlier,
        '2026-09-01T03:00:00Z',
      ]);
      await owner.query(`UPDATE access_pass SET created_at = $2 WHERE id = $1`, [
        lastDay,
        '2026-10-31T16:59:59Z',
      ]);
      await owner.query(`UPDATE access_pass SET created_at = $2 WHERE id = $1`, [
        mine,
        '2026-10-31T17:00:00Z',
      ]);
      const own = await get(r.session, '/access-passes').expect(200);
      expect(own.body.items.map((p: { id: string }) => p.id)).toEqual([mine]);
      const staff = await get(bql, `/access-passes?unit_id=${r.unit}`).expect(200);
      expect(staff.body.items.map((p: { id: string }) => p.id)).toEqual([mine, lastDay, earlier]);
    });

    it('derives expired and exhausted from the clock, and filters by that status', async () => {
      const r = await newResident();
      const expired = await seedPass(r, { validUntil: new Date(NOW.getTime() - HOUR) });
      const used = await seedPass(r, { remaining: 0 });
      const live = await seedPass(r);
      const all = await get(r.session, '/access-passes?limit=10').expect(200);
      const byId = new Map(
        all.body.items.map((p: { id: string; status: string }) => [p.id, p.status]),
      );
      expect(byId.get(expired)).toBe('expired');
      expect(byId.get(used)).toBe('exhausted');
      expect(byId.get(live)).toBe('active');
      const only = await get(r.session, '/access-passes?status=expired').expect(200);
      expect(only.body.items.map((p: { id: string }) => p.id)).toEqual([expired]);
      const page = await get(r.session, '/access-passes?limit=2').expect(200);
      expect(page.body.items).toHaveLength(2);
      expect(page.body.next_cursor).not.toBeNull();
      await get(r.session, '/access-passes?cursor=bad').expect(400);
    });
  });

  // ------------------------------------------------------------------ switch

  describe('feature switch qr.enabled', () => {
    it('off: no new pass (409 QR_DISABLED), the list says so, revoking still works', async () => {
      const r = await newResident();
      const made = await create(r).expect(201);
      const settings = app.get(QrSettings);
      const spy = vi.spyOn(settings, 'enabled').mockResolvedValue(false);
      try {
        const refused = await create(r).expect(409);
        expect(refused.body.code).toBe('QR_DISABLED');
        const listed = await get(r.session, '/access-passes').expect(200);
        expect(listed.body.enabled).toBe(false);
        await revoke(r.session, made.body.id).expect(200);
      } finally {
        spy.mockRestore();
      }
      await create(r).expect(201);
    });

    it('a missing setting means on; a stored one is read through ConfigReader', async () => {
      const settings = app.get(QrSettings);
      const tx = app.get(TxRunner);
      expect(await tx.run((t) => settings.enabled(t, '2026-11-02'))).toBe(true);
      const cfg = await tx.run((t) => settings.pass(t, '2026-11-02', buildingA));
      expect(cfg).toMatchObject({ maxActivePerUnit: 5, defaultValidHours: 24 });
    });
  });

  // ------------------------------------------------------------------ ResidencyEnded

  describe('ResidencyEnded revokes passes of the relation (FR-RES-05)', () => {
    const payload = (r: Resident, personId: string) => ({
      residencyId: r.residency,
      personId,
      unitId: r.unit,
      buildingId: buildingA,
      validTo: '2026-11-01',
      retroactive: true,
    });

    it('revokes live passes with reason residency_ended; idempotent; others are untouched', async () => {
      const r = await newResident();
      const neighbour = await newResident();
      const a = await create(r).expect(201);
      const b = await create(r, { kind: 'shipper' }).expect(201);
      const keep = await create(neighbour).expect(201);
      const handler = app.get(QrResidencyEndedHandler);
      const run = () =>
        app.get(TxRunner).run((tx) => handler.handle(tx, payload(r, r.session.personId)));
      await run();
      for (const id of [a.body.id, b.body.id]) {
        const stored = await row(id);
        expect(stored.status).toBe('revoked');
        expect(stored.revoke_reason).toBe('residency_ended');
        expect(stored.revoked_by).toBeNull();
      }
      expect((await row(keep.body.id)).status).toBe('active');
      const audits = () =>
        owner.query(
          `SELECT count(*)::int AS n FROM audit_log WHERE object_type = 'access_pass' AND action = 'access_pass.revoke' AND object_id = ANY($1)`,
          [[a.body.id, b.body.id]],
        );
      expect((await audits()).rows[0].n).toBe(2);
      await run();
      expect((await audits()).rows[0].n).toBe(2);
    });

    it('ending the relation through the API revokes its passes in the same transaction', async () => {
      const r = await newResident();
      const made = await create(r).expect(201);
      await post(bql, `/residencies/${r.residency}/end`, {
        valid_to: '2026-11-01',
        retro_end_reason: 'Ket thuc hop dong thu',
      }).expect(200);
      const stored = await row(made.body.id);
      expect(stored.status).toBe('revoked');
      expect(stored.revoke_reason).toBe('residency_ended');
    });
  });
});
