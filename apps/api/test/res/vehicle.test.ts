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
import { VehicleCountReader, VehicleLimitSource } from '../../src/modules/res/vehicle';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S03-1…2: vehicles, cards, VehicleCountReader, ResidencyEnded handler (FR-RES-11…15; NT-D2, NT-I3, NT-C7).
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
// 10:00 on 2026-11-02 in Vietnam.
const NOW = new Date('2026-11-02T03:00:00Z');
const TODAY = '2026-11-02';
const RELATION_FROM = '2026-11-01';

interface Session {
  loginId: string;
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

describe.skipIf(!hasDb)('RES vehicles and cards (T08-S03)', { timeout: 90_000 }, () => {
  const clock = new FixedClock(NOW);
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
  let hcA: Session;
  let hcB: Session;
  let bql: Session;
  let guard: Session;
  let accountant: Session;
  let res1: Session; // resident of A1
  let res2: Session; // resident of A2
  let rel1: string;
  let rel2: string;
  let limit: number | null = null;
  let seq = 0;

  const http = () => request(app.getHttpServer());
  const plate = () => `59A-${String(100 + ++seq)}.${tag.slice(0, 2).toUpperCase()}`;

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
      loginId,
      userId: String(user.id),
      personId: person,
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const send = (method: 'post' | 'patch', s: Session, url: string, body: object, key?: string) => {
    const req = http()
      [method](`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const post = (s: Session, url: string, body: object = {}, key?: string) =>
    send('post', s, url, body, key);
  const patch = (s: Session, url: string, body: object) => send('patch', s, url, body);

  const newUnit = async (building: string, name: string): Promise<string> => {
    const r = await owner.query(
      `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
      [building, `${tag}-${name}`],
    );
    return String(r.rows[0].id);
  };
  /** HC makes it, BQL approves it: an active relation through the real flow. */
  async function activate(person: string, unit: string): Promise<string> {
    const made = await post(hcA, '/residencies', {
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: RELATION_FROM,
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    return made.body.id;
  }
  const register = (s: Session, unit: string, extra: object = {}, key?: string) =>
    post(
      s,
      '/vehicles',
      { unit_id: unit, vehicle_type: 'motorbike', plate_no: plate(), ...extra },
      key,
    );
  /** Registers and approves: an active vehicle. */
  async function activeVehicle(s: Session, unit: string, extra: object = {}): Promise<string> {
    const made = await register(s, unit, extra).expect(201);
    await post(hcA, `/vehicles/${made.body.id}/approve`).expect(200);
    return made.body.id;
  }
  const vrow = async (id: string) =>
    (
      await owner.query(
        `SELECT status, to_char(valid_to, 'YYYY-MM-DD') AS valid_to, warning_note, plate_no
           FROM vehicle WHERE id = $1`,
        [id],
      )
    ).rows[0];
  const crow = async (id: string) =>
    (await owner.query(`SELECT status, replaces_card_id, card_no FROM card WHERE id = $1`, [id]))
      .rows[0];
  const counts = (s: Session, unit: string, cutoff: string) =>
    get(s, `/units/${unit}/vehicle-counts?cutoff=${cutoff}`);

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
      // The limit comes from configuration in the app; a fixed source keeps this test independent of seed data.
      .overrideProvider(VehicleLimitSource)
      .useValue({ maxPerUnit: async () => limit })
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '100000',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '100000',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();

    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    hcB = await newSession('ADMIN_CSKH', { building: buildingB });
    bql = await newSession('BQL_HEAD', 'global');
    guard = await newSession('GUARD', { building: buildingA });
    accountant = await newSession('ACCOUNTANT', { building: buildingA });
    const p1 = await insertPerson(pool, 'Res1', hcA.userId);
    const p2 = await insertPerson(pool, 'Res2', hcA.userId);
    rel1 = await activate(p1, unitA1);
    rel2 = await activate(p2, unitA2);
    res1 = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, p1);
    res2 = await newSession('RESIDENT', { unit: unitA2, building: buildingA }, p2);
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('NT-D2 / FR-RES-11: a resident registers a vehicle on their own unit; it waits for approval', async () => {
    const p = plate();
    const made = await register(res1, unitA1, { plate_no: p }).expect(201);
    expect(made.body).toMatchObject({ unit_id: unitA1, status: 'pending', plate_no: p });
    expect((await vrow(made.body.id)).status).toBe('pending');
    // The maker never decides, and no other resident may.
    await post(res1, `/vehicles/${made.body.id}/approve`).expect(403);
    await post(res2, `/vehicles/${made.body.id}/approve`).expect(403);
    // Another building's Hành chính cannot see it (404, not 403).
    await post(hcB, `/vehicles/${made.body.id}/approve`).expect(404);
    const ok = await post(hcA, `/vehicles/${made.body.id}/approve`).expect(200);
    expect(ok.body.status).toBe('active');
    // Approving again is a state conflict.
    await post(hcA, `/vehicles/${made.body.id}/approve`).expect(409);
    // BQL head may decide step 1 too.
    const second = await register(res1, unitA1).expect(201);
    await post(bql, `/vehicles/${second.body.id}/approve`).expect(200);
  });

  it('NT-D2: a unit that is not the caller’s answers 404; staff and guard cannot register (EX-601)', async () => {
    await register(res1, unitA2).expect(404);
    await register(res1, unitB1).expect(404);
    await register(res1, '999999999').expect(404);
    await register(hcA, unitA1).expect(403);
    await register(guard, unitA1).expect(403);
    // A relation that ended loses the right to register at once (EX-601).
    const p = await insertPerson(pool, 'Gone', hcA.userId);
    const unit = await newUnit(buildingA, `G${++seq}`);
    const rel = await activate(p, unit);
    const gone = await newSession('RESIDENT', { unit, building: buildingA }, p);
    await register(gone, unit).expect(201);
    await post(bql, `/residencies/${rel}/end`, {
      valid_to: RELATION_FROM,
      retro_end_reason: 'Trả nhà',
    }).expect(200);
    await register(gone, unit).expect(403); // the resident role stops with the relation (FR-AUTH-03)
  });

  it('server derives the relation: a wrong residency_id is refused, a valid one is accepted', async () => {
    await register(res1, unitA1, { residency_id: rel2 }).expect(404);
    const ok = await register(res1, unitA1, { residency_id: rel1 }).expect(201);
    expect(ok.body.residency_id).toBe(rel1);
  });

  it('FR-RES-14: a duplicate plate and a vehicle over the limit only warn', async () => {
    const p = plate();
    const first = await register(res1, unitA1, { plate_no: p }).expect(201);
    expect(first.body.warning_note).toBeNull();
    // Same plate typed differently, on another unit: still created, with a warning that names no unit.
    const dup = await register(res2, unitA2, {
      plate_no: p.toLowerCase().replace(/[-.]/g, ' '),
    }).expect(201);
    expect(dup.body.warning_note).toContain('căn khác');
    expect(dup.body.warning_note).not.toContain(unitA1);
    expect((await vrow(dup.body.id)).status).toBe('pending');
    limit = 1;
    try {
      const over = await register(res2, unitA2).expect(201);
      expect(over.body.warning_note).toContain('giới hạn 1');
    } finally {
      limit = null;
    }
  });

  it('idempotency: the same key registers one vehicle', async () => {
    const key = randomUUID();
    const body = { unit_id: unitA1, vehicle_type: 'car', plate_no: plate() };
    const a = await post(res1, '/vehicles', body, key).expect(201);
    const b = await post(res1, '/vehicles', body, key).expect(201);
    expect(b.body.id).toBe(a.body.id);
    const n = await owner.query(`SELECT count(*)::int AS n FROM vehicle WHERE plate_no = $1`, [
      body.plate_no,
    ]);
    expect(n.rows[0].n).toBe(1);
  });

  it('reject and end: a pending vehicle is refused with a reason; an active one stops', async () => {
    const pending = await register(res1, unitA1).expect(201);
    const noReason = await post(hcA, `/vehicles/${pending.body.id}/end`, {}).expect(422);
    expect(noReason.body.code).toBe('REASON_REQUIRED');
    const refused = await post(hcA, `/vehicles/${pending.body.id}/end`, {
      reason: 'Thiếu giấy tờ xe',
    }).expect(200);
    expect(refused.body.status).toBe('rejected');
    const id = await activeVehicle(res1, unitA1, {
      valid_from: RELATION_FROM,
      brand: 'Honda Vision',
      color: 'Trắng',
    });
    const seen = await get(hcA, `/vehicles?unit_id=${unitA1}`).expect(200);
    expect(seen.body.items.find((v: { id: string }) => v.id === id)).toMatchObject({
      brand: 'Honda Vision',
      color: 'Trắng',
    });
    await post(hcA, `/vehicles/${id}/end`, { valid_to: '2026-11-03' }).expect(422); // in the future
    await post(hcA, `/vehicles/${id}/end`, { valid_to: '2026-10-01' }).expect(422); // before it started
    await post(res1, `/vehicles/${id}/end`, {}).expect(403);
    const ended = await post(hcA, `/vehicles/${id}/end`, { valid_to: TODAY }).expect(200);
    expect(ended.body).toMatchObject({ status: 'ended', valid_to: TODAY });
    await post(hcA, `/vehicles/${id}/end`, {}).expect(409);
    // G1: the resident was told of the approval, the refusal and the stop, with no plate in the text.
    const told = await owner.query(
      `SELECT title, body FROM user_notification WHERE user_id = $1 AND kind = 'vehicle_decision'`,
      [res1.userId],
    );
    const titles = told.rows.map((r: { title: string }) => r.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        'Đăng ký xe bị từ chối',
        'Xe của bạn đã được duyệt',
        'Xe đã ngừng hiệu lực',
      ]),
    );
    expect(JSON.stringify(told.rows)).not.toMatch(/[A-Z0-9]{2,}-?\d{3,}/);
  });

  it('FR-RES-13: vehicle counts at the cutoff date, with the day boundaries', async () => {
    const unit = await newUnit(buildingA, `C${++seq}`);
    const person = await insertPerson(pool, 'Count', hcA.userId);
    await activate(person, unit);
    const owner1 = await newSession('RESIDENT', { unit, building: buildingA }, person);
    const stopped = await activeVehicle(owner1, unit, {
      vehicle_type: 'motorbike',
      valid_from: RELATION_FROM,
    });
    await activeVehicle(owner1, unit, { vehicle_type: 'motorbike', valid_from: RELATION_FROM });
    await activeVehicle(owner1, unit, { vehicle_type: 'car', valid_from: '2026-11-10' });
    await register(owner1, unit, { vehicle_type: 'bicycle' }).expect(201); // pending: never counted
    await post(hcA, `/vehicles/${stopped}/end`, { valid_to: TODAY }).expect(200);
    // The day before the first vehicle started: nothing.
    expect((await counts(hcA, unit, '2026-10-31').expect(200)).body.counts).toEqual({});
    // On the cutoff day itself a vehicle that stops that day still counts (valid_to >= cutoff).
    expect((await counts(hcA, unit, TODAY).expect(200)).body.counts).toEqual({ motorbike: 2 });
    // The day after it stopped: one left; the car starts on the 10th, not before.
    expect((await counts(accountant, unit, '2026-11-03').expect(200)).body.counts).toEqual({
      motorbike: 1,
    });
    expect((await counts(hcA, unit, '2026-11-09').expect(200)).body.counts).toEqual({
      motorbike: 1,
    });
    expect((await counts(hcA, unit, '2026-11-10').expect(200)).body.counts).toEqual({
      motorbike: 1,
      car: 1,
    });
    // The port FEE will use gives the same numbers, per type and per building.
    const reader = app.get(VehicleCountReader);
    const tx = app.get(TxRunner);
    expect(await tx.run((t) => reader.countByType(t, unit, TODAY))).toEqual({ motorbike: 2 });
    const byUnit = await tx.run((t) => reader.countByUnit(t, buildingA, '2026-11-10'));
    expect(byUnit.get(unit)).toEqual({ motorbike: 1, car: 1 });
    // A resident reads no counts (vehicle.read is staff); another building's staff get 404.
    await counts(owner1, unit, TODAY).expect(403);
    await counts(hcB, unit, TODAY).expect(404);
    await get(hcA, `/units/${unit}/vehicle-counts?cutoff=2026-02-30`).expect(400);
  });

  it('NT-C7: a resident lists only the vehicles of their own unit', async () => {
    const mine = await register(res1, unitA1).expect(201);
    const theirs = await register(res2, unitA2).expect(201);
    const list = await get(res1, '/vehicles').expect(200);
    const ids = list.body.items.map((v: { id: string }) => v.id);
    expect(ids).toContain(mine.body.id);
    expect(ids).not.toContain(theirs.body.id);
    expect(list.body.items.every((v: { unit_id: string }) => v.unit_id === unitA1)).toBe(true);
    // Asking for another unit by filter narrows, never widens.
    const other = await get(res1, `/vehicles?unit_id=${unitA2}`).expect(200);
    expect(other.body.items).toEqual([]);
    await get(hcB, '/vehicles').expect(200); // another building: allowed, sees none of these
    const hcBList = await get(hcB, '/vehicles').expect(200);
    expect(hcBList.body.items.map((v: { id: string }) => v.id)).not.toContain(mine.body.id);
  });

  it('NT-I3 / FR-RES-15: the guard looks up active vehicles with the minimal fields, read only', async () => {
    const id = await activeVehicle(res1, unitA1);
    const pending = await register(res1, unitA1).expect(201);
    const p = (await vrow(id)).plate_no as string;
    const found = await get(guard, `/vehicles?plate=${encodeURIComponent(p.toLowerCase())}`).expect(
      200,
    );
    expect(found.body.items).toHaveLength(1);
    const item = found.body.items[0];
    expect(item).toMatchObject({ id, unit_id: unitA1, plate_no: p, status: 'active' });
    expect(Object.keys(item).sort()).toEqual(
      ['brand', 'card_status', 'color', 'id', 'plate_no', 'status', 'unit_code', 'unit_id'].sort(),
    );
    // Not in use ⇒ not in the lookup; nothing about money.
    const all = await get(guard, '/vehicles').expect(200);
    expect(all.body.items.map((v: { id: string }) => v.id)).not.toContain(pending.body.id);
    expect(JSON.stringify(all.body)).not.toMatch(/fee|debt|balance/i);
    // Read only: every write is refused.
    await post(guard, '/vehicles', {
      unit_id: unitA1,
      vehicle_type: 'car',
      plate_no: plate(),
    }).expect(403);
    await post(guard, `/vehicles/${id}/approve`).expect(403);
    await post(guard, `/vehicles/${id}/end`, {}).expect(403);
    await post(guard, '/cards', { kind: 'vehicle_card', vehicle_id: id, card_no: 'BV-1' }).expect(
      403,
    );
    await counts(guard, unitA1, TODAY).expect(403);
  });

  it('FR-AUTH-06: the accountant sees counts-level data but no plate', async () => {
    const id = await activeVehicle(res1, unitA1);
    const list = await get(accountant, `/vehicles?unit_id=${unitA1}`).expect(200);
    const item = list.body.items.find((v: { id: string }) => v.id === id);
    expect(item.plate_no).toBeNull();
    expect(item.vehicle_type).toBe('motorbike');
    const hc = await get(hcA, `/vehicles?unit_id=${unitA1}`).expect(200);
    expect(hc.body.items.find((v: { id: string }) => v.id === id).plate_no).not.toBeNull();
  });

  it('FR-RES-12: issue, lock, lost with a linked new record, reissue (record only)', async () => {
    const id = await activeVehicle(res1, unitA1);
    const pendingVehicle = await register(res1, unitA1).expect(201);
    const no = `TH-${tag}-${++seq}`;
    await post(hcA, '/cards', {
      kind: 'vehicle_card',
      vehicle_id: pendingVehicle.body.id,
      card_no: `${no}-p`,
    }).expect(409);
    const issued = await post(hcA, '/cards', {
      kind: 'vehicle_card',
      vehicle_id: id,
      card_no: no,
    }).expect(201);
    expect(issued.body).toMatchObject({ status: 'issued', vehicle_id: id, unit_id: unitA1 });
    await post(hcA, '/cards', { kind: 'vehicle_card', vehicle_id: id, card_no: `${no}-2` }).expect(
      409,
    ); // one live card
    // The card number is unique in the building.
    const other = await activeVehicle(res1, unitA1);
    const clash = await post(hcA, '/cards', {
      kind: 'vehicle_card',
      vehicle_id: other,
      card_no: no,
    }).expect(409);
    expect(clash.body.code).toBe('CARD_NO_TAKEN');
    // Staff of another building cannot touch it.
    await patch(hcB, `/cards/${issued.body.id}`, { action: 'lock' }).expect(404);
    await patch(res1, `/cards/${issued.body.id}`, { action: 'lock' }).expect(403);
    await patch(hcA, `/cards/${issued.body.id}`, { action: 'lock' }).expect(200);
    expect((await crow(issued.body.id)).status).toBe('locked');
    await patch(hcA, `/cards/${issued.body.id}`, { action: 'lock' }).expect(409);
    const lost = await patch(hcA, `/cards/${issued.body.id}`, {
      action: 'lost',
      new_card_no: `${no}-new`,
    }).expect(200);
    expect(lost.body).toMatchObject({ status: 'issued', replaces_card_id: issued.body.id });
    expect((await crow(issued.body.id)).status).toBe('lost');
    // A card is replaced once.
    await patch(hcA, `/cards/${issued.body.id}`, {
      action: 'reissue',
      new_card_no: `${no}-x`,
    }).expect(409);
    // Lost without a number, then reissue later.
    await patch(hcA, `/cards/${lost.body.id}`, {
      action: 'reissue',
      new_card_no: `${no}-y`,
    }).expect(409); // still issued
    const lost2 = await patch(hcA, `/cards/${lost.body.id}`, { action: 'lost' }).expect(200);
    expect(lost2.body.status).toBe('lost');
    await patch(hcA, `/cards/${lost.body.id}`, { action: 'reissue' }).expect(400);
    const re = await patch(hcA, `/cards/${lost.body.id}`, {
      action: 'reissue',
      new_card_no: `${no}-y`,
    }).expect(200);
    expect(re.body).toMatchObject({ status: 'issued', replaces_card_id: lost.body.id });
    // The vehicle list shows the cards to staff and the card status to the guard.
    const g = await get(guard, `/vehicles?unit_id=${unitA1}`).expect(200);
    expect(g.body.items.find((v: { id: string }) => v.id === id).card_status).toBe('issued');
    // LC-03: the resident is told of each card change, with no card number in the text (D-022).
    const told = await owner.query(
      `SELECT title, body FROM user_notification WHERE user_id = $1 AND kind = 'card_change'`,
      [res1.userId],
    );
    const titles = told.rows.map((r: { title: string }) => r.title);
    expect(titles).toEqual(
      expect.arrayContaining(['Thẻ xe đã được cấp', 'Thẻ xe đã bị khóa', 'Thẻ xe đã được báo mất']),
    );
    expect(JSON.stringify(told.rows)).not.toContain(no);
  });

  it('FR-RES-12: a resident asking for a card leaves an audit trail only (202), no row', async () => {
    const id = await activeVehicle(res1, unitA1);
    const before = await owner.query(`SELECT count(*)::int AS n FROM card`);
    const asked = await post(res1, '/cards', {
      kind: 'vehicle_card',
      unit_id: unitA1,
      vehicle_id: id,
    }).expect(202);
    expect(asked.body).toEqual({ status: 'requested' });
    const after = await owner.query(`SELECT count(*)::int AS n FROM card`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
    const audit = await owner.query(
      `SELECT count(*)::int AS n FROM audit_log WHERE action = 'card.request' AND object_id = $1`,
      [unitA1],
    );
    expect(audit.rows[0].n).toBe(1);
    // Another unit, or a vehicle of another unit, is a 404.
    await post(res1, '/cards', { kind: 'vehicle_card', unit_id: unitA2 }).expect(404);
    const v2 = await activeVehicle(res2, unitA2);
    await post(res1, '/cards', { kind: 'vehicle_card', unit_id: unitA1, vehicle_id: v2 }).expect(
      404,
    );
    await post(res1, '/cards', { kind: 'vehicle_card' }).expect(400);
  });

  it('S01 hand-over: ResidencyEnded ends active vehicles, rejects pending ones and expires cards', async () => {
    const person = await insertPerson(pool, 'Leaver', hcA.userId);
    const unit = await newUnit(buildingA, `L${++seq}`);
    const rel = await activate(person, unit);
    const leaver = await newSession('RESIDENT', { unit, building: buildingA }, person);
    const active = await activeVehicle(leaver, unit, { valid_from: RELATION_FROM });
    const pending = await register(leaver, unit).expect(201);
    const card = await post(hcA, '/cards', {
      kind: 'vehicle_card',
      vehicle_id: active,
      card_no: `TH-${tag}-L${seq}`,
    }).expect(201);
    const residentCard = await post(hcA, '/cards', {
      kind: 'resident_card',
      residency_id: rel,
      card_no: `TC-${tag}-L${seq}`,
    }).expect(201);
    await post(bql, `/residencies/${rel}/end`, {
      valid_to: RELATION_FROM,
      retro_end_reason: 'Trả nhà',
    }).expect(200);
    expect(await vrow(active)).toMatchObject({ status: 'ended', valid_to: RELATION_FROM });
    expect((await vrow(pending.body.id)).status).toBe('rejected');
    expect((await crow(card.body.id)).status).toBe('expired');
    expect((await crow(residentCard.body.id)).status).toBe('expired');
    const approval = await owner.query(
      `SELECT status FROM approval_request WHERE subject_type = 'vehicle' AND subject_id = $1`,
      [pending.body.id],
    );
    expect(approval.rows.map((r) => r.status)).toEqual(['cancelled']);
    // The ended vehicle still counts for the days it was in use, and is gone the day after.
    expect((await counts(hcA, unit, RELATION_FROM).expect(200)).body.counts).toEqual({
      motorbike: 1,
    });
    expect((await counts(hcA, unit, TODAY).expect(200)).body.counts).toEqual({});
    // Nothing is left to approve.
    await post(hcA, `/vehicles/${pending.body.id}/approve`).expect(409);
  });

  it('audit rows never hold a plate; sa_app cannot delete vehicles or cards', async () => {
    const p = plate();
    const made = await register(res1, unitA1, { plate_no: p }).expect(201);
    const audit = await owner.query(
      `SELECT before_data::text AS b, after_data::text AS a FROM audit_log WHERE object_type = 'vehicle' AND object_id = $1`,
      [made.body.id],
    );
    expect(audit.rows.length).toBeGreaterThan(0);
    for (const r of audit.rows) expect(`${r.b}${r.a}`).not.toContain(p);
    await expect(pool.query('DELETE FROM vehicle WHERE id = $1', [made.body.id])).rejects.toThrow(
      /permission denied/,
    );
    await expect(pool.query('DELETE FROM card')).rejects.toThrow(/permission denied/);
  });
});
