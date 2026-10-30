# Đánh giá workflow đa agent và công cụ (Superpowers, Graphify, ECC, Ponytail) — v0.1

**Trạng thái:** DRAFT — PROPOSAL (Research/Advisory only) · **Ngày kiểm:** 30/10/2026 · Không cài, không sửa cấu hình.
Bổ sung cho [skill-sources-review-v0.1.md](skill-sources-review-v0.1.md) (19/10/2026). README tải về để đọc nằm ở scratchpad, không đưa vào repo.

## 0. Nguồn đã kiểm (FACT, `gh api` + tài liệu chính thức, 30/10/2026)

| Nguồn | Phiên bản / cập nhật | Giấy phép | Quy mô thực tế |
|---|---|---|---|
| `obra/superpowers` | v7.0.1 (21/10/2026), push 29/10 | MIT | 15 skill + hook `session-start`; skill lớn: subagent-driven-development 19,5 KB, brainstorming 13,6 KB, writing-plans 10,3 KB |
| `Graphify-Labs/graphify` | v0.9.97 (27/10/2026), 1.661 issue mở | Apache-2.0 | CLI Python (`graphifyy`), tree-sitter ~40 ngôn ngữ; docs/PDF cần LLM pass; có upsell Graphify Cloud |
| `affaan-m/ECC` | v2.2.3 (01/10/2026), push 30/10 | MIT | 314 skill, 71 agent, 98 command, 23 rule, hooks, Memory Vault, dashboard |
| `DietrichGebert/ponytail` | v5.3.3 (29/10/2026) | MIT | **Một prompt** (SKILL.md 3,5 KB / AGENTS.md 2,7 KB) + 5 lệnh review/audit/debt + statusline "band" + hooks |
| Claude Code memory docs | code.claude.com/docs/en/memory | — | xem §1 |
| Codex AGENTS.md docs | learn.chatgpt.com/docs/agent-configuration/agents-md | — | xem §1 |

Số liệu benchmark trong README (Ponytail "-45% tokens", Graphify "cut 80%") là **SOURCE CLAIM** do tác giả tự đo, chưa kiểm độc lập.

## 1. CLAUDE.md phân cấp

**Cơ chế (FACT, docs chính thức):**
- *Nạp ngay khi khởi động:* `CLAUDE.md`/`CLAUDE.local.md` ở cwd và mọi thư mục cha; `.claude/rules/*.md` **không** có `paths:`; file `@import` (đệ quy tối đa 4 bước); auto memory (200 dòng / 25 KB đầu của MEMORY.md).
- *Nạp khi truy cập:* `CLAUDE.md` ở thư mục con — nạp khi Claude đọc/ghi/sửa một file trong thư mục đó; `.claude/rules/*.md` có `paths:` — nạp khi làm việc với file khớp glob.
- Các file **ghép nối**, không ghi đè; mâu thuẫn thì Claude "có thể chọn tùy ý". Docs khuyên < 200 dòng/file. CLAUDE.md là *ngữ cảnh*, không phải cưỡng chế — muốn chặn thật phải dùng hook (PreToolUse).
- **AGENTS.md:** Claude Code chỉ tự đọc AGENTS.md khi **không có** CLAUDE.md; nếu có CLAUDE.md thì phải `@AGENTS.md` để nạp.
- **Codex:** đọc `AGENTS.override.md`/`AGENTS.md` từ git root **xuống tới cwd, một lần lúc khởi động** (không nạp lười theo file như Claude); giới hạn gộp 32 KiB; **không đọc CLAUDE.md** trừ khi thêm vào `project_doc_fallback_filenames`.

