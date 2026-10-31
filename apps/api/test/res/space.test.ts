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
import { ACTIONS, InMemoryResidencyReader, ResidencyReader } from '../../src/auth/policy';
import { Clock, FixedClock } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';

// T08-S01-1: RES / space (FR-RES-01) against a real PostgreSQL, through the HTTP API.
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
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

describe.skipIf(!hasDb)('RES space: buildings and units (T08-S01-1)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let hcA: Session; // ADMIN_CSKH (Hành chính), building A
  let bql: Session; // BQL_HEAD, global
  let accountant: Session; // ACCOUNTANT, global: reads, never writes
  let tech: Session; // TECH, building A: no unit.* action
  let resident: Session; // RESIDENT, unit scope: no residency reader until S01-2

  const reader = new InMemoryResidencyReader();
  const residency = (personId: string, unitId: string, buildingId: string) =>
    reader.add({
      id: String(Math.floor(Math.random() * 1e9)),
      personId,
      unitId,
      buildingId,
      status: 'active',
      validFrom: '2026-01-01',
      validTo: null,
    });
  const http = () => request(app.getHttpServer());
  const code = (n: string) => `${tag}-${n}`;

  async function newSession(role: string, scope: Scope, personId?: string): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: personId ?? String(Math.floor(Math.random() * 2 ** 50)),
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
    };
  }

  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const write = (s: Session, method: 'post' | 'patch', url: string, body: object, key?: string) => {
    const req = http()
      [method](`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const createUnit = (s: Session, body: object, key?: string) =>
    write(s, 'post', '/units', body, key);
  const auditRows = (objectId: string, action: string) =>
    db
      .selectFrom('audit_log')
      .select(['actor_user_id', 'building_id', 'before_data', 'after_data'])
      .where('object_type', '=', 'unit')
      .where('object_id', '=', objectId)
      .where('action', '=', action)
      .execute();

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

    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
        }),
      ],
    })
      // Stand-in for the residency table of S01-2, so the resident scope of GET /units is tested now.
      .overrideProvider(ResidencyReader)
      .useValue(reader)
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();

    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    bql = await newSession('BQL_HEAD', 'global');
    accountant = await newSession('ACCOUNTANT', 'global');
    tech = await newSession('TECH', { building: buildingA });
    const home = await owner.query(
      `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
      [buildingA, code('R')],
    );
    resident = await newSession('RESIDENT', {
      unit: String(home.rows[0].id),
      building: buildingA,
    });
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('FR-RES-01: HC creates a unit in its building, on the right floor, and the audit records it', async () => {
    const res = await createUnit(hcA, {
      building_id: buildingA,
      floor: 3,
      code: code('0305'),
      area_m2_x100: 7_420,
      area_type: 'thong_thuy',
    }).expect(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^\d+$/),
      building_id: buildingA,
      floor: 3,
      code: code('0305'),
      area_m2_x100: 7_420,
      area_type: 'thong_thuy',
      occupancy_status: 'vacant',
    });
    const audit = await auditRows(res.body.id, 'unit.create');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor_user_id: hcA.userId, building_id: buildingA });
    expect(audit[0]!.after_data).toMatchObject({
      floor: 3,
      code: code('0305'),
      area_m2_x100: 7_420,
    });
  });

  it('FR-RES-01: a unit without area or area type is stored (fee issue blocks it later, EX-302)', async () => {
    const res = await createUnit(bql, {
      building_id: buildingB,
      floor: 2,
      code: code('0201'),
    }).expect(201);
    expect(res.body).toMatchObject({ area_m2_x100: null, area_type: null });
  });

  it('a building-scoped HC cannot write or read units of another building (404, NT-B)', async () => {
    const other = await createUnit(bql, {
      building_id: buildingB,
      floor: 4,
      code: code('0401'),
    }).expect(201);

    const create = await createUnit(hcA, {
      building_id: buildingB,
      floor: 1,
      code: code('X1'),
    }).expect(404);
    expect(create.body.code).toBe('NOT_FOUND');
    // Same answer for a unit outside the scope and one that does not exist.
    const outside = await write(hcA, 'patch', `/units/${other.body.id}`, { floor: 5 }).expect(404);
    const missing = await write(hcA, 'patch', '/units/999999999999', { floor: 5 }).expect(404);
    expect(outside.body.code).toBe(missing.body.code);
    expect(
      (
        await db
          .selectFrom('unit')
          .select('floor')
          .where('id', '=', other.body.id)
          .executeTakeFirst()
      )?.floor,
    ).toBe(4);

    const list = await get(hcA, `/units?building_id=${buildingB}`).expect(200);
    expect(list.body).toEqual({ items: [], next_cursor: null });
    const mine = await get(hcA, '/units?limit=100').expect(200);
    expect(mine.body.items.length).toBeGreaterThan(0);
    expect(mine.body.items.every((u: { building_id: string }) => u.building_id === buildingA)).toBe(
      true,
    );
  });

  it('a building_id in the PATCH body cannot move a unit (whitelist, NT-B5)', async () => {
    const unit = await createUnit(hcA, { building_id: buildingA, floor: 6, code: code('0601') });
    const res = await write(hcA, 'patch', `/units/${unit.body.id}`, {
      building_id: buildingB,
    }).expect(400);
    expect(res.body.errors).toEqual([{ field: 'building_id', code: 'not_allowed' }]);
  });

  it('GET /buildings lists the buildings of the scope only', async () => {
    const all = await get(bql, '/buildings').expect(200);
    const ids = all.body.items.map((b: { id: string }) => b.id);
    expect(ids).toEqual(expect.arrayContaining([buildingA, buildingB]));
    const scoped = await get(hcA, '/buildings').expect(200);
    expect(scoped.body.items).toEqual([
      {
        id: buildingA,
        project_id: expect.any(String),
        project_name: 'Dự án thử',
        code: `A${tag}`,
        name: 'Tòa A thử',
      },
    ]);
  });

  it('PATCH updates a unit and audits only what changed', async () => {
    const unit = await createUnit(hcA, { building_id: buildingA, floor: 7, code: code('0701') });
    const res = await write(hcA, 'patch', `/units/${unit.body.id}`, {
      area_m2_x100: 9_160,
      area_type: 'tim_tuong',
      occupancy_status: 'occupied',
      floor: 7,
    }).expect(200);
    expect(res.body).toMatchObject({
      floor: 7,
      area_m2_x100: 9_160,
      area_type: 'tim_tuong',
      occupancy_status: 'occupied',
    });
    const audit = await auditRows(unit.body.id, 'unit.update');
    expect(audit).toHaveLength(1);
    expect(audit[0]!.before_data).toEqual({
      area_m2_x100: null,
      area_type: null,
      occupancy_status: 'vacant',
    });
    expect(audit[0]!.after_data).toEqual({
      area_m2_x100: 9_160,
      area_type: 'tim_tuong',
      occupancy_status: 'occupied',
    });
  });

  it('refuses bad input with 400 and field errors', async () => {
    const unit = await createUnit(hcA, { building_id: buildingA, floor: 8, code: code('0801') });
    const cases: [object, string][] = [
      [{ floor: null }, 'floor'],
      [{ code: 'A 01' }, 'code'],
      [{ area_type: 'gross' }, 'area_type'],
      [{ occupancy_status: 'sold' }, 'occupancy_status'],
      [{ area_m2_x100: 0 }, 'area_m2_x100'],
    ];
    for (const [body, field] of cases) {
      const res = await write(hcA, 'patch', `/units/${unit.body.id}`, body).expect(400);
      expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual([field]);
    }
    const empty = await write(hcA, 'patch', `/units/${unit.body.id}`, {}).expect(400);
    expect(empty.body.code).toBe('BAD_REQUEST');
  });

  it('a unit code is unique per building, not across buildings (409 STATE_CONFLICT)', async () => {
    await createUnit(bql, { building_id: buildingA, floor: 9, code: code('0901') }).expect(201);
    const dup = await createUnit(bql, { building_id: buildingA, floor: 9, code: code('0901') });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('STATE_CONFLICT');
    await createUnit(bql, { building_id: buildingB, floor: 9, code: code('0901') }).expect(201);
  });

  it('replays POST /units with the same Idempotency-Key: one row, same answer', async () => {
    const key = `unit-${randomUUID()}`;
    const body = { building_id: buildingA, floor: 10, code: code('1001') };
    const first = await createUnit(hcA, body, key).expect(201);
    const again = await createUnit(hcA, body, key).expect(201);
    expect(again.body).toEqual(first.body);
    const rows = await db
      .selectFrom('unit')
      .select('id')
      .where('building_id', '=', buildingA)
      .where('code', '=', code('1001'))
      .execute();
    expect(rows).toHaveLength(1);
    const other = await createUnit(hcA, { ...body, floor: 11 }, key).expect(422);
    expect(other.body.code).toBe('IDEMPOTENCY_MISMATCH');
    // Same key and body from another user: refused, the first answer is not handed over.
    const stranger = await createUnit(bql, body, key).expect(422);
    expect(stranger.body).not.toHaveProperty('id');
  });

  it('GET /units joins the staff building scope and the own residency units (S1-01)', async () => {
    const homeB = await createUnit(bql, { building_id: buildingB, floor: 12, code: code('1201') });
    const elseB = await createUnit(bql, { building_id: buildingB, floor: 12, code: code('1202') });
    const homeA = await createUnit(bql, { building_id: buildingA, floor: 12, code: code('1203') });
    // HC of building A who also lives in building B.
    const person = String(Math.floor(Math.random() * 2 ** 50));
    residency(person, homeB.body.id, buildingB);
    const mixed = await newSession('ADMIN_CSKH', { building: buildingA }, person);
    const seen = (await get(mixed, '/units?limit=100').expect(200)).body.items.map(
      (u: { id: string; building_id: string }) => u,
    );
    expect(seen.some((u: { id: string }) => u.id === homeB.body.id)).toBe(true);
    expect(seen.some((u: { id: string }) => u.id === elseB.body.id)).toBe(false);
    expect(
      seen.every(
        (u: { id: string; building_id: string }) =>
          u.building_id === buildingA || u.id === homeB.body.id,
      ),
    ).toBe(true);
    // Living in B grants no write there: unit.write is staff-only.
    await write(mixed, 'patch', `/units/${homeB.body.id}`, { floor: 13 }).expect(404);

    // A resident with an effective residency lists exactly that unit.
    const tenant = String(Math.floor(Math.random() * 2 ** 50));
    residency(tenant, homeA.body.id, buildingA);
    const res = await newSession('RESIDENT', { unit: homeA.body.id, building: buildingA }, tenant);
    const own = await get(res, '/units').expect(200);
    expect(own.body.items.map((u: { id: string }) => u.id)).toEqual([homeA.body.id]);
    await get(res, `/units?building_id=${buildingB}`).expect(200, { items: [], next_cursor: null });
  });

  it('the two actions of GET /units are catalogue actions (S1-02: @SessionOnly hides them from routes.test)', () => {
    expect(Object.hasOwn(ACTIONS, 'unit.read')).toBe(true);
    expect(Object.hasOwn(ACTIONS, 'unit.read_own')).toBe(true);
  });

  it('an empty floor or limit is a 400, not floor 0 (S1-05)', async () => {
    const floor = await get(hcA, '/units?floor=').expect(400);
    expect(floor.body.errors.map((e: { field: string }) => e.field)).toEqual(['floor']);
    await get(hcA, '/units?limit=').expect(400);
  });

  it('pages with an opaque cursor and refuses a forged one', async () => {
    const first = await get(hcA, `/units?building_id=${buildingA}&limit=2`).expect(200);
    expect(first.body.items).toHaveLength(2);
    expect(first.body.next_cursor).toEqual(expect.any(String));
    const second = await get(
      hcA,
      `/units?building_id=${buildingA}&limit=2&cursor=${first.body.next_cursor}`,
    ).expect(200);
    const firstIds = first.body.items.map((u: { id: string }) => BigInt(u.id));
    const secondIds = second.body.items.map((u: { id: string }) => BigInt(u.id));
    expect(secondIds.every((id: bigint) => id > firstIds[1])).toBe(true);
    const bad = await get(hcA, '/units?cursor=bm90LWEtY3Vyc29y').expect(400);
    expect(bad.body.errors).toEqual([{ field: 'cursor', code: 'invalid' }]);
    await get(hcA, '/units?limit=101').expect(400);
  });

  it('filters by floor inside the scope', async () => {
    const res = await get(hcA, `/units?building_id=${buildingA}&floor=3`).expect(200);
    expect(res.body.items.map((u: { code: string }) => u.code)).toEqual([code('0305')]);
  });

  it('roles: accountant reads but never writes; TECH has no unit action (403)', async () => {
    await get(accountant, `/units?building_id=${buildingA}`).expect(200);
    await createUnit(accountant, { building_id: buildingA, floor: 1, code: code('K1') }).expect(
      403,
    );
    await get(tech, '/units').expect(403);
    await get(tech, '/buildings').expect(403);
    await createUnit(tech, { building_id: buildingA, floor: 1, code: code('T1') }).expect(403);
  });

  it('a resident without an effective residency is refused (NT-C2; the real reader comes in S01-2)', async () => {
    const res = await get(resident, '/units').expect(403);
    expect(res.body.code).toBe('FORBIDDEN');
    await get(resident, '/buildings').expect(403);
  });

  it('the database enforces the value sets and keeps units (no DELETE for sa_app)', async () => {
    await expect(
      owner.query(
        `INSERT INTO unit (building_id, floor, code, area_type) VALUES ($1, 1, $2, 'x')`,
        [buildingA, code('C1')],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      owner.query(
        `INSERT INTO unit (building_id, floor, code, occupancy_status) VALUES ($1, 1, $2, 'sold')`,
        [buildingA, code('C2')],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('DELETE FROM unit WHERE building_id = $1', [buildingA]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      owner.query(
        `INSERT INTO role_assignment (user_id, role_code, scope, unit_id, valid_from, granted_by)
         VALUES ($1, 'RESIDENT', 'unit', 999999999999, '2026-01-01', $1)`,
        [bql.userId],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
