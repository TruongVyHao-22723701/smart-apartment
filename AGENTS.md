# AGENTS.md — instructions for coding agents (Codex, Claude Code)

Graduation thesis project: **Smart Apartment Management Information System** (2-person team,
prototype, 2 buildings, synthetic data). Humans write and approve; agents assist.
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
- **Scope of current work:** slice L0A, following the approved brief `docs/handoff/codex/slice-00-l0a.md`
  (D-089). D-002 is lifted for slice L0A only (D-086, D-088): code is allowed for tasks T08-L0A-1…15 of the
  plan, including Docker Compose (L0A-1) and GitHub Actions (L0A-12) (D-087). Only the packages and pinned
  versions in the brief §4.1–4.4 are approved (D-089); any other package, the §4.5 list, Dockerfiles and
  release pipelines (L0B-10), and all code outside L0A still need the user's consent.
- **Autonomy for L0A (D-092, 30/10/2026):** Claude may implement the lane A tasks of L0A in order and merge
  L0A PRs (its own and Codex's lane B PRs) without asking, only when CI is green, the cross-review and re-check
  are done with no open High/Medium finding (opus-architect stands in if Codex does not respond; "+ opus" tasks
  always get it), and no ASK item is touched. ASK items still stop for the user: packages or versions outside
  D-089 (including the Multer bump, D-091), APPROVED content, a failed PoC whose fallback changes the design,
  undecided security/privacy/MVP questions, closing L0A. No force push, no repo-setting changes.
- **Unattended L0A run (D-094, 31/10/2026):** opus-architect replaces Codex as reviewer and re-checker of lane A
  PRs (Codex is not running); D-092 merge rules otherwise unchanged. Routine pieces may go to cheaper
  subagents (haiku-scout, sonnet-engineer). While the user is away, Claude picks the safest in-plan default for an
  open design, security or MVP question instead of stopping, records it as PROPOSAL (decision log + PR) for the
  user to confirm, and moves on. Hard stops stay: packages outside D-089, APPROVED content, closing L0A, a failed
  PoC whose fallback changes the design (skip to the next task), force push, repo settings.
- **Still NOT approved** (do not implement as if decided): detailed MVP cut list (D-079 only orders waves: wave 1 first; no FR is cut), MFA/TOTP, LLM provider and
  budget, Payload Approval Policy, requirement changes outside the SRS (including a FR for the kill
  switch), Web Push, RPO/RTO (candidate 24h/4h only), and every PROPOSAL / TASK-007 detail inside an ADR.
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
5. `research/decision-log.md` (D-xxx decisions, Axx assumptions).
Do not bulk-read `research/` (it holds sources and proposals, not decisions).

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
- Build and test (repo root, Node >= 22.22.2, PG via `docker compose up -d`, `npm run env:init` once): `npm ci`; `npm run db:migrate` (roles + migrations), `db:reset` (local/CI only); `npm run db:types` / `db:types:check` (Kysely types; the check fails on drift); `npm run deps:check` (module layers + cross-module tables); `npm test`; `npm run test:authz` (NT-A harness; while the L0A-14 fixture is missing CI sets `AUTHZ_ALLOW_MISSING_FIXTURE=1`, a temporary flag to remove when L0A-14 merges); `npm run openapi` / `api:client` regenerate and `openapi:check` fails when stale; `typecheck`, `lint`, `format:check`, `build`.
- Code conventions: `platform` must not import `auth` or business modules (`deps:check`); generated files (`platform/db/schema.ts`, `openapi.json`, `apps/web/src/api/schema.ts`) are never hand-edited, regenerate them; time comes from `Clock` (Vietnam business day), never `new Date()` or DB `now()` in domain logic.
- Start from `docs/plan/STATE.md` (short current state) instead of re-reading long documents; update it at the end of each task.
- Choosing skills/tools and delegating to agents: follow `.claude/skills/skill-router/SKILL.md`
  (reuse first, discover only on a real gap, ask before installing third-party tools).

## Decision log
Record decisions only through `.claude/skills/decision-log-keeper/scripts/declog.py`
(`next`, `add-decision`, `add-assumption`, `add-log`, `check`; set `PYTHONIOENCODING=utf-8`).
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

## Advisor cho Codex (không áp dụng cho Claude Code)
- Với vấn đề trọng tâm về thiết kế hệ thống, luồng nghiệp vụ hoặc kiến trúc,
  Codex tự tham vấn Advisor **GPT-6 Astra** (`gpt-6-astra`) trước khi chốt nhận xét
  hoặc đề xuất quan trọng. Bao gồm phân quyền/bảo mật, luồng tài chính, bất biến
  dữ liệu, xử lý đồng thời và ranh giới/tương tác giữa các module; không cần gọi
  Advisor cho sửa câu chữ hoặc thao tác cơ học không đổi thiết kế.
- Dùng một Advisor độc lập, mặc định chỉ đọc, không giao viết file hoặc tạo
  agent con. Cung cấp câu hỏi cụ thể, phiên bản nhánh/commit và tài liệu tối
  thiểu cần thiết; không gửi bí mật, PII hoặc ảnh cư dân.
- Codex chính kiểm chứng phản hồi bằng nguồn/ca kiểm tra, ghi kết luận và giới
  hạn thực tế; không mặc định tin Advisor. Hai agent đồng ý không thay quyền
  duyệt của người dùng, không cho phép sửa APPROVED, mở rộng phạm vi hoặc merge.
- Nếu không gọi được đúng model, báo rõ; không âm thầm đổi model hoặc nhận là
  đã hỏi Advisor. Hỏi người dùng trước khi thay model hoặc bỏ bước tham vấn cho
  kết luận thiết kế quan trọng. Quy tắc này là quyền tham vấn, không phải quyền
  tự commit/push, triển khai hay bắt đầu task mới.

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
  Claude edits the queue through PRs. Current: `docs/handoff/codex/queue-l0a.md`.

