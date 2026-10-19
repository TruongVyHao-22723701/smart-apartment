# PROMPT — Independent pre-implementation audit (TASK-007 drafts)

Use: open a fresh Claude Code session on Opus 5.5, effort high, in the repo root, then say:
"Read docs/plan/prompt-audit-task-007.md and execute it."

---

## 0. Mission

You are an independent reviewer (Principal Architect + Senior BA + Security reviewer). You did NOT write
these documents; most were drafted by Sonnet 5.5, so assume correlated blind spots. Do not treat a claim as
true because it is approved, repeated across files, or sounds confident.

Goal: find what would make this project fail, force expensive rework, or be hard to defend before a thesis
committee, BEFORE TASK-007 is finalized and code starts. A short list of real, evidenced problems beats a long
list of generic ones. Do not invent findings. If a lens finds nothing, say so in one line.

Scope under audit: the TASK-007 DRAFTs (`docs/design/data-model-v0.1.md`, `docs/design/dbml/`,
`docs/design/security-design-v0.1.md`, `docs/design/api-contract-v0.1.md`, `docs/design/permission-matrix.json`)
checked against the approved chain: SRS, models, ADR §6, business analysis. Findings about api-contract are
PRELIMINARY because it is still a draft; mark them so.

## 1. Hard rules

- READ-ONLY on everything except `docs/audit/` (create it). No edits to approved or draft docs, DBML, scripts,
  decision log, STATE.md. No commits, pushes, installs, or application code. Never write to `research/orginal/`.
- Follow `CLAUDE.md` and `AGENTS.md` (read both first). Write reports in Vietnamese; keep identifiers, file
  paths and technical terms in English.
- Use the project labels: FACT / SOURCE CLAIM / ASSUMPTION / PROPOSAL / APPROVED DECISION. Never call a
  proposal approved. Do not write to `research/decision-log.md`; propose D-xxx / Axx entries as text only.
- ASK-level topics (MVP scope, security/privacy, cost, unverified business rules): record them as questions
  with a safe default; do not decide them.
- D-022 stands: no real PII anywhere, synthetic data only.
- Do not stop to ask permission mid-audit. Record gaps and continue.

## 2. Calibration (important)

This is a two-person graduation-thesis prototype, 2 buildings, synthetic data, one machine. Judge against that:
- Do NOT demand production hardening (HA, multi-region, full SOC2-style controls) or propose Redis, Kafka,
  Kubernetes, microservices, MQTT, CQRS. Those are DEFERRED by decision. Flag only if a stated requirement
  truly cannot be met without them, and cite the requirement.
- Do NOT re-litigate APPROVED decisions (Gate 1: D-036, D-039; Gate 2: D-053; D-054; D-056; D-022). You may
  flag that a draft CONTRADICTS or silently DEPENDS ON an item that is still NOT approved (MFA/TOTP, LLM
  provider/budget, Payload Approval Policy, Web Push, RPO/RTO, MVP scope, FR for kill switch).
- Do NOT re-raise Codex findings RV-01..07 (`docs/reviews/codex-task-006.md`) unless the fix regressed.
- Severity must reflect thesis-prototype impact. P0 is reserved for: broken core business model, money or
  access-control integrity failure by design, or a contradiction that makes two approved artifacts impossible
  to satisfy together.

## 3. Source authority (for business claims)

Rank evidence in this order and say which tier supports each rule:
1. Stakeholder evidence: `research/orginal/` Lisa Ha survey and BQL work-process file (the only real
   practitioner evidence), plus anything the user confirmed in the decision log.
2. Law/regulation, verified online against official sources (see §6).
3. Research reports (ChatGPT/Gemini): secondary, can hallucinate; verify before relying on them.
4. Competitor apps (HomeID, SaLink, Sity, Loevd): marketing/feature references, NEVER requirements.
Start from `research/gptwork-synthesis/` and `research/decision-log.md`; open originals only to verify a
specific claim, by targeted search (grep headings/keywords), never bulk-read the folder.

## 4. Method — five passes, risk-first

Pass 0 — Orientation (small). Read `docs/plan/STATE.md`, decision log headings, SRS table of contents,
`docs/models/index-v0.1.md`. Write a one-screen inventory of authoritative artifacts (path, status, version)
and the dependency order between them.

Pass 1 — Mechanical cross-checks BY SCRIPT, not by eye. Write throwaway scripts in the scratchpad (outside the
repo; do not add files to `scripts/`). Compute and report:
- every FR/NFR in the SRS vs whether any endpoint/table/permission cites or plausibly covers it (orphans both ways);
- every endpoint in api-contract vs `permission-matrix.json` roles and vs SRS roles (missing or extra checks);
- every table in DBML vs api resources vs domain-model classes (entities with no owner/API; API objects with no table);
- every state-diagram state/transition vs status enums in DBML and api-contract (mismatched enum values);
- run the existing `trace_lint.py` once for baseline. Report counts honestly; do not round up coverage.

Pass 2 — Deep review of the highest-risk areas (spend most effort here): money flow
(metering → fee notice → collection → adjustment → unidentified transactions), identity/tenancy and
authorization (building isolation, owner vs tenant vs resident, management roles, object-level access),
lifecycle integrity (residency changes, move-out, ownership change), and the AI Gateway/kill switch boundary.
Lower-risk CRUD gets a lighter pass.

