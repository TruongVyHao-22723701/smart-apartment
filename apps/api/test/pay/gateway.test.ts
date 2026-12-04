import 'reflect-metadata';
import { createHmac, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import {
  GATEWAY_CONFIG,
  type GatewayConfig,
  GatewayService,
  LedgerService,
  crc16,
  findPaymentCode,
  gatewayConfigFromEnv,
  verifySepay,
  vietQr,
} from '../../src/modules/pay';
import { NotificationPort } from '../../src/modules/ntf';
import { ProjectReader } from '../../src/modules/res';
import { type ClaimedJob, Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// PAY-01 (CR-006, FR-PAY-19…23): VietQR intents, the SePay webhook, matching, the exception queue and the Live
// switch against a real PostgreSQL, through the HTTP API. The match job is taken off the queue and run here, so no
// other suite's worker runs it with another clock.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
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
const ACCOUNT = '1234567890';
const START = new Date('2026-11-06T03:00:00Z');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe('VietQR and SePay helpers (PAY-01)', () => {
  it('CRC-16/CCITT-FALSE check value and a well-formed VietQR string', () => {
    expect(crc16('123456789')).toBe('29B1');
    const qr = vietQr('970422', '0000000000', 1250000, 'SAABCD2345');
    expect(qr).toBe(
      '00020101021238540010A00000072701240006970422011000000000000208QRIBFTTA5303704540712500005802VN62140810SAABCD23456304967D',
    );
    expect(crc16(qr.slice(0, -4))).toBe(qr.slice(-4));
  });

  it('finds the payment code in SePay code or content, not inside a longer token', () => {
    expect(findPaymentCode('SA', 'SAABCD2345', null)).toBe('SAABCD2345');
    expect(findPaymentCode('SA', null, 'NGUYEN VAN A ck saabcd2345 phi')).toBe('SAABCD2345');
    expect(findPaymentCode('SA', null, 'XSAABCD2345')).toBeNull();
    expect(findPaymentCode('SA', null, 'SAABCD23456')).toBeNull();
    expect(findPaymentCode('SA', null, 'chuyen tien')).toBeNull();
  });

  it('accepts the API key or a fresh HMAC signature, constant time, nothing when unconfigured', () => {
    const cfg = { webhookApiKey: 'k-1', webhookHmacSecret: 's-1' };
    const body = Buffer.from('{"id":1}');
    const now = 1_800_000_000;
    const sig = (ts: number, secret = 's-1') =>
      'sha256=' + createHmac('sha256', secret).update(`${ts}.`).update(body).digest('hex');
    expect(verifySepay(cfg, { authorization: 'Apikey k-1' }, body, now)).toBe(true);
    expect(verifySepay(cfg, { authorization: 'Apikey k-2' }, body, now)).toBe(false);
    expect(verifySepay(cfg, { signature: sig(now), timestamp: String(now) }, body, now)).toBe(true);
    expect(
      verifySepay(cfg, { signature: sig(now, 's-2'), timestamp: String(now) }, body, now),
    ).toBe(false);
    expect(
      verifySepay(cfg, { signature: sig(now - 301), timestamp: String(now - 301) }, body, now),
    ).toBe(false);
    expect(
      verifySepay(
        { webhookApiKey: '', webhookHmacSecret: '' },
        { authorization: 'Apikey ' },
        body,
        now,
      ),
    ).toBe(false);
  });

  it('refuses to start a SePay provider without a webhook key or secret', () => {
    const env = {
      PAYMENT_PROVIDER: 'sepay_sandbox',
      PAYMENT_BANK_BIN: '970422',
      PAYMENT_BANK_ACCOUNT: ACCOUNT,
    };
    expect(() => gatewayConfigFromEnv(env)).toThrow(/SEPAY_WEBHOOK/);
    expect(gatewayConfigFromEnv({ ...env, SEPAY_WEBHOOK_API_KEY: 'k-1' }).webhookApiKey).toBe(
      'k-1',
    );
    expect(gatewayConfigFromEnv({}).provider).toBe('mock');
  });
});

describe.skipIf(!hasDb)('PAY-01: VietQR payment through SePay', { timeout: 120_000 }, () => {
  const clock = new FixedClock(START);
  const tag = randomUUID().slice(0, 6);
  const apiKey = randomUUID();
  const secret = randomUUID();
  const gatewayConfig: GatewayConfig = {
    provider: 'sepay_sandbox',
    bankBin: '970422',
    bankAccount: ACCOUNT,
    accountName: 'SMART APARTMENT TEST',
    bankName: 'Ngân hàng thử',
    webhookApiKey: apiKey,
    webhookHmacSecret: secret,
    codePrefix: 'SA',
    intentTtlMs: 72 * HOUR,
    liveCapVnd: 50_000,
  };
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let tx: TxRunner;
  let ledger: LedgerService;
  let gateway: GatewayService;
  let project: string;
  let bldA: string;
  let bldB: string;
  let period: string;
  let user: string;
  let acctA: Session;
  let acctB: Session;
  let admin: Session;
  const fee: Record<string, string> = {};
  let seq = 0;
  let txnSeq = Date.now();

  const http = () => request(app.getHttpServer());
  const post = (s: Session, url: string, body: object) =>
    http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .set('Idempotency-Key', randomUUID())
      .send(body);
  const put = (s: Session, url: string, body: object) =>
    http()
      .put(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .set('Idempotency-Key', randomUUID())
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
    const person = await insertPerson(pool, 'Pay', user ?? null);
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
  /** A resident who lives in `unit` (an approved residency). */
  async function resident(unit: string, building = bldA): Promise<Session> {
    const { session, person } = await account('RESIDENT', 'unit', building, unit);
    await owner.query(
      `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, approved_by, approved_at, created_by)
       VALUES ($1, $2, $3, 'tenant', 'active', '2026-01-01', $4, now(), $5)`,
      // Maker and approver differ (residency_maker_checker_check, D-072).
      [person, unit, building, user, session.userId],
    );
    return session;
  }
  const newUnit = async (building = bldA): Promise<string> =>
    String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [building, `Q${tag}${seq++}`],
        )
      ).rows[0].id,
    );
  /** A receivable of the period booked through the ledger gate, with its notice line. */
  const owe = async (unitId: string, amount: number, due = '2026-11-15', building = bldA) => {
    const notice = (
      await owner.query(
        `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING RETURNING id`,
        [unitId, building, period, user],
      )
    ).rows[0]?.id as string | undefined;
    const noticeId =
      notice ??
      String(
        (
          await owner.query(`SELECT id FROM fee_notice WHERE unit_id = $1 AND period_id = $2`, [
            unitId,
            period,
          ])
        ).rows[0].id,
      );
    const line = String(
      (
        await owner.query(
          `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, created_by)
           VALUES ($1, $2, 1, '{}', $3) RETURNING id`,
          [noticeId, fee.water, user],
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
        dueDate: due,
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
  const receipts = async (unitId: string) =>
    (
      await owner.query(
        `SELECT id, amount_vnd::int AS amount, method, recorded_by::text AS by FROM payment_txn
          WHERE unit_id = $1 AND kind = 'receipt' ORDER BY id`,
        [unitId],
      )
    ).rows as { id: string; amount: number; method: string; by: string }[];
  const eventRow = async (id: string) =>
    (
      await owner.query(
        `SELECT status, exception_reason, txn_id::text, building_id::text, payload FROM provider_event WHERE id = $1`,
        [id],
      )
    ).rows[0] as {
      status: string;
      exception_reason: string | null;
      txn_id: string | null;
      building_id: string | null;
      payload: Record<string, unknown>;
    };

  /** A SePay webhook body for money in to the configured account. */
  const transfer = (amount: number, content: string, over: Record<string, unknown> = {}) => ({
    id: txnSeq++,
    gateway: 'MBBank',
    transactionDate: '2026-11-06 10:00:00',
    accountNumber: ACCOUNT,
    code: null,
    content,
    transferType: 'in',
    transferAmount: amount,
    accumulated: 0,
    subAccount: null,
    referenceCode: `FT${txnSeq}`,
    description: content,
    ...over,
  });
  const hook = (body: object, auth: 'apikey' | 'hmac' | 'none' | 'wrong' = 'apikey') => {
    const raw = JSON.stringify(body);
    const r = http()
      .post('/api/v1/payments/webhooks/sepay')
      .set('Content-Type', 'application/json');
    if (auth === 'apikey') r.set('Authorization', `Apikey ${apiKey}`);
    if (auth === 'wrong') r.set('Authorization', `Apikey ${randomUUID()}`);
    if (auth === 'hmac') {
      const ts = String(Math.floor(clock.now().getTime() / 1000));
      const sig = createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
      r.set('X-SePay-Timestamp', ts).set('X-SePay-Signature', `sha256=${sig}`);
    }
    return r.send(raw);
  };
  const eventOf = async (providerTxnId: number): Promise<string | undefined> =>
    (
      await owner.query(
        `SELECT id::text FROM provider_event WHERE provider = 'sepay_sandbox' AND provider_txn_id = $1`,
        [String(providerTxnId)],
      )
    ).rows[0]?.id;
  /** Takes the queued match job off the queue (it must be there once) and runs it in this app. */
  const runMatch = async (eventId: string) => {
    const taken = await owner.query(`DELETE FROM job_queue WHERE dedupe_key = $1 RETURNING id`, [
      `pay.gateway_match:${eventId}`,
    ]);
    expect(taken.rowCount).toBe(1);
    return tx.run((t) => gateway.match(t, eventId));
  };
  /** Webhook -> stored event -> match, for a body that must be stored. */
  const deliver = async (body: { id: number }) => {
    await hook(body).expect(200, { success: true });
    const id = (await eventOf(body.id))!;
    expect(id).toBeDefined();
    await runMatch(id);
    return id;
  };
  /** A unit with debt and its resident's intent for the period. */
  const setup = async (amount = 1_250_000) => {
    const unit = await newUnit();
    await owe(unit, amount);
    const res = await resident(unit);
    const intent = (
      await post(res, `/units/${unit}/payment-intents`, { period_id: period }).expect(200)
    ).body;
    return { unit, res, intent };
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án VietQR') RETURNING id`)).rows[0]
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
    bldA = await mk('V');
    bldB = await mk('W');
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
      .useValue({ onlyProject: async () => project, projectOfBuilding: async () => project })
      .overrideProvider(GATEWAY_CONFIG)
      .useValue(gatewayConfig)
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true, rawBody: true });
    configureApp(app);
    await app.init();
    tx = app.get(TxRunner, { strict: false });
    ledger = app.get(LedgerService, { strict: false });
    gateway = app.get(GatewayService, { strict: false });
    acctA = (await account('ACCOUNTANT', 'building', bldA)).session;
    user = acctA.userId;
    acctB = (await account('ACCOUNTANT', 'building', bldB)).session;
    admin = (await account('SYSADMIN', 'global', null)).session;
    // The payment gateway's system account (the seed makes it online): disabled, no role.
    const sys = await db
      .insertInto('user_account')
      .values({
        person_id: await insertPerson(pool, 'Gateway'),
        login_id: `Test.gateway.${tag}`,
        password_hash: '!system-account-no-login',
        status: 'disabled',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await owner.query(
      'UPDATE payment_gateway_setting SET system_user_id = $1, live_enabled = false WHERE id = 1',
      [sys.id],
    );
  });
  afterAll(async () => {
    await owner
      ?.query('UPDATE payment_gateway_setting SET live_enabled = false WHERE id = 1')
      .catch(() => undefined);
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('gives the resident a VietQR intent for what is due, the same one on a second ask (FR-PAY-19)', async () => {
    const { unit, res, intent } = await setup(1_250_000);
    expect(intent).toMatchObject({
      unit_id: unit,
      period_id: period,
      amount_vnd: 1_250_000,
      status: 'pending',
      provider: 'sepay_sandbox',
      live: false,
      account_number: ACCOUNT,
    });
    expect(intent.code).toMatch(/^SA[A-Z0-9]{8}$/);
    expect(intent.qr_payload).toBe(vietQr('970422', ACCOUNT, 1_250_000, intent.code));
    const again = await post(res, `/units/${unit}/payment-intents`, { period_id: period }).expect(
      200,
    );
    expect(again.body.id).toBe(intent.id);
    // "Tôi đã chuyển" only changes what the resident sees; nothing is booked.
    const sent = await post(res, `/payment-intents/${intent.id}/mark-sent`, {}).expect(200);
    expect(sent.body.status).toBe('awaiting_confirmation');
    expect(await receipts(unit)).toHaveLength(0);
    expect(await openDebt(unit)).toBe(1_250_000);
  });

  it('keeps intents to the resident of the unit: another unit, another building, staff (NT-B1)', async () => {
    const { intent } = await setup(300_000);
    const other = await newUnit();
    await owe(other, 10_000);
    const stranger = await resident(other);
    await get(stranger, `/payment-intents/${intent.id}`).expect(404);
    await post(stranger, `/payment-intents/${intent.id}/mark-sent`, {}).expect(404);
    await post(stranger, `/units/${intent.unit_id}/payment-intents`, { period_id: period }).expect(
      404,
    );
    const far = await newUnit(bldB);
    await post(stranger, `/units/${far}/payment-intents`, { period_id: period }).expect(404);
    // Staff do not create transfer intents for residents.
    await post(acctA, `/units/${intent.unit_id}/payment-intents`, { period_id: period }).expect(
      403,
    );
    // Nothing due: no intent.
    const clean = await newUnit();
    const cleanRes = await resident(clean);
    const none = await post(cleanRes, `/units/${clean}/payment-intents`, {
      period_id: period,
    }).expect(422);
    expect(none.body.code).toBe('NOTHING_DUE');
  });

  it('books an exact transfer once: receipt, debt to zero, audit, notice; a repeated webhook does nothing (FR-PAY-21)', async () => {
    const { unit, res, intent } = await setup(1_250_000);
    const body = transfer(1_250_000, `NGUYEN VAN A chuyen tien ${intent.code} phi thang 11`);
    const eventId = await deliver(body);
    const ev = await eventRow(eventId);
    expect(ev.status).toBe('matched');
    expect(ev.payload.accountNumber).toBeUndefined(); // the full account number is not stored
    const paid = await receipts(unit);
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({ amount: 1_250_000, method: 'bank_qr' });
    const system = (
      await owner.query('SELECT system_user_id::text AS id FROM payment_gateway_setting')
    ).rows[0].id;
    expect(paid[0]!.by).toBe(system);
    expect(await openDebt(unit)).toBe(0);
    const audit = await owner.query(
      `SELECT actor_user_id::text AS actor FROM audit_log WHERE action = 'payment.gateway_record' AND object_id = $1`,
      [paid[0]!.id],
    );
    expect(audit.rows).toEqual([{ actor: system }]);
    const view = await get(res, `/payment-intents/${intent.id}`).expect(200);
    expect(view.body).toMatchObject({ status: 'paid', receipt_txn_id: String(paid[0]!.id) });
    expect(view.body.receipt_no).toMatch(/^BN-2026-\d{6}$/);
    expect(view.body.qr_payload).toBeNull();

    // SePay retries the same transaction: stored once, no second job, no second payment.
    await hook(body).expect(200, { success: true });
    const jobs = await owner.query(`SELECT 1 FROM job_queue WHERE dedupe_key = $1`, [
      `pay.gateway_match:${eventId}`,
    ]);
    expect(jobs.rowCount).toBe(0);
    expect(await receipts(unit)).toHaveLength(1);
  });

  it('accepts a fresh HMAC signature and rejects a wrong or stale one, storing nothing (FR-PAY-20)', async () => {
    const { unit, intent } = await setup(200_000);
    const bad = transfer(200_000, intent.code);
    await hook(bad, 'none').expect(401);
    await hook(bad, 'wrong').expect(401);
    const raw = JSON.stringify(bad);
    const stale = String(Math.floor(clock.now().getTime() / 1000) - 600);
    await http()
      .post('/api/v1/payments/webhooks/sepay')
      .set('Content-Type', 'application/json')
      .set('X-SePay-Timestamp', stale)
      .set(
        'X-SePay-Signature',
        `sha256=${createHmac('sha256', secret).update(`${stale}.${raw}`).digest('hex')}`,
      )
      .send(raw)
      .expect(401);
    // A signature over other bytes than those sent.
    const ts = String(Math.floor(clock.now().getTime() / 1000));
    await http()
      .post('/api/v1/payments/webhooks/sepay')
      .set('Content-Type', 'application/json')
      .set('X-SePay-Timestamp', ts)
      .set(
        'X-SePay-Signature',
        `sha256=${createHmac('sha256', secret)
          .update(`${ts}.${raw.replace('200000', '900000')}`)
          .digest('hex')}`,
      )
      .send(raw)
      .expect(401);
    expect(await eventOf(bad.id)).toBeUndefined();

    const good = transfer(200_000, intent.code);
    await hook(good, 'hmac').expect(200, { success: true });
    await runMatch((await eventOf(good.id))!);
    expect(await openDebt(unit)).toBe(0);
  });

  it('ignores money out and transfers to another account (FR-PAY-20)', async () => {
    const { intent } = await setup(100_000);
    const out = transfer(100_000, intent.code, { transferType: 'out' });
    await hook(out).expect(200, { success: true });
    expect(await eventOf(out.id)).toBeUndefined();
    const elsewhere = transfer(100_000, intent.code, { accountNumber: '9999999999' });
    await hook(elsewhere).expect(200, { success: true });
    expect(await eventOf(elsewhere.id)).toBeUndefined();
  });

  it('two transfers for one intent at the same time book one payment and queue the other as DUPLICATE', async () => {
    const { unit, intent } = await setup(400_000);
    const a = transfer(400_000, intent.code);
    const b = transfer(400_000, intent.code);
    await hook(a).expect(200);
    await hook(b).expect(200);
    const ids = [(await eventOf(a.id))!, (await eventOf(b.id))!];
    await Promise.all(ids.map((id) => runMatch(id)));
    const rows = await Promise.all(ids.map(eventRow));
    expect(rows.map((r) => r.status).sort()).toEqual(['exception', 'matched']);
    expect(rows.find((r) => r.status === 'exception')!.exception_reason).toBe('DUPLICATE');
    expect(await receipts(unit)).toHaveLength(1);
    expect(await openDebt(unit)).toBe(0);
  });

  it('queues short, over, unknown, missing and expired transfers as exceptions, booking nothing (FR-PAY-22)', async () => {
    const { unit, intent } = await setup(500_000);
    const reasons: Record<string, string> = {};
    const cases: [string, object][] = [
      ['UNDERPAID', transfer(499_000, intent.code)],
      ['OVERPAID', transfer(600_000, intent.code)],
      ['UNKNOWN_CODE', transfer(500_000, 'SAZZZZZZZZ')],
      ['NO_CODE', transfer(500_000, 'chuyen tien phi')],
    ];
    for (const [want, body] of cases) {
      const id = await deliver(body as { id: number });
      reasons[want] = String((await eventRow(id)).exception_reason);
    }
    expect(reasons).toEqual({
      UNDERPAID: 'UNDERPAID',
      OVERPAID: 'OVERPAID',
      UNKNOWN_CODE: 'UNKNOWN_CODE',
      NO_CODE: 'NO_CODE',
    });
    // The content of a transfer without our code may hold a stranger's name: not kept (D-022).
    const noCode = (await eventOf((cases[3]![1] as { id: number }).id))!;
    expect((await eventRow(noCode)).payload.content).toBeNull();
    expect(await receipts(unit)).toHaveLength(0);

    clock.advance(73 * HOUR);
    try {
      const late = await deliver(transfer(500_000, intent.code));
      expect((await eventRow(late)).exception_reason).toBe('EXPIRED');
    } finally {
      clock.set(START);
    }
    expect(await receipts(unit)).toHaveLength(0);
    expect(await openDebt(unit)).toBe(500_000);
  });

  it('lets the accountant book or dismiss an exception once, in their building only (FR-PAY-22)', async () => {
    const { unit, intent } = await setup(700_000);
    const over = await deliver(transfer(750_000, intent.code));
    const noCode = await deliver(transfer(20_000, 'ung ho quy'));
    const list = await get(acctA, '/payment-exceptions').expect(200);
    const ids = list.body.items.map((i: { id: string }) => i.id);
    expect(ids).toEqual(expect.arrayContaining([over, noCode]));
    const item = list.body.items.find((i: { id: string }) => i.id === over);
    expect(item).toMatchObject({
      reason: 'OVERPAID',
      amount_vnd: 750_000,
      intent_unit_id: unit,
      intent_amount_vnd: 700_000,
    });
    // The other building's accountant sees the transfer without a building, not this one.
    const otherIds = (await get(acctB, '/payment-exceptions').expect(200)).body.items.map(
      (i: { id: string }) => i.id,
    );
    expect(otherIds).toContain(noCode);
    expect(otherIds).not.toContain(over);
    await post(acctB, `/payment-exceptions/${over}/resolve`, {
      action: 'record',
      unit_id: unit,
      reason: 'Thử',
    }).expect(404);
    // Even into a unit of their own building: the event's building decides first, no mismatch hint (RV-03).
    await post(acctB, `/payment-exceptions/${over}/resolve`, {
      action: 'record',
      unit_id: await newUnit(bldB),
      reason: 'Thử',
    }).expect(404);
    // A transfer without a building is project level: a building accountant may not dismiss it.
    await post(acctA, `/payment-exceptions/${noCode}/resolve`, {
      action: 'dismiss',
      reason: 'Không phải tiền phí',
    }).expect(404);
    await post(acctA, `/payment-exceptions/${over}/resolve`, {
      action: 'record',
      unit_id: unit,
      reason: '',
    }).expect(422);

    const done = await post(acctA, `/payment-exceptions/${over}/resolve`, {
      action: 'record',
      unit_id: unit,
      reason: 'Cư dân chuyển dư, đã gọi xác nhận',
    }).expect(200);
    expect(done.body).toMatchObject({ status: 'resolved', txn_unit_id: unit });
    const paid = await receipts(unit);
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({ amount: 750_000, by: acctA.userId });
    expect(await openDebt(unit)).toBe(0); // 50.000 đ surplus becomes Dư có by the FR-PAY-02 rule
    await post(acctA, `/payment-exceptions/${over}/resolve`, {
      action: 'dismiss',
      reason: 'Lần hai',
    }).expect(409);

    const another = await deliver(transfer(10_000, `phi ${intent.code}`));
    const dismissed = await post(acctA, `/payment-exceptions/${another}/resolve`, {
      action: 'dismiss',
      reason: 'Đã hoàn tiền cho người chuyển',
    }).expect(200);
    expect(dismissed.body.status).toBe('dismissed');
    expect(await receipts(unit)).toHaveLength(1);
  });

  it('a transfer left in received by a failed match job reaches the queue after 15 minutes (RV-04)', async () => {
    const unit = await newUnit();
    await owe(unit, 30_000);
    const stored = async (minutesAgo: number) =>
      String(
        (
          await owner.query(
            `INSERT INTO provider_event (provider, provider_txn_id, amount_vnd, account_tail, payload, received_at)
             VALUES ('sepay_sandbox', $1, 30000, '7890', '{}'::jsonb, $2) RETURNING id::text`,
            [`stuck-${randomUUID()}`, new Date(clock.now().getTime() - minutesAgo * MINUTE)],
          )
        ).rows[0].id,
      );
    const fresh = await stored(5);
    const stuck = await stored(20);
    const ids = (await get(acctA, '/payment-exceptions').expect(200)).body.items.map(
      (i: { id: string }) => i.id,
    );
    expect(ids).toContain(stuck);
    expect(ids).not.toContain(fresh);
    await post(acctA, `/payment-exceptions/${fresh}/resolve`, {
      action: 'record',
      unit_id: unit,
      reason: 'Thử',
    }).expect(409);
    const done = await post(acctA, `/payment-exceptions/${stuck}/resolve`, {
      action: 'record',
      unit_id: unit,
      reason: 'Job lỗi, ghi tay',
    }).expect(200);
    expect(done.body).toMatchObject({ status: 'resolved', txn_unit_id: unit });
    expect(await openDebt(unit)).toBe(0);
  });

  it('a failing notice does not undo the receipt: debt still goes to zero (FR-PAY-21)', async () => {
    const { unit, intent } = await setup(90_000);
    const notify = app.get(NotificationPort, { strict: false });
    // A database error inside the notice aborts the transaction: the savepoint must recover it (RV2-02).
    const spy = vi.spyOn(notify, 'announce').mockImplementationOnce(async (t) => {
      await sql`SELECT 1/0`.execute(t.db);
      throw new Error('unreachable');
    });
    try {
      const eventId = await deliver(transfer(90_000, intent.code));
      expect(spy).toHaveBeenCalledTimes(1);
      expect((await eventRow(eventId)).status).toBe('matched');
    } finally {
      spy.mockRestore();
    }
    const paid = await receipts(unit);
    expect(paid).toHaveLength(1);
    expect(await openDebt(unit)).toBe(0);
    const audit = await owner.query(
      `SELECT 1 FROM audit_log WHERE action = 'payment.gateway_record' AND object_id = $1`,
      [paid[0]!.id],
    );
    expect(audit.rowCount).toBe(1);
  });

  it('the last failed match attempt queues the transfer as MATCH_FAILED, booking nothing (FR-PAY-22)', async () => {
    const { unit, intent } = await setup(70_000);
    const body = transfer(70_000, intent.code);
    await hook(body).expect(200, { success: true });
    const eventId = (await eventOf(body.id))!;
    await owner.query(`DELETE FROM job_queue WHERE dedupe_key = $1`, [
      `pay.gateway_match:${eventId}`,
    ]);
    const job = (attempts: number): ClaimedJob => ({
      id: '0',
      kind: 'pay.gateway_match',
      payload: { event_id: eventId },
      parentJobId: null,
      attempts,
      maxAttempts: 5,
      lease: randomUUID(),
    });
    const real = gateway.match.bind(gateway);
    // The match books everything, then fails (a lost connection, a deadlock): nothing of it may stay.
    const spy = vi.spyOn(gateway, 'match').mockImplementation(async (t, id) => {
      await real(t, id);
      throw new Error('boom');
    });
    try {
      // An earlier attempt throws: the worker retries, the event stays received.
      await expect(tx.run((t) => gateway.matchJob(t, job(1)))).rejects.toThrow('boom');
      expect((await eventRow(eventId)).status).toBe('received');
      const last = await tx.run((t) => gateway.matchJob(t, job(5)));
      expect(last).toEqual({ exception: 1 });
    } finally {
      spy.mockRestore();
    }
    const ev = await eventRow(eventId);
    expect(ev).toMatchObject({
      status: 'exception',
      exception_reason: 'MATCH_FAILED',
      txn_id: null,
    });
    expect(ev.building_id).toBe(bldA);
    expect(await receipts(unit)).toHaveLength(0);
    expect(await openDebt(unit)).toBe(70_000);
    const listed = (await get(acctA, '/payment-exceptions').expect(200)).body.items.find(
      (i: { id: string }) => i.id === eventId,
    );
    expect(listed).toMatchObject({ reason: 'MATCH_FAILED' });
    await post(acctA, `/payment-exceptions/${eventId}/resolve`, {
      action: 'record',
      unit_id: unit,
      reason: 'Job lỗi, ghi tay',
    }).expect(200);
    expect(await openDebt(unit)).toBe(0);
    const view = await owner.query(`SELECT status FROM payment_intent WHERE id = $1`, [intent.id]);
    expect(view.rows[0].status).toBe('paid');
  });

  it('a stale received transfer with a code is scoped and closed by its intent (RC-01)', async () => {
    const { unit, intent } = await setup(40_000);
    const eventId = String(
      (
        await owner.query(
          `INSERT INTO provider_event (provider, provider_txn_id, amount_vnd, account_tail, payload, received_at, code)
           VALUES ('sepay_sandbox', $1, 40000, '7890', '{}'::jsonb, $2, $3) RETURNING id::text`,
          [`stuck-${randomUUID()}`, new Date(clock.now().getTime() - 20 * MINUTE), intent.code],
        )
      ).rows[0].id,
    );
    // The code names a building A intent: an accountant of building B does not see it.
    const far = await newUnit(bldB);
    await post(acctB, `/payment-exceptions/${eventId}/resolve`, {
      action: 'record',
      unit_id: far,
      reason: 'Thử',
    }).expect(404);
    const done = await post(acctA, `/payment-exceptions/${eventId}/resolve`, {
      action: 'record',
      unit_id: unit,
      reason: 'Job lỗi, ghi tay',
    }).expect(200);
    expect(done.body).toMatchObject({ status: 'resolved', txn_unit_id: unit });
    expect(await openDebt(unit)).toBe(0);
    const view = await owner.query(`SELECT status FROM payment_intent WHERE id = $1`, [intent.id]);
    expect(view.rows[0].status).toBe('paid');
  });

  it('Live needs the system admin switch and stays under the cap; simulation is off in Live (D-166)', async () => {
    await get(acctA, '/payment-gateway').expect(403);
    const status = await get(admin, '/payment-gateway').expect(200);
    expect(status.body).toMatchObject({ provider: 'sepay_sandbox', live_enabled: false });
    expect(JSON.stringify(status.body)).not.toContain(apiKey);
    expect(JSON.stringify(status.body)).not.toContain(ACCOUNT);

    const small = await newUnit();
    await owe(small, 20_000);
    const smallRes = await resident(small);
    const big = await newUnit();
    await owe(big, 60_000);
    const bigRes = await resident(big);
    let liveCode = '';
    gatewayConfig.provider = 'sepay_live';
    try {
      const off = await post(smallRes, `/units/${small}/payment-intents`, {
        period_id: period,
      }).expect(409);
      expect(off.body.code).toBe('PAYMENT_QR_DISABLED');
      await put(admin, '/payment-gateway/live', { enabled: true, reason: '' }).expect(422);
      await put(acctA, '/payment-gateway/live', { enabled: true, reason: 'x' }).expect(403);
      const on = await put(admin, '/payment-gateway/live', {
        enabled: true,
        reason: 'Demo chuyển khoản thật 2.000 đ',
      }).expect(200);
      expect(on.body).toMatchObject({ live_enabled: true, qr_enabled: true });
      const audit = await owner.query(
        `SELECT reason FROM audit_log WHERE action = 'payment_gateway.live_enable' AND actor_user_id = $1`,
        [admin.userId],
      );
      expect(audit.rows).toEqual([{ reason: 'Demo chuyển khoản thật 2.000 đ' }]);
      const live = await post(smallRes, `/units/${small}/payment-intents`, {
        period_id: period,
      }).expect(200);
      expect(live.body).toMatchObject({ live: true, provider: 'sepay_live', amount_vnd: 20_000 });
      liveCode = live.body.code;
      const capped = await post(bigRes, `/units/${big}/payment-intents`, {
        period_id: period,
      }).expect(422);
      expect(capped.body.code).toBe('LIVE_AMOUNT_OVER_CAP');
      const sim = await post(admin, '/payment-gateway/simulate', {
        code: live.body.code,
        amount_vnd: 20_000,
      }).expect(409);
      expect(sim.body.code).toBe('SIMULATION_DISABLED');
    } finally {
      gatewayConfig.provider = 'sepay_sandbox';
      await put(admin, '/payment-gateway/live', { enabled: false, reason: 'Tắt sau thử' }).expect(
        200,
      );
    }
    // Back on sandbox, a simulated transfer cannot pay the still-open Live code (RV-05).
    const fake = await post(admin, '/payment-gateway/simulate', {
      code: liveCode,
      amount_vnd: 20_000,
    }).expect(200);
    await runMatch(fake.body.event_id);
    expect((await eventRow(fake.body.event_id)).exception_reason).toBe('PROVIDER_MISMATCH');
    expect(await openDebt(small)).toBe(20_000);
  });

  it('the simulator books like the bank would, for the system admin only', async () => {
    const { unit, intent } = await setup(90_000);
    await post(acctA, '/payment-gateway/simulate', {
      code: intent.code,
      amount_vnd: 90_000,
    }).expect(403);
    const sim = await post(admin, '/payment-gateway/simulate', {
      code: intent.code,
      amount_vnd: 90_000,
    }).expect(200);
    await runMatch(sim.body.event_id);
    expect((await eventRow(sim.body.event_id)).status).toBe('matched');
    expect(await openDebt(unit)).toBe(0);
  });
});
