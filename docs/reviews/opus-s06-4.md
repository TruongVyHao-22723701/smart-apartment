# Review — S06-4 batch issue by parent/child jobs (Claude opus-architect, 06/11/2026)

**Scope:** PR #121, `fee/issue.job.ts`, `fee/batch.service.ts` `issue()`, `fee.controller.ts` issue route, migration `20261106140000_fee_issue_config.sql`, tests `apps/api/test/fee/issue-harness.ts`, `issue-policy.test.ts`, `issue-bench.test.ts`, issue case in `batch.test.ts`, `apps/web/src/features/fee/FeeBatchPage.tsx`; checked against `docs/reviews/s06-4-design-review.md` (H1, H2, M1–M6), api-contract §9.6, `pg-job-queue.ts` (`aggregateStatus`, dedupe), `job-worker.ts` (`runOnce`), `ledger.service.ts` `lockUnits`.
**Branch + commit SHA reviewed:** `claude/s06-issue-2-b60102@f4c2422cce8ce9722d119435cdc33f7ec54ad076`.
**Not reviewed:** read-only review; tests/bench not re-run (CI and bench numbers come from the author). `LedgerService.applyCredit`, `NotificationPort.announce` internals were taken from the design review.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Design-review items honoured
H1 yes (finalizer enqueued by the endpoint without `parentJobId`; issuing + terminal tree ⇒ re-POST repairs). H2 yes (peek, `lockUnits`, CAS with status filter, `issued_at` from Clock, work only on returned rows). M1 yes (batch `FOR UPDATE`, `issue_job_id` match, data count + aggregated status, back-off). M2 yes (`NOTICE_DUE_DATE_MISSING` at submit, due date in fingerprint). M3 yes (three audit actions). M4 partly (see RV-07). M5 open (RV-04). M6 yes (keys scoped by parent id, `after{id}`). Lock order batch (share) → units asc → notice rows → ledger: no cycle with payments; children disjoint; `getStatus` aggregates children, so "running" covers the whole tree. Authz: `fee_notice.approve` (BQL_HEAD) + `authorizeObject` on the batch, 403/404 tested.

