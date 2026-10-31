# Project state (short) — update at the end of every task
31/10/2026: D-103 — người dùng duyệt CR-003 loại B (B1…B5) trên PR #56 (sau D-102): 401 chung (bỏ `ACCOUNT_LOCKED`), tệp 5/10 MB, Kế toán/Thủ quỹ không thấy SĐT/email, `authz.denied` giới hạn tần suất, cột `job_queue.requested_by` (DBML đã thêm; migration + đổi code ở PR riêng khi consumer đầu cần, S04/S06).
31/10/2026: D-102 — người dùng duyệt CR-003 loại A (PR #56, xếp chồng trên PR #54): áp A1…A12 vào api §3/§8.17, security §4/§8/§14.1, ui-flows UF-B13, DBML + views, data-model, gate3-closure, sequence, plan; A11 theo D-100. Chốt R56-02: khóa giới hạn `authz.denied` = (người, action, loại đối tượng), bộ đếm best-effort. Loại B đã duyệt ở D-103. DBML chưa parse lại.
31/10/2026: CR-003 DRAFT (nhánh `claude/l0a-13-design-cr`, `docs/design/cr-003-l0a-deviations.md`): gom 16 lệch code L0A so với Gate 3 — 11 loại A (chỉ đồng bộ tài liệu) và 5 loại B (đổi hành vi, cần duyệt: ACCOUNT_LOCKED, giới hạn tệp 5/10 MB, PII Kế toán/Thủ quỹ, tần suất authz.denied, `job_queue.requested_by`); số CR-002 đã dùng ở `docs/requirements/`. Chờ người dùng duyệt; chưa sửa tài liệu APPROVED.

31/10/2026: Claude hết hạn mức, bàn giao cho Codex qua `queue-l0a.md` §3 (thêm `l0a-14-lows`, giao lại `l0a-13`); Codex không merge, PR chờ Claude hoặc người dùng.
31/10/2026: L0A-14 (#48, Codex) merged sau review opus (PR #57, 4 Low); gỡ cờ CI `AUTHZ_ALLOW_MISSING_FIXTURE`: thiếu fixture giờ làm cổng NT-A thất bại. L0A-10 (#51) merged. Còn L0A-15 (Codex) và L0A-13.
31/10/2026: D-101 — người dùng duyệt brief `L0B` theo mặc định Q1–Q12: gỡ D-002 cho L0B (trừ L0B-10), duyệt 3 gói/công cụ, L0B-6 giữ E8. Bắt đầu L0B-2/L0B-11 sau khi đóng L0A.
31/10/2026: brief `L0B` (`docs/handoff/codex/slice-01-l0b.md`, nhánh `claude/l0b-brief`): 13 task, sơ đồ làn đối chiếu plan (L0B-6 giữ E8, L0B-13 tách hai PR); gói xin: `@playwright/test` 1.64.1, `zxing-wasm` 3.1.5, image Caddy 2.11.7; SW và rate limit tự viết. Chưa duyệt, chưa gỡ D-002 cho L0B (Q1–Q12).
31/10/2026: L0A-11 (#52): seed tổng hợp tất định (`db:reset` = drop → migrate → seed): 1 dự án, 2 tòa, 10 tài khoản đủ 9 vai (nhân viên chỉ một tòa; cư dân với `unit_id`/`person_id` giữ chỗ), mật khẩu ngẫu nhiên in một lần ở dev; chặn `NODE_ENV=production` và host lạ; CI so hai lần reset. Dời tới S01: phần tầng/căn/diện tích của DS-1 (cần bảng `unit`), thay giữ chỗ bằng FK thật.
31/10/2026: L0A-9 (#49): module FILE — POST/GET /files, magic bytes + giới hạn theo purpose (PROPOSAL: ảnh 5 MB, tài liệu 10 MB), 404 gộp, FileAttachPort.claim (AF-014/NT-B7) + registry checker có test FK. Hoãn: dọn tệp chưa gắn (PROPOSAL 24 giờ, lát có job retention), xóa EXIF (ngoài SRS, không làm), đồng bộ DBML với FK/CHECK/enum data_origin của migration (CR khi rà DBML), mã 422 FILE_* vào api §3.
31/10/2026: D-099 — chốt SEC-08 (b): BQL thu hồi QR trong tòa mình (SRS §3 rev.3); mở khóa L0A-14 của Codex (PR #48). L0A-9 (module FILE) mở PR #49, đang review.
31/10/2026: L0A-10 (PR #51, Codex) review xong (PR #53): 1 Medium L10-01 (thông báo 401 thiếu gợi ý tạm khóa, D-093) chờ Codex sửa. D-100 — tài khoản nhiều vai trò mở shell vai trò đầu theo ui-flows §2.
31/10/2026: D-098 — duyệt RPO 24 giờ / RTO 4 giờ (NFR-12); sao lưu hằng ngày, diễn tập khôi phục trước demo; cài ở L0B-4/L0B-10/S13-3. Claude tiếp L0A-9 (module FILE) → L0A-11 (seed) theo queue §3.
30/10/2026: D-096 (PR #26, trước ghi nhầm D-091) — người dùng bỏ Advisor của Codex; xóa mục bắt buộc tham vấn trong `AGENTS.md`. Codex trực tiếp đối chiếu nguồn và kiểm thử, không tự gọi model khác để tham vấn; quyền duyệt không đổi.

**Updated:** 31/10/2026 · **Phase:** slice L0A đang code, chế độ tự động (D-092): Claude làm làn A, Codex làm làn B (`docs/handoff/codex/queue-l0a.md`) · **Next:** L0A-15 (Codex, nền giao diện), L0A-13 (tổng hợp PoC, cập nhật poc-results bỏ điều kiện gỡ cờ authz), rồi người dùng xác nhận đóng L0A; sau đó L0B theo D-101.
31/10/2026: chia lại làn B (nhánh `claude/queue-lane-b`): Codex làm `L0A-14` → `10` → `15` (fixture độc lập + toàn bộ `apps/web`), Claude làm `L0A-9` → `11` (FILE, seed); hàng việc `docs/handoff/codex/queue-l0a.md` §3 ghi đủ định dạng fixture theo harness, gói ghim, API/CSRF cho FE.
31/10/2026: D-097 — người dùng chấp nhận mặc định Q1…Q8 của `docs/poc/poc-results-v0.1.md` (A30, A31 chốt). D-095 — multer 2.5.0 qua overrides (#43, merged). Node cục bộ 22.23.2. Required check "checks" đã bật trên `main`. PR #26 (D-096) merged. `L0A` chưa đóng.
31/10/2026: L0A-4 (#38, merged): pg-boss 12.38.0 không đạt (dedupe sau done, cha/con); dùng dự phòng SKIP LOCKED trên `job_queue` DBML, không cần CR DN-4. L0A-6 (#39, merged): Policy + Guard + harness NT-A (smoke 22 cặp; fixture đủ chờ L0A-14). L0A-8 (#40, merged): class-validator + OpenAPI + client sinh, PoC-4 đạt có điều kiện, lỗi kiểm tra 400 theo api §3. L0A-7 (#41, merged): `approval_request` + maker-checker (người lập không duyệt/không từ chối, người quyết khác nhau mỗi bước theo §3.7, D-018; một round chờ mỗi đối tượng là PROPOSAL); NT-D1…D3 đạt. L0A-13 (nhánh `claude/l0a-13-poc-results`, DRAFT): `docs/poc/poc-results-v0.1.md` (kết quả PoC-1…7, CR đề xuất, bàn giao, Q1…Q8) + lệnh build/test trong AGENTS.md Tooling. Chờ người dùng: chấp nhận PoC, PII kế toán/thủ quỹ, AF-024, residency.type, đóng L0A.
30/10/2026: T08-L0A-5 (nhánh `claude/l0a-5-auth`, xếp chồng trên #31): migration `auth_iam` (`user_account`, `role` seed 9 vai, `role_assignment`, `auth_session`, `login_attempt` chỉ-thêm); `apps/api/src/auth` — argon2id (m=19456, t=2, p=1), phiên cookie `__Host-`, guard toàn cục + `@Public`, CSRF double-submit so hash DB + kiểm Origin/Sec-Fetch-Site, `/auth/login|logout|me`; NT-F1…F7 đạt. D-093: lỗi đăng nhập luôn 401 chung (CR api §3/ui-flows ở L0A-13), `role_assignment.valid_to` tính bao gồm. PROPOSAL: HMAC `AUTH_HASH_KEY` cho login_id/IP, rate limit ở L0B. Opus review: 3 Medium + 11 Low đã xử lý (`c3d7b63`).
30/10/2026: T08-L0A-3 (nhánh `claude/l0a-3-platform`, xếp chồng trên PR #28): nền L0 trong `apps/api/src/platform` (`TxRunner`/`TxContext`, `AuditService` che PII, `IdempotencyService` theo AF-023 + bảng `idempotency_key`, `EventBus` đồng bộ, `Clock` giờ Việt Nam, lỗi `application/problem+json`); `deps:check` = dependency-cruiser 18.6.0 + quét bảng chéo module theo TableGroup DBML; NT-J1…J6 và PoC-7 đạt trên PG 17.10.
30/10/2026: T08-L0A-2 (nhánh `claude/l0a-2-db-roles`): migration SQL-first (`node-pg-migrate`), 5 vai DB (`sa_owner`/`sa_app` LOGIN; 3 vai còn lại NOLOGIN đến L0B), `project`/`building` (DN-2), `audit_log` chỉ-thêm (quyền + trigger), Kysely + `kysely-codegen`; NT-E1/E3 và PoC-1 đạt trên PG 17.10; opus + Codex review xong, đã merge (#28).
30/10/2026: T08-L0A-12 (nhánh `claude/l0a-12-ci`, xếp chồng trên PR #22): `.github/workflows/ci.yml` (lint, typecheck, format, build, test với service PG 17.10, migration khi có, `check.ps1`); action ghim SHA.
30/10/2026: T08-L0A-1 (nhánh `claude/l0a-1-skeleton`, Claude làm): khung npm workspaces `apps/api` (NestJS 12.1.3) + `apps/web` (Vite 8 + React 19 + Tailwind 4), Compose PG 17.10 (cổng máy 5433 vì máy có PG ở 5432), `/api/v1/health`, `/api/v1/ready`, log JSON không PII; chờ Codex review. Song song: Codex làm T08-L0A-14 (fixture NT-A).
30/10/2026: hàng việc Codex `docs/handoff/codex/queue-l0a.md` (nhánh `claude/codex-task-queue`): Codex làm làn B + review PR làn A theo một prompt cố định; Claude làm làn A và review PR của Codex.
30/10/2026: TASK-009 DRAFT brief `L0A` (nhánh `claude/task-009-l0a-brief`): 15 task, gói ghim từ registry npm (TS 6.0.3, không 7.x; Node ≥ 22.22.2, máy hiện 22.18.0); chưa cài gói, chưa viết mã.
30/10/2026: PR #18 (kế hoạch TASK-008) đã merge; người dùng duyệt Gate 4 (D-085). D-087: đồng ý Compose (L0A-1) và GitHub Actions (L0A-12). Plan rev.1 (nhánh `claude/plan-rev1`): 80 task (+`L0A-15` nền giao diện, `L0B-11` HTTPS demo, `L0B-12` ASVS, `L0B-13` E2E), NFR → lát, 50/50 UC → lát; 5 FR của CR-001 chưa có UC (tài liệu use case cần cập nhật riêng).
Trước đó: Gate 3 APPROVED (D-084). Còn mở: Codex re-check 5 mục Gate 3, ERD ảnh, AF-019…024/AF-026/P3 chưa rà, PoC ở lát 0, CR-002 chưa duyệt. Lịch sử trước đó: CR-001 áp dụng (D-078), SRS rev.1 = 146 FR.
30/10/2026: TASK-008 DRAFT `docs/plan/implementation-plan-v0.1.md` (nhánh `claude/task-008-plan`): 22 lát (L0A/L0B + S01…S20), 76 task, 7 PoC ở lát 0, 146/146 FR có lát chủ (script); chờ người dùng duyệt Gate 4, chưa viết mã (D-002). Bước tiếp: Gate 4 → TASK-009 cho L0A → T08-L0A-1.
30/10/2026: PR #15, #16 đã merge; người dùng duyệt Gate 3 (D-084) kèm sáu lựa chọn kỹ thuật có điều kiện (PoC ở lát 0, D-080). Ngoại lệ ghi ở `docs/design/gate3-closure-v0.1.md` §7. D-002 vẫn chỉ gỡ cho thiết kế.
30/10/2026: #4, #5 và PR #11–#13 đã merge vào `main` (thứ tự #9→#11→#12→#13). Ma trận FR→thiết kế gộp: `docs/design/fr-design-matrix-v0.1.md`, sinh bằng `scripts/fr_matrix.py` (146/146 FR, 200 endpoint; không endpoint: FR-AUTH-05; không màn hình: FR-AI-04, FR-SIM-01/02). Còn: Codex re-check #5 (UI-RV-01..03) và toàn bộ Gate 3, ERD ảnh, PoC ở lát 0, người dùng "APPROVED Gate 3".
30/10/2026: #4 sequence-detailed (`claude/design-sequence`, DRAFT): `docs/design/sequence-detailed-v0.1.md` + 8 `.puml` ở `docs/design/puml/`; hàng đợi = PROPOSAL tự dựng `SKIP LOCKED` sau `JobQueuePort`; PlantUML NOT RUN (chỉ Java 8). Chờ Codex review; #5 ui-flows chưa làm.
30/10/2026: rev.2 on `claude/task-007-close` (from `claude/instructions-cleanup`, PR #5/#7 not merged yet): fixes Codex rev.1 review REV1-01…05 (DBML Notes, `water_tier_draft`, unit-level money lock, history branch in Policy, read paths); DBML 74 tables parse OK (`@dbml/core` 11.0.0, 7 files); 145 actions; 198 endpoints. #4 still waits for the user.
30/10/2026: #5 `docs/design/ui-flows-v0.1.md` (DRAFT) on `claude/design-ui-flows` (from `main`; #4 sequence-detailed lives on `claude/design-sequence`, PR not merged): role flows, text wireframes, error mapping (api §3), two-step QR scan, offline backfill (NFR-13), PWA; PROPOSAL Vite + vite-plugin-pwa and QR decoder PoC (iOS camera/PWA UNKNOWN); Web Push NOT approved; Open Questions UI-01…15. Codex review (snapshot 6630268) fixed: UI-RV-01 unresolved-outcome + reconcile before backfill, UI-RV-02 re-auth bound to original user, UI-RV-03 RS-23; UI-03 = deny (user decision). Waits for Codex re-check and the user's merge (PR #10); no Gate 3 yet.
30/10/2026: instruction cleanup (`claude/instructions-cleanup`): `CLAUDE.md` imports `AGENTS.md`; constraints live only in `AGENTS.md`; PR description is the handoff. Tooling review: `docs/plan/ai-workflow-tooling-review-v0.1.md` (no tool installed).
Read this first; open the long documents only for the section you need.

## Approved / NOT approved
Single source: `AGENTS.md` § Active constraints (loaded automatically by Claude Code and Codex).
This file tracks progress only; do not copy the constraint list here.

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
- Verify: Web Push and QR scanning on iOS (F-02, F-25); backup/restore drill (RPO 24h / RTO 4h, D-098).
- Python ML Worker: not in MVP; feasibility for A1/A3/OCR assessed in the ADR §1.7.

## Where things are
SRS `docs/requirements/` · analysis `docs/analysis/` · UML `docs/models/puml/` ·
architecture `docs/architecture/` (diagrams AR-01…08 in `diagrams/`, SVG in `docs/diagrams/svg/`) ·
decision log `research/decision-log.md` (use `declog.py`, never hand-edit) · reviews `docs/reviews/`.
