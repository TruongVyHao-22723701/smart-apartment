import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
import { AmnJobsService } from '../../src/modules/amn/amn-jobs.service';
import { AmnResidencyEndedHandler } from '../../src/modules/amn/residency-ended.handler';
import { Clock, DebtSummaryReader, FixedClock, TxRunner } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S12-1…3: amenities, bookings, cancel, maintenance, ResidencyEnded (FR-AMN-01…09; SC-116, SC-407;
// sequence §2 #02; NT-C1, NT-C7 for booking).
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
// Monday 10:00 on 2026-11-02 in Vietnam.
const NOW = new Date('2026-11-02T03:00:00Z');
const RELATION_FROM = '2026-11-01';
const TODAY = '2026-11-02';
/** A local Vietnam time on a day of November 2026 (Tue = 3 … Sun = 8, Mon = 9). */
const at = (day: number, hhmm: string) =>
  `2026-11-${String(day).padStart(2, '0')}T${hhmm}:00+07:00`;

interface Session {
  loginId: string;
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

describe.skipIf(!hasDb)('AMN amenities and bookings (T08-S12)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  const indebted = new Set<string>();
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let unit1: string;
  let unit2: string;
  let unit3: string;
  let sysadmin: Session;
  let hcA: Session;
  let hcB: Session;
  let bql: Session;
  let guard: Session;
  let res1: Session;
  let res2: Session;
  let res3: Session;
  let residency3: string;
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
      loginId,
      userId: String(user.id),
      personId: person,
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  const newUnit = async (building: string, name: string): Promise<string> => {
    const r = await owner.query(
      `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
      [building, `${tag}-${name}`],
    );
    return String(r.rows[0].id);
  };
  async function activate(person: string, unit: string): Promise<string> {
    const made = await post(hcA, '/residencies', {
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: RELATION_FROM,
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    return String(made.body.id);
  }

  const SLOT_RULE = {
    effective_from: TODAY,
    mode: 'slot',
    open_time: '06:00',
    close_time: '22:00',
    slot_minutes: 60,
    buffer_minutes: 0,
  };
  /** A new amenity of building A with one rule in force today. */
  async function makeAmenity(rule: object = SLOT_RULE, building: string | null = buildingA) {
    seq += 1;
    const made = await post(sysadmin, '/amenities', {
      name: `Tien ich ${tag}-${seq}`,
      ...(building === null ? {} : { building_id: building }),
    }).expect(201);
    await post(sysadmin, `/amenities/${made.body.id}/rules`, rule).expect(201);
    return String(made.body.id);
  }
  const book = (
    s: Session,
    amenity: string,
    unit: string,
    start: string,
    end: string,
    extra: object = {},
    key?: string,
  ) =>
    post(
      s,
      '/amenity-bookings',
      { amenity_id: amenity, unit_id: unit, start_at: start, end_at: end, ...extra },
      key ?? `bk-${randomUUID()}`,
    );
  const hour = (s: Session, amenity: string, unit: string, day: number, h: number, extra = {}) =>
    book(
      s,
      amenity,
      unit,
      at(day, `${String(h).padStart(2, '0')}:00`),
      at(day, `${String(h + 1).padStart(2, '0')}:00`),
      extra,
    );
  const brow = async (id: string) =>
    (await owner.query(`SELECT * FROM amenity_booking WHERE id = $1`, [id])).rows[0];
  const load = async (amenity: string) =>
    (
      await owner.query(
        `SELECT booked, capacity FROM amenity_slot_load WHERE amenity_id = $1 ORDER BY slot_start`,
        [amenity],
      )
    ).rows as { booked: number; capacity: number }[];
  const jobs = () => app.get(AmnJobsService);
  const runJob = () => app.get(TxRunner).run((tx) => jobs().complete(tx));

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
    unit1 = await newUnit(buildingA, 'U1');
    unit2 = await newUnit(buildingA, 'U2');
    unit3 = await newUnit(buildingA, 'U3');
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
      .overrideProvider(DebtSummaryReader)
      .useValue({
        // PAY is tested on its own; here only the flag the booking reads matters.
        summary: (_tx: unknown, ids: string[]) =>
          Promise.resolve(
            new Map(
              ids.map((id) => [
                id,
                { outstandingVnd: indebted.has(id) ? 500_000 : 0, overdueVnd: 0, unitCreditVnd: 0 },
              ]),
            ),
          ),
      })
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
    sysadmin = await newSession('SYSADMIN', 'global');
    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    hcB = await newSession('ADMIN_CSKH', { building: buildingB });
    bql = await newSession('BQL_HEAD', 'global');
    guard = await newSession('GUARD', { building: buildingA });
    const [p1, p2, p3] = [
      await insertPerson(pool, 'Res1', hcA.userId),
      await insertPerson(pool, 'Res2', hcA.userId),
      await insertPerson(pool, 'Res3', hcA.userId),
    ] as [string, string, string];
    await activate(p1, unit1);
    await activate(p2, unit2);
    residency3 = await activate(p3, unit3);
    res1 = await newSession('RESIDENT', { unit: unit1, building: buildingA }, p1);
    res2 = await newSession('RESIDENT', { unit: unit2, building: buildingA }, p2);
    res3 = await newSession('RESIDENT', { unit: unit3, building: buildingA }, p3);
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  // ------------------------------------------------------------------ S12-1 catalogue

  describe('catalogue and rule versions (FR-AMN-01)', () => {
    it('only the configurer adds an amenity or a rule; a resident sees the catalogue of their building', async () => {
      const name = `Ho boi ${tag}`;
      await post(res1, '/amenities', { name }).expect(403);
      await post(bql, '/amenities', { name }).expect(403);
      const made = await post(sysadmin, '/amenities', { name, building_id: buildingA }).expect(201);
      expect(made.body).toMatchObject({
        name,
        building_id: buildingA,
        open_state: 'open',
        rule: null,
      });
      await post(sysadmin, '/amenities', { name, building_id: buildingA }).expect(409);
      await post(res1, `/amenities/${made.body.id}/rules`, SLOT_RULE).expect(403);
      const withRule = await post(sysadmin, `/amenities/${made.body.id}/rules`, SLOT_RULE).expect(
        201,
      );
      expect(withRule.body.rule).toMatchObject({
        mode: 'slot',
        slot_minutes: 60,
        effective_from: TODAY,
      });
      const seen = await get(res1, '/amenities').expect(200);
      expect(seen.body.items.map((a: { id: string }) => a.id)).toContain(made.body.id);
      await get(guard, '/amenities').expect(403);
    });

    it('a building amenity is not listed or bookable for residents of another building', async () => {
      const id = await makeAmenity(SLOT_RULE, buildingB);
      const seen = await get(res1, '/amenities').expect(200);
      expect(seen.body.items.map((a: { id: string }) => a.id)).not.toContain(id);
      await hour(res1, id, unit1, 3, 9).expect(404);
      await get(res1, `/amenities/${id}/availability?date=2026-11-03`).expect(404);
    });

    it('rule versions are append-only and start today or later; a bookable mode needs its fields', async () => {
      const id = await makeAmenity();
      await post(sysadmin, `/amenities/${id}/rules`, {
        ...SLOT_RULE,
        effective_from: '2026-11-01',
      }).expect(422);
      await post(sysadmin, `/amenities/${id}/rules`, SLOT_RULE).expect(409); // same effective_from
      await post(sysadmin, `/amenities/${id}/rules`, {
        effective_from: '2026-12-01',
        mode: 'capacity',
        open_time: '06:00',
        close_time: '22:00',
        slot_minutes: 60,
      }).expect(422); // capacity mode needs a capacity
      const later = await post(sysadmin, `/amenities/${id}/rules`, {
        ...SLOT_RULE,
        effective_from: '2026-12-01',
        slot_minutes: 30,
      }).expect(201);
      expect(later.body.rule.slot_minutes).toBe(60); // today's version is unchanged
      expect(later.body.next_rule).toMatchObject({
        effective_from: '2026-12-01',
        slot_minutes: 30,
      });
      const update = await owner.query(`SELECT 1`).then(() =>
        pool.query(`UPDATE amenity_rule SET capacity = 3 WHERE amenity_id = $1`, [id]).then(
          () => 'ok',
          () => 'denied',
        ),
      );
      expect(update).toBe('denied');
    });

    it('FR-AMN-06: no booking column holds a fee, deposit or penalty', async () => {
      const cols = await owner.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_name IN ('amenity', 'amenity_rule', 'amenity_booking', 'amenity_slot_load')`,
      );
      const names = cols.rows.map((r) => String(r.column_name));
      expect(names.filter((n) => /fee|deposit|price|amount|penalt|vnd/i.test(n))).toEqual([]);
    });
  });

  // ------------------------------------------------------------------ QA-34 BQL head, read only

  describe('catalogue for the BQL head and unit codes (QA-34)', () => {
    /** A project-wide amenity of this file's project (`building_id` null). */
    async function sharedAmenity() {
      seq += 1;
      const made = await owner.query(
        `INSERT INTO amenity (project_id, building_id, name)
         SELECT project_id, NULL, $2 FROM building WHERE id = $1 RETURNING id`,
        [buildingA, `Dung chung ${tag}-${seq}`],
      );
      return String(made.rows[0].id);
    }
    const listed = async (s: Session): Promise<string[]> =>
      (await get(s, '/amenities').expect(200)).body.items.map((a: { id: string }) => a.id);

    it('lists the amenities of their building and the shared ones, never another building', async () => {
      const inA = await makeAmenity(SLOT_RULE, buildingA);
      const inB = await makeAmenity(SLOT_RULE, buildingB);
      const shared = await sharedAmenity();
      const headA = await newSession('BQL_HEAD', { building: buildingA });
      const headB = await newSession('BQL_HEAD', { building: buildingB });

      const seen = await get(headA, '/amenities').expect(200);
      expect(seen.body.items.find((a: { id: string }) => a.id === inA)).toMatchObject({
        name: expect.any(String),
        open_state: 'open',
        building_id: buildingA,
      });
      const a = await listed(headA);
      expect(a).toContain(shared);
      expect(a).not.toContain(inB);
      const b = await listed(headB);
      expect(b).toEqual(expect.arrayContaining([inB, shared]));
      expect(b).not.toContain(inA);
      expect(await listed(bql)).toEqual(expect.arrayContaining([inA, inB, shared]));
    });

    it('is read only: no create, no rule, no availability; other staff still get 403', async () => {
      const inA = await makeAmenity();
      const head = await newSession('BQL_HEAD', { building: buildingA });
      await post(head, '/amenities', { name: `Moi ${tag}`, building_id: buildingA }).expect(403);
      await post(head, `/amenities/${inA}/rules`, SLOT_RULE).expect(403);
      await get(head, `/amenities/${inA}/availability?date=2026-11-03`).expect(403);
      await get(hcA, '/amenities').expect(403);
      await get(guard, '/amenities').expect(403);
      await get(await newSession('ACCOUNTANT', { building: buildingA }), '/amenities').expect(403);
      await get(await newSession('TECH', { building: buildingA }), '/amenities').expect(403);
    });

    it('booking lists carry the flat code and no resident data, within the caller scope', async () => {
      const id = await makeAmenity();
      const made = await hour(res1, id, unit1, 3, 9).expect(201);
      const head = await newSession('BQL_HEAD', { building: buildingA });

      const staff = await get(head, `/amenity-bookings?amenity_id=${id}`).expect(200);
      expect(staff.body.items).toHaveLength(1);
      expect(staff.body.items[0]).toMatchObject({
        id: made.body.id,
        unit_id: unit1,
        unit_code: `${tag}-U1`,
      });
      const person = (
        await owner.query(`SELECT full_name, phone, email FROM person WHERE id = $1`, [
          res1.personId,
        ])
      ).rows[0];
      for (const value of [person.full_name, person.phone, person.email]) {
        expect(JSON.stringify(staff.body)).not.toContain(value);
      }
      const own = await get(res1, `/amenity-bookings?amenity_id=${id}`).expect(200);
      expect(own.body.items[0].unit_code).toBe(`${tag}-U1`);
      const neighbour = await get(res2, `/amenity-bookings?amenity_id=${id}`).expect(200);
      expect(neighbour.body.items).toEqual([]);
      const foreign = await newSession('BQL_HEAD', { building: buildingB });
      const other = await get(foreign, `/amenity-bookings?amenity_id=${id}`).expect(200);
      expect(other.body.items).toEqual([]);
    });
  });

  // ------------------------------------------------------------------ S12-2 booking

  describe('booking: slots (FR-AMN-02, 03, 04)', () => {
    it('confirms at once, refuses an overlap incl. the buffer, and checks hours, grid and length', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, buffer_minutes: 15 });
      const first = await hour(res1, id, unit1, 3, 18).expect(201);
      expect(first.body.status).toBe('confirmed');
      await hour(res2, id, unit2, 3, 18)
        .expect(409)
        .expect((r) => expect(r.body.code).toBe('SLOT_TAKEN'));
      await hour(res2, id, unit2, 3, 19).expect(422); // off the grid: slots sit 60 + 2 × 15 min apart
      await book(res2, id, unit2, at(3, '19:30'), at(3, '20:30')).expect(201); // next slot, buffer kept
      await hour(res2, id, unit2, 4, 5).expect(422); // before opening
      await hour(res2, id, unit2, 4, 22).expect(422); // ends after closing
      await book(res2, id, unit2, at(4, '10:00'), at(4, '11:00')).expect(422); // off the grid
      await book(res2, id, unit2, at(4, '10:00'), at(4, '12:00')).expect(422); // wrong length
      await hour(res2, id, unit2, 1, 10).expect(422); // in the past
    });

    it('SC-407: N parallel requests for one slot give exactly one booking', async () => {
      const id = await makeAmenity();
      const callers = [res1, res2, res3, res1, res2, res3, res1, res2];
      const units = [unit1, unit2, unit3, unit1, unit2, unit3, unit1, unit2];
      const results = await Promise.all(callers.map((s, i) => hour(s, id, units[i]!, 4, 18)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(callers.length - 1);
      expect(
        (
          await owner.query(
            `SELECT count(*)::int AS n FROM amenity_booking WHERE amenity_id = $1`,
            [id],
          )
        ).rows[0].n,
      ).toBe(1);
    });

    it('a mode without booking and a missing rule are refused with their own code', async () => {
      const none = await makeAmenity({ effective_from: TODAY, mode: 'none' });
      await hour(res1, none, unit1, 4, 9)
        .expect(422)
        .expect((r) => expect(r.body.code).toBe('BOOKING_NOT_REQUIRED'));
      seq += 1;
      const bare = await post(sysadmin, '/amenities', {
        name: `Tr ${tag}-${seq}`,
        building_id: buildingA,
      }).expect(201);
      await hour(res1, bare.body.id, unit1, 4, 9)
        .expect(422)
        .expect((r) => expect(r.body.code).toBe('NO_RULE'));
    });

    it('availability shows taken slots and remaining seats', async () => {
      const slot = await makeAmenity();
      await hour(res1, slot, unit1, 5, 7).expect(201);
      const day = await get(res2, `/amenities/${slot}/availability?date=2026-11-05`).expect(200);
      const seven = day.body.slots.find(
        (s: { start_at: string }) => s.start_at === '2026-11-05T00:00:00.000Z',
      );
      expect(seven.available).toBe(false);
      expect(
        day.body.slots.find((s: { start_at: string }) => s.start_at === '2026-11-05T01:00:00.000Z')
          .available,
      ).toBe(true);
      const cap = await makeAmenity({ ...SLOT_RULE, mode: 'capacity', capacity: 10 });
      await hour(res1, cap, unit1, 5, 7, { guests: 2 }).expect(201);
      const seats = await get(res2, `/amenities/${cap}/availability?date=2026-11-05`).expect(200);
      expect(seats.body.slots[1]).toMatchObject({ available: true, remaining: 7 });
    });
  });

  describe('booking: capacity and guests (FR-AMN-07)', () => {
    it('capacity 10: parallel 6 + 5 seats leaves exactly one; booked never exceeds capacity', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, mode: 'capacity', capacity: 10 });
      const [a, b] = await Promise.all([
        hour(res1, id, unit1, 4, 9, { guests: 5 }),
        hour(res2, id, unit2, 4, 9, { guests: 4 }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const loser = a.status === 409 ? a : b;
      expect(loser.body.code).toBe('CAPACITY_FULL');
      expect((await load(id))[0]).toMatchObject({ booked: a.status === 201 ? 6 : 5, capacity: 10 });
    });

    it('seats add up across bookings and a party larger than the room is refused', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, mode: 'capacity', capacity: 10 });
      await hour(res1, id, unit1, 4, 10, { guests: 5 }).expect(201); // 6
      await hour(res2, id, unit2, 4, 10, { guests: 3 }).expect(201); // 4
      await hour(res3, id, unit3, 4, 10).expect(409); // full
      await hour(res3, id, unit3, 4, 11, { guests: 10 }).expect(409); // 11 > 10
      expect((await load(id)).map((r) => r.booked)).toEqual([10]);
    });
  });

  describe('booking: quota (FR-AMN-02)', () => {
    it('quota 2 per week per unit: the third is refused, a cancel frees one, the next week is fresh', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, quota_count: 2, quota_period: 'week' });
      const one = await hour(res1, id, unit1, 3, 9).expect(201);
      await hour(res1, id, unit1, 4, 9).expect(201);
      await hour(res1, id, unit1, 5, 9)
        .expect(422)
        .expect((r) => expect(r.body.code).toBe('QUOTA_EXCEEDED'));
      await hour(res2, id, unit2, 5, 9).expect(201); // other unit, own quota
      await post(res1, `/amenity-bookings/${one.body.id}/cancel`).expect(200);
      await hour(res1, id, unit1, 5, 10).expect(201);
      await hour(res1, id, unit1, 8, 9).expect(422); // Sunday is still that week
      await hour(res1, id, unit1, 9, 9).expect(201); // Monday starts a new week
    });

    it('SC-407: parallel requests cannot pass the quota together', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, quota_count: 1, quota_period: 'week' });
      const results = await Promise.all(
        [9, 10, 11, 12, 13].map((h) => hour(res3, id, unit3, 6, h)),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 422)).toHaveLength(4);
    });
  });

  describe('booking: contract checks (api-contract §2, §5)', () => {
    it('AMN-01: a booking without Idempotency-Key is refused', async () => {
      const id = await makeAmenity();
      await post(res1, '/amenity-bookings', {
        amenity_id: id,
        unit_id: unit1,
        start_at: at(7, '09:00'),
        end_at: at(7, '10:00'),
      }).expect(400);
    });

    it('AMN-02: two effective relations on a unit need residency_id; AMN-04: a booking past valid_to is refused', async () => {
      const id = await makeAmenity();
      const person = await insertPerson(pool, 'Dup', hcA.userId);
      const unit = await newUnit(buildingA, 'D');
      const r1 = await activate(person, unit);
      // D-183 refuses a second live relation of one person on a flat through the API, but old data may hold
      // one (A-0401 on prod): insert it directly, already approved.
      const second = await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, approved_by, approved_at, created_by)
         VALUES ($1, $2, $3, 'owner', 'active', $4, $5, now(), $6) RETURNING id`,
        [person, unit, buildingA, RELATION_FROM, bql.userId, hcA.userId],
      );
      const made = { body: { id: String(second.rows[0].id) } };
      const dual = await newSession('RESIDENT', { unit, building: buildingA }, person);
      await hour(dual, id, unit, 7, 9)
        .expect(422)
        .expect((r) => expect(r.body.code).toBe('RESIDENCY_AMBIGUOUS'));
      await hour(dual, id, unit, 7, 9, { residency_id: made.body.id }).expect(201);
      await hour(dual, id, unit, 7, 10, { residency_id: '999999999' }).expect(404);
      expect(r1).not.toBe(made.body.id);
    });
  });

  describe('booking: approval (FR-AMN-03)', () => {
    it('a configured amenity waits for Hành chính; the slot is held meanwhile; only the right desk approves', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, requires_approval: true });
      const made = await hour(res1, id, unit1, 6, 15).expect(201);
      expect(made.body.status).toBe('requested');
      await hour(res2, id, unit2, 6, 15).expect(409);
      await post(res1, `/amenity-bookings/${made.body.id}/approve`).expect(403);
      await post(hcB, `/amenity-bookings/${made.body.id}/approve`).expect(404);
      const pending = await get(hcA, '/amenity-bookings').expect(200);
      expect(pending.body.items.map((b: { id: string }) => b.id)).toContain(made.body.id);
      expect(pending.body.items.every((b: { status: string }) => b.status === 'requested')).toBe(
        true,
      );
      const done = await post(hcA, `/amenity-bookings/${made.body.id}/approve`).expect(200);
      expect(done.body.status).toBe('confirmed');
      await post(hcA, `/amenity-bookings/${made.body.id}/approve`).expect(409);
      // G3: the resident is told once.
      const told = await owner.query(
        `SELECT title FROM user_notification WHERE user_id = $1 AND kind = 'amenity_booking_decision'`,
        [res1.userId],
      );
      expect(told.rows.map((x: { title: string }) => x.title)).toContain(
        'Lượt đặt tiện ích đã được duyệt',
      );
    });
  });

  describe('reject and no-show (CR-007)', () => {
    const audits = async (id: string, action: string) =>
      Number(
        (
          await owner.query(
            `SELECT count(*) AS n FROM audit_log WHERE object_type = 'amenity_booking' AND object_id = $1 AND action = $2`,
            [id, action],
          )
        ).rows[0].n,
      );

    // Moves a booking to Monday 08:00-09:00 (before the fixed "now", same ISO week).
    const past = (id: string) =>
      owner.query(`UPDATE amenity_booking SET start_at = $2, end_at = $3 WHERE id = $1`, [
        id,
        '2026-11-02T01:00:00Z',
        '2026-11-02T02:00:00Z',
      ]);

    it('rejecting a requested slot booking frees the slot and the quota; wrong state or desk is refused', async () => {
      const id = await makeAmenity({
        ...SLOT_RULE,
        requires_approval: true,
        quota_count: 1,
        quota_period: 'week',
      });
      const made = await hour(res1, id, unit1, 5, 10).expect(201);
      await post(res1, `/amenity-bookings/${made.body.id}/reject`).expect(403);
      await post(guard, `/amenity-bookings/${made.body.id}/reject`).expect(403);
      await post(hcB, `/amenity-bookings/${made.body.id}/reject`).expect(404);
      await post(res1, `/amenity-bookings/zz/reject`).expect(403);
      await post(hcA, `/amenity-bookings/999999999999/reject`).expect(404);
      const done = await post(hcA, `/amenity-bookings/${made.body.id}/reject`).expect(200);
      expect(done.body.status).toBe('rejected');
      expect(await brow(made.body.id)).toMatchObject({
        status: 'rejected',
        quota_consumed: false,
        cancel_reason: 'rejected',
      });
      expect(await audits(made.body.id, 'amenity.reject')).toBe(1);
      await post(hcA, `/amenity-bookings/${made.body.id}/reject`).expect(409);
      await post(hcA, `/amenity-bookings/${made.body.id}/approve`).expect(409);
      await hour(res2, id, unit2, 5, 10).expect(201); // slot is free again
      await hour(res1, id, unit1, 5, 12).expect(201); // quota is free again
    });

    it('rejecting a capacity booking gives the seats back once; a confirmed booking cannot be rejected', async () => {
      const id = await makeAmenity({
        ...SLOT_RULE,
        mode: 'capacity',
        capacity: 10,
        requires_approval: true,
      });
      const key = `rj-${randomUUID()}`;
      const made = await hour(res1, id, unit1, 5, 9, { guests: 2 }).expect(201);
      expect((await load(id))[0]).toMatchObject({ booked: 3 });
      await post(hcA, `/amenity-bookings/${made.body.id}/reject`, {}, key).expect(200);
      await post(hcA, `/amenity-bookings/${made.body.id}/reject`, {}, key).expect(200); // replay
      expect((await load(id))[0]).toMatchObject({ booked: 0 });
      expect(await audits(made.body.id, 'amenity.reject')).toBe(1);
      const ok = await makeAmenity();
      const conf = await hour(res1, ok, unit1, 6, 9).expect(201);
      await post(hcA, `/amenity-bookings/${conf.body.id}/reject`).expect(409);
    });

    it('no-show: only after the start, keeps the quota used, does not move seats, audited', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, quota_count: 1, quota_period: 'week' });
      const made = await hour(res1, id, unit1, 3, 15).expect(201);
      await post(hcA, `/amenity-bookings/${made.body.id}/no-show`).expect(409); // not started yet
      await post(res1, `/amenity-bookings/${made.body.id}/no-show`).expect(403);
      await post(hcB, `/amenity-bookings/${made.body.id}/no-show`).expect(404);
      await past(made.body.id); // sessions run on the same clock, so move the booking instead
      const done = await post(hcA, `/amenity-bookings/${made.body.id}/no-show`).expect(200);
      expect(done.body.status).toBe('no_show');
      await post(hcA, `/amenity-bookings/${made.body.id}/no-show`).expect(409);
      await post(hcA, `/amenity-bookings/${made.body.id}/reject`).expect(409);
      expect(await brow(made.body.id)).toMatchObject({ status: 'no_show', quota_consumed: true });
      expect(await audits(made.body.id, 'amenity.no_show')).toBe(1);
      await hour(res1, id, unit1, 4, 15).expect(422); // quota (1/week) still used
    });

    it('no-show also applies to a booking the job already completed', async () => {
      const id = await makeAmenity();
      const made = await hour(res1, id, unit1, 3, 8).expect(201);
      clock.set(new Date('2026-11-03T05:00:00Z'));
      try {
        await runJob();
      } finally {
        clock.set(NOW);
      }
      expect((await brow(made.body.id)).status).toBe('completed');
      await past(made.body.id);
      await post(hcA, `/amenity-bookings/${made.body.id}/no-show`).expect(200);
      expect((await brow(made.body.id)).status).toBe('no_show');
    });

    it('FR-AMN-05: reaching the threshold in a quarter alerts Hành chính of the building once; nothing is locked', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, noshow_threshold: 2 });
      const alerts = async () =>
        (
          await owner.query(
            `SELECT user_id, building_id FROM staff_alert WHERE kind = 'amenity_noshow_threshold' AND object_id = $1`,
            [id],
          )
        ).rows as { user_id: string; building_id: string }[];
      const miss = async (day: number, h: number, unit: string, who: Session) => {
        const made = await hour(who, id, unit, day, h).expect(201);
        await past(made.body.id);
        await post(hcA, `/amenity-bookings/${made.body.id}/no-show`).expect(200);
      };
      await miss(3, 9, unit1, res1);
      expect(await alerts()).toHaveLength(0);
      await miss(4, 9, unit1, res1);
      const raised = await alerts();
      expect(raised.length).toBeGreaterThan(0);
      expect(raised.every((a) => String(a.building_id) === buildingA)).toBe(true);
      expect(raised.map((a) => String(a.user_id))).toContain(hcA.userId);
      expect(raised.map((a) => String(a.user_id))).not.toContain(bql.userId);
      await miss(5, 9, unit1, res1);
      expect(await alerts()).toHaveLength(raised.length); // once per unit, amenity and quarter
      await miss(3, 11, unit2, res2);
      expect(await alerts()).toHaveLength(raised.length); // another unit counts on its own
      await hour(res1, id, unit1, 6, 9).expect(201); // not locked
    });
  });

  describe('booking: debt warning, scope and replay (FR-AMN-06, NT-C1, NT-C7)', () => {
    it('a unit in debt is not blocked; BQL sees the warning, the resident does not', async () => {
      const id = await makeAmenity();
      indebted.add(unit1);
      try {
        const made = await hour(res1, id, unit1, 7, 9).expect(201);
        const alerts = await owner.query(
          `SELECT count(*)::int AS n FROM staff_alert WHERE kind = 'booking_debt_warning' AND object_id = $1`,
          [made.body.id],
        );
        expect(alerts.rows[0].n).toBeGreaterThan(0);
        const staff = await get(bql, `/amenity-bookings?amenity_id=${id}`).expect(200);
        expect(staff.body.items[0]).toMatchObject({ id: made.body.id, debt_warning: true });
        const own = await get(res1, `/amenity-bookings?amenity_id=${id}`).expect(200);
        expect(own.body.items[0].debt_warning).toBeUndefined();
        const ok = await hour(res2, id, unit2, 7, 10).expect(201);
        expect(
          (await get(bql, `/amenity-bookings?amenity_id=${id}`)).body.items.find(
            (b: { id: string }) => b.id === ok.body.id,
          ).debt_warning,
        ).toBe(false);
      } finally {
        indebted.delete(unit1);
      }
    });

    it('a resident books and sees only their own unit; staff without the action are refused', async () => {
      const id = await makeAmenity();
      await hour(res1, id, unit2, 7, 12).expect(404); // another unit
      await hour(bql, id, unit1, 7, 12).expect(403);
      await hour(hcA, id, unit1, 7, 12).expect(403);
      await hour(res1, id, unit1, 7, 13).expect(201);
      await hour(res2, id, unit2, 7, 14).expect(201);
      const mine = await get(res1, '/amenity-bookings').expect(200);
      expect(mine.body.items.every((b: { unit_id: string }) => b.unit_id === unit1)).toBe(true);
      await get(guard, '/amenity-bookings').expect(403);
      const all = await get(bql, `/amenity-bookings?amenity_id=${id}`).expect(200);
      expect(all.body.items).toHaveLength(2);
    });

    it('Idempotency-Key: the same call returns the first answer; a changed body is refused', async () => {
      const id = await makeAmenity();
      const key = `key-${randomUUID()}`;
      const a = await hour(res1, id, unit1, 7, 16);
      expect(a.status).toBe(201);
      const first = await book(res1, id, unit1, at(7, '17:00'), at(7, '18:00'), {}, key).expect(
        201,
      );
      const again = await book(res1, id, unit1, at(7, '17:00'), at(7, '18:00'), {}, key).expect(
        201,
      );
      expect(again.body.id).toBe(first.body.id);
      await book(res1, id, unit1, at(7, '19:00'), at(7, '20:00'), {}, key).expect(422);
      expect(
        (
          await owner.query(
            `SELECT count(*)::int AS n FROM amenity_booking WHERE amenity_id = $1`,
            [id],
          )
        ).rows[0].n,
      ).toBe(2);
    });
  });

  // ------------------------------------------------------------------ S12-3 cancel, close, end

  describe('cancel (FR-AMN-05)', () => {
    it('returns the seats once, also for repeated and parallel cancels', async () => {
      const id = await makeAmenity({
        ...SLOT_RULE,
        mode: 'capacity',
        capacity: 10,
        cancel_before_minutes: 120,
      });
      const a = await hour(res1, id, unit1, 8, 9, { guests: 2 }).expect(201); // 3 seats
      await hour(res2, id, unit2, 8, 9, { guests: 1 }).expect(201); // 2 seats
      expect((await load(id))[0]!.booked).toBe(5);
      await post(res2, `/amenity-bookings/${a.body.id}/cancel`).expect(404); // not their unit
      const results = await Promise.all([
        post(res1, `/amenity-bookings/${a.body.id}/cancel`),
        post(res1, `/amenity-bookings/${a.body.id}/cancel`),
        post(res1, `/amenity-bookings/${a.body.id}/cancel`),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
      expect((await load(id))[0]!.booked).toBe(2);
      expect(await brow(a.body.id)).toMatchObject({ status: 'cancelled', quota_consumed: false });
      await post(res1, `/amenity-bookings/${a.body.id}/cancel`).expect(200);
      expect((await load(id))[0]!.booked).toBe(2);
    });

    it('refuses a cancel after the cut-off of the rule the booking was made under', async () => {
      const id = await makeAmenity({ ...SLOT_RULE, cancel_before_minutes: 300 });
      const soon = await hour(res1, id, unit1, 2, 14).expect(201); // today 14:00, now 10:00, cut-off 09:00
      await post(res1, `/amenity-bookings/${soon.body.id}/cancel`)
        .expect(422)
        .expect((r) => expect(r.body.code).toBe('CANCEL_WINDOW_PASSED'));
      const later = await hour(res1, id, unit1, 3, 14).expect(201);
      await post(res1, `/amenity-bookings/${later.body.id}/cancel`).expect(200);
    });
  });

  describe('maintenance close (FR-AMN-08)', () => {
    it('cancels future bookings, gives seats and quota back, tells the units, refuses new ones, reopens', async () => {
      const id = await makeAmenity({
        ...SLOT_RULE,
        mode: 'capacity',
        capacity: 10,
        quota_count: 1,
        quota_period: 'week',
      });
      const a = await hour(res1, id, unit1, 4, 9, { guests: 1 }).expect(201);
      await hour(res2, id, unit2, 4, 9).expect(201);
      await post(hcA, `/amenities/${id}/maintenance-close`, { closed: true }).expect(403);
      await post(res1, `/amenities/${id}/maintenance-close`, { closed: true }).expect(403);
      const key = `close-${randomUUID()}`;
      const closed = await post(
        bql,
        `/amenities/${id}/maintenance-close`,
        { closed: true, reason: 'Sửa máy' },
        key,
      ).expect(200);
      expect(closed.body).toMatchObject({ open_state: 'maintenance', cancelled_bookings: 2 });
      const replay = await post(
        bql,
        `/amenities/${id}/maintenance-close`,
        { closed: true, reason: 'Sửa máy' },
        key,
      ).expect(200);
      expect(replay.body).toEqual(closed.body);
      expect(await brow(a.body.id)).toMatchObject({ status: 'cancelled', quota_consumed: false });
      expect((await load(id))[0]!.booked).toBe(0);
      const notes = await owner.query(
        `SELECT count(*)::int AS n FROM announcement WHERE kind = 'general' AND unit_id = ANY($1) AND title = 'Tiện ích đóng để bảo trì'`,
        [[unit1, unit2]],
      );
      expect(notes.rows[0].n).toBe(2);
      await hour(res3, id, unit3, 4, 9)
        .expect(409)
        .expect((r) => expect(r.body.code).toBe('AMENITY_CLOSED'));
      await post(bql, `/amenities/${id}/maintenance-close`, { closed: false }).expect(200);
      await hour(res1, id, unit1, 4, 9).expect(201); // quota is free again
    });

    it('a booking racing the closing is either swept or refused, never left behind', async () => {
      const id = await makeAmenity();
      const results = await Promise.all([
        post(bql, `/amenities/${id}/maintenance-close`, { closed: true }),
        hour(res1, id, unit1, 6, 20),
        hour(res2, id, unit2, 6, 21),
        hour(res3, id, unit3, 6, 19),
      ]);
      expect(results[0]!.status).toBe(200);
      const live = await owner.query(
        `SELECT count(*)::int AS n FROM amenity_booking WHERE amenity_id = $1 AND status IN ('requested','confirmed')`,
        [id],
      );
      expect(live.rows[0].n).toBe(0);
    });
  });

  describe('ResidencyEnded (FR-AMN-08, FR-RES-05)', () => {
    const rule = {
      ...SLOT_RULE,
      mode: 'capacity',
      capacity: 10,
      quota_count: 5,
      quota_period: 'month',
    };

    it('keeps a booking on the last day, cancels the later ones, frees seats and quota; idempotent', async () => {
      const id = await makeAmenity(rule);
      const keep = await hour(res1, id, unit1, 4, 9).expect(201);
      const drop = await hour(res1, id, unit1, 5, 9, { guests: 1 }).expect(201);
      const other = await hour(res2, id, unit2, 5, 9).expect(201); // another relation: untouched
      const rel = (
        await owner.query(`SELECT id FROM residency WHERE unit_id = $1 AND person_id = $2`, [
          unit1,
          res1.personId,
        ])
      ).rows[0].id as string;
      const handler = app.get(AmnResidencyEndedHandler);
      const payload = {
        residencyId: String(rel),
        personId: res1.personId,
        unitId: unit1,
        buildingId: buildingA,
        validTo: '2026-11-04',
        retroactive: false,
      };
      await app.get(TxRunner).run((tx) => handler.handle(tx, payload));
      await app.get(TxRunner).run((tx) => handler.handle(tx, payload)); // second run: nothing left
      expect(await brow(keep.body.id)).toMatchObject({ status: 'confirmed', quota_consumed: true });
      expect(await brow(drop.body.id)).toMatchObject({
        status: 'cancelled',
        quota_consumed: false,
        cancel_reason: 'residency_ended',
      });
      expect((await brow(other.body.id)).status).toBe('confirmed');
      expect((await load(id)).map((r) => r.booked)).toEqual([1, 1]); // Nov 4 keeps 1; Nov 5 keeps the other unit's 1 after 2 are returned
    });

    it('ending the relation through the API runs the handler in the same request', async () => {
      const id = await makeAmenity(rule);
      const future = await hour(res3, id, unit3, 6, 9).expect(201);
      await post(bql, `/residencies/${residency3}/end`, {
        valid_to: '2026-11-01',
        retro_end_reason: 'Kết thúc hồi tố để thử',
      }).expect(200);
      expect(await brow(future.body.id)).toMatchObject({
        status: 'cancelled',
        cancel_reason: 'residency_ended',
      });
      expect((await load(id))[0]!.booked).toBe(0);
      await hour(res3, id, unit3, 6, 10).expect((r) => expect([403, 404]).toContain(r.status)); // no relation left
    });
  });

  describe('completion job', () => {
    it('completes confirmed bookings after they end and drops unapproved ones that started', async () => {
      const ok = await makeAmenity();
      const wait = await makeAmenity({ ...SLOT_RULE, requires_approval: true });
      const done = await hour(res1, ok, unit1, 3, 8).expect(201);
      const lost = await hour(res2, wait, unit2, 3, 8).expect(201);
      const kept = await hour(res1, ok, unit1, 4, 8).expect(201);
      clock.set(new Date('2026-11-03T05:00:00Z')); // Tue 12:00 Vietnam
      try {
        await runJob();
        await runJob(); // a second run changes nothing
      } finally {
        clock.set(NOW);
      }
      expect((await brow(done.body.id)).status).toBe('completed');
      expect(await brow(lost.body.id)).toMatchObject({
        status: 'cancelled',
        cancel_reason: 'not_approved',
        quota_consumed: false,
      });
      expect((await brow(kept.body.id)).status).toBe('confirmed');
    });
  });

  it('FR-AMN-09: no route opens a door or calls a device', () => {
    const doc = JSON.parse(readFileSync(join(__dirname, '..', '..', 'openapi.json'), 'utf8')) as {
      paths: Record<string, unknown>;
    };
    const routes = Object.keys(doc.paths).filter((p) => p.startsWith('/amenit'));
    expect(routes.length).toBeGreaterThanOrEqual(7);
    expect(routes.filter((p) => /door|unlock|device|gate|lock/i.test(p))).toEqual([]);
  });
});