**Phát hiện thực tế trong repo (FACT):**
1. `CLAUDE.md` **không import** `AGENTS.md`. Phiên Claude chính vì vậy **không được nạp** các hard rule chỉ nằm ở AGENTS.md: D-022 (không PII ra AI ngoài), cấm Redis/Kafka/K8s, không commit `research/orginal/`, quy tắc chỉ ghi decision-log qua `declog.py`, quy ước commit/branch, cross-review. Chỉ subagent mới được dặn đọc AGENTS.md. Đây là lỗ hổng lớn nhất, sửa bằng 1 dòng.
2. Ngược lại, Codex chỉ thấy CLAUDE.md nếu tự mở theo lời dặn "Read CLAUDE.md too" — không chắc chắn.
3. Trùng lặp: danh sách "NOT approved" có ở **ba** nơi (CLAUDE.md, AGENTS.md, STATE.md); dòng trạng thái ("Phase: Discovery…", "Current state 19/10/2026") đã cũ → rủi ro lệch.
4. Chưa có code → chưa có thư mục backend/frontend để đặt file con.

**Đề xuất (PROPOSAL):**
- **Chưa phân cấp bây giờ.** Làm phẳng lại 2 file gốc:
  - `AGENTS.md` = **nguồn chung duy nhất** cho mọi agent (hard rules, stack, read order, git/PR, lệnh kiểm). Codex đọc tự nhiên.
  - `CLAUDE.md` = dòng `@AGENTS.md` + phần **chỉ của Claude** (routing project agents, skill, chính sách sơ đồ/PlantUML, Grill-me). Bỏ phần trùng.
  - Danh sách ràng buộc đang hiệu lực chỉ ở `AGENTS.md` (được cả hai agent tự nạp); tiến độ chỉ ở `docs/plan/STATE.md`. Không chép giữa các file.
  - Mục tiêu: hai file gộp < ~200 dòng.
- **Khi Lát 0 tạo `apps/api`, `apps/web`:** thêm `apps/api/AGENTS.md`, `apps/web/AGENTS.md` (quy ước riêng ngắn, < 60 dòng) và `apps/*/CLAUDE.md` chứa đúng `@AGENTS.md`. Vì Codex chỉ nạp file con khi cwd nằm trong đó, root AGENTS.md ghi 1 dòng: "trước khi sửa `apps/api/**` đọc `apps/api/AGENTS.md`".
- **Không** làm CLAUDE.md theo từng module NestJS: ràng buộc module đặt trong **slice brief** (TASK-009) và **trong code** (test, lint ranh giới module, CI).
- Phân tầng nội dung: luôn cần → AGENTS.md; quy trình nhiều bước → skill (đã có decision-log-keeper, doc-trace-lint); chi tiết dài → tài liệu tham chiếu, trỏ bằng đường dẫn; quy tắc *phải* đúng → máy kiểm.
- **Đảm bảo agent khác tuân thủ:** đừng dựa vào prose. Lớp cưỡng chế trung lập với agent là **git hooks + `scripts/check.ps1` + CI + test** (đã có hooks/check, thiếu CI). Hook riêng Claude chỉ dùng cho việc chặn đọc/ghi nhạy cảm (đã có `ask` cho `research/orginal`).

## 2. Shared context và structured handoff

**Hiện trạng (FACT):** đã giải quyết khoảng 70%: STATE.md (trạng thái ngắn), decision-log D-/A- qua `declog.py` (decision state), checkpoint cuối file, handoff-task-00x.md, review files có ghi SHA, PR template, quy tắc một owner/file + worktree, slice brief đã lên kế hoạch ở TASK-009.
**Thiếu:** (a) không ghi *phương án đã thử và vì sao bỏ*; (b) ràng buộc hiệu lực rải ở 3 file; (c) handoff không có khuôn cố định; (d) không có kiểm "thay đổi ràng buộc" lúc đóng task.

**Phân loại trạng thái → nơi lưu (PROPOSAL, không thêm kho mới):**

| Trạng thái | Nơi lưu duy nhất | Git kiểm được |
|---|---|---|
| Artifact | file + commit | có |
| Task | STATE.md (dòng Next) + PR mở | có |
| Decision | `research/decision-log.md` (qua declog) | có |
| Active constraints | `AGENTS.md` § Active constraints (chỉ ID + 1 dòng) — *sửa 30/10/2026: không đặt ở STATE.md vì STATE.md không được agent nào tự nạp* | có |
| Attempt / failure | mục "Đã thử – bỏ" trong PR description (hoặc handoff file nếu task kéo dài nhiều phiên) | có |
| Session context | không lưu (tạm thời); auto memory của Claude chỉ cho sở thích cá nhân | — |

