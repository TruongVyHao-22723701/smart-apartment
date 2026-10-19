# AGENTS.md — instructions for coding agents (Codex, Claude Code)

Graduation thesis project: **Smart Apartment Management Information System** (2-person team,
prototype, 2 buildings, synthetic data). Humans write and approve; agents assist.
Read `CLAUDE.md` too: it is the project rulebook and applies to every agent.
Reply and write documents in **Vietnamese** unless told otherwise.

## Current state (19/10/2026)
- Gate 1 (SRS + models) APPROVED (D-036, D-039). **Gate 2 APPROVED (D-053)**:
  architecture and stack are fixed by `docs/architecture/architecture-decision-v0.1.md` (§6).
- Stack: React + TypeScript + Tailwind (Responsive Web/PWA); Node.js + NestJS modular
  monolith; one PostgreSQL; Docker Compose on one machine; GitHub Actions; AI Gateway
  with local AI on by default, external LLM OFF (L0), global AI kill switch.
- **TASK-007 has NOT started. Do not start it, scaffold code, add Dockerfiles, pipelines,
  ERDs or API specs until the user says so.**

## Read order
1. `CLAUDE.md` → this file.
2. `docs/architecture/architecture-decision-v0.1.md` (approved decisions; §6 status table).
3. `docs/requirements/srs-v0.1.md` (141 FR, 13 NFR) and `docs/analysis/success-criteria-v0.1.md`.
4. `docs/architecture/architecture-options-v0.1.md` only for rationale (analysis, not authority).
5. `research/decision-log.md` (D-xxx decisions, Axx assumptions).
Do not bulk-read `research/` (it holds sources and proposals, not decisions).

## Hard rules
- **D-022:** never send resident PII or images to an external AI service. Synthetic data only.
  No real personal data, secrets, API keys or `.env` files in the repo.
- Do not change anything marked APPROVED, and do not label anything APPROVED without the
  user's explicit consent. Keep FACT / SOURCE CLAIM / ASSUMPTION / PROPOSAL / APPROVED apart.
- **Still NOT approved** (do not implement as if decided): MFA/TOTP, LLM provider and budget,
  Payload Approval Policy, requirement changes outside the SRS (including a FR for the kill
  switch), Web Push, RPO/RTO (candidate targets only), and every PROPOSAL / TASK-007 detail
  inside an ADR.
- Never add Redis, Kafka, Kubernetes, microservices or MQTT to the MVP; they are DEFERRED or
  CONDITIONAL with activation triggers in `architecture-options-v0.1.md` §2.4.
- Never commit `research/orginal/` (third-party sources, git-ignored on purpose).

## Tooling (run before committing)
- `git config core.hooksPath .githooks` once per clone: enables `pre-commit` (runs the check below on staged files) and `commit-msg` (enforces the naming rule).
- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`: doc lint + decision-log check + secret scan in one command.
- `python scripts/mdpatch.py FILE SPEC.json`: atomic Markdown edits from a JSON spec (replace, replace_line, insert_after, insert_before, append); `--dry-run` to preview.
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
- UML: PlantUML sources in `docs/models/puml/`; architecture figures AR-01…AR-08 use the
  `diagram-design` skill (`docs/architecture/diagrams/`, SVG in `docs/diagrams/svg/`).
  Database schema: DBML rendered with dbdiagram.io (D-056); D-002 is lifted for TASK-007 design only (D-054). See `CLAUDE.md` § Diagrams.

## Working together (Claude Code + Codex + humans)
- `main` is the shared line. Do not push directly to `main` for substantive work; use a branch
  `codex/<topic>` or `claude/<topic>` and open a Pull Request for the user to review.
- One owner per file/area at a time. Before starting, check open PRs and branches
  (`git fetch`, `git branch -r`) so two agents do not edit the same files.
- Small commits, no secrets, no generated or third-party bulk files.
- If a task needs a decision the user has not made (security, privacy, cost, architecture,
  unverified business rule), stop and ask; propose a default instead of guessing.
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

