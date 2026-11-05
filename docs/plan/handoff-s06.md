# Handoff — S06 (fee issue + PAY ledger), 05/11/2026

Brief: `docs/handoff/codex/slice-07-s06.md` (read §1, §2, §5; do not re-read the plan). Notes of the opus reviews:
`C:\Users\T&T\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_87fdc8b3-1040-458e-8a49-8499e7b465c4\` (`s06-1-design-review.md`, `s06-1-code-review.md`).

## Done
- S06-1 merged (#112): `receivable`, `ledger_entry`, `LedgerService` (`lockUnits`, `postReceivable`, `outstandingOrdered`, `applyCredit`),
  `LedgerReconciler`, `DebtSummaryReader` (platform/ports). Migration `20261105150000_pay_ledger.sql`.
- S06-2 merged (#113): `apps/api/src/modules/fee` (`fee.calc.ts` pure formulas, `FeeCalculator.calculateUnit`, `FeeModule`), keys
  `fee.rounding`, `fee.vat_percent` (migration `20261105160000`).
- Read ports PR #114 (open, CI pending at handoff): `UnitAreaReader` (RES), `BillingPeriodReader` (MTR). Merge it first (CI green on head, D-110).

## Next: S06-3 then S06-4 (plan §7; brief §1)
- S06-3: tables `fee_batch`, `fee_notice`, `fee_notice_line` (DBML TableGroup `fee`, add FK `receivable.notice_line_id` -> `fee_notice_line`),
  draft-batch job (`POST /fee-notices/draft-batch`, chunks via `JobQueuePort`), submit/review/approve/approve-bqt/reject for batch (api §8.5, D-075,
  `approval_request` subject `fee_batch`, maker != approver), notice list/detail/patch/manual lines (FR-FEE-05, label FR-FEE-11), web screens
  (UF-K1, UF-B2, UF-B4, UF-R2 read `docs/design/ui-motion-direction-v0.1.md` §8 and ui-ux-pro-max first), authz fixtures in `tests/authz`.
  `FeeCalculator.calculateUnit` takes `areaM2x100` and `cutoff`: get them from `UnitAreaReader`/`BillingPeriodReader`.
- S06-4 (opus reviews design and PR): issue = parent/child jobs (data-model §6 "Phát hành kỳ"; lock order batch -> units asc -> meters), per unit
  `LedgerService.lockUnits(chunk)` then `postReceivable` per line then `applyCredit` then notice via `NotificationPort.announce`; missing-reading units;
  `fee_batch.issue_state`; benchmark chunk 10/50/100 on ~1000 units (numbers into the PR); test issue in parallel with a payment (needs S07-1 or a stub).
  Notes from opus: replacement notice must reverse both `credit_apply` legs before `charge`; check `buildingId` matches the unit; FR-FEE-09 policy key.

## Gotchas
- Local DB: own compose project `sa-s06`, `DB_PORT=5495` in `.env` (git-ignored); `export COMPOSE_PROJECT_NAME=sa-s06`.
- Web vitest and some api tests time out (5 s) when the machine is loaded; rerun alone, CI is the judge.
- Write multi-line files with the Write tool (bash heredocs with quotes failed twice).
- Only STATE one line + `docs/plan/state-history.md` and `session-retro` remain after S06-4.