**Handoff protocol tối giản:** mở rộng `.github/pull_request_template.md` thêm 5 mục: *Intent (TASK/FR)* · *Đã thử – bỏ (lý do)* · *Constraint delta: none | D-xxx…* · *Validation: PASS/FAIL/NOT RUN + lệnh* · *Next / câu hỏi mở*. PR là handoff — không cần thư mục `handoff/` cho task một phiên. Task nhiều phiên chưa có PR mới dùng `docs/plan/handoff-<task>.md` theo cùng khuôn.
- **Constraint delta bắt buộc nhưng rẻ:** một dòng "none" là đủ trong đa số task. Nếu khác "none" thì phải có D-xxx (declog) và cập nhật STATE.md trong cùng PR. Có thể thêm vào `check.ps1` một kiểm: STATE.md đổi mục ràng buộc mà decision-log không đổi → FAIL.
- **Xung đột hai agent:** giữ quy tắc một owner/file + worktree; STATE.md và decision-log **chỉ được sửa ở PR của phiên tích hợp** (người dùng hoặc agent được giao), không sửa song song. Ràng buộc mâu thuẫn → agent dừng, ghi "Needs the user", không tự chọn; decision-log là trọng tài.
- **Tự động hóa:** dùng git hook/check/CI (cả hai agent đều chịu). **Không** viết Stop hook/skill handoff riêng cho Claude lúc này (Codex không thấy, tăng bảo trì). Cân nhắc một lệnh nhỏ sinh khung PR sau Lát 0 nếu thấy hay quên.

## 3. Superpowers

- **Có gì:** brainstorming → worktree → writing-plans (task 2–5 phút, kèm code đầy đủ) → subagent-driven-development (mỗi task một subagent + 2 lượt review) → TDD (xóa code viết trước test) → code review → finishing-branch; cùng systematic-debugging, verification-before-completion. Hook `session-start` ép "Mandatory workflows, not suggestions".
- **So với quy trình hiện tại:** brainstorming/spec trùng với BA→SRS→Architecture→API (đã có Gate 1–2); writing-plans chia nhỏ hơn và kèm code ngay trong plan — xung đột với TASK-008 lát dọc + DoD theo FR; finishing-branch đề xuất merge/discard — xung đột "người dùng merge"; quy ước worktree/branch riêng. Brainstorming tải logo từ website tác giả (telemetry mặc định).
- **Token:** cao — skill tự kích hoạt mỗi task, subagent-per-task nhân số lượt gọi và review.
- **Kết luận:** **không cài toàn bộ, không làm lại plan.** Chỉ mượn ý (MIT): kỷ luật TDD red-green cho logic có nhánh/tiền/quyền, systematic-debugging 4 bước, "verification before completion" (đã có tương đương ở skill-router §7). Viết lại ngắn bằng lời của dự án vào AGENTS.md mục conventions khi làm Lát 0.

## 4. Graphify

- **Hoạt động:** tree-sitter AST (~40 ngôn ngữ, local, không LLM) cho code → `calls/imports/inherits`; docs/PDF/ảnh cần **LLM pass** (dùng model của assistant hoặc API key); xuất `graph.json`, `graph.html`, `GRAPH_REPORT.md`; có query/path/explain.
- **Bây giờ:** repo gần như toàn Markdown/DBML/PlantUML/JSON → phần miễn phí (code) không có gì để map; phần docs tốn token và trùng với hệ ID + `trace_lint.py` đã là một đồ thị truy vết xác định.
- **So với rg/LSP:** khi code còn nhỏ, `rg` + ranh giới module NestJS + công cụ kiểm phụ thuộc trong CI (vd. dependency-cruiser — PROPOSAL) cho impact analysis xác định, rẻ hơn. Graphify thêm chi phí index, phải tái tạo sau mỗi thay đổi, v0.9.x thay đổi nhanh.
- **Kết luận:** **Adopt Later — có điều kiện:** cân nhắc lại khi code > ~30k LOC hoặc khi thấy agent tốn nhiều lượt khám phá/hiểu sai phụ thuộc chéo module. Chỉ dùng phần AST local, `graphify-out/` cho vào `.gitignore`.

