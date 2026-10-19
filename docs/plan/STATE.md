# Project state (short) — update at the end of every task

**Updated:** 19/10/2026 · **Phase:** TASK-007 design (DRAFT, not Gate 3) · **Next:** independent audit done (`docs/audit/`, 29 findings: P1 4); CR-001 applied (D-078): SRS rev.1 (146 FR), SD-02/03/13/14, permission matrix (140 actions), DBML 73 tables, data-model/security/api rev.1 (191 endpoints). Open: SR-10…SR-14, audit findings outside CR-001 (AF-006 cascade, AF-009…AF-014, AF-016, AF-017, P3). #4–#5 only when the user says so.
Read this first; open the long documents only for the section you need.

## Approved (authority)
- Gate 1: SRS v0.1 + models (D-036, D-039). D-022: no PII or images to external AI.
- **Gate 2 (D-053):** `docs/architecture/architecture-decision-v0.1.md` §6 (ADR-P01…P15).
  Option B: React + TypeScript + Tailwind (Responsive Web/PWA) · NestJS modular monolith ·
  one PostgreSQL · Docker Compose on one machine · GitHub Actions, versioned images, manual
  deploy approval, rollback · AI Gateway: local AI on, external LLM off (L0), global kill switch.
- Kill switch roles (D-050): activate = system admin or head/deputy of management board;
  re-enable and AI flags = system admin only; all audited.

## NOT approved
MFA/TOTP · LLM provider and budget · Payload Approval Policy · requirement changes outside the
SRS (incl. an FR for the kill switch) · Web Push · RPO/RTO (candidate 24h/4h only) · MVP scope ·
every PROPOSAL / TASK-007 detail inside an ADR. Redis, Kafka, Kubernetes, microservices, MQTT stay
DEFERRED/CONDITIONAL (activation triggers: `architecture-options-v0.1.md` §2.4).

## Repo and collaboration
- GitHub: private `TruongVyHao-22723701/smart-apartment`, branch `main` (protected: no force push, no deletion; PR not required, status checks not yet — no workflows). `research/orginal/`,
  `archify`, `.archify/` are git-ignored on purpose (decision pending for `research/orginal`).
- Agents: Claude Code + Codex, cross-review via branches/PRs (see `AGENTS.md`).
- Enable local hooks once per clone: `git config core.hooksPath .githooks`.
- One command check: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`.

## TASK-007 readiness
- D-002 lifted for TASK-007 design outputs only (D-054): ERD, API contract, sequence, UI flows, security design. Still no application code. TASK-007 started 19/10/2026 (D-058): `docs/design/` holds data-model-v0.1.md, dbml/smart-apartment.dbml (rev.1: 73 tables, 17 TableGroups; user exports the ERD from dbdiagram.io) and security-design-v0.1.md, all DRAFT/PROPOSAL.
- Codex đã re-check 7/7 findings TASK-006 trong `docs/reviews/codex-task-006.md`; kết quả dành cho PR #2 (`claude/review-fixes`). Không còn finding chặn merge trong phạm vi review.
- Brief TASK-007 cần thống nhất DBML cho schema/PlantUML cho UML, thứ tự/phạm vi năm đầu ra, các lựa chọn thư viện còn mở và DoD Gate 3. Đánh giá chi tiết ở cuối báo cáo review; chưa tạo ERD/API hoặc thiết kế mới.

## Agents (19/10/2026)
- Three project agents in `.claude/agents/` (Haiku/Sonnet/Opus 5.5, exact IDs) + `skill-router` skill. Agent files load at session start: restart the session before first use. Verified 19/10/2026 from subagent transcripts after restart: haiku-scout = claude-haiku-5-5 (effort low), sonnet-engineer = claude-sonnet-5-5 (medium), opus-architect = claude-opus-5-5 (high). Re-check after Claude Code updates (D-057).
## Open items (none blocks Gate 2)
- User to confirm PREFERENCE answers Q-A2…Q-A10 as working direction.
- Change requests for SRS: MFA (NFR-01) and kill-switch permissions/audit.
- Decide whether `research/orginal` ever goes into the repo.
- Verify: Web Push and QR scanning on iOS (F-02, F-25); backup/restore test (RPO/RTO).
- Python ML Worker: not in MVP; feasibility for A1/A3/OCR assessed in the ADR §1.7.

## Where things are
SRS `docs/requirements/` · analysis `docs/analysis/` · UML `docs/models/puml/` ·
architecture `docs/architecture/` (diagrams AR-01…08 in `diagrams/`, SVG in `docs/diagrams/svg/`) ·
decision log `research/decision-log.md` (use `declog.py`, never hand-edit) · reviews `docs/reviews/`.
