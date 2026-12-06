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
import {
  GATEWAY_CONFIG,
  type GatewayConfig,
  GatewayService,
  LedgerService,
} from '../../src/modules/pay';
import { ProjectReader } from '../../src/modules/res';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// P0-5 (D-171): a resident reports a bank transfer with proof; the accountant/treasurer of the building confirms
// it (a normal receipt through PaymentService.record, FR-PAY-02) or rejects it with a reason. Real PostgreSQL,
// through the HTTP API.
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
const START = new Date('2026-11-06T03:00:00Z');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)(
  'P0-5: resident transfer reports and the confirmation queue',
  { timeout: 120_000 },
  () => {
    const clock = new FixedClock(START);
    const tag = randomUUID().slice(0, 6);
    const gatewayConfig: GatewayConfig = {
      provider: 'mock',
      bankBin: '970422',
      bankAccount: '1234567890',
      accountName: 'SMART APARTMENT TEST',
      bankName: 'Ngân hàng thử',
      webhookApiKey: '',
      webhookHmacSecret: '',
      codePrefix: 'SA',
      intentTtlMs: 72 * 60 * MINUTE,
      liveCapVnd: 50_000,
    };
    let pool: Pool;
    let owner: Pool;
    let db: Kysely<DB>;
    let app: INestApplication;
    let tx: TxRunner;
    let ledger: LedgerService;
    let project: string;
    let bldA: string;
    let bldB: string;
    let period: string;
    let user: string;
    let acctA: Session;
    let treasA: Session;
    let acctB: Session;
    const fee: Record<string, string> = {};
    let seq = 0;

    const http = () => request(app.getHttpServer());
    const post = (s: Session, url: string, body: object, key: string = randomUUID()) =>
      http()
        .post(`/api/v1${url}`)
        .set('Origin', ORIGIN)
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf)
        .set('Idempotency-Key', key)
        .send(body);
    const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);

    const login = async (loginId: string, userId: string): Promise<Session> => {
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ login_id: loginId, password: PASSWORD })
        .expect(200);
      const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
      return {
        userId,
        cookie: set.map((c) => c.split(';')[0]).join('; '),
        csrf: String(res.body.csrf_token),
      };
    };
    async function account(
      role: string,
      scope: 'global' | 'building' | 'unit',
      building: string | null,
      unit: string | null = null,
    ): Promise<{ session: Session; person: string }> {
      const person = await insertPerson(pool, 'Claim', user ?? null);
      const loginId = `Test.${randomUUID().slice(0, 12)}`;
      const u = await db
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
          user_id: u.id,
          role_code: role,
          scope,
          building_id: building,
          unit_id: unit,
          valid_from: new Date('2026-01-01T00:00:00Z'),
          granted_by: u.id,
        })
        .execute();
      return { session: await login(loginId, String(u.id)), person };
    }
    async function resident(unit: string, building = bldA): Promise<Session> {
      const { session, person } = await account('RESIDENT', 'unit', building, unit);
      await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, approved_by, approved_at, created_by)
       VALUES ($1, $2, $3, 'tenant', 'active', '2026-01-01', $4, now(), $5)`,
        [person, unit, building, user, session.userId],
      );
      return session;
    }
    const newUnit = async (building = bldA): Promise<string> =>
      String(
        (
          await owner.query(
            `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
            [building, `C${tag}${seq++}`],
          )
        ).rows[0].id,
      );
    const owe = async (unitId: string, amount: number, building = bldA) => {
      const notice = String(
        (
          await owner.query(
            `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by)
           VALUES ($1, $2, $3, $4) RETURNING id`,
            [unitId, building, period, user],
          )
        ).rows[0].id,
      );
      const line = String(
        (
          await owner.query(
            `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, created_by)
           VALUES ($1, $2, 1, '{}', $3) RETURNING id`,
            [notice, fee.water, user],
          )
        ).rows[0].id,
      );
      await tx.run((t) =>
        ledger.postReceivable(t, {
          unitId,
          buildingId: building,
          periodId: period,
          feeTypeId: fee.water!,
          noticeLineId: line,
          amountVnd: amount,
          dueDate: '2026-11-15',
          postedBy: user,
        }),
      );
    };
    const openDebt = async (unitId: string) =>
      Number(
        (
          await owner.query(
            `SELECT COALESCE(SUM(balance_vnd), 0)::int AS n FROM v_receivable_balance
            WHERE unit_id = $1 AND balance_vnd > 0`,
            [unitId],
          )
        ).rows[0].n,
      );
    /** An `evidence` upload of the resident (no building: residents cannot name one). */
    const evidence = async (s: Session): Promise<string> =>
      String(
        (
          await owner.query(
            `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
           VALUES (NULL, $1, $2, 'image/png', 10, 'evidence', $3) RETURNING id`,
            [`k-${randomUUID()}`, '0'.repeat(64), s.userId],
          )
        ).rows[0].id,
      );
    const setup = async (amount = 800_000) => {
      const unit = await newUnit();
      await owe(unit, amount);
      const res = await resident(unit);
      return { unit, res };
    };
    const report = async (
      s: Session,
      unit: string,
      over: Record<string, unknown> = {},
    ): Promise<request.Response> =>
      post(s, `/units/${unit}/payment-claims`, {
        amount_vnd: 800_000,
        transferred_on: '2026-11-05',
        bank_reference: `FT${randomUUID().slice(0, 8)}`,
        evidence_file_id: await evidence(s),
        ...over,
      });

    const reportOk = async (s: Session, unit: string, over: Record<string, unknown> = {}) => {
      const r = await report(s, unit, over);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r;
    };

    beforeAll(async () => {
      pool = new Pool({ connectionString: appUrl });
      owner = new Pool({ connectionString: ownerUrl });
      db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
      project = String(
        (await owner.query(`INSERT INTO project (name) VALUES ('Dự án báo CK') RETURNING id`))
          .rows[0].id,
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
      bldA = await mk('K');
      bldB = await mk('L');
      period = String(
        (
          await owner.query(
            `INSERT INTO billing_period (project_id, code, cutoff_date, period_start)
           VALUES ($1, '2026-11', '2026-11-25', '2026-10-26') RETURNING id`,
            [project],
          )
        ).rows[0].id,
      );
      for (const r of (await owner.query(`SELECT id, code FROM fee_type`)).rows)
        fee[r.code] = String(r.id);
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
        .useValue({ onlyProject: async () => project, projectOfBuilding: async () => project })
        .overrideProvider(GATEWAY_CONFIG)
        .useValue(gatewayConfig)
        .compile();
      app = moduleRef.createNestApplication({ bufferLogs: true, rawBody: true });
      configureApp(app);
      await app.init();
      tx = app.get(TxRunner, { strict: false });
      ledger = app.get(LedgerService, { strict: false });
      acctA = (await account('ACCOUNTANT', 'building', bldA)).session;
      user = acctA.userId;
      treasA = (await account('TREASURER', 'building', bldA)).session;
      acctB = (await account('ACCOUNTANT', 'building', bldB)).session;
    });

    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      await owner?.end();
    });

    it('a resident reports a transfer with proof; nothing is booked yet', async () => {
      const { unit, res } = await setup();
      const r = await reportOk(res, unit);
      expect(r.body).toMatchObject({ status: 'submitted', amount_vnd: 800_000, unit_id: unit });
      expect(await openDebt(unit)).toBe(800_000);
      const mine = await get(res, `/units/${unit}/payment-claims`).expect(200);
      expect(mine.body.items.map((c: { id: string }) => c.id)).toContain(r.body.id);
      expect(mine.body.submitted_total).toBe(1);
    });

    it('validates the report: future date, foreign proof, another unit', async () => {
      const { unit, res } = await setup();
      expect((await report(res, unit, { transferred_on: '2026-11-07' })).status).toBe(422);
      expect((await report(res, unit, { transferred_on: '2026-07-01' })).status).toBe(422);
      // Someone else's upload cannot be attached.
      const other = await setup();
      const foreign = await evidence(other.res);
      expect((await report(res, unit, { evidence_file_id: foreign })).status).toBe(404);
      // A resident cannot report for a unit they do not live in.
      expect((await report(res, other.unit)).status).toBe(404);
      expect((await get(res, `/units/${other.unit}/payment-claims`)).status).toBe(404);
    });

    it('staff of the building see the queue and the proof; another building does not', async () => {
      const { unit, res } = await setup();
      const c = (await reportOk(res, unit)).body;
      const list = await get(acctA, '/payment-claims').expect(200);
      expect(list.body.items.map((i: { id: string }) => i.id)).toContain(c.id);
      expect(list.body.submitted_total).toBeGreaterThanOrEqual(1);
      const byCode = await get(
        acctA,
        `/payment-claims?unit_code=${list.body.items[0].unit_code}`,
      ).expect(200);
      expect(byCode.body.items.length).toBeGreaterThanOrEqual(1);
      const other = await get(acctB, '/payment-claims').expect(200);
      expect(other.body.items.map((i: { id: string }) => i.id)).not.toContain(c.id);
      await get(acctB, `/payment-claims/${c.id}`).expect(404);
      await post(acctB, `/payment-claims/${c.id}/confirm`, {}).expect(404);
      await post(acctB, `/payment-claims/${c.id}/reject`, { reason: 'x' }).expect(404);
      // The resident cannot use the staff queue.
      expect((await get(res, '/payment-claims')).status).toBe(403);
      // The proof: the household and the building's accountant; not another building (no stored bytes: not 404).
      expect((await get(acctA, `/files/${c.evidence_file_id}`)).status).not.toBe(404);
      expect((await get(res, `/files/${c.evidence_file_id}`)).status).not.toBe(404);
      await get(acctB, `/files/${c.evidence_file_id}`).expect(404);
    });

    it('confirming books one receipt through the ledger and closes the report once', async () => {
      const { unit, res } = await setup();
      const c = (await reportOk(res, unit)).body;
      const key = randomUUID();
      const ok = await post(
        acctA,
        `/payment-claims/${c.id}/confirm`,
        { note: 'khớp sao kê' },
        key,
      ).expect(200);
      expect(ok.body).toMatchObject({ status: 'confirmed', receipt_amount_vnd: 800_000 });
      expect(ok.body.receipt_no).toMatch(/^BN-/);
      expect(await openDebt(unit)).toBe(0);
      const txns = (
        await owner.query(
          `SELECT method, amount_vnd::int AS amount, recorded_by::text AS by FROM payment_txn WHERE unit_id = $1`,
          [unit],
        )
      ).rows;
      expect(txns).toEqual([{ method: 'bank_transfer', amount: 800_000, by: acctA.userId }]);
      // A retry with the same key replays; a new key finds the report closed.
      await post(acctA, `/payment-claims/${c.id}/confirm`, { note: 'khớp sao kê' }, key).expect(
        200,
      );
      const again = await post(treasA, `/payment-claims/${c.id}/confirm`, {});
      expect(again.status).toBe(409);
      expect(
        (await owner.query(`SELECT count(*)::int AS n FROM payment_txn WHERE unit_id = $1`, [unit]))
          .rows[0].n,
      ).toBe(1);
      const audit = await owner.query(
        `SELECT action FROM audit_log WHERE object_type = 'payment_claim' AND object_id = $1 ORDER BY id`,
        [c.id],
      );
      expect(audit.rows.map((r) => r.action)).toEqual([
        'payment_claim.submit',
        'payment_claim.confirm',
      ]);
      const mine = await get(res, `/units/${unit}/payment-claims`).expect(200);
      expect(mine.body.items[0]).toMatchObject({
        id: c.id,
        status: 'confirmed',
        receipt_no: ok.body.receipt_no,
      });
    });

    it('the treasurer may confirm a smaller amount actually received', async () => {
      const { unit, res } = await setup();
      const c = (await reportOk(res, unit)).body;
      // A changed amount needs the reason (review item 4).
      const bare = await post(treasA, `/payment-claims/${c.id}/confirm`, { amount_vnd: 500_000 });
      expect(bare.status).toBe(422);
      expect(bare.body.code).toBe('NOTE_REQUIRED');
      const ok = await post(treasA, `/payment-claims/${c.id}/confirm`, {
        amount_vnd: 500_000,
        note: 'sao kê chỉ có 500.000',
      }).expect(200);
      expect(ok.body.receipt_amount_vnd).toBe(500_000);
      expect(await openDebt(unit)).toBe(300_000);
    });

    it('rejecting needs a reason, books nothing, and the resident may report again', async () => {
      const { unit, res } = await setup();
      const c = (await reportOk(res, unit)).body;
      expect((await post(acctA, `/payment-claims/${c.id}/reject`, { reason: '   ' })).status).toBe(
        422,
      );
      const r = await post(acctA, `/payment-claims/${c.id}/reject`, {
        reason: 'Không thấy giao dịch trong sao kê',
      }).expect(200);
      expect(r.body).toMatchObject({
        status: 'rejected',
        decision_note: 'Không thấy giao dịch trong sao kê',
      });
      expect(await openDebt(unit)).toBe(800_000);
      expect((await post(acctA, `/payment-claims/${c.id}/confirm`, {})).status).toBe(409);
      await reportOk(res, unit);
      const rejected = await get(acctA, '/payment-claims?status=rejected').expect(200);
      expect(rejected.body.items.map((i: { id: string }) => i.id)).toContain(c.id);
    });

    it('a report on a QR code settles that code: a second report waits, confirm marks it paid', async () => {
      const { unit, res } = await setup();
      const intent = (
        await post(res, `/units/${unit}/payment-intents`, { period_id: period }).expect(200)
      ).body;
      const c = (await reportOk(res, unit, { intent_id: intent.id })).body;
      expect(c.intent_code).toBe(intent.code);
      const shown = await get(res, `/payment-intents/${intent.id}`).expect(200);
      expect(shown.body.status).toBe('awaiting_confirmation');
      expect((await report(res, unit, { intent_id: intent.id })).status).toBe(409);
      await post(acctA, `/payment-claims/${c.id}/confirm`, {}).expect(200);
      const row = (
        await owner.query(
          `SELECT status, paid_txn_id::text AS txn FROM payment_intent WHERE id = $1`,
          [intent.id],
        )
      ).rows[0];
      expect(row.status).toBe('paid');
      expect(row.txn).not.toBeNull();
      expect((await report(res, unit, { intent_id: intent.id })).status).toBe(409);
    });

    it('the bank event of the same QR code in the exception queue blocks a second booking', async () => {
      const { unit, res } = await setup();
      const intent = (
        await post(res, `/units/${unit}/payment-intents`, { period_id: period }).expect(200)
      ).body;
      const c = (await reportOk(res, unit, { intent_id: intent.id })).body;
      // The bank's transfer for this code was received but not matched (a stale `received` row = exception queue).
      const event = String(
        (
          await owner.query(
            `INSERT INTO provider_event (provider, provider_txn_id, amount_vnd, account_tail, payload, received_at, code)
             VALUES ('sepay_sandbox', $1, 800000, '7890', '{}'::jsonb, $2, $3) RETURNING id::text`,
            [`claim-${randomUUID()}`, new Date(clock.now().getTime() - 20 * MINUTE), intent.code],
          )
        ).rows[0].id,
      );
      const blocked = await post(acctA, `/payment-claims/${c.id}/confirm`, {});
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe('GATEWAY_EVENT_OPEN');
      expect(await openDebt(unit)).toBe(800_000);
      // Two real transfers: the accountant says so explicitly, with a reason.
      await post(acctA, `/payment-claims/${c.id}/confirm`, {
        confirm_duplicate: true,
        duplicate_reason: 'cư dân chuyển hai lần, sao kê có hai dòng',
      }).expect(200);
      expect(await openDebt(unit)).toBe(0);
      // The bank event cannot then book the code that the report already paid.
      const resolved = await post(acctA, `/payment-exceptions/${event}/resolve`, {
        action: 'record',
        unit_id: unit,
        reason: 'ghi thu theo mã QR',
      });
      expect(resolved.status).toBe(409);
      expect(resolved.body.code).toBe('INTENT_PAID_BY_CLAIM');
      expect(
        (await owner.query(`SELECT count(*)::int AS n FROM payment_txn WHERE unit_id = $1`, [unit]))
          .rows[0].n,
      ).toBe(1);
    });

    it('a late bank event of a code booked from a report for another amount goes to DUPLICATE', async () => {
      const { unit, res } = await setup();
      const intent = (
        await post(res, `/units/${unit}/payment-intents`, { period_id: period }).expect(200)
      ).body;
      const c = (await reportOk(res, unit, { intent_id: intent.id, amount_vnd: 500_000 })).body;
      await post(acctA, `/payment-claims/${c.id}/confirm`, {}).expect(200);
      // The intent stays pending (amount differs); the bank's own 500.000 for this code arrives late.
      const event = String(
        (
          await owner.query(
            `INSERT INTO provider_event (provider, provider_txn_id, amount_vnd, account_tail, payload, received_at, code)
             VALUES ('mock', $1, 500000, '7890', '{}'::jsonb, $2, $3) RETURNING id::text`,
            [`late-${randomUUID()}`, clock.now(), intent.code],
          )
        ).rows[0].id,
      );
      const gateway = app.get(GatewayService, { strict: false });
      await tx.run((t) => gateway.match(t, event));
      const ev = (
        await owner.query(`SELECT status, exception_reason FROM provider_event WHERE id = $1`, [
          event,
        ])
      ).rows[0];
      expect(ev).toEqual({ status: 'exception', exception_reason: 'DUPLICATE' });
      const resolved = await post(acctA, `/payment-exceptions/${event}/resolve`, {
        action: 'record',
        unit_id: unit,
        reason: 'ghi thu theo mã QR',
      });
      expect(resolved.status).toBe(409);
      expect(resolved.body.code).toBe('INTENT_PAID_BY_CLAIM');
      expect(await openDebt(unit)).toBe(300_000);
    });

    it('a household that moved in later does not see the previous household reports or proof', async () => {
      const { unit, res: before } = await setup();
      const old = (await reportOk(before, unit)).body;
      // The report was sent before the new household's relation began.
      await owner.query(
        `UPDATE payment_claim SET created_at = '2026-10-20T03:00:00Z' WHERE id = $1`,
        [old.id],
      );
      const { session: later, person } = await account('RESIDENT', 'unit', bldA, unit);
      await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, approved_by, approved_at, created_by)
         VALUES ($1, $2, $3, 'tenant', 'active', '2026-11-01', $4, now(), $5)`,
        [person, unit, bldA, user, later.userId],
      );
      const seen = await get(later, `/units/${unit}/payment-claims`).expect(200);
      expect(seen.body.items.map((i: { id: string }) => i.id)).not.toContain(old.id);
      expect(seen.body.submitted_total).toBe(0);
      await get(later, `/files/${old.evidence_file_id}`).expect(404);
      // Their own report, and the earlier household's view, are unchanged.
      const mine = (await reportOk(later, unit)).body;
      const now = await get(later, `/units/${unit}/payment-claims`).expect(200);
      expect(now.body.items.map((i: { id: string }) => i.id)).toEqual([mine.id]);
      expect(now.body.submitted_total).toBe(1);
      expect((await get(later, `/files/${mine.evidence_file_id}`)).status).not.toBe(404);
      const first = await get(before, `/units/${unit}/payment-claims`).expect(200);
      expect(first.body.items.map((i: { id: string }) => i.id)).toEqual(
        expect.arrayContaining([old.id, mine.id]),
      );
      expect((await get(before, `/files/${old.evidence_file_id}`)).status).not.toBe(404);
    });

    it('a decided report cannot be changed in the database either', async () => {
      const { unit, res } = await setup();
      const c = (await reportOk(res, unit)).body;
      await post(acctA, `/payment-claims/${c.id}/reject`, { reason: 'sai số tiền' }).expect(200);
      await expect(
        owner.query(
          `UPDATE payment_claim SET status = 'submitted', decided_at = NULL WHERE id = $1`,
          [c.id],
        ),
      ).rejects.toThrow(/final/);
    });
  },
);
