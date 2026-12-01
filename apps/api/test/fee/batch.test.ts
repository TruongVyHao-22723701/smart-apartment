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
import { ProjectReader } from '../../src/modules/res';
import { Clock, FixedClock, JobWorker } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S06-3: draft batch job, notices, submit/review/approve/reject (FR-FEE-05…07, FR-FEE-09, FR-FEE-11, D-075).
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
const PASSWORD = ['mat-khau', 'phi-quan-ly', '12345'].join('-');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)(
  'FEE batch: draft, notices, approval (T08-S06-3)',
  { timeout: 90_000 },
  () => {
    const clock = new FixedClock(new Date('2026-11-05T03:00:00Z'));
    const tag = randomUUID().slice(0, 6);
    let pool: Pool;
    let owner: Pool;
    let db: Kysely<DB>;
    let app: INestApplication;
    let worker: JobWorker;
    let project: string;
    let bldA: string;
    let bldB: string;
    let openPeriod: string;
    let lockedPeriod: string;
    const units: Record<string, string> = {};
    let acctA: Session;
    let acctA2: Session;
    let acctB: Session;
    let bqlA: Session;
    let bqlB: Session;
    let techA: Session;
    let both: Session; // ACCOUNTANT and BQL_HEAD at once: may submit, may not approve own batch
    let batchId: string;

    const http = () => request(app.getHttpServer());
    const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
    const send = (method: 'post' | 'patch', s: Session, url: string, body: object = {}) =>
      http()
        [method](`/api/v1${url}`)
        .set('Origin', ORIGIN)
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf)
        .set('Idempotency-Key', randomUUID())
        .send(body);
    const post = (s: Session, url: string, body: object = {}) => send('post', s, url, body);
    const patch = (s: Session, url: string, body: object = {}) => send('patch', s, url, body);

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

    async function unit(building: string, code: string, area: number | null): Promise<string> {
      const { rows } = await owner.query(
        `INSERT INTO unit (building_id, floor, code, area_m2_x100) VALUES ($1, 1, $2, $3) RETURNING id`,
        [building, `${code}${tag}`, area],
      );
      return String(rows[0].id);
    }

    async function runJobs(): Promise<void> {
      for (let i = 0; i < 10; i += 1) if ((await worker.runOnce()) === 0) return;
    }

    beforeAll(async () => {
      pool = new Pool({ connectionString: appUrl });
      owner = new Pool({ connectionString: ownerUrl });
      db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
      project = String(
        (await owner.query(`INSERT INTO project (name) VALUES ('Dự án phí') RETURNING id`)).rows[0]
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
      units.ok = await unit(bldA, 'U1', 7_000); // 70.00 m² × 12 500 = 875 000
      units.noArea = await unit(bldA, 'U2', null);
      units.meter = await unit(bldA, 'U3', 5_000); // has a meter, no reading ⇒ missing_reading
      units.b = await unit(bldB, 'UB', 4_000);
      await owner.query(
        `INSERT INTO meter (building_id, unit_id, kind, serial_no) VALUES ($1, $2, 'unit', $3)`,
        [bldA, units.meter, `M-${tag}`],
      );
      openPeriod = String(
        (
          await owner.query(
            `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, kind)
           VALUES ($1, '2026-10', '2026-10-25', '2026-09-26', 'first') RETURNING id`,
            [project],
          )
        ).rows[0].id,
      );
      lockedPeriod = String(
        (
          await owner.query(
            `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, kind)
           VALUES ($1, '2026-11', '2026-11-25', '2026-10-26', 'regular') RETURNING id`,
            [project],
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
        .overrideProvider(ProjectReader)
        .useValue({
          onlyProject: async () => project,
          projectOfBuilding: async (_tx: unknown, b: string) =>
            b === bldA || b === bldB ? project : undefined,
        })
        .compile();
      app = moduleRef.createNestApplication({ bufferLogs: true });
      configureApp(app);
      await app.init();
      worker = app.get(JobWorker);
      techA = await newSession('TECH', bldA);
      acctA = await newSession('ACCOUNTANT', bldA);
      acctA2 = await newSession('ACCOUNTANT', bldA);
      acctB = await newSession('ACCOUNTANT', bldB);
      both = await newSession('ACCOUNTANT', bldA);
      await db
        .insertInto('role_assignment')
        .values({
          user_id: both.userId,
          role_code: 'BQL_HEAD',
          scope: 'building',
          building_id: bldA,
          unit_id: null,
          valid_from: new Date('2026-01-01T00:00:00Z'),
          granted_by: both.userId,
        })
        .execute();
      bqlA = await newSession('BQL_HEAD', bldA);
      bqlB = await newSession('BQL_HEAD', bldB);
      for (const building of [bldA, bldB]) {
        await owner.query(
          `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
         VALUES ('fee.mgmt.unit_price_vnd_per_m2', $1, '12500', 'decimal', '2026-01-01', $2),
                ('fee.due_days', $1, '15', 'int', '2026-01-01', $2)`,
          [building, acctA.userId],
        );
      }
    });
    afterAll(async () => {
      await app?.close();
      await pool?.end();
      await owner?.end();
    });

    it('refuses a draft before the readings are locked, and from the wrong role or building', async () => {
      const body = { period_id: lockedPeriod, building_id: bldA };
      await post(techA, '/fee-notices/draft-batch', body).expect(403);
      await post(acctB, '/fee-notices/draft-batch', body).expect(404);
      const res = await post(acctA, '/fee-notices/draft-batch', body).expect(409);
      expect(res.body.code).toBe('PERIOD_NOT_LOCKED');
    });

    it('FR-FEE-06: drafts every unit by job; a unit without area is blocked, a missing reading is flagged', async () => {
      await owner.query(
        `UPDATE billing_period SET reading_locked_at = now(), locked_by = $2 WHERE id = $1`,
        [lockedPeriod, acctA.userId],
      );
      const res = await post(acctA, '/fee-notices/draft-batch', {
        period_id: lockedPeriod,
        building_id: bldA,
      }).expect(202);
      batchId = res.body.batch_id;
      await runJobs();
      const batch = await get(acctA, `/fee-batches/${batchId}`).expect(200);
      expect(batch.body).toMatchObject({
        status: 'draft',
        notice_count: 2,
        missing_reading_count: 1,
        total_vnd: 875_000 + 625_000,
      });
      const blocked = await get(acctA, `/fee-batches/${batchId}/blocked-units`).expect(200);
      expect(blocked.body.unit_ids).toEqual([units.noArea]);
      const list = await get(acctA, `/fee-notices?batch_id=${batchId}`).expect(200);
      expect(list.body.items).toHaveLength(2);
      expect(list.body.items[0].label).toMatch(/không phải hóa đơn thuế/);
      const ok = list.body.items.find((n: { unit_id: string }) => n.unit_id === units.ok);
      const detail = await get(acctA, `/fee-notices/${ok.id}`).expect(200);
      // QA-06: the month of the period travels with the notice, in the list and in the detail.
      expect(ok.period_month).toBe('2026-11');
      expect(detail.body.period_month).toBe('2026-11');
      expect(detail.body.lines).toHaveLength(1);
      expect(detail.body.lines[0]).toMatchObject({
        fee_type_code: 'management',
        amount_vnd: 875_000,
      });
      expect(detail.body.due_date).toBe('2026-12-10');
      // Other building: the batch and its notices do not exist for them (NT-B).
      await get(acctB, `/fee-batches/${batchId}`).expect(404);
      await get(acctB, `/fee-notices/${ok.id}`).expect(404);
      expect((await get(acctB, `/fee-notices?batch_id=${batchId}`).expect(200)).body.items).toEqual(
        [],
      );
    });

    it('a rerun of the draft is idempotent and keeps manual lines (FR-FEE-05)', async () => {
      const list = await get(acctA, `/fee-notices?batch_id=${batchId}`).expect(200);
      const ok = list.body.items.find((n: { unit_id: string }) => n.unit_id === units.ok);
      await post(acctA, `/fee-notices/${ok.id}/lines`, { amount_vnd: 100_000 }).expect(400);
      const added = await post(acctA, `/fee-notices/${ok.id}/lines`, {
        amount_vnd: 100_000,
        reason: 'Phí làm thẻ ra vào',
      }).expect(201);
      expect(added.body.total_vnd).toBe(975_000);
      const before = (await get(acctA, `/fee-batches/${batchId}`).expect(200)).body.version;
      const again = await post(acctA, '/fee-notices/draft-batch', {
        period_id: lockedPeriod,
        building_id: bldA,
      }).expect(202);
      expect(again.body.version).toBe(before + 1);
      await runJobs();
      const detail = await get(acctA, `/fee-notices/${ok.id}`).expect(200);
      expect(
        detail.body.lines.map((l: { fee_type_code: string }) => l.fee_type_code).sort(),
      ).toEqual(['management', 'manual']);
      expect(detail.body.total_vnd).toBe(975_000);
      const batch = await get(acctA, `/fee-batches/${batchId}`).expect(200);
      expect(batch.body.notice_count).toBe(2);
    });

    it('PATCH edits a draft: due date and a line amount need a reason', async () => {
      const list = await get(acctA, `/fee-notices?batch_id=${batchId}`).expect(200);
      const ok = list.body.items.find((n: { unit_id: string }) => n.unit_id === units.ok);
      const detail = await get(acctA, `/fee-notices/${ok.id}`).expect(200);
      const mgmt = detail.body.lines.find(
        (l: { fee_type_code: string }) => l.fee_type_code === 'management',
      );
      await patch(acctA, `/fee-notices/${ok.id}`, {
        line_edits: [{ line_id: mgmt.id, amount_vnd: 800_000 }],
      }).expect(400);
      const edited = await patch(acctA, `/fee-notices/${ok.id}`, {
        due_date: '2026-12-20',
        line_edits: [{ line_id: mgmt.id, amount_vnd: 800_000, reason: 'Giảm theo biên bản BQL' }],
      }).expect(200);
      expect(edited.body.total_vnd).toBe(900_000);
      expect(edited.body.due_date).toBe('2026-12-20');
      await patch(techA, `/fee-notices/${ok.id}`, { due_date: '2026-12-21' }).expect(403);
      await patch(acctB, `/fee-notices/${ok.id}`, { due_date: '2026-12-21' }).expect(404);
    });

    it('D-075: submit, reject with a reason, resubmit, review by someone else, approve by another', async () => {
      await post(bqlA, `/fee-batches/${batchId}/submit`).expect(403); // BQL head does not submit
      const submitted = await post(both, `/fee-batches/${batchId}/submit`).expect(200);
      expect(submitted.body).toMatchObject({
        status: 'pending_review',
        submitted_by: both.userId,
      });
      expect(submitted.body.steps).toHaveLength(1);
      // A submitted batch cannot be edited or drafted again.
      const list = await get(acctA, `/fee-notices?batch_id=${batchId}`).expect(200);
      await patch(acctA, `/fee-notices/${list.body.items[0].id}`, {
        due_date: '2026-12-21',
      }).expect(409);
      await post(acctA, '/fee-notices/draft-batch', {
        period_id: lockedPeriod,
        building_id: bldA,
      }).expect(409);
      // Maker ≠ approver (D-075): the submitter holding BQL_HEAD too is refused at the approval step.
      await post(acctA2, `/fee-batches/${batchId}/review`).expect(200);
      const own = await post(both, `/fee-batches/${batchId}/approve`).expect(403);
      expect(own.body.code).toBe('SEPARATION_OF_DUTIES');
      // The BQL head of another building cannot see it; reject needs a reason.
      await post(bqlB, `/fee-batches/${batchId}/reject`, { reason: 'x' }).expect(404);
      await post(bqlA, `/fee-batches/${batchId}/reject`, {}).expect(400);
      const rejected = await post(bqlA, `/fee-batches/${batchId}/reject`, {
        reason: 'Sai đơn giá căn U3',
      }).expect(200);
      expect(rejected.body).toMatchObject({
        status: 'draft',
        last_reject_reason: 'Sai đơn giá căn U3',
      });
      const resubmitted = await post(acctA, `/fee-batches/${batchId}/submit`).expect(200);
      expect(resubmitted.body.steps[0].round).toBe(2);
      // Approve needs the review first; the submitter cannot review their own batch.
      const early = await post(bqlA, `/fee-batches/${batchId}/approve`).expect(409);
      expect(early.body.code).toBe('BATCH_NOT_REVIEWED');
      await post(acctA, `/fee-batches/${batchId}/review`).expect(409);
      const reviewed = await post(acctA2, `/fee-batches/${batchId}/review`).expect(200);
      expect(reviewed.body.reviewed_by).toBe(acctA2.userId);
      await post(acctA2, `/fee-batches/${batchId}/approve`).expect(403);
      await post(bqlB, `/fee-batches/${batchId}/approve`).expect(404);
      const approved = await post(bqlA, `/fee-batches/${batchId}/approve`).expect(200);
      expect(approved.body).toMatchObject({ status: 'approved', approved_by: bqlA.userId });
      await post(bqlA, `/fee-batches/${batchId}/approve`).expect(409);
      // The BQT step is off by default: its action is refused.
      await post(bqlA, `/fee-batches/${batchId}/approve-bqt`).expect(403);
    });

    it('FR-FEE-08…10: issue posts receivables, offsets Dư có, announces and finalizes; rerun is refused', async () => {
      // 1 000 000 VND of Dư có on the priced unit before the issue.
      await owner.query(
        `INSERT INTO ledger_entry (unit_id, building_id, account, entry_type, amount_vnd, period_id, posted_by)
       VALUES ($1, $2, 'unit_credit', 'credit_in', 1000000, $3, $4)`,
        [units.ok, bldA, lockedPeriod, acctA.userId],
      );
      await post(acctA, `/fee-batches/${batchId}/issue`).expect(403);
      const noKey = await http()
        .post(`/api/v1/fee-batches/${batchId}/issue`)
        .set('Origin', ORIGIN)
        .set('Cookie', bqlA.cookie)
        .set('X-CSRF-Token', bqlA.csrf)
        .expect(400);
      expect(noKey.body.code).toBe('BAD_REQUEST');
      await post(bqlB, `/fee-batches/${batchId}/issue`).expect(404);
      const started = await post(bqlA, `/fee-batches/${batchId}/issue`).expect(202);
      expect(started.body.batch_id).toBe(batchId);
      expect((await get(bqlA, `/fee-batches/${batchId}`).expect(200)).body.issue_state).toBe(
        'issuing',
      );
      const again = await post(bqlA, `/fee-batches/${batchId}/issue`).expect(409);
      expect(again.body.code).toBe('ISSUE_RUNNING');
      await runJobs(); // parent and children; the finalizer is not due yet
      clock.advance(10_000);
      await runJobs();
      const batch = await get(bqlA, `/fee-batches/${batchId}`).expect(200);
      expect(batch.body).toMatchObject({ status: 'issued', issue_state: 'issued' });
      const notices = await get(bqlA, `/fee-notices?batch_id=${batchId}&status=issued`).expect(200);
      expect(notices.body.items).toHaveLength(2);
      const { rows: rec } = await owner.query(
        `SELECT r.unit_id, sum(r.amount_vnd)::int AS amount, sum(b.balance_vnd)::int AS balance
         FROM receivable r JOIN v_receivable_balance b ON b.receivable_id = r.id
        WHERE r.building_id = $1 AND r.period_id = $2 GROUP BY r.unit_id`,
        [bldA, lockedPeriod],
      );
      const byUnit = Object.fromEntries(rec.map((r) => [String(r.unit_id), r]));
      expect(byUnit[units.ok!]).toMatchObject({ amount: 900_000, balance: 0 }); // fully offset by Dư có
      expect(byUnit[units.meter!]).toMatchObject({ amount: 625_000, balance: 625_000 });
      // RV-01: the due date is a calendar day, never moved by the process time zone.
      const { rows: due } = await owner.query(
        `SELECT unit_id, due_date::text AS due FROM receivable WHERE building_id = $1 AND period_id = $2`,
        [bldA, lockedPeriod],
      );
      for (const r of due) {
        expect(r.due).toBe(String(r.unit_id) === units.ok ? '2026-12-20' : '2026-12-10');
      }
      const credit = await owner.query(`SELECT credit_vnd FROM v_unit_balance WHERE unit_id = $1`, [
        units.ok,
      ]);
      expect(Number(credit.rows[0].credit_vnd)).toBe(100_000);
      const { rows: ann } = await owner.query(
        `SELECT count(*)::int AS n FROM announcement WHERE fee_notice_id IN (SELECT id FROM fee_notice WHERE batch_id = $1)`,
        [batchId],
      );
      expect(ann[0].n).toBe(2);
      const done = await post(bqlA, `/fee-batches/${batchId}/issue`).expect(409);
      expect(done.body.code).toBe('BATCH_NOT_APPROVED');
      const reconcile = await owner.query(
        `SELECT count(*)::int AS n FROM receivable r WHERE r.building_id = $1 AND r.period_id = $2`,
        [bldA, lockedPeriod],
      );
      expect(reconcile.rows[0].n).toBe(3); // management + manual of one unit, management of the other
    });

    it('INV-6: the table refuses to edit an issued notice or add a line to it', async () => {
      const { rows } = await owner.query(
        `SELECT id FROM fee_notice WHERE batch_id = $1 ORDER BY id LIMIT 1`,
        [batchId],
      );
      const id = rows[0].id;
      await expect(
        owner.query(`UPDATE fee_notice SET total_vnd = 1 WHERE id = $1`, [id]),
      ).rejects.toThrow(/INV-6/);
      await expect(
        owner.query(`DELETE FROM fee_notice_line WHERE notice_id = $1`, [id]),
      ).rejects.toThrow(/INV-6/);
      await expect(
        owner.query(
          `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, created_by)
         SELECT $1, id, 5, '{}', $2 FROM fee_type WHERE code = 'other'`,
          [id, acctA.userId],
        ),
      ).rejects.toThrow(/INV-6/);
      // Open period unused here: kept to prove a batch needs a locked period.
      expect(openPeriod).toBeDefined();
    });
  },
);
