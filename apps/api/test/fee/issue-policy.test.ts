import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasDb } from '../db/db-urls';
import { type FeeHarness, ORIGIN, type Session, startHarness } from './issue-harness';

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

  it('RV-06: a chunk that runs twice (lease reclaimed) and a dead finalizer change nothing twice', async () => {
    const bld = await h.newBuilding('D');
    await unit(bld, 'D1', 5_000);
    await unit(bld, 'D2', 6_000);
    const { batchId, bql } = await h.approvedBatch(bld);
    const started = await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
    await h.drain(); // parent and children
    const counts = async () =>
      (
        await h.owner.query(
          `SELECT (SELECT count(*) FROM receivable WHERE building_id = $1)::int AS rec,
                  (SELECT count(*) FROM announcement WHERE fee_notice_id IN
                     (SELECT id FROM fee_notice WHERE batch_id = $2))::int AS ann`,
          [bld, batchId],
        )
      ).rows[0];
    const before = await counts();
    expect(before).toEqual({ rec: 2, ann: 2 });
    // H2: a finished chunk is put back in the queue and runs again.
    await h.owner.query(
      `UPDATE job_queue SET status = 'queued', finished_at = NULL, locked_by = NULL, locked_until = NULL
        WHERE parent_job_id = $1 AND kind = 'fee.issue_chunk'`,
      [started.body.job_id],
    );
    await h.drain();
    expect(await counts()).toEqual(before);
    // The finalizer dies; the batch stays `issuing` until POST issue is repeated.
    await h.owner.query(
      `UPDATE job_queue SET status = 'dead', finished_at = now(), locked_by = NULL, locked_until = NULL
        WHERE kind = 'fee.issue_done' AND payload->>'batch_id' = $1`,
      [batchId],
    );
    let batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
    expect(batch).toMatchObject({ status: 'approved', issue_state: 'issuing' });
    await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
    h.clock.advance(10_000);
    await h.drain(10_000, 20);
    batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
    expect(batch).toMatchObject({ status: 'issued', issue_state: 'issued' });
    expect(await counts()).toEqual(before);
  });
});

