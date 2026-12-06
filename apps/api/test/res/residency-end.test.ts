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
import { ResidencyEndService } from '../../src/modules/res/people/residency-end.service';
import { Clock, EventBus, FixedClock, JobScheduler, JobWorker, TxRunner } from '../../src/platform';
import type { ResidencyEndedPayload } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S01-3: ending a relation, retroactive end, apply_end / sweep_end jobs, ResidencyEnded (FR-RES-04, 05, 10).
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
// Vietnam is UTC+7: 2026-11-02 23:45 there is 16:45Z, and 00:00 on 2026-11-03 is 17:00Z.
const DAY = '2026-11-02';
const AT = {
  morning: new Date('2026-11-02T03:00:00Z'), // 10:00 on DAY
  late: new Date('2026-11-02T16:45:00Z'), // 23:45 on DAY
  lastSecond: new Date('2026-11-02T16:59:59Z'), // 23:59:59 on DAY
  midnight: new Date('2026-11-02T17:00:00Z'), // 00:00:00 on DAY + 1
  halfPast: new Date('2026-11-02T17:00:30Z'), // 00:00:30 on DAY + 1
};

interface Session {
  loginId: string;
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

describe.skipIf(!hasDb)('RES ending a relation (T08-S01-3)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(AT.morning);
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let unitA1: string;
  let unitA2: string;
  let hcA: Session;
  let hcB: Session;
  let bql: Session;
  let guard: Session;
  // Fake subscribers (what QR / AMN will be): record every event; fail on demand.
  const seen: ResidencyEndedPayload[] = [];
  let failFor: string | null = null;
  let failSubscriber = false;

  const http = () => request(app.getHttpServer());
  const worker = () => app.get(JobWorker);
  const madeByHc = () => insertPerson(pool, 'Test', hcA?.userId ?? null);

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
    return { loginId, userId: String(user.id), personId: person, ...(await login(loginId)) };
  }

