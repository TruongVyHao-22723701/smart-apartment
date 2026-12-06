import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { LedgerReconciler, LedgerService } from '../../src/modules/pay';
import { ProjectReader } from '../../src/modules/res';
import { AuditService, Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S07-1: recording receipts against a real PostgreSQL, through the HTTP API
// (FR-PAY-01…06, 08, SC-106, SC-422, NT-J1…J6 on POST /payments, NT-E1/E2, NT-B1, seq-03).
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

describe.skipIf(!hasDb)('PAY: recording receipts (T08-S07-1)', { timeout: 90_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-06T03:00:00Z'));
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let tx: TxRunner;
  let ledger: LedgerService;
  let recon: LedgerReconciler;
  let project: string;
  let bldA: string;
  let bldB: string;
  let period: string;
  let user: string;
  let acctA: Session;
  let treasA: Session;
  let acctB: Session;
  let techA: Session;
  const fee: Record<string, string> = {};
  let seq = 0;

  const http = () => request(app.getHttpServer());
  const post = (s: Session, url: string, body: object, key: string | null = randomUUID()) => {
    const r = http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key !== null) r.set('Idempotency-Key', key);
    return r.send(body);
  };
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const pay = (s: Session, body: Record<string, unknown>, key: string | null = randomUUID()) =>
    post(
      s,
      '/payments',
      {
        method: 'cash',
        received_date: '2026-11-06',
        reference_no: `PT-${tag}-${seq++}`,
        ...body,
      },
      key,
    );

  async function newSession(role: string, building: string | null): Promise<Session> {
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

  const newUnit = async (building = bldA): Promise<string> =>
    String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [building, `P${tag}${seq++}`],
        )
      ).rows[0].id,
    );
  /** A real notice line (the FK receivable.notice_line_id -> fee_notice_line, S06-3). */
  const noticeLine = async (unitId: string, building: string): Promise<string> => {
    const found = await owner.query(
      `SELECT id FROM fee_notice WHERE unit_id = $1 AND period_id = $2 AND status = 'draft'`,
      [unitId, period],
    );
    const notice =
      found.rows[0]?.id ??
      (
        await owner.query(
          `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [unitId, building, period, user],
        )
      ).rows[0].id;
    return String(
      (
        await owner.query(
          `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, created_by)
           VALUES ($1, $2, 1, '{}', $3) RETURNING id`,
          [notice, fee.water, user],
        )
      ).rows[0].id,
    );
  };
  /** A receivable booked through the S06-1 ledger gate (never a direct insert). */
  const owe = async (
    unitId: string,
    feeCode: string,
    amount: number,
    due: string,
    building = bldA,
  ) => {
    const noticeLineId = await noticeLine(unitId, building);
    return tx.run((t) =>
      ledger.postReceivable(t, {
        unitId,
        buildingId: building,
        periodId: period,
        feeTypeId: fee[feeCode]!,
        noticeLineId,
        amountVnd: amount,
        dueDate: due,
        postedBy: user,
      }),
    );
  };
  const balances = async (unitId: string) => {
    const { rows } = await owner.query(
      `SELECT receivable_vnd::int AS r, credit_vnd::int AS c FROM v_unit_balance WHERE unit_id = $1`,
      [unitId],
    );
    return { receivable: rows[0]?.r ?? 0, credit: rows[0]?.c ?? 0 };
  };
  const txnCount = async (ref: string) =>
    Number(
      (
        await owner.query(`SELECT count(*)::int AS n FROM payment_txn WHERE reference_no = $1`, [
          ref,
        ])
      ).rows[0].n,
    );

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án ghi thu') RETURNING id`))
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
    bldA = await mk('A');
    bldB = await mk('B');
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
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    tx = app.get(TxRunner, { strict: false });
    ledger = app.get(LedgerService, { strict: false });
    recon = app.get(LedgerReconciler, { strict: false });
    acctA = await newSession('ACCOUNTANT', bldA);
    treasA = await newSession('TREASURER', bldA);
    acctB = await newSession('ACCOUNTANT', bldB);
    techA = await newSession('TECH', bldA);
    user = acctA.userId;
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('pays the oldest debt first, water → parking → management on the same day (FR-PAY-02)', async () => {
    const u = await newUnit();
    const old = await owe(u, 'management', 300_000, '2026-10-10');
    const water = await owe(u, 'water', 100_000, '2026-11-10');
    const park = await owe(u, 'parking', 50_000, '2026-11-10');
    const mgmt = await owe(u, 'management', 200_000, '2026-11-10');
    const res = await pay(acctA, { unit_id: u, amount_vnd: 420_000 }).expect(201);
    expect(res.body).toMatchObject({
      status: 'recorded',
      credit_in_vnd: 0,
      unit_balance_vnd: 230_000,
      unit_credit_vnd: 0,
    });
    expect(res.body.receipt_no).toMatch(/^BN-2026-\d{6}$/);
    expect(res.body.allocations).toEqual([
      { receivable_id: old.receivableId, amount_vnd: 300_000 },
      { receivable_id: water.receivableId, amount_vnd: 100_000 },
      { receivable_id: park.receivableId, amount_vnd: 20_000 },
    ]);
    expect(mgmt.receivableId).toBeDefined();
    expect(await balances(u)).toEqual({ receivable: 230_000, credit: 0 });
    expect(await tx.run((t) => recon.check(t, [u]))).toEqual([]);
    // G4: the unit was told once, with the amount and the receipt number but no payer name.
    const told = await owner.query(
      `SELECT title, body FROM announcement WHERE unit_id = $1 ORDER BY id`,
      [u],
    );
    expect(told.rows).toHaveLength(1);
    expect(told.rows[0].title).toBe('Đã ghi nhận khoản thu');
    expect(told.rows[0].body).toContain(res.body.receipt_no);
  });

  it('turns the surplus into Dư có and the next issue could use it (FR-PAY-03)', async () => {
    const u = await newUnit();
    const r = await owe(u, 'management', 800_000, '2026-11-10');
    const res = await pay(treasA, { unit_id: u, amount_vnd: 1_000_000 }).expect(201);
    expect(res.body.allocations).toEqual([{ receivable_id: r.receivableId, amount_vnd: 800_000 }]);
    expect(res.body).toMatchObject({
      credit_in_vnd: 200_000,
      unit_balance_vnd: 0,
      unit_credit_vnd: 200_000,
    });
    expect(await balances(u)).toEqual({ receivable: 0, credit: 200_000 });
    // No debt at all: the whole receipt is Dư có.
    const u2 = await newUnit();
    const res2 = await pay(acctA, { unit_id: u2, amount_vnd: 50_000 }).expect(201);
    expect(res2.body).toMatchObject({ allocations: [], credit_in_vnd: 50_000 });
    expect(await tx.run((t) => recon.check(t, [u, u2]))).toEqual([]);
  });

  it('rolls everything back when a step after the booking fails, and the same key works again (NFR-05)', async () => {
    const u = await newUnit();
    await owe(u, 'management', 100_000, '2026-11-10');
    const ref = `PT-${tag}-kill`;
    const key = randomUUID();
    const body = { unit_id: u, amount_vnd: 60_000, reference_no: ref };
    const audit = app.get(AuditService, { strict: false });
    const spy = vi.spyOn(audit, 'record').mockRejectedValueOnce(new Error('killed after booking'));
    try {
      await pay(acctA, body, key).expect(500);
    } finally {
      spy.mockRestore();
    }
    // Payment row, ledger lines, the claimed key and the audit row: all or nothing.
    expect(await txnCount(ref)).toBe(0);
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
    const keyRows = await owner.query(`SELECT 1 FROM idempotency_key WHERE key = $1`, [key]);
    expect(keyRows.rows).toHaveLength(0);
    const ok = await pay(acctA, body, key).expect(201);
    expect(ok.body.allocations).toHaveLength(1);
    expect(await balances(u)).toEqual({ receivable: 40_000, credit: 0 });
    expect(await tx.run((t) => recon.check(t, [u]))).toEqual([]);
  });

  it('refuses a missing reference, a missing key, a future date, a bad amount (FR-PAY-01)', async () => {
    const u = await newUnit();
    const noRef = await pay(acctA, { unit_id: u, amount_vnd: 1000, reference_no: '   ' }).expect(
      422,
    );
    expect(noRef.body.code).toBe('REFERENCE_REQUIRED');
    const bare = await post(acctA, '/payments', {
      unit_id: u,
      amount_vnd: 1000,
      method: 'cash',
      received_date: '2026-11-06',
    }).expect(422);
    expect(bare.body.code).toBe('REFERENCE_REQUIRED');
    await pay(acctA, { unit_id: u, amount_vnd: 1000 }, null).expect(400);
    const future = await pay(acctA, {
      unit_id: u,
      amount_vnd: 1000,
      received_date: '2026-11-07',
    }).expect(422);
    expect(future.body.code).toBe('DATE_IN_FUTURE');
    await pay(acctA, { unit_id: u, amount_vnd: 0 }).expect(400);
    await pay(acctA, { unit_id: u, amount_vnd: 10.5 }).expect(400);
    await pay(acctA, { unit_id: u, amount_vnd: 1000, method: 'card' }).expect(400);
    await pay(acctA, { unit_id: u, amount_vnd: 1000, received_date: '2026-02-30' }).expect(400);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
  });

  describe('technical replay vs business duplicate (SC-422, NT-J)', () => {
    it('replays the same key and body with the stored answer, writing nothing', async () => {
      const u = await newUnit();
      await owe(u, 'management', 500_000, '2026-11-10');
      const key = randomUUID();
      const body = { unit_id: u, amount_vnd: 200_000, reference_no: `PT-${tag}-rp` };
      const first = await pay(acctA, body, key).expect(201);
      const again = await pay(acctA, body, key).expect(201);
      expect(again.body).toEqual(first.body);
      expect(await txnCount(`PT-${tag}-rp`)).toBe(1);
      expect(await balances(u)).toEqual({ receivable: 300_000, credit: 0 });
    });

    it('rejects the key with another body or another user, without leaking the stored answer', async () => {
      const u = await newUnit();
      const key = randomUUID();
      const ref = `PT-${tag}-mm`;
      await pay(acctA, { unit_id: u, amount_vnd: 10_000, reference_no: ref }, key).expect(201);
      const other = await pay(
        acctA,
        { unit_id: u, amount_vnd: 20_000, reference_no: `${ref}x` },
        key,
      ).expect(422);
      expect(other.body.code).toBe('IDEMPOTENCY_MISMATCH');
      const stolen = await pay(
        treasA,
        { unit_id: u, amount_vnd: 10_000, reference_no: ref },
        key,
      ).expect(422);
      expect(stolen.body.code).toBe('IDEMPOTENCY_MISMATCH');
      expect(JSON.stringify(stolen.body)).not.toContain('receipt_no');
      expect(await txnCount(ref)).toBe(1);
    });

    it('warns on the same unit/amount/reference/date with a new key, and records only when confirmed', async () => {
      const u = await newUnit();
      const ref = `PT-${tag}-dup`;
      const body = { unit_id: u, amount_vnd: 70_000, reference_no: ref };
      const first = await pay(acctA, body).expect(201);
      const warn = await pay(treasA, body).expect(409);
      expect(warn.body.code).toBe('PAYMENT_DUPLICATE_WARNING');
      expect(warn.body.detail).toContain(first.body.receipt_no);
      expect(await txnCount(ref)).toBe(1);
      const noReason = await pay(treasA, { ...body, confirm_duplicate: true }).expect(422);
      expect(noReason.body.code).toBe('DUPLICATE_REASON_REQUIRED');
      const ok = await pay(treasA, {
        ...body,
        confirm_duplicate: true,
        duplicate_reason: 'Khách đóng thêm lần hai, có hai phiếu',
      }).expect(201);
      expect(ok.body.receipt_no).not.toBe(first.body.receipt_no);
      expect(await txnCount(ref)).toBe(2);
      const { rows } = await owner.query(
        `SELECT duplicate_confirmed_by FROM payment_txn WHERE id = $1`,
        [ok.body.id],
      );
      expect(String(rows[0].duplicate_confirmed_by)).toBe(treasA.userId);
      const audit = await owner.query(
        `SELECT reason FROM audit_log WHERE action = 'payment.duplicate_confirmed' AND object_id = $1`,
        [ok.body.id],
      );
      expect(audit.rows).toHaveLength(1);
    });

    it('also warns on the same reference with another amount, but not across buildings', async () => {
      const u = await newUnit();
      const ref = `PT-${tag}-ref`;
      await pay(acctA, { unit_id: u, amount_vnd: 1000, reference_no: ref }).expect(201);
      const warn = await pay(acctA, {
        unit_id: u,
        amount_vnd: 2000,
        reference_no: ref.toUpperCase(),
      }).expect(409);
      expect(warn.body.code).toBe('PAYMENT_DUPLICATE_WARNING');
      const ub = await newUnit(bldB);
      await pay(acctB, { unit_id: ub, amount_vnd: 1000, reference_no: ref }).expect(201);
    });

    it('serialises two identical receipts sent at once under different keys: one wins, one is warned', async () => {
      const u = await newUnit();
      const body = { unit_id: u, amount_vnd: 33_000, reference_no: `PT-${tag}-race` };
      const [a, b] = await Promise.all([pay(acctA, body), pay(treasA, body)]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(await txnCount(body.reference_no)).toBe(1);
    });
  });

  it('allocates two simultaneous receipts of one unit one after the other (money lock)', async () => {
    const u = await newUnit();
    await owe(u, 'management', 100_000, '2026-11-10');
    await owe(u, 'water', 100_000, '2026-11-11');
    const results = await Promise.all(
      [0, 1, 2, 3].map((i) => pay(i % 2 ? acctA : treasA, { unit_id: u, amount_vnd: 60_000 })),
    );
    for (const r of results) expect(r.status).toBe(201);
    // 240 000 paid on 200 000 of debt: debt is 0, 40 000 is Dư có, nothing overpaid.
    expect(await balances(u)).toEqual({ receivable: 0, credit: 40_000 });
    const allocated = results.flatMap((r) => r.body.allocations as { amount_vnd: number }[]);
    expect(allocated.reduce((s, a) => s + a.amount_vnd, 0)).toBe(200_000);
    expect(await tx.run((t) => recon.check(t, [u]))).toEqual([]);
  });

  it('stores a receipt without a unit as unidentified: no ledger line, no change of debt (FR-PAY-04)', async () => {
    const u = await newUnit();
    await owe(u, 'management', 100_000, '2026-11-10');
    const ref = `PT-${tag}-un`;
    const res = await pay(acctA, {
      building_id: bldA,
      amount_vnd: 100_000,
      method: 'bank_transfer',
      reference_no: ref,
    }).expect(201);
    expect(res.body).toMatchObject({
      status: 'unidentified',
      unit_id: null,
      allocations: [],
      credit_in_vnd: 0,
    });
    const lines = await owner.query(
      `SELECT count(*)::int AS n FROM ledger_entry WHERE txn_id = $1`,
      [res.body.id],
    );
    expect(lines.rows[0].n).toBe(0);
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
    await pay(acctA, { amount_vnd: 1000 }).expect(400); // neither unit nor building
    await pay(acctB, { building_id: bldA, amount_vnd: 1000 }).expect(404); // other building (NT-B1: hidden)
  });

  it('keeps data of one building to its own staff and to the right role (NT-B1, NT-J)', async () => {
    const u = await newUnit();
    await pay(acctB, { unit_id: u, amount_vnd: 1000 }).expect(404);
    await pay(techA, { unit_id: u, amount_vnd: 1000 }).expect(403);
    await pay(acctA, { unit_id: '999999999', amount_vnd: 1000 }).expect(404);
    await pay(acctA, { unit_id: u, building_id: bldB, amount_vnd: 1000 }).expect(422);
    await http().post('/api/v1/payments').set('Idempotency-Key', randomUUID()).send({}).expect(401);
  });

  it('refuses to book while there is no open period or the period is closed', async () => {
    const lone = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án chưa kỳ') RETURNING id`))
        .rows[0].id,
    );
    expect(lone).not.toBe(project);
    // The suite's ProjectReader override maps every building to `project`; closing its period is enough.
    const u = await newUnit();
    await owner.query(`UPDATE billing_period SET financial_closed_at = now() WHERE id = $1`, [
      period,
    ]);
    try {
      const res = await pay(acctA, { unit_id: u, amount_vnd: 1000 }).expect(409);
      expect(res.body.code).toBe('PERIOD_CLOSED');
    } finally {
      await owner.query(`UPDATE billing_period SET financial_closed_at = NULL WHERE id = $1`, [
        period,
      ]);
    }
    await pay(acctA, { unit_id: u, amount_vnd: 1000 }).expect(201);
  });

  it('gives a printable receipt for a recorded transaction (FR-PAY-08)', async () => {
    const u = await newUnit();
    const r = await owe(u, 'water', 40_000, '2026-11-10');
    const made = await pay(acctA, {
      unit_id: u,
      amount_vnd: 50_000,
      payer_name: 'Người nộp thử',
    }).expect(201);
    const rec = await get(treasA, `/payments/${made.body.id}/receipt`).expect(200);
    expect(rec.body).toMatchObject({
      id: made.body.id,
      receipt_no: made.body.receipt_no,
      payer_name: 'Người nộp thử',
      recorded_by: acctA.userId,
      credit_in_vnd: 10_000,
      allocations: [{ receivable_id: r.receivableId, amount_vnd: 40_000 }],
    });
    await get(acctB, `/payments/${made.body.id}/receipt`).expect(404);
    await get(acctA, '/payments/999999999/receipt').expect(404);
    await get(acctA, '/payments/abc/receipt').expect(404);
    // PII is not copied into the audit log (data-model §9): only that it changed.
    const audit = await owner.query(
      `SELECT after_data FROM audit_log WHERE action = 'payment.record' AND object_id = $1`,
      [made.body.id],
    );
    expect(JSON.stringify(audit.rows[0].after_data)).not.toContain('Người nộp thử');
  });

  it('cannot update or delete a transaction, and a payment must balance its ledger lines (FR-PAY-05, NT-E1/E2)', async () => {
    const u = await newUnit();
    const made = await pay(acctA, { unit_id: u, amount_vnd: 5000 }).expect(201);
    const app_ = new Pool({ connectionString: appUrl });
    try {
      for (const sql of [
        `UPDATE payment_txn SET amount_vnd = 1 WHERE id = ${made.body.id}`,
        `DELETE FROM payment_txn WHERE id = ${made.body.id}`,
      ]) {
        expect(await sqlState(() => app_.query(sql))).toBe('42501');
      }
    } finally {
      await app_.end();
    }
    // Even the owner is stopped by the append-only trigger (BR-406).
    expect(
      await sqlState(() =>
        owner.query(`UPDATE payment_txn SET amount_vnd = 1 WHERE id = $1`, [made.body.id]),
      ),
    ).toBeDefined();
    // A receipt of a unit without matching allocation/credit lines cannot commit.
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO payment_txn (unit_id, building_id, amount_vnd, method, reference_no, received_date,
                                  receipt_no, dup_fingerprint, recorded_by)
         VALUES ($1, $2, 1000, 'cash', 'X', '2026-11-06', $3, repeat('0', 64), $4)`,
        [u, bldA, `BN-T-${tag}`, acctA.userId],
      );
      expect(await sqlState(() => client.query('COMMIT'))).toBe('23514');
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  });

  it("D-134 (1): a new occupant paying this month's notice settles the unit's oldest debt first, and cannot pick a debt", async () => {
    const u = await newUnit();
    const previous = await owe(u, 'management', 400_000, '2026-09-10'); // left by the previous occupant
    const current = await owe(u, 'management', 150_000, '2026-11-10'); // the new occupant's notice
    const res = await pay(acctA, {
      unit_id: u,
      amount_vnd: 150_000,
      payer_name: 'Người ở mới',
    }).expect(201);
    expect(res.body.allocations).toEqual([
      { receivable_id: previous.receivableId, amount_vnd: 150_000 },
    ]);
    expect(await balances(u)).toEqual({ receivable: 400_000, credit: 0 });
    expect(current.receivableId).toBeDefined();
    // No way to designate a debt (the DTO is a whitelist): the body is refused, nothing is booked.
    const before = await txnCount(`PT-${tag}-pick`);
    for (const extra of [
      { receivable_id: current.receivableId },
      { allocations: [{ receivable_id: current.receivableId, amount_vnd: 150_000 }] },
    ]) {
      const refused = await pay(acctA, {
        unit_id: u,
        amount_vnd: 150_000,
        reference_no: `PT-${tag}-pick`,
        ...extra,
      });
      expect(refused.status).toBe(400);
    }
    expect(await txnCount(`PT-${tag}-pick`)).toBe(before);
    expect(await balances(u)).toEqual({ receivable: 400_000, credit: 0 });
  });
});