// L-14 (docs/models/detail/g1-g2.md), FR-FEE-09 / EX-301: CHARACTERIZATION of the current behaviour under
// `fee.missing_reading_policy = hold`. The held notice has no way forward; flip these expectations with the fix.
describe.skipIf(!hasDb)(
  'FEE issue: policy hold leaves a dead end (L-14)',
  { timeout: 120_000 },
  () => {
    let h: FeeHarness;
    let batchId: string;
    let building: string;
    let heldId: string;
    let bql: Session;
    let acct: Session;

    beforeAll(async () => {
      h = await startHarness();
      building = await h.newBuilding('L');
      const unit = async (code: string) =>
        String(
          (
            await h.owner.query(
              `INSERT INTO unit (building_id, floor, code, area_m2_x100) VALUES ($1, 1, $2, 5000) RETURNING id`,
              [building, `${code}${h.tag}`],
            )
          ).rows[0].id,
        );
      await unit('L1');
      const noReading = await unit('L2');
      await h.owner.query(
        `INSERT INTO meter (building_id, unit_id, kind, serial_no) VALUES ($1, $2, 'unit', $3)`,
        [building, noReading, `M-${h.tag}-L`],
      );
      acct = await h.newSession('ACCOUNTANT', building);
      await h.owner.query(
        `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
       VALUES ('fee.missing_reading_policy', $1, 'hold', 'text', '2026-01-01', $2)`,
        [building, acct.userId],
      );
      ({ batchId, bql } = await h.approvedBatch(building));
      await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
      h.clock.advance(10_000);
      await h.drain(10_000, 20);
      heldId = String(
        (
          await h.owner.query(`SELECT id FROM fee_notice WHERE batch_id = $1 AND missing_reading`, [
            batchId,
          ])
        ).rows[0].id,
      );
    });
    afterAll(async () => {
      await h?.close();
    });

    const state = async () =>
      (
        await h.owner.query(
          `SELECT n.status, n.total_vnd::int AS total,
                (SELECT count(*)::int FROM receivable r JOIN fee_notice_line l ON l.id = r.notice_line_id
                  WHERE l.notice_id = n.id) AS receivables
           FROM fee_notice n WHERE n.id = $1`,
          [heldId],
        )
      ).rows[0];

    it('the batch ends `issued` while the held notice stays pending and owes nothing', async () => {
      const batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
      expect(batch).toMatchObject({ status: 'issued', issue_state: 'issued' });
      const held = await state();
      expect(held).toMatchObject({ status: 'pending_review', receivables: 0 });
      expect(held.total).toBe(625_000); // management fee of 50 m2: billed to nobody
    });

    it('no batch route releases it', async () => {
      const tries: [string, Session, string, object?][] = [
        ['BATCH_NOT_APPROVED', bql, `/fee-batches/${batchId}/issue`],
        ['BATCH_NOT_DRAFT', acct, `/fee-batches/${batchId}/submit`],
        ['BATCH_NOT_PENDING_REVIEW', bql, `/fee-batches/${batchId}/approve`],
        ['BATCH_NOT_PENDING', bql, `/fee-batches/${batchId}/reject`, { reason: 'trả về' }],
        [
          'BATCH_NOT_DRAFT',
          acct,
          '/fee-notices/draft-batch',
          { period_id: h.periodId, building_id: building },
        ],
      ];
      for (const [code, who, url, body] of tries) {
        const res = await h.post(who, url, body);
        expect([url, res.status, res.body.code]).toEqual([url, 409, code]);
      }
    });

    it('no single-notice route releases, edits, cancels or replaces it', async () => {
      const tries: [string, Session, string, object?][] = [
        ['NOTICE_IN_BATCH', bql, 'issue'],
        ['NOTICE_IN_BATCH', acct, 'submit'],
        ['NOTICE_IN_BATCH', acct, 'review'],
        ['NOTICE_IN_BATCH', bql, 'approve'],
        ['NOTICE_IN_BATCH', bql, 'reject', { reason: 'trả về' }],
        ['NOTICE_IN_BATCH', bql, 'cancel', { reason: 'hủy' }],
        ['NOTICE_NOT_ISSUED', acct, 'replacement'],
        ['NOTICE_NOT_DRAFT', acct, 'lines', { amount_vnd: 1000, reason: 'thử' }],
      ];
      for (const [code, who, action, body] of tries) {
        const res = await h.post(who, `/fee-notices/${heldId}/${action}`, body);
        expect([action, res.status, res.body.code]).toEqual([action, 409, code]);
      }
      const patch = await request(h.app.getHttpServer())
        .patch(`/api/v1/fee-notices/${heldId}`)
        .set('Origin', ORIGIN)
        .set('Cookie', acct.cookie)
        .set('X-CSRF-Token', acct.csrf)
        .set('Idempotency-Key', randomUUID())
        .send({ due_date: '2026-12-31' });
      expect([patch.status, patch.body.code]).toEqual([409, 'NOTICE_NOT_DRAFT']);
      expect(await state()).toMatchObject({ status: 'pending_review', receivables: 0 });
    });

    it('the held notice blocks the financial close of the period', async () => {
      await h.owner.query(
        `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, kind)
       VALUES ($1, '2026-12', '2026-12-25', '2026-11-26', 'regular')`,
        [h.project],
      );
      h.clock.advance(25 * 24 * 60 * 60_000); // past the cutoff of 2026-11-25
      const closer = await h.newSession('BQL_HEAD', building);
      await h.owner.query(
        `UPDATE role_assignment SET scope = 'global', building_id = NULL WHERE user_id = $1`,
        [closer.userId],
      );
      const res = await h.post(closer, `/billing-periods/${h.periodId}/close`);
      expect([res.status, res.body.code]).toEqual([409, 'CLOSE_NOTICES_NOT_ISSUED']);
      expect(res.body.detail).toContain('CLOSE_NOTICES_NOT_ISSUED (1)'); // exactly the held notice
    });
  },
);
