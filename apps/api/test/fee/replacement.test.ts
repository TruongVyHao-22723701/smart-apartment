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

// T08-S08-2: replacement of an issued notice with no collection (FR-PAY-12, AF-003, D-075) against a real
// PostgreSQL, through the HTTP API. After every test the ledger invariants hold for every unit touched.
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
const PASSWORD = ['mat-khau', 'thay-the', '12345'].join('-');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('FEE: notice replacement (T08-S08-2)', { timeout: 120_000 }, () => {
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
  let period: string; // 2026-11, open (current)
  let user: string;
  let acctA: Session;
  let acctB: Session;
  let acct2: Session; // a second accountant of A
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
  const patch = (s: Session, url: string, body: object) =>
    http()
      .patch(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .send(body);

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
      reference_no: `TT-${tag}-${seq++}`,
      unit_id: unitId,
      amount_vnd: amount,
    }).expect(201);

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án thay thế') RETURNING id`))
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
    period = await mkPeriod('2026-11', '2026-11-25', '2026-10-26');
    for (const r of (await owner.query(`SELECT id, code FROM fee_type`)).rows)
      fee[r.code] = String(r.id);
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({
            write: (c, _e, done) => {
              if (process.env.FEE_DEBUG) process.stderr.write(c);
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
    acct2 = await newSession(['ACCOUNTANT'], bldA);
    techA = await newSession(['TECH'], bldA);
    bqlA = await newSession(['BQL_HEAD'], bldA);
    bqtA = await newSession(['BQT_REP'], bldA);
    both = await newSession(['ACCOUNTANT', 'BQL_HEAD'], bldA);
    user = acctA.userId;
  }, 120_000);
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

  /** Runs the whole chain on a replacement draft: submit (acctA) → review (bqlA) → approve (bqlA). */
  const approveChain = async (id: string) => {
    await post(acctA, `/fee-notices/${id}/submit`).expect(200);
    await post(bqlA, `/fee-notices/${id}/review`).expect(200);
    return post(bqlA, `/fee-notices/${id}/approve`).expect(200);
  };
  const statusOf = async (id: string) =>
    String((await owner.query(`SELECT status FROM fee_notice WHERE id = $1`, [id])).rows[0].status);
  const receivableBalance = async (id: string) =>
    Number(
      (
        await owner.query(`SELECT balance_vnd FROM v_receivable_balance WHERE receivable_id = $1`, [
          id,
        ])
      ).rows[0].balance_vnd,
    );
  const reversals = async (unitId: string) =>
    Number(
      (
        await owner.query(
          `SELECT count(*)::int AS n FROM ledger_entry WHERE unit_id = $1 AND entry_type = 'reversal'`,
          [unitId],
        )
      ).rows[0].n,
    );

  it('replaces an issued notice: draft, edit, approve, issue in one transaction (FR-PAY-12)', async () => {
    const u = await newUnit();
    const { notice, receivables } = await issuedNotice(u, [100_000, 40_000]);
    const draft = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    expect(draft.body).toMatchObject({
      status: 'draft',
      batch_id: null,
      replaces_notice_id: notice,
      version: 2,
      total_vnd: 140_000,
      due_date: '2026-11-20',
      steps: [],
    });
    expect(draft.body.lines).toHaveLength(2);
    const id = String(draft.body.id);
    const edited = await patch(acctA, `/fee-notices/${id}`, {
      line_edits: [
        { line_id: draft.body.lines[0].id, amount_vnd: 80_000, reason: 'Sai diện tích' },
      ],
    }).expect(200);
    expect(edited.body.total_vnd).toBe(120_000);
    // The old notice stays issued and owed until the new one is issued.
    expect(await statusOf(notice)).toBe('issued');
    expect(await balances(u)).toEqual({ receivable: 140_000, credit: 0 });
    const issueEarly = await post(bqlA, `/fee-notices/${id}/issue`).expect(409);
    expect(issueEarly.body.code).toBe('NOTICE_NOT_APPROVED');

    const approved = await approveChain(id);
    expect(approved.body).toMatchObject({ status: 'approved', submitted_by: acctA.userId });
    expect(approved.body.steps).toMatchObject([{ step: 1, status: 'approved' }]);
    await post(bqlA, `/fee-notices/${id}/issue`, {}, null).expect(400);
    const key = randomUUID();
    const issued = await post(bqlA, `/fee-notices/${id}/issue`, {}, key).expect(200);
    expect(issued.body).toMatchObject({ status: 'issued', total_vnd: 120_000 });
    expect(await statusOf(notice)).toBe('replaced');
    for (const r of receivables) expect(await receivableBalance(r)).toBe(0);
    expect(await balances(u)).toEqual({ receivable: 120_000, credit: 0 });
    expect(await reversals(u)).toBe(2);
    const { rows: ann } = await owner.query(
      `SELECT kind, body FROM announcement WHERE fee_notice_id = $1`,
      [id],
    );
    expect(ann).toHaveLength(1);
    expect(ann[0].body).toContain('120.000');
    // Replay: same answer, nothing posted twice.
    const again = await post(bqlA, `/fee-notices/${id}/issue`, {}, key).expect(200);
    expect(again.body.status).toBe('issued');
    expect(await reversals(u)).toBe(2);
    expect(await balances(u)).toEqual({ receivable: 120_000, credit: 0 });
    // A replaced notice is final: no second replacement of it, no adjustment on it.
    const r2 = await post(acctA, `/fee-notices/${notice}/replacement`).expect(409);
    expect(r2.body.code).toBe('NOTICE_NOT_ISSUED');
    const { rows: audit } = await owner.query(
      `SELECT action FROM audit_log WHERE object_type = 'fee_notice' AND object_id IN ($1, $2) ORDER BY id`,
      [notice, id],
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'fee_notice.replacement_draft',
        'fee_notice.edit',
        'fee_notice.submit',
        'fee_notice.review',
        'fee_notice.approve',
        'fee_notice.issue_replacement',
        'fee_notice.replaced',
      ]),
    );
  });

  it('refuses a notice that has a receipt, also when it arrives between approval and issue', async () => {
    const paid = await newUnit();
    const p = await issuedNotice(paid, [100_000]);
    await payCash(paid, 10_000);
    const r1 = await post(acctA, `/fee-notices/${p.notice}/replacement`).expect(409);
    expect(r1.body.code).toBe('NOTICE_COLLECTED');

    const u = await newUnit();
    const { notice, receivables } = await issuedNotice(u, [100_000]);
    const draft = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    await approveChain(draft.body.id);
    await payCash(u, 30_000); // the receipt lands on the old receivable
    const r2 = await post(bqlA, `/fee-notices/${draft.body.id}/issue`).expect(409);
    expect(r2.body.code).toBe('NOTICE_COLLECTED');
    // Rolled back: old still issued and paid down, new still approved, no reversal.
    expect(await statusOf(notice)).toBe('issued');
    expect(await statusOf(draft.body.id)).toBe('approved');
    expect(await receivableBalance(receivables[0]!)).toBe(70_000);
    expect(await reversals(u)).toBe(0);
  });

  it('gives an offset Dư có back and offsets it again on the new notice (FR-PAY-03)', async () => {
    const u = await newUnit();
    await payCash(u, 30_000); // no debt yet: all of it is Dư có
    expect(await balances(u)).toEqual({ receivable: 0, credit: 30_000 });
    const { notice, receivables } = await issuedNotice(u, [100_000]);
    await tx.run((t) =>
      ledger.applyCredit(t, { unitId: u, buildingId: bldA, periodId: period, postedBy: user }),
    );
    expect(await balances(u)).toEqual({ receivable: 70_000, credit: 0 });
    const draft = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    await patch(acctA, `/fee-notices/${draft.body.id}`, {
      line_edits: [{ line_id: draft.body.lines[0].id, amount_vnd: 20_000, reason: 'Miễn giảm' }],
    }).expect(200);
    await approveChain(draft.body.id);
    await post(bqlA, `/fee-notices/${draft.body.id}/issue`).expect(200);
    expect(await receivableBalance(receivables[0]!)).toBe(0);
    // 30.000 back to Dư có, 20.000 of it offset on the new notice, 10.000 left.
    expect(await balances(u)).toEqual({ receivable: 0, credit: 10_000 });
    expect(await reversals(u)).toBe(3); // charge + both credit_apply legs
  });

  it('keeps maker and checker apart (FR-AUTH-04, AF-003)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const draft = await post(both, `/fee-notices/${notice}/replacement`).expect(201);
    const id = String(draft.body.id);
    await post(acctA, `/fee-notices/${id}/submit`).expect(200);
    const selfReview = await post(both, `/fee-notices/${id}/review`).expect(409);
    expect(selfReview.body.code).toBe('SEPARATION_OF_DUTIES');
    await post(bqlA, `/fee-notices/${id}/review`).expect(200);
    const selfApprove = await post(both, `/fee-notices/${id}/approve`).expect(403);
    expect(selfApprove.body.code).toBe('SEPARATION_OF_DUTIES');
    await post(acctA, `/fee-notices/${id}/approve`).expect(403); // no fee_notice.approve
    await post(acctA, `/fee-notices/${id}/issue`).expect(403);
    await post(bqlA, `/fee-notices/${id}/approve`).expect(200);
    await post(bqlA, `/fee-notices/${id}/issue`).expect(200);
  });

  it('waits for the BQT step when it is on, and a rejection sends it back to a draft', async () => {
    settings.bqt = true;
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const draft = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    const id = String(draft.body.id);
    const step1 = await approveChain(id);
    expect(step1.body.status).toBe('pending_bqt');
    const early = await post(bqlA, `/fee-notices/${id}/issue`).expect(409);
    expect(early.body.code).toBe('NOTICE_NOT_APPROVED');
    const seen = await get(bqtA, `/fee-notices?unit_id=${u}`).expect(200);
    expect(seen.body.items.map((n: { id: string }) => n.id)).toContain(id);
    const rejected = await post(bqtA, `/fee-notices/${id}/reject`, {
      reason: 'Thiếu căn cứ',
    }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'draft', last_reject_reason: 'Thiếu căn cứ' });
    await post(acctA, `/fee-notices/${id}/lines`, {
      amount_vnd: 5_000,
      reason: 'Phí bổ sung',
    }).expect(201);
    await approveChain(id);
    const ok = await post(bqtA, `/fee-notices/${id}/approve-bqt`).expect(200);
    expect(ok.body.status).toBe('approved');
    await post(bqlA, `/fee-notices/${id}/issue`).expect(200);
    expect(await balances(u)).toEqual({ receivable: 105_000, credit: 0 });
  });

  it('refuses a second open replacement, a draft or closed-period notice, and outsiders', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    const dup = await post(acct2, `/fee-notices/${notice}/replacement`).expect(409);
    expect(dup.body.code).toBe('REPLACEMENT_EXISTS');
    await post(acctB, `/fee-notices/${notice}/replacement`).expect(404);
    await post(techA, `/fee-notices/${notice}/replacement`).expect(403);
    await post(bqlA, `/fee-notices/${notice}/replacement`).expect(403);

    const d = await issuedNotice(await newUnit(), [10_000], { draft: true });
    const r1 = await post(acctA, `/fee-notices/${d.notice}/replacement`).expect(409);
    expect(r1.body.code).toBe('NOTICE_NOT_ISSUED');

    const c = await issuedNotice(await newUnit(), [10_000], { periodId: periodOld });
    await owner.query(`UPDATE billing_period SET financial_closed_at = now() WHERE id = $1`, [
      periodOld,
    ]);
    try {
      const r2 = await post(acctA, `/fee-notices/${c.notice}/replacement`).expect(409);
      expect(r2.body.code).toBe('PERIOD_CLOSED');
    } finally {
      await owner.query(`UPDATE billing_period SET financial_closed_at = NULL WHERE id = $1`, [
        periodOld,
      ]);
    }
  });

  it('defers to adjustments when one is pending or approved on the old notice', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const draft = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    await approveChain(draft.body.id);
    const ev = String(
      (
        await owner.query(
          `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
           VALUES ($1, $2, $3, 'application/pdf', 10, 'evidence', $4) RETURNING id`,
          [bldA, `k-${randomUUID()}`, '0'.repeat(64), acct2.userId],
        )
      ).rows[0].id,
    );
    await post(acct2, '/adjustments', {
      kind: 'adjust_notice',
      target_notice_id: notice,
      amount_vnd: -10_000,
      reason: 'Sai đơn giá',
      evidence_file_id: ev,
    }).expect(201);
    const r = await post(bqlA, `/fee-notices/${draft.body.id}/issue`).expect(409);
    expect(r.body.code).toBe('NOTICE_HAS_ADJUSTMENT');
    expect(await statusOf(notice)).toBe('issued');
    const again = await post(acct2, `/fee-notices/${notice}/replacement`).expect(409);
    expect(['NOTICE_HAS_ADJUSTMENT', 'REPLACEMENT_EXISTS']).toContain(again.body.code);
  });

  it('cancels a stuck replacement, stops early once the old notice is paid, shows the real reject reason', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const first = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    await post(acctA, `/fee-notices/${first.body.id}/submit`).expect(200);
    await post(techA, `/fee-notices/${first.body.id}/cancel`, { reason: 'Lập nhầm' }).expect(403);
    await post(acctA, `/fee-notices/${first.body.id}/cancel`, {}).expect(400);
    const cancelled = await post(acctA, `/fee-notices/${first.body.id}/cancel`, {
      reason: 'Lập nhầm',
    }).expect(200);
    expect(cancelled.body.status).toBe('cancelled');
    const again = await post(acctA, `/fee-notices/${first.body.id}/cancel`, {
      reason: 'Lập nhầm',
    }).expect(409);
    expect(again.body.code).toBe('NOTICE_NOT_CANCELLABLE');
    // The slot is free again; once the old notice is paid, the new draft cannot even be submitted.
    const second = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    await payCash(u, 10_000);
    const early = await post(acctA, `/fee-notices/${second.body.id}/submit`).expect(409);
    expect(early.body.code).toBe('NOTICE_COLLECTED');
    await post(bqlA, `/fee-notices/${second.body.id}/cancel`, { reason: 'Đã có thu' }).expect(200);
    expect(await statusOf(notice)).toBe('issued');

    // BQT on, rejected at step 1: the reason shown is the BQL's, not the cascade's.
    settings.bqt = true;
    const v = await newUnit();
    const o = await issuedNotice(v, [50_000]);
    const d = await post(acctA, `/fee-notices/${o.notice}/replacement`).expect(201);
    await post(acctA, `/fee-notices/${d.body.id}/submit`).expect(200);
    await post(bqlA, `/fee-notices/${d.body.id}/review`).expect(200);
    const rej = await post(bqlA, `/fee-notices/${d.body.id}/reject`, { reason: 'Sai hạn' }).expect(
      200,
    );
    expect(rej.body).toMatchObject({ status: 'draft', last_reject_reason: 'Sai hạn' });
  });

  it('keeps one issued and one open notice per unit and period in the database (AF-003)', async () => {
    const u = await newUnit();
    const { notice } = await issuedNotice(u, [100_000]);
    const draft = await post(acctA, `/fee-notices/${notice}/replacement`).expect(201);
    expect(
      await sqlState(() =>
        owner.query(
          `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by) VALUES ($1, $2, $3, $4)`,
          [u, bldA, period, user],
        ),
      ),
    ).toBe('23505');
    expect(
      await sqlState(() =>
        owner.query(`UPDATE fee_notice SET status = 'approved' WHERE id = $1`, [draft.body.id]),
      ),
    ).toBe('23514'); // approved needs a submitter
    expect(
      await sqlState(() =>
        owner.query(
          `UPDATE fee_notice SET status = 'issued', issued_at = now(), issued_by = $2 WHERE id = $1`,
          [draft.body.id, user],
        ),
      ),
    ).toBe('23505'); // the old one is still issued
  });
});
