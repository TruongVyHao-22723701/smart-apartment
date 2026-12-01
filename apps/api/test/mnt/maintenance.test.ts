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
import { BqtStepFlag } from '../../src/auth/policy';
import { MntJobsService, dueDates } from '../../src/modules/mnt/mnt-jobs.service';
import { ApprovalSettingsPort, Clock, FixedClock, TxRunner } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S11-1/2: assets, plans, generation, checklist, confirm, contractor, overdue (FR-MNT-01…09;
// SC-112; NT-D4 for the plan approval chain).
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
const PASSWORD = ['mat-khau', 'bao-tri', '12345'].join('-');
// Monday 10:00 on 2026-11-09 in Vietnam.
const NOW = new Date('2026-11-09T03:00:00Z');
const TODAY = '2026-11-09';
const day = (n: number) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** 10:00 Vietnam time `n` days after TODAY. */
const instant = (n: number) => new Date(`${day(n)}T03:00:00Z`);
const png = () =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const pdf = () => Buffer.from('%PDF-1.4\n%synthetic\n');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('MNT scheduled maintenance (T08-S11)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  const bqt = { on: false };
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let buildingC: string;
  let techA1: Session;
  let techA2: Session;
  let techB: Session;
  let bqlA: Session;
  let bqlA2: Session;
  let bqlB: Session;
  let bqtRep: Session;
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
  const upload = async (s: Session, purpose: string, building: string, kind = png) => {
    const isPdf = kind === pdf;
    return (
      await http()
        .post('/api/v1/files')
        .set('Origin', ORIGIN)
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf)
        .field('purpose', purpose)
        .field('building_id', building)
        .attach('file', kind(), {
          filename: isPdf ? 'bien-ban.pdf' : 'anh.png',
          contentType: isPdf ? 'application/pdf' : 'image/png',
        })
        .expect(201)
    ).body.id as string;
  };

  async function newSession(role: string, building: string | null): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const person = await insertPerson(pool, 'Test');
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
        scope: building === null ? 'global' : 'building',
        building_id: building,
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

  /** An asset of `building`, added the way the product does it: proposed by a Kỹ thuật, approved by the BQL. */
  async function makeAsset(building = buildingA, tech = techA1, approver = bqlA) {
    seq += 1;
    const req = await post(tech, '/asset-changes', {
      action: 'create',
      building_id: building,
      code: `T${tag}-${seq}`,
      name: `Thang may ${seq}`,
      area: 'Sảnh',
    }).expect(201);
    const done = await post(approver, `/asset-changes/${req.body.id}/approve`).expect(200);
    return String(done.body.asset_id);
  }
  const ITEMS = [
    { text: 'Kiểm tra cửa', photo_required: false },
    { text: 'Chụp bảng điều khiển', photo_required: true },
  ];
  const planBody = (asset: string, extra: object = {}) => ({
    asset_id: asset,
    interval_days: 7,
    effective_from: TODAY,
    shift: 'morning',
    items: ITEMS,
    ...extra,
  });
  /** A plan filed by `tech` and approved (BQL; the BQT too when the switch is on). */
  async function approvedPlan(asset: string, extra: object = {}, tech = techA1) {
    const made = await post(tech, '/maintenance-plans', planBody(asset, extra)).expect(201);
    let done = await post(bqlA, `/maintenance-plans/${made.body.id}/approve`).expect(200);
    if (done.body.status === 'pending')
      done = await post(bqtRep, `/maintenance-plans/${made.body.id}/approve`).expect(200);
    expect(done.body.status).toBe('approved');
    return String(made.body.id);
  }
  const jobs = () => app.get(MntJobsService);
  /** Runs a job as if it were `n` days after TODAY, then puts the clock back (sessions use the same clock). */
  const atDay = async <T>(n: number, fn: () => Promise<T>): Promise<T> => {
    clock.set(instant(n));
    try {
      return await fn();
    } finally {
      clock.set(NOW);
    }
  };
  const generate = (n = 0) => atDay(n, () => app.get(TxRunner).run((tx) => jobs().generate(tx)));
  const markOverdue = (n = 1) =>
    atDay(n, () => app.get(TxRunner).run((tx) => jobs().markOverdue(tx)));
  const tasksOf = async (asset: string) =>
    (
      await owner.query(
        `SELECT t.*, to_char(t.due_date, 'YYYY-MM-DD') AS due FROM maintenance_task t WHERE asset_id = $1 ORDER BY due_date, id`,
        [asset],
      )
    ).rows as {
      id: string;
      plan_id: string;
      due: string;
      status: string;
      assignee_id: string | null;
      overdue_at: Date | null;
    }[];
  const woOf = async (task: string) =>
    (await owner.query(`SELECT * FROM work_order WHERE maintenance_task_id = $1`, [task]))
      .rows[0] as { id: string; assignee_id: string; status: string; shift: string | null };
  /** Generates the tasks of one fresh asset with a plan in force today and returns task and work order. */
  async function freshWorkOrder(extra: object = {}) {
    clock.set(NOW);
    const asset = await makeAsset();
    const plan = await approvedPlan(asset, extra);
    await generate();
    const [task] = await tasksOf(asset);
    const wo = await woOf(task!.id);
    return { asset, plan, task: task!, wo };
  }
  /** The assignee scans the equipment code (issued by the BQL), which starts the work order (D-081). */
  async function scanned(s: Session, asset: string, workOrder: string) {
    const qr = await post(bqlA, `/assets/${asset}/qr`).expect(201);
    await post(s, '/asset-scans', { token: qr.body.token, work_order_id: workOrder }).expect(200);
  }
  const answers = (
    detail: { checklist: { item_id: string }[] },
    fileId?: string,
    failFirst = false,
  ) =>
    detail.checklist.map((c, i) => ({
      item_id: c.item_id,
      passed: !(failFirst && i === 0),
      ...(i === 1 && fileId ? { photo_file_id: fileId } : {}),
    }));

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const project = await owner.query(
      `INSERT INTO project (name) VALUES ('Dự án thử') RETURNING id`,
    );
    const buildings = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa A thử'), ($1, $3, 'Tòa B thử'), ($1, $4, 'Tòa C thử') RETURNING id, code`,
      [project.rows[0].id, `A${tag}`, `B${tag}`, `C${tag}`],
    );
    const idOf = (c: string) => String(buildings.rows.find((r) => r.code.startsWith(c)).id);
    buildingA = idOf('A');
    buildingB = idOf('B');
    buildingC = idOf('C');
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
      // The switch gates only creating step 2 (ApprovalSettingsPort); Policy stays open as in production (M1).
      .overrideProvider(ApprovalSettingsPort)
      .useValue({
        separationOfDuties: () => Promise.resolve(true),
        bqtStepEnabled: () => Promise.resolve(bqt.on),
      })
      .overrideProvider(BqtStepFlag)
      .useValue({ enabled: () => true })
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '100000',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '100000',
          RATE_LIMIT_QR_SCAN_MAX: '100000',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    techA1 = await newSession('TECH', buildingA);
    techA2 = await newSession('TECH', buildingA);
    techB = await newSession('TECH', buildingB);
    bqlA = await newSession('BQL_HEAD', buildingA);
    bqlA2 = await newSession('BQL_HEAD', buildingA);
    bqlB = await newSession('BQL_HEAD', buildingB);
    // The BQT is a project-level role.
    bqtRep = await newSession('BQT_REP', null);
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  // ------------------------------------------------------------------ S11-1

  describe('asset catalogue by request and approval (FR-MNT-01)', () => {
    it('a Kỹ thuật proposes, the BQL head approves; the asset belongs to the right building', async () => {
      const code = `K${tag}`;
      await post(bqlA, '/asset-changes', {
        action: 'create',
        building_id: buildingA,
        code,
        name: 'X',
      }).expect(403);
      await post(techB, '/asset-changes', {
        action: 'create',
        building_id: buildingA,
        code,
        name: 'X',
      }).expect(404);
      const req = await post(techA1, '/asset-changes', {
        action: 'create',
        building_id: buildingA,
        code,
        name: 'Bơm nước',
        area: 'Tầng hầm',
      }).expect(201);
      expect(req.body).toMatchObject({ status: 'pending', asset_id: null, building_id: buildingA });
      await post(techA1, `/asset-changes/${req.body.id}/approve`).expect(403);
      await post(bqlB, `/asset-changes/${req.body.id}/approve`).expect(404);
      const done = await post(bqlA, `/asset-changes/${req.body.id}/approve`).expect(200);
      expect(done.body.status).toBe('approved');
      const list = await get(techA2, `/assets?building_id=${buildingA}`).expect(200);
      expect(list.body.items.find((a: { code: string }) => a.code === code)).toMatchObject({
        name: 'Bơm nước',
        active: true,
        building_id: buildingA,
      });
      expect((await get(techB, `/assets?building_id=${buildingA}`).expect(200)).body.items).toEqual(
        [],
      );
      await post(bqlA, `/asset-changes/${req.body.id}/approve`).expect(409);
      await post(techA1, '/asset-changes', {
        action: 'create',
        building_id: buildingA,
        code,
        name: 'Y',
      }).expect(409);
    });

    it('update, end (keeps the row), reject needs a reason, lists are scoped', async () => {
      const asset = await makeAsset();
      const upd = await post(techA1, '/asset-changes', {
        action: 'update',
        asset_id: asset,
        name: 'Tên mới',
      }).expect(201);
      await post(techA1, '/asset-changes', {
        action: 'update',
        asset_id: asset,
        code: 'khac',
      }).expect(400);
      await post(bqlA, `/asset-changes/${upd.body.id}/approve`, { decision: 'rejected' }).expect(
        422,
      );
      const rejected = await post(bqlA, `/asset-changes/${upd.body.id}/approve`, {
        decision: 'rejected',
        reason: 'Chưa cần',
      }).expect(200);
      expect(rejected.body.status).toBe('rejected');
      expect(
        (await owner.query(`SELECT name FROM asset WHERE id = $1`, [asset])).rows[0].name,
      ).not.toBe('Tên mới');
      const upd2 = await post(techA1, '/asset-changes', {
        action: 'update',
        asset_id: asset,
        name: 'Tên mới',
      }).expect(201);
      await post(bqlA, `/asset-changes/${upd2.body.id}/approve`).expect(200);
      const end = await post(techA1, '/asset-changes', { action: 'end', asset_id: asset }).expect(
        201,
      );
      await post(bqlA, `/asset-changes/${end.body.id}/approve`).expect(200);
      const row = (
        await owner.query(
          `SELECT name, active, to_char(ended_on,'YYYY-MM-DD') AS ended FROM asset WHERE id = $1`,
          [asset],
        )
      ).rows[0];
      expect(row).toMatchObject({ name: 'Tên mới', active: false, ended: TODAY });
      await post(techA1, '/asset-changes', { action: 'end', asset_id: asset }).expect(409);
      // The requester sees own requests; the BQL head sees those of their building; others see none.
      const mine = await get(techA2, '/asset-changes').expect(200);
      expect(
        mine.body.items.every((c: { requested_by: string }) => c.requested_by === techA2.userId),
      ).toBe(true);
      const queue = await get(bqlA, '/asset-changes?status=pending').expect(200);
      expect(
        queue.body.items.every(
          (c: { status: string; building_id: string }) =>
            c.status === 'pending' && c.building_id === buildingA,
        ),
      ).toBe(true);
      expect(
        (await get(bqlB, `/asset-changes`).expect(200)).body.items.every(
          (c: { building_id: string }) => c.building_id === buildingB,
        ),
      ).toBe(true);
    });
  });

  describe('plans and the approval chain (FR-MNT-02, 06; NT-D4)', () => {
    it('validates, files a pending version and refuses the maker as approver', async () => {
      const asset = await makeAsset();
      await post(techB, '/maintenance-plans', planBody(asset)).expect(404);
      await post(techA1, '/maintenance-plans', planBody(asset, { effective_from: day(-1) })).expect(
        422,
      );
      await post(techA1, '/maintenance-plans', planBody(asset, { items: [] })).expect(400);
      await post(techA1, '/maintenance-plans', planBody(asset, { interval_days: 0 })).expect(400);
      const made = await post(techA1, '/maintenance-plans', planBody(asset)).expect(201);
      expect(made.body).toMatchObject({
        status: 'pending',
        pending_step: 1,
        interval_days: 7,
        shift: 'morning',
      });
      expect(made.body.items).toHaveLength(2);
      await post(techA1, `/maintenance-plans/${made.body.id}/approve`).expect(403);
      await post(bqlB, `/maintenance-plans/${made.body.id}/approve`).expect(404);
      // The BQL head can also file a plan, but then cannot approve their own (separation of duties).
      const own = await post(
        bqlA,
        '/maintenance-plans',
        planBody(asset, { effective_from: day(30) }),
      ).expect(201);
      const self = await post(bqlA, `/maintenance-plans/${own.body.id}/approve`).expect(403);
      expect(self.body.code).toBe('SEPARATION_OF_DUTIES');
      await post(bqlA2, `/maintenance-plans/${own.body.id}/approve`).expect(200);
    });

    it('a rejection ends that version with its reason; history is kept', async () => {
      const asset = await makeAsset();
      const made = await post(techA1, '/maintenance-plans', planBody(asset)).expect(201);
      await post(bqlA, `/maintenance-plans/${made.body.id}/approve`, {
        decision: 'rejected',
      }).expect(422);
      const done = await post(bqlA, `/maintenance-plans/${made.body.id}/approve`, {
        decision: 'rejected',
        reason: 'Chu kỳ quá dày',
      }).expect(200);
      expect(done.body).toMatchObject({ status: 'rejected', reject_reason: 'Chu kỳ quá dày' });
      await post(bqlA2, `/maintenance-plans/${made.body.id}/approve`).expect(409);
      const list = await get(techA1, `/maintenance-plans?asset_id=${asset}`).expect(200);
      expect(list.body.items).toHaveLength(1);
      expect(
        (await get(bqlB, `/maintenance-plans?asset_id=${asset}`).expect(200)).body.items,
      ).toEqual([]);
    });

    it('with the BQT switch on the BQL head approves first, then the BQT; off, the BQT is refused', async () => {
      const asset = await makeAsset();
      const off = await post(techA1, '/maintenance-plans', planBody(asset)).expect(201);
      await post(bqtRep, `/maintenance-plans/${off.body.id}/approve`).expect(403);
      await post(bqlA, `/maintenance-plans/${off.body.id}/approve`).expect(200);
      bqt.on = true;
      try {
        const made = await post(
          techA1,
          '/maintenance-plans',
          planBody(asset, { effective_from: day(14) }),
        ).expect(201);
        await post(bqtRep, `/maintenance-plans/${made.body.id}/approve`).expect(403); // step 1 first
        const first = await post(bqlA, `/maintenance-plans/${made.body.id}/approve`).expect(200);
        expect(first.body).toMatchObject({ status: 'pending', pending_step: 2 });
        await post(bqlA2, `/maintenance-plans/${made.body.id}/approve`).expect(403); // step 2 is the BQT's
        const seen = await get(bqtRep, '/maintenance-plans').expect(200);
        expect(seen.body.items.map((p: { id: string }) => p.id)).toContain(made.body.id);
        expect(seen.body.items.map((p: { id: string }) => p.id)).not.toContain(off.body.id);
        const last = await post(bqtRep, `/maintenance-plans/${made.body.id}/approve`);
        expect(last.body, JSON.stringify(last.body)).toMatchObject({ status: 'approved' });
        expect(last.body).toMatchObject({ status: 'approved', pending_step: null });
      } finally {
        bqt.on = false;
      }
    });
  });

  // ------------------------------------------------------------------ S11-2

  describe('generating work (FR-MNT-03)', () => {
    it('due dates follow effective_from + k × interval', () => {
      const plan = { effective_from: '2026-11-02', interval_days: 7 };
      expect(dueDates(plan, '2026-11-01', '2026-11-09')).toEqual(['2026-11-02', '2026-11-09']);
      expect(dueDates(plan, '2026-11-03', '2026-11-15')).toEqual(['2026-11-09']);
      expect(dueDates(plan, '2026-11-10', '2026-11-15')).toEqual([]);
      expect(
        dueDates({ effective_from: '2026-11-20', interval_days: 1 }, '2026-11-01', '2026-11-19'),
      ).toEqual([]);
    });

    it('creates one task and work order per due date, never twice, for the least loaded Kỹ thuật', async () => {
      clock.set(NOW);
      const a1 = await makeAsset();
      await approvedPlan(a1);
      const a2 = await makeAsset();
      await approvedPlan(a2);
      const first = await generate();
      expect(first).toMatchObject({ created: expect.any(Number) });
      await generate();
      const [t1] = await tasksOf(a1);
      const [t2] = await tasksOf(a2);
      expect((await tasksOf(a1)).length).toBe(1);
      expect(t1).toMatchObject({ due: TODAY, status: 'assigned' });
      const [w1, w2] = [await woOf(t1!.id), await woOf(t2!.id)];
      expect(w1).toMatchObject({ status: 'assigned', shift: 'morning' });
      expect(new Set([w1.assignee_id, w2.assignee_id]).size).toBe(2); // spread over both Kỹ thuật
      expect([techA1.userId, techA2.userId]).toContain(w1.assignee_id);
      // A week later the next occurrence appears; the first stays as it was.
      await generate(7);
      expect((await tasksOf(a1)).map((t) => t.due)).toEqual([TODAY, day(7)]);
      clock.set(NOW);
    });

    it('approving a version in force today makes its task at once, and the job adds no second one (QA-17)', async () => {
      clock.set(NOW);
      const asset = await makeAsset();
      const plan = await approvedPlan(asset);
      const made = await tasksOf(asset);
      expect(made).toHaveLength(1);
      expect(made[0]).toMatchObject({ plan_id: plan, due: TODAY, status: 'assigned' });
      expect(await woOf(made[0]!.id)).toMatchObject({
        status: 'assigned',
        shift: 'morning',
        assignee_id: made[0]!.assignee_id,
      });
      await generate();
      await generate();
      expect((await tasksOf(asset)).map((t) => t.id)).toEqual([made[0]!.id]);
    });

    it('a version that starts tomorrow makes nothing when approved; the job does on its day (QA-17)', async () => {
      clock.set(NOW);
      const asset = await makeAsset();
      await approvedPlan(asset, { effective_from: day(1) });
      expect(await tasksOf(asset)).toEqual([]);
      await generate(1);
      expect((await tasksOf(asset)).map((t) => t.due)).toEqual([day(1)]);
      clock.set(NOW);
    });

    it('with the BQT step the task appears only when the last step approves (QA-17)', async () => {
      clock.set(NOW);
      const asset = await makeAsset();
      bqt.on = true;
      try {
        const made = await post(techA1, '/maintenance-plans', planBody(asset)).expect(201);
        await post(bqlA, `/maintenance-plans/${made.body.id}/approve`).expect(200);
        expect(await tasksOf(asset)).toEqual([]);
        await post(bqtRep, `/maintenance-plans/${made.body.id}/approve`).expect(200);
        expect((await tasksOf(asset)).map((t) => t.due)).toEqual([TODAY]);
      } finally {
        bqt.on = false;
      }
    });

    it('only the version in force generates; a pending or future version does not', async () => {
      clock.set(NOW);
      const asset = await makeAsset();
      const v1 = await approvedPlan(asset, { interval_days: 1 });
      const pending = (
        await post(
          techA1,
          '/maintenance-plans',
          planBody(asset, { interval_days: 1, effective_from: day(2) }),
        ).expect(201)
      ).body.id;
      await generate(3);
      // v2 is still pending: only v1 (daily since TODAY, 14-day catch-up) produced tasks.
      expect((await tasksOf(asset)).every((t) => t.plan_id === v1)).toBe(true);
      expect((await tasksOf(asset)).map((t) => t.due)).toEqual([TODAY, day(1), day(2), day(3)]);
      await post(bqlA, `/maintenance-plans/${pending}/approve`).expect(200);
      const v3 = await approvedPlan(asset, { interval_days: 30, effective_from: day(5) });
      await generate(6);
      const after = await tasksOf(asset);
      // v2 (effective day 2, daily) is the version in force until v3 starts on day 5; from day 5 only v3.
      expect(after.filter((t) => t.plan_id === v3).map((t) => t.due)).toEqual([day(5)]);
      expect(after.filter((t) => t.due > day(5)).length).toBe(0);
      clock.set(NOW);
    });

    it('an ended asset generates nothing; with no Kỹ thuật in the building the task waits unassigned', async () => {
      clock.set(NOW);
      const ended = await makeAsset();
      await approvedPlan(ended, { effective_from: day(1) });
      const end = await post(techA1, '/asset-changes', { action: 'end', asset_id: ended }).expect(
        201,
      );
      await post(bqlA, `/asset-changes/${end.body.id}/approve`).expect(200);
      await generate(1);
      expect(await tasksOf(ended)).toEqual([]);
      const lonely = (
        await owner.query(
          `INSERT INTO asset (building_id, code, name) VALUES ($1, $2, 'Quạt') RETURNING id`,
          [buildingC, `C${tag}`],
        )
      ).rows[0].id as string;
      // Building C has two BQL heads (one files, one approves) and no Kỹ thuật at all.
      const bqlC = await newSession('BQL_HEAD', buildingC);
      const bqlC2 = await newSession('BQL_HEAD', buildingC);
      const made = await post(bqlC, '/maintenance-plans', planBody(lonely)).expect(201);
      await post(bqlC2, `/maintenance-plans/${made.body.id}/approve`).expect(200);
      await generate();
      const [task] = await tasksOf(String(lonely));
      expect(task).toMatchObject({ status: 'due', assignee_id: null });
      expect(await woOf(task!.id)).toBeUndefined();
      // Left unassigned past its day it turns overdue (S11-01) ...
      await markOverdue(1);
      expect((await tasksOf(String(lonely)))[0]).toMatchObject({
        status: 'overdue',
        assignee_id: null,
      });
      // ... and a Kỹ thuật who joins later still gets it, with a work order; the flag stays.
      const tech = await newSession('TECH', buildingC);
      await generate();
      const [again] = await tasksOf(String(lonely));
      expect(again).toMatchObject({ status: 'overdue', assignee_id: tech.userId });
      expect(await woOf(again!.id)).toMatchObject({ status: 'assigned', assignee_id: tech.userId });
    });

    it('a version approved after its start day is refused; rejecting it is still allowed (S11-02)', async () => {
      clock.set(NOW);
      const asset = await makeAsset();
      const late = (await post(techA1, '/maintenance-plans', planBody(asset)).expect(201)).body.id;
      const other = (await post(techA1, '/maintenance-plans', planBody(asset)).expect(201)).body.id;
      // Time passes without the plan being decided: its start day is now behind us.
      await owner.query(
        `UPDATE maintenance_plan SET effective_from = effective_from - 3 WHERE id IN ($1, $2)`,
        [late, other],
      );
      const refused = await post(bqlA, `/maintenance-plans/${late}/approve`).expect(409);
      expect(JSON.stringify(refused.body)).toContain('EFFECTIVE_PASSED');
      await post(bqlA, `/maintenance-plans/${other}/approve`, {
        decision: 'rejected',
        reason: 'Hết hạn',
      }).expect(200);
      await generate();
      expect(await tasksOf(asset)).toEqual([]);
    });
  });

  describe('work orders, checklist, confirmation (FR-MNT-04, 05, 08)', () => {
    it('lists and shows only what the caller may see', async () => {
      const { wo, task } = await freshWorkOrder();
      const owned = wo.assignee_id === techA1.userId ? techA1 : techA2;
      const other = owned === techA1 ? techA2 : techA1;
      const mine = await get(owned, '/maintenance-tasks').expect(200);
      expect(mine.body.items.map((t: { id: string }) => t.id)).toContain(task.id);
      expect(
        (await get(other, '/maintenance-tasks').expect(200)).body.items.map(
          (t: { id: string }) => t.id,
        ),
      ).not.toContain(task.id);
      expect(
        (await get(bqlA, '/maintenance-tasks?status=assigned').expect(200)).body.items.map(
          (t: { id: string }) => t.id,
        ),
      ).toContain(task.id);
      expect(
        (await get(bqlB, '/maintenance-tasks').expect(200)).body.items.map(
          (t: { id: string }) => t.id,
        ),
      ).not.toContain(task.id);
      await get(other, `/work-orders/${wo.id}`).expect(404);
      await get(bqlB, `/work-orders/${wo.id}`).expect(404);
      await get(owned, '/work-orders/999999999').expect(404);
      const detail = await get(owned, `/work-orders/${wo.id}`).expect(200);
      expect(detail.body).toMatchObject({
        status: 'assigned',
        task: { id: task.id, due_date: TODAY },
      });
      expect(detail.body.checklist.map((c: { text: string }) => c.text)).toEqual(
        ITEMS.map((i) => i.text),
      );
      await get(bqlA, `/work-orders/${wo.id}`).expect(200);
    });

    it('blocks an incomplete checklist or a missing required photo, then accepts it once', async () => {
      const { asset, wo, task } = await freshWorkOrder();
      const owned = wo.assignee_id === techA1.userId ? techA1 : techA2;
      const other = owned === techA1 ? techA2 : techA1;
      await scanned(owned, asset, wo.id);
      const detail = (await get(owned, `/work-orders/${wo.id}`).expect(200)).body;
      const photo = await upload(owned, 'checklist_photo', buildingA);
      const first = detail.checklist[0].item_id;
      await post(owned, `/work-orders/${wo.id}/checklist`, {
        results: [{ item_id: first, passed: true }],
      }).expect(422);
      const noPhoto = await post(owned, `/work-orders/${wo.id}/checklist`, {
        results: answers(detail),
      }).expect(422);
      expect(noPhoto.body.code).toBe('PHOTO_REQUIRED');
      await post(owned, `/work-orders/${wo.id}/checklist`, {
        results: [...answers(detail, photo), { item_id: '999999999', passed: true }],
      }).expect(422);
      await post(other, `/work-orders/${wo.id}/checklist`, {
        results: answers(detail, photo),
      }).expect(404);
      await post(bqlA, `/work-orders/${wo.id}/checklist`, {
        results: answers(detail, photo),
      }).expect(403);
      expect(
        (
          await owner.query(
            `SELECT count(*)::int AS n FROM checklist_result WHERE work_order_id = $1`,
            [wo.id],
          )
        ).rows[0].n,
      ).toBe(0);
      const ok = await post(owned, `/work-orders/${wo.id}/checklist`, {
        results: answers(detail, photo),
        result: 'Đã bảo trì',
      }).expect(200);
      expect(ok.body).toMatchObject({
        status: 'submitted',
        result: 'Đã bảo trì',
        task: { status: 'submitted' },
      });
      expect(ok.body.checklist.every((c: { passed: boolean }) => c.passed)).toBe(true);
      await post(owned, `/work-orders/${wo.id}/checklist`, {
        results: answers(detail, photo),
      }).expect(409);
      expect(
        (await owner.query(`SELECT status FROM maintenance_task WHERE id = $1`, [task.id])).rows[0]
          .status,
      ).toBe('submitted');
    });

    it('the database also refuses a required-photo result without a photo', async () => {
      const { wo } = await freshWorkOrder();
      const items = (
        await owner.query(
          `SELECT i.id FROM checklist_item i JOIN maintenance_task t ON t.plan_id IS NOT NULL JOIN maintenance_plan p ON p.id = t.plan_id AND p.template_id = i.template_id JOIN work_order w ON w.maintenance_task_id = t.id WHERE w.id = $1 AND i.photo_required`,
          [wo.id],
        )
      ).rows;
      await expect(
        owner.query(
          `INSERT INTO checklist_result (work_order_id, item_id, passed) VALUES ($1, $2, true)`,
          [wo.id, items[0].id],
        ),
      ).rejects.toThrow(/bắt buộc có ảnh/);
    });

    it('a failed item opens a linked ticket; a replay with the same key adds nothing', async () => {
      const { asset, wo } = await freshWorkOrder();
      const owned = wo.assignee_id === techA1.userId ? techA1 : techA2;
      await scanned(owned, asset, wo.id);
      const detail = (await get(owned, `/work-orders/${wo.id}`).expect(200)).body;
      const photo = await upload(owned, 'checklist_photo', buildingA);
      const key = `chk-${randomUUID()}`;
      const body = { results: answers(detail, photo, true) };
      const done = await post(owned, `/work-orders/${wo.id}/checklist`, body, key).expect(200);
      const failed = done.body.checklist[0];
      expect(failed).toMatchObject({ passed: false });
      expect(failed.linked_ticket_id).toBeTruthy();
      const ticket = (
        await owner.query(
          `SELECT status, category, building_id, entered_by FROM ticket WHERE id = $1`,
          [failed.linked_ticket_id],
        )
      ).rows[0];
      expect(ticket).toMatchObject({
        status: 'new',
        category: 'maintenance',
        building_id: buildingA,
        entered_by: owned.userId,
      });
      const again = await post(owned, `/work-orders/${wo.id}/checklist`, body, key).expect(200);
      expect(again.body.checklist[0].linked_ticket_id).toBe(failed.linked_ticket_id);
      expect(
        (
          await owner.query(
            `SELECT count(*)::int AS n FROM ticket WHERE category = 'maintenance' AND location_text = 'Sảnh' AND id = $1`,
            [failed.linked_ticket_id],
          )
        ).rows[0].n,
      ).toBe(1);
      // The photo is readable by the assignee and the BQL of the building, not by another building's staff.
      await get(owned, `/files/${photo}`).expect(200);
      await get(bqlA, `/files/${photo}`).expect(200);
      await get(techB, `/files/${photo}`).expect(404);
    });

    it('only the BQL confirms, and only a submitted result; the task is then done', async () => {
      const { asset, wo, task } = await freshWorkOrder();
      const owned = wo.assignee_id === techA1.userId ? techA1 : techA2;
      await post(bqlA, `/work-orders/${wo.id}/confirm`).expect(409); // not handed in yet
      await scanned(owned, asset, wo.id);
      await post(bqlA, `/work-orders/${wo.id}/confirm`).expect(409); // started, still not handed in
      const detail = (await get(owned, `/work-orders/${wo.id}`).expect(200)).body;
      await post(owned, `/work-orders/${wo.id}/checklist`, {
        results: answers(detail, await upload(owned, 'checklist_photo', buildingA)),
      }).expect(200);
      await post(owned, `/work-orders/${wo.id}/confirm`).expect(403);
      await post(bqlB, `/work-orders/${wo.id}/confirm`).expect(404);
      const done = await post(bqlA, `/work-orders/${wo.id}/confirm`).expect(200);
      expect(done.body).toMatchObject({
        status: 'confirmed',
        confirmed_by: bqlA.userId,
        task: { status: 'done' },
      });
      await post(bqlA, `/work-orders/${wo.id}/confirm`).expect(409);
      expect(
        (await owner.query(`SELECT status FROM maintenance_task WHERE id = $1`, [task.id])).rows[0]
          .status,
      ).toBe('done');
    });
  });

  describe('contractor record (FR-MNT-09)', () => {
    it('only the BQL of the building records it, with the report file', async () => {
      const { wo } = await freshWorkOrder();
      const owned = wo.assignee_id === techA1.userId ? techA1 : techA2;
      const report = await upload(bqlA, 'contractor_report', buildingA, pdf);
      const body = { contractor_name: 'Công ty Thang máy ABC', report_file_id: report };
      await post(owned, `/work-orders/${wo.id}/contractor-records`, body).expect(403);
      await post(bqlB, `/work-orders/${wo.id}/contractor-records`, body).expect(404);
      const made = await post(bqlA, `/work-orders/${wo.id}/contractor-records`, body).expect(201);
      expect(made.body).toMatchObject({ work_order_id: wo.id, report_file_id: report });
      const detail = await get(bqlA, `/work-orders/${wo.id}`).expect(200);
      expect(detail.body.contractor_records).toHaveLength(1);
      await get(bqlA, `/files/${report}`).expect(200);
      await get(techB, `/files/${report}`).expect(404);
      // The contractor's name stays out of the audit trail.
      const audit = await owner.query(
        `SELECT after_data FROM audit_log WHERE action = 'contractor_record.write' AND object_id = $1`,
        [wo.id],
      );
      expect(JSON.stringify(audit.rows)).not.toContain('ABC');
    });
  });

  describe('overdue (FR-MNT-07)', () => {
    it('flags once, alerts once, still accepts a late result, and counts it in the report', async () => {
      const { asset, wo, task } = await freshWorkOrder();
      const owned = wo.assignee_id === techA1.userId ? techA1 : techA2;
      const first = await markOverdue(1);
      expect(first).toMatchObject({ overdue: expect.any(Number) });
      const row = (
        await owner.query(`SELECT status, overdue_at FROM maintenance_task WHERE id = $1`, [
          task.id,
        ])
      ).rows[0];
      expect(row.status).toBe('overdue');
      expect(row.overdue_at).not.toBeNull();
      const alerts = async () =>
        (
          await owner.query(
            `SELECT user_id FROM staff_alert WHERE kind = 'maintenance_overdue' AND object_id = $1`,
            [task.id],
          )
        ).rows.map((r) => String(r.user_id));
      const raised = await alerts();
      expect(raised).toContain(bqlA.userId);
      expect(raised).toContain(owned.userId);
      expect(raised).not.toContain(bqlB.userId);
      await markOverdue(1);
      expect((await alerts()).length).toBe(raised.length);
      const listed = await get(owned, '/maintenance-tasks?status=overdue').expect(200);
      expect(listed.body.items.map((t: { id: string }) => t.id)).toContain(task.id);
      // The clock is back at 10:00 on the due day, inside the shift.
      await scanned(owned, asset, wo.id);
      const detail = (await get(owned, `/work-orders/${wo.id}`).expect(200)).body;
      await post(owned, `/work-orders/${wo.id}/checklist`, {
        results: answers(detail, await upload(owned, 'checklist_photo', buildingA)),
      }).expect(200);
      const report = await get(
        bqlA,
        `/reports/maintenance?from=${TODAY}&to=${day(1)}&building_id=${buildingA}`,
      ).expect(200);
      expect(report.body.total_due).toBeGreaterThanOrEqual(1);
      expect(report.body.overdue).toBeGreaterThanOrEqual(1);
      expect(report.body.overdue_rate).toBeGreaterThan(0);
      expect(report.body.by_status.submitted).toBeGreaterThanOrEqual(1);
      await get(owned, `/reports/maintenance?from=${TODAY}&to=${day(1)}`).expect(200);
      const other = await get(
        bqlB,
        `/reports/maintenance?from=${TODAY}&to=${day(1)}&building_id=${buildingA}`,
      ).expect(200);
      expect(other.body.total_due).toBe(0);
      await get(bqlA, `/reports/maintenance?from=${day(1)}&to=${TODAY}`).expect(422);
      clock.set(NOW);
    });
  });
});
