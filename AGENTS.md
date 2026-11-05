# AGENTS.md — instructions for coding agents (Codex, Claude Code)

Graduation thesis project: **Smart Apartment Management Information System** (2-person team,
production-grade engineering deployed online, 2 buildings, synthetic data — D-116). Humans write and approve; agents assist.
This file is the **shared rulebook for every agent**. Codex loads it natively; Claude Code loads it
through `@AGENTS.md` in `CLAUDE.md`, which adds only Claude-specific items (skills, subagents,
discussion style). Progress and next step: `docs/plan/STATE.md`.
Reply and write documents in **Vietnamese** unless told otherwise.

## Active constraints (single source)
Change this section only with a decision-log entry (`declog.py`) in the same PR, and say so in the
PR's "Constraint delta". Do not copy this list into other files; point here.
- **Approved:** Gate 1 = SRS + models (D-036, D-039). **Gate 2 (D-053):** architecture and stack are
  fixed by `docs/architecture/architecture-decision-v0.1.md` §6 (ADR-P01…P15): React + TypeScript +
  Tailwind (Responsive Web/PWA); Node.js + NestJS modular monolith; one PostgreSQL; Docker Compose on
  one machine; GitHub Actions, versioned images, manual deploy approval, rollback; AI Gateway with
  local AI on by default, external LLM OFF (L0), global AI kill switch. Kill switch roles (D-050):
  activate = system admin or head/deputy of management board; re-enable and AI flags = system admin
  only; all audited.
- **Gate 3 APPROVED (D-084, 30/10/2026):** the TASK-007 design set in `docs/design/` is the design
  baseline. The six technical choices (ORM/migration, job queue, auth/policy package, validation/OpenAPI,
  Vite build, QR decoder) are approved only conditionally: direction in `docs/design/gate3-closure-v0.1.md` §3,
  accepted by a PoC in slice 0 (D-080); if a PoC fails the choice reopens; install no third-party package
  without consent.
- **Gate 4 APPROVED (D-085, 30/10/2026):** `docs/plan/implementation-plan-v0.1.md` is the delivery
  baseline (slices, tasks, PoC gates). The separate ASKs in its §14 row 10 (lift D-002 for L0A, package
  list, Compose/Actions/Dockerfile, PROPOSAL thresholds, U1 conflict, DN-1…DN-4, §2.3 defaults) are not
  approved by it.
- **Scope of current work:** slice L0B, following the approved brief `docs/handoff/codex/slice-01-l0b.md`
  (D-101); Codex queue `docs/handoff/codex/queue-l0b.md`. **Slice L0A is closed (D-106, 31/10/2026)**; its PoC
  conclusions and hand-over list are in `docs/poc/poc-results-v0.1.md`. Packages: those already on `main`
  (L0A brief §4.1–4.4, D-089, D-095) plus the L0B additions below, at their pinned versions. Any other package or
  version change (including `npm audit fix`) still needs the user's consent. Code is allowed for L0B, DEP and
  S01…S19 (D-118); S20 is cut (D-117).
- **Online product and deployment (D-116, 05/11/2026):** framing = production-grade engineering, deployed online,
  synthetic data, pilot-ready (no real residents/PII; applied to SRS/ADR through CR-005). Defense ≈ 05/12/2026, no FR
  cut, speed up. Hosting: one VPS (2 vCPU/4 GB) + Cloudflare (DNS proxy, Full strict); Caddy serves the SPA and `/api`
  on one origin; Compose projects `staging` and `prod` with separate DBs. The user buys and holds the domain and all
  provider accounts. L0B-10 + DEP are approved: Dockerfiles, versioned images on GHCR, manual deploy
  (`workflow_dispatch`) over SSH, migrate before up, rollback by tag; no auto-deploy to prod. Secrets only in GitHub
  Environments / on the VPS, never in chat or the repo. Plan: `docs/plan/kickoff-review-v0.1.md`.
- **Slice L0B (D-101, 31/10/2026):** brief `docs/handoff/codex/slice-01-l0b.md` approved with defaults Q1–Q12.
  D-002 is lifted for T08-L0B-1…13 (L0B-10 since D-116), each task starting when its plan dependencies are met
  (L0A closed first). Approved additions: `@playwright/test` 1.64.1 + Chromium, `zxing-wasm` 3.1.5 (self-hosted
  `.wasm`, only if `BarcodeDetector` is missing on the test iPhone), image `caddy:2.11.7-alpine` (Compose profile
  `demo`, LAN only). Rate limit, service worker and scheduler are hand-written. L0B-10 (Dockerfile, release
  pipeline) is unblocked by D-116; D-092 autonomy does not extend to L0B.
