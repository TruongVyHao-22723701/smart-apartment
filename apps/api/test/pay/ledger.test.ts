import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { LedgerReconciler, LedgerService } from '../../src/modules/pay';
import { DebtSummaryReader, TxRunner } from '../../src/platform';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S06-1: PAY ledger core against a real PostgreSQL (FR-PAY-03, FR-PAY-05, INV-4/6/7, data-model §5, §6).
describe.skipIf(!hasDb)('PAY ledger core (T08-S06-1)', { timeout: 60_000 }, () => {
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let tx: TxRunner;
  let ledger: LedgerService;
  let recon: LedgerReconciler;
  let debt: DebtSummaryReader;
  let building: string;
  let period: string;
  let user: string;
  const fee: Record<string, string> = {};
  let line = 0;

  const newUnit = async (): Promise<string> =>
    String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [building, `U${tag}${line++}`],
        )
      ).rows[0].id,
    );
  /** A notice line to post from: the FK receivable.notice_line_id -> fee_notice_line needs a real one (S06-3). */
  const noticeLine = async (unitId: string): Promise<string> => {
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
  const post = async (
    unitId: string,
    feeCode: string,
    amountVnd: number,
    dueDate = '2026-12-10',
  ) => {
    const noticeLineId = await noticeLine(unitId);
    return tx.run((t) =>
      ledger.postReceivable(t, {
        unitId,
        buildingId: building,
        periodId: period,
        feeTypeId: fee[feeCode]!,
        noticeLineId,
        amountVnd,
        dueDate,
        postedBy: user,
      }),
    );
  };
  /** Dư có from a payment: S07 is not here yet, so the owner writes the credit_in line directly. */
  const giveCredit = (unitId: string, amount: number) =>
    owner.query(
      `INSERT INTO ledger_entry (unit_id, building_id, account, entry_type, amount_vnd, period_id, posted_by)
       VALUES ($1, $2, 'unit_credit', 'credit_in', $3, $4, $5)`,
      [unitId, building, amount, period, user],
    );
  const apply = (unitId: string) =>
    tx.run((t) =>
      ledger.applyCredit(t, { unitId, buildingId: building, periodId: period, postedBy: user }),
    );
  const balances = async (unitId: string) => {
    const { rows } = await owner.query(
      `SELECT receivable_vnd::int AS r, credit_vnd::int AS c FROM v_unit_balance WHERE unit_id = $1`,
      [unitId],
    );
    return { receivable: rows[0]?.r ?? 0, credit: rows[0]?.c ?? 0 };
  };
  const violations = (unitId: string) => tx.run((t) => recon.check(t, [unitId]));

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    const project = (
      await owner.query(`INSERT INTO project (name) VALUES ('Dự án sổ cái') RETURNING id`)
    ).rows[0].id;
    building = String(
      (
        await owner.query(
          `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
          [project, `L${tag}`],
        )
      ).rows[0].id,
    );
    period = String(
      (
        await owner.query(
          `INSERT INTO billing_period (project_id, code, cutoff_date, period_start)
           VALUES ($1, '2026-11', '2026-11-25', '2026-10-26') RETURNING id`,
          [project],
        )
      ).rows[0].id,
    );
    const personId = await insertPerson(owner);
    user = String(
      (
        await owner.query(
          `INSERT INTO user_account (person_id, login_id, password_hash, password_changed_at)
           VALUES ($1, $2, 'x', now()) RETURNING id`,
          [personId, `Ledger.${tag}`],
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
        }),
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    tx = app.get(TxRunner, { strict: false });
    ledger = app.get(LedgerService, { strict: false });
    recon = app.get(LedgerReconciler, { strict: false });
    debt = app.get(DebtSummaryReader, { strict: false });
    afterAll(async () => {
      await app.close();
      await pool.end();
      await owner.end();
    });
  });

  it('posts a receivable with its charge, whole VND only', async () => {
    const u = await newUnit();
    const r = await post(u, 'management', 120_000);
    expect(r.created).toBe(true);
    expect(await balances(u)).toEqual({ receivable: 120_000, credit: 0 });
    await expect(post(u, 'management', 100.5)).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
    await expect(post(u, 'management', 0)).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
    expect(await violations(u)).toEqual([]);
  });

  it('is idempotent on the notice line; different content is a conflict', async () => {
    const u = await newUnit();
    const input = {
      unitId: u,
      buildingId: building,
      periodId: period,
      feeTypeId: fee.water!,
      noticeLineId: await noticeLine(u),
      amountVnd: 50_000,
      dueDate: '2026-12-10',
      postedBy: user,
    };
    const first = await tx.run((t) => ledger.postReceivable(t, input));
    const again = await tx.run((t) => ledger.postReceivable(t, input));
    expect(again).toEqual({ receivableId: first.receivableId, created: false });
    await expect(
      tx.run((t) => ledger.postReceivable(t, { ...input, amountVnd: 60_000 })),
    ).rejects.toMatchObject({ status: 409, code: 'RECEIVABLE_CONFLICT' });
    expect(await balances(u)).toEqual({ receivable: 50_000, credit: 0 });
    // Two parallel replays still write one charge.
    const input2 = { ...input, noticeLineId: await noticeLine(u) };
    await Promise.all([
      tx.run((t) => ledger.postReceivable(t, input2)),
      tx.run((t) => ledger.postReceivable(t, input2)),
    ]);
    expect(await balances(u)).toEqual({ receivable: 100_000, credit: 0 });
  });

  it('leaves no row when the flow fails after posting (PoC-7)', async () => {
    const u = await newUnit();
    await expect(
      tx.run(async (t) => {
        await ledger.postReceivable(t, {
          unitId: u,
          buildingId: building,
          periodId: period,
          feeTypeId: fee.water!,
          noticeLineId: await noticeLine(u),
          amountVnd: 10_000,
          dueDate: '2026-12-10',
          postedBy: user,
        });
        throw new Error('injected failure at the end of the flow');
      }),
    ).rejects.toThrow('injected');
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
    const { rows } = await owner.query(
      `SELECT count(*)::int AS n FROM receivable WHERE unit_id = $1`,
      [u],
    );
    expect(rows[0].n).toBe(0);
  });

  it('offsets Dư có oldest first, then by fee priority, never above the credit (FR-PAY-03)', async () => {
    const u = await newUnit();
    // Posted in the wrong order on purpose: id order must not decide.
    await post(u, 'management', 50_000, '2026-12-10');
    await post(u, 'water', 20_000, '2026-12-10');
    const older = await post(u, 'other', 5_000, '2026-11-10');
    await giveCredit(u, 30_000);
    const res = await apply(u);
    expect(res.appliedVnd).toBe(30_000);
    // older first (5 000), then water (20 000), then 5 000 of management.
    expect(res.applied.map((a) => a.amountVnd)).toEqual([5_000, 20_000, 5_000]);
    expect(res.applied[0]!.receivableId).toBe(older.receivableId);
    expect(await balances(u)).toEqual({ receivable: 45_000, credit: 0 });
    expect(await violations(u)).toEqual([]);
    // Converges: nothing left to offset.
    expect((await apply(u)).appliedVnd).toBe(0);
  });

  it('keeps the remainder when the credit exceeds the debt, and the next issue offsets it', async () => {
    const u = await newUnit();
    await post(u, 'water', 10_000);
    await giveCredit(u, 25_000);
    expect((await apply(u)).appliedVnd).toBe(10_000);
    expect(await balances(u)).toEqual({ receivable: 0, credit: 15_000 });
    await post(u, 'management', 40_000, '2027-01-10');
    expect((await apply(u)).appliedVnd).toBe(15_000);
    expect(await balances(u)).toEqual({ receivable: 25_000, credit: 0 });
    expect(await violations(u)).toEqual([]);
  });

  it('serialises parallel offsets on one unit: the credit never goes negative (§5.3.1 ca 6)', async () => {
    const u = await newUnit();
    await post(u, 'management', 100_000);
    await giveCredit(u, 10_000);
    const results = await Promise.all([apply(u), apply(u), apply(u)]);
    expect(results.map((r) => r.appliedVnd).sort()).toEqual([0, 0, 10_000]);
    expect(await balances(u)).toEqual({ receivable: 90_000, credit: 0 });
    expect(await violations(u)).toEqual([]);
  });

  it('refuses to update or delete the ledger: privileges and triggers (FR-PAY-05, NT-E1/E3)', async () => {
    const u = await newUnit();
    const r = await post(u, 'water', 10_000);
    for (const sqlText of [
      `UPDATE ledger_entry SET amount_vnd = 1 WHERE receivable_id = ${r.receivableId}`,
      `DELETE FROM ledger_entry WHERE receivable_id = ${r.receivableId}`,
      `UPDATE receivable SET amount_vnd = 1 WHERE id = ${r.receivableId}`,
      `DELETE FROM receivable WHERE id = ${r.receivableId}`,
    ]) {
      expect(await sqlState(() => pool.query(sqlText))).toBe('42501'); // sa_app has no privilege
      expect(await sqlState(() => owner.query(sqlText))).toBe('23001'); // owner stopped by the trigger
    }
    expect(await sqlState(() => owner.query(`TRUNCATE ledger_entry`))).toBe('23001');
    expect(await balances(u)).toEqual({ receivable: 10_000, credit: 0 });
  });

  it('guards reversals: exact mirror, once, never a reversal of a reversal', async () => {
    const u = await newUnit();
    const r = await post(u, 'water', 10_000);
    const { rows } = await owner.query(
      `SELECT id FROM ledger_entry WHERE receivable_id = $1 AND entry_type = 'charge'`,
      [r.receivableId],
    );
    const origin = String(rows[0].id);
    const reverse = (amount: number, of = origin) =>
      owner.query(
        `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd,
                                   reverses_entry_id, period_id, posted_by)
         VALUES ($1, $2, 'receivable', $3, 'reversal', $4, $5, $6, $7)`,
        [u, building, r.receivableId, amount, of, period, user],
      );
    expect(await sqlState(() => reverse(-9_000))).toBe('23514'); // wrong amount
    expect(await sqlState(() => reverse(-10_000))).toBeUndefined();
    expect(await sqlState(() => reverse(-10_000))).toBe('23505'); // reversed twice
    const rev = String(
      (await owner.query(`SELECT id FROM ledger_entry WHERE reverses_entry_id = $1`, [origin]))
        .rows[0].id,
    );
    expect(await sqlState(() => reverse(10_000, rev))).toBe('23514'); // reversal of a reversal
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
  });

  it('a credit_apply leg can be reversed, and the Dư có cannot be driven below 0', async () => {
    const u = await newUnit();
    await post(u, 'water', 10_000);
    await giveCredit(u, 10_000);
    await apply(u);
    const { rows } = await owner.query(
      `SELECT id, account, receivable_id FROM ledger_entry WHERE unit_id = $1 AND entry_type = 'credit_apply'`,
      [u],
    );
    expect(rows).toHaveLength(2);
    for (const leg of rows) {
      await owner.query(
        `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd,
                                   reverses_entry_id, period_id, posted_by)
         VALUES ($1, $2, $3, $4, 'reversal', 10000, $5, $6, $7)`,
        [u, building, leg.account, leg.receivable_id, leg.id, period, user],
      );
    }
    expect(await balances(u)).toEqual({ receivable: 10_000, credit: 10_000 });
    expect(await violations(u)).toEqual([]);
    const spend = (amount: number) =>
      owner.query(
        `INSERT INTO ledger_entry (unit_id, building_id, account, entry_type, amount_vnd, period_id, posted_by)
         VALUES ($1, $2, 'unit_credit', 'refund', $3, $4, $5)`,
        [u, building, amount, period, user],
      );
    expect(await sqlState(() => spend(-10_001))).toBe('23514');
    expect(await sqlState(() => spend(-10_000))).toBeUndefined();
  });

  it('refuses an allocation or offset that would drive a receivable below 0 (MED-1)', async () => {
    const u = await newUnit();
    const r = await post(u, 'water', 10_000);
    const take = (type: string, amount: number) =>
      owner.query(
        `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd, period_id, posted_by)
         VALUES ($1, $2, 'receivable', $3, $4, $5, $6, $7)`,
        [u, building, r.receivableId, type, amount, period, user],
      );
    expect(await sqlState(() => take('allocation', -10_001))).toBe('23514');
    expect(await sqlState(() => take('allocation', -10_000))).toBeUndefined();
    expect(await sqlState(() => take('allocation', -1))).toBe('23514');
    expect(await balances(u)).toEqual({ receivable: 0, credit: 0 });
  });

  it('the reconciler reports an unpaired credit_apply leg and a missing charge', async () => {
    const u = await newUnit();
    const r = await post(u, 'water', 10_000);
    await giveCredit(u, 10_000);
    // One leg only: a corrupted ledger the services never produce.
    await owner.query(
      `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd, period_id, posted_by)
       VALUES ($1, $2, 'receivable', $3, 'credit_apply', -4000, $4, $5)`,
      [u, building, r.receivableId, period, user],
    );
    const found = await violations(u);
    expect(found.map((v) => v.code)).toEqual(['credit_apply_unpaired']);
    expect(found[0]).toMatchObject({ unitId: u, receivableId: r.receivableId });
    // A receivable without its charge (insert the receivable only).
    await owner.query(
      `INSERT INTO receivable (unit_id, building_id, period_id, fee_type_id, notice_line_id, amount_vnd, due_date)
       VALUES ($1, $2, $3, $4, $5, 5000, '2026-12-10')`,
      [u, building, period, fee.water, await noticeLine(u)],
    );
    expect((await violations(u)).map((v) => v.code).sort()).toEqual([
      'charge_mismatch',
      'credit_apply_unpaired',
    ]);
  });

  it('DebtSummaryReader: outstanding, overdue and Dư có per unit, zeros for an empty unit', async () => {
    const u = await newUnit();
    const empty = await newUnit();
    await post(u, 'water', 10_000, '2026-11-10');
    await post(u, 'management', 40_000, '2026-12-10');
    await giveCredit(u, 3_000);
    const map = await tx.run((t) => debt.summary(t, [u, empty], '2026-11-30'));
    expect(map.get(u)).toEqual({
      outstandingVnd: 50_000,
      overdueVnd: 10_000,
      unitCreditVnd: 3_000,
    });
    expect(map.get(empty)).toEqual({ outstandingVnd: 0, overdueVnd: 0, unitCreditVnd: 0 });
  });

  it('locks units in ascending id order without deadlock', async () => {
    const [a, b] = [await newUnit(), await newUnit()];
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        tx.run(async (t) => {
          await ledger.lockUnits(t, i % 2 ? [a, b] : [b, a]);
          await ledger.creditBalance(t, a);
        }),
      ),
    );
  });
});