## 5. ECC

- **Có gì:** 314 skill, 71 agent, 98 command, 23 rule, hook runtime, Memory Vault (`.ecc/memory/`, có handoff giữa harness), dashboard, gợi ý token settings. Có profile `minimal`/`--no-hooks`.
- **Đã có sẵn ở Claude Code / dự án:** subagent với model/effort riêng (đã cấu hình 3 agent), skill, hooks, auto memory, `/compact`, `/context`, worktree, `/code-review`, `/security-review`, check.ps1.
- **Xung đột:** Memory Vault = kho ngữ cảnh thứ tư (đã bác ở review 19/10); hook runtime đè/chồng hook; hàng trăm mô tả skill làm tăng context và gây kích hoạt nhầm; trùng trách nhiệm với Superpowers (TDD, planning, review, verification) → hai bộ cùng trigger một việc.
- **Kết luận:** **Reject cài đặt** (giữ kết luận 19/10/2026). Chỉ đọc tham khảo từng file khi gặp nhu cầu cụ thể, không cài.

## 6. Ponytail

- **Thực chất (FACT):** **không phải orchestration.** Là một prompt "lazy senior dev": thang ưu tiên trước khi viết code (có cần không → đã có trong repo → stdlib → tính năng nền tảng → dependency sẵn có → …), không bao giờ cắt validation/bảo mật/a11y, logic rủi ro phải có test nhỏ, mỗi câu trả lời kết bằng điều chưa kiểm. Kèm `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt` (gom comment `shortcut:`), statusline chi phí.
- **Không có** (đã kiểm README, danh sách skill/hooks): chia task, điều phối agent, chạy song song, workflow automation, session handoff.
- **Rủi ro:** hooks nạp prompt mỗi phiên (Codex phải trust 2 hook); `band import` đọc toàn bộ lịch sử phiên (lưu local); prompt chèn vào mọi phiên dù đang làm tài liệu.
- **Kết luận:** **Reject như công cụ điều phối.** Nguyên tắc của nó trùng tinh thần dự án (YAGNI, không overengineering) → **Optional:** tự viết 5–8 dòng tương đương vào AGENTS.md mục coding conventions ở Lát 0, không cài plugin.

## 7. Tổng hợp

### B. Bảng so sánh

| Tiêu chí | Native Claude Code + Git/Codex | Superpowers | Graphify | ECC | Ponytail |
|---|---|---|---|---|---|
| Giải quyết | Instructions, subagent, worktree, hook, PR | Quy trình plan/TDD/review | Bản đồ code | Đủ thứ: rule/skill/memory/hook | Tối giản code + review |
| Phù hợp giai đoạn hiện tại | Cao | Thấp (đã qua spec/plan) | Thấp (chưa có code) | Thấp | Thấp (chưa code) |
| Lợi ích thực | Cao, đã dùng | Trung bình (vài skill) | Thấp → TB khi code lớn | Thấp | TB (nguyên tắc) |
| Chi phí token | Thấp | Cao | TB (index + LLM docs) | Cao | Thấp–TB (prompt mỗi phiên) |
| Độ phức tạp/bảo trì | Thấp | TB–cao | TB | Cao | Thấp |
| Nguy cơ xung đột | — | Cao (plan, merge, worktree) | Thấp | Cao (memory, hooks, trigger) | Thấp |
| Đa agent Claude+Codex | Tốt qua AGENTS.md + Git | Có plugin cả hai | Có | Có | Có |
| Ưu tiên | **1** | 3 | 4 | 5 | 4 |

### C. Quyết định đề xuất

