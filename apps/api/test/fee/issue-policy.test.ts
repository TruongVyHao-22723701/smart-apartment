import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasDb } from '../db/db-urls';
import { type FeeHarness, startHarness } from './issue-harness';

// T08-S06-4: dead parent is repaired by a second POST issue; policy `hold` leaves missing-reading notices alone.
describe.skipIf(!hasDb)('FEE issue: retry and policy (T08-S06-4)', { timeout: 120_000 }, () => {
  let h: FeeHarness;

  const unit = async (building: string, code: string, area: number) =>
    String(
      (
        await h.owner.query(
          `INSERT INTO unit (building_id, floor, code, area_m2_x100) VALUES ($1, 1, $2, $3) RETURNING id`,
          [building, `${code}${h.tag}`, area],
        )
      ).rows[0].id,
    );

  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(async () => {
    await h?.close();
  });

  it('a dead parent leaves the batch partially_failed; POST issue again completes it', async () => {
    const bld = await h.newBuilding('R');
    await unit(bld, 'R1', 5_000);
    await unit(bld, 'R2', 6_000);
    const { batchId, bql } = await h.approvedBatch(bld);
    const started = await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
    await h.drain(); // parent and children; the finalizer is not due yet
    // The parent dies after its children ran (lease lost, retries exhausted).
    await h.owner.query(`UPDATE job_queue SET status = 'dead', finished_at = now() WHERE id = $1`, [
      started.body.job_id,
    ]);
    h.clock.advance(10_000);
    await h.drain();
    let batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
    expect(batch).toMatchObject({ status: 'approved', issue_state: 'partially_failed' });
    // Retry: a new parent finds nothing pending, the finalizer sees the data complete.
    await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
    h.clock.advance(10_000);
    await h.drain(10_000, 20);
    batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
    expect(batch).toMatchObject({ status: 'issued', issue_state: 'issued' });
    const { rows } = await h.owner.query(
      `SELECT count(*)::int AS n FROM receivable WHERE building_id = $1`,
      [bld],
    );
    expect(rows[0].n).toBe(2); // not doubled by the retry
  });

  it('policy hold: a notice with a missing reading stays unissued, the rest is issued', async () => {
    const bld = await h.newBuilding('H');
    await unit(bld, 'H1', 5_000);
    const withMeter = await unit(bld, 'H2', 5_000);
    await h.owner.query(
      `INSERT INTO meter (building_id, unit_id, kind, serial_no) VALUES ($1, $2, 'unit', $3)`,
      [bld, withMeter, `M-${h.tag}-H`],
    );
    const admin = await h.newSession('ACCOUNTANT', bld);
    await h.owner.query(
      `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
       VALUES ('fee.missing_reading_policy', $1, 'hold', 'text', '2026-01-01', $2)`,
      [bld, admin.userId],
    );
    const { batchId, bql } = await h.approvedBatch(bld);
    await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
    h.clock.advance(10_000);
    await h.drain(10_000, 20);
    const { rows } = await h.owner.query(
      `SELECT missing_reading, status FROM fee_notice WHERE batch_id = $1`,
      [batchId],
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.status).toBe(r.missing_reading ? 'pending_review' : 'issued');
    }
    expect(rows.some((r) => r.missing_reading)).toBe(true);
    const { rows: rec } = await h.owner.query(
      `SELECT count(*)::int AS n FROM receivable WHERE building_id = $1`,
      [bld],
    );
    expect(rec[0].n).toBe(1);
  });
});
