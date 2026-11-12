import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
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
import { BqtStepFlag } from '../../src/auth/policy';
import { LedgerReconciler, LedgerService } from '../../src/modules/pay';
import { ProjectReader } from '../../src/modules/res';
import { ApprovalSettingsPort, Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S08-5: financial close of a period (FR-PAY-18, BR-505, O-01, SC-107), the reconciliation report, and posting
// after the close (FR-PAY-14/15, DEMO-06) against a real PostgreSQL, through the HTTP API. Each test builds its own
// project ("world": two buildings, periods 2026-10/11/12), so a close never leaks into another test. After every test
// the ledger invariants hold for every unit touched.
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
const PASSWORD = ['mat-khau', 'dong-so', '12345'].join('-');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

interface World {
  project: string;
  bldA: string;
  bldB: string;
  p10: string; // 2026-10, ended (cutoff 2026-10-25)
  p11?: string; // 2026-11, current (clock 2026-11-06)
  p12?: string;
}

describe.skipIf(!hasDb)(
  'PAY: financial close of a period (T08-S08-5)',
  { timeout: 120_000 },
  () => {
    const clock = new FixedClock(new Date('2026-11-06T03:00:00Z'));
    const tag = randomUUID().slice(0, 6);
    const settings = { separation: true, bqt: false };
    const projectOf = new Map<string, string>();
    let pool: Pool;
    let owner: Pool;
    let db: Kysely<DB>;
    let app: INestApplication;
    let tx: TxRunner;
    let ledger: LedgerService;
    let recon: LedgerReconciler;
    let user: string;
    let acct: Session; // ACCOUNTANT, global
    let bql: Session; // BQL_HEAD, global (closes)
    let bql2: Session; // BQL_HEAD, global (approves adjustments: maker ≠ checker)
    let bqlBuilding: Session; // BQL_HEAD of one building only
    let tech: Session;
    const fee: Record<string, string> = {};
    const touched = new Set<string>();
    let seq = 0;

    const http = () => request(app.getHttpServer());
    const post = (
      s: Session,
      url: string,
      body: object = {},
      key: string | null = randomUUID(),
    ) => {
      const r = http()
        .post(`/api/v1${url}`)
        .set('Origin', ORIGIN)
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf);
      if (key !== null) r.set('Idempotency-Key', key);
      return r.send(body);
    };

    async function newSession(roles: string[], building: string | null): Promise<Session> {
      const loginId = `Test.${randomUUID().slice(0, 12)}`;
      const u = await db
        .insertInto('user_account')
        .values({
          person_id: await insertPerson(pool),
          login_id: loginId,
          password_hash: await hashPassword(PASSWORD),
          password_changed_at: new Date('2026-01-01T00:00:00Z'),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      for (const role of roles) {
        await db
          .insertInto('role_assignment')
          .values({
            user_id: u.id,
            role_code: role,
            scope: building === null ? 'global' : 'building',
            building_id: building,
            unit_id: null,
            valid_from: new Date('2026-01-01T00:00:00Z'),
            granted_by: u.id,
          })
          .execute();
      }
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ login_id: loginId, password: PASSWORD })
        .expect(200);
      const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
      return {
        userId: String(u.id),
        cookie: set.map((c) => c.split(';')[0]).join('; '),
        csrf: String(res.body.csrf_token),
      };
    }

    /** A project with two buildings and periods 2026-10 (+ 2026-11, 2026-12 unless `next` is false). */
    async function world(next = true): Promise<World> {
      const project = String(
        (await owner.query(`INSERT INTO project (name) VALUES ('Dự án đóng sổ') RETURNING id`))
          .rows[0].id,
      );
      const mk = async (code: string) =>
        String(
          (
            await owner.query(
              `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
              [project, `${code}${tag}${seq++}`],
            )
          ).rows[0].id,
        );
      const bldA = await mk('A');
      const bldB = await mk('B');
      projectOf.set(bldA, project);
      projectOf.set(bldB, project);
      const mkPeriod = async (code: string, cutoff: string, start: string) =>
        String(
          (
            await owner.query(
              `INSERT INTO billing_period (project_id, code, cutoff_date, period_start)
             VALUES ($1, $2, $3, $4) RETURNING id`,
              [project, code, cutoff, start],
            )
          ).rows[0].id,
        );
      const w: World = {
        project,
        bldA,
        bldB,
        p10: await mkPeriod('2026-10', '2026-10-25', '2026-09-26'),
      };
      if (next) {
        w.p11 = await mkPeriod('2026-11', '2026-11-25', '2026-10-26');
        w.p12 = await mkPeriod('2026-12', '2026-12-25', '2026-11-26');
      }
      return w;
    }

    const newUnit = async (building: string): Promise<string> => {
      const id = String(
        (
          await owner.query(
            `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
            [building, `C${tag}${seq++}`],
          )
        ).rows[0].id,
      );
      touched.add(id);
      return id;
    };

    /** An issued notice of `periodId` with one receivable per amount, booked through the S06-1 ledger gate. */
    const issuedNotice = async (w: World, unitId: string, amounts: number[], periodId = w.p10) => {
      const notice = String(
        (
          await owner.query(
            `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by, due_date)
           VALUES ($1, $2, $3, $4, '2026-10-30') RETURNING id`,
            [unitId, w.bldA, periodId, user],
          )
        ).rows[0].id,
      );
      const receivables: string[] = [];
      for (const amount of amounts) {
        const line = String(
          (
            await owner.query(
              `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, created_by)
             VALUES ($1, $2, $3, '{}', $4) RETURNING id`,
              [notice, fee.management, amount, user],
            )
          ).rows[0].id,
        );
        const posted = await tx.run((t) =>
          ledger.postReceivable(t, {
            unitId,
            buildingId: w.bldA,
            periodId,
            feeTypeId: fee.management!,
            noticeLineId: line,
            amountVnd: amount,
            dueDate: '2026-10-30',
            postedBy: user,
          }),
        );
        receivables.push(posted.receivableId);
      }
      await owner.query(
        `UPDATE fee_notice SET status = 'issued', issued_at = now(), issued_by = $2 WHERE id = $1`,
        [notice, user],
      );
      return { notice, receivables };
    };

    async function file(s: Session, building: string | null): Promise<string> {
      const { rows } = await owner.query(
        `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
       VALUES ($1, $2, $3, 'application/pdf', 10, 'evidence', $4) RETURNING id`,
        [building, `k-${randomUUID()}`, '0'.repeat(64), s.userId],
      );
      return String(rows[0].id);
    }

    const reconcile = async (periodId: string, s = acct) =>
      post(s, `/billing-periods/${periodId}/reconciliation`, { file_id: await file(s, null) });
    const close = (periodId: string, s = bql, key: string | null = randomUUID()) =>
      post(s, `/billing-periods/${periodId}/close`, {}, key);
    /** Report + close, both expected to succeed. */
    const reconcileAndClose = async (periodId: string) => {
      const r = await reconcile(periodId);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const c = await close(periodId);
      expect(c.status, JSON.stringify(c.body)).toBe(200);
      return c.body;
    };

    const pay = (unitId: string, amount: number, received = '2026-11-06') =>
      post(acct, '/payments', {
        method: 'cash',
        received_date: received,
        reference_no: `DS-${tag}-${seq++}`,
        unit_id: unitId,
        amount_vnd: amount,
      });
    const unidentified = async (w: World, amount: number, received: string) => {
      const r = await post(acct, '/payments', {
        method: 'bank_transfer',
        received_date: received,
        reference_no: `CK-${tag}-${seq++}`,
        building_id: w.bldA,
        amount_vnd: amount,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return String(r.body.id);
    };
    const requestAdjust = async (notice: string, receivable: string, amount: number) => {
      const r = await post(acct, '/adjustments', {
        kind: 'adjust_notice',
        target_notice_id: notice,
        target_receivable_id: receivable,
        amount_vnd: amount,
        reason: 'Sai đơn giá quản lý',
        evidence_file_id: await file(acct, null),
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return String(r.body.id);
    };
    const approve = (id: string, s = bql2) => post(s, `/adjustments/${id}/approve`);

    const balance = async (unitId: string) =>
      Number(
        (
          await owner.query(
            `SELECT receivable_vnd::int AS r FROM v_unit_balance WHERE unit_id = $1`,
            [unitId],
          )
        ).rows[0]?.r ?? 0,
      );
    const linePeriods = async (txnId: string) =>
      (
        await owner.query(
          `SELECT DISTINCT period_id::text AS p FROM ledger_entry WHERE txn_id = $1`,
          [txnId],
        )
      ).rows.map((r) => r.p as string);
    const periodLines = async (periodId: string) =>
      Number(
        (
          await owner.query(`SELECT count(*)::int AS n FROM ledger_entry WHERE period_id = $1`, [
            periodId,
          ])
        ).rows[0].n,
      );

    beforeAll(async () => {
      pool = new Pool({ connectionString: appUrl });
      owner = new Pool({ connectionString: ownerUrl });
      db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
      for (const r of (await owner.query(`SELECT id, code FROM fee_type`)).rows)
        fee[r.code] = String(r.id);
      const moduleRef = await Test.createTestingModule({
        imports: [
          AppModule.forRoot({
            databaseUrl: appUrl!,
            logStream: new Writable({
              write: (c, _e, done) => {
                if (process.env.PAY_DEBUG) process.stderr.write(c);
                done();
              },
            }),
            auth: CONFIG,
          }),
        ],
      })
        .overrideProvider(Clock)
        .useValue(clock)
        .overrideProvider(ProjectReader)
        .useValue({
          onlyProject: async () => [...projectOf.values()].at(-1),
          projectOfBuilding: async (_t: unknown, b: string) => projectOf.get(String(b)),
          buildingsOf: async (_t: unknown, p: string) =>
            [...projectOf].filter(([, proj]) => proj === String(p)).map(([b]) => b),
        })
        .overrideProvider(ApprovalSettingsPort)
        .useValue({
          separationOfDuties: () => Promise.resolve(settings.separation),
          bqtStepEnabled: () => Promise.resolve(settings.bqt),
        })
        .overrideProvider(BqtStepFlag)
        .useValue({ enabled: () => settings.bqt })
        .compile();
      app = moduleRef.createNestApplication({ bufferLogs: true });
      configureApp(app);
      await app.init();
      tx = app.get(TxRunner, { strict: false });
      ledger = app.get(LedgerService, { strict: false });
      recon = app.get(LedgerReconciler, { strict: false });
      const w = await world(false);
      acct = await newSession(['ACCOUNTANT'], null);
      bql = await newSession(['BQL_HEAD'], null);
      bql2 = await newSession(['BQL_HEAD'], null);
      bqlBuilding = await newSession(['BQL_HEAD'], w.bldA);
      tech = await newSession(['TECH'], null);
      user = acct.userId;
    });
    afterAll(async () => {
      await app?.close();
      await pool?.end();
      await owner?.end();
    });
    // DoD S08: the ledger invariants hold after every test for every unit touched.
    afterEach(async () => {
      settings.separation = true;
      settings.bqt = false;
      if (touched.size === 0) return;
      expect(await tx.run((t) => recon.check(t, [...touched]))).toEqual([]);
    });

    // ------------------------------------------------------------------ checklist (FR-PAY-18)

    it('refuses without a reconciliation report, then closes once it is attached', async () => {
      const w = await world();
      const r = await close(w.p10);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('CLOSE_RECONCILIATION_MISSING');
      const rec = await reconcile(w.p10);
      expect(rec.status, JSON.stringify(rec.body)).toBe(200);
      expect(rec.body).toMatchObject({
        id: w.p10,
        code: '2026-10',
        financial_closed_at: null,
        checklist: {
          notices_issued: true,
          no_pending_adjustments: true,
          unidentified_reviewed: true,
          reconciliation_attached: true,
        },
      });
      const ok = await close(w.p10);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.financial_closed_by).toBe(bql.userId);
      expect(ok.body.financial_closed_at).not.toBeNull();
      const row = await owner.query(
        `SELECT financial_closed_by::text AS by, reconciliation_file_id::text AS f FROM billing_period WHERE id = $1`,
        [w.p10],
      );
      expect(row.rows[0]).toMatchObject({ by: bql.userId, f: rec.body.reconciliation_file_id });
      const audit = await owner.query(
        `SELECT count(*)::int AS n FROM audit_log WHERE action = 'billing_period.close' AND object_id = $1`,
        [w.p10],
      );
      expect(audit.rows[0].n).toBe(1);
      // A closed period keeps its report.
      const again = await reconcile(w.p10);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('PERIOD_CLOSED');
    });

    it('refuses while a notice of the period is not issued (item 1)', async () => {
      const w = await world();
      const u = await newUnit(w.bldA);
      const draft = String(
        (
          await owner.query(
            `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by) VALUES ($1, $2, $3, $4) RETURNING id`,
            [u, w.bldA, w.p10, user],
          )
        ).rows[0].id,
      );
      expect((await reconcile(w.p10)).status).toBe(200);
      const r = await close(w.p10);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('CLOSE_NOTICES_NOT_ISSUED');
      await owner.query(`UPDATE fee_notice SET status = 'cancelled' WHERE id = $1`, [draft]);
      expect((await close(w.p10)).status).toBe(200);
    });

    it('refuses while an adjustment that books into the period is pending (item 2); a refund for the next period does not block', async () => {
      const w = await world();
      const u = await newUnit(w.bldA);
      const { notice, receivables } = await issuedNotice(w, u, [100_000]);
      const adj = await requestAdjust(notice, receivables[0]!, -20_000);
      // A refund books in the earliest open period from today's (2026-11): not this one.
      const v = await newUnit(w.bldA);
      expect((await pay(v, 30_000)).status).toBe(201);
      const refund = await post(acct, `/units/${v}/refund-requests`, {
        amount_vnd: 10_000,
        reason: 'Cư dân xin hoàn Dư có',
        evidence_file_id: await file(acct, w.bldA),
      });
      expect(refund.status, JSON.stringify(refund.body)).toBe(201);
      expect((await reconcile(w.p10)).status).toBe(200);
      const r = await close(w.p10);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('CLOSE_ADJUSTMENTS_PENDING');
      expect(r.body.detail).toContain('CLOSE_ADJUSTMENTS_PENDING (1)');
      const ok = await approve(adj);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.booking_period_id).toBe(w.p10);
      expect((await close(w.p10)).status).toBe(200);
    });

    it('refuses while the unidentified queue up to the cutoff is not reviewed (item 3)', async () => {
      const w = await world();
      const u = await newUnit(w.bldA);
      const before = await unidentified(w, 50_000, '2026-10-20');
      await unidentified(w, 70_000, '2026-11-02'); // after the cutoff: next period's queue
      expect((await reconcile(w.p10)).status).toBe(200);
      const r = await close(w.p10);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('CLOSE_UNIDENTIFIED_PENDING');
      const assigned = await post(acct, `/payments/${before}/assign`, {
        unit_id: u,
        reason: 'Khớp nội dung chuyển khoản',
        evidence_file_id: await file(acct, w.bldA),
      });
      expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
      expect((await close(w.p10)).status).toBe(200);
    });

    it('reports every failed item in the detail, the first one as the code', async () => {
      const w = await world();
      const u = await newUnit(w.bldA);
      await owner.query(
        `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by) VALUES ($1, $2, $3, $4)`,
        [u, w.bldA, w.p10, user],
      );
      await unidentified(w, 10_000, '2026-10-01');
      const r = await close(w.p10);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('CLOSE_NOTICES_NOT_ISSUED');
      for (const code of [
        'CLOSE_NOTICES_NOT_ISSUED',
        'CLOSE_UNIDENTIFIED_PENDING',
        'CLOSE_RECONCILIATION_MISSING',
      ]) {
        expect(r.body.detail).toContain(code);
      }
      expect(r.body.detail).not.toContain('CLOSE_ADJUSTMENTS_PENDING');
    });

    it('closes in order, only after the cutoff, and only once', async () => {
      const w = await world();
      expect((await reconcile(w.p11!)).status).toBe(200);
      const early = await close(w.p11!);
      expect(early.status).toBe(409);
      expect(early.body.code).toBe('PERIOD_NOT_ENDED');
      // An earlier period still open: periods close in order.
      await owner.query(
        `INSERT INTO billing_period (project_id, code, cutoff_date, period_start)
       VALUES ($1, '2026-09', '2026-09-25', '2026-08-26')`,
        [w.project],
      );
      expect((await reconcile(w.p10)).status).toBe(200);
      const order = await close(w.p10);
      expect(order.status).toBe(409);
      expect(order.body.code).toBe('PERIOD_CLOSE_ORDER');
      expect(order.body.detail).toContain('2026-09');
      await owner.query(
        `UPDATE billing_period SET financial_closed_at = now(), financial_closed_by = $2
        WHERE project_id = $1 AND code = '2026-09'`,
        [w.project, bql.userId],
      );
      const key = randomUUID();
      const first = await close(w.p10, bql, key);
      expect(first.status).toBe(200);
      const replay = await close(w.p10, bql, key);
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(first.body);
      const twice = await close(w.p10);
      expect(twice.status).toBe(409);
      expect(twice.body.code).toBe('PERIOD_ALREADY_CLOSED');
    });

    it('only a project-wide BQL head closes; only the accountant prepares the report', async () => {
      const w = await world();
      expect((await reconcile(w.p10, tech)).status).toBe(403);
      expect((await reconcile(w.p10, bql)).status).toBe(403);
      expect((await reconcile(w.p10)).status).toBe(200);
      expect((await close(w.p10, acct)).status).toBe(403);
      expect((await close(w.p10, bqlBuilding)).status).toBe(403);
      expect((await close('999999999')).status).toBe(404);
      expect((await close(w.p10, bql, null)).status).toBe(400);
      expect((await http().post(`/api/v1/billing-periods/${w.p10}/close`).send({})).status).toBe(
        401,
      );
      // Someone else's file is not a report.
      const stranger = await post(acct, `/billing-periods/${w.p10}/reconciliation`, {
        file_id: await file(tech, null),
      });
      expect(stranger.status).toBe(404);
    });

    // ------------------------------------------------------------------ open debt, posting after the close (FR-PAY-14)

    it('closes with debt still open; the debt stays open and is still collected, booked in the next period', async () => {
      const w = await world();
      const u = await newUnit(w.bldA);
      await issuedNotice(w, u, [100_000]);
      const closed = await reconcileAndClose(w.p10);
      expect(closed.open_receivable_vnd).toBe(100_000);
      expect(closed.totals).toContainEqual({
        entry_type: 'charge',
        account: 'receivable',
        amount_vnd: 100_000,
        lines: 1,
      });
      expect(await balance(u)).toBe(100_000);
      const r = await pay(u, 100_000);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(await linePeriods(String(r.body.id))).toEqual([w.p11]);
      expect(await balance(u)).toBe(0);
      // The database refuses any line in the closed period, whatever the path.
      const direct = await tx
        .run((t) =>
          ledger.postReceivable(t, {
            unitId: u,
            buildingId: w.bldA,
            periodId: w.p10,
            feeTypeId: fee.management!,
            noticeLineId: '0',
            amountVnd: 1,
            dueDate: '2026-10-30',
            postedBy: user,
          }),
        )
        .then(
          () => undefined,
          (e: { code?: string }) => e.code,
        );
      expect(direct).toBe('23514'); // pay_period_closed
    });

    it('DEMO-06: adjustment and payment after the close book in the earliest open period', async () => {
      const w = await world();
      const u = await newUnit(w.bldA);
      const { notice, receivables } = await issuedNotice(w, u, [200_000, 50_000]);
      const part = await pay(u, 80_000);
      expect(part.status).toBe(201);
      await reconcileAndClose(w.p10);
      const frozen = await periodLines(w.p10);
      // A pricing error found after the close: the correction books in 2026-11 (FR-PAY-14), the notice stays.
      const adj = await requestAdjust(notice, receivables[0]!, -30_000);
      const ok = await approve(adj);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.booking_period_id).toBe(w.p11);
      expect(await balance(u)).toBe(250_000 - 80_000 - 30_000);
      const rest = await pay(u, 140_000);
      expect(rest.status).toBe(201);
      expect(await linePeriods(String(rest.body.id))).toEqual([w.p11]);
      expect(await balance(u)).toBe(0);
      expect(await periodLines(w.p10)).toBe(frozen);
    });

    // ------------------------------------------------------------------ concurrency (period lock, data-model §6)

    it('close ∥ payments into the period: nothing lands in the closed period', async () => {
      // Only 2026-10 exists: it is today's booking period although its cutoff has passed.
      const w = await world(false);
      const u = await newUnit(w.bldA);
      await issuedNotice(w, u, [500_000]);
      expect((await reconcile(w.p10)).status).toBe(200);
      const results = await Promise.all([
        pay(u, 10_000),
        close(w.p10),
        pay(u, 10_000),
        pay(u, 10_000),
      ]);
      const closeRes = results[1]!;
      expect(closeRes.status, JSON.stringify(closeRes.body)).toBe(200);
      const closedAt = new Date(closeRes.body.financial_closed_at as string);
      const payments = [results[0]!, results[2]!, results[3]!];
      for (const p of payments) {
        expect([201, 409]).toContain(p.status);
        if (p.status === 409) expect(p.body.code).toBe('PERIOD_CLOSED');
      }
      const booked = payments.filter((p) => p.status === 201).length;
      expect(await balance(u)).toBe(500_000 - 10_000 * booked);
      // Every line in the period was committed by a transaction that held the period lock before the close.
      const { rows } = await owner.query(
        `SELECT count(*)::int AS n FROM ledger_entry WHERE period_id = $1 AND entry_type = 'allocation'`,
        [w.p10],
      );
      expect(rows[0].n).toBe(booked);
      expect(closedAt.getTime()).toBeGreaterThan(0);
      const after = await pay(u, 10_000);
      expect(after.status).toBe(409);
      expect(after.body.code).toBe('PERIOD_CLOSED');
    });

    it('close ∥ approving an adjustment of the period: either the close waits for it or refuses it', async () => {
      const w = await world();
      const u = await newUnit(w.bldA);
      const { notice, receivables } = await issuedNotice(w, u, [100_000]);
      const adj = await requestAdjust(notice, receivables[0]!, -10_000);
      expect((await reconcile(w.p10)).status).toBe(200);
      const [c, a] = await Promise.all([close(w.p10), approve(adj)]);
      expect(a.status, JSON.stringify(a.body)).toBe(200);
      if (c.status === 200) {
        // The approval committed first, in the still-open period.
        expect(a.body.booking_period_id).toBe(w.p10);
      } else {
        expect(c.body.code).toBe('CLOSE_ADJUSTMENTS_PENDING');
        expect(a.body.booking_period_id).toBe(w.p10);
        expect((await close(w.p10)).status).toBe(200);
      }
      const closedAt = (
        await owner.query(`SELECT financial_closed_at FROM billing_period WHERE id = $1`, [w.p10])
      ).rows[0].financial_closed_at;
      expect(closedAt).not.toBeNull();
      expect(await balance(u)).toBe(90_000);
    });

    it('close ∥ payments when the next period is open: late payments move to it', async () => {
      const w = await world(false);
      // 2026-11 opens later in the month (no gap rule in the database): today is still in 2026-10.
      const p11 = String(
        (
          await owner.query(
            `INSERT INTO billing_period (project_id, code, cutoff_date, period_start)
           VALUES ($1, '2026-11', '2026-11-25', '2026-11-10') RETURNING id`,
            [w.project],
          )
        ).rows[0].id,
      );
      const u = await newUnit(w.bldA);
      await issuedNotice(w, u, [300_000]);
      expect((await reconcile(w.p10)).status).toBe(200);
      const results = await Promise.all([pay(u, 20_000), close(w.p10), pay(u, 20_000)]);
      expect(results[1]!.status).toBe(200);
      for (const p of [results[0]!, results[2]!]) {
        expect(p.status, JSON.stringify(p.body)).toBe(201);
        expect([[w.p10], [p11]]).toContainEqual(await linePeriods(String(p.body.id)));
      }
      const after = await pay(u, 20_000);
      expect(after.status).toBe(201);
      expect(await linePeriods(String(after.body.id))).toEqual([p11]);
      expect(await balance(u)).toBe(240_000);
    });
  },
);