| Nhóm | Mục | Lý do · điều kiện · tác động |
|---|---|---|
| **Adopt Now** | Native Claude Code + Codex + Git/PR/worktree (giữ nguyên) | Đã đủ cho nhóm 2 người; không thêm phụ thuộc |
| **Adopt Now** | Sửa instruction: `@AGENTS.md` trong CLAUDE.md, khử trùng, ràng buộc chỉ ở STATE.md | Vá lỗ hổng hard rule không được nạp; giảm context; ~30 phút |
| **Adopt Now** | Thêm 5 mục handoff vào PR template | Ghi được "đã thử – bỏ" và constraint delta, kiểm bằng Git |
| **Adopt Later** | CI GitHub Actions tối thiểu + kiểm constraint delta trong `check.ps1` | Khi người dùng cho phép pipeline (Lát 0) |
| **Adopt Later** | AGENTS.md con ở `apps/api`, `apps/web` | Khi Lát 0 tạo thư mục |
| **Adopt Later** | Graphify (chỉ AST local) | Code > ~30k LOC hoặc có dấu hiệu agent khám phá tốn kém |
| **Optional** | Mượn ý Superpowers (TDD, systematic-debugging) và Ponytail (thang "reuse trước") viết thành vài dòng conventions | Ở Lát 0; không cài plugin |
| **Reject** | Cài Superpowers toàn bộ, ECC, Ponytail plugin, bất kỳ orchestration framework | Trùng chức năng, tăng token, xung đột quy trình đã duyệt |

### D. Implementation readiness

**Bắt buộc trước khi code:**
1. **Phạm vi MVP được duyệt** (hiện NOT approved) — không có thì không lập được TASK-008.
2. **Đóng Gate 3:** xử lý finding audit còn mở (P1 trước), SR-10…SR-14; api-contract/data-model/security từ DRAFT → duyệt. PROPOSAL: xuất API contract thành **OpenAPI** để cả hai agent và test dùng chung một hợp đồng máy kiểm được.
3. **TASK-008 Implementation Plan (Gate 4):** lát dọc, phụ thuộc, DoD + AC theo FR/SC (đã có khung ở workflow doc — không cần làm lại bằng framework khác).
4. **Brief Lát 0 + coding conventions:** cấu trúc repo, TS strict, ESLint/Prettier, ranh giới module NestJS, định dạng lỗi, validation DTO, migration, seed tổng hợp.
5. **Test strategy:** unit cho logic; integration với PostgreSQL thật (Compose); ca phủ định phân quyền bắt buộc cho mỗi endpoint; contract test từ OpenAPI.
6. **CI tối thiểu:** lint, typecheck, test, `check.ps1`, secret scan; bật required status checks + PR cho `main`.
7. **Instruction/handoff fix** ở mục C (Adopt Now).

**Tối ưu làm sau:** Graphify, CD/deploy pipeline, ngưỡng coverage, statusline chi phí, lệnh sinh khung handoff, skill `design-security-review`.

## Checkpoint

- **Xong:** kiểm 4 repo (README, cấu trúc, phiên bản) và tài liệu chính thức cơ chế CLAUDE.md/AGENTS.md; đối chiếu workflow hiện có.
- **Quyết định:** USER DECISION 30/10/2026: làm 3 mục Adopt Now. Đã làm trên nhánh `claude/instructions-cleanup`:
  CLAUDE.md `@AGENTS.md` + chỉ giữ phần riêng Claude; AGENTS.md có § Active constraints (nguồn duy nhất),
  § Decisions and evidence, chính sách sơ đồ, quy tắc handoff = PR; STATE.md trỏ về AGENTS.md; PR template thêm
  Tried and dropped / Constraint delta / Validation / Next. Các mục khác vẫn là PROPOSAL; không cài công cụ.
- **Câu hỏi mở:** thời điểm duyệt phạm vi MVP; CI và kiểm constraint delta trong `check.ps1` (Adopt Later).
- **Bước tiếp:** người dùng review PR; mở phiên Claude mới để kiểm `@AGENTS.md` được nạp (`/memory`).