Pass 3 — Adversarial walkthroughs. Take each scenario below, trace it through SRS → process → state → DBML →
API, and record where it breaks, is undefined, or depends on an unapproved item. Seeds (TEST SCENARIOS, not
requirements):
- water/electric reading corrected after the fee notice is issued or partly paid;
- payment arrives for the wrong/unknown apartment, arrives twice, partially, or after the notice is voided;
- ownership or tenant changes while debt, deposit, vehicles/cards or amenity bookings are still open;
- move-out (chuyển nhà) with open tickets, work orders, scheduled maintenance, or active QR access;
- two residents book the last amenity slot; booking by a resident whose residency just ended;
- ticket cancelled/reassigned while a work order is in progress; scheduled maintenance generated twice;
- staff of building A reads or edits building B by changing an ID; resident reads another unit's invoice;
- AI feature invoked while kill switch is on, or with data that must not leave (D-022);
- notification sent for an event later rolled back; idempotent retry of a create/pay/adjust call.
For each: precondition, expected invariant, what the artifacts actually say, gap.

Pass 4 — Claim verification and synthesis (see §6), then write deliverables.

## 5. Lenses (apply inside Pass 2–3; do not write one section per lens unless it has findings)

- Business validity: supported by which evidence tier? genuine rule or invented? true for every building or
  only this operating model? responsibility assigned to the correct actor (chủ đầu tư, Ban Quản trị, Ban Quản
  lý, cư dân, chủ sở hữu, người thuê, nhà cung cấp dịch vụ)? Label CONFIRMED / SUPPORTED ASSUMPTION /
  UNVERIFIED / CONTRADICTED.
- Process and state: preconditions, alternative/error/cancel flows, who owns each transition, illegal
  transitions, partial-failure recovery, audit trail.
- Data: PK/FK/uniqueness, cardinality, tenancy column present on every tenant-scoped table, history vs
  overwrite (effective dating for prices, tariffs, residency), money type/rounding/currency, soft delete,
  idempotency keys, concurrency (optimistic version or lock) where double-spend/double-book is possible,
  PII fields and who can see them. Trace 2–3 representative records input → DB → API response → audit log.
- API: resources match the domain model; operations preserve invariants; consistent schemas and error model;
  authorization stated per operation (function AND object level); pagination, idempotency, versioning, bulk
  limits; no mass-assignment of server-owned fields; implementable without hidden decisions.
- Security (OWASP API Top 10 as a checklist): BOLA/BFLA, excessive data exposure, rate limiting, logging of
  sensitive data, payment-state integrity, secrets. Separate DESIGN weaknesses from verified implementation
  bugs; there is no code, so claim no exploitability.
- Architecture: module boundaries and dependency direction in the modular monolith, transaction boundaries,
  where a cross-module write could leave inconsistent state, failure handling of the external/AI calls,
  over- or under-engineering for scope.

## 6. Verifying claims

Verify online (WebSearch/WebFetch, official or primary sources first) only claims that materially shape a design
decision, for example: Vietnamese rules on apartment operation and fees (Luật Nhà ở 2023, Thông tư 05/2024/TT-BXD
on operating apartment buildings), personal data protection (Nghị định 13/2023/NĐ-CP and any newer law in force),
electronic invoice/payment obligations if the design assumes them, and any technology limitation asserted as
fact (e.g., Web Push or QR scanning on iOS). Record source URL, date and what it supports. If it cannot be
verified, mark UNVERIFIED; do not fill the gap from memory. Do not declare any rule "confirmed by the
business" unless tier 1 evidence says so.

## 7. Findings format

Severity: P0 critical / P1 high (likely substantial rework) / P2 medium / P3 low.
Kind: DEFECT (evidenced contradiction or gap) or RISK (plausible, needs confirmation). Keep them separate.

Each finding, compact:
- ID (AF-001…), severity, kind, lens, PRELIMINARY? (yes for api-contract-only)
- Evidence: exact file path + section/line for EACH side of a conflict, or "absent: searched X, Y" for a gap
- Problem and concrete failure scenario (one realistic sequence of events)
- Likely root cause (e.g., SRS ambiguity vs. design omission vs. research assumption)
- Fix: smallest change, which artifacts, and whether it needs a user decision (ASK) or is safe (AUTO/PROPOSE)
- Confidence (high/medium/low) and what would verify it

Merge duplicates; one root cause = one finding with an affected-artifacts list. No numeric "confidence scores".

## 8. Deliverables (in `docs/audit/`, Vietnamese)

1. `00-summary-and-readiness.md` — verdict GO / CONDITIONAL GO / NO-GO for starting TASK-007 finalization and,
   separately, for starting implementation; the blocking items; at most 5 lines on what was verified solid (so
   it is not reworked); top risks.
2. `01-findings.md` — all findings by severity, then a short "scenario results" table (scenario → breaks where).
3. `02-traceability.md` — script-generated coverage numbers and the orphan lists from Pass 1, with the
   method stated; and the claim table (claim, tier, label, evidence).
4. `03-open-questions-and-remediation.md` — questions for stakeholders/user, each with a safe default and the
   decision level (AUTO/PROPOSE/ASK); then an ordered fix plan: item, affected artifacts, dependency, how to
   re-verify. End with the project checkpoint: completed, decisions proposed (not made), open questions, next step.

Do not produce more files. Put ADR critique and edge cases inside findings/scenarios.

## 9. Before you finish

- Every finding cites real paths/sections; spot-check five of them by re-opening the source.
- No finding contradicts an APPROVED decision without saying it is flagging a conflict, not overriding it.
- `git status` shows changes only under `docs/audit/` (report it; do not stage or commit).
- Final chat message: at most 15 lines: verdict, count of findings by severity, top 3 risks, paths of the
  four files, and the single most important next step. No recap of the process.
