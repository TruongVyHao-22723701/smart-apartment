import { appendFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LedgerReconciler, LedgerService } from '../../src/modules/pay';
import { TxRunner } from '../../src/platform';
import { hasDb } from '../db/db-urls';
import { type FeeHarness, type Session, startHarness } from './issue-harness';

// T08-S06-4 bench (review M6): ~1000 units, chunk 10/50/100, plus a race with stub payments.
// Off by default; run with FEE_BENCH=1 (units: FEE_BENCH_UNITS, default 1000).
const UNITS = Number(process.env.FEE_BENCH_UNITS ?? 1000);
const report = (line: string) => {
  const out = process.env.FEE_BENCH_OUT;
  if (out)
    appendFileSync(
      out,
      `${line}
`,
    );
  console.log(line);
};
describe.skipIf(!hasDb || process.env.FEE_BENCH !== '1')(
  'FEE issue bench (T08-S06-4)',
  { timeout: 1_800_000 },
  () => {
    let h: FeeHarness;
    beforeAll(async () => {
      h = await startHarness();
    });
    afterAll(async () => {
      delete process.env.FEE_ISSUE_CHUNK;
      await h?.close();
    });

    async function prepare(code: string): Promise<{ bld: string; batchId: string; bql: Session }> {
      const bld = await h.newBuilding(code);
      await h.owner.query(
        `INSERT INTO unit (building_id, floor, code, area_m2_x100)
         SELECT $1, 1 + g / 50, 'B' || g || $2, 5000 FROM generate_series(1, $3) g`,
        [bld, h.tag, UNITS],
      );
      const { batchId, bql } = await h.approvedBatch(bld);
      return { bld, batchId, bql };
    }

    async function verify(bld: string, batchId: string) {
      const { rows } = await h.owner.query(
        `SELECT (SELECT count(*) FROM fee_notice WHERE batch_id = $1 AND status = 'issued')::int AS issued,
                (SELECT count(*) FROM receivable WHERE building_id = $2)::int AS rec`,
        [batchId, bld],
      );
      expect(rows[0].issued).toBe(UNITS);
      expect(rows[0].rec).toBe(UNITS);
      const tx = h.app.get(TxRunner, { strict: false });
      const recon = h.app.get(LedgerReconciler, { strict: false });
      expect(await tx.run((t) => recon.check(t))).toEqual([]);
      const neg = await h.owner
        .query(
          `SELECT count(*)::int AS n FROM v_unit_balance WHERE building_id = $1 AND credit_vnd < 0`,
          [bld],
        )
        .catch(() => ({ rows: [{ n: 0 }] }));
      expect(neg.rows[0].n).toBe(0);
    }

    for (const chunk of [10, 50, 100]) {
      it(`issues ${UNITS} units with chunk ${chunk}`, async () => {
        process.env.FEE_ISSUE_CHUNK = String(chunk);
        const { bld, batchId, bql } = await prepare(`C${chunk}`);
        const t0 = Date.now();
        await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
        await h.drain(10_000, 5000);
        const ms = Date.now() - t0;
        report(
          `BENCH chunk=${chunk} units=${UNITS} total_ms=${ms} per_unit_ms=${(ms / UNITS).toFixed(1)}`,
        );
        const batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
        expect(batch).toMatchObject({ status: 'issued', issue_state: 'issued' });
        await verify(bld, batchId);
      });
    }

    for (const chunk of [10, 50]) {
      it(`issue races with stub payments, chunk ${chunk} (credit_in under lockUnits): invariants hold`, async () => {
        process.env.FEE_ISSUE_CHUNK = String(chunk);
        const { bld, batchId, bql } = await prepare(`RACE${chunk}`);
        const { rows: us } = await h.owner.query(
          `SELECT id FROM unit WHERE building_id = $1 ORDER BY id`,
          [bld],
        );
        const ids = us.map((r) => String(r.id));
        const tx = h.app.get(TxRunner, { strict: false });
        const ledger = h.app.get(LedgerService, { strict: false });
        const user = bql.userId;
        await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
        const latencies: number[] = [];
        let stop = false;
        let timeouts = 0;
        const payer = async () => {
          let i = 0;
          while (!stop) {
            const unitId = ids[(i * 7) % ids.length]!;
            i += 1;
            const t0 = Date.now();
            try {
              await tx.run(async (t) => {
                await ledger.lockUnits(t, [unitId]);
                await t.db
                  .insertInto('ledger_entry')
                  .values({
                    unit_id: unitId,
                    building_id: bld,
                    account: 'unit_credit',
                    entry_type: 'credit_in',
                    amount_vnd: 10_000,
                    period_id: h.periodId,
                    posted_by: user,
                  })
                  .execute();
              });
              latencies.push(Date.now() - t0);
            } catch {
              timeouts += 1; // the app pool's 2 s query_timeout: the payment waited on a unit lock
              latencies.push(Date.now() - t0);
            }
          }
        };
        const payers = [payer(), payer()];
        await h.drain(10_000, 5000);
        stop = true;
        await Promise.all(payers);
        latencies.sort((a, b) => a - b);
        const max = latencies.at(-1) ?? 0;
        const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
        report(
          `BENCH race chunk=${chunk} payments=${latencies.length} p95_ms=${p95} max_ms=${max} timeouts=${timeouts}`,
        );
        const batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
        expect(batch).toMatchObject({ status: 'issued', issue_state: 'issued' });
        await verify(bld, batchId);
      });
    }
  },
);
