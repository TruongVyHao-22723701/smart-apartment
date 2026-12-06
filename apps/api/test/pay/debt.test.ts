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
import { LedgerService, ReminderService, parseReminderDays, stageFor } from '../../src/modules/pay';
import { encodeCursor } from '../../src/modules/pay/pay.common';
import { ProjectReader } from '../../src/modules/res';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S07-3: receivables, aging, scheduled reminders against a real PostgreSQL, through the HTTP API
// (FR-PAY-09, FR-PAY-10, FR-RES-07, AF-022, NT-B1, NT-J).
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

describe.skipIf(!hasDb)(
  'PAY: debt views, aging report and reminders (T08-S07-3)',
  { timeout: 90_000 },
  () => {
    const clock = new FixedClock(new Date('2026-11-06T03:00:00Z'));
    const tag = randomUUID().slice(0, 6);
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
    const noticeLine = async (
      unitId: string,
      building: string,
      periodId = period,
    ): Promise<string> => {
      const found = await owner.query(
        `SELECT id FROM fee_notice WHERE unit_id = $1 AND period_id = $2 AND status = 'draft'`,
        [unitId, periodId],
      );
      const notice =
        found.rows[0]?.id ??
        (
          await owner.query(
            `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by)
           VALUES ($1, $2, $3, $4) RETURNING id`,
            [unitId, building, periodId, user],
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
      periodId = period,
    ) => {
      const noticeLineId = await noticeLine(unitId, building, periodId);
      return tx.run((t) =>
        ledger.postReceivable(t, {
          unitId,
          buildingId: building,
          periodId,
          feeTypeId: fee[feeCode]!,
          noticeLineId,
          amountVnd: amount,
          dueDate: due,
          postedBy: user,
        }),
      );
    };
    /** A stored file (metadata row) owned by `s`, as the upload endpoint would leave it. */
    async function stored(s: Session, building: string, purpose: string): Promise<string> {
      const { rows } = await owner.query(
        `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
       VALUES ($1, $2, $3, 'application/pdf', 10, $4, $5) RETURNING id`,
        [building, `k-${randomUUID()}`, '0'.repeat(64), purpose, s.userId],
      );
      return String(rows[0].id);
    }
    const unidentified = async (s: Session, amount: number, building = bldA) =>
      (
        await pay(s, {
          building_id: building,
          amount_vnd: amount,
          method: 'bank_transfer',
        }).expect(201)
      ).body;
    /** A request built after an async step, still chainable with `.expect(status)`. */
    const later = (done: Promise<request.Response>) =>
      Object.assign(done, {
        expect: (status: number) =>
          done.then((r) => {
            expect(r.status, JSON.stringify(r.body)).toBe(status);
            return r;
          }),
      });
    const assign = (
      s: Session,
      id: string,
      unit: string,
      over: Record<string, unknown> = {},
      key: string | null = randomUUID(),
    ) =>
      later(
        (async () =>
          post(
            s,
            `/payments/${id}/assign`,
            {
              unit_id: unit,
              reason: 'Khớp nội dung chuyển khoản',
              evidence_file_id: await stored(s, bldA, 'evidence'),
              ...over,
            },
            key,
          ))(),
      );
    /** A resident who lives in `unit` (an approved residency, as the residency screens would leave it). */
    async function resident(unit: string, building: string, from = '2026-01-01'): Promise<Session> {
      const person = await insertPerson(pool, 'Res', user);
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
          role_code: 'RESIDENT',
          scope: 'unit',
          building_id: building,
          unit_id: unit,
          valid_from: new Date('2026-01-01T00:00:00Z'),
          granted_by: u.id,
        })
        .execute();
      await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, approved_by, approved_at, created_by)
       VALUES ($1, $2, $3, 'tenant', 'active', $6, $4, now(), $5)`,
        [person, unit, building, treasA.userId, user, from],
      );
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
    const newBuilding = async (code: string): Promise<string> =>
      String(
        (
          await owner.query(
            `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
            [project, `${code}${tag}`],
          )
        ).rows[0].id,
      );
    const run = (
      s: Session,
      body: Record<string, unknown> = {},
      key: string | null = randomUUID(),
    ) => post(s, '/debt-reminders/run', body, key);
    const remindersOf = async (unitId: string) =>
      (
        await owner.query(
          `SELECT stage_days, to_char(anchor_due_date, 'YYYY-MM-DD') AS anchor, overdue_vnd::int AS overdue,
                outstanding_vnd::int AS outstanding
           FROM debt_reminder WHERE unit_id = $1 ORDER BY stage_days`,
          [unitId],
        )
      ).rows as { stage_days: number; anchor: string; overdue: number; outstanding: number }[];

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

    it('lists open receivables: staff by building, a resident only their unit (FR-RES-07, NT-B1)', async () => {
      const u = await newUnit();
      const other = await newUnit();
      const r1 = await owe(u, 'management', 300_000, '2026-10-10');
      const r2 = await owe(u, 'water', 100_000, '2026-11-20');
      await owe(other, 'management', 50_000, '2026-10-10');
      await pay(acctA, { unit_id: u, amount_vnd: 120_000 }).expect(201); // 120k off the oldest
      const res = (await resident(u, bldA)) as Session;
      const own = await get(res, `/receivables?limit=100`).expect(200);
      const mine = own.body.items as { id: string; unit_id: string; balance_vnd: number }[];
      expect(mine.every((i) => i.unit_id === u)).toBe(true);
      expect(mine.map((i) => i.id).sort()).toEqual([r1.receivableId, r2.receivableId].sort());
      const first = mine.find((i) => i.id === r1.receivableId);
      expect(first).toMatchObject({
        original_vnd: 300_000,
        balance_vnd: 180_000,
        overdue: true,
        due_date: '2026-10-10',
        fee_type_code: 'management',
      });
      expect(mine.find((i) => i.id === r2.receivableId)).toMatchObject({
        balance_vnd: 100_000,
        overdue: false,
      });
      // Asking for another unit's rows through the filter still returns nothing for the resident.
      const peek = await get(res, `/receivables?unit_id=${other}`).expect(200);
      expect(peek.body.items).toEqual([]);
      // Staff: the whole building, filtered by unit; the other building's accountant sees none of it.
      const staff = await get(acctA, `/receivables?unit_id=${u}`).expect(200);
      expect(staff.body.items).toHaveLength(2);
      expect((await get(acctB, `/receivables?unit_id=${u}`).expect(200)).body.items).toEqual([]);
      await get(techA, '/receivables').expect(403);
      await http().get('/api/v1/receivables').expect(401);
      await get(acctA, '/receivables?status=nope').expect(400);
      // A fully paid receivable is hidden by default and shown with status=all.
      await pay(acctA, { unit_id: u, amount_vnd: 180_000 }).expect(201);
      const open = await get(acctA, `/receivables?unit_id=${u}`).expect(200);
      expect(open.body.items.map((i: { id: string }) => i.id)).toEqual([r2.receivableId]);
      const all = await get(acctA, `/receivables?unit_id=${u}&status=all`).expect(200);
      expect(all.body.items).toHaveLength(2);
      // Paging.
      const p1 = await get(acctA, `/receivables?unit_id=${u}&status=all&limit=1`).expect(200);
      expect(p1.body.items).toHaveLength(1);
      expect(p1.body.next_cursor).not.toBeNull();
      const p2 = await get(
        acctA,
        `/receivables?unit_id=${u}&status=all&limit=1&cursor=${p1.body.next_cursor}`,
      ).expect(200);
      expect(p2.body.items[0].id).not.toBe(p1.body.items[0].id);
      expect(p2.body.next_cursor).toBeNull();
    });

    it('receivable.read_own follows the live residency: two units both show, a moved-out unit disappears (review RV-08)', async () => {
      const u1 = await newUnit();
      const u2 = await newUnit();
      const r1 = await owe(u1, 'management', 100_000, '2026-10-10');
      const r2 = await owe(u2, 'water', 70_000, '2026-10-10');
      const res = await resident(u1, bldA);
      // The same person also lives in u2 (a second approved relation; role assignments come with the residency).
      const person = (await owner.query(`SELECT person_id FROM residency WHERE unit_id = $1`, [u1]))
        .rows[0].person_id;
      await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, approved_by, approved_at, created_by)
         VALUES ($1, $2, $3, 'tenant', 'active', '2026-01-01', $4, now(), $5)`,
        [person, u2, bldA, treasA.userId, user],
      );
      const both = await get(res, '/receivables?limit=100').expect(200);
      expect((both.body.items as { id: string }[]).map((i) => i.id).sort()).toEqual(
        [r1.receivableId, r2.receivableId].sort(),
      );
      // The relation on u1 ends: u1's debt, credit and receipts are no longer the person's to read.
      await owner.query(
        `UPDATE residency SET status = 'ended', valid_to = '2026-01-02' WHERE unit_id = $1`,
        [u1],
      );
      const after = await get(res, '/receivables?limit=100').expect(200);
      expect((after.body.items as { id: string }[]).map((i) => i.id)).toEqual([r2.receivableId]);
      await get(res, `/units/${u1}/credit`).expect(404);
      await get(res, `/units/${u1}/receipts`).expect(404);
      await get(res, `/units/${u2}/credit`).expect(200);
    });

    it('LC-05: a resident sees only the periods that overlap their relation; staff still see the unit’s whole debt', async () => {
      const oct = String(
        (
          await owner.query(
            `INSERT INTO billing_period (project_id, code, cutoff_date, period_start)
             VALUES ($1, '2026-10', '2026-10-25', '2026-09-26') RETURNING id`,
            [project],
          )
        ).rows[0].id,
      );
      const u = await newUnit();
      await owe(u, 'management', 100_000, '2026-11-05', bldA, oct); // the earlier household's period
      const cur = await owe(u, 'water', 70_000, '2026-12-05'); // period 2026-11 (cutoff 11-25)
      await pay(acctA, { unit_id: u, amount_vnd: 10_000, received_date: '2026-10-20' }).expect(201);
      const res = await resident(u, bldA, '2026-11-01');
      const mine = await get(res, '/receivables?limit=100').expect(200);
      expect((mine.body.items as { id: string }[]).map((i) => i.id)).toEqual([cur.receivableId]);
      const credit = await get(res, `/units/${u}/credit`).expect(200);
      expect(credit.body).toMatchObject({
        receivable_vnd: 70_000,
        overdue_vnd: 0,
        prior_vnd: 90_000,
      });
      // The receipt was booked before the relation began: not this household's to read.
      expect((await get(res, `/units/${u}/receipts`).expect(200)).body.items).toEqual([]);
      const staff = await get(acctA, `/receivables?unit_id=${u}&limit=100`).expect(200);
      expect(staff.body.items).toHaveLength(2);
      expect((await get(acctA, `/units/${u}/credit`).expect(200)).body.receivable_vnd).toBe(
        160_000,
      );

      // The same person lived here before under another relation (owner, then tenant): those periods are theirs.
      const person = (await owner.query(`SELECT person_id FROM residency WHERE unit_id = $1`, [u]))
        .rows[0].person_id;
      await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, valid_to, approved_by, approved_at, created_by)
         VALUES ($1, $2, $3, 'owner', 'ended', '2026-09-01', '2026-10-31', $4, now(), $5)`,
        [person, u, bldA, treasA.userId, user],
      );
      expect((await get(res, '/receivables?limit=100').expect(200)).body.items).toHaveLength(2);
      expect((await get(res, `/units/${u}/credit`).expect(200)).body.prior_vnd).toBe(0);
      expect((await get(acctA, `/units/${u}/credit`).expect(200)).body.prior_vnd).toBeUndefined();

      // Ending the relation while the unit owes needs a reason; the debt stays with the unit (D-177).
      const bql = await newSession('BQL_HEAD', bldA);
      const rel = String(
        (
          await owner.query(`SELECT id FROM residency WHERE unit_id = $1 AND status = 'active'`, [
            u,
          ])
        ).rows[0].id,
      );
      const refused = await post(bql, `/residencies/${rel}/end`, { valid_to: '2026-11-30' }).expect(
        422,
      );
      expect(refused.body).toMatchObject({ code: 'DEBT_OUTSTANDING', outstanding_vnd: 160_000 });
      expect(refused.body.overdue_vnd).toBe(90_000);
      await post(bql, `/residencies/${rel}/end`, {
        valid_to: '2026-11-30',
        debt_reason: 'Chủ hộ cam kết thanh toán trước 15/12',
      }).expect(200);
      const audit = (
        await owner.query(
          `SELECT reason, after_data FROM audit_log WHERE action = 'residency.end' AND object_id = $1`,
          [rel],
        )
      ).rows[0];
      expect(audit.reason).toBe('Còn nợ 160.000 đ: Chủ hộ cam kết thanh toán trước 15/12');
      expect(audit.after_data.outstanding_vnd).toBe(160_000);
      expect((await get(acctA, `/units/${u}/credit`).expect(200)).body.receivable_vnd).toBe(
        160_000,
      );
    });

    it('shows Dư có and a unit’s receipts to its resident, without payer or staff names (AF-022)', async () => {
      const u = await newUnit();
      const stranger = await newUnit();
      await owe(u, 'management', 100_000, '2026-10-10');
      const res = await resident(u, bldA);
      const paid = (
        await pay(acctA, { unit_id: u, amount_vnd: 160_000, payer_name: 'Nguyễn Văn Nộp' }).expect(
          201,
        )
      ).body;
      const credit = await get(res, `/units/${u}/credit`).expect(200);
      expect(credit.body).toEqual({
        unit_id: u,
        receivable_vnd: 0,
        credit_vnd: 60_000,
        overdue_vnd: 0,
        prior_vnd: 0,
      });
      const receipts = await get(res, `/units/${u}/receipts`).expect(200);
      expect(receipts.body.items).toHaveLength(1);
      expect(receipts.body.items[0]).toMatchObject({
        id: paid.id,
        receipt_no: paid.receipt_no,
        amount_vnd: 160_000,
        credit_in_vnd: 60_000,
      });
      expect(receipts.body.items[0].allocations).toEqual(paid.allocations);
      expect(JSON.stringify(receipts.body)).not.toMatch(/payer_name|recorded_by|Nguyễn/);
      // Another unit, a missing unit: 404 for the resident; staff of the building read it, the other building's don't.
      await get(res, `/units/${stranger}/credit`).expect(404);
      await get(res, `/units/${stranger}/receipts`).expect(404);
      await get(res, '/units/999999999/credit').expect(404);
      await get(acctA, `/units/${u}/receipts`).expect(200);
      await get(acctB, `/units/${u}/credit`).expect(404);
      await get(techA, `/units/${u}/credit`).expect(403);
      // An unidentified receipt later assigned shows up too.
      const q = await unidentified(acctA, 10_000);
      await assign(acctA, q.id, u).expect(200);
      const after = await get(res, `/units/${u}/receipts`).expect(200);
      expect(after.body.items.map((i: { id: string }) => i.id)).toEqual([q.id, paid.id]);
      const page = await get(res, `/units/${u}/receipts?limit=1`).expect(200);
      expect(page.body.next_cursor).not.toBeNull();
    });

    it('reports debt aging by tower, period and apartment; totals match a hand count (FR-PAY-10)', async () => {
      const bldC = await newBuilding('C');
      const acctC = await newSession('ACCOUNTANT', bldC);
      const head = await newSession('BQL_HEAD', null);
      const u1 = await newUnit(bldC);
      const u2 = await newUnit(bldC);
      // As of 2026-11-06: not due (11-20), 6 days (10-31), 40 days (09-27), 80 days (08-18), 120 days (07-09).
      await owe(u1, 'management', 100_000, '2026-11-20', bldC);
      await owe(u1, 'water', 20_000, '2026-10-31', bldC);
      await owe(u1, 'parking', 30_000, '2026-09-27', bldC);
      await owe(u2, 'management', 400_000, '2026-08-18', bldC);
      const old = await owe(u2, 'water', 500_000, '2026-07-09', bldC);
      expect(old.receivableId).toBeDefined();
      await pay(acctC, { unit_id: u2, amount_vnd: 150_000 }).expect(201); // oldest first: 150k off the 07-09 debt
      const byTower = await get(acctC, '/reports/debt-aging').expect(200);
      expect(byTower.body).toMatchObject({ as_of: '2026-11-06', group_by: 'tower' });
      expect(byTower.body.rows).toEqual([
        {
          key: bldC,
          label: null,
          buckets: {
            current: 100_000,
            d1_30: 20_000,
            d31_60: 30_000,
            d61_90: 400_000,
            d90_plus: 350_000,
          },
          total_vnd: 900_000,
        },
      ]);
      expect(byTower.body.total_vnd).toBe(900_000);
      const byUnit = await get(acctC, '/reports/debt-aging?group_by=apartment').expect(200);
      const code1 = (await owner.query(`SELECT code FROM unit WHERE id = $1`, [u1])).rows[0].code;
      expect(byUnit.body.rows.map((r: { key: string; label: string }) => [r.key, r.label])).toEqual(
        [
          [u1, code1],
          [u2, (await owner.query(`SELECT code FROM unit WHERE id = $1`, [u2])).rows[0].code],
        ],
      );
      expect(byUnit.body.rows[0].buckets).toEqual({
        current: 100_000,
        d1_30: 20_000,
        d31_60: 30_000,
        d61_90: 0,
        d90_plus: 0,
      });
      expect(byUnit.body.totals.d90_plus).toBe(350_000);
      const byPeriod = await get(acctC, '/reports/debt-aging?group_by=period').expect(200);
      expect(byPeriod.body.rows).toHaveLength(1);
      expect(byPeriod.body.rows[0].key).toBe(period);
      // Paging by apartment.
      const pg = await get(acctC, '/reports/debt-aging?group_by=apartment&limit=1').expect(200);
      expect(pg.body.rows).toHaveLength(1);
      expect(pg.body.next_cursor).not.toBeNull();
      // Totals cover the whole filtered set on every page, not only the rows returned (QA-39).
      const pg2 = await get(
        acctC,
        `/reports/debt-aging?group_by=apartment&limit=1&cursor=${pg.body.next_cursor}`,
      ).expect(200);
      expect(pg2.body.rows.map((r: { key: string }) => r.key)).toEqual([u2]);
      expect(pg2.body.next_cursor).toBeNull();
      for (const body of [byUnit.body, pg.body, pg2.body]) {
        expect(body.total_vnd).toBe(900_000);
        expect(body.totals).toEqual(byTower.body.rows[0].buckets);
      }
      // A cursor past the last unit (it paid in between) returns no row and the same totals.
      const beyond = encodeCursor(u2);
      const past = await get(
        acctC,
        `/reports/debt-aging?group_by=apartment&cursor=${beyond}`,
      ).expect(200);
      expect(past.body).toMatchObject({ rows: [], total_vnd: 900_000, next_cursor: null });
      // Scope and role: the head sees the building through the whole project; others do not.
      const wide = await get(head, `/reports/debt-aging?building_id=${bldC}`).expect(200);
      expect(wide.body.total_vnd).toBe(900_000);
      const none = await get(acctB, `/reports/debt-aging?building_id=${bldC}`).expect(200);
      expect(none.body.rows).toEqual([]);
      await get(techA, '/reports/debt-aging').expect(403);
      await get(await resident(u1, bldC), '/reports/debt-aging').expect(403);
      await get(acctC, '/reports/debt-aging?group_by=nope').expect(400);
    });

    it('parses the reminder schedule and picks the stage reached (FR-PAY-09)', () => {
      expect(parseReminderDays('1,7,14')).toEqual([1, 7, 14]);
      expect(parseReminderDays(' 14 , 7,7, 1 ')).toEqual([1, 7, 14]);
      for (const bad of ['', 'a', '0', '1,,2', '-1', '366', '1.5', '1,2,3,4,5,6,7,8,9,10,11']) {
        expect(parseReminderDays(bad), bad).toBeUndefined();
      }
      expect(stageFor([1, 7, 14], 0)).toBeUndefined();
      expect(stageFor([1, 7, 14], 1)).toBe(1);
      expect(stageFor([1, 7, 14], 6)).toBe(1);
      expect(stageFor([1, 7, 14], 7)).toBe(7);
      expect(stageFor([1, 7, 14], 400)).toBe(14);
    });

    it('sends one reminder per stage, never twice, and stops once paid (FR-PAY-09)', async () => {
      const u = await newUnit();
      const res = await resident(u, bldA);
      await owe(u, 'management', 200_000, '2026-11-05'); // 1 day overdue on 2026-11-06
      await owe(u, 'water', 50_000, '2026-11-30'); // not yet due: not in the overdue amount
      const first = await run(acctA, { building_id: bldA }).expect(200);
      expect(first.body).toMatchObject({ as_of: '2026-11-06', stages: [1, 7, 14] });
      expect(first.body.reminded).toBeGreaterThanOrEqual(1);
      expect(await remindersOf(u)).toEqual([
        { stage_days: 1, anchor: '2026-11-05', overdue: 200_000, outstanding: 250_000 },
      ]);
      // The resident got the notice; it names the amounts and says nothing about cutting a service.
      const inbox = await get(res, '/me/notifications').expect(200);
      const text = JSON.stringify(inbox.body);
      expect(text).toContain('Nhắc thanh toán công nợ');
      expect(text).toContain('200.000');
      expect(text).not.toMatch(/cắt|khóa/);
      // Same day again, even a manual run with a new key: nothing new.
      await run(acctA, { building_id: bldA }).expect(200);
      expect(await remindersOf(u)).toHaveLength(1);
      // Day 8: the next stage (7) fires once; the log keeps both stages (run through the service, the clock moves).
      const svc = app.get(ReminderService, { strict: false });
      const sweep = () => tx.run((t) => svc.run(t, { buildingIds: [bldA], actorId: acctA.userId }));
      clock.set(new Date('2026-11-13T03:00:00Z'));
      try {
        await sweep();
        await sweep();
        expect((await remindersOf(u)).map((r) => r.stage_days)).toEqual([1, 7]);
        clock.set(new Date('2026-11-25T03:00:00Z'));
        await sweep();
        expect((await remindersOf(u)).map((r) => r.stage_days)).toEqual([1, 7, 14]);
      } finally {
        clock.set(new Date('2026-11-06T03:00:00Z'));
      }
      // A unit paid in full is never reminded.
      const paid = await newUnit();
      await resident(paid, bldA);
      await owe(paid, 'management', 90_000, '2026-11-05');
      await pay(acctA, { unit_id: paid, amount_vnd: 90_000 }).expect(201);
      await run(acctA, { building_id: bldA }).expect(200);
      expect(await remindersOf(paid)).toEqual([]);
    });

    it('skips a unit whose Dư có covers the overdue amount (FR-PAY-03, FR-PAY-09)', async () => {
      const covered = await newUnit();
      await resident(covered, bldA);
      await pay(acctA, { unit_id: covered, amount_vnd: 500_000 }).expect(201); // Dư có first
      await owe(covered, 'management', 100_000, '2026-10-01');
      // Dư có is not auto-applied to a receivable booked later; the reminder must not nag a covered unit.
      await run(acctA, { building_id: bldA }).expect(200);
      expect(await remindersOf(covered)).toEqual([]);
    });

    it('the scheduled job reminds on behalf of building staff and is idempotent', async () => {
      const u = await newUnit();
      await resident(u, bldA);
      await owe(u, 'management', 80_000, '2026-10-20'); // 17 days: stage 14 at once
      const svc = app.get(ReminderService, { strict: false });
      const out = await tx.run((t) => svc.scheduled(t));
      expect(out).toMatchObject({ reminded: expect.any(Number) });
      expect(await remindersOf(u)).toEqual([
        { stage_days: 14, anchor: '2026-10-20', overdue: 80_000, outstanding: 80_000 },
      ]);
      // No person acted (QS-01): the audit actor is empty and the payload names whom the notice went out under.
      const audit = await owner.query(
        `SELECT actor_user_id::text AS a, after_data->>'trigger' AS trigger, after_data->>'on_behalf_of' AS sender
           FROM audit_log WHERE action = 'debt_reminder.send' AND object_id = $1`,
        [u],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0]).toMatchObject({ a: null, trigger: 'schedule' });
      const role = await owner.query(
        `SELECT role_code FROM role_assignment WHERE user_id = $1 AND role_code IN ('ACCOUNTANT', 'TREASURER', 'BQL_HEAD')`,
        [audit.rows[0].sender],
      );
      expect(role.rows.length).toBeGreaterThan(0); // a staff member who can record payments sends it
      const again = await tx.run((t) => svc.scheduled(t));
      expect(again).toBeDefined();
      expect(await remindersOf(u)).toHaveLength(1);
    });

    it('guards the manual run: key, building scope and role (NT-B1, NT-J)', async () => {
      await run(acctA, { building_id: bldA }, null).expect(400);
      await run(acctB, { building_id: bldA }).expect(404);
      await run(techA, { building_id: bldA }).expect(403);
      await run(acctA, { building_id: 'abc' }).expect(400);
      await http().post('/api/v1/debt-reminders/run').send({}).expect(401);
      // Without a building the run covers the caller's buildings only: B's accountant cannot remind A's units.
      const u = await newUnit();
      await resident(u, bldA);
      await owe(u, 'management', 70_000, '2026-10-20');
      await run(acctB).expect(200);
      expect(await remindersOf(u)).toEqual([]);
      // A replayed key answers the same without running again.
      const key = randomUUID();
      const a = await run(acctA, { building_id: bldA }, key).expect(200);
      expect(await remindersOf(u)).toHaveLength(1);
      const b = await run(acctA, { building_id: bldA }, key).expect(200);
      expect(b.body).toEqual(a.body);
    });
  },
);
