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
// Not on the public surface: the app wires ClosedBqtStepFlag, so the BQT step is opened here for the test only.
import { BqtStepFlag } from '../../src/auth/policy';
import { LedgerReconciler, LedgerService } from '../../src/modules/pay';
import { ProjectReader } from '../../src/modules/res';
import { ApprovalSettingsPort, Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S08-1: adjustment request/approval against a real PostgreSQL, through the HTTP API (FR-PAY-11, 13, 14,
// 16, 17; api §9.4; NT-D2; D-083). After every test the ledger invariants hold for every unit touched.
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
const PASSWORD = ['mat-khau', 'dieu-chinh', '12345'].join('-');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('PAY: adjustments (T08-S08-1)', { timeout: 120_000 }, () => {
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
  let periodOld: string; // 2026-09, financially closed during a test
  let periodMid: string; // 2026-10, open
  let period: string; // 2026-11, open (current)
  let user: string;
  let acctA: Session;
  let acctB: Session;
  let techA: Session;
  let bqlA: Session;
  let bqtA: Session;
  let both: Session; // ACCOUNTANT + BQL_HEAD in A: the maker who could approve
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
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);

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
          [building, `D${tag}${seq++}`],
        )
      ).rows[0].id,
    );
    touched.add(id);
    return id;
  };

  /**
   * An issued notice with one receivable per amount, booked through the S06-1 ledger gate (never a direct
   * ledger insert). The notice row itself is FEE's fixture.
   */
  const issuedNotice = async (
    unitId: string,
    amounts: number[],
    opts: { building?: string; periodId?: string; draft?: boolean } = {},
  ) => {
    const building = opts.building ?? bldA;
    const periodId = opts.periodId ?? period;
    const notice = String(
      (
        await owner.query(
          `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by, due_date)
           VALUES ($1, $2, $3, $4, '2026-11-20') RETURNING id`,
          [unitId, building, periodId, user],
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
          buildingId: building,
          periodId,
          feeTypeId: fee.management!,
          noticeLineId: line,
          amountVnd: amount,
          dueDate: '2026-11-20',
          postedBy: user,
        }),
      );
      receivables.push(posted.receivableId);
    }
    if (!opts.draft) {
      await owner.query(
        `UPDATE fee_notice SET status = 'issued', issued_at = now(), issued_by = $2 WHERE id = $1`,
        [notice, user],
      );
    }
    return { notice, receivables };
  };

  async function evidence(s: Session, building = bldA): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
       VALUES ($1, $2, $3, 'application/pdf', 10, 'evidence', $4) RETURNING id`,
      [building, `k-${randomUUID()}`, '0'.repeat(64), s.userId],
    );
    return String(rows[0].id);
  }

  /** POST /adjustments with a fresh evidence file of the caller unless the body names one. */
  const requestAdj = (
    s: Session,
    body: Record<string, unknown>,
    key: string | null = randomUUID(),
  ) => ({
    expect: async (status: number) =>
      post(
        s,
        '/adjustments',
        {
          kind: 'adjust_notice',
          reason: 'Sai đơn giá quản lý',
          evidence_file_id: await evidence(s),
          ...body,
        },
        key,
      ).expect(status),
  });

  const balances = async (unitId: string) => {
    const { rows } = await owner.query(
      `SELECT receivable_vnd::int AS r, credit_vnd::int AS c FROM v_unit_balance WHERE unit_id = $1`,
      [unitId],
    );
    return { receivable: rows[0]?.r ?? 0, credit: rows[0]?.c ?? 0 };
  };
  const payCash = (unitId: string, amount: number) =>
    post(acctA, '/payments', {
      method: 'cash',
      received_date: '2026-11-06',
      reference_no: `DC-${tag}-${seq++}`,
      unit_id: unitId,
      amount_vnd: amount,
    }).expect(201);

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án điều chỉnh') RETURNING id`))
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
    periodOld = await mkPeriod('2026-09', '2026-09-25', '2026-08-26');
    periodMid = await mkPeriod('2026-10', '2026-10-25', '2026-09-26');
    period = await mkPeriod('2026-11', '2026-11-25', '2026-10-26');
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
    bqtA = await newSession(['BQT_REP'], bldA);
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

  it('refuses a request without reason, evidence or key, a missing kind, and outsiders (FR-PAY-11)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const base = { target_notice_id: notice, amount_vnd: -10_000 };
    const r1 = await requestAdj(acctA, { ...base, reason: '  ' }).expect(422);
    expect(r1.body.code).toBe('REASON_REQUIRED');
    const r2 = await requestAdj(acctA, { ...base, evidence_file_id: undefined }).expect(422);
    expect(r2.body.code).toBe('EVIDENCE_REQUIRED');
    await requestAdj(acctA, base, null).expect(400);
    const r3 = await requestAdj(acctA, { ...base, kind: 'negative_to_credit' }).expect(422);
    expect(r3.body.code).toBe('KIND_NOT_SUPPORTED');
    const r4 = await requestAdj(acctA, { ...base, amount_vnd: 0 }).expect(422);
    expect(r4.body.code).toBe('INVALID_AMOUNT');
    await requestAdj(techA, base).expect(403);
    await requestAdj(acctB, base).expect(404);
    const r5 = await requestAdj(acctA, { ...base, amount_vnd: -100_001 }).expect(422);
    expect(r5.body.code).toBe('ADJUSTMENT_EXCEEDS_CHARGE');
    const { rows } = await owner.query(
      `SELECT count(*)::int AS n FROM adjustment WHERE target_notice_id = $1`,
      [notice],
    );
    expect(rows[0].n).toBe(0);
  });

  it('needs a receivable for a notice with several lines, and refuses a draft notice', async () => {
    const u = await newUnit();
    const { notice, receivables } = await issuedNotice(u, [50_000, 70_000]);
    const r1 = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: 5_000 }).expect(422);
    expect(r1.body.code).toBe('TARGET_RECEIVABLE_REQUIRED');
    const other = await issuedNotice(await newUnit(), [10_000]);
    const r2 = await requestAdj(acctA, {
      target_notice_id: notice,
      target_receivable_id: other.receivables[0],
      amount_vnd: 5_000,
    }).expect(422);
    expect(r2.body.code).toBe('TARGET_RECEIVABLE_MISMATCH');
    const ok = await requestAdj(acctA, {
      target_notice_id: notice,
      target_receivable_id: receivables[1],
      amount_vnd: 5_000,
    }).expect(201);
    expect(ok.body).toMatchObject({ status: 'pending', target_receivable_id: receivables[1] });
    const draft = await issuedNotice(await newUnit(), [10_000], { draft: true });
    const r3 = await requestAdj(acctA, {
      target_notice_id: draft.notice,
      amount_vnd: 1_000,
    }).expect(409);
    expect(r3.body.code).toBe('NOTICE_NOT_ISSUED');
  });

  it('never lets the maker approve or reject while separation is on (NT-D2, FR-AUTH-04)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const adj = await requestAdj(both, { target_notice_id: notice, amount_vnd: -10_000 }).expect(
      201,
    );
    const r = await post(both, `/adjustments/${adj.body.id}/approve`).expect(403);
    expect(r.body.code).toBe('SEPARATION_OF_DUTIES');
    await post(both, `/adjustments/${adj.body.id}/reject`, { reason: 'Tự từ chối' }).expect(403);
    // The accountant (request only) cannot approve either.
    await post(acctA, `/adjustments/${adj.body.id}/approve`).expect(403);
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
    const ok = await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(200);
    expect(ok.body.status).toBe('approved');
    expect(await balances(u)).toEqual({ receivable: 90_000, credit: 0 });
  });

  it('posts an increase on approval and tells the resident with the original notice (FR-PAY-11, 16)', async () => {
    const u = await newUnit();
    const { notice, receivables } = await issuedNotice(u, [100_000]);
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: 50_000 }).expect(
      201,
    );
    expect(adj.body).toMatchObject({
      kind: 'adjust_notice',
      status: 'pending',
      unit_id: u,
      target_notice_id: notice,
      target_receivable_id: receivables[0],
      origin_period_id: period,
      booking_period_id: null,
      amount_vnd: 50_000,
      ledger_entry_ids: [],
      credit_in_vnd: 0,
    });
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
    const ok = await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(200);
    expect(ok.body).toMatchObject({
      status: 'approved',
      booking_period_id: period,
      credit_in_vnd: 0,
    });
    expect(ok.body.ledger_entry_ids).toHaveLength(1);
    expect(await balances(u)).toEqual({ receivable: 150_000, credit: 0 });
    const { rows } = await owner.query(
      `SELECT kind, fee_notice_id, body FROM announcement WHERE fee_notice_id = $1`,
      [notice],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('adjustment');
    expect(rows[0].body).not.toContain('Sai đơn giá');
    // A decided request cannot be decided again.
    const again = await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(409);
    expect(again.body.code).toBe('ADJUSTMENT_NOT_PENDING');
  });

  it('turns a decrease below what was paid into Dư có (D-083, FR-PAY-17)', async () => {
    const u = await newUnit();
    const { notice, receivables } = await issuedNotice(u, [80_000]);
    await payCash(u, 80_000);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: -20_000 }).expect(
      201,
    );
    const ok = await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(200);
    expect(ok.body).toMatchObject({ status: 'approved', credit_in_vnd: 20_000 });
    expect(ok.body.ledger_entry_ids).toHaveLength(3);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 20_000 });
    const lines = await owner.query(
      `SELECT account, entry_type, amount_vnd::int AS a, txn_id FROM ledger_entry
       WHERE adjustment_id = $1 ORDER BY id`,
      [adj.body.id],
    );
    expect(lines.rows).toEqual([
      { account: 'receivable', entry_type: 'adjustment', a: -20_000, txn_id: null },
      { account: 'receivable', entry_type: 'adjustment', a: 20_000, txn_id: null },
      { account: 'unit_credit', entry_type: 'credit_in', a: 20_000, txn_id: null },
    ]);
    const bal = await owner.query(
      `SELECT balance_vnd::int AS b FROM v_receivable_balance WHERE receivable_id = $1`,
      [receivables[0]],
    );
    expect(bal.rows[0].b).toBe(0);
  });

  it('waits for the BQT step when it is on; BQT sees the request only after step 1 (FR-PAY-13)', async () => {
    settings.bqt = true;
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: -30_000 }).expect(
      201,
    );
    const seen0 = await get(bqtA, `/adjustments?unit_id=${u}`).expect(200);
    expect(seen0.body.items).toEqual([]);
    await post(bqtA, `/adjustments/${adj.body.id}/approve`).expect(403);
    const s1 = await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(200);
    expect(s1.body).toMatchObject({ status: 'pending_bqt', ledger_entry_ids: [] });
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
    const seen1 = await get(bqtA, `/adjustments?status=pending_bqt&unit_id=${u}`).expect(200);
    expect(seen1.body.items.map((i: { id: string }) => i.id)).toEqual([adj.body.id]);
    await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(403);
    const s2 = await post(bqtA, `/adjustments/${adj.body.id}/approve`).expect(200);
    expect(s2.body.status).toBe('approved');
    expect(s2.body.ledger_entry_ids).toHaveLength(1);
    expect(await balances(u)).toEqual({ receivable: 70_000, credit: 0 });
  });

  it('rejects only with a reason and then refuses approval (FR-PAY-13)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: -10_000 }).expect(
      201,
    );
    const r1 = await post(bqlA, `/adjustments/${adj.body.id}/reject`, { reason: ' ' }).expect(422);
    expect(r1.body.code).toBe('REASON_REQUIRED');
    const r2 = await post(bqlA, `/adjustments/${adj.body.id}/reject`, {
      reason: 'Thiếu biên bản',
    }).expect(200);
    expect(r2.body).toMatchObject({ status: 'rejected', ledger_entry_ids: [] });
    await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(409);
    const listed = await get(acctA, `/adjustments?status=rejected&unit_id=${u}`).expect(200);
    expect(listed.body.items.map((i: { id: string }) => i.id)).toEqual([adj.body.id]);
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
  });

  it('books in the earliest open period when the origin period is closed (FR-PAY-14)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000], { periodId: periodOld });
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: -40_000 }).expect(
      201,
    );
    expect(adj.body.origin_period_id).toBe(periodOld);
    await owner.query(`UPDATE billing_period SET financial_closed_at = now() WHERE id = $1`, [
      periodOld,
    ]);
    try {
      const ok = await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(200);
      expect(ok.body).toMatchObject({ origin_period_id: periodOld, booking_period_id: periodMid });
      const { rows } = await owner.query(
        `SELECT DISTINCT period_id FROM ledger_entry WHERE adjustment_id = $1`,
        [adj.body.id],
      );
      expect(rows.map((r) => String(r.period_id))).toEqual([periodMid]);
    } finally {
      await owner.query(`UPDATE billing_period SET financial_closed_at = NULL WHERE id = $1`, [
        periodOld,
      ]);
    }
    expect(await balances(u)).toEqual({ receivable: 60_000, credit: 0 });
  });

  it('refuses approval when the notice was replaced meanwhile (FR-PAY-12)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: 10_000 }).expect(
      201,
    );
    await owner.query(`UPDATE fee_notice SET status = 'replaced' WHERE id = $1`, [notice]);
    const r = await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(409);
    expect(r.body.code).toBe('NOTICE_NOT_ISSUED');
    // The decision rolled back with the posting: the request is still pending.
    const { rows } = await owner.query(`SELECT status FROM adjustment WHERE id = $1`, [
      adj.body.id,
    ]);
    expect(rows[0].status).toBe('pending');
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
  });

  it('re-checks the charge at the final step: two decreases cannot exceed it together', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const a1 = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: -60_000 }).expect(
      201,
    );
    const a2 = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: -60_000 }).expect(
      201,
    );
    await post(bqlA, `/adjustments/${a1.body.id}/approve`).expect(200);
    const r = await post(bqlA, `/adjustments/${a2.body.id}/approve`).expect(409);
    expect(r.body.code).toBe('ADJUSTMENT_EXCEEDS_CHARGE');
    expect(await balances(u)).toEqual({ receivable: 40_000, credit: 0 });
  });

  it('replays the same key and body, and refuses the key with another body (api §2 AF-023)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const key = randomUUID();
    const file = await evidence(acctA);
    const body = { target_notice_id: notice, amount_vnd: -5_000, evidence_file_id: file };
    const first = await requestAdj(acctA, body, key).expect(201);
    const second = await requestAdj(acctA, body, key).expect(201);
    expect(second.body.id).toBe(first.body.id);
    await requestAdj(acctA, { ...body, amount_vnd: -6_000 }, key).expect(422);
    const { rows } = await owner.query(
      `SELECT count(*)::int AS n FROM adjustment WHERE target_notice_id = $1`,
      [notice],
    );
    expect(rows[0].n).toBe(1);
    const approveKey = randomUUID();
    const a1 = await post(bqlA, `/adjustments/${first.body.id}/approve`, {}, approveKey).expect(
      200,
    );
    const a2 = await post(bqlA, `/adjustments/${first.body.id}/approve`, {}, approveKey).expect(
      200,
    );
    expect(a2.body.ledger_entry_ids).toEqual(a1.body.ledger_entry_ids);
    expect(await balances(u)).toEqual({ receivable: 95_000, credit: 0 });
  });

  it('lists only within the caller’s buildings', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: 1_000 }).expect(
      201,
    );
    const mine = await get(acctA, `/adjustments?unit_id=${u}`).expect(200);
    expect(mine.body.items.map((i: { id: string }) => i.id)).toEqual([adj.body.id]);
    const theirs = await get(acctB, `/adjustments?unit_id=${u}`).expect(200);
    expect(theirs.body.items).toEqual([]);
    await get(techA, '/adjustments').expect(403);
    await post(bqlA, `/adjustments/${adj.body.id}/reject`, { reason: 'Dọn dữ liệu thử' }).expect(
      200,
    );
  });

  it('replays a decision after the step moved on (BQT on, review S81-01)', async () => {
    settings.bqt = true;
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const adj = await requestAdj(acctA, { target_notice_id: notice, amount_vnd: -10_000 }).expect(
      201,
    );
    const k1 = randomUUID();
    const s1 = await post(bqlA, `/adjustments/${adj.body.id}/approve`, {}, k1).expect(200);
    expect(s1.body.status).toBe('pending_bqt');
    // The step is now 2; the BQL replay still gets its stored response, not 403.
    const again = await post(bqlA, `/adjustments/${adj.body.id}/approve`, {}, k1).expect(200);
    expect(again.body).toEqual(s1.body);
    const k2 = randomUUID();
    const r = await post(
      bqtA,
      `/adjustments/${adj.body.id}/reject`,
      { reason: 'Không đủ căn cứ' },
      k2,
    ).expect(200);
    expect(r.body.status).toBe('rejected');
    const r2 = await post(
      bqtA,
      `/adjustments/${adj.body.id}/reject`,
      { reason: 'Không đủ căn cứ' },
      k2,
    ).expect(200);
    expect(r2.body).toEqual(r.body);
    // A new decision on a closed request is a conflict, not a permission error.
    const late = await post(bqtA, `/adjustments/${adj.body.id}/approve`).expect(409);
    expect(late.body.code).toBe('ADJUSTMENT_NOT_PENDING');
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
  });

  it('refuses at the database an adjustment born approved or an unlinked adjustment line (review S81-03)', async () => {
    const u = await newUnit();
    const { notice, receivables } = await issuedNotice(u, [100_000]);
    const file = await evidence(acctA);
    expect(
      await sqlState(() =>
        pool.query(
          `INSERT INTO adjustment (kind, unit_id, building_id, target_notice_id, target_receivable_id,
             origin_period_id, booking_period_id, amount_vnd, reason, evidence_file_id, requested_by, status)
           VALUES ('adjust_notice', $1, $2, $3, $4, $5, $5, -10000, 'x', $6, $7, 'approved')`,
          [u, bldA, notice, receivables[0], period, file, acctA.userId],
        ),
      ),
    ).toBe('23001');
    expect(
      await sqlState(() =>
        pool.query(
          `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd, period_id, posted_by)
           VALUES ($1, $2, 'receivable', $3, 'adjustment', -10000, $4, $5)`,
          [u, bldA, receivables[0], period, acctA.userId],
        ),
      ),
    ).toBe('23514');
  });
});
