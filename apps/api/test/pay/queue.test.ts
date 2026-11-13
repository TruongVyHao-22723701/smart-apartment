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
import { LedgerReconciler, LedgerService } from '../../src/modules/pay';
import { ProjectReader } from '../../src/modules/res';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S07-2: unidentified queue, assignment, statements against a real PostgreSQL, through the HTTP API
// (FR-PAY-04, FR-PAY-07, INV-8, NT-B1, NT-J on /payments/{id}/assign and /statement-*).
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
  'PAY: queue, assignment, statement import (T08-S07-2)',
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
    const importLines = (
      s: Session,
      lines: { line_date: string; amount_vnd: number; description?: string }[],
      building = bldA,
    ) =>
      later(
        (async () =>
          post(s, '/statement-imports', {
            building_id: building,
            file_id: await stored(s, building, 'statement'),
            lines,
          }))(),
      );
    const lineCount = async (txnId: string) =>
      Number(
        (
          await owner.query(`SELECT count(*)::int AS n FROM ledger_entry WHERE txn_id = $1`, [
            txnId,
          ])
        ).rows[0].n,
      );
    const assignmentCount = async (txnId: string) =>
      Number(
        (
          await owner.query(`SELECT count(*)::int AS n FROM payment_assignment WHERE txn_id = $1`, [
            txnId,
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

    it('lists the queue by building only and filters by status (FR-PAY-04, NT-B1)', async () => {
      const q = await unidentified(acctA, 4321);
      const u = await newUnit();
      const rec = (await pay(acctA, { unit_id: u, amount_vnd: 1000 }).expect(201)).body;
      const list = await get(acctA, '/payments?status=unidentified&limit=100').expect(200);
      const ids = list.body.items.map((i: { id: string }) => i.id);
      expect(ids).toContain(q.id);
      expect(ids).not.toContain(rec.id);
      expect(list.body.items.every((i: { status: string }) => i.status === 'unidentified')).toBe(
        true,
      );
      const all = await get(acctA, '/payments?limit=100').expect(200);
      expect(all.body.items.map((i: { id: string }) => i.id)).toEqual(
        expect.arrayContaining([q.id, rec.id]),
      );
      // The other building's accountant never sees building A rows; a bad filter is a 400.
      const other = await get(acctB, '/payments?limit=100').expect(200);
      expect(other.body.items.map((i: { id: string }) => i.id)).not.toContain(q.id);
      await get(acctA, '/payments?status=nope').expect(400);
      await get(techA, '/payments').expect(403);
      await http().get('/api/v1/payments').expect(401);
    });

    it('an unidentified receipt does not settle debt until assigned (INV-8)', async () => {
      const u = await newUnit();
      await owe(u, 'management', 100_000, '2026-11-10');
      const q = await unidentified(acctA, 60_000);
      expect(await lineCount(q.id)).toBe(0);
      expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
      const res = await assign(acctA, q.id, u).expect(200);
      expect(res.body).toMatchObject({
        status: 'assigned',
        unit_id: u,
        credit_in_vnd: 0,
        unit_balance_vnd: 40_000,
      });
      expect(res.body.allocations).toHaveLength(1);
      expect(await balances(u)).toEqual({ receivable: 40_000, credit: 0 });
      const row = await owner.query(
        `SELECT unit_id, evidence_file_id, reason FROM payment_assignment WHERE txn_id = $1`,
        [q.id],
      );
      expect(row.rows).toHaveLength(1);
      expect(String(row.rows[0].unit_id)).toBe(u);
      expect(await tx.run((t) => recon.check(t, [u]))).toEqual([]);
      const listed = await get(acctA, '/payments?status=assigned&limit=100').expect(200);
      const item = listed.body.items.find((i: { id: string }) => i.id === q.id);
      expect(item).toMatchObject({ status: 'assigned', unit_id: u });
    });

    it('the evidence of an assignment is read only by who may assign in that building, and the read is audited (#164)', async () => {
      const u = await newUnit();
      const q = await unidentified(acctA, 10_000);
      await assign(acctA, q.id, u).expect(200);
      const file = String(
        (
          await owner.query(
            `SELECT evidence_file_id AS f FROM payment_assignment WHERE txn_id = $1`,
            [q.id],
          )
        ).rows[0].f,
      );
      // Allowed: the file is not served here (no content on disk), but it is not hidden either.
      expect((await get(acctA, `/files/${file}`)).status).not.toBe(404);
      await get(acctB, `/files/${file}`).expect(404);
      await get(techA, `/files/${file}`).expect(404);
      const reads = await owner.query(
        `SELECT count(*)::int AS n FROM audit_log WHERE action = 'payment.evidence_read' AND object_id = $1`,
        [file],
      );
      expect(reads.rows[0].n).toBe(1);
    });

    it('an assignment surplus becomes Dư có and the audit row is written', async () => {
      const u = await newUnit();
      await owe(u, 'management', 10_000, '2026-11-10');
      const q = await unidentified(treasA, 50_000);
      const res = await assign(treasA, q.id, u).expect(200);
      expect(res.body).toMatchObject({ credit_in_vnd: 40_000, unit_credit_vnd: 40_000 });
      const audit = await owner.query(
        `SELECT count(*)::int AS n FROM audit_log WHERE action = 'payment.assign' AND object_id = $1`,
        [q.id],
      );
      expect(audit.rows[0].n).toBe(1);
      expect(await tx.run((t) => recon.check(t, [u]))).toEqual([]);
    });

    it('refuses assignment without usable evidence or reason, or with a stranger file (FR-PAY-04)', async () => {
      const u = await newUnit();
      const q = await unidentified(acctA, 1000);
      await assign(acctA, q.id, u, { evidence_file_id: undefined }).expect(400);
      await assign(acctA, q.id, u, { reason: '   ' }).expect(400);
      await assign(acctA, q.id, u, { evidence_file_id: '999999999' }).expect(404);
      // Someone else's file, a file of another purpose, a file of another building: all "not found".
      await assign(acctA, q.id, u, {
        evidence_file_id: await stored(treasA, bldA, 'evidence'),
      }).expect(404);
      await assign(acctA, q.id, u, {
        evidence_file_id: await stored(acctA, bldA, 'statement'),
      }).expect(404);
      await assign(acctA, q.id, u, {
        evidence_file_id: await stored(acctA, bldB, 'evidence'),
      }).expect(404);
      await assign(acctA, q.id, u, {}, null).expect(400); // Idempotency-Key required
      expect(await lineCount(q.id)).toBe(0);
      expect(await assignmentCount(q.id)).toBe(0);
    });

    it('refuses a unit outside the building, a recorded receipt, other roles and buildings', async () => {
      const q = await unidentified(acctA, 1000);
      const uB = await newUnit(bldB);
      await assign(acctA, q.id, uB).expect(422);
      await assign(acctA, q.id, '999999999').expect(422);
      const u = await newUnit();
      await assign(acctB, q.id, u).expect(404); // NT-B1: the other building's accountant
      await assign(techA, q.id, u).expect(403);
      await assign(acctA, '999999999', u).expect(404);
      const recorded = (await pay(acctA, { unit_id: u, amount_vnd: 1000 }).expect(201)).body;
      await assign(acctA, recorded.id, u).expect(409);
    });

    it('assigns once: a replayed key answers the same, a second unit is 409 (NFR-05)', async () => {
      const u = await newUnit();
      const u2 = await newUnit();
      await owe(u, 'management', 100_000, '2026-11-10');
      const q = await unidentified(acctA, 30_000);
      const key = randomUUID();
      const body = { evidence_file_id: await stored(acctA, bldA, 'evidence') };
      const first = await assign(acctA, q.id, u, body, key).expect(200);
      const again = await assign(acctA, q.id, u, body, key).expect(200);
      expect(again.body).toEqual(first.body);
      const second = await assign(acctA, q.id, u2).expect(409);
      expect(JSON.stringify(second.body)).toContain('PAYMENT_ALREADY_ASSIGNED');
      expect(await balances(u)).toEqual({ receivable: 70_000, credit: 0 });
      expect(await balances(u2)).toEqual({ receivable: 0, credit: 0 });
      expect(await assignmentCount(q.id)).toBe(1);
    });

    it('two concurrent assignments of one receipt: one wins, the other is 409', async () => {
      const u = await newUnit();
      const u2 = await newUnit();
      await owe(u, 'management', 100_000, '2026-11-10');
      await owe(u2, 'management', 100_000, '2026-11-10');
      const q = await unidentified(acctA, 40_000);
      const [a, b] = await Promise.all([assign(acctA, q.id, u), assign(treasA, q.id, u2)]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const bal = [await balances(u), await balances(u2)];
      expect(bal.filter((x) => x.receivable === 60_000)).toHaveLength(1);
      expect(bal.filter((x) => x.receivable === 100_000)).toHaveLength(1);
      expect(await assignmentCount(q.id)).toBe(1);
      expect(await tx.run((t) => recon.check(t, [u, u2]))).toEqual([]);
    });

    it('the database refuses a ledger line for an unidentified receipt (INV-8)', async () => {
      const u = await newUnit();
      const q = await unidentified(acctA, 5000);
      const direct = await owner
        .query(
          `INSERT INTO ledger_entry (txn_id, unit_id, building_id, period_id, entry_type, amount_vnd, posted_by)
         VALUES ($1, $2, $3, $4, 'payment_credit', 5000, $5)`,
          [q.id, u, bldA, period, user],
        )
        .then(
          () => 'inserted',
          (e) => String(e.message),
        );
      expect(direct).not.toBe('inserted');
      expect(await lineCount(q.id)).toBe(0);
    });

    it('imports a statement: suggestions by unit code, nothing is booked (FR-PAY-07)', async () => {
      const u = await newUnit();
      const other = await newUnit();
      const code = (await owner.query(`SELECT code FROM unit WHERE id = $1`, [u])).rows[0].code;
      const code2 = (await owner.query(`SELECT code FROM unit WHERE id = $1`, [other])).rows[0]
        .code;
      await owe(u, 'management', 100_000, '2026-11-10');
      const res = await importLines(acctA, [
        {
          line_date: '2026-11-05',
          amount_vnd: 100_000,
          description: `NGUYEN VAN A ${code} thanh toan`,
        },
        { line_date: '2026-11-05', amount_vnd: 70_000, description: 'khong ro nguoi gui' },
        { line_date: '2026-11-04', amount_vnd: 50_000, description: `${code} ${code2}` }, // ambiguous
        { line_date: '2026-11-04', amount_vnd: 10_000 },
      ]).expect(201);
      const lines = res.body.lines as { status: string; suggested_unit_id: string | null }[];
      expect(lines.map((l) => l.status)).toEqual([
        'suggested',
        'unmatched',
        'unmatched',
        'unmatched',
      ]);
      expect(lines[0]?.suggested_unit_id).toBe(u);
      expect(lines[2]?.suggested_unit_id).toBeNull();
      expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
      const got = await get(acctA, `/statement-imports/${res.body.id}`).expect(200);
      expect(got.body.lines).toHaveLength(4);
      await get(acctB, `/statement-imports/${res.body.id}`).expect(404);
      await get(techA, `/statement-imports/${res.body.id}`).expect(403);
    });

    it('refuses a statement import: other building, wrong file, same file twice, bad line (NT-B1)', async () => {
      const lines = [{ line_date: '2026-11-05', amount_vnd: 1000, description: 'x' }];
      await importLines(acctB, lines, bldA).expect(404);
      await importLines(techA, lines).expect(403);
      await post(acctA, '/statement-imports', {
        building_id: bldA,
        file_id: await stored(acctA, bldA, 'evidence'),
        lines,
      }).expect(404);
      await importLines(acctA, [{ line_date: '2026-02-30', amount_vnd: 1000 }]).expect(400);
      await importLines(acctA, [{ line_date: '2026-11-05', amount_vnd: 0 }]).expect(400);
      await importLines(acctA, []).expect(400);
      const file = await stored(acctA, bldA, 'statement');
      await post(acctA, '/statement-imports', { building_id: bldA, file_id: file, lines }).expect(
        201,
      );
      // The file is taken: "not found", like any claimed file.
      await post(acctA, '/statement-imports', { building_id: bldA, file_id: file, lines }).expect(
        404,
      );
    });

    it('confirming a line writes one payment with the line amount and date, once (FR-PAY-07)', async () => {
      const u = await newUnit();
      const code = (await owner.query(`SELECT code FROM unit WHERE id = $1`, [u])).rows[0].code;
      await owe(u, 'management', 300_000, '2026-11-10');
      const imp = await importLines(acctA, [
        { line_date: '2026-11-03', amount_vnd: 120_000, description: `chuyen khoan ${code}` },
        { line_date: '2026-11-03', amount_vnd: 80_000, description: 'khong co ma' },
      ]).expect(201);
      const [l1, l2] = imp.body.lines as { id: string }[];
      // Unconfirmed lines book nothing.
      expect(await balances(u)).toEqual({ receivable: 300_000, credit: 0 });
      const ok = await post(acctA, `/statement-lines/${l1!.id}/confirm`, {}).expect(201);
      expect(ok.body).toMatchObject({
        status: 'recorded',
        unit_id: u,
        amount_vnd: 120_000,
        received_date: '2026-11-03',
      });
      expect(await balances(u)).toEqual({ receivable: 180_000, credit: 0 });
      const state = await owner.query(
        `SELECT status, confirmed_txn_id::text AS t FROM statement_line WHERE id = $1`,
        [l1!.id],
      );
      expect(state.rows[0]).toEqual({ status: 'confirmed', t: ok.body.id });
      // A second click (new key): refused, nothing new written.
      const again = await post(acctA, `/statement-lines/${l1!.id}/confirm`, {});
      expect(again.status).toBe(409);
      expect(JSON.stringify(again.body)).toContain('STATEMENT_LINE_HANDLED');
      expect(await balances(u)).toEqual({ receivable: 180_000, credit: 0 });
      // The untouched line stays untouched.
      const l2row = await owner.query(`SELECT status FROM statement_line WHERE id = $1`, [l2!.id]);
      expect(l2row.rows[0].status).toBe('unmatched');
      // No suggestion and no unit chosen: stored as unidentified, and the line is closed.
      const un = await post(acctA, `/statement-lines/${l2!.id}/confirm`, {}).expect(201);
      expect(un.body).toMatchObject({ status: 'unidentified', unit_id: null });
      expect(await lineCount(un.body.id)).toBe(0);
      const q = await get(acctA, '/payments?status=unidentified&limit=100').expect(200);
      expect(q.body.items.map((i: { id: string }) => i.id)).toContain(un.body.id);
      expect(await tx.run((t) => recon.check(t, [u]))).toEqual([]);
    });

    it('concurrent confirmations of one line book exactly one payment', async () => {
      const u = await newUnit();
      const imp = await importLines(acctA, [
        { line_date: '2026-11-03', amount_vnd: 25_000, description: 'concurrent' },
      ]).expect(201);
      const lid = imp.body.lines[0].id as string;
      const [a, b] = await Promise.all([
        post(acctA, `/statement-lines/${lid}/confirm`, { unit_id: u }),
        post(treasA, `/statement-lines/${lid}/confirm`, { unit_id: u }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const n = await owner.query(
        `SELECT count(*)::int AS n FROM payment_txn WHERE statement_line_id = $1`,
        [lid],
      );
      expect(n.rows[0].n).toBe(1);
      expect(await balances(u)).toEqual({ receivable: 0, credit: 25_000 });
    });

    it('refuses to confirm a line of another building or by another role (NT-B1, NT-J)', async () => {
      const imp = await importLines(acctA, [
        { line_date: '2026-11-03', amount_vnd: 1000, description: 'zz' },
      ]).expect(201);
      const lid = imp.body.lines[0].id as string;
      await post(acctB, `/statement-lines/${lid}/confirm`, {}).expect(404);
      await post(techA, `/statement-lines/${lid}/confirm`, {}).expect(403);
      await post(acctA, '/statement-lines/999999999/confirm', {}).expect(404);
      await post(acctA, `/statement-lines/${lid}/confirm`, {}, null).expect(400);
      const row = await owner.query(`SELECT status FROM statement_line WHERE id = $1`, [lid]);
      expect(row.rows[0].status).toBe('unmatched');
    });
  },
);
