# S06-4 design review (opus) — batch issue as parent/child jobs

Reviewed: `s06-4-design.md` against worktree `claude/s06-batch-2-cfa171` (uncommitted S06-3 code), `ledger.service.ts`,
`20261105150000_pay_ledger.sql`, `20261106100000_fee_batch_notice.sql`, `pg-job-queue.ts`, `job-worker.ts` (handler +
`complete()` share one tx, lease 60 s, heartbeat every 20 s), `announcement.service.ts#publishNew`, data-model §6 "Phát hành kỳ",
`seq-06-fee-batch-issue-job.puml`. Verdict: **sound skeleton, fix H1–H2 and M1–M6 before coding.** Everything below is PROPOSAL.

## Answers to the six questions
1. **Locks.** No deadlock with payments: payments take only `pay_lock_unit` (ascending), never the batch lock, so the order
   batch → units cannot cycle. Children hold disjoint unit sets (one live notice per unit+period). Gaps are elsewhere (M4):
   the child also takes *row* locks after the unit locks (fee_notice UPDATE, FK KEY SHARE on unit/line), so any future path
   that locks a `fee_notice` row and *then* calls `pay_lock_unit` (S07 replacement/adjustment) deadlocks with a child.
   Advisory-shared vs `FOR SHARE` on the batch row: both work (the child never updates the batch row, so no share→update
   upgrade). Prefer `FOR SHARE` (same as `draft.job.ts`): any future writer of the batch row conflicts automatically, one
   mechanism instead of two (Low).
2. **Partial commit.** No: handler writes + `complete()` are one tx (`job-worker.ts:132`), a lease loss rolls everything back.
   The real risk is the replay path (H2), not atomicity.
3. **Announce in the money tx: keep it.** `publishNew` is an outbox insert (announcement + delivery rows + `ntf.deliver`
   enqueue), no external I/O; a separate job adds a window "issued but never announced" and its own idempotency. Gate it by
   the notice CAS (H2) instead of the `announcement.fee_notice_id` existence check (no unique index there; do not add one —
   ASSUMPTION: reminders may reuse `fee_notice_id`).
4. **applyCredit vs concurrent payment.** No lost update: both serialise on `pay_lock_unit`, `creditBalance`/
   `outstandingOrdered` read after the lock, the DB guards (`ledger_entry_check_credit/receivable`) re-check under the same lock.
   Condition: READ COMMITTED (data-model §6 default; verify `tx.run` never uses REPEATABLE READ for jobs). Either order converges.
5. **Finalizer.** Parent retry is safe (parent is atomic, re-run starts from zero). `dead` children are handled. But a dead/failed
   *parent* or a dead *finalizer* leaves the batch in `issuing` forever (H1), and deciding from job status is fragile (M1).
6. **Benchmark plan:** OK; add cases in "Tests" below.

## High
- **H1 Stuck `issuing`, no exit.** The finalizer is enqueued only by the parent. Parent `dead`/`failed` (e.g. a
  `JOB_DEDUPE_CONFLICT` from a wrong `rN` key, DB error ×5) ⇒ no finalizer ⇒ `issue_state='issuing'` for ever; POST issue
  answers 409 and an `approved` batch cannot be rejected (`reject` needs pending). Same if the finalizer itself goes `dead`.
  **Fix:** enqueue the first `fee.issue_done` in the endpoint tx (run_at +5 s, `max_attempts` 20, **without** `parentJobId` —
  else it counts itself as an active child and loops); it treats a terminal parent (`failed/dead`) as terminal. POST issue also
  accepts `issuing` when the job tree is terminal and no `fee.issue_done` for it is queued/running: it runs the finalize step
  inline (repair), then proceeds as for `partially_failed`.
- **H2 Notice CAS and stale read.** As written the child loads notices *before* `lockUnits` and "sets notice issued" without
  a stated status filter. A lease-expired double run then reads stale "not issued", and a plain
  `UPDATE … SET status='issued', issued_at=…` on an issued row raises the INV-6 trigger (issued_at differs) ⇒ retry loop ⇒
  `dead`. **Fix:** unlocked read only to collect unit ids → `lockUnits` → then
  `UPDATE fee_notice SET status='issued', issued_at=:clock, issued_by=:requested_by WHERE id = ANY(:chunk) AND batch_id=:b
  AND status IN ('pending_review','pending_bqt') [AND NOT held] RETURNING id, unit_id, building_id, period_id` and do
  `postReceivable`, `applyCredit`, `announce` **only for returned rows**. CAS first then receivables is fine for INV-6
  (receivable insert only takes KEY SHARE on lines; the line trigger fires on UPDATE/DELETE). `issued_at` from `Clock`.

