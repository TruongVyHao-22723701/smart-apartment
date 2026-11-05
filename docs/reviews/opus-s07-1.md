# Review — S07-1 record payment (Claude opus-architect, 06/11/2026)

**Scope:** migration `20261106090000_pay_payment_txn`, `payment.service/controller/dto`, `ledger.service` (postPayment), `ledger.reconciler`, `pay.module`, `booking-period.source`, `pay-period.ts`, `payment.test.ts`, vs seq-03, api-contract §5/§9.1, data-model §5.2/§5.4/§5.5/§6, S06-1 ledger migration.
**Branch + commit SHA reviewed:** `claude/s07-1-record-payment` working tree before commit `0b4ab7c` (same code except the fixes in the Author response; full text: side-session note `s07-1-opus-review.md`).
**Not reviewed:** read-only review, did not run `npm test`/CI (tests and CI were run by the author).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity | Location | Finding | Evidence | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `payment.dto.ts` pay_first, `ledger.service.ts` postPayment | `pay_first` implements AF-018, an ASK rule with no user decision; it overrides FR-PAY-02 | FACT (gate3-closure §5B, audit AQ-08, `declog find AF-018`) | Remove; strict oldest-first; ask the user |
| RV-02 | Medium | `payment.test.ts` | No NFR-05 fault-injection test (api-contract §9.1) | FACT | Force a failure after postPayment; assert nothing remains (txn, ledger, key, audit) and the same key then succeeds |
| RV-03 | Medium | `apps/web` | Plan row T08-S07-1 lists KE-04/05 (UI); none built | FACT | Confirm as follow-up |
| RV-04 | Low | `payment.service.ts` period read | Period read after unit lock is unlocked; a future financial close could race | ASSUMPTION | In S08 take period lock shared before unit locks |
| RV-05 | Low | dup check | Reference-only duplicate across units not serialised (seq-03 OPEN default); dup scope is one building | FACT | Optional: always take `pay.dup:<building>` lock first |
| RV-06 | Low | expired key reuse | Same body ⇒ 409 duplicate warning; different body ⇒ UNIQUE ⇒ 422; no double write | FACT | Add a test |
| RV-07 | Low | unidentified path | Global actor with non-existent `building_id` ⇒ FK error ⇒ 500 | FACT | 404 |
| RV-08 | Low | migration trigger / reconciler | Conservation checks cover only receipts with a unit at insert | FACT | S07-2: trigger on `payment_assignment`, reconciler through it, `status` from assignment |
| RV-09 | Low | seq-03 | `notify.deliver` not enqueued; no FR requires it | FACT | Record as deviation |
| RV-10 | Low | postPayment | Unit with Dư có and open debt: no applyCredit first; arises only via S08 | ASSUMPTION | S08 calls applyCredit after reclass |
| RV-11 | Low | api-contract §9.1 | `building_id`, `unit_credit_vnd`, `duplicate_reason` are additive | FACT | Note in PR |

## Author response (filled by the other agent, one row per finding)
| ID | Decision | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | AF-018 undecided; coordinator keeps FIFO and asks the user | `pay_first` removed from DTO and `postPayment`, its test replaced (commit `0b4ab7c`) |
| RV-02 | ACCEPT | Test added: `audit.record` rejects once after booking | `payment.test.ts` "rolls everything back…"; PASS |
| RV-03 | DEFER | Coordinator decision 06/11: UI KE-04/05 goes into S07-3 | none in this PR |
| RV-04 | DEFER | Not a defect today (no financial-close writer yet) | S08 (period lock order) |
| RV-05 | DEFER | Matches seq-03 default; locking building-wide serialises all receipts | none |
| RV-06 | DEFER | Safe by construction; test not added | S07-3 hardening |
| RV-07 | ACCEPT | FK name mapped to 404 in the catch | `payment.service.ts` |
| RV-08 | ACCEPT | Done in S07-2 branch (`payment_assignment` trigger, reconciler join) | S07-2 PR |
| RV-09 | DEFER | No FR; PR lists it under Tried and dropped | S07-3 may add via `NotificationPort` |
| RV-10 | DEFER | S08 | S08 |
| RV-11 | ACCEPT | Listed in the PR text | none |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? | Note |
|---|---|---|
| RV-01 | YES (author) | `grep pay_first` finds nothing in `src`/`test`; not re-run by opus |
| RV-02 | YES (author) | `vitest test/pay` 14/14 PASS at `0b4ab7c`; not re-run by opus |
| RV-07 | YES (author) | code path only, no dedicated test |

## Needs the user
AF-018: how a new resident's payment is allocated when the unit has an old resident's debt. Default: strict oldest-first (current).

## Checkpoint
Done: review + fixes RV-01/02/07. Decisions: UI to S07-3. Open: AF-018 ASK. Next: coordinator merge when CI green.
