import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { QrSettings } from '../../src/modules/qr/qr.settings';
import { Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S14-3: the guard scan (FR-QR-07/08/09/11, BR-741/742/743, api-contract §9.2): two steps, atomic use taking
// under parallel scans (seq-01 invariant #01), exit that only records, one `gate_scan_log` row per decision, no code at rest.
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

describe.skipIf(!hasDb)('QR guard scan (T08-S14-3)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let gateA: string;
  let gateA2: string;
  let gateB: string;
  let hcA: Session;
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
    gateA2 = String(
      (
        await owner.query(
          `INSERT INTO gate (building_id, code, name) VALUES ($1, 'G2', 'Cổng A2') RETURNING id`,
          [buildingA],
        )
      ).rows[0].id,
    );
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
          RATE_LIMIT_QR_SCAN_MAX: '25',
          RATE_LIMIT_READ_MAX: '100000',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    hcAll = await newSession('ADMIN_CSKH', 'global');
    bql = await newSession('BQL_HEAD', 'global');
    guard = await newSession('GUARD', { building: buildingA });
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  beforeEach(async () => {
    // A fresh guard per test: the qr_scan allowance is per guard and gate.
    guard = await newSession('GUARD', { building: buildingA });
  });
  const check = (s: Session, body: object) => post(s, '/gate/scans/check', body);
  const scan = (s: Session, body: object, key: string | null = `sc-${randomUUID()}`) =>
    post(s, '/gate/scans', body, key ?? undefined);
  const logs = async (where: string, args: unknown[]) =>
    (await owner.query(`SELECT * FROM gate_scan_log WHERE ${where} ORDER BY id`, args)).rows;
  /** A real pass issued through the API (so the code is the one a resident would show). */
  async function issue(r: Resident, body: object = {}): Promise<{ id: string; token: string }> {
    const res = await create(r, { uses: 2, ...body }).expect(201);
    return { id: String(res.body.id), token: String(res.body.token) };
  }
  const expire = (id: string) =>
    owner.query(`UPDATE access_pass SET valid_from = $2, valid_until = $3 WHERE id = $1`, [
      id,
      new Date(NOW.getTime() - 48 * HOUR),
      new Date(NOW.getTime() - HOUR),
    ]);
  const entry = (token: string, gate = gateA) => ({ token, gate_id: gate, direction: 'in' });
  const admit = (s: Session, token: string, gate = gateA, key?: string | null) =>
    scan(s, { ...entry(token, gate), decision: 'admit' }, key);

  // ------------------------------------------------------------------ step 1: check

  describe('personal notice (D-171)', () => {
    it('tells the resident who made the code when it is admitted, once, with no guest name', async () => {
      const r = await newResident();
      const pass = await issue(r);
      const inbox = async () =>
        (await get(r.session, '/me/notifications').expect(200)).body.personal.items as {
          kind: string;
          title: string;
          body: string;
          link: string;
        }[];
      const before = (await inbox()).length;
      await check(guard, entry(pass.token)).expect(200);
      expect(await inbox()).toHaveLength(before);
      await admit(guard, pass.token).expect(200);
      const rows = await inbox();
      expect(rows).toHaveLength(before + 1);
      expect(rows[0]).toMatchObject({ kind: 'qr_scanned', link: '/access-passes' });
      const used = await issue(r, { uses: 1 });
      await owner.query(`UPDATE access_pass SET remaining_uses = 0 WHERE id = $1`, [used.id]);
      await admit(guard, used.token);
      expect(await inbox()).toHaveLength(before + 1);
    });
  });

  describe('check (no side effect)', () => {
    it('tells whether the entry would pass, shows the unit and guest, and changes nothing', async () => {
      const r = await newResident();
      const p = await issue(r, { guest_label: 'Khach A', uses: 2 });
      const before = await owner.query(`SELECT count(*)::int AS n FROM gate_scan_log`);
      for (let i = 0; i < 3; i += 1) {
        const res = await check(guard, entry(p.token)).expect(200);
        expect(res.body).toMatchObject({
          would_allow: true,
          reason: 'ok',
          guest_label: 'Khach A',
          kind: 'guest',
          remaining_uses: 2,
        });
        expect(res.body.unit_label).toContain(tag);
      }
      expect((await row(p.id)).remaining_uses).toBe(2);
      const after = await owner.query(`SELECT count(*)::int AS n FROM gate_scan_log`);
      expect(after.rows[0].n).toBe(before.rows[0].n);
    });

    it('shows the guard the visitor count, plate and purpose a resident entered (G12)', async () => {
      const r = await newResident();
      const p = await issue(r, {
        guest_label: 'Khach G12',
        guest_count: 3,
        guest_plate: '59a1-123.45',
        visit_purpose: 'Tham nguoi than',
      });
      const res = await check(guard, entry(p.token)).expect(200);
      expect(res.body).toMatchObject({
        guest_count: 3,
        guest_plate: '59A1-123.45',
        visit_purpose: 'Tham nguoi than',
      });
    });

    it('names the reason: unknown, expired, no uses, wrong gate, revoked, another building', async () => {
      const r = await newResident();
      const reasonOf = async (token: string, gate = gateA) =>
        (await check(guard, entry(token, gate)).expect(200)).body;

      const unknown = await reasonOf('khong-ton-tai-0123456789');
      expect(unknown).toMatchObject({ would_allow: false, reason: 'unknown', guest_label: null });

      const old = await issue(r);
      await expire(old.id);
      expect((await reasonOf(old.token)).reason).toBe('expired');

      const used = await issue(r, { uses: 1 });
      await owner.query(`UPDATE access_pass SET remaining_uses = 0 WHERE id = $1`, [used.id]);
      expect((await reasonOf(used.token)).reason).toBe('no_uses');

      const bound = await issue(r, { gate_id: gateA });
      expect((await reasonOf(bound.token, gateA2)).reason).toBe('gate');
      expect((await reasonOf(bound.token, gateA)).reason).toBe('ok');

      const gone = await issue(r);
      await revoke(r.session, gone.id).expect(200);
      expect((await reasonOf(gone.token)).reason).toBe('revoked');

      // A pass of building B scanned in building A: refused, and none of its details are shown.
      const other = await newResident(buildingB);
      const foreign = await issue(other, { guest_label: 'Khach B' });
      const seen = await reasonOf(foreign.token);
      expect(seen).toMatchObject({ would_allow: false, reason: 'gate', guest_label: null });
      expect(seen.unit_label).toBeNull();
    });

    it('an exit is never blocked: would_allow stays true and the reason says what an entry would meet', async () => {
      const r = await newResident();
      const p = await issue(r);
      await revoke(r.session, p.id).expect(200);
      const res = await check(guard, { ...entry(p.token), direction: 'out' }).expect(200);
      expect(res.body).toMatchObject({ would_allow: true, reason: 'revoked' });
    });

    it('a creator whose relation ended yesterday is refused before the ResidencyEnded sweep ran (00:00 gap)', async () => {
      const r = await newResident();
      const p = await issue(r);
      await owner.query(`UPDATE residency SET valid_to = '2026-11-01' WHERE id = $1`, [
        r.residency,
      ]);
      expect((await check(guard, entry(p.token)).expect(200)).body).toMatchObject({
        would_allow: false,
        reason: 'revoked',
      });
      const res = await admit(guard, p.token).expect(200);
      expect(res.body).toMatchObject({ decision: 'denied', result: 'denied_revoked' });
      expect((await row(p.id)).remaining_uses).toBe(2);
    });
  });

  // ------------------------------------------------------------------ step 2: decide

  describe('decide (FR-QR-07, FR-QR-09)', () => {
    it('admit takes one use and writes exactly one log row; the use after the last is refused', async () => {
      const r = await newResident();
      const p = await issue(r, { uses: 2, guest_label: 'Khach C' });
      const first = await admit(guard, p.token).expect(200);
      expect(first.body).toMatchObject({
        decision: 'allowed',
        result: 'allowed',
        reason: 'ok',
        remaining_uses: 1,
        guest_label: 'Khach C',
      });
      const second = await admit(guard, p.token).expect(200);
      expect(second.body).toMatchObject({ decision: 'allowed', remaining_uses: 0 });
      const third = await admit(guard, p.token).expect(200);
      expect(third.body).toMatchObject({ decision: 'denied', result: 'denied_no_uses' });
      expect((await row(p.id)).remaining_uses).toBe(0);
      const written = await logs('pass_id = $1', [p.id]);
      expect(written.map((l) => l.result)).toEqual(['allowed', 'allowed', 'denied_no_uses']);
      expect(written[0]).toMatchObject({
        gate_id: gateA,
        building_id: buildingA,
        guard_user_id: guard.userId,
        direction: 'in',
        is_backfill: false,
        deny_reason: null,
        presented_hash: null,
      });
      expect(new Date(written[0].occurred_at).toISOString()).toBe(NOW.toISOString());
      expect(String(first.body.log_id)).toBe(String(written[0].id));
    });

    it('re-checks at the decision: a pass revoked or expired after step 1 is refused and no use is taken', async () => {
      const r = await newResident();
      const p = await issue(r);
      await check(guard, entry(p.token)).expect(200);
      await revoke(r.session, p.id).expect(200); // FR-QR-06: the next scan is refused
      const res = await admit(guard, p.token).expect(200);
      expect(res.body).toMatchObject({ decision: 'denied', result: 'denied_revoked' });
      expect((await row(p.id)).remaining_uses).toBe(2);
      const q = await issue(r);
      await expire(q.id);
      expect((await admit(guard, q.token).expect(200)).body.result).toBe('denied_expired');
    });

    it('wrong gate, another building and unknown codes are refused with the matching result', async () => {
      const r = await newResident();
      const bound = await issue(r, { gate_id: gateA });
      const wrong = await admit(guard, bound.token, gateA2).expect(200);
      expect(wrong.body.result).toBe('denied_gate');
      expect((await row(bound.id)).remaining_uses).toBe(2);

      const other = await newResident(buildingB);
      const foreign = await issue(other);
      const cross = await admit(guard, foreign.token).expect(200);
      expect(cross.body.result).toBe('denied_gate');
      expect((await row(foreign.id)).remaining_uses).toBe(2);
      // The log of building A never points at the pass of building B; it keeps the hash of what was shown.
      const crossLog = (await logs('id = $1', [cross.body.log_id]))[0];
      expect(crossLog).toMatchObject({ pass_id: null, presented_hash: sha(foreign.token) });

      const token = ['khong', 'ton', 'tai', '0123456789'].join('-');
      const unknown = await admit(guard, token).expect(200);
      expect(unknown.body.result).toBe('denied_unknown');
      const unknownLog = (await logs('id = $1', [unknown.body.log_id]))[0];
      expect(unknownLog).toMatchObject({ pass_id: null, presented_hash: sha(token) });
    });

    it('deny needs a reason (422), takes no use, and writes one denied_by_guard row', async () => {
      const r = await newResident();
      const p = await issue(r, { uses: 1 });
      const body = { ...entry(p.token), decision: 'deny' };
      const missing = await scan(guard, body).expect(422);
      expect(missing.body.code).toBe('REASON_REQUIRED');
      await scan(guard, { ...body, deny_reason: '   ' }).expect(422);
      expect(await logs('pass_id = $1', [p.id])).toHaveLength(0);
      const res = await scan(guard, { ...body, deny_reason: 'Khách say, không khớp tên' }).expect(
        200,
      );
      expect(res.body).toMatchObject({
        decision: 'denied',
        result: 'denied_by_guard',
        reason: 'guard',
      });
      expect((await row(p.id)).remaining_uses).toBe(1);
      const written = await logs('pass_id = $1', [p.id]);
      expect(written).toHaveLength(1);
      expect(written[0]).toMatchObject({
        result: 'denied_by_guard',
        deny_reason: 'Khách say, không khớp tên',
      });
      // The valid pass still works afterwards.
      expect((await admit(guard, p.token).expect(200)).body.decision).toBe('allowed');
    });

    it('an exit is only recorded: no use taken, accepted even for an exhausted, revoked or unknown code', async () => {
      const r = await newResident();
      const p = await issue(r, { uses: 1 });
      await admit(guard, p.token).expect(200); // uses now 0
      const out = (t: string, extra: object = {}) =>
        scan(guard, { token: t, gate_id: gateA, direction: 'out', decision: 'admit', ...extra });
      const res = await out(p.token).expect(200);
      expect(res.body).toMatchObject({ decision: 'recorded', result: 'recorded_out' });
      expect((await row(p.id)).remaining_uses).toBe(0);
      await revoke(r.session, p.id).expect(200);
      expect((await out(p.token).expect(200)).body.result).toBe('recorded_out');
      const token = ['ra', 'khong', 'ton', 'tai', '012345'].join('-');
      const unknown = await out(token).expect(200);
      expect(unknown.body.result).toBe('recorded_out');
      expect((await logs('id = $1', [unknown.body.log_id]))[0]).toMatchObject({
        pass_id: null,
        presented_hash: sha(token),
        direction: 'out',
      });
      // Refusing an exit is not a thing (FR-QR-08).
      await out(p.token, { decision: 'deny', deny_reason: 'x' }).expect(422);
      const written = await logs('pass_id = $1 AND direction = $2', [p.id, 'out']);
      expect(written.map((l) => l.result)).toEqual(['recorded_out', 'recorded_out']);
    });
  });

  // ------------------------------------------------------------------ parallel

  describe('parallel scans (FR-QR-07, seq-01 #01)', () => {
    it('two guards on the last use: exactly one allowed, the other denied_no_uses', async () => {
      const r = await newResident();
      const guard2 = await newSession('GUARD', { building: buildingA });
      const p = await issue(r, { uses: 1 });
      const results = await Promise.all([admit(guard, p.token), admit(guard2, p.token)]);
      results.forEach((x) => expect(x.status).toBe(200));
      expect(results.map((x) => x.body.result).sort()).toEqual(['allowed', 'denied_no_uses']);
      expect((await row(p.id)).remaining_uses).toBe(0);
      expect(await logs('pass_id = $1', [p.id])).toHaveLength(2);
    });

    it('eight parallel scans of a 3-use pass: exactly 3 allowed, the rest denied, uses never below 0', async () => {
      const r = await newResident();
      const guards = [guard, await newSession('GUARD', { building: buildingA })];
      const p = await issue(r, { uses: 3 });
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => admit(guards[i % 2] as Session, p.token)),
      );
      results.forEach((x) => expect(x.status).toBe(200));
      const allowed = results.filter((x) => x.body.result === 'allowed');
      expect(allowed).toHaveLength(3);
      expect(results.filter((x) => x.body.result === 'denied_no_uses')).toHaveLength(5);
      expect(allowed.map((x) => x.body.remaining_uses).sort()).toEqual([0, 1, 2]);
      expect((await row(p.id)).remaining_uses).toBe(0);
      const written = await logs('pass_id = $1', [p.id]);
      expect(written).toHaveLength(8);
      expect(written.filter((l) => l.result === 'allowed')).toHaveLength(3);
    });

    it('a revoke racing a scan: the scan took the use before it, or it is denied_revoked; never both', async () => {
      const r = await newResident();
      const p = await issue(r, { uses: 1 });
      const [scanned, revoked] = await Promise.all([
        admit(guard, p.token),
        revoke(r.session, p.id),
      ]);
      expect(revoked.status).toBe(200);
      expect(['allowed', 'denied_revoked']).toContain(scanned.body.result);
      const stored = await row(p.id);
      expect(stored.status).toBe('revoked');
      expect(stored.remaining_uses).toBe(scanned.body.result === 'allowed' ? 0 : 1);
    });
  });

  // ------------------------------------------------------------------ idempotency, no code at rest

  describe('Idempotency-Key and the code at rest', () => {
    it('needs the key (400); a retry returns the same outcome and writes one row, one use', async () => {
      const r = await newResident();
      const p = await issue(r, { uses: 2 });
      await admit(guard, p.token, gateA, null).expect(400);
      expect(await logs('pass_id = $1', [p.id])).toHaveLength(0);
      const key = `idem-${randomUUID()}`;
      const a = await admit(guard, p.token, gateA, key).expect(200);
      const b = await admit(guard, p.token, gateA, key).expect(200);
      expect(b.body).toEqual(a.body);
      expect((await row(p.id)).remaining_uses).toBe(1);
      expect(await logs('pass_id = $1', [p.id])).toHaveLength(1);
      // The same key with another body is a conflict, not a second scan.
      const reused = await scan(
        guard,
        { ...entry(p.token), direction: 'out', decision: 'admit' },
        key,
      );
      expect(reused.status).toBeGreaterThanOrEqual(400);
      expect(await logs('pass_id = $1', [p.id])).toHaveLength(1);
    });

    it('the raw code is never stored: not in the log, the idempotency table or the audit trail', async () => {
      const r = await newResident();
      const p = await issue(r);
      const key = `raw-${randomUUID()}`;
      const stranger = ['ma', 'la', '0123456789abcd'].join('-');
      await admit(guard, p.token, gateA, key).expect(200);
      await admit(guard, stranger).expect(200);
      for (const needle of [p.token, stranger]) {
        const found = await owner.query(
          `SELECT
             (SELECT count(*) FROM gate_scan_log WHERE gate_scan_log::text LIKE '%' || $1 || '%')
           + (SELECT count(*) FROM idempotency_key WHERE endpoint LIKE '%gate/scans%' AND idempotency_key::text LIKE '%' || $1 || '%')
           + (SELECT count(*) FROM audit_log WHERE audit_log::text LIKE '%' || $1 || '%') AS n`,
          [needle],
        );
        expect(Number(found.rows[0].n)).toBe(0);
      }
    });

    it('gate_scan_log is append-only for the application role', async () => {
      const r = await newResident();
      const p = await issue(r);
      await admit(guard, p.token).expect(200);
      await expect(pool.query(`UPDATE gate_scan_log SET result = 'allowed'`)).rejects.toThrow();
      await expect(pool.query(`DELETE FROM gate_scan_log`)).rejects.toThrow();
    });
  });

  // ------------------------------------------------------------------ authorization, switch, limits

  describe('who may scan, and the limits', () => {
    it('only a guard of the gate building: residents, staff and a guard of another building are refused', async () => {
      const r = await newResident();
      const p = await issue(r);
      for (const s of [r.session, hcA, bql]) {
        await check(s, entry(p.token)).expect(403);
        await admit(s, p.token).expect(403);
      }
      const guardB = await newSession('GUARD', { building: buildingB });
      await check(guardB, entry(p.token)).expect(404); // outside the guard's buildings: no hint the gate exists
      await admit(guardB, p.token).expect(404);
      await check(guard, { ...entry(p.token), gate_id: '999999999' }).expect(404);
      await owner.query(`UPDATE gate SET active = false WHERE id = $1`, [gateA2]);
      await check(guard, entry(p.token, gateA2)).expect(409);
      await owner.query(`UPDATE gate SET active = true WHERE id = $1`, [gateA2]);
      expect((await row(p.id)).remaining_uses).toBe(2);
    });

    it('bad bodies are 400 (direction, decision, missing code)', async () => {
      await check(guard, { token: '', gate_id: gateA, direction: 'in' }).expect(400);
      await check(guard, { token: 'abc', gate_id: gateA, direction: 'sideways' }).expect(400);
      await scan(guard, { ...entry('abc'), decision: 'maybe' }).expect(400);
    });

    it('QR switched off: both steps answer 409 QR_DISABLED and no row is written', async () => {
      const r = await newResident();
      const p = await issue(r);
      const spy = vi.spyOn(app.get(QrSettings), 'enabled').mockResolvedValue(false);
      try {
        expect((await check(guard, entry(p.token)).expect(409)).body.code).toBe('QR_DISABLED');
        await admit(guard, p.token).expect(409);
        expect(await logs('pass_id = $1', [p.id])).toHaveLength(0);
      } finally {
        spy.mockRestore();
      }
    });

    it('GET /gates: a guard sees the active gates of their building only; a resident needs unit_id', async () => {
      const r = await newResident();
      const res = await get(guard, '/gates').expect(200);
      const ids = (res.body.items as { id: string }[]).map((g) => g.id);
      expect(ids).toContain(gateA);
      expect(ids).not.toContain(gateB);
      await get(r.session, '/gates').expect(400);
      const own = await get(r.session, `/gates?unit_id=${r.unit}`).expect(200);
      expect((own.body.items as { id: string }[]).map((g) => g.id)).toContain(gateA);
    });

    it('step 1 is rate limited per guard and gate (qr_scan), so one chốt cannot be used to guess codes', async () => {
      const prober = await newSession('GUARD', { building: buildingA });
      let last = 200;
      for (let i = 0; i < 26; i += 1) {
        last = (await check(prober, entry(`doan-ma-${String(i).padStart(14, '0')}`))).status;
      }
      expect(last).toBe(429);
      // The decide step has its own bucket: an exhausted check allowance does not block the confirm (RV-01).
      expect((await admit(prober, 'doan-ma-quyet-dinh')).status).not.toBe(429);
      // Another gate has its own allowance.
      await check(prober, entry('doan-ma-khac', gateA2)).expect(200);
    });
  });

  // ------------------------------------------------------------------ S14-4: backfill and the log

  describe('backfill and gate log (FR-QR-10/11, SC-207)', () => {
    const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * HOUR).toISOString();
    const body = (over: object = {}) => ({
      gate_id: gateA,
      direction: 'in',
      decision: 'admit',
      occurred_at: at(2),
      ...over,
    });
    const backfill = (s: Session, b: object, key: string | null = `bf-${randomUUID()}`) =>
      post(s, '/gate/backfill', b, key ?? undefined);

    it('writes one marked row with the real time, takes no use and replays the same key', async () => {
      const r = await newResident();
      const p = await issue(r, { guest_label: 'Khach bu', uses: 2 });
      const key = `bf-${randomUUID()}`;
      const first = await backfill(guard, body({ token: p.token }), key).expect(200);
      expect(first.body).toMatchObject({
        result: 'allowed',
        is_backfill: true,
        pass_matched: true,
      });
      const again = await backfill(guard, body({ token: p.token }), key).expect(200);
      expect(again.body.log_id).toBe(first.body.log_id);
      const rows = await logs('pass_id = $1', [p.id]);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.is_backfill).toBe(true);
      expect(new Date(rows[0]!.occurred_at).toISOString()).toBe(at(2));
      expect(new Date(rows[0]!.recorded_at).toISOString()).toBe(NOW.toISOString());
      const left = await owner.query(`SELECT remaining_uses FROM access_pass WHERE id = $1`, [
        p.id,
      ]);
      expect(left.rows[0]!.remaining_uses).toBe(2);
    });

    it('refuses a future or too old time, a missing key, a deny without reason or on exit', async () => {
      await backfill(guard, body({ occurred_at: at(-1) })).expect(422);
      await backfill(guard, body({ occurred_at: at(73) })).expect(422);
      await backfill(guard, body({ occurred_at: '2026-11-02T08:00:00' })).expect(400);
      await backfill(guard, body(), null).expect(400);
      await backfill(guard, body({ decision: 'deny' })).expect(422);
      await backfill(guard, body({ decision: 'deny', direction: 'out', deny_reason: 'x' })).expect(
        422,
      );
      await backfill(guard, body({ decision: 'deny', deny_reason: 'Khong ro' })).expect(200);
    });

    it('audits a backfill once as qr.backfill, without the code or the deny reason', async () => {
      const r = await newResident();
      const p = await issue(r);
      const key = `bf-${randomUUID()}`;
      const denied = body({
        token: p.token,
        decision: 'deny',
        deny_reason: 'Khach khong khop ten',
      });
      const made = await backfill(guard, denied, key).expect(200);
      await backfill(guard, denied, key).expect(200);
      const rows = (
        await owner.query(
          `SELECT a.*, a::text AS raw FROM audit_log a
            WHERE action = 'qr.backfill' AND after_data->>'log_id' = $1`,
          [String(made.body.log_id)],
        )
      ).rows;
      expect(rows).toHaveLength(1);
      expect(String(rows[0].actor_user_id)).toBe(guard.userId);
      expect(rows[0].raw).not.toContain(p.token);
      expect(rows[0].raw).not.toContain('Khach khong khop ten');
    });

    it('report qr-scans: counters for the BQL of the building, no personal columns, 403 for a resident', async () => {
      const head = await newSession('BQL_HEAD', { building: buildingA });
      const r = await newResident();
      const p = await issue(r, { guest_label: 'Khach bao cao' });
      await admit(guard, p.token).expect(200);
      await scan(guard, { ...entry(p.token), direction: 'out', decision: 'admit' }).expect(200);
      await backfill(guard, body({ decision: 'deny', deny_reason: 'Khong ro' })).expect(200);
      const res = await get(head, '/reports/qr-scans').expect(200);
      const counters = ['allowed', 'denied', 'recorded_out', 'backfill', 'total'] as const;
      expect(res.body.columns).toEqual(['building_id', 'month', ...counters]);
      const rows = res.body.rows as Record<string, string | number>[];
      for (const line of rows) {
        expect(Object.keys(line).sort()).toEqual([...res.body.columns].sort());
        expect(line.building_id).toBe(buildingA);
      }
      const stored = (
        await owner.query(
          `SELECT count(*) FILTER (WHERE result = 'allowed')::int AS allowed,
                  count(*) FILTER (WHERE result::text LIKE 'denied%')::int AS denied,
                  count(*) FILTER (WHERE result = 'recorded_out')::int AS recorded_out,
                  count(*) FILTER (WHERE is_backfill)::int AS backfill,
                  count(*)::int AS total
             FROM gate_scan_log WHERE building_id = $1`,
          [buildingA],
        )
      ).rows[0];
      expect(res.body.totals).toEqual(stored);
      for (const c of counters) expect(res.body.totals[c]).toBeGreaterThan(0);
      await get(r.session, '/reports/qr-scans').expect(403);
    });

    it('is only for a guard of that building', async () => {
      await backfill(guard, body({ gate_id: gateB })).expect(404);
      await backfill(bql, body()).expect(403);
      const r = await newResident();
      await backfill(r.session, body()).expect(403);
    });

    it('lists the log by building, filters backfill rows and hides guest data from audit-only roles', async () => {
      const r = await newResident();
      const p = await issue(r, { guest_label: 'Khach nhat ky' });
      const made = await backfill(guard, body({ token: p.token, occurred_at: at(1) })).expect(200);
      const url = `/gate/scan-logs?gate_id=${gateA}&is_backfill=true&limit=100`;
      type Item = { id: string; building_id: string; guest_label: string | null };
      const mine = await get(guard, url).expect(200);
      const row = (mine.body.items as Item[]).find((i) => i.id === made.body.log_id);
      expect(row?.guest_label).toBe('Khach nhat ky');
      expect(JSON.stringify(mine.body)).not.toContain(p.token);

      const guardB = await newSession('GUARD', { building: buildingB });
      const other = await get(guardB, url).expect(200);
      expect(other.body.items).toEqual([]);

      const admin = await newSession('SYSADMIN', 'global');
      const seen = await get(admin, url).expect(200);
      const hidden = (seen.body.items as Item[]).find((i) => i.id === made.body.log_id);
      expect(hidden).toBeDefined();
      expect(hidden?.guest_label).toBeNull();

      await get(r.session, url).expect(403);
      const page = await get(guard, `/gate/scan-logs?limit=1`).expect(200);
      expect(page.body.items).toHaveLength(1);
      if (page.body.next_cursor) {
        const next = await get(
          guard,
          `/gate/scan-logs?limit=1&cursor=${page.body.next_cursor as string}`,
        ).expect(200);
        expect(next.body.items[0]?.id).not.toBe(page.body.items[0].id);
      }
    });
  });
});
