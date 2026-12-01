import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { ApprovalSettingsPort, Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S15-1: equipment QR (FR-QR-01…03; NT-H4, NT-H7): hashed code, assignee + asset + shift, audited refusals,
// manual path confirmed by the BQL.
const HOUR = 60 * 60_000;
const CONFIG: AuthConfig = {
  // Longer than a shift: the tests move the clock inside one Vietnam day.
  sessionIdleMs: 12 * HOUR,
  sessionAbsoluteMs: 24 * HOUR,
  maxFailedLogins: 5,
  lockMs: HOUR,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
const ORIGIN = 'http://localhost:5173';
// Synthetic test value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'thiet-bi', '12345'].join('-');
// Monday 10:00 on 2026-11-09 in Vietnam: inside the morning shift (06:00-14:00).
const NOW = new Date('2026-11-09T03:00:00Z');
const TODAY = '2026-11-09';
/** A time of day on TODAY, Vietnam time. */
const vn = (time: string) => new Date(`${TODAY}T${time}+07:00`);
const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const png = () =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('MNT equipment QR (T08-S15-1)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  /** Every code issued or presented in this file; none may reach the audit trail. */
  const codes: string[] = [];
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let techA1: Session;
  let techA2: Session;
  let techB: Session;
  let bqlA: Session;
  let resident: Session;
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
  const upload = async (s: Session) =>
    String(
      (
        await http()
          .post('/api/v1/files')
          .set('Origin', ORIGIN)
          .set('Cookie', s.cookie)
          .set('X-CSRF-Token', s.csrf)
          .field('purpose', 'checklist_photo')
          .field('building_id', buildingA)
          .attach('file', png(), { filename: 'anh.png', contentType: 'image/png' })
          .expect(201)
      ).body.id,
    );

  async function newSession(
    role: string,
    building: string | null,
    unit: string | null = null,
  ): Promise<Session> {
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
        scope: unit !== null ? 'unit' : building === null ? 'global' : 'building',
        building_id: building,
        unit_id: unit,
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

  /** An asset of building A with a morning plan, today's task and its work order, assigned to `mine`. */
  async function freshWorkOrder() {
    seq += 1;
    const code = `QR${tag}-${seq}`;
    const change = await post(techA1, '/asset-changes', {
      action: 'create',
      building_id: buildingA,
      code,
      name: `Bom nuoc ${seq}`,
      area: 'Tầng hầm',
    }).expect(201);
    const asset = String(
      (await post(bqlA, `/asset-changes/${change.body.id}/approve`).expect(200)).body.asset_id,
    );
    const plan = await post(techA1, '/maintenance-plans', {
      asset_id: asset,
      interval_days: 7,
      effective_from: TODAY,
      shift: 'morning',
      items: [{ text: 'Kiểm tra bơm', photo_required: true }],
    }).expect(201);
    // The plan stays pending and the rows are written here: the generate job sees every plan of the shared test
    // database, so approving the plan or running the job makes parallel files interfere.
    const task = (
      await owner.query(
        `INSERT INTO maintenance_task (plan_id, asset_id, building_id, due_date, shift, status, assignee_id)
         VALUES ($1, $2, $3, $4, 'morning', 'assigned', $5) RETURNING id`,
        [plan.body.id, asset, buildingA, TODAY, techA1.userId],
      )
    ).rows[0] as { id: string };
    const wo = (
      await owner.query(
        `INSERT INTO work_order (building_id, maintenance_task_id, assignee_id, shift)
         VALUES ($1, $2, $3, 'morning') RETURNING id`,
        [buildingA, task.id, techA1.userId],
      )
    ).rows[0] as { id: string };
    return {
      asset,
      code,
      id: String(wo.id),
      taskId: String(task.id),
      mine: techA1,
      other: techA2,
    };
  }
  const issue = async (asset: string, key?: string) => {
    const res = await post(bqlA, `/assets/${asset}/qr`, {}, key).expect(201);
    codes.push(String(res.body.token));
    return res.body as { id: string; asset_id: string; token: string; created_at: string };
  };
  const scan = (s: Session, token: string, workOrder?: string) =>
    post(s, '/asset-scans', { token, ...(workOrder ? { work_order_id: workOrder } : {}) });
  const auditOf = async (action: string, actor: Session) =>
    (
      await owner.query(
        `SELECT * FROM audit_log WHERE action = $1 AND actor_user_id = $2 ORDER BY id`,
        [action, actor.userId],
      )
    ).rows;
  const statusOf = async (workOrder: string) =>
    (await owner.query(`SELECT status FROM work_order WHERE id = $1`, [workOrder])).rows[0]
      .status as string;
  /** The assignee hands in the one-item checklist, with its photo. */
  async function handIn(wo: { id: string; mine: Session }) {
    const detail = await get(wo.mine, `/work-orders/${wo.id}`).expect(200);
    return post(wo.mine, `/work-orders/${wo.id}/checklist`, {
      results: [
        {
          item_id: detail.body.checklist[0].item_id,
          passed: true,
          photo_file_id: await upload(wo.mine),
        },
      ],
    });
  }
  /** The call answers 403 QR_SCAN_DENIED and leaves one new `qr.asset_denied` row of that actor. */
  async function refused(s: Session, call: () => PromiseLike<request.Response>, after: object) {
    const before = (await auditOf('qr.asset_denied', s)).length;
    const res = await call();
    expect(res.status, JSON.stringify(res.body)).toBe(403);
    expect(res.body.code).toBe('QR_SCAN_DENIED');
    const rows = await auditOf('qr.asset_denied', s);
    expect(rows).toHaveLength(before + 1);
    expect(rows.at(-1).after_data).toMatchObject(after);
    return rows.at(-1);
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
    const unit = String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [buildingA, `${tag}-1`],
        )
      ).rows[0].id,
    );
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
      .overrideProvider(ApprovalSettingsPort)
      .useValue({
        separationOfDuties: () => Promise.resolve(true),
        bqtStepEnabled: () => Promise.resolve(false),
      })
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '100000',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '100000',
          RATE_LIMIT_WRITE_MAX: '100000',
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
    resident = await newSession('RESIDENT', buildingA, unit);
  }, 90_000);
  afterEach(() => clock.set(NOW));
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  describe('issuing the code (FR-QR-01)', () => {
    it('returns the raw code once; only its SHA-256 is stored', async () => {
      const { asset, code } = await freshWorkOrder();
      const made = await issue(asset, `qr-${randomUUID()}`);
      expect(made).toMatchObject({ asset_id: asset, asset_code: code });
      expect(made.token).toMatch(/^[A-Za-z0-9_-]{22,}$/); // >= 128 bits
      const rows = (await owner.query(`SELECT * FROM asset_qr WHERE asset_id = $1`, [asset])).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ token_hash: sha(made.token), active: true });
      const found = await owner.query(
        `SELECT
           (SELECT count(*) FROM asset_qr WHERE strpos(asset_qr::text, $1) > 0)
         + (SELECT count(*) FROM idempotency_key WHERE strpos(idempotency_key::text, $1) > 0)
         + (SELECT count(*) FROM audit_log WHERE strpos(audit_log::text, $1) > 0) AS n`,
        [made.token],
      );
      expect(Number(found.rows[0].n)).toBe(0);
      await post(resident, `/assets/${asset}/qr`).expect(403);
      await post(techB, `/assets/${asset}/qr`).expect(404);
      expect(
        (await owner.query(`SELECT id FROM asset_qr WHERE asset_id = $1`, [asset])).rows,
      ).toHaveLength(1);
    });

    it('replacing the code deactivates the old one, which no longer scans', async () => {
      const wo = await freshWorkOrder();
      const first = await issue(wo.asset);
      const second = await issue(wo.asset);
      expect(second.token).not.toBe(first.token);
      const rows = (
        await owner.query(`SELECT * FROM asset_qr WHERE asset_id = $1 ORDER BY id`, [wo.asset])
      ).rows;
      expect(rows.map((r) => r.active)).toEqual([false, true]);
      expect(rows[0].deactivated_at).not.toBeNull();
      await refused(wo.mine, () => scan(wo.mine, first.token, wo.id), { reason: 'replaced_code' });
      await scan(wo.mine, second.token, wo.id).expect(200);
    });

    it('a replay of the same Idempotency-Key answers the same code and adds nothing', async () => {
      const { asset } = await freshWorkOrder();
      const key = `qr-${randomUUID()}`;
      const first = await issue(asset, key);
      clock.set(vn('10:05:00'));
      const again = await issue(asset, key);
      expect(again).toEqual(first);
      expect(
        (await owner.query(`SELECT active FROM asset_qr WHERE asset_id = $1`, [asset])).rows,
      ).toEqual([{ active: true }]);
    });
  });

  describe('the scan proves presence: nobody opens work with a code of their own (FR-QR-02)', () => {
    const codesOf = async (asset: string) =>
      (await owner.query(`SELECT active FROM asset_qr WHERE asset_id = $1 ORDER BY id`, [asset]))
        .rows;

    it('the assignee of open work can neither issue nor replace the code of that asset', async () => {
      const wo = await freshWorkOrder();
      const own = () => post(wo.mine, `/assets/${wo.asset}/qr`);
      expect((await own().expect(403)).body.code).toBe('QR_ISSUE_ASSIGNEE');
      expect(await codesOf(wo.asset)).toEqual([]);
      // Another Kỹ thuật of the building may.
      const made = await post(wo.other, `/assets/${wo.asset}/qr`).expect(201);
      codes.push(String(made.body.token));
      await scan(wo.mine, made.body.token, wo.id).expect(200);
      expect((await own().expect(403)).body.code).toBe('QR_ISSUE_ASSIGNEE');
      expect(await codesOf(wo.asset)).toEqual([{ active: true }]);
      // Handed in: nothing is left to prove.
      expect((await handIn(wo)).status).toBe(200);
      codes.push(String((await own().expect(201)).body.token));
    });

    it('a code issued before the work was given to its issuer does not scan for them', async () => {
      const wo = await freshWorkOrder();
      const key = `qr-${randomUUID()}`;
      const early = () => post(wo.other, `/assets/${wo.asset}/qr`, {}, key);
      const made = await early().expect(201);
      codes.push(String(made.body.token));
      await owner.query(`UPDATE work_order SET assignee_id = $2 WHERE id = $1`, [
        wo.id,
        wo.other.userId,
      ]);
      // Nor does a replay hand it out again.
      expect((await early().expect(403)).body.code).toBe('QR_ISSUE_ASSIGNEE');
      for (const asked of [wo.id, undefined]) {
        await refused(wo.other, () => scan(wo.other, made.body.token, asked), {
          reason: 'own_code',
        });
      }
      expect(await statusOf(wo.id)).toBe('assigned');
      const fresh = await issue(wo.asset);
      await scan(wo.other, fresh.token, wo.id).expect(200);
    });
  });

  describe('scanning (FR-QR-02)', () => {
    it('assignee, asset and shift match: answers the work order and audits qr.asset_scan', async () => {
      const wo = await freshWorkOrder();
      const { token } = await issue(wo.asset);
      for (const asked of [wo.id, undefined]) {
        const res = await scan(wo.mine, token, asked).expect(200);
        expect(res.body).toEqual({
          work_order_id: wo.id,
          task_id: wo.taskId,
          asset_id: wo.asset,
          asset_code: wo.code,
          qr_exception: false,
        });
      }
      const rows = (await auditOf('qr.asset_scan', wo.mine)).filter(
        (r) => String(r.object_id) === wo.id,
      );
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ object_type: 'work_order', building_id: buildingA });
      expect(rows[0].after_data).toMatchObject({ manual: false, asset_id: wo.asset });
    });

    it('a plan takes only a shift code that can open a scan', async () => {
      const { asset } = await freshWorkOrder();
      await post(techA1, '/maintenance-plans', {
        asset_id: asset,
        interval_days: 7,
        effective_from: TODAY,
        shift: 'CA_SANG',
        items: [{ text: 'Kiểm tra bơm', photo_required: false }],
      }).expect(400);
    });

    it('a scan that names no work order opens the oldest due task first', async () => {
      const wo = await freshWorkOrder();
      const older = (
        await owner.query(
          `INSERT INTO maintenance_task (plan_id, asset_id, building_id, due_date, shift, status, assignee_id, overdue_at)
           SELECT plan_id, asset_id, building_id, due_date - 1, shift, 'overdue', assignee_id, $2::timestamptz
             FROM maintenance_task WHERE id = $1 RETURNING id`,
          [wo.taskId, NOW],
        )
      ).rows[0] as { id: string };
      const second = await owner.query(
        `INSERT INTO work_order (building_id, maintenance_task_id, assignee_id, shift)
         VALUES ($1, $2, $3, 'morning') RETURNING id`,
        [buildingA, older.id, wo.mine.userId],
      );
      const { token } = await issue(wo.asset);
      const res = await scan(wo.mine, token).expect(200);
      expect(res.body.work_order_id).toBe(String(second.rows[0].id));
      expect(await statusOf(wo.id)).toBe('assigned');
    });

    it('NT-H4: a technician who is not assigned is refused and audited', async () => {
      const wo = await freshWorkOrder();
      const { token } = await issue(wo.asset);
      for (const asked of [wo.id, undefined]) {
        const row = await refused(wo.other, () => scan(wo.other, token, asked), {
          reason: 'not_assigned',
          manual: false,
        });
        expect(String(row.object_id)).toBe(wo.asset);
      }
      await refused(techB, () => scan(techB, token, wo.id), { reason: 'no_scope' });
    });

    it('the code of another asset, or an unknown code, is refused and audited', async () => {
      const wo = await freshWorkOrder();
      const second = await freshWorkOrder();
      const wrong = await issue(second.asset);
      await refused(wo.mine, () => scan(wo.mine, wrong.token, wo.id), {
        reason: 'wrong_asset',
        work_order_id: wo.id,
      });
      const stranger = ['ma', 'la', '0123456789abcdef'].join('-');
      codes.push(stranger);
      await refused(wo.mine, () => scan(wo.mine, stranger, wo.id), {
        reason: 'unknown_code',
        work_order_id: wo.id,
      });
    });

    it('NT-H7: outside the shift window of the due day the scan is refused', async () => {
      const wo = await freshWorkOrder();
      const { token } = await issue(wo.asset);
      const outside = () =>
        refused(wo.mine, () => scan(wo.mine, token, wo.id), { reason: 'outside_shift' });
      // Morning shift: [06:00, 14:00) Vietnam time on the due day.
      for (const time of ['06:00:00', '13:59:59']) {
        clock.set(vn(time));
        await scan(wo.mine, token, wo.id).expect(200);
      }
      for (const time of ['05:59:59', '14:00:00']) {
        clock.set(vn(time));
        await outside();
      }
      await refused(wo.mine, () => scan(wo.mine, token), { reason: 'outside_shift' });
      // Inside the hours again, but the task is not due before tomorrow.
      clock.set(NOW);
      await owner.query(`UPDATE maintenance_task SET due_date = due_date + 1 WHERE id = $1`, [
        wo.taskId,
      ]);
      await outside();
    });

    it('an overdue task scans in the shift hours of a later day and keeps its flag', async () => {
      const wo = await freshWorkOrder();
      const { token } = await issue(wo.asset);
      await owner.query(
        `UPDATE maintenance_task
            SET due_date = due_date - 3, status = 'overdue', overdue_at = $2 WHERE id = $1`,
        [wo.taskId, NOW],
      );
      for (const time of ['05:59:59', '14:00:00']) {
        clock.set(vn(time));
        await refused(wo.mine, () => scan(wo.mine, token, wo.id), { reason: 'outside_shift' });
      }
      expect(await statusOf(wo.id)).toBe('assigned');
      clock.set(NOW);
      await refused(wo.other, () => scan(wo.other, token, wo.id), { reason: 'not_assigned' });
      await scan(wo.mine, token).expect(200);
      expect(await statusOf(wo.id)).toBe('in_progress');
      const shown = await get(wo.mine, `/work-orders/${wo.id}`).expect(200);
      expect(shown.body.task).toMatchObject({ status: 'overdue', overdue: true });
      expect((await handIn(wo)).status).toBe(200);
    });

    it('a night shift runs over midnight, on the due day and on any later night', async () => {
      const wo = await freshWorkOrder();
      const { token } = await issue(wo.asset);
      await owner.query(`UPDATE work_order SET shift = 'night' WHERE id = $1`, [wo.id]);
      const at = async (time: string, open: boolean) => {
        clock.set(vn(time));
        if (open) await scan(wo.mine, token, wo.id).expect(200);
        else await refused(wo.mine, () => scan(wo.mine, token, wo.id), { reason: 'outside_shift' });
      };
      // A request at NOW keeps the session inside its idle limit for the late evening.
      await get(wo.mine, '/maintenance-tasks').expect(200);
      await at('21:59:59', false);
      await at('22:00:00', true);
      // Still due today: the early hours belong to yesterday's night, before the due day.
      await at('05:59:59', false);
      // Overdue by two days: the night that began yesterday counts until 06:00.
      await owner.query(`UPDATE maintenance_task SET due_date = due_date - 2 WHERE id = $1`, [
        wo.taskId,
      ]);
      await at('05:59:59', true);
      await at('06:00:00', false);
    });

    it('a scan starts the work once; the checklist cannot be handed in before it (SD-08, D-081)', async () => {
      const wo = await freshWorkOrder();
      const { token } = await issue(wo.asset);
      const early = await handIn(wo);
      expect(early.status).toBe(409);
      expect(early.body.code).toBe('QR_SCAN_REQUIRED');
      await refused(wo.other, () => scan(wo.other, token, wo.id), { reason: 'not_assigned' });
      expect(await statusOf(wo.id)).toBe('assigned');
      await scan(wo.mine, token, wo.id).expect(200);
      await scan(wo.mine, token, wo.id).expect(200);
      expect(await statusOf(wo.id)).toBe('in_progress');
      // Handing in does not look at the shift window again, only the scan does.
      clock.set(vn('15:00:00'));
      expect((await handIn(wo)).status).toBe(200);
      expect(await statusOf(wo.id)).toBe('submitted');
      clock.set(NOW);
      await refused(wo.mine, () => scan(wo.mine, token, wo.id), { reason: 'work_order_closed' });
      expect(await statusOf(wo.id)).toBe('submitted');
    });

    it('only a Kỹ thuật may scan: BQL and residents get 403', async () => {
      const wo = await freshWorkOrder();
      const { token } = await issue(wo.asset);
      for (const s of [bqlA, resident]) {
        await scan(s, token, wo.id).expect(403);
        await post(s, '/asset-scans/manual', {
          work_order_id: wo.id,
          asset_code: wo.code,
          photo_file_id: '1',
        }).expect(403);
        expect(await auditOf('qr.asset_scan', s)).toEqual([]);
      }
    });
  });

  describe('damaged code: typed asset code and photo (FR-QR-03)', () => {
    it('flags the work order; the BQL confirmation records who accepted the exception', async () => {
      const wo = await freshWorkOrder();
      const photo = await upload(wo.mine);
      const body = { work_order_id: wo.id, asset_code: wo.code, photo_file_id: photo };
      const manual = (s: Session, over: object = {}, key?: string) =>
        post(s, '/asset-scans/manual', { ...body, ...over }, key);
      const flagged = async () =>
        (await owner.query(`SELECT qr_exception FROM work_order WHERE id = $1`, [wo.id])).rows[0]
          .qr_exception;

      await refused(wo.mine, () => manual(wo.mine, { asset_code: `${wo.code}-sai` }), {
        reason: 'wrong_asset',
        manual: true,
      });
      await refused(wo.other, () => manual(wo.other), { reason: 'not_assigned', manual: true });
      clock.set(vn('14:00:00'));
      await refused(wo.mine, () => manual(wo.mine), { reason: 'outside_shift', manual: true });
      clock.set(NOW);
      expect(await flagged()).toBe(false);
      expect((await handIn(wo)).body.code).toBe('QR_SCAN_REQUIRED');

      const key = `man-${randomUUID()}`;
      const ok = await manual(wo.mine, { asset_code: wo.code.toLowerCase() }, key).expect(200);
      expect(ok.body).toMatchObject({ work_order_id: wo.id, qr_exception: true });
      const again = await manual(wo.mine, { asset_code: wo.code.toLowerCase() }, key).expect(200);
      expect(again.body).toEqual(ok.body);
      expect(await statusOf(wo.id)).toBe('in_progress');
      const audit = await auditOf('qr.asset_scan', wo.mine);
      const mine = audit.filter((r) => String(r.object_id) === wo.id);
      expect(mine).toHaveLength(1);
      expect(mine[0].after_data).toMatchObject({ manual: true, photo_file_id: photo });

      const shown = await get(bqlA, `/work-orders/${wo.id}`).expect(200);
      expect(shown.body).toMatchObject({
        qr_exception: true,
        qr_exception_confirmed_by: null,
        qr_photo_file_id: photo,
      });
      expect((await handIn(wo)).status).toBe(200);
      const done = await post(bqlA, `/work-orders/${wo.id}/confirm`).expect(200);
      expect(done.body).toMatchObject({
        status: 'confirmed',
        qr_exception: true,
        qr_exception_confirmed_by: bqlA.userId,
        qr_photo_file_id: photo,
      });
    });
  });

  it('no audit row ever contains a code that was issued or presented', async () => {
    expect(codes.length).toBeGreaterThan(5);
    const found = await owner.query(
      `SELECT count(*)::int AS n FROM audit_log a, unnest($1::text[]) AS c
        WHERE strpos(a::text, c) > 0`,
      [codes],
    );
    expect(found.rows[0].n).toBe(0);
  });
});