## Findings
| ID | Severity | Location | Finding | Evidence | Suggested change |
|---|---|---|---|---|---|
| RV-01 | High | `issue.job.ts:200-204` | `due_date` is read as a JS `Date` (node-pg parses `date` at local midnight) and turned into text with `toISOString()`. Under any non-UTC process TZ the receivable `due_date` and the resident message are one day early; ledger rows are append-only, so the error cannot be fixed in place. Prod container is UTC today (no TZ in Dockerfile/compose), the dev machine is not. | FACT: `node -e` with pg-types 1082 parser on this machine (Asia/Bangkok): `'2026-12-10'` ⇒ `2026-12-09T17:00:00Z`; no `setTypeParser` in `apps/api/src`; the codebase uses `dateText()` (`fee.common.ts:40`) elsewhere | Return `dateText('due_date')` (or `due_date::text`) from the CAS `RETURNING`; add an assert on `receivable.due_date` in `batch.test.ts` |
| RV-02 | Medium | `issue.job.ts` chunk tx; `issueChunkSize` default 50; `db.module.ts:25` `query_timeout: 2000` | A chunk holds up to 50 unit locks for its whole tx (~3 s at chunk 50 per the PR's own bench: 63 s / 20 chunks). A payment on one of those units waits longer than the 2 s pool timeout and fails. PR reports 20/115 payment timeouts at chunk 50 (200 units); chunk 10 ≈ 0.46 s per chunk. The default 50 is not supported by the evidence. | FACT (PR body numbers, timeout config) | Default `FEE_ISSUE_CHUNK` to 10 (PROPOSAL), or bound chunk duration; record max chunk tx time in the bench |
| RV-03 | Medium | `issue-bench.test.ts:56-61` | The "no negative `unit_credit`" check is vacuous: it queries `v_unit_balance.building_id`, which does not exist, and `.catch` turns the error into `n = 0`. The PR claims this invariant as verified. Bench is also a single noisy run in fixed order (10 = 46 s, 50 = 63 s, 100 = 30 s), worker runs jobs sequentially in-process, payer is a `credit_in` stub, not `PaymentService`. | FACT (`20261105150000_pay_ledger.sql:187-192` view has only `unit_id, receivable_vnd, credit_vnd`) | Join `unit` for building, remove the `.catch`; repeat each size 3× and report per-chunk tx duration; state the stub limitation in the PR |
| RV-04 | Medium (ASK) | `issue.job.ts:186, 274`; `issue-policy.test.ts` hold case | Policy `hold` (design M5) is still a dead end: held notices stay `pending_*` inside a batch that becomes `issued`; no release path, re-POST answers 409, period close does not check them. PR "open questions" asks only to confirm the key, not this behaviour. | FACT (code + test expects `pending_review`) | Ask the user; default: keep `issue_rest` as default, document `hold` as "held until S07 per-notice issue", block period close while held notices exist |
| RV-05 | Medium | `fee.controller.ts` issue (`required: false`); `batch.service.ts` `issue()` | api-contract §89 lists `POST /fee-batches/{id}/issue` as Idempotency-Key **mandatory** (missing ⇒ 400); the code accepts a call without a key. | FACT (`api-contract-v0.1.md:89`; `payment.service.ts:126` already has the 400 pattern) | Return 400 when the key is missing; set `required: true` in OpenAPI; update the tests that POST without a key |
| RV-06 | Medium | tests | The H2 fix (CAS on replay) has no test: no "chunk runs twice / lease reclaimed" case, no "finalizer forced dead" case (design review Tests list). | FACT | Reset one finished chunk job to `queued` and drain: no INV-6 error, no extra receivable/credit/announcement; force the finalizer `dead` then re-POST |
| RV-07 | Low | `batch.service.ts` `issue()` | M4 only partly: endpoint does not take `billing_period FOR SHARE` before the batch lock; the lock-order line (batch → unit → notice → ledger) is not written into data-model §6. Period close is not built yet, so no live race. | FACT | Carry to S13 brief; add the order line to data-model §6 |
| RV-08 | Low | `batch.service.ts` issuing check | Re-POST is allowed when the tree is terminal even if this parent's finalizer is still queued (design H1 asked to check it). Harmless (old finalizer goes stale), but spawns an extra parent. A re-POST while a chunk runs > 2 s waits on the batch row and fails with a pool timeout (500) instead of 409. | FACT (code) | Optional: check queued `fee.issue_done` for the parent; read state without lock first |
| RV-09 | Low | `issue.job.ts:192`; job result | `held` = `peek.length - issued.length` also counts notices already issued (replay); job result lacks `missing_reading` count required by api-contract §9.6. | FACT | Count held rows with a query; add `missing_reading` to the result |
| RV-10 | Low | `issue.job.ts:249` | Finalizer takes batch `FOR UPDATE` before checking the tree status on every poll; with more than one worker it would stall running chunks. | ASSUMPTION (one worker today) | Read status unlocked, lock only when terminal |
| RV-11 | Low | migration `20261106140000` | Policy key filed under category `deadline`. | FACT | Use a policy/fee category if one exists |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | | | |

## Author response (Claude, after f4c2422)
| ID | Response |
|---|---|
| RV-01 | Fixed: CAS `RETURNING` reads `dateText('due_date')`; `batch.test.ts` asserts `receivable.due_date::text` (also run with `TZ=Asia/Bangkok`, PASS). |
| RV-02 | Fixed: default `FEE_ISSUE_CHUNK` = 10 (PROPOSAL, tuning only); bench race covers 10 and 50. |
| RV-03 | Fixed: negative-credit check joins `unit`, no `.catch`. Stub limitation stated in the PR; repeat-3x not done (single run, noisy machine). |
| RV-04 | User decided (06/11/2026, D-124 on main once the coordinator docs PR merges): defer. `issue_rest` stays the default; `hold` is documented as "held until per-notice issue in S07"; period-close block over held notices carried to S13. |
| RV-05 | Fixed: missing `Idempotency-Key` ⇒ 400 (after authorization), OpenAPI `required: true`, web sends it; test added. |
| RV-06 | Fixed: `issue-policy.test.ts` re-queues finished chunks (no duplicate receivable/announcement) and kills the finalizer then re-POSTs. |
| RV-07…11 | Low: carried (S13 brief / data-model §6 note); not changed here. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Re-checked at `claude/s06-issue-2-b60102@a85b5ed` (fix commit `085c645`). CAS `RETURNING dateText('due_date')`, no `Date` conversion left; `batch.test.ts` asserts `receivable.due_date::text`. |
| RV-02 | YES | `DEFAULT_ISSUE_CHUNK = 10` with the lock-time reason in the comment (PROPOSAL tuning). |
| RV-03 | YES | Negative-credit check now joins `unit`, `.catch` removed, so it can fail. Single noisy run stays a Low caveat (stated in PR), not a blocker. |
| RV-04 | ACCEPTED BY USER (DEFER) | User decision 06/11/2026: `issue_rest` default; `hold` release in S07, period-close block in S13. Not a blocker for this PR. |
| RV-05 | YES | 400 when the key is missing (after authorization, so 403/404 still win), OpenAPI `required: true`, web sends the key as a typed header param, test asserts 400. |
| RV-06 | YES | New test re-queues finished chunks (no extra receivable/announcement) and kills the finalizer then re-POSTs to `issued`. Replay is sequential, not a concurrent lease steal; the same CAS guards both cases. |

Result: **no open High or Medium.** RV-07…RV-11 (Low) stay open as follow-ups.

## Needs the user
1. RV-04 `hold` policy release path [default: `issue_rest` stays default; `hold` documented as held until S07 per-notice issue; period close blocked while held notices exist].
2. RV-02 chunk default [10, PROPOSAL; tuning only].

## Checkpoint
Done: review at `f4c2422`; re-check at `a85b5ed`: RV-01…RV-03, RV-05, RV-06 fixed, RV-04 deferred by the user. Open: Low RV-07…RV-11 only. Next: merge under D-110 once CI is green on `a85b5ed`; carry RV-04/RV-07 to the S07/S13 briefs.
