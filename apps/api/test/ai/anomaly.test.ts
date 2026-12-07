import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { Clock, FixedClock, JobWorker } from '../../src/platform';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S18-1: A3 on locked water readings (FR-AI-12…15, SC-304, NT-G1). All data is synthetic.
const ORIGIN = 'http://localhost:5173';
const adminUrl = process.env.ADMIN_DATABASE_URL;
if (process.env.CI && !adminUrl) throw new Error('A3 tests require ADMIN_DATABASE_URL in CI');
const PASSWORD = ['a3-anomaly', 'synthetic', '12345'].join('-');
const AUTH: AuthConfig = {
  sessionIdleMs: 30 * 60_000,
  sessionAbsoluteMs: 12 * 60 * 60_000,
  maxFailedLogins: 5,
  lockMs: 900_000,
  hashKey: Buffer.alloc(32, 9),
  allowedOrigins: [ORIGIN],
};
interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}
// m³ × 1000 per period 2026-01 … 2026-08; the last period is the one A3 judges.
const STEADY = [10_000, 10_400, 9_800, 10_200, 10_100, 9_900, 10_300];

describe.skipIf(!hasDb || !adminUrl)('A3 anomaly flags (S18-1)', { timeout: 90_000 }, () => {
  let app: INestApplication;
  let admin: Pool;
  let owner: Pool;
  const database = `a3_${randomUUID().replaceAll('-', '')}`;
  let bldA: string;
  let bldB: string;
  let sysadmin: Session;
  let headA: Session;
  let techA: Session;
  let techB: Session;
  let bqt: Session;
  let guard: Session;
  const clock = new FixedClock(new Date('2026-11-10T17:30:00Z'));
  const http = () => request(app.getHttpServer());
  const get = (s: Session, path: string) => http().get(`/api/v1${path}`).set('Cookie', s.cookie);
  const post = (s: Session, path: string, body: object = {}, key: string = randomUUID()) =>
    http()
      .post(`/api/v1${path}`)
      .set('Cookie', s.cookie)
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', s.csrf)
      .set('Idempotency-Key', key)
      .send(body);
  const run = (body: object = {}) => post(sysadmin, '/ai/a3/run', body);
  const flagCount = async (building?: string) =>
    Number(
      (
        await owner.query(
          `select count(*)::int n from anomaly_flag ${building ? 'where building_id=' + building : ''}`,
        )
      ).rows[0].n,
    );
  const control = (key: string, value: string) =>
    owner.query(
      "insert into ai_control_event(control_key,new_value,changed_by,reason) values ($1,$2,$3,'test')",
      [key, value, sysadmin.userId],
    );
  const setConfig = (key: string, text: string, type: string, from: string) =>
    owner.query(
      'insert into config_value(param_key,value_text,value_type,effective_from,created_by) values ($1,$2,$3,$4,$5)',
      [key, text, type, from, sysadmin.userId],
    );

  async function session(assignments: { role: string; building?: string }[]): Promise<Session> {
    const person = await insertPerson(owner);
    const login = `A3.${randomUUID().slice(0, 12)}`;
    const { rows } = await owner.query(
      'insert into user_account(person_id,login_id,password_hash,password_changed_at) values ($1,$2,$3,$4) returning id',
      [person, login, await hashPassword(PASSWORD), '2026-01-01'],
    );
    const userId = String(rows[0].id);
    for (const a of assignments)
      await owner.query(
        "insert into role_assignment(user_id,role_code,scope,building_id,valid_from,granted_by) values ($1,$2,$3,$4,'2026-01-01',$1)",
        [userId, a.role, a.building ? 'building' : 'global', a.building ?? null],
      );
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: login, password: PASSWORD })
      .expect(200);
    return {
      userId,
      csrf: res.body.csrf_token,
      cookie: ([] as string[])
        .concat(res.headers['set-cookie'] ?? [])
        .map((c) => c.split(';')[0])
        .join('; '),
    };
  }

  /** One building: 8 locked periods, a master meter and three units (steady, a jump in the last period, short history). */
  async function seedBuilding(
    project: string,
    code: string,
    userId: string,
    periods: string[],
  ): Promise<string> {
    const b = String(
      (
        await owner.query(
          "insert into building(project_id,code,name) values ($1,$2,'A3 test') returning id",
          [project, code],
        )
      ).rows[0].id,
    );
    const mk = async (kind: string, unit: string | null) =>
      String(
        (
          await owner.query(
            'insert into meter(building_id,unit_id,kind,serial_no) values ($1,$2,$3,$4) returning id',
            [b, unit, kind, `A3-${randomUUID().slice(0, 8)}`],
          )
        ).rows[0].id,
      );
    const unit = async (c: string) =>
      String(
        (
          await owner.query(
            'insert into unit(building_id,floor,code) values ($1,1,$2) returning id',
            [b, c],
          )
        ).rows[0].id,
      );
    const reading = (meter: string, unitId: string | null, i: number, c: number) =>
      owner.query(
        "insert into meter_reading(meter_id,period_id,building_id,unit_id,value_m3_x1000,consumption_m3_x1000,measured_on,source,recorded_by) values ($1,$2,$3,$4,$5,$6,$7,'simulated',$8)",
        [meter, periods[i], b, unitId, c, c, `2026-${String(i + 1).padStart(2, '0')}-25`, userId],
      );
    const master = await mk('master', null);
    const u1 = await unit('U1');
    const u2 = await unit('U2');
    const u3 = await unit('U3');
    const [m1, m2, m3] = [await mk('unit', u1), await mk('unit', u2), await mk('unit', u3)];
    for (let i = 0; i < 8; i++) {
      await reading(m1, u1, i, i < 7 ? STEADY[i]! : 50_000); // jump in the last period
      await reading(m2, u2, i, i < 7 ? STEADY[i]! : 10_000);
      if (i >= 5) await reading(m3, u3, i, i < 7 ? 9_000 : 90_000); // 3 periods of history only
    }
    await reading(master, null, 7, 200_000); // units total 150_000: 25 % not seen at the units
    return b;
  }

  beforeAll(async () => {
    const dbUrl = (url: string) => {
      const u = new URL(url);
      u.pathname = `/${database}`;
      return u.toString();
    };
    admin = new Pool({ connectionString: adminUrl!, max: 1 });
    await admin.query("select pg_advisory_lock(hashtext('retention_role_tests'))");
    try {
      await admin.query(`create database ${database} owner sa_owner`);
      execFileSync(process.execPath, ['db/tools/migrate.mjs'], {
        cwd: resolve('../..'),
        stdio: 'pipe',
        env: {
          ...process.env,
          ADMIN_DATABASE_URL: dbUrl(adminUrl!),
          OWNER_DATABASE_URL: dbUrl(ownerUrl!),
          DATABASE_URL: dbUrl(appUrl!),
        },
      });
    } finally {
      await admin.query("select pg_advisory_unlock(hashtext('retention_role_tests'))");
    }
    owner = new Pool({ connectionString: dbUrl(ownerUrl!) });
    const project = String(
      (await owner.query("insert into project(name) values ('A3') returning id")).rows[0].id,
    );
    const module = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: dbUrl(appUrl!),
          auth: AUTH,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    sysadmin = await session([{ role: 'SYSADMIN' }]);
    const periods: string[] = [];
    for (let m = 1; m <= 8; m++) {
      const mm = String(m).padStart(2, '0');
      const prev = m === 1 ? '2025-12-26' : `2026-${String(m - 1).padStart(2, '0')}-26`;
      const row = await owner.query(
        "insert into billing_period(project_id,code,cutoff_date,period_start,kind) values ($1,$2,$3,$4,'regular') returning id",
        [project, `2026-${mm}`, `2026-${mm}-25`, prev],
      );
      periods.push(String(row.rows[0].id));
    }
    bldA = await seedBuilding(project, 'A', sysadmin.userId, periods);
    bldB = await seedBuilding(project, 'B', sysadmin.userId, periods);
    await owner.query(
      'update billing_period set reading_locked_at=now(), locked_by=$2 where project_id=$1',
      [project, sysadmin.userId],
    );
    headA = await session([{ role: 'BQL_HEAD', building: bldA }]);
    techA = await session([{ role: 'TECH', building: bldA }]);
    techB = await session([{ role: 'TECH', building: bldB }]);
    bqt = await session([{ role: 'BQT_REP' }]);
    guard = await session([{ role: 'GUARD', building: bldA }]);
    for (const [k, v, t] of [
      ['ai.a3.min_periods', '6', 'int'],
      ['ai.a3.window_periods', '12', 'int'],
      ['ai.a3.zero_periods', '2', 'int'],
      ['ai.a3.jump_factor', '3.0', 'decimal'],
      ['ai.a3.zscore', '3.0', 'decimal'],
      ['ai.a3.loss_pct', '20.0', 'decimal'],
    ] as const)
      await setConfig(k, v, t, '2026-01-01');
  }, 90_000);
  afterAll(async () => {
    vi.restoreAllMocks();
    await app?.close();
    await owner?.end();
    if (admin) {
      try {
        await vi.waitFor(() => admin.query(`drop database if exists ${database}`), {
          timeout: 5000,
        });
      } finally {
        await admin.end();
      }
    }
  });

  it('Kill Switch blocks A3 and is logged; nothing is written (NT-G1)', async () => {
    await control('kill_switch', 'on');
    const res = await run({ building_id: bldA }).expect(403);
    expect(res.body.code).toBe('AI_STOPPED');
    expect(await flagCount()).toBe(0);
    const log = await owner.query(
      "select count(*)::int n from ai_usage_log where feature='a3' and status='refused_kill_switch'",
    );
    expect(log.rows[0].n).toBe(1);
    await control('kill_switch', 'off');
  });

  it('a switched-off A3 feature runs nothing; non-admin roles cannot start a run', async () => {
    await control('feature_a3', 'off');
    const res = await run({ building_id: bldA }).expect(200);
    expect(res.body.status).toBe('skipped');
    expect(await flagCount()).toBe(0);
    await control('feature_a3', 'on');
    await post(headA, '/ai/a3/run', {}).expect(403);
    await post(techA, '/ai/a3/run', {}).expect(403);
  });

  it('flags the jump and the building loss, and skips the unit with too little history (FR-AI-12/14, SC-304)', async () => {
    const res = await run({ building_id: bldA, period_code: '2026-08' }).expect(200);
    expect(res.body).toMatchObject({ status: 'done', period_code: '2026-08', flags_created: 2 });
    expect(res.body.by_rule).toEqual({ jump: 1, master_loss: 1 });
    expect(res.body.units_skipped).toBe(1);
    const rows = (
      await owner.query(
        'select f.rule_code, f.unit_id, f.reading_id, f.params_snapshot from anomaly_flag f where building_id=$1 order by rule_code',
        [bldA],
      )
    ).rows;
    expect(rows.map((r) => r.rule_code)).toEqual(['jump', 'master_loss']);
    expect(rows[1].unit_id).toBeNull(); // building-level flag (FR-AI-14)
    expect(rows[1].params_snapshot.loss_pct).toBe(25);
    expect(rows[0].params_snapshot.thresholds.jumpFactor).toBe(3);
    // the unit with three periods of history never raises a statistical flag, even at 9x its use
    expect(rows.filter((r) => r.rule_code === 'zscore')).toHaveLength(0);
  });

  it('a re-run creates no duplicate; a period that is not locked is refused', async () => {
    const again = await run({ building_id: bldA, period_code: '2026-08' }).expect(200);
    expect(again.body.flags_created).toBe(0);
    expect(await flagCount(bldA)).toBe(2);
    await run({ building_id: bldA, period_code: '2026-12' }).expect(422);
  });

  it('a changed threshold changes the result (FR-AI-15)', async () => {
    await setConfig('ai.a3.loss_pct', '40.0', 'decimal', '2026-11-10');
    const res = await run({ building_id: bldB, period_code: '2026-08' }).expect(200);
    expect(res.body.by_rule).toEqual({ jump: 1 }); // same data as A, loss 25 % is now under 40 %
    await setConfig('ai.a3.loss_pct', '20.0', 'decimal', '2026-11-11');
  });

  it('scope: a head of building A sees detail of A only; BQT sees a summary without units or numbers', async () => {
    const mine = await get(headA, '/anomaly-flags').expect(200);
    expect(mine.body.detail).toBe('full');
    expect(mine.body.items.every((f: { building_id: string }) => f.building_id === bldA)).toBe(
      true,
    );
    expect(mine.body.items.some((f: { unit_id: string | null }) => f.unit_id !== null)).toBe(true);
    const other = await get(headA, `/anomaly-flags?building_id=${bldB}`).expect(200);
    expect(other.body.items).toEqual([]);
    const summary = await get(bqt, '/anomaly-flags').expect(200);
    expect(summary.body.detail).toBe('summary');
    expect(summary.body.items.length).toBe(3);
    for (const f of summary.body.items) {
      expect(f.unit_id).toBeNull();
      expect(f.reading_id).toBeNull();
      expect(f.params_snapshot).toEqual({});
    }
    await get(guard, '/anomaly-flags').expect(403);
  });

  it('the label is "cần kiểm tra" and never claims a leak (BR-773, SC-304)', async () => {
    const res = await get(headA, '/anomaly-flags').expect(200);
    for (const f of res.body.items) expect(f.label).toBe('Cần kiểm tra');
    expect(JSON.stringify(res.body)).not.toMatch(/rò rỉ|leak/i);
  });

  it('closing needs a conclusion, the technician of that building and happens once (FR-AI-13)', async () => {
    const list = await get(techA, '/anomaly-flags?status=open').expect(200);
    const id: string = list.body.items[0].id;
    await post(techA, `/anomaly-flags/${id}/close`, {}).expect(400);
    await post(techA, `/anomaly-flags/${id}/close`, { conclusion: 'leak' }).expect(400);
    await post(headA, `/anomaly-flags/${id}/close`, { conclusion: 'confirmed' }).expect(403);
    await post(guard, `/anomaly-flags/${id}/close`, { conclusion: 'confirmed' }).expect(403);
    await post(techB, `/anomaly-flags/${id}/close`, { conclusion: 'confirmed' }).expect(404);
    const key = randomUUID();
    const ok = await post(
      techA,
      `/anomaly-flags/${id}/close`,
      { conclusion: 'false_alarm' },
      key,
    ).expect(200);
    expect(ok.body).toMatchObject({ status: 'closed', conclusion: 'false_alarm' });
    const replay = await post(
      techA,
      `/anomaly-flags/${id}/close`,
      { conclusion: 'false_alarm' },
      key,
    ).expect(200);
    expect(replay.body).toEqual(ok.body);
    await post(techA, `/anomaly-flags/${id}/close`, { conclusion: 'confirmed' }).expect(409);
    const logged = await owner.query(
      "select count(*)::int n from audit_log where action='anomaly_flag.close' and object_id=$1",
      [id],
    );
    expect(logged.rows[0].n).toBe(1);
  });

  it('the database refuses a flag closed without conclusion and any edit of a closed flag', async () => {
    await expect(
      owner.query(
        "update anomaly_flag set status='closed', closed_by=$1, closed_at=now() where status='open'",
        [sysadmin.userId],
      ),
    ).rejects.toThrow();
    const closed = (await owner.query("select id from anomaly_flag where status='closed' limit 1"))
      .rows[0].id;
    await expect(
      owner.query("update anomaly_flag set conclusion='confirmed' where id=$1", [closed]),
    ).rejects.toThrow(/đã đóng/);
    await expect(owner.query('delete from anomaly_flag where id=$1', [closed])).rejects.toThrow();
  });

  it('water-loss report: master against units per locked period, summary for BQT (FR-AI-14, FR-AUD-03)', async () => {
    const res = await get(headA, '/reports/water-loss').expect(200);
    expect(res.body.rows).toHaveLength(8); // every locked period; only the last one has a master reading
    expect(res.body.rows[0]).toMatchObject({
      period_code: '2026-01',
      master_m3_x1000: '',
      loss_pct: '',
    });
    expect(res.body.rows.slice(-1)).toEqual([
      expect.objectContaining({
        building_id: bldA,
        period_code: '2026-08',
        master_m3_x1000: 200_000,
        units_m3_x1000: 150_000,
        loss_m3_x1000: 50_000,
        loss_pct: 25,
      }),
    ]);
    const sum = await get(bqt, '/reports/water-loss').expect(200);
    expect(sum.body.detail).toBe('summary');
    expect(sum.body.columns).not.toContain('period_code');
    await get(guard, '/reports/water-loss').expect(403);
  });

  describe('automatic run after the lock is approved (DATA-2)', () => {
    let project: string;
    let unitU2: string;
    let meterU2: string;
    const lockJob = async (periodId: string) =>
      (
        await owner.query(
          "select status, result from job_queue where dedupe_key = $1 and kind = 'ai.a3_period'",
          [`ai.a3_period:${periodId}`],
        )
      ).rows;
    const newPeriod = async (code: string, start: string, cutoff: string) =>
      String(
        (
          await owner.query(
            "insert into billing_period(project_id,code,cutoff_date,period_start,kind) values ($1,$2,$3,$4,'regular') returning id",
            [project, code, cutoff, start],
          )
        ).rows[0].id,
      );
    const lockThroughApi = async (periodId: string) => {
      await post(techA, `/billing-periods/${periodId}/lock-readings`).expect(200);
      const done = await post(headA, `/billing-periods/${periodId}/lock-readings/approve`).expect(
        200,
      );
      expect(done.body.readings_state).toBe('locked');
    };
    const worker = () => app.get(JobWorker);

    beforeAll(async () => {
      project = String(
        (await owner.query('select project_id from billing_period limit 1')).rows[0].project_id,
      );
      unitU2 = String(
        (await owner.query("select id from unit where building_id=$1 and code='U2'", [bldA]))
          .rows[0].id,
      );
      meterU2 = String(
        (await owner.query('select id from meter where unit_id=$1', [unitU2])).rows[0].id,
      );
    });

    it('Kill Switch on: the lock still commits, the job ends without running A3 and is logged', async () => {
      const before = await flagCount();
      const refused = () =>
        owner
          .query(
            "select count(*)::int n from ai_usage_log where feature='a3' and status='refused_kill_switch'",
          )
          .then((r) => r.rows[0].n as number);
      const usageBefore = await refused();
      await control('kill_switch', 'on');
      const p9 = await newPeriod('2026-09', '2026-08-26', '2026-09-25');
      await lockThroughApi(p9);
      expect(await lockJob(p9)).toEqual([expect.objectContaining({ status: 'queued' })]);
      expect(await worker().runOnce()).toBeGreaterThanOrEqual(1);
      const [job] = await lockJob(p9);
      expect(job).toMatchObject({ status: 'done', result: { skipped_kill_switch: 1 } });
      expect(await flagCount()).toBe(before);
      expect(await refused()).toBe(usageBefore + 1);
      const skipped = await owner.query(
        "select actor_user_id, reason from audit_log where action='ai.a3_auto_skipped' and after_data->>'period_id'=$1",
        [p9],
      );
      expect(skipped.rows).toEqual([{ actor_user_id: null, reason: 'kill_switch' }]);
      await control('kill_switch', 'off');
    });

    it('approving the lock creates the flags without anyone pressing Run; a re-run adds none', async () => {
      const p10 = await newPeriod('2026-10', '2026-09-26', '2026-10-25');
      await owner.query(
        "insert into meter_reading(meter_id,period_id,building_id,unit_id,value_m3_x1000,consumption_m3_x1000,measured_on,source,recorded_by) values ($1,$2,$3,$4,50000,50000,'2026-10-25','simulated',$5)",
        [meterU2, p10, bldA, unitU2, sysadmin.userId],
      );
      const before = await flagCount(bldA);
      await lockThroughApi(p10);
      expect(await flagCount(bldA)).toBe(before); // nothing runs inside the lock transaction
      expect(await worker().runOnce()).toBeGreaterThanOrEqual(1);
      const [job] = await lockJob(p10);
      expect(job.status).toBe('done');
      expect(job.result.flags_created).toBeGreaterThanOrEqual(1);
      const jumps = await owner.query(
        "select unit_id, params_snapshot from anomaly_flag where building_id=$1 and rule_code='jump' and params_snapshot->>'period_code'='2026-10'",
        [bldA],
      );
      expect(jumps.rows).toHaveLength(1);
      expect(String(jumps.rows[0].unit_id)).toBe(unitU2);
      expect(jumps.rows[0].params_snapshot.thresholds.jumpFactor).toBe(3); // same thresholds as a manual run
      const afterJob = await flagCount();
      const again = await run({ period_code: '2026-10' }).expect(200);
      expect(again.body.flags_created).toBe(0); // manual run on the same period: no duplicate
      expect(await flagCount()).toBe(afterJob);
      expect(await worker().runOnce()).toBe(0); // the job is not queued twice
      const audit = await owner.query(
        "select actor_user_id, after_data from audit_log where action='ai.a3_run' and after_data->>'trigger'='period_lock'",
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0].actor_user_id).toBeNull();
      expect(audit.rows[0].after_data.period_code).toBe('2026-10');
    });
  });
});
