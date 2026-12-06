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

// T08-S08-3: reversal / move of a receipt booked on the wrong unit (FR-PAY-15, EX-405, seq-04), the spent-credit block
// (AF-009, data-model §5.3.1 cases 1–13, review opus-g3-rv-01-recheck RC-01/02/06/07) and refund from Dư có (AF-010,
// api §9.4a) against a real PostgreSQL, through the HTTP API. After every test the ledger invariants hold.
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
const PASSWORD = ['mat-khau', 'dao-giao-dich', '12345'].join('-');
const adminUrl = process.env.ADMIN_DATABASE_URL;

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('PAY: reversal, move, refund (T08-S08-3)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-06T03:00:00Z'));
  const tag = randomUUID().slice(0, 6);
  const settings = { separation: true, bqt: false };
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
  let periodPrev: string; // 2026-10, open: a second notice of a unit (one issued notice per unit and period)
  let period: string; // 2026-11, open (current)
  let periodNext: string; // 2026-12, open
  let user: string;
  let acctA: Session;
  let acctB: Session;
  let techA: Session;
  let bqlA: Session;
  let bqlA2: Session;
  let both: Session; // ACCOUNTANT + BQL_HEAD in A
  const fee: Record<string, string> = {};
  const touched = new Set<string>();
  let seq = 0;

  const http = () => request(app.getHttpServer());
  const post = (s: Session, url: string, body: object = {}, key: string | null = randomUUID()) => {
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

  const newUnit = async (building = bldA): Promise<string> => {
    const id = String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [building, `R${tag}${seq++}`],
        )
      ).rows[0].id,
    );
    touched.add(id);
    return id;
  };

  /** An issued notice with one receivable per amount, booked through the S06-1 ledger gate. */
  const issuedNotice = async (unitId: string, amounts: number[], periodId = period) => {
    const notice = String(
      (
        await owner.query(
          `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by, due_date)
           VALUES ($1, $2, $3, $4, '2026-11-20') RETURNING id`,
          [unitId, bldA, periodId, user],
        )
      ).rows[0].id,
    );
    const lines: string[] = [];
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
      await tx.run((t) =>
        ledger.postReceivable(t, {
          unitId,
          buildingId: bldA,
          periodId,
          feeTypeId: fee.management!,
          noticeLineId: line,
          amountVnd: amount,
          dueDate: '2026-11-20',
          postedBy: user,
        }),
      );
      lines.push(line);
    }
    await owner.query(
      `UPDATE fee_notice SET status = 'issued', issued_at = now(), issued_by = $2 WHERE id = $1`,
      [notice, user],
    );
    return { notice, lines };
  };

  /** FR-PAY-03 offset of the Dư có against a new receivable of `amount` (credit_apply lines). */
  const applyCredit = (unitId: string) =>
    tx.run((t) =>
      ledger.applyCredit(t, { unitId, buildingId: bldA, periodId: period, postedBy: user }),
    );
  const spend = async (unitId: string, amount: number, periodId = period) => {
    await issuedNotice(unitId, [amount], periodId);
    return applyCredit(unitId);
  };

  async function evidence(s: Session, building = bldA): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
       VALUES ($1, $2, $3, 'application/pdf', 10, 'evidence', $4) RETURNING id`,
      [building, `k-${randomUUID()}`, '0'.repeat(64), s.userId],
    );
    return String(rows[0].id);
  }

  /** POST /adjustments kind=reverse_payment (or move_payment with `unit_id`) of receipt `txnId`. */
  const requestReverse = async (
    s: Session,
    txnId: string,
    over: Record<string, unknown> = {},
  ): Promise<request.Response> =>
    post(s, '/adjustments', {
      kind: 'reverse_payment',
      target_txn_id: txnId,
      reason: 'Ghi nhầm căn khi thu',
      evidence_file_id: await evidence(s),
      ...over,
    });
  const approve = (s: Session, id: string) => post(s, `/adjustments/${id}/approve`);
  /** Request + final approval (one step: BQT off), expecting both to succeed. */
  const reverse = async (txnId: string, over: Record<string, unknown> = {}) => {
    const r = await requestReverse(acctA, txnId, over);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const ok = await approve(bqlA, r.body.id);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    return ok.body;
  };
  const requestRefund = async (s: Session, unitId: string, amount: number, over = {}) =>
    post(s, `/units/${unitId}/refund-requests`, {
      amount_vnd: amount,
      reason: 'Cư dân xin hoàn Dư có',
      evidence_file_id: await evidence(s),
      ...over,
    });

  const balances = async (unitId: string) => {
    const { rows } = await owner.query(
      `SELECT receivable_vnd::int AS r, credit_vnd::int AS c FROM v_unit_balance WHERE unit_id = $1`,
      [unitId],
    );
    return { receivable: rows[0]?.r ?? 0, credit: rows[0]?.c ?? 0 };
  };
  const payCash = async (unitId: string, amount: number): Promise<string> => {
    const r = await post(acctA, '/payments', {
      method: 'cash',
      received_date: '2026-11-06',
      reference_no: `DG-${tag}-${seq++}`,
      unit_id: unitId,
      amount_vnd: amount,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return String(r.body.id);
  };
  const txnsOf = async (unitId: string) =>
    (
      await owner.query(
        `SELECT kind::text AS kind, amount_vnd::int AS amount, reverses_txn_id::text AS reverses
           FROM payment_txn WHERE unit_id = $1 ORDER BY id`,
        [unitId],
      )
    ).rows as { kind: string; amount: number; reverses: string | null }[];
  const fullName = async (userId: string) =>
    String(
      (
        await owner.query(
          `SELECT p.full_name FROM user_account u JOIN person p ON p.id = u.person_id WHERE u.id = $1`,
          [userId],
        )
      ).rows[0].full_name,
    );
  const notices = async (unitId: string) =>
    (
      await owner.query(`SELECT title, body FROM announcement WHERE unit_id = $1 ORDER BY id`, [
        unitId,
      ])
    ).rows as { title: string; body: string }[];
  /** Runs `fn`, returning the SQLSTATE and constraint it failed with. */
  const dbError = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      return undefined;
    } catch (err) {
      const e = err as { code?: string; constraint?: string };
      return { code: e.code, constraint: e.constraint };
    }
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án đảo giao dịch') RETURNING id`))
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
    periodPrev = await mkPeriod('2026-10', '2026-10-25', '2026-09-26');
    period = await mkPeriod('2026-11', '2026-11-25', '2026-10-26');
    periodNext = await mkPeriod('2026-12', '2026-12-25', '2026-11-26');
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
    acctA = await newSession(['ACCOUNTANT'], bldA);
    acctB = await newSession(['ACCOUNTANT'], bldB);
    techA = await newSession(['TECH'], bldA);
    bqlA = await newSession(['BQL_HEAD'], bldA);
    bqlA2 = await newSession(['BQL_HEAD'], bldA);
    both = await newSession(['ACCOUNTANT', 'BQL_HEAD'], bldA);
    user = acctA.userId;
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });
  // DoD S08: the ledger invariants hold after every test (sums, links, Dư có ≥ 0) for every unit touched.
  afterEach(async () => {
    settings.separation = true;
    settings.bqt = false;
    if (touched.size === 0) return;
    const units = [...touched];
    expect(await tx.run((t) => recon.check(t, units))).toEqual([]);
    const { rows } = await owner.query(
      `SELECT unit_id FROM v_unit_balance WHERE unit_id = ANY($1::bigint[]) AND credit_vnd < 0`,
      [units],
    );
    expect(rows).toEqual([]);
  });

  // ------------------------------------------------------------------ data-model §5.3.1, cases 1–13

  it('ca 1–2: a spent credit_in refuses the reversal with C and the consumed part (409)', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    await spend(u, 20_000);
    const r = await requestReverse(acctA, t);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      code: 'CREDIT_ALREADY_APPLIED',
      credit_in_vnd: 20_000,
      consumed_vnd: 20_000,
    });
    const w = await newUnit();
    const t2 = await payCash(w, 20_000);
    await spend(w, 10_000);
    const r2 = await requestReverse(acctA, t2);
    expect(r2.status).toBe(409);
    expect(r2.body).toMatchObject({ credit_in_vnd: 20_000, consumed_vnd: 10_000 });
    // Nothing was requested or written.
    expect(
      (
        await owner.query(`SELECT 1 FROM adjustment WHERE target_txn_id = ANY($1::bigint[])`, [
          [t, t2],
        ])
      ).rowCount,
    ).toBe(0);
    expect((await txnsOf(u)).map((x) => x.kind)).toEqual(['receipt']);
  });

  it('ca 3: an untouched credit_in is reversed, Dư có 20.000 → 0, one reversal transaction', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    const ok = await reverse(t);
    expect(ok).toMatchObject({ status: 'approved', kind: 'reverse_payment', unit_id: u });
    expect(ok.payment_txn_ids).toHaveLength(1);
    expect(ok.ledger_entry_ids).toHaveLength(1);
    expect(ok.credit_in_vnd).toBe(0);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    expect(await txnsOf(u)).toEqual([
      { kind: 'receipt', amount: 20_000, reverses: null },
      { kind: 'reversal', amount: 20_000, reverses: t },
    ]);
  });

  it('ca 4: a receipt with no credit_in is reversed although other Dư có is spent (C = 0); the debt reopens', async () => {
    const u = await newUnit();
    await payCash(u, 30_000); // X: all Dư có
    await spend(u, 30_000);
    await issuedNotice(u, [10_000], periodPrev);
    const t = await payCash(u, 10_000); // pays the receivable, no credit_in
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    await reverse(t);
    expect(await balances(u)).toEqual({ receivable: 10_000, credit: 0 });
  });

  it('ca 5: an older source covers the spending ⇒ allowed, Dư có 25.000 → 5.000', async () => {
    const u = await newUnit();
    await payCash(u, 30_000);
    const t = await payCash(u, 20_000);
    await spend(u, 25_000);
    expect((await balances(u)).credit).toBe(25_000);
    await reverse(t);
    expect((await balances(u)).credit).toBe(5_000);
  });

  it('ca 6: approving a reversal in parallel with an offset of the same unit ⇒ one of them wins, never both', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    const req = await requestReverse(acctA, t);
    expect(req.status).toBe(201);
    await issuedNotice(u, [20_000]);
    const [approved, offset] = await Promise.all([approve(bqlA, req.body.id), applyCredit(u)]);
    if (approved.status === 200) {
      expect(offset.appliedVnd).toBe(0);
      expect(await balances(u)).toEqual({ receivable: 20_000, credit: 0 });
    } else {
      expect(approved.status, JSON.stringify(approved.body)).toBe(409);
      expect(approved.body.code).toBe('CREDIT_ALREADY_APPLIED');
      expect(offset.appliedVnd).toBe(20_000);
      expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
      expect((await txnsOf(u)).map((x) => x.kind)).toEqual(['receipt']);
    }
  });

  it('ca 7: a move refused at approval (Dư có spent after the request) writes no transaction on either unit', async () => {
    const u = await newUnit();
    const v = await newUnit();
    const t = await payCash(u, 20_000);
    const req = await requestReverse(acctA, t, { kind: 'move_payment', unit_id: v });
    expect(req.status, JSON.stringify(req.body)).toBe(201);
    expect(req.body).toMatchObject({ kind: 'move_payment', unit_id: v, status: 'pending' });
    await spend(u, 20_000);
    const r = await approve(bqlA, req.body.id);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'CREDIT_ALREADY_APPLIED', consumed_vnd: 20_000 });
    expect(await txnsOf(v)).toEqual([]);
    expect((await txnsOf(u)).map((x) => x.kind)).toEqual(['receipt']);
    const row = await owner.query(`SELECT status FROM adjustment WHERE id = $1`, [req.body.id]);
    expect(row.rows[0].status).toBe('pending');
    await post(bqlA, `/adjustments/${req.body.id}/reject`, { reason: 'Dư có đã dùng' }).expect(200);
  });

  it('ca 8 (G3-RV-01): a reversed source is no source ⇒ refused, consumed 20.000', async () => {
    const u = await newUnit();
    const x = await payCash(u, 100_000);
    await reverse(x);
    const t = await payCash(u, 30_000);
    await spend(u, 20_000);
    const r = await requestReverse(acctA, t);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ credit_in_vnd: 30_000, consumed_vnd: 20_000 });
    expect((await balances(u)).credit).toBe(10_000);
  });

  it('ca 9: after an old source is reversed, B is refused and the later D is allowed (Dư có 55.000 → 30.000)', async () => {
    const u = await newUnit();
    const a = await payCash(u, 50_000);
    await reverse(a);
    const b = await payCash(u, 40_000);
    await spend(u, 10_000);
    const d = await payCash(u, 25_000);
    expect((await balances(u)).credit).toBe(55_000);
    expect((await requestReverse(acctA, b)).status).toBe(409);
    await reverse(d);
    expect((await balances(u)).credit).toBe(30_000);
  });

  it('ca 10: a reversed offset (notice replaced) is no spending ⇒ allowed, Dư có 20.000 → 0', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    const { lines } = await issuedNotice(u, [20_000]);
    await applyCredit(u);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    await tx.run((tt) =>
      ledger.reverseNoticeReceivables(tt, {
        unitId: u,
        noticeLineIds: lines,
        periodId: period,
        postedBy: user,
      }),
    );
    expect(await balances(u)).toEqual({ receivable: 0, credit: 20_000 });
    await reverse(t);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
  });

  it('ca 11: a refund spends the Dư có ⇒ the receipt can no longer be reversed', async () => {
    const u = await newUnit();
    const t = await payCash(u, 50_000);
    const h = await requestRefund(acctA, u, 10_000);
    expect(h.status, JSON.stringify(h.body)).toBe(201);
    await approve(bqlA, h.body.id).expect(200);
    const r = await requestReverse(acctA, t);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ credit_in_vnd: 50_000, consumed_vnd: 10_000 });
  });

  it('ca 12: a FR-PAY-17 reclassification is a source ⇒ allowed, Dư có 30.000 → 0', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    await payCash(u, 100_000);
    const adj = await post(acctA, '/adjustments', {
      kind: 'adjust_notice',
      target_notice_id: notice,
      amount_vnd: -20_000,
      reason: 'Sai đơn giá quản lý',
      evidence_file_id: await evidence(acctA),
    });
    expect(adj.status, JSON.stringify(adj.body)).toBe(201);
    const ok = await approve(bqlA, adj.body.id).expect(200);
    expect(ok.body.credit_in_vnd).toBe(20_000);
    const t = await payCash(u, 30_000);
    await spend(u, 20_000, periodPrev);
    expect((await balances(u)).credit).toBe(30_000);
    await reverse(t);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
  });

  it.skipIf(!adminUrl)(
    'ca 13: a reversal line that does not mirror its origin ⇒ the guard refuses and the reconciler reports it',
    async () => {
      const u = await newUnit();
      const a = await payCash(u, 30_000);
      const t = await payCash(u, 20_000);
      // A line written around the insert trigger (session_replication_role = replica), as a broken import would.
      const admin = new Pool({ connectionString: adminUrl });
      const c = await admin.connect();
      try {
        await c.query(`SET session_replication_role = replica`);
        await c.query(
          `INSERT INTO ledger_entry (unit_id, building_id, account, entry_type, amount_vnd, reverses_entry_id,
                                     period_id, posted_by)
           SELECT unit_id, building_id, account, 'reversal', -40000, id, period_id, posted_by
             FROM ledger_entry WHERE txn_id = $1 AND entry_type = 'credit_in'`,
          [a],
        );
      } finally {
        c.release();
        await admin.end();
      }
      expect((await balances(u)).credit).toBe(10_000);
      const r = await requestReverse(acctA, t);
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'CREDIT_ALREADY_APPLIED', consumed_vnd: 10_000 });
      const found = await tx.run((tt) => recon.check(tt, [u]));
      expect(found.map((f) => f.code)).toContain('reversal_mismatch');
      touched.delete(u); // the broken unit is the point of this test
    },
  );

  // ------------------------------------------------------------------ RC-01 (ca 14), RC-07, races

  it('ca 14 (RC-01): an assigned unidentified receipt resolves its unit; spent Dư có ⇒ 409, untouched ⇒ reversed', async () => {
    const unidentified = async (amount: number) => {
      const r = await post(acctA, '/payments', {
        method: 'bank_transfer',
        received_date: '2026-11-06',
        reference_no: `CK-${tag}-${seq++}`,
        building_id: bldA,
        amount_vnd: amount,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.status).toBe('unidentified');
      return String(r.body.id);
    };
    const assign = async (id: string, unitId: string) => {
      const r = await post(acctA, `/payments/${id}/assign`, {
        unit_id: unitId,
        reason: 'Khớp nội dung chuyển khoản',
        evidence_file_id: await evidence(acctA),
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    };
    const q0 = await unidentified(5_000);
    // Not assigned yet: nothing to reverse.
    expect((await requestReverse(acctA, q0)).body.code).toBe('PAYMENT_UNIDENTIFIED');
    const u = await newUnit();
    const q = await unidentified(20_000);
    await assign(q, u);
    await spend(u, 20_000);
    const r = await requestReverse(acctA, q);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'CREDIT_ALREADY_APPLIED', credit_in_vnd: 20_000 });

    const w = await newUnit();
    const q2 = await unidentified(15_000);
    await assign(q2, w);
    const ok = await reverse(q2, { unit_id: w });
    expect(ok.unit_id).toBe(w);
    expect(await balances(w)).toEqual({ receivable: 0, credit: 0 });
    expect(await txnsOf(w)).toEqual([{ kind: 'reversal', amount: 15_000, reverses: q2 }]);
  });

  it('ca 15 (review S83-01): a paid part reclassified into Dư có (FR-PAY-17) blocks reversing its receipt', async () => {
    const reduce = async (notice: string) => {
      const adj = await post(acctA, '/adjustments', {
        kind: 'adjust_notice',
        target_notice_id: notice,
        amount_vnd: -20_000,
        reason: 'Sai đơn giá quản lý',
        evidence_file_id: await evidence(acctA),
      });
      expect(adj.status, JSON.stringify(adj.body)).toBe(201);
      const ok = await approve(bqlA, adj.body.id);
      expect(ok.body.credit_in_vnd).toBe(20_000);
    };
    // One receipt paid it all: reversing it would owe 100.000 on a 80.000 charge and keep the 20.000 Dư có.
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const t = await payCash(u, 100_000);
    await reduce(notice);
    const r = await requestReverse(acctA, t);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      code: 'CREDIT_ALREADY_APPLIED',
      credit_in_vnd: 0,
      consumed_vnd: 20_000,
    });
    expect(await balances(u)).toEqual({ receivable: 0, credit: 20_000 });
    // Another receipt still covers the reclassified part: reversing the first reopens 60.000 ≤ 80.000.
    const w = await newUnit();
    const n2 = await issuedNotice(w, [100_000]);
    const t1 = await payCash(w, 60_000);
    await payCash(w, 40_000);
    await reduce(n2.notice);
    await reverse(t1);
    expect(await balances(w)).toEqual({ receivable: 60_000, credit: 20_000 });
  });

  it('refuses a second reversal of one receipt and a reversal of a reversal (RC-07)', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    const a1 = await requestReverse(acctA, t);
    const a2 = await requestReverse(acctA, t);
    expect([a1.status, a2.status]).toEqual([201, 201]);
    const ok = await approve(bqlA, a1.body.id).expect(200);
    const late = await approve(bqlA, a2.body.id);
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('PAYMENT_ALREADY_REVERSED');
    const again = await requestReverse(acctA, t);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('PAYMENT_ALREADY_REVERSED');
    const ofReversal = await requestReverse(acctA, ok.body.payment_txn_ids[0]);
    expect(ofReversal.status).toBe(422);
    expect(ofReversal.body.code).toBe('TXN_NOT_RECEIPT');
    await post(bqlA, `/adjustments/${a2.body.id}/reject`, { reason: 'Trùng đề nghị' }).expect(200);
  });

  it('two approvals of two requests on one receipt in parallel ⇒ exactly one 200, the other 409', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    const a1 = await requestReverse(acctA, t);
    const a2 = await requestReverse(acctA, t);
    const results = await Promise.all([approve(bqlA, a1.body.id), approve(bqlA2, a2.body.id)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses, JSON.stringify(results.map((r) => r.body))).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.body.code).toBe('PAYMENT_ALREADY_REVERSED');
    expect((await txnsOf(u)).filter((x) => x.kind === 'reversal')).toHaveLength(1);
    const loser = results[0]!.status === 409 ? a1.body.id : a2.body.id;
    await post(bqlA, `/adjustments/${loser}/reject`, { reason: 'Trùng đề nghị' }).expect(200);
  });

  it('refuses at the database a second reversal of a receipt or of a ledger line (23505, RC-07)', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    const ok = await reverse(t);
    const rev = ok.payment_txn_ids[0] as string;
    const dupTxn = await dbError(() =>
      owner.query(
        `INSERT INTO payment_txn (kind, unit_id, building_id, amount_vnd, method, reference_no, received_date,
                                  payer_name, receipt_no, reverses_txn_id, reason, dup_fingerprint, recorded_by)
         SELECT kind, unit_id, building_id, amount_vnd, method, reference_no, received_date, payer_name,
                receipt_no || '-X', reverses_txn_id, reason, dup_fingerprint, recorded_by
           FROM payment_txn WHERE id = $1`,
        [rev],
      ),
    );
    expect(dupTxn).toEqual({ code: '23505', constraint: 'payment_txn_reverses_key' });
    const dupLine = await dbError(() =>
      owner.query(
        `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd, txn_id,
                                   adjustment_id, reverses_entry_id, period_id, posted_by)
         SELECT unit_id, building_id, account, receivable_id, entry_type, amount_vnd, txn_id, adjustment_id,
                reverses_entry_id, period_id, posted_by
           FROM ledger_entry WHERE id = $1`,
        [ok.ledger_entry_ids[0]],
      ),
    );
    // The insert trigger (one live reversal per line) refuses first; ledger_entry_reverses_key is the backstop.
    expect(['23505', '23514']).toContain(dupLine?.code);
  });

  // ------------------------------------------------------------------ move_payment (seq-04, EX-405)

  it('moves a receipt to the right unit: debts of both units and a notice to each, without staff names', async () => {
    const u = await newUnit();
    const v = await newUnit();
    await issuedNotice(u, [50_000]);
    const t = await payCash(u, 80_000); // 50.000 allocation + 30.000 Dư có
    await issuedNotice(v, [60_000]);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 30_000 });
    const req = await requestReverse(acctA, t, { kind: 'move_payment', unit_id: v });
    expect(req.status, JSON.stringify(req.body)).toBe(201);
    const ok = await approve(bqlA, req.body.id);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ status: 'approved', kind: 'move_payment', unit_id: v });
    expect(ok.body.payment_txn_ids).toHaveLength(2);
    expect(ok.body.credit_in_vnd).toBe(0);
    expect(await balances(u)).toEqual({ receivable: 50_000, credit: 0 });
    expect(await balances(v)).toEqual({ receivable: 0, credit: 20_000 });
    expect((await txnsOf(u)).map((x) => x.kind)).toEqual(['receipt', 'reversal']);
    expect(await txnsOf(v)).toEqual([{ kind: 'receipt', amount: 80_000, reverses: null }]);

    const nu = await notices(u);
    const nv = await notices(v);
    // G4: the original receipt already told the unit (`Đã ghi nhận khoản thu`).
    expect(nu.map((n) => n.title)).toEqual(['Đã ghi nhận khoản thu', 'Đảo giao dịch ghi nhầm căn']);
    expect(nv.map((n) => n.title)).toEqual(['Ghi nhận khoản thu cho căn của bạn']);
    const names = [await fullName(acctA.userId), await fullName(bqlA.userId)];
    for (const n of [...nu, ...nv]) {
      for (const name of names) expect(n.body).not.toContain(name);
      expect(n.body).not.toContain('Ghi nhầm căn khi thu'); // the reason stays internal
    }
    // The unit that got the money by mistake is not told where it went.
    const vCode = (await owner.query(`SELECT code FROM unit WHERE id = $1`, [v])).rows[0].code;
    expect(nu[1]!.body).not.toContain(vCode);
  });

  it('refuses a move to another building or to the same unit (422)', async () => {
    const u = await newUnit();
    const elsewhere = await newUnit(bldB);
    const t = await payCash(u, 20_000);
    const r1 = await requestReverse(acctA, t, { kind: 'move_payment', unit_id: elsewhere });
    expect(r1.status).toBe(422);
    expect(r1.body.code).toBe('UNIT_BUILDING_MISMATCH');
    const r2 = await requestReverse(acctA, t, { kind: 'move_payment', unit_id: u });
    expect(r2.status).toBe(422);
    expect(r2.body.code).toBe('SAME_UNIT');
    const r3 = await requestReverse(acctA, t, { amount_vnd: 19_000 });
    expect(r3.status).toBe(422);
    expect(r3.body.code).toBe('AMOUNT_MISMATCH');
  });

  it('keeps maker ≠ approver and building scope (NT-D2, FR-AUTH-04)', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    expect((await requestReverse(techA, t)).status).toBe(403);
    expect((await requestReverse(acctB, t)).status).toBe(404);
    const req = await requestReverse(both, t);
    expect(req.status).toBe(201);
    await approve(both, req.body.id).expect(403);
    await approve(acctA, req.body.id).expect(403);
    await approve(bqlA, req.body.id).expect(200);
  });

  it('books the reversal in the earliest open period when the receipt period is closed (FR-PAY-14)', async () => {
    const u = await newUnit();
    const t = await payCash(u, 20_000);
    const req = await requestReverse(acctA, t);
    expect(req.status).toBe(201);
    await owner.query(`UPDATE billing_period SET financial_closed_at = now() WHERE id = $1`, [
      period,
    ]);
    try {
      const ok = await approve(bqlA, req.body.id);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.booking_period_id).toBe(periodNext);
      const { rows } = await owner.query(
        `SELECT DISTINCT period_id::text AS p FROM ledger_entry WHERE adjustment_id = $1`,
        [req.body.id],
      );
      expect(rows).toEqual([{ p: periodNext }]);
    } finally {
      await owner.query(`UPDATE billing_period SET financial_closed_at = NULL WHERE id = $1`, [
        period,
      ]);
    }
  });

  // ------------------------------------------------------------------ refund (AF-010, api §9.4a)

  it('refunds from Dư có: reason and evidence required, pending refunds hold the Dư có, approval re-checks it', async () => {
    const u = await newUnit();
    await payCash(u, 50_000);
    const noReason = await requestRefund(acctA, u, 10_000, { reason: ' ' });
    expect(noReason.status).toBe(422);
    expect(noReason.body.code).toBe('REASON_REQUIRED');
    const noEvidence = await requestRefund(acctA, u, 10_000, { evidence_file_id: undefined });
    expect(noEvidence.status).toBe(422);
    expect(noEvidence.body.code).toBe('EVIDENCE_REQUIRED');
    expect((await requestRefund(techA, u, 10_000)).status).toBe(403);
    const over = await requestRefund(acctA, u, 60_000);
    expect(over.status).toBe(422);
    expect(over.body.code).toBe('REFUND_EXCEEDS_CREDIT');

    const r1 = await requestRefund(acctA, u, 30_000);
    expect(r1.status, JSON.stringify(r1.body)).toBe(201);
    expect(r1.body).toMatchObject({ kind: 'refund', status: 'pending', amount_vnd: 30_000 });
    const r2 = await requestRefund(acctA, u, 30_000); // 50.000 − 30.000 pending
    expect(r2.status).toBe(422);
    expect(r2.body.code).toBe('REFUND_EXCEEDS_CREDIT');

    // The Dư có shrinks while r1 waits: the approval re-reads it under the unit lock.
    await spend(u, 40_000);
    const late = await approve(bqlA, r1.body.id);
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('REFUND_EXCEEDS_CREDIT');
    expect((await balances(u)).credit).toBe(10_000);
    await post(bqlA, `/adjustments/${r1.body.id}/reject`, { reason: 'Dư có đã dùng' }).expect(200);

    const r3 = await requestRefund(acctA, u, 10_000);
    expect(r3.status).toBe(201);
    await approve(acctA, r3.body.id).expect(403);
    const ok = await approve(bqlA, r3.body.id);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.payment_txn_ids).toHaveLength(1);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    expect((await txnsOf(u)).map((x) => [x.kind, x.amount])).toEqual([
      ['receipt', 50_000],
      ['refund', 10_000],
    ]);
    const n = await notices(u);
    expect(n.map((x) => x.title)).toEqual(['Đã ghi nhận khoản thu', 'Hoàn tiền từ Dư có']);
    expect(n[1]!.body).not.toContain(await fullName(bqlA.userId));
  });

  it('D-134 (4): open debt is offset by the Dư có first; only the rest is refunded, and never while debt remains', async () => {
    // Dư có 50.000 and a debt of 30.000 side by side (a notice booked without the offset).
    const u = await newUnit();
    await payCash(u, 50_000);
    await issuedNotice(u, [30_000]);
    expect(await balances(u)).toEqual({ receivable: 30_000, credit: 50_000 });
    // Only 20.000 is refundable: the debt takes 30.000 of the Dư có first.
    const tooMuch = await requestRefund(acctA, u, 30_000);
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.code).toBe('REFUND_UNIT_HAS_DEBT');
    const r = await requestRefund(acctA, u, 20_000);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const ok = await approve(bqlA, r.body.id);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    expect((await notices(u)).at(-1)!.body).toContain('đã được bù vào nợ');
    const lines = (
      await owner.query(
        `SELECT entry_type::text AS t, amount_vnd::int AS a FROM ledger_entry
          WHERE unit_id = $1 AND entry_type IN ('credit_apply', 'refund') ORDER BY id`,
        [u],
      )
    ).rows.map((x) => [x.t, x.a]);
    expect(lines).toEqual([
      ['credit_apply', -30_000],
      ['credit_apply', -30_000],
      ['refund', -20_000],
    ]);

    // Debt larger than the Dư có: nothing is refundable at all.
    const v = await newUnit();
    await payCash(v, 10_000);
    await issuedNotice(v, [30_000]);
    const none = await requestRefund(acctA, v, 5_000);
    expect(none.status).toBe(422);
    expect(none.body.code).toBe('REFUND_UNIT_HAS_DEBT');

    // A debt that appears while the refund waits: the approval offsets first, then refuses and rolls back.
    const w = await newUnit();
    await payCash(w, 50_000);
    const late = await requestRefund(acctA, w, 30_000);
    expect(late.status).toBe(201);
    await issuedNotice(w, [80_000]);
    const refused = await approve(bqlA, late.body.id);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('REFUND_UNIT_HAS_DEBT');
    expect(await balances(w)).toEqual({ receivable: 80_000, credit: 50_000 });
    expect((await txnsOf(w)).map((x) => x.kind)).toEqual(['receipt']);
  });

  it('#164: refund evidence is read by its requester and by the approvers of the building only, and the read is audited', async () => {
    const u = await newUnit();
    await payCash(u, 20_000);
    const r = await requestRefund(acctA, u, 5_000);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const file = String(
      (await owner.query(`SELECT evidence_file_id AS f FROM adjustment WHERE id = $1`, [r.body.id]))
        .rows[0].f,
    );
    const read = (s: Session) => http().get(`/api/v1/files/${file}`).set('Cookie', s.cookie);
    const other = await newSession(['ACCOUNTANT'], bldA);
    // Allowed (the file has no content on disk, so not a 200, but never a 404): requester, BQL head, both roles.
    expect((await read(acctA)).status).not.toBe(404);
    expect((await read(bqlA)).status).not.toBe(404);
    expect((await read(both)).status).not.toBe(404);
    // Hidden: another accountant who is not the requester, a technician, an accountant of another building.
    await read(other).expect(404);
    await read(techA).expect(404);
    await read(acctB).expect(404);
    const reads = await owner.query(
      `SELECT actor_user_id::text AS actor FROM audit_log
        WHERE action = 'payment.evidence_read' AND object_id = $1 ORDER BY id`,
      [file],
    );
    expect(reads.rows.map((x) => x.actor)).toEqual([acctA.userId, bqlA.userId, both.userId]);
  });
});