## Medium
- **M1 Finalizer logic.** Decide from data, not job status: under batch `FOR UPDATE` require `issue_state='issuing' AND
  issue_job_id = payload.parent_id` (else no-op); count live notices still `pending_*` and not held ⇒ 0 → `status='issued'`,
  `issue_state='issued'`, `issued_at=Clock`; >0 → `partially_failed` (covers "all children done but a notice missed").
  Poll back-off `min(5 s·2^n, 60 s)`. UI polls `fee_batch.issue_state`, not `GET /jobs/{parent}` (that is `done` before the
  finalizer runs).
- **M2 Approved batch with null `due_date` is a dead end.** `draft.job` leaves `due_date` null when the config is missing,
  edits are draft-only, the 422 at issue cannot be cured without reject (impossible after approval). **Fix (S06-3 code):**
  refuse at submit (`422 NOTICE_DUE_DATE_MISSING`) and add `due_date` to `batchFingerprint` (it becomes `receivable.due_date`).
- **M3 Audit missing.** Add `fee_batch.issue` (endpoint), one `fee.issue_chunk` audit row per chunk with counters
  (seq-06 l.113), and `fee_batch.issue_done/partially_failed` in the finalizer.
- **M4 Lock-order contract** (write into data-model §6 order line): batch → unit advisory (asc) → notice rows → ledger. Any
  path that locks a `fee_notice` row and moves money takes `pay_lock_unit` first (S07 replacement). Period close: period row
  → batch rows; close refuses while any batch of the period is `issuing`; the endpoint locks `billing_period FOR SHARE`
  **before** the batch `FOR UPDATE`; the child re-checks `financial_closed` (no lock) and fails non-retryably.
- **M5 FR-FEE-09 `hold` has no release path (business rule, ASK).** Held notices stay `pending_*` inside an `issued` batch;
  re-draft is blocked (`BATCH_NOT_DRAFT`), the live unique index blocks a new notice, per-notice issue is deferred to S07.
  Also period close must refuse while held notices exist. Note `issue_rest` needs no work at issue: `draft.job` already omits
  the water line when the reading is missing.
- **M6 Dedupe keys.** Scope children/finalizer by parent id: `fee.issue_chunk:{parentId}:{k}`, `fee.issue_done:{parentId}:{n}`;
  parent `fee.generate:{b}:{v}` then `…:after{prevIssueJobId}`. A hand-made `rN` that repeats ⇒ 500 ⇒ H1.

## Low
- Child payload `notice_ids` (≤ 50, allowed by `assertIdOnlyPayload`, matches seq-06) instead of an id range.
- Per-notice SAVEPOINT for 4xx business errors so one bad notice does not block 49 (FR-FEE-09 "các căn còn lại không bị
  ảnh hưởng"); system errors still roll back the chunk.
- Building checks: endpoint `authorizeObject(fee_notice.approve, batchRef)`; child asserts `notice.batch_id/building_id/
  period_id = batch` and fails non-retryably on mismatch (never skip silently); ledger `buildingId` from the batch (composite
  FK `unit(id, building_id)` backs it up). Policy read at the cutoff date is stable unless config is back-dated.

## Tests to add to the benchmark (Q6)
Parent forced `dead` ⇒ repair via POST; finalizer forced `dead`; worker killed mid-chunk + lease reclaim (no double charge, no
INV-6 error); two POST issue with different keys ⇒ one 409; payment-in-parallel in both orders ⇒ identical final balances and
`unit_credit ≥ 0`; `hold` mode with 1 missing reading; record `pg_locks` wait time of the parallel payment (bound = one chunk tx).

## Decisions for the user (default in brackets)
1. FR-FEE-09 default policy and `hold` release path [`issue_rest` default; ship `hold` listing held notices, release via the
   S07 per-notice flow, period close blocked while any are held].
2. Batch lock mechanism [row `FOR SHARE`, as draft.job].