- **Slice S01 (D-108, 31/10/2026):** brief `docs/handoff/codex/slice-02-s01.md` approved with defaults Q1–Q7.
  D-002 is lifted for T08-S01-1…4 (S01-3 after L0B-2). No new packages. Lane A may edit `db/seed/**` in S01-1/S01-2.
  Residency maker ≠ approver is always on (D-072). opus reviews S01-2 and S01-3. The user merges S01 PRs.
- **Slices S02…S19 (D-118, 05/11/2026):** D-002 lifted once for T08-S02…S19; each task starts when its plan
  dependencies (§6/§7) are merged. Claude writes a short brief per slice (no per-slice user approval). Several Claude
  sessions may run in parallel with Codex: own worktree, one owner per module; before merge rebase on `main`, rename new
  migrations to a timestamp after the newest on `main`, regenerate `db:types`, `openapi`, `api:client`. ASK items
  (unclear SRS business rules, security/PII, packages, cost, APPROVED changes) still stop for the user. opus reviews
  S06, S07, S08, S12-2, S14-3, S16 and every auth/Policy change. **S20 (IoT simulation, FR-SIM-01…04) is cut (D-117).**
- **L0A autonomy expired (D-106):** D-092 (Claude merges L0A PRs) and D-094 (unattended L0A run) applied to L0A
  only and ended when L0A closed. **Merge authority (D-110, 31/10/2026):** Claude merges every PR (its own and
  Codex's, L0B and S-slices) without asking, only when CI is green on the head and review/re-check leave no open
  High/Medium finding; ASK items still stop for the user. No force push, no repo-setting changes. Closing a slice and
  real-device acceptance stay with the user.
- **Still NOT approved** (do not implement as if decided): detailed MVP cut list (D-079 orders waves; only S20 is cut, D-117), MFA/TOTP, LLM budget cap (provider and optional external LLM approved by D-121: Gemini, default OFF, synthetic data only, masked), Payload Approval Policy, requirement changes outside the SRS (including a FR for the kill
  switch), Web Push, and every PROPOSAL / TASK-007 detail inside an ADR.
- **RPO/RTO (D-098):** RPO 24h, RTO 4h: daily `pg_dump` + file folder backup, one restore
  drill before the demo. Built in L0B-4/L0B-10/S13-3; no HA, replica or second machine.
- **D-022:** never send resident PII or images to an external AI service. Synthetic data only.
  No real personal data, secrets, API keys or `.env` files in the repo.
- Never add Redis, Kafka, Kubernetes, microservices or MQTT to the MVP; they are DEFERRED or
  CONDITIONAL with activation triggers in `architecture-options-v0.1.md` §2.4.
- Never commit `research/orginal/` (third-party sources, git-ignored on purpose).

## Read order
1. This file, then `docs/plan/STATE.md`.
2. `docs/architecture/architecture-decision-v0.1.md` (approved decisions; §6 status table).
3. `docs/requirements/srs-v0.1.md` and `docs/analysis/success-criteria-v0.1.md`.
4. `docs/architecture/architecture-options-v0.1.md` only for rationale (analysis, not authority).
5. Decisions: look up single entries with `declog.py show D-xxx` / `declog.py find <keyword>`; never read the
   whole `research/decision-log.md` (~100 KB). The active set is § Active constraints above.
Do not bulk-read `research/` (it holds sources and proposals, not decisions).
Steps 2–4 only for the section a task needs, never whole files. Past progress lives in `docs/plan/state-history.md`
(not loaded by default).

**Context budget (prompts and handoffs).** `AGENTS.md`/`CLAUDE.md` load automatically: a task prompt does not tell the
agent to re-read them. A prompt or handoff names files **with section numbers** (e.g. "brief §6 T08-L0B-2"), not
whole documents. A task that spans sessions leaves `docs/plan/handoff-<task>.md` (≤ 2 pages: state, files + sections
to read, open questions). Claude delegates reading a file over ~20 KB (FR matrix, briefs, DBML, poc-results) to
`haiku-scout` and keeps only its summary.

## Decisions and evidence
- Decision authority — AUTO: low-risk, reversible. PROPOSE: medium impact with trade-offs.
  ASK: MVP, major architecture, security/privacy, hardware/cost commitments, unverified business rules.
- Do not change anything marked APPROVED, and do not label anything APPROVED without the
  user's explicit consent. Never change an APPROVED decision silently; propose a CR with evidence,
  impact and recommended resolution.
- Keep FACT / SOURCE CLAIM / ASSUMPTION / PROPOSAL / APPROVED DECISION apart. Never invent
  missing business evidence; treat architecture references as proposals, not decisions.
- Research before asking (USER DECISION 19/10/2026): approved decisions, SRS and project docs
  first, then the web. Verify business rules, laws and technical claims against current primary
  sources; cross-check conflicts; cite sources and verification dates. Resolve verifiable questions
  yourself, propose safe defaults when evidence is incomplete; ask only for authority, approval,
  scope, security, cost or architecture. Keep research targeted and privacy-safe.
- Vietnamese law: primary sources are vbpl.vn (CSDL quốc gia về văn bản pháp luật),
  chinhphu.vn / congbao.chinhphu.vn and the issuing ministry; legal-summary sites (thuvienphapluat,
  LSVN…) are secondary and must be labelled SOURCE CLAIM. Check the "hiệu lực" status and
  replacement text before citing.

## Tooling (run before committing)
- `git config core.hooksPath .githooks` once per clone: enables `pre-commit` (runs the check below on staged files) and `commit-msg` (enforces the naming rule).
- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`: doc lint + decision-log check + secret scan in one command.
- `python scripts/mdpatch.py FILE SPEC.json`: atomic Markdown edits from a JSON spec (replace, replace_line, insert_after, insert_before, append); `--dry-run` to preview.
- Build and test (repo root, Node >= 22.22.2, PG via `docker compose up -d`, `npm run env:init` once): `npm ci`; `npm run db:migrate` (roles + migrations), `db:reset` (local/CI only); `npm run db:types` / `db:types:check` (Kysely types; the check fails on drift); `npm run deps:check` (module layers + cross-module tables); `npm test`; `npm run test:authz` (NT-A harness against the L0A-14 fixture in `tests/authz/fixtures`; a missing fixture fails); `npm run openapi` / `api:client` regenerate and `openapi:check` fails when stale; `typecheck`, `lint`, `format:check`, `build`.
- Code conventions: `platform` must not import `auth` or business modules (`deps:check`); generated files (`platform/db/schema.ts`, `openapi.json`, `apps/web/src/api/schema.ts`) are never hand-edited, regenerate them; time comes from `Clock` (Vietnam business day), never `new Date()` or DB `now()` in domain logic.
- Start from `docs/plan/STATE.md` (short current state, ≤ ~30 lines) instead of re-reading long documents. At the end of each
  task add one line to the top of `docs/plan/state-history.md` §1 and update STATE's Phase/Next; never append history to STATE.
- Choosing skills/tools and delegating to agents: follow `.claude/skills/skill-router/SKILL.md` (reuse first, discover only on a real gap, vetted third-party skills may be installed per D-112).
- Frontend/UI work (`apps/web`): Claude consults `.claude/skills/ui-ux-pro-max` first (project rules and `apps/web/src/ui` win). Codex does not load it: follow `docs/design/ui-flows-v0.1.md`, `apps/web/src/ui/README.md`.
  Both agents also read `docs/design/ui-motion-direction-v0.1.md` (D-114: visual direction, motion tokens, §8 checklist) before any UI task.

## Decision log
Record decisions only through `.claude/skills/decision-log-keeper/scripts/declog.py`
(`next`, `add-decision`, `add-assumption`, `add-log`, `check`; look up with `show`, `find`; set `PYTHONIOENCODING=utf-8`).
Do not hand-edit `research/decision-log.md`. Run `check` before finishing.

## Documents and diagrams
- Lint before reporting a doc task done:
  `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` (must show 0 ERROR).
  A table row whose first cell is an FR/NFR/SC/BR/EX id counts as a definition: prefix such
  cells with text (e.g. "Yêu cầu: …").
- Diagram policy (USER DECISION 19/10/2026, D-037, D-038). Standards: OMG UML 2.5.1; Crow's Foot for ERD.
  - Formal UML (use case, activity, sequence, state, class): **PlantUML**; the `.puml` in
    `docs/models/puml/` is the authoritative source, rendered SVG in `docs/diagrams/svg/`.
  - Logical/physical database schema: **DBML** rendered with dbdiagram.io (D-056); source in `docs/design/dbml/`.
  - Routine process diagrams and plain documentation: Mermaid.
  - Architecture figures AR-01…AR-08 (`docs/architecture/diagrams/`) and other presentation figures
    use the `diagram-design` skill (Claude); they never replace the PlantUML/DBML sources.
  - Never sacrifice UML semantics, cardinality, business rules or traceability for looks. Do not
    regenerate all diagrams automatically; validate syntax and layout before finishing.
  - PlantUML renderer: the MIT jar is not in the repo (download v1.2026.9 from
    github.com/plantuml/plantuml/releases when needed; run on Java 17 with `-Xmx768m`, from outside
    the repo, in batches of about 12 files).

## Working together (Claude Code + Codex + humans)
- `main` is the shared line. Do not push directly to `main` for substantive work; use a branch
  `codex/<topic>` or `claude/<topic>` and open a Pull Request for the user to review.
- One owner per file/area at a time. Before starting, check open PRs and branches
  (`git fetch`, `git branch -r`) so two agents do not edit the same files.
- Small commits, no secrets, no generated or third-party bulk files.
- If a task needs a decision the user has not made (security, privacy, cost, architecture,
  unverified business rule), stop and ask; propose a default instead of guessing.
- **Handoff = the PR description.** Fill every section of `.github/pull_request_template.md`,
  including "Tried and dropped" and "Constraint delta" (`none` is a valid answer), so the next
  agent does not retry a rejected approach. A task that spans sessions before it has a PR keeps the
  same sections in `docs/plan/handoff-<task>.md`.
- Before ending a task, leave a short checkpoint at the end of the output file:
  done, decisions, open questions, next step.

- **Codex (D-096):** không dùng Advisor, không tự động gọi model khác để tham vấn.
  Codex trực tiếp kiểm chứng bằng tài liệu nguồn và kiểm thử; quyền duyệt của người dùng không đổi.

## Commit and branch naming (short and readable)
- Commit subject: `type(scope): short summary` — imperative, lowercase, no full stop, **max ~60 characters**.
  Types: `docs`, `feat`, `fix`, `refactor`, `test`, `chore`, `ci`, `build`.
  Scope = module or area in plain words (`srs`, `adr`, `diagrams`, `auth`, `billing`, `ci`).
  Examples: `docs(adr): clarify AI kill switch roles` · `feat(auth): add session login` ·
  `fix(billing): reject duplicate payment reference` · `chore(ci): add lint workflow`.
- One logical change per commit. Optional body: why, and the ids it relies on (`D-053`, `FR-AI-02`).
- Do not use hashes, dates or counters as names. Branches: `codex/<topic>` / `claude/<topic>` with
  readable kebab-case topics (`codex/review-adr`, `claude/fix-srs-links`). Review rounds can be tagged
  (`review-adr-r1`) instead of quoting a SHA in conversation.
- The commit SHA appears only where precision is required (the "reviewed at" line in a review file),
  always next to the readable branch or tag name.

## Cross-review protocol
Claude runs this with the `review-cycle` skill; `review_status.py <review file> --pr N` checks the merge gate.
Never switch branches in a worktree with uncommitted changes (Claude: enforced by `.claude/hooks/worktree_guard.py`).
- **Working directory.** A git branch does not create its own working directory: switching branches
  changes the files the other agent is reading, and writing a review is a write. So:
  sequential review with the other agent paused may share `E:\SmartApartment` (switch branches in turn);
  **if both agents are active at the same time, the reviewer uses its own worktree outside the main
  folder**: `git worktree add ../SmartApartment-review-<topic> -b codex/review-<topic>` (or `claude/...`).
  Files ignored by git (`research/orginal/`, `archify`) do not exist in a worktree; that is expected.
- **Pin the version.** The review file states the branch and the **commit SHA** that was reviewed,
  so findings do not drift while documents change.
- The reviewer writes findings to `docs/reviews/<reviewer>-<topic>.md` using `docs/reviews/_template.md`,
  then opens a PR. The reviewer does **not** edit the reviewed documents or any APPROVED decision.
- The author answers every finding **in the same file** (ACCEPT / REJECT / DEFER with the reason and how
  it was verified). Treat the other agent's findings as claims to verify, not orders.
- **Close the loop.** After the author fixes ACCEPTed findings, the reviewer re-checks them and marks
  each one verified in the same file. Two agents agreeing never replaces the user's approval.
- A finding that touches an APPROVED decision, security/privacy, cost or scope goes to the user
  ("Needs the user") with a default. Accepted changes to approved content need the user's
  consent and a decision-log entry.
- Cycle: author drafts and answers feedback → reviewer reviews in its own worktree → author fixes →
  reviewer re-checks → user approves and merges.

## Parallel implementation (only after the user starts TASK-007)
- One git worktree and one branch per task:
  `git worktree add ../SmartApartment-<task> -b codex/<task>` (agents never share a working tree).
- Split work by module boundary; one owner per module at a time. Cross-cutting work (DB roles,
  auth, Policy, CI config) is done by one agent first; others rebase afterwards.
- Merge through PRs with CI green. The other agent reviews the PR before the user merges.
- **Every implementation task starts from a written brief:** scope, files/modules allowed to change,
  dependencies on other tasks, acceptance criteria (SRS/SC ids), and the commands that verify it.
  Shared foundations (project skeleton, DB roles, auth, Policy, CI) are finished and merged before
  work is split in parallel.
- **Work queue for Codex:** `docs/handoff/codex/queue-<slice>.md` lists Codex's tasks in order, with start
  conditions, and one fixed prompt the user sends. Progress is tracked by PRs, not in the queue file;
  Claude edits the queue through PRs. Current: `docs/handoff/codex/queue-l0b.md` (`queue-l0a.md` is archived).

