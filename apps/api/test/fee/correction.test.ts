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
import { ConsumptionReader } from '../../src/modules/mtr';
import { ProjectReader } from '../../src/modules/res';
import { ApprovalSettingsPort, Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S08-4: correction of a locked meter reading (FR-MTR-07, FR-MTR-09, D-077 rule 8, D-127; seq-05) against a real
// PostgreSQL, through the HTTP API. Water tiers are the seed's (0–10 m³ 6.000, 10–20 7.500, 20+ 9.000 đ/m³).
// After every test the ledger invariants hold for every unit touched (DoD S08).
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
const PASSWORD = ['mat-khau', 'dinh-chinh', '12345'].join('-');
const M3 = 1000;

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('FEE: meter reading correction (T08-S08-4)', { timeout: 120_000 }, () => {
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
  let consumption: ConsumptionReader;
  let project: string;
  let bldA: string;
  let bldB: string;
  let p09: string; // baseline readings only
  let p10: string; // origin of most corrections
  let p11: string; // current period, open
  let user: string;
  let acctA: Session;
  let acct2: Session;
  let techA: Session;
  let techB: Session;
  let bqlA: Session;
  let bqlB: Session;
  let both: Session; // TECH + BQL_HEAD in A: the maker who could approve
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
          [building, `C${tag}${seq++}`],
        )
      ).rows[0].id,
    );
    touched.add(id);
    return id;
  };

  /**
   * A unit meter and its locked readings, one per entry: `[periodId, value m³]`; the first is the baseline. The
   * periods are reopened for reading entry only while the rows are inserted (fixture shortcut, as S05 would).
   */
  const meterChain = async (unitId: string, chain: [string, number][], building = bldA) => {
    const meter = String(
      (
        await owner.query(
          `INSERT INTO meter (building_id, unit_id, kind, serial_no) VALUES ($1, $2, 'unit', $3) RETURNING id`,
          [building, unitId, `M${tag}${seq++}`],
        )
      ).rows[0].id,
    );
    const periods = [...new Set(chain.map(([p]) => p))];
    await owner.query(`UPDATE billing_period SET reading_locked_at = NULL WHERE id = ANY($1)`, [
      periods,
    ]);
    const readings: string[] = [];
    try {
      let prev: { id: string; value: number } | undefined;
      for (const [periodId, value] of chain) {
        const cutoff = (
          await owner.query(
            `SELECT to_char(cutoff_date, 'YYYY-MM-DD') AS d FROM billing_period WHERE id = $1`,
            [periodId],
          )
        ).rows[0].d as string;
        const id = String(
          (
            await owner.query(
              `INSERT INTO meter_reading (meter_id, period_id, building_id, unit_id, value_m3_x1000, prev_reading_id,
                                          consumption_m3_x1000, measured_on, source, recorded_by)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'simulated', $9) RETURNING id`,
              [
                meter,
                periodId,
                building,
                unitId,
                value * M3,
                prev?.id ?? null,
                prev ? (value - prev.value) * M3 : null,
                cutoff,
                user,
              ],
            )
          ).rows[0].id,
        );
        await owner.query(`UPDATE meter_reading SET status = 'locked' WHERE id = $1`, [id]);
        readings.push(id);
        prev = { id, value };
      }
    } finally {
      await owner.query(`UPDATE billing_period SET reading_locked_at = now() WHERE id = ANY($1)`, [
        periods,
      ]);
    }
    return { meter, readings };
  };

  /** An issued (or draft) notice with one receivable per line, booked through the S06-1 ledger gate. */
  const notice = async (
    unitId: string,
    periodId: string,
    lines: { type: string; amount: number }[],
    opts: { draft?: boolean } = {},
  ) => {
    const id = String(
      (
        await owner.query(
          `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by, due_date)
           VALUES ($1, $2, $3, $4, '2026-11-20') RETURNING id`,
          [unitId, bldA, periodId, user],
        )
      ).rows[0].id,
    );
    const receivables: string[] = [];
    for (const l of lines) {
      const line = String(
        (
          await owner.query(
            `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, created_by)
             VALUES ($1, $2, $3, '{}', $4) RETURNING id`,
            [id, fee[l.type], l.amount, user],
          )
        ).rows[0].id,
      );
      const posted = await tx.run((t) =>
        ledger.postReceivable(t, {
          unitId,
          buildingId: bldA,
          periodId,
          feeTypeId: fee[l.type]!,
          noticeLineId: line,
          amountVnd: l.amount,
          dueDate: '2026-11-20',
          postedBy: user,
        }),
      );
      receivables.push(posted.receivableId);
    }
    if (!opts.draft) {
      await owner.query(
        `UPDATE fee_notice SET status = 'issued', issued_at = now(), issued_by = $2 WHERE id = $1`,
        [id, user],
      );
    }
    return { notice: id, receivables };
  };
  const water = (unitId: string, periodId: string, amount: number) =>
    notice(unitId, periodId, [{ type: 'water', amount }]);

  const evidence = async (s: Session) =>
    String(
      (
        await owner.query(
          `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
           VALUES ($1, $2, $3, 'application/pdf', 10, 'evidence', $4) RETURNING id`,
          [bldA, `k-${randomUUID()}`, '0'.repeat(64), s.userId],
        )
      ).rows[0].id,
    );
  const requestCorrection = async (
    readingId: string,
    valueM3: number,
    s: Session = techA,
    expectStatus = 201,
  ) =>
    post(s, '/meter-reading-corrections', {
      reading_id: readingId,
      corrected_value_m3_x1000: Math.round(valueM3 * M3),
      reason: 'Đọc nhầm chữ số',
      evidence_file_id: await evidence(s),
    }).expect(expectStatus);
  const approve = (id: string, s: Session = bqlA, key: string | null = randomUUID()) =>
    post(s, `/meter-reading-corrections/${id}/approve`, {}, key);

  const balances = async (unitId: string) => {
    const { rows } = await owner.query(
      `SELECT receivable_vnd::int AS r, credit_vnd::int AS c FROM v_unit_balance WHERE unit_id = $1`,
      [unitId],
    );
    return { receivable: rows[0]?.r ?? 0, credit: rows[0]?.c ?? 0 };
  };
  const receivableBalance = async (id: string) =>
    Number(
      (
        await owner.query(`SELECT balance_vnd FROM v_receivable_balance WHERE receivable_id = $1`, [
          id,
        ])
      ).rows[0].balance_vnd,
    );
  const correctionAdjustments = async (unitId: string) =>
    (
      await owner.query(
        `SELECT amount_vnd::int AS amount, origin_period_id::text AS origin, booking_period_id::text AS booking,
                status, source_correction_id::text AS correction
         FROM adjustment WHERE unit_id = $1 AND source_correction_id IS NOT NULL ORDER BY id`,
        [unitId],
      )
    ).rows;
  const payCash = (unitId: string, amount: number) =>
    post(acctA, '/payments', {
      method: 'cash',
      received_date: '2026-11-06',
      reference_no: `DC-${tag}-${seq++}`,
      unit_id: unitId,
      amount_vnd: amount,
    });

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    project = String(
      (await owner.query(`INSERT INTO project (name) VALUES ('Dự án đính chính') RETURNING id`))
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
            `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, reading_locked_at)
             VALUES ($1, $2, $3, $4, now()) RETURNING id`,
            [project, code, cutoff, start],
          )
        ).rows[0].id,
      );
    p09 = await mkPeriod('2026-09', '2026-09-25', '2026-08-26');
    p10 = await mkPeriod('2026-10', '2026-10-25', '2026-09-26');
    p11 = await mkPeriod('2026-11', '2026-11-25', '2026-10-26');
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
    consumption = app.get(ConsumptionReader, { strict: false });
    acctA = await newSession(['ACCOUNTANT'], bldA);
    acct2 = await newSession(['ACCOUNTANT'], bldA);
    techA = await newSession(['TECH'], bldA);
    techB = await newSession(['TECH'], bldB);
    bqlA = await newSession(['BQL_HEAD'], bldA);
    bqlB = await newSession(['BQL_HEAD'], bldB);
    both = await newSession(['TECH', 'BQL_HEAD'], bldA);
    user = acctA.userId;
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });
  afterEach(async () => {
    settings.separation = true;
    settings.bqt = false;
    await owner.query(
      `UPDATE billing_period SET financial_closed_at = NULL WHERE id = ANY($1::bigint[])`,
      [[p09, p10, p11]],
    );
    if (touched.size === 0) return;
    const units = [...touched];
    expect(await tx.run((t) => recon.check(t, units))).toEqual([]);
    const { rows } = await owner.query(
      `SELECT unit_id FROM v_unit_balance WHERE unit_id = ANY($1::bigint[]) AND credit_vnd < 0`,
      [units],
    );
    expect(rows).toEqual([]);
  });

  const effective = async (unitId: string, periodId: string) => {
    const c = await tx.run((t) => consumption.unitConsumption(t, periodId, unitId));
    return c.state === 'ok' ? c.totalM3x1000 / M3 : c.state;
  };

  it('re-prices both affected periods and books each difference once (FR-MTR-09, D-127)', async () => {
    const u = await newUnit();
    // 100 → 110 → 125: 10 m³ in 2026-10 (60.000), 15 m³ in 2026-11 (97.500).
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
      [p11, 125],
    ]);
    const n10 = await water(u, p10, 60_000);
    const n11 = await water(u, p11, 97_500);
    // 110 was really 108: 8 m³ (48.000) and 17 m³ (112.500).
    const req = await requestCorrection(readings[1]!, 108);
    expect(req.body).toMatchObject({
      status: 'pending',
      reading_id: readings[1],
      original_value_m3_x1000: 110_000,
      corrected_value_m3_x1000: 108_000,
      requested_by: techA.userId,
      decided_by: null,
    });
    expect(req.body.affected.map((a: { period_id: string }) => a.period_id).sort()).toEqual(
      [p10, p11].sort(),
    );
    // Pending changes nothing yet.
    expect(await effective(u, p10)).toBe(10);
    const key = randomUUID();
    const ok = await approve(req.body.id, bqlA, key).expect(200);
    expect(ok.body).toMatchObject({ id: req.body.id, status: 'approved' });
    const byPeriod = Object.fromEntries(
      ok.body.periods.map((p: { period_id: string }) => [p.period_id, p]),
    );
    expect(byPeriod[p10]).toMatchObject({
      outcome: 'posted',
      notice_id: n10.notice,
      correct_amount_vnd: 48_000,
      recorded_vnd: 60_000,
      delta_vnd: -12_000,
      booking_period_id: p10,
      credit_in_vnd: 0,
    });
    expect(byPeriod[p11]).toMatchObject({
      outcome: 'posted',
      notice_id: n11.notice,
      correct_amount_vnd: 112_500,
      recorded_vnd: 97_500,
      delta_vnd: 15_000,
      booking_period_id: p11,
    });
    expect(ok.body.periods.map((p: { period_id: string }) => p.period_id)).toEqual([p10, p11]);
    expect(await effective(u, p10)).toBe(8);
    expect(await effective(u, p11)).toBe(17);
    expect(await receivableBalance(n10.receivables[0]!)).toBe(48_000);
    expect(await receivableBalance(n11.receivables[0]!)).toBe(112_500);
    expect(await balances(u)).toEqual({ receivable: 160_500, credit: 0 });
    expect(await correctionAdjustments(u)).toEqual([
      { amount: -12_000, origin: p10, booking: p10, status: 'approved', correction: req.body.id },
      { amount: 15_000, origin: p11, booking: p11, status: 'approved', correction: req.body.id },
    ]);
    // The original reading never changes (append-only); the resident is told, with the original notice.
    const { rows: r } = await owner.query(
      `SELECT value_m3_x1000::int AS v FROM meter_reading WHERE id = $1`,
      [readings[1]],
    );
    expect(r[0].v).toBe(110_000);
    const { rows: ann } = await owner.query(
      `SELECT fee_notice_id::text AS n, body FROM announcement WHERE fee_notice_id = ANY($1::bigint[]) ORDER BY id`,
      [[n10.notice, n11.notice]],
    );
    expect(ann.map((a) => a.n)).toEqual([n10.notice, n11.notice]);
    expect(ann[0].body).toContain('giảm 12.000');
    // Replay: same answer, nothing booked twice; a new key finds it decided.
    const again = await approve(req.body.id, bqlA, key).expect(200);
    expect(again.body).toEqual(ok.body);
    const late = await approve(req.body.id).expect(409);
    expect(late.body.code).toBe('NOT_PENDING');
    expect(await correctionAdjustments(u)).toHaveLength(2);
    const view = await get(techA, `/meter-reading-corrections/${req.body.id}`).expect(200);
    expect(view.body).toMatchObject({ status: 'approved', decided_by: bqlA.userId });
    const { rows: audit } = await owner.query(
      `SELECT action FROM audit_log WHERE object_type = 'meter_reading_correction' AND object_id = $1 ORDER BY id`,
      [req.body.id],
    );
    expect(audit.map((a) => a.action)).toEqual([
      'meter_reading_correction.request',
      'meter_reading_correction.approve',
    ]);
    // The database keeps one difference per (correction, origin period).
    expect(
      await sqlState(() =>
        owner.query(
          `INSERT INTO adjustment (kind, unit_id, building_id, target_notice_id, target_receivable_id, origin_period_id,
                                   amount_vnd, reason, evidence_file_id, requested_by, source_correction_id)
           SELECT kind, unit_id, building_id, target_notice_id, target_receivable_id, origin_period_id, amount_vnd,
                  reason, evidence_file_id, requested_by, source_correction_id
           FROM adjustment WHERE source_correction_id = $1 LIMIT 1`,
          [req.body.id],
        ),
      ),
    ).toBe('23505');
  });

  it('books only what is left after an earlier adjustment of the same water charge', async () => {
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 115],
    ]);
    const n = await water(u, p10, 97_500); // 15 m³
    const adj = await post(acct2, '/adjustments', {
      kind: 'adjust_notice',
      target_notice_id: n.notice,
      amount_vnd: -30_000,
      reason: 'Giảm trừ rò rỉ',
      evidence_file_id: await evidence(acct2),
    }).expect(201);
    await post(bqlA, `/adjustments/${adj.body.id}/approve`).expect(200);
    expect(await receivableBalance(n.receivables[0]!)).toBe(67_500);
    // 15 → 17 m³ is 112.500; the receivable already charges 67.500, so +45.000.
    const c = await requestCorrection(readings[1]!, 117);
    const ok = await approve(c.body.id).expect(200);
    expect(ok.body.periods).toMatchObject([
      { period_id: p10, recorded_vnd: 67_500, correct_amount_vnd: 112_500, delta_vnd: 45_000 },
    ]);
    expect(await receivableBalance(n.receivables[0]!)).toBe(112_500);
  });

  it('turns an overpaid difference into Dư có (FR-PAY-17)', async () => {
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
    ]);
    const n = await water(u, p10, 60_000);
    await payCash(u, 60_000).expect(201);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    const c = await requestCorrection(readings[1]!, 108);
    const ok = await approve(c.body.id).expect(200);
    expect(ok.body.periods[0]).toMatchObject({ delta_vnd: -12_000, credit_in_vnd: 12_000 });
    expect(await receivableBalance(n.receivables[0]!)).toBe(0);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 12_000 });
    const { rows } = await owner.query(`SELECT body FROM announcement WHERE fee_notice_id = $1`, [
      n.notice,
    ]);
    expect(rows[0].body).toContain('Dư có');
  });

  it('books into the earliest open period once the origin is closed (FR-PAY-14)', async () => {
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
    ]);
    await water(u, p10, 60_000);
    const c = await requestCorrection(readings[1]!, 112);
    await owner.query(`UPDATE billing_period SET financial_closed_at = now() WHERE id = $1`, [p10]);
    const ok = await approve(c.body.id).expect(200);
    expect(ok.body.periods).toMatchObject([
      { period_id: p10, delta_vnd: 15_000, booking_period_id: p11 },
    ]);
    expect(await correctionAdjustments(u)).toMatchObject([{ origin: p10, booking: p11 }]);
    const { rows } = await owner.query(
      `SELECT period_id::text AS p FROM ledger_entry WHERE unit_id = $1 AND entry_type = 'adjustment'`,
      [u],
    );
    expect(rows).toEqual([{ p: p11 }]);
  });

  it('leaves an unissued period to its draft and refuses one still in review', async () => {
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
      [p11, 120],
    ]);
    await water(u, p10, 60_000);
    // 2026-11 has no notice yet: the draft will read the corrected figure.
    const c = await requestCorrection(readings[1]!, 105);
    const ok = await approve(c.body.id).expect(200);
    expect(ok.body.periods).toMatchObject([
      { period_id: p10, outcome: 'posted', delta_vnd: -30_000 },
      { period_id: p11, outcome: 'not_issued', delta_vnd: 0 },
    ]);
    expect(await effective(u, p11)).toBe(15);

    const v = await newUnit();
    const chain = await meterChain(v, [
      [p09, 100],
      [p10, 110],
    ]);
    await notice(v, p10, [{ type: 'water', amount: 60_000 }], { draft: true });
    const d = await requestCorrection(chain.readings[1]!, 112);
    const busy = await approve(d.body.id).expect(409);
    expect(busy.body.code).toBe('NOTICE_IN_PROGRESS');
    const still = await get(bqlA, `/meter-reading-corrections/${d.body.id}`).expect(200);
    expect(still.body.status).toBe('pending');
    expect(await effective(v, p10)).toBe(10);
  });

  it('reports no difference, and asks for manual handling when the notice priced no water', async () => {
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
    ]);
    // Already priced at 12 m³ by hand (75.000): the correction to 112 changes nothing in money.
    await water(u, p10, 75_000);
    const c = await requestCorrection(readings[1]!, 112);
    const ok = await approve(c.body.id).expect(200);
    expect(ok.body.periods).toMatchObject([{ outcome: 'no_difference', delta_vnd: 0 }]);
    expect(await correctionAdjustments(u)).toEqual([]);

    const v = await newUnit();
    const chain = await meterChain(v, [
      [p09, 100],
      [p10, 100],
    ]);
    await notice(v, p10, [{ type: 'management', amount: 50_000 }]); // 0 m³: no water line
    const d = await requestCorrection(chain.readings[1]!, 103);
    const manual = await approve(d.body.id).expect(409);
    expect(manual.body.code).toBe('MANUAL_REQUIRED');
    expect((await get(bqlA, `/meter-reading-corrections/${d.body.id}`)).body.status).toBe(
      'pending',
    );
  });

  it('sums two corrections of two meters of one unit approved at the same time', async () => {
    const u = await newUnit();
    // Two meters: 10 + 5 = 15 m³ (97.500) → 12 + 8 = 20 m³ (135.000): +37.500 in total, whatever the order.
    const a = await meterChain(u, [
      [p09, 100],
      [p10, 110],
    ]);
    const b = await meterChain(u, [
      [p09, 50],
      [p10, 55],
    ]);
    const n = await water(u, p10, 97_500);
    const ca = await requestCorrection(a.readings[1]!, 112);
    const cb = await requestCorrection(b.readings[1]!, 58);
    const [ra, rb] = await Promise.all([approve(ca.body.id), approve(cb.body.id)]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    const deltas = [ra.body.periods[0].delta_vnd, rb.body.periods[0].delta_vnd];
    // A first: 17 m³ (+15.000) then 20 m³ (+22.500); B first: 18 m³ (+22.500) then 20 m³ (+15.000).
    expect([...deltas].sort((x, y) => x - y)).toEqual([15_000, 22_500]);
    expect(await effective(u, p10)).toBe(20);
    expect(await receivableBalance(n.receivables[0]!)).toBe(135_000);
  });

  it('S84-01/02/04: approve ∥ reject, a pending adjustment, a stretch over a missing period', async () => {
    // Approve and reject of one correction at the same time: one wins, the other finds it decided (no 40P01).
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
    ]);
    await water(u, p10, 60_000);
    const c = await requestCorrection(readings[1]!, 108);
    const race = await Promise.all([
      approve(c.body.id),
      post(bqlA, `/meter-reading-corrections/${c.body.id}/reject`, { reason: 'Trùng' }),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(race.find((r) => r.status === 409)?.body.code).toBe('NOT_PENDING');

    // A pending adjustment of the same water notice blocks the approval until it is decided.
    const v = await newUnit();
    const chain = await meterChain(v, [
      [p09, 100],
      [p10, 110],
    ]);
    const n = await water(v, p10, 60_000);
    const adj = await post(acct2, '/adjustments', {
      kind: 'adjust_notice',
      target_notice_id: n.notice,
      amount_vnd: -12_000,
      reason: 'Sai chỉ số',
      evidence_file_id: await evidence(acct2),
    }).expect(201);
    const d = await requestCorrection(chain.readings[1]!, 108);
    const blocked = await approve(d.body.id).expect(409);
    expect(blocked.body.code).toBe('ADJUSTMENT_PENDING');
    await post(bqlA, `/adjustments/${adj.body.id}/reject`, { reason: 'Đã đính chính' }).expect(200);
    const ok = await approve(d.body.id).expect(200);
    expect(ok.body.periods).toMatchObject([{ delta_vnd: -12_000 }]);

    // 2026-10 has no closing reading: the stretch 100 → 130 runs from 2026-09 to 2026-11, so it is manual.
    const w = await newUnit();
    const gap = await meterChain(w, [
      [p09, 100],
      [p11, 130],
    ]);
    await water(w, p11, 225_000); // 30 m³
    const e = await requestCorrection(gap.readings[0]!, 98);
    const manual = await approve(e.body.id).expect(409);
    expect(manual.body.code).toBe('MANUAL_REQUIRED');
    expect((await get(bqlA, `/meter-reading-corrections/${e.body.id}`)).body.status).toBe(
      'pending',
    );
  });

  it('PoC-7: approval and a payment on the same unit run together without deadlock', async () => {
    const units: { u: string; correction: string }[] = [];
    for (let i = 0; i < 4; i++) {
      const u = await newUnit();
      const { readings } = await meterChain(u, [
        [p09, 100],
        [p10, 110],
      ]);
      await water(u, p10, 60_000);
      units.push({ u, correction: (await requestCorrection(readings[1]!, 108)).body.id });
    }
    const results = await Promise.all(
      units.flatMap(({ u, correction }) => [approve(correction), payCash(u, 60_000)]),
    );
    expect(results.map((r) => r.status)).toEqual(units.flatMap(() => [200, 201]));
    // Whichever ran first: 48.000 owed, 60.000 paid ⇒ nothing owed, 12.000 Dư có.
    for (const { u } of units) expect(await balances(u)).toEqual({ receivable: 0, credit: 12_000 });
  });

  it('S81-10: two adjustments of one notice approved at the same time', async () => {
    const u = await newUnit();
    const n = await notice(u, p10, [{ type: 'management', amount: 100_000 }]);
    const mk = async (amount: number) =>
      (
        await post(acct2, '/adjustments', {
          kind: 'adjust_notice',
          target_notice_id: n.notice,
          amount_vnd: amount,
          reason: 'Sai đơn giá',
          evidence_file_id: await evidence(acct2),
        }).expect(201)
      ).body.id as string;
    const a1 = await mk(-30_000);
    const a2 = await mk(-50_000);
    const both2 = await Promise.all([
      post(bqlA, `/adjustments/${a1}/approve`),
      post(bqlA, `/adjustments/${a2}/approve`),
    ]);
    expect(both2.map((r) => r.status)).toEqual([200, 200]);
    expect(await receivableBalance(n.receivables[0]!)).toBe(20_000);

    // Together they would charge less than 0: exactly one wins, the other is refused.
    const v = await newUnit();
    const m = await notice(v, p10, [{ type: 'management', amount: 100_000 }]);
    const mk2 = async (amount: number) =>
      (
        await post(acct2, '/adjustments', {
          kind: 'adjust_notice',
          target_notice_id: m.notice,
          amount_vnd: amount,
          reason: 'Sai đơn giá',
          evidence_file_id: await evidence(acct2),
        }).expect(201)
      ).body.id as string;
    const b1 = await mk2(-60_000);
    const b2 = await mk2(-70_000);
    const race = await Promise.all([
      post(bqlA, `/adjustments/${b1}/approve`),
      post(bqlA, `/adjustments/${b2}/approve`),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(race.find((r) => r.status === 409)?.body.code).toBe('ADJUSTMENT_EXCEEDS_CHARGE');
    expect([40_000, 30_000]).toContain(await receivableBalance(m.receivables[0]!));
  });

  it('keeps maker and checker apart and the building scope (FR-AUTH-04)', async () => {
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
    ]);
    await water(u, p10, 60_000);
    const c = await requestCorrection(readings[1]!, 111, both);
    const self = await approve(c.body.id, both);
    expect([403, 409]).toContain(self.status);
    expect(self.body.code).toBe('SEPARATION_OF_DUTIES');
    await approve(c.body.id, techA).expect(403);
    await approve(c.body.id, acctA).expect(403);
    await approve(c.body.id, bqlB).expect(404);
    await approve(c.body.id, bqlA, null).expect(400);
    await approve(c.body.id).expect(200);
  });

  it('MTR: a new reading is measured from the corrected value of its predecessor (BR-201)', async () => {
    const u = await newUnit();
    const { meter, readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
    ]);
    const c = await requestCorrection(readings[1]!, 120);
    const ok = await approve(c.body.id).expect(200);
    expect(ok.body.periods).toMatchObject([{ period_id: p10, outcome: 'not_issued' }]);
    await owner.query(`UPDATE billing_period SET reading_locked_at = NULL WHERE id = $1`, [p11]);
    try {
      const record = async (value: number) =>
        post(techA, '/meter-readings', {
          meter_id: meter,
          period_id: p11,
          value_m3_x1000: value * M3,
          photo_file_id: String(
            (
              await owner.query(
                `INSERT INTO file_object (building_id, storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by)
                 VALUES ($1, $2, $3, 'image/jpeg', 10, 'meter_photo', $4) RETURNING id`,
                [bldA, `k-${randomUUID()}`, '0'.repeat(64), techA.userId],
              )
            ).rows[0].id,
          ),
          measured_on: '2026-11-05',
        });
      // 115 is above the stored 110 but below the effective 120.
      const low = await record(115);
      expect(low.status, JSON.stringify(low.body)).toBe(422);
      expect(low.body.code).toBe('READING_DECREASE');
      const fine = await record(121);
      expect(fine.status, JSON.stringify(fine.body)).toBe(201);
    } finally {
      await owner.query(`UPDATE billing_period SET reading_locked_at = now() WHERE id = $1`, [p11]);
    }
  });

  it('MTR: request, list and reject; refuses decreases, duplicates and unlocked readings', async () => {
    const u = await newUnit();
    const { readings } = await meterChain(u, [
      [p09, 100],
      [p10, 110],
      [p11, 125],
    ]);
    // BR-201: the reading may not go below its predecessor nor above its successor.
    const low = await requestCorrection(readings[1]!, 99, techA, 422);
    expect(low.body.code).toBe('READING_DECREASE');
    const high = await requestCorrection(readings[1]!, 126, techA, 422);
    expect(high.body.code).toBe('READING_DECREASE');
    const same = await requestCorrection(readings[1]!, 110, techA, 422);
    expect(same.body.code).toBe('NO_CHANGE');
    await requestCorrection(readings[1]!, 109, bqlA, 403);
    await requestCorrection(readings[1]!, 109, techB, 404);
    const c = await requestCorrection(readings[1]!, 109);
    const dup = await requestCorrection(readings[1]!, 108, techA, 409);
    expect(dup.body.code).toBe('CORRECTION_PENDING');

    const mine = await get(techA, '/meter-reading-corrections?status=pending').expect(200);
    expect(mine.body.items.map((i: { id: string }) => i.id)).toContain(c.body.id);
    const theirs = await get(techB, '/meter-reading-corrections').expect(200);
    expect(theirs.body.items.map((i: { id: string }) => i.id)).not.toContain(c.body.id);
    await get(techB, `/meter-reading-corrections/${c.body.id}`).expect(404);

    await post(bqlA, `/meter-reading-corrections/${c.body.id}/reject`, {}).expect(400);
    await post(techA, `/meter-reading-corrections/${c.body.id}/reject`, { reason: 'x' }).expect(
      403,
    );
    const key = randomUUID();
    const rej = await post(
      bqlA,
      `/meter-reading-corrections/${c.body.id}/reject`,
      { reason: 'Ảnh chụp không rõ' },
      key,
    ).expect(200);
    expect(rej.body).toMatchObject({
      status: 'rejected',
      decided_by: bqlA.userId,
      reject_reason: 'Ảnh chụp không rõ',
    });
    const replay = await post(
      bqlA,
      `/meter-reading-corrections/${c.body.id}/reject`,
      { reason: 'Ảnh chụp không rõ' },
      key,
    ).expect(200);
    expect(replay.body).toEqual(rej.body);
    expect((await approve(c.body.id).expect(409)).body.code).toBe('NOT_PENDING');
    expect(await effective(u, p10)).toBe(10);
    // After a rejection a new request is allowed; an approved one then sets the effective value.
    const c2 = await requestCorrection(readings[1]!, 112);
    await approve(c2.body.id).expect(200);
    expect(await effective(u, p10)).toBe(12);
    expect(await effective(u, p11)).toBe(13);
    // A second correction is measured against the effective value.
    const back = await requestCorrection(readings[1]!, 112, techA, 422);
    expect(back.body.code).toBe('NO_CHANGE');

    // Not locked: refused by the service and by the database.
    const v = await newUnit();
    const meter = String(
      (
        await owner.query(
          `INSERT INTO meter (building_id, unit_id, kind) VALUES ($1, $2, 'unit') RETURNING id`,
          [bldA, v],
        )
      ).rows[0].id,
    );
    const open = await owner.query(
      `INSERT INTO billing_period (project_id, code, cutoff_date, period_start)
       VALUES ($1, '2026-12', '2026-12-25', '2026-11-26') RETURNING id`,
      [project],
    );
    const loose = String(
      (
        await owner.query(
          `INSERT INTO meter_reading (meter_id, period_id, building_id, unit_id, value_m3_x1000, measured_on,
                                      source, recorded_by)
           VALUES ($1, $2, $3, $4, 5000, '2026-12-25', 'simulated', $5) RETURNING id`,
          [meter, open.rows[0].id, bldA, v, user],
        )
      ).rows[0].id,
    );
    const nl = await requestCorrection(loose, 6, techA, 409);
    expect(nl.body.code).toBe('READING_NOT_LOCKED');
    expect(
      await sqlState(() =>
        owner.query(
          `INSERT INTO meter_reading_correction (reading_id, corrected_value_x1000, reason, evidence_file_id,
                                                 requested_by) VALUES ($1, 6000, 'x', $2, $3)`,
          [loose, c.body.evidence_file_id, techA.userId],
        ),
      ),
    ).toBe('23001');
    // Append-only: no delete, no edit of anything but the status.
    expect(
      await sqlState(() =>
        owner.query(`DELETE FROM meter_reading_correction WHERE id = $1`, [c.body.id]),
      ),
    ).toBe('23001');
    expect(
      await sqlState(() =>
        owner.query(`UPDATE meter_reading_correction SET status = 'pending' WHERE id = $1`, [
          c2.body.id,
        ]),
      ),
    ).toBe('23001');
  });
});
