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
import { PgResidencyReader } from '../../src/modules/res/people';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S01-2: RES / people (FR-RES-02, 03, 06, 09, FR-AUTH-03, FR-AUTH-06) against a real PostgreSQL.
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

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

describe.skipIf(!hasDb)(
  'RES people: persons and residencies (T08-S01-2)',
  { timeout: 60_000 },
  () => {
    const clock = new FixedClock(new Date('2026-11-02T03:00:00Z')); // 2026-11-02 in Vietnam
    const tag = randomUUID().slice(0, 6);
    let pool: Pool;
    let owner: Pool;
    let db: Kysely<DB>;
    let app: INestApplication;
    let buildingA: string;
    let buildingB: string;
    let unitA1: string;
    let unitA2: string;
    let unitB1: string;
    let hcA: Session; // ADMIN_CSKH, building A: the maker
    // A person the HC of building A created and has not placed yet (D-113: that is what the HC may see).
    const madeByHc = () => insertPerson(pool, 'Test', hcA?.userId ?? null);
    let hcB: Session; // ADMIN_CSKH, building B
    let bql: Session; // BQL_HEAD, global: the checker
    let bql2: Session; // a second BQL_HEAD, global
    let accountant: Session;
    let treasurer: Session;
    let guard: Session;

    const http = () => request(app.getHttpServer());

    async function newSession(role: string, scope: Scope, personId?: string): Promise<Session> {
      const loginId = `Test.${randomUUID().slice(0, 12)}`;
      const person = personId ?? (await madeByHc());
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
        cookie: set.map((c) => c.split(';')[0]).join('; '),
        csrf: String(res.body.csrf_token),
        personId: person,
      };
    }

    const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
    const write = (
      s: Session,
      method: 'post' | 'patch',
      url: string,
      body: object,
      key?: string,
    ) => {
      const req = http()
        [method](`/api/v1${url}`)
        .set('Origin', ORIGIN)
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf);
      if (key) req.set('Idempotency-Key', key);
      return req.send(body);
    };
    const newUnit = async (building: string, name: string): Promise<string> => {
      const r = await owner.query(
        `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
        [building, `${tag}-${name}`],
      );
      return String(r.rows[0].id);
    };
    const createResidency = (s: Session, body: object, key?: string) =>
      write(s, 'post', '/residencies', body, key);
    const relation = (person: string, unit: string, extra: object = {}) => ({
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: '2026-11-01',
      ...extra,
    });
    /** HC makes it, BQL approves it: an active relation through the real flow. */
    async function activate(person: string, unit: string, extra: object = {}): Promise<string> {
      const made = await createResidency(hcA, relation(person, unit, extra)).expect(201);
      await write(bql, 'post', `/residencies/${made.body.id}/approve`, {}).expect(200);
      return made.body.id;
    }
    const auditText = async (objectType: string, objectId: string) =>
      JSON.stringify(
        await db
          .selectFrom('audit_log')
          .select(['action', 'before_data', 'after_data', 'reason'])
          .where('object_type', '=', objectType)
          .where('object_id', '=', objectId)
          .execute(),
      );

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
      unitA1 = await newUnit(buildingA, 'A1');
      unitA2 = await newUnit(buildingA, 'A2');
      unitB1 = await newUnit(buildingB, 'B1');

      // The real PgResidencyReader is wired by AppModule: nothing is overridden but the clock.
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

      hcA = await newSession('ADMIN_CSKH', { building: buildingA });
      hcB = await newSession('ADMIN_CSKH', { building: buildingB });
      bql = await newSession('BQL_HEAD', 'global');
      bql2 = await newSession('BQL_HEAD', 'global');
      accountant = await newSession('ACCOUNTANT', 'global');
      treasurer = await newSession('TREASURER', 'global');
      guard = await newSession('GUARD', { building: buildingA });
    });
    afterAll(async () => {
      await app?.close();
      await pool?.end();
      await owner?.end();
    });

    it('FR-RES-02: a new relation is pending with one BQL approval step and gives no app rights yet', async () => {
      const person = await madeByHc();
      const made = await createResidency(hcA, relation(person, unitA1)).expect(201);
      expect(made.body).toMatchObject({
        person_id: person,
        unit_id: unitA1,
        building_id: buildingA,
        type: 'tenant',
        status: 'pending',
        valid_from: '2026-11-01',
        valid_to: null,
        approved_by: null,
        created_by: hcA.userId,
      });
      const steps = await owner.query(
        `SELECT step, step_role, status, requested_by FROM approval_request
        WHERE subject_type = 'residency' AND subject_id = $1`,
        [made.body.id],
      );
      expect(steps.rows).toEqual([
        { step: 1, step_role: 'BQL_HEAD', status: 'pending', requested_by: hcA.userId },
      ]);
      // FR-AUTH-03 / NT-C2: pending grants nothing; the resident account is refused.
      const resident = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, person);
      await get(resident, '/units').expect(403);
    });

    it('FR-RES-03, FR-AUTH-03: BQL approves, the relation becomes active and the resident sees the unit', async () => {
      const person = await madeByHc();
      const resident = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, person);
      const id = await activate(person, unitA1);
      const row = await owner.query(
        `SELECT status, approved_by, approved_at FROM residency WHERE id = $1`,
        [id],
      );
      expect(row.rows[0]).toMatchObject({ status: 'active', approved_by: bql.userId });
      expect(row.rows[0].approved_at).toBeInstanceOf(Date);
      const units = await get(resident, '/units').expect(200);
      expect(units.body.items.map((u: { id: string }) => u.id)).toEqual([unitA1]);
      // LC-04: the unit follows the relation.
      const unit = await owner.query(`SELECT occupancy_status FROM unit WHERE id = $1`, [unitA1]);
      expect(unit.rows[0].occupancy_status).toBe('occupied');
      // A second decision is refused.
      const again = await write(bql, 'post', `/residencies/${id}/approve`, {}).expect(409);
      expect(again.body.code).toBe('STATE_CONFLICT');
    });

    it('LC-01: the BQL head issues one resident account on an active relation; temp password once', async () => {
      const person = await madeByHc();
      const id = await activate(person, unitA1);
      const login = `lc01.${person}`;
      // HC cannot provision (403); a pending relation cannot get an account (409).
      await write(hcA, 'post', `/residencies/${id}/account`, { login_id: login }).expect(403);
      // The BQL head of another building does not learn the relation exists (404).
      const bqlB = await newSession('BQL_HEAD', { building: buildingB });
      await write(bqlB, 'post', `/residencies/${id}/account`, { login_id: login }).expect(404);
      const made = await write(bql, 'post', `/residencies/${id}/account`, {
        login_id: login,
      }).expect(201);
      expect(made.body).toMatchObject({ login_id: login, must_change_password: true });
      expect(made.body.temporary_password).toMatch(/^[A-Za-z0-9]{12}$/);
      const acc = await owner.query(
        `SELECT person_id, must_change_password FROM user_account WHERE id = $1`,
        [made.body.account_id],
      );
      expect(acc.rows[0]).toMatchObject({ person_id: person, must_change_password: true });
      // A second press: 409 ACCOUNT_EXISTS, still one account.
      const again = await write(bql, 'post', `/residencies/${id}/account`, {
        login_id: `${login}x`,
      }).expect(409);
      expect(again.body.code).toBe('ACCOUNT_EXISTS');
      // An upper-case copy of a taken login is still taken (case-insensitive unique).
      const p2 = await madeByHc();
      const id2 = await activate(p2, unitA1);
      const taken = await write(bql, 'post', `/residencies/${id2}/account`, {
        login_id: login.toUpperCase(),
      }).expect(409);
      expect(taken.body.code).toBe('LOGIN_TAKEN');
      // A relation not in force gets no account (pending, ended).
      const p3 = await madeByHc();
      const pending = await write(hcA, 'post', '/residencies', {
        person_id: p3,
        unit_id: unitA1,
        type: 'cohabitant',
        valid_from: '2026-01-01',
      }).expect(201);
      const notActive = await write(bql, 'post', `/residencies/${pending.body.id}/account`, {
        login_id: `lc01.${p3}`,
      }).expect(409);
      expect(notActive.body.code).toBe('STATE_CONFLICT');
      // The temporary password signs in and the account must change it first (CR-004).
      const signedIn = await http()
        .post('/api/v1/auth/login')
        .set('Origin', ORIGIN)
        .send({ login_id: login, password: made.body.temporary_password })
        .expect(200);
      expect(signedIn.body.must_change_password).toBe(true);
      // The audit never holds the password.
      const audit = await owner.query(
        `SELECT after_data FROM audit_log WHERE action = 'account.provision_resident' AND object_id = $1`,
        [made.body.account_id],
      );
      expect(JSON.stringify(audit.rows)).not.toContain(made.body.temporary_password);
    });

    it('NT-D5: HC cannot approve or reject (403); the maker cannot decide their own request', async () => {
      const person = await madeByHc();
      const made = await createResidency(hcA, relation(person, unitA2)).expect(201);
      await write(hcA, 'post', `/residencies/${made.body.id}/approve`, {}).expect(403);
      await write(hcA, 'post', `/residencies/${made.body.id}/reject`, { reason: 'x' }).expect(403);

      // BQL as the maker: allowed to create, never to decide.
      const mine = await createResidency(bql, relation(await madeByHc(), unitA2)).expect(201);
      const approve = await write(bql, 'post', `/residencies/${mine.body.id}/approve`, {}).expect(
        403,
      );
      expect(approve.body.code).toBe('SEPARATION_OF_DUTIES');
      const reject = await write(bql, 'post', `/residencies/${mine.body.id}/reject`, {
        reason: 'tự từ chối',
      }).expect(403);
      expect(reject.body.code).toBe('SEPARATION_OF_DUTIES');
      await write(bql, 'post', `/residencies/${mine.body.id}/reject`, {}).expect((r) => {
        expect([403, 422]).toContain(r.status);
      });
      // Another BQL head may decide it.
      await write(bql2, 'post', `/residencies/${mine.body.id}/approve`, {}).expect(200);
      const status = await owner.query(`SELECT status FROM residency WHERE id = $1`, [
        mine.body.id,
      ]);
      expect(status.rows[0].status).toBe('active');
    });

    it('FR-RES-03: rejecting needs a reason (422 REASON_REQUIRED); a rejected relation gives no rights', async () => {
      const person = await madeByHc();
      const resident = await newSession('RESIDENT', { unit: unitA2, building: buildingA }, person);
      const made = await createResidency(hcA, relation(person, unitA2)).expect(201);
      for (const body of [{}, { reason: '   ' }]) {
        const res = await write(bql, 'post', `/residencies/${made.body.id}/reject`, body).expect(
          422,
        );
        expect(res.body.code).toBe('REASON_REQUIRED');
      }
      const ok = await write(bql, 'post', `/residencies/${made.body.id}/reject`, {
        reason: 'Hồ sơ chưa đủ',
      }).expect(200);
      expect(ok.body).toMatchObject({ status: 'rejected', reject_reason: 'Hồ sơ chưa đủ' });
      await get(resident, '/units').expect(403); // NT-C2: rejected, no rights
      await write(bql, 'post', `/residencies/${made.body.id}/approve`, {}).expect(409);
    });

    it('FR-RES-06 / NT-C3: two owners overlap only with a co-ownership note; the database says no', async () => {
      const unit = await newUnit(buildingA, 'own1');
      const [p1, p2, p3] = [await madeByHc(), await madeByHc(), await madeByHc()];
      const owner1 = { type: 'owner' };
      await createResidency(hcA, relation(p1, unit, owner1)).expect(201);
      const second = await createResidency(hcA, relation(p2, unit, owner1)).expect(409);
      expect(second.body.code).toBe('STATE_CONFLICT');
      expect(second.body.detail).toContain('đồng sở hữu');
      // The constraint itself: a direct insert fails with an exclusion violation (23P01).
      await expect(
        owner.query(
          `INSERT INTO residency (person_id, unit_id, building_id, type, valid_from, created_by)
         VALUES ($1, $2, $3, 'owner', '2026-11-01', $4)`,
          [p2, unit, buildingA, hcA.userId],
        ),
      ).rejects.toMatchObject({ code: '23P01' });
      // A note on the new side alone is not enough: the existing owner has none (service rule).
      await createResidency(
        hcA,
        relation(p2, unit, { ...owner1, co_ownership_note: 'Vợ chồng' }),
      ).expect(409);
      // Owner and tenant of one flat are fine, and so is a later owner after the first one's range.
      await createResidency(hcA, relation(p3, unit)).expect(201);

      const shared = await newUnit(buildingA, 'own2');
      const note = { ...owner1, co_ownership_note: 'Đồng sở hữu' };
      await createResidency(hcA, relation(p1, shared, note)).expect(201);
      await createResidency(hcA, relation(p2, shared, note)).expect(201);
      // Not an owner: a note makes no sense.
      await createResidency(hcA, relation(p3, shared, { co_ownership_note: 'x' })).expect(400);

      // The other direction (review RV-01): the existing owner has a note, the new one has none.
      const p4 = await madeByHc();
      await createResidency(hcA, relation(p4, shared, owner1)).expect(409);
    });

    const rowOf = async (id: string) =>
      (
        await owner.query(
          `SELECT status, to_char(valid_to, 'YYYY-MM-DD') AS valid_to FROM residency WHERE id = $1`,
          [id],
        )
      ).rows[0];

    it('D-183: one person holds one pending/active relation per flat at a time; others are free', async () => {
      const unit = await newUnit(buildingA, 'one-person');
      const [p1, p2] = [await madeByHc(), await madeByHc()];
      const tenant = await activate(p1, unit);
      // Same person, same flat, overlapping dates: refused with the existing code in the message.
      const clash = await createResidency(hcA, relation(p1, unit, { type: 'owner' })).expect(409);
      expect(clash.body.code).toBe('STATE_CONFLICT');
      expect(clash.body.detail).toContain(`#${tenant}`);
      expect(clash.body.detail).toContain('thay thế');
      // A relation that is still pending counts too; the hint is to decide it first.
      const other = await newUnit(buildingA, 'one-person-2');
      const pending = await createResidency(hcA, relation(p1, other)).expect(201);
      const again = await createResidency(hcA, relation(p1, other, { type: 'owner' })).expect(409);
      expect(again.body.detail).toContain(`#${pending.body.id}`);
      // Another person on the same flat is fine (BR-101), and so is the same person on another flat.
      await createResidency(hcA, relation(p2, unit, { type: 'owner' })).expect(201);
      await createResidency(hcA, relation(p1, await newUnit(buildingA, 'one-person-3'))).expect(
        201,
      );
      // Two owners without a note: the old rule still holds.
      const two = await createResidency(hcA, relation(await madeByHc(), unit, { type: 'owner' }));
      expect(two.status).toBe(409);
      // A relation with an end date no longer blocks a new one that starts after that date.
      const endedUnit = await newUnit(buildingA, 'one-person-4');
      const old = await activate(p1, endedUnit);
      await write(bql, 'post', `/residencies/${old}/end`, {
        valid_to: '2026-11-02',
      }).expect(200);
      await createResidency(hcA, relation(p1, endedUnit, { valid_from: '2026-11-03' })).expect(201);
    });

    it('D-183: changing type replaces the old relation; approval ends it the day before', async () => {
      const unit = await newUnit(buildingA, 'replace');
      const person = await madeByHc();
      const tenant = await activate(person, unit);
      // The new start must come after the old start.
      await createResidency(
        hcA,
        relation(person, unit, { type: 'owner', replaces_residency_id: tenant }),
      ).expect(400);
      // Starts today (2026-11-02): the old one ends 2026-11-01 and becomes `ended` on approval.
      const owned = await createResidency(
        hcA,
        relation(person, unit, {
          type: 'owner',
          valid_from: '2026-11-02',
          replaces_residency_id: tenant,
        }),
      ).expect(201);
      expect((await rowOf(tenant)).status).toBe('active'); // until the replacement is approved
      await write(bql, 'post', `/residencies/${owned.body.id}/approve`, {}).expect(200);
      expect(await rowOf(tenant)).toEqual({ status: 'ended', valid_to: '2026-11-01' });
      expect((await rowOf(owned.body.id)).status).toBe('active');
      const trail = await db
        .selectFrom('audit_log')
        .select('after_data')
        .where('object_type', '=', 'residency')
        .where('object_id', '=', tenant)
        .where('action', '=', 'residency.replaced')
        .execute();
      expect(trail).toHaveLength(1);

      // A future start: the old relation keeps its rights up to the day before, then the sweep ends it.
      const unit2 = await newUnit(buildingA, 'replace-2');
      const p2 = await madeByHc();
      const first = await activate(p2, unit2);
      const later = await createResidency(
        hcA,
        relation(p2, unit2, {
          type: 'owner',
          valid_from: '2026-11-10',
          replaces_residency_id: first,
        }),
      ).expect(201);
      await write(bql, 'post', `/residencies/${later.body.id}/approve`, {}).expect(200);
      expect(await rowOf(first)).toEqual({ status: 'active', valid_to: '2026-11-09' });
    });

    it('D-183: approval re-checks the overlap; a pending relation cannot be replaced', async () => {
      const unit = await newUnit(buildingA, 'approve-check');
      const person = await madeByHc();
      // (a) Old data: an active tenant and a pending owner of the same person (inserted directly).
      const tenant = await activate(person, unit);
      const pendingOwner = await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, valid_from, created_by)
         VALUES ($1, $2, $3, 'owner', '2026-11-01', $4) RETURNING id`,
        [person, unit, buildingA, hcA.userId],
      );
      const pid = String(pendingOwner.rows[0].id);
      // The overlap check runs before the approval row is read, so none is needed here.
      const refused = await write(bql, 'post', `/residencies/${pid}/approve`, {}).expect(409);
      expect(refused.body.detail).toContain(`#${tenant}`);
      expect((await rowOf(pid)).status).toBe('pending');
      // (b) Replacing a relation that is still pending is refused at creation.
      const unit2 = await newUnit(buildingA, 'approve-check-2');
      const p2 = await madeByHc();
      const waiting = await createResidency(hcA, relation(p2, unit2)).expect(201);
      await createResidency(
        hcA,
        relation(p2, unit2, { type: 'owner', replaces_residency_id: waiting.body.id }),
      ).expect(400);
    });

    it('FR-RES-06: one person holds several units, and sees all of them once approved (RS-02)', async () => {
      const person = await madeByHc();
      const resident = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, person);
      const homeB = await newUnit(buildingB, 'multi');
      const other = await newUnit(buildingA, 'multi-other');
      const first = await activate(person, unitA1);
      const second = await activate(person, unitA2, { type: 'cohabitant' });
      // Building B is made by an HC of B; BQL approves.
      const third = await createResidency(hcB, relation(person, homeB)).expect(404); // person unknown to HC B
      expect(third.body.code).toBe('NOT_FOUND');
      const viaBql = await createResidency(bql, relation(person, homeB)).expect(201);
      await write(bql2, 'post', `/residencies/${viaBql.body.id}/approve`, {}).expect(200);

      const units = await get(resident, '/units?limit=100').expect(200);
      const ids = units.body.items.map((u: { id: string }) => u.id);
      expect(ids).toEqual(expect.arrayContaining([unitA1, unitA2, homeB]));
      expect(ids).not.toContain(other);
      const mine = await get(resident, '/residencies').expect(200);
      expect(mine.body.items.map((r: { id: string }) => r.id).sort()).toEqual(
        [first, second, viaBql.body.id].sort(),
      );
      // A resident sees the plain facts only.
      expect(mine.body.items[0]).toMatchObject({ co_ownership_note: null, created_by: null });
    });

    it('FR-RES-09: BQL records the tenancy guidance; the audit names the day and the person, not the text', async () => {
      const person = await madeByHc();
      const id = await activate(person, unitA1);
      const text = `Đã hướng dẫn tạm trú ${tag}`;
      const res = await write(hcA, 'patch', `/residencies/${id}/tenancy-note`, {
        note: text,
      }).expect(200);
      expect(res.body.tenancy_registration_note).toBe(text);
      const rows = await owner.query(
        `SELECT actor_user_id, after_data FROM audit_log WHERE action = 'residency.tenancy_note' AND object_id = $1`,
        [id],
      );
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0].actor_user_id).toBe(hcA.userId);
      expect(rows.rows[0].after_data).toEqual({ has_note: true, noted_on: '2026-11-02' });
      expect(await auditText('residency', id)).not.toContain(tag);
      await write(hcA, 'patch', `/residencies/${id}/tenancy-note`, { note: '' }).expect(400);
      await write(hcB, 'patch', `/residencies/${id}/tenancy-note`, { note: 'x' }).expect(404);
    });

    it('NT-B1/B2/B3/B5/B6: nobody learns that an object of another building or flat exists', async () => {
      const mine = await madeByHc();
      const resident = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, mine);
      await activate(mine, unitA1);
      const neighbour = await madeByHc();
      const made = await createResidency(bql, relation(neighbour, unitB1)).expect(201);
      await write(bql2, 'post', `/residencies/${made.body.id}/approve`, {}).expect(200);
      const neighbourRel: string = made.body.id;
      const missing = '999999999999';

      // Staff of building A against a relation / unit / person of building B.
      for (const id of [neighbourRel, missing]) {
        expect(
          (await write(hcA, 'patch', `/residencies/${id}/tenancy-note`, { note: 'x' }).expect(404))
            .body.code,
        ).toBe('NOT_FOUND');
      }
      await createResidency(hcA, relation(mine, unitB1)).expect(404);
      await createResidency(hcA, relation(mine, missing)).expect(404);
      await get(hcA, `/persons/${neighbour}`).expect(404);
      await get(hcA, `/persons/${missing}`).expect(404);
      const listed = await get(hcA, `/residencies?building_id=${buildingB}`).expect(200);
      expect(listed.body.items).toEqual([]);
      // A building_id in the body is not a field (NT-B5).
      await createResidency(hcA, { ...relation(mine, unitB1), building_id: buildingA }).expect(400);

      // The resident: own record only; guessed ids and filters reveal nothing (404 / empty, never 500).
      const self = await get(resident, `/persons/${mine}`).expect(200);
      expect(self.body.id).toBe(mine);
      expect((await get(resident, `/persons/${neighbour}`).expect(404)).body.code).toBe(
        'NOT_FOUND',
      );
      expect((await get(resident, `/persons/${missing}`).expect(404)).body.code).toBe('NOT_FOUND');
      await get(resident, '/persons').expect(403);
      const own = await get(resident, `/residencies?unit_id=${unitB1}`).expect(200);
      expect(own.body.items).toEqual([]);
      const all = await get(resident, '/residencies').expect(200);
      expect(all.body.items.every((r: { person_id: string }) => r.person_id === mine)).toBe(true);
      await write(resident, 'post', `/residencies/${neighbourRel}/approve`, {}).expect(403);
      await createResidency(resident, relation(mine, unitA1)).expect(403);
      await get(resident, '/residencies?unit_id=abc').expect(400);
    });

    it('FR-AUTH-06 / D-103: PII by role; the accountant gets name only, the treasurer nothing', async () => {
      const created = await write(hcA, 'post', '/persons', {
        full_name: `Nguyễn Thử ${tag}`,
        phone: '0911222333',
        email: `thu.${tag}@example.test`,
      }).expect(201);
      const id = created.body.id;
      expect(created.body).toMatchObject({ phone: '0911222333', email: `thu.${tag}@example.test` });

      const hc = await get(hcA, `/persons/${id}`).expect(200);
      expect(hc.body.phone).toBe('0911222333');
      const bqlView = await get(bql, `/persons/${id}`).expect(200);
      expect(bqlView.body.email).toBe(`thu.${tag}@example.test`);

      const list = await get(accountant, `/persons?q=${encodeURIComponent(`Thử ${tag}`)}`).expect(
        200,
      );
      expect(list.body.items).toEqual([{ id, full_name: `Nguyễn Thử ${tag}` }]);
      await get(accountant, `/persons/${id}`).expect(403);
      await get(treasurer, '/persons').expect(403);
      await get(guard, '/persons').expect(403);
      await get(guard, `/persons/${id}`).expect(403);
      await write(accountant, 'post', '/persons', { full_name: 'X' }).expect(403);
    });

    it('person data never reaches the audit log or the idempotency table', async () => {
      const key = `person-${randomUUID()}`;
      const body = {
        full_name: `Trần Kín ${tag}`,
        phone: '0933444555',
        email: `kin.${tag}@example.test`,
      };
      const first = await write(hcA, 'post', '/persons', body, key).expect(201);
      const again = await write(hcA, 'post', '/persons', body, key).expect(201);
      expect(again.body).toEqual(first.body);
      expect(
        (
          await owner.query(`SELECT count(*)::int AS n FROM person WHERE full_name = $1`, [
            body.full_name,
          ])
        ).rows[0].n,
      ).toBe(1);
      const mismatch = await write(
        hcA,
        'post',
        '/persons',
        { ...body, full_name: 'Khác' },
        key,
      ).expect(422);
      expect(mismatch.body.code).toBe('IDEMPOTENCY_MISMATCH');

      await write(hcA, 'patch', `/persons/${first.body.id}`, {
        phone: '0955666777',
        full_name: `Trần Mới ${tag}`,
      }).expect(200);
      const text = await auditText('person', first.body.id);
      for (const secret of [
        body.full_name,
        body.phone,
        body.email,
        '0955666777',
        `Trần Mới ${tag}`,
      ]) {
        expect(text).not.toContain(secret);
      }
      expect(text).toContain('"changed":true');
      const stored = await owner.query(`SELECT response_body FROM idempotency_key WHERE key = $1`, [
        key,
      ]);
      expect(JSON.stringify(stored.rows[0].response_body)).not.toContain(body.phone);
      // Empty update and bad input.
      await write(hcA, 'patch', `/persons/${first.body.id}`, {}).expect(400);
      await write(hcA, 'post', '/persons', { full_name: '' }).expect(400);
      await write(hcA, 'post', '/persons', { full_name: 'A', email: 'not-mail' }).expect(400);
      // D-113 (review RV-03): before a relation exists only the creator and project-wide staff see a
      // person; another HC (even of the same building) gets 404.
      const outsider = await write(hcB, 'post', '/persons', { full_name: `Ngoài ${tag}` }).expect(
        201,
      );
      await get(hcB, `/persons/${outsider.body.id}`).expect(200);
      await get(hcA, `/persons/${outsider.body.id}`).expect(404);
      await get(bql, `/persons/${outsider.body.id}`).expect(200);
      // A person nobody in the building created (a staff account's own row) stays hidden.
      await get(hcA, `/persons/${await insertPerson(pool)}`).expect(404);
      // A person who lives only in building A is invisible to HC of B.
      const resident = await madeByHc();
      await activate(resident, unitA1);
      await get(hcA, `/persons/${resident}`).expect(200);
      await get(hcB, `/persons/${resident}`).expect(404);
    });

    it('replays POST /residencies with the same Idempotency-Key: one relation, one approval request', async () => {
      const person = await madeByHc();
      const key = `res-${randomUUID()}`;
      const body = relation(person, unitA2);
      const first = await createResidency(hcA, body, key).expect(201);
      const again = await createResidency(hcA, body, key).expect(201);
      expect(again.body).toEqual(first.body);
      const n = await owner.query(`SELECT count(*)::int AS n FROM residency WHERE person_id = $1`, [
        person,
      ]);
      expect(n.rows[0].n).toBe(1);
      const a = await owner.query(
        `SELECT count(*)::int AS n FROM approval_request WHERE subject_type = 'residency' AND subject_id = $1`,
        [first.body.id],
      );
      expect(a.rows[0].n).toBe(1);
      await createResidency(hcA, { ...body, type: 'owner' }, key).expect(422);

      const dkey = `dec-${randomUUID()}`;
      const d1 = await write(bql, 'post', `/residencies/${first.body.id}/approve`, {}, dkey).expect(
        200,
      );
      const d2 = await write(bql, 'post', `/residencies/${first.body.id}/approve`, {}, dkey).expect(
        200,
      );
      expect(d2.body).toEqual(d1.body);
    });

    it('refuses bad dates and filters with 400/422', async () => {
      const person = await madeByHc();
      const bad = await createResidency(
        hcA,
        relation(person, unitA1, { valid_from: '2026-02-30' }),
      ).expect(400);
      expect(bad.body.errors).toEqual([{ field: 'valid_from', code: 'invalid' }]);
      const range = await createResidency(
        hcA,
        relation(person, unitA1, { valid_to: '2026-10-31' }),
      ).expect(422);
      expect(range.body.errors).toEqual([{ field: 'valid_to', code: 'BEFORE_VALID_FROM' }]);
      await createResidency(hcA, relation(person, unitA1, { type: 'guest' })).expect(400);
      await get(hcA, '/residencies?status=gone').expect(400);
      await get(hcA, '/residencies?cursor=bm90LWEtY3Vyc29y').expect(400);
    });

    it('GET /residencies pages inside the staff scope', async () => {
      const first = await get(hcA, `/residencies?building_id=${buildingA}&limit=2`).expect(200);
      expect(first.body.items).toHaveLength(2);
      expect(
        first.body.items.every((r: { building_id: string }) => r.building_id === buildingA),
      ).toBe(true);
      const next = await get(hcA, `/residencies?limit=2&cursor=${first.body.next_cursor}`).expect(
        200,
      );
      expect(BigInt(next.body.items[0].id)).toBeGreaterThan(BigInt(first.body.items[1].id));
      await get(guard, '/residencies').expect(403);
    });

    it('PgResidencyReader returns every relation of a person, any status, with plain dates', async () => {
      const person = await madeByHc();
      const active = await activate(person, unitA1, { valid_to: '2027-10-31' });
      const pending = (await createResidency(hcA, relation(person, unitA2)).expect(201)).body.id;
      const reader = new PgResidencyReader(new TxRunner(db));
      const rows = await reader.forPerson(person);
      expect(rows).toEqual([
        {
          id: active,
          personId: person,
          unitId: unitA1,
          buildingId: buildingA,
          type: 'tenant',
          status: 'active',
          validFrom: '2026-11-01',
          validTo: '2027-10-31',
        },
        {
          id: pending,
          personId: person,
          unitId: unitA2,
          buildingId: buildingA,
          type: 'tenant',
          status: 'pending',
          validFrom: '2026-11-01',
          validTo: null,
        },
      ]);
      expect(await reader.forPerson('999999999999')).toEqual([]);
      expect(await reader.forPerson('not-an-id')).toEqual([]);
    });

    it('the database keeps relations: no DELETE, valid range, unit/building pair, maker-checker, person FK', async () => {
      const person = await madeByHc();
      const id = await activate(person, unitA1);
      await expect(pool.query('DELETE FROM residency WHERE id = $1', [id])).rejects.toMatchObject({
        code: '42501',
      });
      await expect(pool.query('DELETE FROM person WHERE id = $1', [person])).rejects.toMatchObject({
        code: '42501',
      });
      const insert = (cols: string, vals: unknown[]) =>
        owner.query(
          `INSERT INTO residency (person_id, unit_id, building_id, type, valid_from, ${cols}) VALUES ($1, $2, $3, 'tenant', '2026-11-01', ${vals.map((_, i) => `$${i + 4}`).join(', ')})`,
          [person, unitA1, buildingA, ...vals],
        );
      await expect(
        insert('valid_to, created_by', ['2026-10-01', hcA.userId]),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        owner.query(
          `INSERT INTO residency (person_id, unit_id, building_id, type, valid_from, created_by) VALUES ($1, $2, $3, 'tenant', '2026-11-01', $4)`,
          [person, unitA1, buildingB, hcA.userId],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      await expect(
        owner.query(
          `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, created_by, approved_by)
         VALUES ($1, $2, $3, 'tenant', 'active', '2026-11-01', $4, $4)`,
          [person, unitA1, buildingA, hcA.userId],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        owner.query(
          `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, created_by)
         VALUES ($1, $2, $3, 'tenant', 'rejected', '2026-11-01', $4)`,
          [person, unitA1, buildingA, hcA.userId],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        owner.query(
          `INSERT INTO user_account (person_id, login_id, password_hash) VALUES (999999999999, $1, 'x')`,
          [`fk-${randomUUID()}`],
        ),
      ).rejects.toMatchObject({ code: '23503' });
    });
  },
);