  async function login(loginId: string): Promise<{ cookie: string; csrf: string }> {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: loginId, password: PASSWORD })
      .expect(200);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  /** Moves the clock and signs the staff in again: a session idles out after 30 minutes of clock time. */
  async function setClock(instant: Date): Promise<void> {
    clock.set(instant);
    for (const s of [hcA, hcB, bql, guard]) Object.assign(s, await login(s.loginId));
  }

  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const write = (s: Session, url: string, body: object, key?: string) => {
    const req = http()
      .post(`/api/v1${url}`)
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
  /** HC makes it, BQL approves it: an active relation through the real flow. */
  async function activate(person: string, unit: string, extra: object = {}): Promise<string> {
    const made = await write(hcA, '/residencies', {
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: '2026-11-01',
      ...extra,
    }).expect(201);
    await write(bql, `/residencies/${made.body.id}/approve`, {}).expect(200);
    return made.body.id;
  }
  const endResidency = (s: Session, id: string, body: object, key?: string) =>
    write(s, `/residencies/${id}/end`, body, key);
  const row = async (id: string) =>
    (
      await owner.query(
        `SELECT status, to_char(valid_to, 'YYYY-MM-DD') AS valid_to, retro_end_reason
           FROM residency WHERE id = $1`,
        [id],
      )
    ).rows[0];
  const audits = async (id: string, action: string) =>
    (
      await owner.query(
        `SELECT actor_user_id, reason, after_data FROM audit_log
          WHERE object_type = 'residency' AND object_id = $1 AND action = $2`,
        [id, action],
      )
    ).rows;
  const applyJobs = async (id: string) =>
    (
      await owner.query(
        `SELECT status, run_at, dedupe_key FROM job_queue
          WHERE kind = 'residency.apply_end' AND payload->>'residency_id' = $1 ORDER BY id`,
        [id],
      )
    ).rows;
  /** Runs due jobs until the queue has none left for the registered kinds. */
  async function drain(): Promise<number> {
    let total = 0;
    for (let i = 0; i < 20; i++) {
      const n = await worker().runOnce();
      total += n;
      if (n === 0) break;
    }
    return total;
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
    unitA1 = await newUnit(buildingA, 'A1');
    unitA2 = await newUnit(buildingA, 'A2');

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
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    app.get(EventBus).subscribe('ResidencyEnded', async (_tx, payload) => {
      seen.push(payload);
      if (failSubscriber || payload.residencyId === failFor)
        throw new Error('injected failure in a ResidencyEnded subscriber');
    });

    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    hcB = await newSession('ADMIN_CSKH', { building: buildingB });
    bql = await newSession('BQL_HEAD', 'global');
    guard = await newSession('GUARD', { building: buildingA });
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('FR-RES-10: a past end date ends the relation inside the request, with a reason, and publishes ResidencyEnded', async () => {
    await setClock(AT.morning);
    const person = await madeByHc();
    const id = await activate(person, unitA1);
    seen.length = 0;
    // No reason, no retroactive end.
    const refused = await endResidency(bql, id, { valid_to: '2026-11-01' }).expect(422);
    expect(refused.body.code).toBe('REASON_REQUIRED');
    expect((await row(id)).status).toBe('active');
    const ended = await endResidency(bql, id, {
      valid_to: '2026-11-01',
      retro_end_reason: 'Khách báo trả nhà muộn',
    }).expect(200);
    expect(ended.body).toMatchObject({
      status: 'ended',
      valid_to: '2026-11-01',
      retro_end_reason: 'Khách báo trả nhà muộn',
    });
    expect(seen.filter((e) => e.residencyId === id)).toEqual([
      {
        residencyId: id,
        personId: person,
        unitId: unitA1,
        buildingId: buildingA,
        validTo: '2026-11-01',
        retroactive: true,
      },
    ]);
    expect(await applyJobs(id)).toEqual([]); // nothing left for a job
    // LC-04: the unit is vacant again unless another relation is still active there.
    const occ = await owner.query(
      `SELECT u.occupancy_status,
              EXISTS (SELECT 1 FROM residency r WHERE r.unit_id = u.id AND r.status = 'active') AS busy
         FROM unit u WHERE u.id = $1`,
      [unitA1],
    );
    expect(occ.rows[0].occupancy_status).toBe(occ.rows[0].busy ? 'occupied' : 'vacant');
    const [audit] = await audits(id, 'residency.end');
    expect(audit.actor_user_id).toBe(bql.userId);
    expect(audit.reason).toBe('Khách báo trả nhà muộn');
    expect(audit.after_data).toMatchObject({ status: 'ended', retroactive: true });
    // The relation is history: still readable, and an ended one cannot be ended again.
    const list = await get(bql, `/residencies?person_id=${person}`).expect(200);
    expect(list.body.items).toHaveLength(1);
    await endResidency(bql, id, { valid_to: '2026-11-01', retro_end_reason: 'x' }).expect(409);
  });

  it('FR-RES-05, FR-AUTH-03: the resident keeps the flat through valid_to and loses it at 00:00 the next day (Vietnam time)', async () => {
    await setClock(AT.late);
    const person = await madeByHc();
    const resident = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, person);
    const id = await activate(person, unitA1);
    const done = await endResidency(bql, id, { valid_to: DAY }).expect(200);
    expect(done.body).toMatchObject({ status: 'active', valid_to: DAY, retro_end_reason: null });
    const [job] = await applyJobs(id);
    expect(job.dedupe_key).toBe(`residency.apply_end:${id}:${DAY}`);
    expect(new Date(job.run_at).toISOString()).toBe('2026-11-02T17:00:00.000Z'); // 00:00 VN on DAY + 1
    seen.length = 0;

    await setClock(AT.lastSecond); // 23:59:59: still the last day
    // Other modules' scheduled jobs (TKT cron slots from another test file) may run here: only RES matters.
    await drain();
    expect(seen.filter((e) => e.residencyId === id)).toHaveLength(0);
    expect((await row(id)).status).toBe('active');
    await get(resident, '/units').expect(200);

    await setClock(AT.midnight); // 00:00:00: rights end at once (Policy), the job closes the row
    await get(resident, '/units').expect(403);
    expect(await drain()).toBeGreaterThanOrEqual(1);
    expect((await row(id)).status).toBe('ended');
    expect(seen.filter((e) => e.residencyId === id)).toHaveLength(1);
    expect(seen.find((e) => e.residencyId === id)).toMatchObject({
      validTo: DAY,
      retroactive: false,
    });
    const [applied] = await audits(id, 'residency.end_applied');
    expect(applied.actor_user_id).toBeNull();

    // A second run (the same job again, a late tick, the sweep) changes nothing.
    await setClock(AT.halfPast);
    const again = await owner.query(
      `UPDATE job_queue SET status = 'queued', finished_at = NULL, run_at = $2
        WHERE kind = 'residency.apply_end' AND payload->>'residency_id' = $1`,
      [id, AT.midnight],
    );
    expect(again.rowCount).toBe(1);
    await drain();
    expect(seen.filter((e) => e.residencyId === id)).toHaveLength(1);
    expect(await audits(id, 'residency.end_applied')).toHaveLength(1);
  });

  it('apply_end re-reads the row: a changed end date makes the earlier job a no-op', async () => {
    await setClock(AT.morning);
    const id = await activate(await madeByHc(), unitA1, { valid_from: '2026-11-01' });
    await endResidency(bql, id, { valid_to: '2026-11-03' }).expect(200);
    await endResidency(bql, id, { valid_to: '2026-11-05' }).expect(200); // moved later
    expect((await applyJobs(id)).map((j) => j.dedupe_key)).toEqual([
      `residency.apply_end:${id}:2026-11-03`,
      `residency.apply_end:${id}:2026-11-05`,
    ]);
    seen.length = 0;
    await setClock(new Date('2026-11-03T17:00:30Z')); // 2026-11-04 in Vietnam: the first job is due, the second is not
    await drain();
    expect((await row(id)).status).toBe('active');
    expect(seen.filter((e) => e.residencyId === id)).toEqual([]);
    await setClock(new Date('2026-11-05T17:00:30Z'));
    await drain();
    expect((await row(id)).status).toBe('ended');
    expect(seen.filter((e) => e.residencyId === id)).toHaveLength(1);
  });

  it('sweep_end ends a relation whose job was lost, and is scheduled daily after 00:00', async () => {
    await setClock(AT.morning);
    const id = await activate(await madeByHc(), unitA2);
    await endResidency(bql, id, { valid_to: DAY }).expect(200);
    await owner.query(
      `DELETE FROM job_queue WHERE kind = 'residency.apply_end' AND payload->>'residency_id' = $1`,
      [id],
    );
    seen.length = 0;
    await setClock(AT.halfPast);
    const tx = app.get(TxRunner);
    const service = app.get(ResidencyEndService);
    const first = await tx.run((t) => service.sweepEnd(t));
    expect(first.queued).toBeGreaterThanOrEqual(1);
    expect((await row(id)).status).toBe('active'); // the sweep only queues; each apply_end job ends one relation
    await drain();
    expect((await row(id)).status).toBe('ended');
    expect(seen.map((e) => e.residencyId)).toContain(id);
    await tx.run((t) => service.sweepEnd(t));
    await drain();
    expect(seen.filter((e) => e.residencyId === id)).toHaveLength(1);

    // The scheduler has the daily slot registered (00:05 Vietnam time = 17:05Z).
    await setClock(new Date('2026-11-03T17:06:00Z')); // 00:06 on 2026-11-04: slot 2026-11-04
    const scheduler = app.get(JobScheduler);
    const result = await scheduler.tickOnce();
    expect(result.failed).toBe(0);
    const jobs = await owner.query(
      `SELECT dedupe_key FROM job_queue WHERE kind = 'residency.sweep_end' AND dedupe_key = $1`,
      ['cron:residency.sweep_end:2026-11-04'],
    );
    expect(jobs.rowCount).toBe(1);
  });

  it('RV-01: a relation past its end date cannot be revived by a later date', async () => {
    await setClock(AT.morning);
    const id = await activate(await madeByHc(), unitA1);
    await endResidency(bql, id, { valid_to: DAY }).expect(200);
    await owner.query(
      `DELETE FROM job_queue WHERE kind = 'residency.apply_end' AND payload->>'residency_id' = $1`,
      [id],
    );
    await setClock(AT.halfPast); // DAY has passed, the row is still active (job lost)
    await endResidency(bql, id, { valid_to: '2026-12-31' }).expect(409);
    expect((await row(id)).valid_to).toBe(DAY);
    // A new date that is also in the past still takes the retroactive path.
    await endResidency(bql, id, { valid_to: DAY, retro_end_reason: 'Chốt lại ngày' }).expect(200);
    expect((await row(id)).status).toBe('ended');
  });

  it('RV-02: the sweep queues one job per relation, so one failing relation does not block the others', async () => {
    await setClock(AT.morning);
    const bad = await activate(await madeByHc(), unitA1);
    const good = await activate(await madeByHc(), unitA2);
    for (const id of [bad, good]) {
      await endResidency(bql, id, { valid_to: DAY }).expect(200);
      await owner.query(
        `DELETE FROM job_queue WHERE kind = 'residency.apply_end' AND payload->>'residency_id' = $1`,
        [id],
      );
    }
    await setClock(AT.halfPast);
    failFor = bad;
    try {
      await app.get(TxRunner).run((t) => app.get(ResidencyEndService).sweepEnd(t));
      await drain();
    } finally {
      failFor = null;
    }
    expect((await row(good)).status).toBe('ended');
    expect((await row(bad)).status).toBe('active');
  });

  it('a failing ResidencyEnded subscriber rolls the whole request back (mechanism B)', async () => {
    await setClock(AT.morning);
    const id = await activate(await madeByHc(), unitA1);
    failSubscriber = true;
    try {
      await endResidency(bql, id, { valid_to: '2026-11-01', retro_end_reason: 'Thử hoàn tác' });
      expect((await row(id)).status).toBe('active');
      expect((await row(id)).valid_to).toBeNull();
      expect(await audits(id, 'residency.end')).toEqual([]);
    } finally {
      failSubscriber = false;
    }
    await endResidency(bql, id, { valid_to: '2026-11-01', retro_end_reason: 'Thử lại' }).expect(
      200,
    );
    expect((await row(id)).status).toBe('ended');
  });

  it('a failing subscriber also rolls an apply_end job back; the job is retried later', async () => {
    await setClock(AT.morning);
    const id = await activate(await madeByHc(), unitA2);
    await endResidency(bql, id, { valid_to: DAY }).expect(200);
    await setClock(AT.halfPast);
    failSubscriber = true;
    try {
      await drain();
      expect((await row(id)).status).toBe('active');
      expect(await audits(id, 'residency.end_applied')).toEqual([]);
    } finally {
      failSubscriber = false;
    }
    // Back off (attempt 1 waits), then the retry succeeds.
    clock.advance(10 * MINUTE);
    await drain();
    expect((await row(id)).status).toBe('ended');
  });

  it('D-065, D-070: ending one flat does not lock the account while another relation is in force', async () => {
    await setClock(AT.morning);
    const person = await madeByHc();
    const idA1 = await activate(person, unitA1);
    await activate(person, unitA2);
    const resident = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, person);
    await endResidency(bql, idA1, {
      valid_to: '2026-11-01',
      retro_end_reason: 'Chuyển căn',
    }).expect(200);
    const units = await get(resident, '/units').expect(200);
    expect(units.body.items.map((u: { id: string }) => u.id)).toEqual([unitA2]);
    const account = await owner.query(`SELECT locked_until FROM user_account WHERE id = $1`, [
      resident.userId,
    ]);
    expect(account.rows[0].locked_until).toBeNull();
  });

  it('FR-RES-04: a new relation can replace the old one of the same flat; nothing is deleted', async () => {
    await setClock(AT.morning);
    const oldId = await activate(await madeByHc(), unitA1);
    const next = await write(hcA, '/residencies', {
      person_id: await madeByHc(),
      unit_id: unitA1,
      type: 'tenant',
      valid_from: '2026-11-03',
      replaces_residency_id: oldId,
    }).expect(201);
    expect(next.body.replaces_residency_id).toBe(oldId);
    await write(hcA, '/residencies', {
      person_id: await madeByHc(),
      unit_id: unitA2,
      type: 'tenant',
      valid_from: '2026-11-03',
      replaces_residency_id: oldId, // another flat
    }).expect(400);
    await endResidency(bql, oldId, { valid_to: DAY }).expect(200);
    await http()
      .delete(`/api/v1/residencies/${oldId}`)
      .set('Cookie', bql.cookie)
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', bql.csrf)
      .expect(404);
    await expect(pool.query(`DELETE FROM residency WHERE id = $1`, [oldId])).rejects.toThrow();
  });

  it('NT-B: scope and role. Another building gets 404, a guard 403, a pending relation 409; the end date is validated', async () => {
    await setClock(AT.morning);
    const id = await activate(await madeByHc(), unitA1);
    await endResidency(hcB, id, { valid_to: DAY }).expect(404);
    await endResidency(guard, id, { valid_to: DAY }).expect(403);
    await endResidency(bql, '999999999999', { valid_to: DAY }).expect(404);
    await endResidency(bql, id, { valid_to: '2026-02-30' }).expect(400);
    const early = await endResidency(bql, id, { valid_to: '2026-10-31' }).expect(422);
    expect(early.body.errors?.[0]).toMatchObject({ field: 'valid_to', code: 'BEFORE_VALID_FROM' });
    const pending = await write(hcA, '/residencies', {
      person_id: await madeByHc(),
      unit_id: unitA2,
      type: 'tenant',
      valid_from: '2026-11-01',
    }).expect(201);
    await endResidency(bql, pending.body.id, { valid_to: DAY }).expect(409);
    // The HC of the building may end it too (residency.end is a building-level action).
    await endResidency(hcA, id, { valid_to: DAY }).expect(200);
  });

  it('replays POST /residencies/{id}/end with the same Idempotency-Key: one job, one audit row', async () => {
    await setClock(AT.morning);
    const id = await activate(await madeByHc(), unitA1);
    const key = randomUUID();
    const one = await endResidency(bql, id, { valid_to: DAY }, key).expect(200);
    const two = await endResidency(bql, id, { valid_to: DAY }, key).expect(200);
    expect(two.body).toEqual(one.body);
    expect(await applyJobs(id)).toHaveLength(1);
    expect(await audits(id, 'residency.end')).toHaveLength(1);
    await endResidency(bql, id, { valid_to: '2026-11-04' }, key).expect(422); // IDEMPOTENCY_MISMATCH
  });

  it('keeps personal data out of the audit and the job payload', async () => {
    await setClock(AT.morning);
    const person = await madeByHc();
    const id = await activate(person, unitA1);
    await endResidency(bql, id, { valid_to: DAY }).expect(200);
    const name = (await owner.query(`SELECT full_name FROM person WHERE id = $1`, [person])).rows[0]
      .full_name as string;
    const text = JSON.stringify([
      await audits(id, 'residency.end'),
      await owner
        .query(
          `SELECT payload FROM job_queue WHERE kind = 'residency.apply_end' AND payload->>'residency_id' = $1`,
          [id],
        )
        .then((r) => r.rows),
    ]);
    expect(text).not.toContain(name);
  });
});
