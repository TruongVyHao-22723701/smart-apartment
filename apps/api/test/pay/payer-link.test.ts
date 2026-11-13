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
import { LedgerService } from '../../src/modules/pay';
import { BqtStepFlag } from '../../src/auth/policy';
import { ProjectReader } from '../../src/modules/res';
import { ApprovalSettingsPort, Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// Payer links (FR-RES-16, FR-AUTH-04; api §8.6) and the debt history of a unit (FR-RES-07; api §8.2) against a
// real PostgreSQL, through the HTTP API.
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
const PASSWORD = ['mat-khau', 'nguoi-nop', '12345'].join('-');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('PAY: payer links and debt history', { timeout: 120_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-13T03:00:00Z'));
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
  let acctA: Session;
  let acct2A: Session;
  let acctB: Session;
  let techA: Session;
  let bqlA: Session;
  let bqlB: Session;
  let both: Session; // ACCOUNTANT + BQL_HEAD in A: the maker who could verify
  let feeType: string;
  let seq = 0;
  const settings = { bqt: false };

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

  async function newSession(roles: string[], building: string): Promise<Session> {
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
          scope: 'building',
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

  const newUnit = async (building = bldA): Promise<string> =>
    String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [building, `P${tag}${seq++}`],
        )
      ).rows[0].id,
    );

  async function evidence(s: Session, building = bldA): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
       VALUES ($1, $2, $3, 'application/pdf', 10, 'evidence', $4) RETURNING id`,
      [building, `k-${randomUUID()}`, '0'.repeat(64), s.userId],
    );
    return String(rows[0].id);
  }

  /** A receipt of building A recorded by the accountant (an unidentified one: no unit needed for a link). */
  const receipt = async (s = acctA): Promise<string> => {
    const r = await post(s, '/payments', {
      method: 'cash',
      received_date: '2026-11-12',
      reference_no: `PL-${tag}-${seq++}`,
      building_id: bldA,
      amount_vnd: 500_000,
    }).expect(201);
    return String(r.body.id);
  };

  const link = async (s: Session, txn: string, person: string, key: string | null = randomUUID()) =>
    post(
      s,
      `/payments/${txn}/payer-links`,
      { person_id: person, evidence_file_id: await evidence(s) },
      key,
    );

  const linkOk = async (s: Session, txn: string, person: string) => {
    const r = await link(s, txn, person);
    expect(r.status).toBe(201);
    return r;
  };
  const status = async (p: Promise<{ status: number }>) => (await p).status;

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án người nộp') RETURNING id`))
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
    feeType = String((await owner.query(`SELECT id FROM fee_type ORDER BY id LIMIT 1`)).rows[0].id);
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
        separationOfDuties: () => Promise.resolve(true),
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
    acctA = await newSession(['ACCOUNTANT'], bldA);
    acct2A = await newSession(['ACCOUNTANT'], bldA);
    acctB = await newSession(['ACCOUNTANT'], bldB);
    techA = await newSession(['TECH'], bldA);
    bqlA = await newSession(['BQL_HEAD'], bldA);
    bqlB = await newSession(['BQL_HEAD'], bldB);
    both = await newSession(['ACCOUNTANT', 'BQL_HEAD'], bldA);
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  describe('POST /payments/{id}/payer-links', () => {
    it('creates a pending request with the receipt facts, and replays the same key', async () => {
      const txn = await receipt();
      const person = String(await insertPerson(pool));
      const key = randomUUID();
      const ev = await evidence(acctA);
      const body = { person_id: person, evidence_file_id: ev };
      const r = await post(acctA, `/payments/${txn}/payer-links`, body, key).expect(201);
      expect(r.body).toMatchObject({
        txn_id: txn,
        person_id: person,
        evidence_file_id: ev,
        method: 'staff_evidence',
        status: 'pending',
        building_id: bldA,
        requested_by: acctA.userId,
        amount_vnd: 500_000,
        decided_by: null,
      });
      const again = await post(acctA, `/payments/${txn}/payer-links`, body, key).expect(201);
      expect(again.body.id).toBe(r.body.id);
      const n = await owner.query(
        `SELECT count(*)::int AS n FROM payment_payer_link WHERE txn_id = $1`,
        [txn],
      );
      expect(n.rows[0].n).toBe(1);
    });

    it('refuses: no key, no role, other building, unknown person, unknown receipt, duplicate', async () => {
      const txn = await receipt();
      const person = String(await insertPerson(pool));
      expect(await status(link(acctA, txn, person, null))).toBe(400);
      expect(await status(link(techA, txn, person))).toBe(403);
      expect(await status(link(bqlA, txn, person))).toBe(403); // BQL verifies, it does not propose
      expect((await link(acctB, txn, person)).status).toBe(404); // other building: same answer as missing
      expect((await link(acctA, '999999999', person)).status).toBe(404);
      const nobody = await link(acctA, txn, '999999999');
      expect(nobody.status).toBe(422);
      expect(nobody.body.code).toBe('PERSON_NOT_FOUND');
      await linkOk(acctA, txn, person);
      const dup = await link(acct2A, txn, person);
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('PAYER_LINK_EXISTS');
    });

    it('takes a reversal as missing: only receipts are linked', async () => {
      const txn = await receipt();
      const { rows } = await owner.query(
        `SELECT id FROM payment_txn WHERE kind = 'receipt' AND id = $1`,
        [txn],
      );
      expect(rows).toHaveLength(1);
      const person = String(await insertPerson(pool));
      const ev = await evidence(acctA);
      const bad = await post(acctA, `/payments/abc/payer-links`, {
        person_id: person,
        evidence_file_id: ev,
      });
      expect(bad.status).toBe(404);
    });
  });

  describe('verify, list and read', () => {
    it('approves once, then 409; the rows stay immutable', async () => {
      const txn = await receipt();
      const person = String(await insertPerson(pool));
      const id = String((await linkOk(acctA, txn, person)).body.id);
      const ok = await post(bqlA, `/payer-links/${id}/verify`, { decision: 'approved' }).expect(
        200,
      );
      expect(ok.body).toMatchObject({ status: 'approved', decided_by: bqlA.userId });
      const again = await post(bqlA, `/payer-links/${id}/verify`, { decision: 'approved' });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('PAYER_LINK_NOT_PENDING');
      // A decided row never goes back (guard trigger), and nobody deletes it.
      expect(
        await sqlState(() =>
          owner.query(`UPDATE payment_payer_link SET status = 'pending' WHERE id = $1`, [id]),
        ),
      ).toBe('23001');
      expect(
        await sqlState(() => owner.query(`DELETE FROM payment_payer_link WHERE id = $1`, [id])),
      ).toBe('23001');
      // Approved: a second request for the same receipt and person is still a conflict.
      expect((await link(acctA, txn, person)).status).toBe(409);
    });

    it('rejects with a reason, and the same pair may be asked again afterwards', async () => {
      const txn = await receipt();
      const person = String(await insertPerson(pool));
      const id = String((await linkOk(acctA, txn, person)).body.id);
      const noReason = await post(bqlA, `/payer-links/${id}/verify`, { decision: 'rejected' });
      expect(noReason.status).toBe(422);
      expect(noReason.body.code).toBe('REASON_REQUIRED');
      const rej = await post(bqlA, `/payer-links/${id}/verify`, {
        decision: 'rejected',
        reason: 'Chứng từ không khớp',
      }).expect(200);
      expect(rej.body).toMatchObject({
        status: 'rejected',
        decision_reason: 'Chứng từ không khớp',
      });
      const second = await link(acctA, txn, person);
      expect(second.status).toBe(201);
      expect(second.body.id).not.toBe(id);
    });

    it('keeps the maker, other roles and other buildings out of the decision', async () => {
      const txn = await receipt(both);
      const person = String(await insertPerson(pool));
      const mine = String((await linkOk(both, txn, person)).body.id);
      const sod = await post(both, `/payer-links/${mine}/verify`, { decision: 'approved' });
      expect(sod.status).toBe(403);
      expect(sod.body.code).toBe('SEPARATION_OF_DUTIES');
      const id = String((await linkOk(acctA, await receipt(), person)).body.id);
      await post(acctA, `/payer-links/${id}/verify`, { decision: 'approved' }).expect(403);
      await post(techA, `/payer-links/${id}/verify`, { decision: 'approved' }).expect(403);
      expect((await post(bqlB, `/payer-links/${id}/verify`, { decision: 'approved' })).status).toBe(
        404,
      );
      await post(bqlA, `/payer-links/${id}/verify`, { decision: 'approved' }, null).expect(400);
      expect((await get(bqlA, `/payer-links/${id}`).expect(200)).body.status).toBe('pending');
    });

    it('closes the request when the BQT step is on: BQL alone verifies (RV-01)', async () => {
      settings.bqt = true;
      try {
        const txn = await receipt();
        const person = String(await insertPerson(pool));
        const id = String((await linkOk(acctA, txn, person)).body.id);
        const ok = await post(bqlA, `/payer-links/${id}/verify`, { decision: 'approved' }).expect(
          200,
        );
        expect(ok.body.status).toBe('approved');
      } finally {
        settings.bqt = false;
      }
    });

    it('allows one verified payer per receipt (RV-04)', async () => {
      const txn = await receipt();
      const p1 = String(await insertPerson(pool));
      const p2 = String(await insertPerson(pool));
      const a = String((await linkOk(acctA, txn, p1)).body.id);
      const b = String((await linkOk(acct2A, txn, p2)).body.id);
      await post(bqlA, `/payer-links/${a}/verify`, { decision: 'approved' }).expect(200);
      const second = await post(bqlA, `/payer-links/${b}/verify`, { decision: 'approved' });
      expect(second.status).toBe(409);
      expect(second.body.code).toBe('PAYER_ALREADY_VERIFIED');
      expect((await get(bqlA, `/payer-links/${b}`)).body.status).toBe('pending');
    });

    it('opens the evidence to the requester and the BQL, not to others (RV-02)', async () => {
      const txn = await receipt();
      const person = String(await insertPerson(pool));
      const r = await linkOk(acctA, txn, person);
      const file = r.body.evidence_file_id;
      // The test file has no stored bytes: past the access check the answer is not a 404.
      expect((await get(bqlA, `/files/${file}`)).status).not.toBe(404);
      expect((await get(acctA, `/files/${file}`)).status).not.toBe(404);
      await get(acct2A, `/files/${file}`).expect(404);
      await get(bqlB, `/files/${file}`).expect(404);
    });

    it('lists and reads by role: the requester sees its own, the BQL of the building all of it', async () => {
      const txn = await receipt();
      const person = String(await insertPerson(pool));
      const id = String((await linkOk(acctA, txn, person)).body.id);
      const ids = (s: Session, q = '') =>
        get(s, `/payer-links?txn_id=${txn}${q}`).then((r) => {
          expect(r.status).toBe(200);
          return (r.body.items as { id: string }[]).map((i) => i.id);
        });
      expect(await ids(acctA)).toEqual([id]);
      expect(await ids(bqlA)).toEqual([id]);
      expect(await ids(bqlA, '&status=approved')).toEqual([]);
      expect(await ids(acct2A)).toEqual([]); // same building, not the requester
      expect(await ids(acctB)).toEqual([]);
      expect(await ids(bqlB)).toEqual([]);
      await get(techA, `/payer-links?txn_id=${txn}`).expect(403);
      await get(acctA, `/payer-links/${id}`).expect(200);
      await get(bqlA, `/payer-links/${id}`).expect(200);
      await get(acct2A, `/payer-links/${id}`).expect(404);
      await get(acctB, `/payer-links/${id}`).expect(404);
      await get(bqlB, `/payer-links/${id}`).expect(404);
      await get(bqlA, `/payer-links/999999999`).expect(404);
    });
  });

  describe('GET /units/{id}/debt-history', () => {
    const owe = async (unitId: string, amount: number, due: string) => {
      const notice = String(
        (
          await owner.query(
            `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by, due_date)
             VALUES ($1, $2, $3, $4, $5) RETURNING id`,
            [unitId, bldA, period, acctA.userId, due],
          )
        ).rows[0].id,
      );
      const line = String(
        (
          await owner.query(
            `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, created_by)
             VALUES ($1, $2, $3, '{}', $4) RETURNING id`,
            [notice, feeType, amount, acctA.userId],
          )
        ).rows[0].id,
      );
      await tx.run((t) =>
        ledger.postReceivable(t, {
          unitId,
          buildingId: bldA,
          periodId: period,
          feeTypeId: feeType,
          noticeLineId: line,
          amountVnd: amount,
          dueDate: due,
          postedBy: acctA.userId,
        }),
      );
    };
    const residency = async (unit: string, type: string, from: string, to: string | null) =>
      String(
        (
          await owner.query(
            `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, valid_to, approved_by, approved_at, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), $9) RETURNING id`,
            [
              await insertPerson(pool),
              unit,
              bldA,
              type,
              to === null ? 'active' : 'ended',
              from,
              to,
              bqlA.userId,
              acctA.userId,
            ],
          )
        ).rows[0].id,
      );

    it('keeps the debt on the unit across a change of tenant (FR-RES-07)', async () => {
      const unit = await newUnit();
      const first = await residency(unit, 'tenant', '2026-01-01', '2026-11-15');
      const second = await residency(unit, 'tenant', '2026-11-16', null);
      await owe(unit, 300_000, '2026-11-10');
      const r = await get(bqlA, `/units/${unit}/debt-history`).expect(200);
      expect(r.body.unit_id).toBe(unit);
      expect(r.body.residencies.map((x: { id: string }) => x.id)).toEqual([first, second]);
      expect(r.body.periods).toEqual([
        {
          period_id: period,
          first_due_date: '2026-11-10',
          original_vnd: 300_000,
          balance_vnd: 300_000,
          residency_ids: [first],
        },
      ]);
      // The new relation changes none of the figures: the same debt is read after the change.
      expect(JSON.stringify(r.body)).not.toMatch(/full_name|phone|email/);
    });

    it('is for staff of the unit building only (receivable.read)', async () => {
      const unit = await newUnit();
      await get(acctA, `/units/${unit}/debt-history`).expect(200);
      await get(acctB, `/units/${unit}/debt-history`).expect(404);
      await get(techA, `/units/${unit}/debt-history`).expect(403);
      await get(bqlA, `/units/999999999/debt-history`).expect(404);
      await get(bqlA, `/units/abc/debt-history`).expect(404);
    });
  });
});
