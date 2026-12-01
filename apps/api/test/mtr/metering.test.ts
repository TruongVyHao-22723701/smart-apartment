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
import { ConsumptionReader, OcrGate } from '../../src/modules/mtr';
import { ProjectReader } from '../../src/modules/res';
import { AppError, Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S05-1…2: metering against a real PostgreSQL, through the HTTP API (FR-MTR-01…08, SC-103).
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

describe.skipIf(!hasDb)('MTR: readings, replacement, lock (T08-S05)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-05T03:00:00Z'));
  const tag = randomUUID().slice(0, 6);
  // The real gate is covered by the AI control tests; here the test decides what it answers.
  let ocrRefusal: AppError | undefined = new AppError(403, 'AI_DISABLED', 'Tính năng AI đang tắt');
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let project: string;
  let bldA: string;
  let bldB: string;
  let p1: string; // 2026-10 (inserted by the owner), cutoff 2026-10-25
  let p2: string; // 2026-11 (opened through the API), cutoff 2026-11-25
  const meters: Record<string, string> = {};
  const units: Record<string, string> = {};
  let sysadmin: Session;
  let techA: Session;
  let techA2: Session;
  let techB: Session;
  let bqlA: Session;
  let bqlB: Session;
  let cskhA: Session;

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const post = (s: Session, url: string, body: object = {}) =>
    http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .send(body);

  async function newSession(role: string, building: string | null): Promise<Session> {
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
    await db
      .insertInto('role_assignment')
      .values({
        user_id: user.id,
        role_code: role,
        scope: building === null ? 'global' : 'building',
        building_id: building,
        unit_id: null,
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

  /** A stored photo (metadata row) owned by `s`, in the building of the meter. */
  async function photo(s: Session, building: string): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
       VALUES ($1, $2, $3, 'image/jpeg', 10, 'meter_photo', $4) RETURNING id`,
      [building, `k-${randomUUID()}`, '0'.repeat(64), s.userId],
    );
    return String(rows[0].id);
  }

  async function meter(building: string, unit: string | null, kind: string): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO meter (building_id, unit_id, kind, serial_no) VALUES ($1, $2, $3, $4) RETURNING id`,
      [building, unit, kind, `T-${tag}-${randomUUID().slice(0, 6)}`],
    );
    return String(rows[0].id);
  }

  async function unit(building: string, code: string): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
      [building, `${code}${tag}`],
    );
    return String(rows[0].id);
  }

  /** Posts a reading with a fresh photo; `.expect(status)` checks the status and returns the response. */
  const reading = (
    s: Session,
    meterId: string,
    periodId: string,
    value: number,
    on: string,
    extra: Record<string, unknown> = {},
    building = bldA,
  ) => {
    const done = (async () =>
      post(s, '/meter-readings', {
        meter_id: meterId,
        period_id: periodId,
        value_m3_x1000: value,
        photo_file_id: await photo(s, building),
        measured_on: on,
        ...extra,
      }))();
    return Object.assign(done, {
      expect: (status: number) =>
        done.then((r) => {
          expect(r.status, JSON.stringify(r.body)).toBe(status);
          return r;
        }),
    });
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án chỉ số') RETURNING id`)).rows[0]
        .id,
    );
    const mk = async (code: string) =>
      String(
        (
          await owner.query(
            `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
            [project, `${code}${tag}`],
          )
        ).rows[0].id,
      );
    bldA = await mk('A');
    bldB = await mk('B');
    for (const code of ['U1', 'U2', 'U3', 'U4', 'U5', 'U6']) units[code] = await unit(bldA, code);
    units.UB = await unit(bldB, 'UB');
    for (const code of ['U1', 'U2', 'U3', 'U4', 'U6']) {
      meters[code] = await meter(bldA, units[code]!, 'unit');
    }
    meters.master = await meter(bldA, null, 'master');
    meters.UB = await meter(bldB, units.UB!, 'unit');
    p1 = String(
      (
        await owner.query(
          `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, kind)
           VALUES ($1, '2026-10', '2026-10-25', '2026-09-26', 'first') RETURNING id`,
          [project],
        )
      ).rows[0].id,
    );
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({
            write: (c, _e, done) => {
              if (process.env.MTR_DEBUG) process.stderr.write(c);
              done();
            },
          }),
          auth: CONFIG,
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .overrideProvider(OcrGate)
      .useValue({
        assertEnabled: async () => {
          if (ocrRefusal) throw ocrRefusal;
        },
      })
      .overrideProvider(ProjectReader)
      .useValue({
        onlyProject: async () => project,
        projectOfBuilding: async () => project,
      })
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    sysadmin = await newSession('SYSADMIN', null);
    techA = await newSession('TECH', bldA);
    techA2 = await newSession('TECH', bldA);
    techB = await newSession('TECH', bldB);
    bqlA = await newSession('BQL_HEAD', bldA);
    bqlB = await newSession('BQL_HEAD', bldB);
    cskhA = await newSession('ADMIN_CSKH', bldA);
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('opens periods at the configured cutoff day, consecutive and without gaps (D-076)', async () => {
    await post(techA, '/billing-periods', { code: '2026-11' }).expect(403);
    const res = await post(sysadmin, '/billing-periods', { code: '2026-11' }).expect(201);
    p2 = res.body.id;
    expect(res.body).toMatchObject({
      code: '2026-11',
      cutoff_date: '2026-11-25',
      period_start: '2026-10-26',
      kind: 'regular',
      readings_state: 'open',
    });
    await post(sysadmin, '/billing-periods', { code: '2026-11' }).expect(409);
    const gap = await post(sysadmin, '/billing-periods', { code: '2027-01' }).expect(409);
    expect(gap.body.code).toBe('PERIOD_GAP');
    const list = await get(techA, '/billing-periods').expect(200);
    expect(list.body.items.map((p: { code: string }) => p.code)).toContain('2026-11');
  });

  it('FR-MTR-01: a reading needs a photo; the first one is a baseline, the next one has consumption', async () => {
    const noPhoto = await post(techA, '/meter-readings', {
      meter_id: meters.U1,
      period_id: p1,
      value_m3_x1000: 100000,
      measured_on: '2026-10-25',
    }).expect(422);
    expect(noPhoto.body.code).toBe('PHOTO_REQUIRED');
    const first = await reading(techA, meters.U1!, p1, 100000, '2026-10-25').expect(201);
    expect(first.body).toMatchObject({
      status: 'recorded',
      consumption_m3_x1000: null,
      source: 'manual',
    });
    const second = await reading(techA, meters.U1!, p2, 120500, '2026-11-25').expect(201);
    expect(second.body).toMatchObject({
      consumption_m3_x1000: 20500,
      prev_reading_id: first.body.id,
    });
  });

  it('FR-MTR-02 / SC-103: a decrease is refused; the closing point and the day are unique', async () => {
    await reading(techA, meters.U2!, p1, 150000, '2026-10-25').expect(201);
    const down = await reading(techA, meters.U2!, p2, 140000, '2026-11-25').expect(422);
    expect(down.body.code).toBe('READING_DECREASE');
    // The refused entry leaves no reading, but one audit row the AS-08 report counts (ids and figure only).
    const noted = await owner.query(
      `SELECT after_data::text AS after, building_id::text AS building FROM audit_log
        WHERE action = 'meter_reading.decrease_blocked' AND object_id = $1`,
      [meters.U2],
    );
    expect(noted.rows).toHaveLength(1);
    expect(JSON.parse(noted.rows[0].after)).toEqual({
      meter_id: meters.U2,
      period_id: p2,
      value_m3_x1000: 140000,
    });
    // equal is allowed (no consumption), a repeated closing point is not
    await reading(techA, meters.U2!, p2, 150000, '2026-11-25').expect(201);
    const dup = await reading(techA, meters.U2!, p2, 160000, '2026-11-24').expect(409);
    expect(dup.body.code).toBe('READING_EXISTS');
    // outside the period
    const out = await reading(techA, meters.U4!, p2, 1, '2026-12-01').expect(422);
    expect(out.body.code).toBe('OUT_OF_PERIOD');
  });

  it('a claimed meter photo gets a retention deadline (FR-AUD-06, D-127)', async () => {
    const { rows } = await owner.query(
      `SELECT f.retention_until IS NOT NULL AS limited
         FROM meter_reading r JOIN file_object f ON f.id = r.photo_file_id
        WHERE r.meter_id = $1 AND r.period_id = $2`,
      [meters.U1, p1],
    );
    expect(rows).toEqual([{ limited: true }]);
  });

  it('one photo cannot be used twice (AF-014)', async () => {
    const used = await owner.query(
      `SELECT photo_file_id FROM meter_reading WHERE meter_id = $1 AND period_id = $2`,
      [meters.U1, p1],
    );
    await post(techA, '/meter-readings', {
      meter_id: meters.U4,
      period_id: p1,
      value_m3_x1000: 10,
      photo_file_id: String(used.rows[0].photo_file_id),
      measured_on: '2026-10-25',
    }).expect(404);
  });

  it('NT-B3 / NT-A: a technician of building A cannot write building B meters; CSKH cannot write', async () => {
    await reading(techA, meters.UB!, p1, 5, '2026-10-25', {}, bldB).expect(404);
    await reading(techB, meters.U3!, p1, 5, '2026-10-25').expect(404);
    await reading(cskhA, meters.U3!, p1, 5, '2026-10-25').expect(403);
    await reading(techB, meters.UB!, p1, 5, '2026-10-25', {}, bldB).expect(201);
    const seen = await get(techA, '/meters').expect(200);
    const ids = seen.body.items.map((m: { id: string }) => m.id);
    expect(ids).toContain(meters.U1);
    expect(ids).not.toContain(meters.UB);
  });

  it('FR-MTR-05: a master meter is stored apart and takes readings', async () => {
    const res = await reading(techA, meters.master!, p1, 900000, '2026-10-25').expect(201);
    expect(res.body.unit_id).toBeNull();
    const masters = await get(techA, '/meters?kind=master').expect(200);
    expect(masters.body.items.map((m: { id: string }) => m.id)).toEqual([meters.master]);
  });

  it('FR-MTR-04: the recorder cannot check their own reading; another technician can', async () => {
    const list = await get(techA, `/meter-readings?period_id=${p2}&meter_id=${meters.U1}`).expect(
      200,
    );
    const id = list.body.items[0].id as string;
    const self = await post(techA, `/meter-readings/${id}/verify`).expect(403);
    expect(self.body.code).toBe('SEPARATION_OF_DUTIES');
    await post(bqlA, `/meter-readings/${id}/verify`).expect(403);
    await post(techB, `/meter-readings/${id}/verify`).expect(404);
    const ok = await post(techA2, `/meter-readings/${id}/verify`).expect(200);
    expect(ok.body).toMatchObject({ status: 'verified', verified_by: techA2.userId });
    await post(techA2, `/meter-readings/${id}/verify`).expect(409);
  });

  it('FR-MTR-03: a decrease passes only through an approved replacement', async () => {
    // U3: baseline 150000 in p1.
    await reading(techA, meters.U3!, p1, 150000, '2026-10-25').expect(201);
    const body = {
      meter_id: meters.U3,
      period_id: p2,
      old_final_value_x1000: 149000,
      new_initial_value_x1000: 0,
      reason: 'Thay đồng hồ hỏng',
    };
    const low = await post(techA, '/meter-replacements', body).expect(422);
    expect(low.body.code).toBe('OLD_FINAL_BELOW_PREVIOUS');
    const req = await post(techA, '/meter-replacements', {
      ...body,
      old_final_value_x1000: 160000,
    }).expect(201);
    expect(req.body).toMatchObject({ status: 'pending', building_id: bldA });
    // pending: the decrease is still refused
    const before = await reading(techA, meters.U3!, p2, 3000, '2026-11-25').expect(422);
    expect(before.body.code).toBe('READING_DECREASE');
    await post(techA, `/meter-replacements/${req.body.id}/approve`).expect(403);
    await post(bqlB, `/meter-replacements/${req.body.id}/approve`).expect(404);
    const pendingList = await get(bqlA, '/meter-replacements?status=pending').expect(200);
    expect(pendingList.body.items.map((r: { id: string }) => r.id)).toContain(req.body.id);
    // QA-07: the approver sees the meter code with the record, inside the building scope only.
    expect(pendingList.body.items.find((r: { id: string }) => r.id === req.body.id)).toMatchObject({
      meter_serial_no: expect.any(String),
      meter_kind: 'unit',
    });
    const foreign = await get(bqlB, '/meter-replacements?status=pending').expect(200);
    expect(foreign.body.items.map((r: { id: string }) => r.id)).not.toContain(req.body.id);
    const own = await get(techA, '/meter-replacements').expect(200);
    expect(own.body.items.map((r: { id: string }) => r.id)).toContain(req.body.id);
    const ok = await post(bqlA, `/meter-replacements/${req.body.id}/approve`).expect(200);
    expect(ok.body.status).toBe('approved');
    await post(bqlA, `/meter-replacements/${req.body.id}/approve`).expect(409);
    // (160000 - 150000) on the old meter + (3000 - 0) on the new one
    const res = await reading(techA, meters.U3!, p2, 3000, '2026-11-25').expect(201);
    expect(res.body.consumption_m3_x1000).toBe(13000);
  });

  it('FR-MTR-08: a mid-period reading splits the period in two segments', async () => {
    await reading(techA, meters.U4!, p1, 0, '2026-10-25').expect(201);
    const mid = await reading(techA, meters.U4!, p2, 5000, '2026-11-10', {
      reading_kind: 'mid_period',
    }).expect(201);
    expect(mid.body).toMatchObject({ reading_kind: 'mid_period', consumption_m3_x1000: 5000 });
    const close = await reading(techA, meters.U4!, p2, 9000, '2026-11-25').expect(201);
    expect(close.body.consumption_m3_x1000).toBe(4000);
    // a mid-period reading after the closing point is refused
    const late = await reading(techA, meters.U4!, p2, 9500, '2026-11-12', {
      reading_kind: 'mid_period',
    }).expect(409);
    expect(late.body.code).toBe('READING_EXISTS');
  });

  it('DB: a manual reading without a photo and a negative value are refused', async () => {
    const insert = (value: number, photoId: string | null) =>
      pool.query(
        `INSERT INTO meter_reading (meter_id, period_id, building_id, unit_id, value_m3_x1000, photo_file_id,
                                    measured_on, source, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, '2026-10-20', 'manual', $7)`,
        [meters.U6, p1, bldA, units.U6, value, photoId, techA.userId],
      );
    expect(await sqlState(() => insert(1, null))).toBe('23514');
    expect(await sqlState(() => insert(-1, null))).toBe('23514');
  });

  it('FR-MTR-07 / FR-MTR-06: lock request, approval, missing readings, immutability', async () => {
    const consumption = app.get(ConsumptionReader);
    const tx = app.get(TxRunner);
    const gate = (period: string, unitId: string) =>
      tx.run((t) => consumption.unitConsumption(t, period, unitId));
    // approval without a request
    const none = await post(bqlA, `/billing-periods/${p2}/lock-readings/approve`).expect(409);
    expect(none.body.code).toBe('LOCK_NOT_REQUESTED');
    expect(await gate(p2, units.U1!)).toEqual({ state: 'not_locked' });

    await post(cskhA, `/billing-periods/${p2}/lock-readings`).expect(403);
    const asked = await post(techA, `/billing-periods/${p2}/lock-readings`).expect(200);
    expect(asked.body.readings_state).toBe('lock_requested');
    const again = await post(techA2, `/billing-periods/${p2}/lock-readings`).expect(409);
    expect(again.body.code).toBe('APPROVAL_PENDING');
    await post(techA, `/billing-periods/${p2}/lock-readings/approve`).expect(403);
    const done = await post(bqlA, `/billing-periods/${p2}/lock-readings/approve`).expect(200);
    expect(done.body).toMatchObject({ readings_state: 'locked', locked_by: bqlA.userId });

    // U1 has a reading, U5 has no meter, the master meter has no p2 reading -> missing
    const u1 = await gate(p2, units.U1!);
    expect(u1).toMatchObject({ state: 'ok', totalM3x1000: 20500 });
    expect(await gate(p2, units.U5!)).toEqual({ state: 'no_meter' });
    const u4 = await gate(p2, units.U4!);
    expect(u4).toMatchObject({ state: 'ok', totalM3x1000: 9000 });
    if (u4.state === 'ok')
      expect(u4.segments.map((s) => s.kind)).toEqual(['mid_period', 'period_close']);
    const missing = await owner.query(
      `SELECT status, value_m3_x1000, consumption_m3_x1000 FROM meter_reading
       WHERE meter_id = $1 AND period_id = $2`,
      [meters.master, p2],
    );
    expect(missing.rows).toEqual([
      { status: 'missing', value_m3_x1000: null, consumption_m3_x1000: null },
    ]);

    // nothing can be written or changed after the lock
    const late = await reading(techA, meters.U1!, p2, 999999, '2026-11-25').expect(409);
    expect(late.body.code).toBe('PERIOD_LOCKED');
    const row = await owner.query(`SELECT id FROM meter_reading WHERE period_id = $1 LIMIT 1`, [
      p2,
    ]);
    expect(
      await sqlState(() =>
        pool.query(`UPDATE meter_reading SET status = 'verified' WHERE id = $1`, [row.rows[0].id]),
      ),
    ).toBe('23001');
    expect(
      await sqlState(() => pool.query(`DELETE FROM meter_reading WHERE id = $1`, [row.rows[0].id])),
    ).toBeDefined();
    const locked = await owner.query(
      `SELECT count(*)::int AS n FROM meter_reading WHERE period_id = $1 AND status = 'locked'`,
      [p2],
    );
    expect(locked.rows[0].n).toBeGreaterThan(0);
    await post(bqlA, `/billing-periods/${p2}/lock-readings/approve`).expect(409);
    await post(techA, `/billing-periods/${p2}/lock-readings`).expect(409);
  });

  it('FR-OCR-01/02: source ocr is refused while OCR is off or stopped; manual entry always works', async () => {
    const meterId = await meter(bldA, units.U5!, 'unit');
    const send = (source: string, on: string) =>
      reading(techA, meterId, p1, 1000, on, { source, reading_kind: 'mid_period' });
    const status = async () =>
      (await get(techA, '/meter-readings/ocr-status').expect(200)).body as { enabled: boolean };
    expect(await status()).toEqual({ enabled: false });
    await get(cskhA, '/meter-readings/ocr-status').expect(403);
    for (const code of ['AI_DISABLED', 'AI_STOPPED']) {
      ocrRefusal = new AppError(403, code, 'OCR đang tắt');
      expect((await send('ocr', '2026-10-18').expect(403)).body.code).toBe(code);
    }
    const saved = await owner.query(
      `SELECT count(*)::int AS n FROM meter_reading WHERE meter_id = $1`,
      [meterId],
    );
    expect(saved.rows[0].n).toBe(0);
    expect((await send('manual', '2026-10-18').expect(201)).body.source).toBe('manual');

    ocrRefusal = undefined;
    expect(await status()).toEqual({ enabled: true });
    expect((await send('ocr', '2026-10-19').expect(201)).body.source).toBe('ocr');
    await send('device', '2026-10-20').expect(400);
  });

  it('idempotency: the same key replays the same reading', async () => {
    const key = `k-${randomUUID()}`;
    const body = {
      meter_id: meters.U6,
      period_id: p1,
      value_m3_x1000: 777,
      photo_file_id: await photo(techA, bldA),
      measured_on: '2026-10-20',
    };
    const send = () => post(techA, '/meter-readings', body).set('Idempotency-Key', key);
    const a = await send();
    const b = await send();
    expect(b.status).toBe(a.status);
    if (a.status === 201) expect(b.body.id).toBe(a.body.id);
  });
});
