import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasDb } from '../db/db-urls';
import { type FeeHarness, type Session, startHarness } from './issue-harness';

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

// L-14 (docs/models/detail/g1-g2.md), FR-FEE-09 / EX-301: a notice held by `fee.missing_reading_policy = hold` in an
// issued batch can only go forward through its own issue by the BQL head or deputy (no water, due date never earlier
// than today + fee.due_days).
describe.skipIf(!hasDb)('FEE issue: release of a held notice (L-14)', { timeout: 120_000 }, () => {
  let h: FeeHarness;

  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(async () => {
    await h?.close();
  });

  /** One building with `hold`: a plain unit and a unit whose meter has no reading; the batch approved. */
  const holdBuilding = async (code: string) => {
    const building = await h.newBuilding(code);
    const unit = async (name: string) =>
      String(
        (
          await h.owner.query(
            `INSERT INTO unit (building_id, floor, code, area_m2_x100) VALUES ($1, 1, $2, 5000) RETURNING id`,
            [building, `${code}${name}${h.tag}`],
          )
        ).rows[0].id,
      );
    await unit('1');
    const noReading = await unit('2');
    await h.owner.query(
      `INSERT INTO meter (building_id, unit_id, kind, serial_no) VALUES ($1, $2, 'unit', $3)`,
      [building, noReading, `M-${h.tag}-${code}`],
    );
    const acct = await h.newSession('ACCOUNTANT', building);
    await h.owner.query(
      `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
       VALUES ('fee.missing_reading_policy', $1, 'hold', 'text', '2026-01-01', $2)`,
      [building, acct.userId],
    );
    const { batchId, bql } = await h.approvedBatch(building);
    const notice = async (missing: boolean) =>
      String(
        (
          await h.owner.query(
            `SELECT id FROM fee_notice WHERE batch_id = $1 AND missing_reading = $2`,
            [batchId, missing],
          )
        ).rows[0].id,
      );
    const heldId = await notice(true);
    const plainId = await notice(false);
    return { building, batchId, bql, acct, heldId, plainId };
  };

  const issueBatch = async (bql: Session, batchId: string) => {
    await h.post(bql, `/fee-batches/${batchId}/issue`).expect(202);
    h.clock.advance(10_000);
    await h.drain(10_000, 20);
  };

  const state = async (noticeId: string) =>
    (
      await h.owner.query(
        `SELECT n.status, n.total_vnd::int AS total, n.due_date::text AS due,
                (SELECT count(*)::int FROM receivable r JOIN fee_notice_line l ON l.id = r.notice_line_id
                  WHERE l.notice_id = n.id) AS receivables,
                (SELECT count(*)::int FROM announcement a WHERE a.fee_notice_id = n.id) AS announced
           FROM fee_notice n WHERE n.id = $1`,
        [noticeId],
      )
    ).rows[0];

  it('releases only the held notice of an issued batch, once, keeping a later approved due date', async () => {
    const { building, batchId, bql, acct, heldId, plainId } = await holdBuilding('E');
    // The batch is not issued yet: the held notice goes with the batch, not on its own.
    const early = await h.post(bql, `/fee-notices/${heldId}/issue`);
    expect([early.status, early.body.code]).toEqual([409, 'NOTICE_IN_BATCH']);
    await issueBatch(bql, batchId);
    expect(await state(heldId)).toMatchObject({
      status: 'pending_review',
      receivables: 0,
      announced: 0,
    });
    // Only the approver; a notice the batch already issued is not released again.
    await h.post(acct, `/fee-notices/${heldId}/issue`).expect(403);
    const plain = await h.post(bql, `/fee-notices/${plainId}/issue`);
    expect([plain.status, plain.body.code]).toEqual([409, 'NOTICE_IN_BATCH']);

    // Two releases at once: one wins.
    const both = await Promise.all([
      h.post(bql, `/fee-notices/${heldId}/issue`),
      h.post(bql, `/fee-notices/${heldId}/issue`),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 200)!.body).toMatchObject({
      status: 'issued',
      total_vnd: 625_000,
      due_date: '2026-12-10', // cutoff 25/11 + 15, later than today 05/11 + 15
    });
    expect(await state(heldId)).toMatchObject({
      status: 'issued',
      receivables: 1, // management fee only: no water for the missing period (BR-206)
      announced: 1,
    });
    const { rows } = await h.owner.query(
      `SELECT count(*)::int AS n FROM receivable WHERE building_id = $1`,
      [building],
    );
    expect(rows[0].n).toBe(2);
  });

  it('a held notice has no other way forward, blocks the close, and a late release moves the due date', async () => {
    const { building, batchId, bql, acct, heldId } = await holdBuilding('L');
    await issueBatch(bql, batchId);
    const batch = (await h.get(bql, `/fee-batches/${batchId}`).expect(200)).body;
    expect(batch).toMatchObject({ status: 'issued', issue_state: 'issued' });
    const tries: [string, Session, string, object?][] = [
      ['BATCH_NOT_APPROVED', bql, `/fee-batches/${batchId}/issue`],
      ['BATCH_NOT_PENDING', bql, `/fee-batches/${batchId}/reject`, { reason: 'trả về' }],
      [
        'BATCH_NOT_DRAFT',
        acct,
        '/fee-notices/draft-batch',
        { period_id: h.periodId, building_id: building },
      ],
      ['NOTICE_IN_BATCH', bql, `/fee-notices/${heldId}/approve`],
      ['NOTICE_IN_BATCH', bql, `/fee-notices/${heldId}/cancel`, { reason: 'hủy' }],
      ['NOTICE_NOT_ISSUED', acct, `/fee-notices/${heldId}/replacement`],
      [
        'NOTICE_NOT_DRAFT',
        acct,
        `/fee-notices/${heldId}/lines`,
        { amount_vnd: 1000, reason: 'thử' },
      ],
    ];
    for (const [code, who, url, body] of tries) {
      const res = await h.post(who, url, body);
      expect([url, res.status, res.body.code]).toEqual([url, 409, code]);
    }

    await h.owner.query(
      `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, kind)
       VALUES ($1, '2026-12', '2026-12-25', '2026-11-26', 'regular')`,
      [h.project],
    );
    h.clock.advance(25 * 24 * 60 * 60_000); // 30/11: past the cutoff of 25/11
    const head = await h.newSession('BQL_HEAD', building);
    const closer = await h.newSession('BQL_HEAD', building);
    await h.owner.query(
      `UPDATE role_assignment SET scope = 'global', building_id = NULL WHERE user_id = $1`,
      [closer.userId],
    );
    const blocked = await h.post(closer, `/billing-periods/${h.periodId}/close`);
    expect([blocked.status, blocked.body.code]).toEqual([409, 'CLOSE_NOTICES_NOT_ISSUED']);

    const released = await h.post(head, `/fee-notices/${heldId}/issue`).expect(200);
    expect(released.body).toMatchObject({ status: 'issued', due_date: '2026-12-15' }); // 30/11 + 15
    const { rows: due } = await h.owner.query(
      `SELECT r.due_date::text AS due FROM receivable r JOIN fee_notice_line l ON l.id = r.notice_line_id
        WHERE l.notice_id = $1`,
      [heldId],
    );
    expect(due).toEqual([{ due: '2026-12-15' }]);
    const { rows: audit } = await h.owner.query(
      `SELECT after_data AS after FROM audit_log WHERE action = 'fee_notice.issue_held' AND object_id = $1`,
      [heldId],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].after).toMatchObject({
      approved_due_date: '2026-12-10',
      due_date: '2026-12-15',
    });
    // The notices item of the close checklist is satisfied now (other items may still fail).
    const after = await h.post(closer, `/billing-periods/${h.periodId}/close`);
    expect(String(after.body.detail ?? '')).not.toContain('CLOSE_NOTICES_NOT_ISSUED');
  });
});
