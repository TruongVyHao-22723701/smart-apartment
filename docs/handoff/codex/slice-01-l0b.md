# Slice 01 — `L0B`: hoàn thiện nền theo nhu cầu lát sau

**Trạng thái:** APPROVED 31/10/2026 (D-101): người dùng duyệt brief và mặc định Q1–Q12 ở mục 9.
D-002 được gỡ cho `T08-L0B-1…9, 11, 12, 13`; mỗi task bắt đầu khi đủ phụ thuộc (đóng `L0A` trước). `L0B-10` vẫn bị chặn.
Gói ở mục 4.1 được cài khi tới task tương ứng; quyền tự merge D-092 chỉ áp cho `L0A`.
**Căn cứ:**
- `docs/plan/implementation-plan-v0.1.md` (Gate 4 APPROVED, D-085): §5.2 (`L0B-a…m`), §5.3 (PoC-5, PoC-6), §7 (bảng task `T08-L0B-1…13`), §8.2–§8.4, §10.
- Mẫu brief đã duyệt: `docs/handoff/codex/slice-00-l0a.md` (D-089). Quy ước ở §3 của brief đó giữ nguyên, brief này chỉ ghi phần khác.
- `docs/poc/poc-results-v0.1.md` § Bàn giao cho lát sau (D-097).
- `AGENTS.md` § Active constraints.

**Người đọc:** agent implement và người review, cùng Thành viên A/B (D-090: A = Trương Vỹ Hào, B = Nguyễn Nhật Minh Quang).
Agent chỉ đọc những tài liệu nêu trong brief, không cần đọc `research/`.

## 1. Mục tiêu lát

`L0B` không chặn lát nghiệp vụ đầu tiên. Mỗi task làm **đúng lúc** lát sau cần (plan §5.2, cột "Cần trước"):
- quản trị tài khoản, lập lịch, giới hạn tốc độ, retention, sao lưu/khôi phục;
- Kill Switch và cờ AI (đợt 3);
- PWA, khung nhập bù ngoại tuyến, HTTPS demo, PoC-6 giải mã QR;
- kiểm lệch OpenAPI, rà ASVS, E2E trình duyệt;
- phát hành (`L0B-10`, có cổng riêng).

| Phạm vi | Có trong `L0B` | Không có (ở lát khác) |
|---|---|---|
| Yêu cầu chính | FR-AUTH-07, FR-AUD-06 (khung + loại dữ liệu đã có bảng), FR-AI-16; NFR-03 (giới hạn tốc độ, TLS, ASVS), NFR-12 (sao lưu), NFR-13 (khung ngoại tuyến) | Màn hình nhập bù GD-06 (`S14-4`), XS-03 (`S10-2`); handler retention cho `gate_scan_log` (`S14`); AI Gateway (`S16-1`) |
| Bảng mới | `ai_control_event` (`L0B-6`). Đúng tên/cột theo DBML | Bảng của RES, CFG, MTR, FEE, PAY, QR… |
| Phát hành | `L0B-10` chỉ khi người dùng đồng ý Dockerfile/pipeline riêng | — |

## 2. Tài liệu cần đọc (chỉ các mục nêu)

| Tài liệu | Mục | Dùng cho task |
|---|---|---|
| `docs/architecture/architecture-decision-v0.1.md` | §6; ADR-P09, P11, P12, P13, P15 | L0B-3, -4, -6, -10, -11 |
| `docs/design/security-design-v0.1.md` | §5.2 (action QT), §6, §8, §10, §11, §13, §14.2 (NT-G, NT-H5, NT-I), §15 | L0B-1, -3, -6, -12 |
| `docs/design/permission-matrix.json` | `account.manage`, `role.assign`, `config.system`, `ai.control.*` (chỉ đọc) | L0B-1, -5, -6 |
| `docs/design/api-contract-v0.1.md` | §3, §7, §8.1, §8.12 (`/retention/run`), §8.13, §8.17, §9.7, §10.2 | L0B-1, -3, -5, -6, -9 |
| `docs/design/data-model-v0.1.md` | §6 (SEQ-F5, `dedupe_key`), §7 (`sa_retention`, `sa_backup`), §10 | L0B-2, -4, -5 |
| `docs/design/sequence-detailed-v0.1.md` | §3 (hàng đợi, cron) | L0B-2, -5 |
| `docs/design/dbml/smart-apartment.dbml` | `ai_control_event`, `file_object`, `job_queue` | L0B-5, -6 |
| `docs/design/ui-flows-v0.1.md` | §4.9 (QT-01/02, QT-06, QT-09), §5, §6.11, §8, §9, §10.2 | L0B-1, -6, -7, -8 |
| `docs/analysis/success-criteria-v0.1.md` | §3 (DEMO-01) | L0B-13 |
| `docs/poc/poc-results-v0.1.md` | PoC-5, PoC-6; § Bàn giao cho lát sau | L0B-1, -3, -7, -8, -10, -11 |

## 3. Quy ước

Giữ nguyên `slice-00-l0a.md` §3 (cấu trúc repo, lệnh, nhánh, commit, PR, review). Phần thêm cho `L0B` (PROPOSAL):

| Đường dẫn mới | Nội dung | Chủ |
|---|---|---|
| `apps/api/src/auth/admin/**` | endpoint quản trị tài khoản/vai trò (`L0B-1`) | B làm, A review (plan §8.4) |
| `apps/api/src/platform/ratelimit/**` | giới hạn tốc độ (`L0B-3`) | A |
| `apps/api/src/platform/retention/**` | khung retention + `POST /retention/run` (`L0B-5`) | A |
| `apps/api/src/modules/ai/control/**` | Kill Switch, cờ AI (`L0B-6`) | A |
| `apps/web/src/features/admin/**` | QT-01, QT-02, QT-06, QT-09 | B |
| `apps/web/public/manifest.webmanifest`, `apps/web/src/pwa/**` | PWA, service worker, băng ngoại tuyến (`L0B-7`) | B |
| `ops/backup/**` | script sao lưu/khôi phục (`L0B-4`) | B |
| `ops/https/**`, profile `demo` trong `compose.yaml` | HTTPS demo (`L0B-11`) | B |
| `e2e/**` | Playwright + kịch bản DEMO-01 (`L0B-13`) | B |
| `scripts/openapi_drift.*` | kiểm lệch OpenAPI (`L0B-9`) | B |

- Nhánh: `codex/l0b-<n>-<chủ-đề>` hoặc `claude/l0b-<n>-<chủ-đề>`; review ở `docs/reviews/<người-review>-l0b-<n>.md`.
- Tệp nóng (plan §8.4): khởi động `apps/api` (`L0B-3`, `L0B-12`) một PR tại một thời điểm; chuỗi migration do A giữ (`L0B-6`, và migration bật `LOGIN` cho `sa_retention`/`sa_backup`); `compose.yaml` chỉ một PR tại một thời điểm (`L0B-4`, `L0B-11`).
- Thời gian luôn lấy từ `Clock`; vai DB mới chỉ dùng mật khẩu từ biến môi trường, không commit.

## 4. Gói và công cụ mới (mục 4.1 đã duyệt, D-101)

**Nguyên tắc:** tự viết khi gọn và đủ an toàn; chỉ xin gói khi tự viết tốn nhiều hoặc rủi ro hơn.
Quy tắc ghim giữ như `L0A` (bản chính xác, lockfile, phát hành ≥ 14 ngày trước ngày duyệt). Nếu duyệt ngày 31/10/2026 thì mốc là ≤ 17/10/2026.
Nguồn: FACT tra registry npm, GitHub API và Docker Hub ngày 31/10/2026.

### 4.1. Xin cài

| Gói / công cụ | Bản ghim | Ngày | Giấy phép | Dùng cho | Task | Ghi chú |
|---|---|---|---|---|---|---|
| `@playwright/test` (dev, gốc repo) | 1.64.1 (kéo `playwright` / `playwright-core` 1.64.1) | 14/10/2026 | Apache-2.0 | E2E trình duyệt, DEMO-01 tự động | L0B-13 | `engines.node` ≥ 20. Trình duyệt tải riêng (`npx playwright install --with-deps chromium`) từ máy chủ tải của Playwright: **chỉ Chromium** trong CI. Đã nêu ở brief `L0A` §4.5 |
| `zxing-wasm` (`apps/web`) | **3.1.5** (không dùng 3.1.6 phát hành 19/10/2026, chưa đủ 14 ngày) | 06/10/2026 | MIT | giải mã QR khi không có `BarcodeDetector` | L0B-8 (PoC-6) | ~3,7 MB (có `.wasm`). FACT (README): mặc định tải `.wasm` từ CDN jsDelivr ⇒ **bắt buộc tự phục vụ** tệp `.wasm` từ bản build (cấu hình `locateFile`), không gọi CDN (CSP, D-022). Phụ thuộc: `type-fest`, `@types/emscripten` |
| Image `caddy:2.11.7-alpine` (ngoài npm) | 2.11.7, ghim digest khi cài | 03/10/2026 | Apache-2.0 | reverse proxy TLS `tls internal` cho demo HTTPS | L0B-11 | Chỉ trong profile Compose `demo`; khớp ADR-P09 ("reverse proxy TLS"). Không phải Dockerfile. Cần cài chứng chỉ gốc cục bộ của Caddy lên điện thoại thử |

### 4.2. Không xin (tự viết, không cần gói)

| Nhu cầu | Cách làm đề xuất | Phương án gói (không xin) | Lý do không dùng gói |
|---|---|---|---|
| Giới hạn tốc độ (`L0B-3`) | bộ đếm cửa sổ trượt trong tiến trình sau giao diện `RateLimitStore` (ADR-P13: kho đếm trừu tượng); guard NestJS theo lớp endpoint | `@nestjs/throttler` 6.7.1 (24/09/2026, MIT, peer Nest ^12) | cần khóa theo IP + tài khoản/bảo vệ/cổng và phản hồi đúng api §3; tự viết ~150 dòng, test dễ |
| Service worker + manifest (`L0B-7`) | `manifest.webmanifest` tĩnh; SW viết tay chỉ cache vỏ ứng dụng; danh sách tệp lấy từ `build.manifest` của Vite qua một hook nhỏ trong `vite.config` | `vite-plugin-pwa` 2.0.0 (03/10/2026, MIT) | kéo `workbox-build` 7.4.1 có 37 phụ thuộc trực tiếp (Babel, Rollup…), nặng so với nhu cầu "chỉ cache vỏ, không cache `/api/*`". Đây là **dự phòng đã ghi** ở plan §5.3 PoC-5 nhưng lệch hướng gate3-closure §3 ⇒ cần người dùng chọn (Q4) |
| Lập lịch (`L0B-2`) | lịch trong mã + `cron-slot.ts` đã có từ `L0A-4`; `dedupe_key = cron:<kind>:<slot>` (SEQ-F5) | `@nestjs/schedule` 12.0.2 (+ `cron` 4.4.0) | không cần biểu thức cron; sequence §3 chỉ bù slot gần nhất |
| Sao lưu (`L0B-4`) | `pg_dump`/`pg_restore` có sẵn trong image `postgres:17`; `sha256` bằng `node:crypto` | — | — |
| Quét phụ thuộc (`L0B-12`) | `npm audit` có sẵn trong npm | — | — |
| Kiểm lệch OpenAPI (`L0B-9`) | script Node/Python đọc `openapi.json` và bảng api §8 | — | — |
| Giải mã QR khi có hỗ trợ | `BarcodeDetector` của trình duyệt | — | Safari iOS: "Disabled by default" là SOURCE CLAIM, kiểm ở PoC-6 |

### 4.3. Không xin, loại

| Công cụ | Lý do |
|---|---|
| `mkcert` | bản cuối v1.4.4 ngày 26/04/2022 (FACT, GitHub): không còn phát hành; phải cài lên máy dev |
| Đường hầm công khai (cloudflared, ngrok…) | đưa demo ra Internet qua bên thứ ba, có thể cần tài khoản; không cần vì demo chạy trong mạng LAN |
| Redis, kho đếm dùng chung | cấm ở MVP (`AGENTS.md`); ADR-P13 một bản sao |

## 5. Thứ tự và làn

### 5.1. Phụ thuộc (đã đối chiếu plan §5.2, §7, §8.2)

| Task | Phụ thuộc theo plan §7 | Cần trước (plan §5.2 / §7) | Chặng plan §8.2 | Làn |
|---|---|---|---|---|
| L0B-1 | `L0A` | nghiệm thu `S01` | E1 | B |
| L0B-2 | `L0A` | `S01-3`, `S04-3`, `S07-3`, `S09-2`, `S11-2` | E1 (đầu đường găng) | A |
| L0B-3 | `L0A` | `S14-3` | E6 | A |
| L0B-4 | `L0A` | `S13-3` | E6 | B |
| L0B-5 | `L0B-2` | `S13-3`, `S14` | E6 | A |
| L0B-6 | `L0A` | `S16-1` | E8 (đợt 3) | A |
| L0B-7 | `L0A-10`, `L0B-11` | `S10-2`, `S14-4` | E3 | B |
| L0B-8 | `L0B-7` | `S14-3`, `S15` | E5 | B |
| L0B-9 | các lát đợt 1 | `S13-3` | E6 | B |
| L0B-10 | `L0B-4`, đồng ý người dùng | `S13-3` | E6 (nếu được đồng ý) | A |
| L0B-11 | `L0A`, đồng ý công cụ | `L0B-7`, `L0B-8` | E1 | B |
| L0B-12 | các lát đợt 1 | `S13-3` | E6 | A |
| L0B-13 | `L0A-15`, đồng ý gói | `S13-3` | E2 | B |

### 5.2. Sơ đồ làn

```mermaid
flowchart LR
  L0A([Đóng L0A]) --> B2[L0B-2 lập lịch]
  L0A --> B1[L0B-1 quản trị TK]
  L0A --> B11[L0B-11 HTTPS demo]
  L0A --> B3[L0B-3 rate limit]
  L0A --> B4[L0B-4 sao lưu]
  L0A --> B6[L0B-6 Kill Switch]
  B2 --> B5[L0B-5 retention]
  B11 --> B7[L0B-7 PWA]
  A10[L0A-10] --> B7
  B7 --> B8[L0B-8 PoC-6 QR]
  A15[L0A-15] --> B13[L0B-13 E2E]
  W1([Các lát đợt 1]) --> B9[L0B-9 kiểm lệch OpenAPI]
  W1 --> B12[L0B-12 ASVS]
  B4 --> B10[L0B-10 phát hành, có cổng]
  B2 --> S013[S01-3]
  B3 --> S143[S14-3]
  B8 --> S143
  B6 --> S161[S16-1]
```

**Theo làn (đề xuất, mỗi người ≤ 1 task đang làm; toàn dự án ≤ 2 worktree implement, plan §8.4):**

| Chặng | Làn A | Làn B |
|---|---|---|
| E1 | `L0B-2` → lát `S01` | `L0B-11` → `L0B-1` (xen `S02`, `S04-1`) |
| E2 | `S05` | `L0B-13` phần 1 (công cụ + kịch bản đăng nhập/shell) |
| E3 | `S06` | `L0B-7` |
| E4–E5 | `S12`, `S08` | `L0B-8` (người chạy trên thiết bị), `L0B-13` phần 2 (DEMO-01 khi `S07-3` merge) |
| E6 | `L0B-3`, `L0B-5`, `L0B-12`, `L0B-10` (nếu được đồng ý) | `L0B-4`, `L0B-9` |
| E8 | `L0B-6` | — |

### 5.3. Đối chiếu gợi ý ban đầu với plan

| Gợi ý | Kết luận | Đề xuất |
|---|---|---|
| Ngay sau `L0A`: `L0B-1, 2, 3, 4, 6, 11` | **Đúng về phụ thuộc** (cả sáu chỉ cần `L0A`), nhưng không làm cùng lúc được: giới hạn WIP chỉ cho 2 task song song | Thứ tự trên theo chặng plan §8.2. `L0B-2` đi trước vì nằm trên đường găng (`S01-3`) |
| `L0B-6` ngay sau `L0A` | **Lệch chặng:** plan đặt ở E8 (đợt 3, D-079 làm đợt 1 trước); làm sớm chiếm làn A trên đường găng | Giữ E8. Chỉ làm sớm khi làn A rảnh và người dùng đồng ý (Q9) |
| `L0B-3`, `L0B-4` ngay sau `L0A` | Được, nhưng plan đặt ở E6; cần trước `S14-3` / `S13-3` | Làm khi làn rảnh; `L0B-3` không chạy song song PR khác đụng khởi động `apps/api` |
| `L0B-5` sau `L0B-2` | **Đúng.** Lưu ý: FR-AUD-06 nhắm `gate_scan_log` (`S14`) và ảnh đồng hồ (`file_object` của `S05`); thời hạn lưu ở `config_value` (`S02`) | Làm ở E6 như plan; trước `S02` đọc thời hạn từ cấu hình môi trường |
| `L0B-7` sau `L0A-10` và `L0B-11`; `L0B-8` sau `L0B-7` | **Đúng**, khớp plan §5.2 (`L0B-k` cần trước `L0B-g`, `L0B-h`) | Giữ |
| `L0B-9`, `L0B-12` sau các lát đợt 1 | **Đúng** | Giữ |
| `L0B-13` sau `L0A-15` | **Đúng về phụ thuộc**, nhưng DEMO-01 đầu-cuối chỉ chạy được khi `S07-3` merge (E4) | Tách hai PR trong cùng task (Q8): phần 1 ở E2, phần 2 trước `S13-3` |

## 6. Từng task

Mọi task phải đạt điều kiện chung ở mục 7 và cổng merge ở plan §10.1.
**Lệnh kiểm tra chung:** `npm ci`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm test`, `npm run deps:check`, `npm run test:authz`,
`npm run openapi:check`, `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`. Task có migration chạy thêm `npm run db:migrate` và `npm run db:types:check`.
Cột "opus": theo plan §7 (`+ opus`); dòng ghi "đề xuất" là thêm của brief này.

### T08-L0B-1 — Quản trị tài khoản, vai trò, phạm vi (làn B, A review)

| | |
|---|---|
| Mục tiêu | Endpoint api §8.1: `GET/POST /accounts`, `PATCH /accounts/{id}` (khóa/mở khóa, đặt lại mật khẩu buộc đổi lần đầu), `GET/POST /accounts/{id}/roles`, `DELETE /accounts/{id}/roles/{rid}` (đặt `valid_to`); màn hình QT-01, QT-02 (ui-flows §4.9). Mở rộng trên lõi, **không sửa lõi Policy/Guard** |
| Được sửa | `apps/api/src/auth/admin/**`, `apps/web/src/features/admin/**` (QT-01/02), hàng fixture NT-A cho action mới nếu thiếu, script `api:client` sinh lại |
| Nghiệm thu | FR-AUTH-07 (AC SRS); NT-I1, NT-I2; NT-A cho `account.manage`, `role.assign`; đổi vai trò/khóa tài khoản thu hồi phiên đang mở; audit đổi vai trò không chứa PII; AUTH-RV-01 (test biên phiên tạo cùng thời điểm `password_changed_at`) |
| Lệnh | lệnh chung; test tích hợp trên PG thật |
| opus | Plan: không (A review người). **Đề xuất: có**, vì đây là điểm leo thang quyền (SYSADMIN tự gán, gán ngoài phạm vi tòa) |
| Dừng và hỏi | Cần quy trình email đặt lại mật khẩu (SEC-02); cần đổi lõi Policy |

### T08-L0B-2 — Lập lịch theo slot (làn A)

| | |
|---|---|
| Mục tiêu | Bộ lập lịch trên `JobQueuePort`: đăng ký lịch trong mã (kind, chu kỳ theo giờ Việt Nam), mỗi tick enqueue `dedupe_key = cron:<kind>:<slot>`; máy ngừng thì chỉ bù slot gần nhất (sequence §3); khởi động worker và scheduler trong `main.ts` (bàn giao từ L0A: `JobWorker` chưa khởi động) |
| Được sửa | `apps/api/src/platform/jobs/**`, `main.ts` (chỉ phần khởi động worker/scheduler) |
| Nghiệm thu | SEQ-F5: hai tiến trình cùng tick ⇒ một job; chạy lại slot đã `done` ⇒ không enqueue; giả lập `Clock` qua 00:00 Asia/Ho_Chi_Minh ⇒ đúng slot ngày; dừng 3 slot rồi chạy ⇒ chỉ bù slot cuối; dừng ứng dụng ⇒ worker dừng sạch |
| Lệnh | lệnh chung |
| opus | Không |
| Dừng và hỏi | Cần pool kết nối riêng cho worker sớm hơn `S06-4` (L4-18) |

### T08-L0B-3 — Giới hạn tốc độ theo endpoint (làn A)

| | |
|---|---|
| Mục tiêu | ADR-P13: giới hạn trong tiến trình sau `RateLimitStore`; lớp: đăng nhập (IP + tài khoản), quét QR (bảo vệ + cổng), hỏi A2 (người dùng), ghi chung, đọc (api §7); giá trị đọc từ cấu hình; vượt ⇒ 429 theo khung lỗi api §3 kèm `Retry-After`; `trust proxy` đúng khi chạy sau Caddy (bàn giao từ L0A) |
| Được sửa | `apps/api/src/platform/ratelimit/**`, khởi động `apps/api` (đăng ký guard), cấu hình mẫu `.env.example` |
| Nghiệm thu | NT-H5 (với endpoint giả cho quét QR tới khi `S14` có endpoint thật: phản hồi "không tìm thấy" giống nhau); NFR-03; khóa tạm đăng nhập lưu DB của `L0A-5` vẫn đạt NT-F1…F7; IP lấy đúng khi có/không reverse proxy; bộ đếm không rò bộ nhớ (dọn khóa hết hạn) |
| Lệnh | lệnh chung |
| opus | Không (plan). Đề xuất: không |
| Dừng và hỏi | Cần chạy nhiều bản sao API (ADR-P13 cấm khi chưa có kho dùng chung) |

### T08-L0B-4 — Sao lưu và khôi phục (làn B)

| | |
|---|---|
| Mục tiêu | D-098 (RPO 24 giờ / RTO 4 giờ), data-model §10: script `pg_dump` (vai `sa_backup`) + sao lưu thư mục tệp; khôi phục vào DB tạm; kiểm `file_object.sha256` (tệp thiếu ⇒ báo cáo, không xóa dòng); lệnh `npm run backup` / `npm run restore:check`; hướng dẫn chạy hằng ngày (Task Scheduler của Windows) |
| Được sửa | `ops/backup/**`, script npm, `compose.yaml` (volume sao lưu, nếu cần), migration bật `LOGIN` cho `sa_backup` (A review, chuỗi migration của A) |
| Nghiệm thu | NFR-12; khôi phục vào DB tạm ⇒ số dòng từng bảng khớp, mọi `sha256` khớp; đo thời gian khôi phục ghi vào PR (so RTO 4 giờ); thư mục sao lưu nằm ngoài repo và bị `.gitignore`; không in mật khẩu |
| Lệnh | lệnh chung + `npm run backup` và `npm run restore:check` trên seed |
| opus | Không |
| Dừng và hỏi | Cần lưu sao lưu ra ngoài máy (chi phí, nơi lưu); cần mã hóa tệp sao lưu |

### T08-L0B-5 — Job retention bằng `sa_retention` (làn A)

| | |
|---|---|
| Mục tiêu | Khung retention: registry handler theo loại dữ liệu; job `retention.sweep` theo lịch `L0B-2` và `POST /retention/run` (`config.system`, 202 + `job_id`); kết nối riêng bằng `sa_retention`; handler đầu tiên: `file_object` (đặt `deleted_at` khi quá `retention_until`; tệp chưa gắn quá hạn); handler `gate_scan_log` để `S14` thêm |
| Được sửa | `apps/api/src/platform/retention/**`, migration bật `LOGIN` cho `sa_retention`, màn hình QT-06 (nếu B rảnh, có thể tách) |
| Nghiệm thu | FR-AUD-06: xóa/đánh dấu đúng loại được phép; `audit_log` và sổ cái không bị đụng (test bằng `sa_retention` bị từ chối); xóa trước hạn bị chặn; job chạy lại không làm gì thêm; audit `retention.run` |
| Lệnh | lệnh chung |
| opus | Không (plan). **Đề xuất: có** nếu migration đổi GRANT của `sa_retention` |
| Dừng và hỏi | Thời hạn lưu khác "((12 tháng))" giữ chỗ; yêu cầu xóa dữ liệu cá nhân theo luật (SR-06, chưa xác định) |

### T08-L0B-6 — Kill Switch và cờ AI, QT-09 (làn A) · rủi ro cao, + opus

| | |
|---|---|
| Mục tiêu | Bảng `ai_control_event` (chỉ-thêm, đúng DBML) + view trạng thái; `GET /ai/status`, `POST/DELETE /ai/control/killswitch`, `PUT /ai/control/flags/{key}` (api §9.7); lý do bắt buộc; audit `ai.control_change` cùng giao dịch; `external_llm` khác `L0` ⇒ 422 `NOT_APPROVED`; cổng kiểm Kill Switch dùng chung cho `S16-1`; màn hình QT-09 |
| Được sửa | `apps/api/src/modules/ai/control/**`, migration bảng `ai_control_event`, `apps/web/src/features/admin/**` (QT-09) |
| Nghiệm thu | FR-AI-16 (AC SRS); NT-G2, NT-G6, NT-G7, NT-G8, NT-G9 (hủy Kill Switch không đổi `external_llm`); NT-G1 với endpoint giả tới `S16-1`; `sa_app` UPDATE/DELETE `ai_control_event` bị từ chối; D-050 (kích hoạt: QT, BQL_HEAD; hủy và cờ: chỉ QT) |
| Lệnh | lệnh chung + `npm run db:migrate`, `npm run db:types:check` |
| opus | **Có** (plan) |
| Dừng và hỏi | Cần FR mới cho Kill Switch ngoài SRS; cần bật External LLM, nhà cung cấp, ngân sách (chưa duyệt) |

### T08-L0B-7 — PWA và khung nhập bù ngoại tuyến (làn B)

| | |
|---|---|
| Mục tiêu | ui-flows §8–§9: manifest (`lang: vi`, `display: standalone`); service worker chỉ cache vỏ ứng dụng, **không cache** `/api/*`, `GET /files/*`, lệnh ghi; `Cache-Control: no-store` cho `/api/*`; băng "Có bản mới"; phát hiện mất mạng (lỗi mạng hoặc `/health` lỗi 2 lần cách 5 s), khóa nút ghi, đếm thao tác chưa rõ kết quả trong RAM, cảnh báo `beforeunload`; đăng xuất/đổi người ⇒ xóa bộ nhớ trang; hướng dẫn "Cài ứng dụng" cho iOS; PoC-5 phần PWA |
| Được sửa | `apps/web/public/manifest.webmanifest`, `apps/web/src/pwa/**`, `apps/web/src/app/**` (băng trạng thái), `vite.config.*`, `apps/api` chỉ header `no-store` (A review) |
| Nghiệm thu | NFR-13 (phần khung); PoC-5 (PWA): cài được trên ít nhất 1 Android Chrome và 1 iPhone Safari qua HTTPS của `L0B-11`, ảnh chụp trong PR; test: SW không trả `/api/*` từ cache; không dùng IndexedDB/`localStorage` cho PII; build production đạt |
| Lệnh | lệnh chung + `npm run build` |
| opus | Không |
| Dừng và hỏi | Cần Web Push (chưa duyệt); cần đồng bộ ngoại tuyến tự động (ngoài SRS) |

### T08-L0B-8 — PoC-6 giải mã QR trên thiết bị thật (làn B)

| | |
|---|---|
| Mục tiêu | Trang thử trong `apps/web` (chỉ vai dev/QT, không vào luồng nghiệp vụ): `BarcodeDetector` nếu có, dự phòng `zxing-wasm` tự phục vụ `.wasm`; luôn có nhập mã tay; ghi kết quả từng lần quét vào bộ nhớ trang, xuất bảng kết quả |
| Được sửa | `apps/web/src/features/qr-poc/**`, `docs/poc/poc-06-qr-v0.1.md` (báo cáo mới; không sửa `poc-results-v0.1.md` nếu không được giao) |
| Nghiệm thu | Ngưỡng PROPOSAL (plan §5.3): ≥ 20 mã thật (giấy, màn hình, ánh sáng yếu), ≥ 1 iPhone + 1 Android, PWA qua HTTPS; ≥ 19/20 mỗi thiết bị; ≤ 3 s mỗi mã. Ghi rõ thiết bị, phiên bản OS/trình duyệt, nhánh nào giải mã (native/wasm). Không có yêu cầu mạng ra CDN (kiểm tab Network) |
| Lệnh | lệnh chung + `npm run build`; phần thiết bị do người chạy |
| opus | Không |
| Dừng và hỏi | Không đạt ⇒ dừng: thư viện thay thế chưa đánh giá, cần đồng ý gói mới; camera không chạy ở chế độ standalone trên iOS |

### T08-L0B-9 — Kiểm lệch OpenAPI với api §8 (làn B)

| | |
|---|---|
| Mục tiêu | Script so `openapi.json` sinh từ mã với bảng endpoint api §8 (200 endpoint): đường dẫn, phương thức, mã lỗi chính; báo cáo endpoint thiếu/thừa/lệch; chạy được trong CI ở chế độ báo cáo |
| Được sửa | `scripts/openapi_drift.*`, `docs/reviews/openapi-drift-wave1.md` (báo cáo), bước CI tùy chọn (A review) |
| Nghiệm thu | Mọi endpoint của lát đợt 1 khớp hoặc có dòng giải thích (CR hoặc chưa làm); script có test với bộ dữ liệu nhỏ |
| Lệnh | lệnh chung + chạy script |
| opus | Không |
| Dừng và hỏi | Lệch cần sửa `docs/design/api-contract-v0.1.md` ⇒ lập CR, không tự sửa |

### T08-L0B-10 — Phát hành (làn A) · **có cổng, vẫn bị chặn**

| | |
|---|---|
| Mục tiêu | ADR-P11/P12: Dockerfile multi-stage, image có tag cố định, workflow phát hành có duyệt thủ công, rollback = tag trước, sao lưu trước migrate (`L0B-4`), kiểm migration mở rộng/co lại; biến Scarf telemetry trong Dockerfile (bàn giao từ L0A) |
| Được sửa | Chỉ sau khi người dùng đồng ý riêng: `Dockerfile`, `.github/workflows/release.yml`, `docs/` |
| Nghiệm thu | Build image chạy được bằng Compose; rollback thử về tag trước; sao lưu trước migrate có bằng chứng |
| opus | Không (plan). Đề xuất: có (pipeline và secret) |
| Dừng và hỏi | **Không bắt đầu** khi chưa có đồng ý (Q3); cần registry image trả phí hoặc secret |

### T08-L0B-11 — Môi trường demo HTTPS (làn B)

| | |
|---|---|
| Mục tiêu | Profile Compose `demo`: Caddy làm reverse proxy cùng origin cho web (bản build) và api, `tls internal`; hướng dẫn cài chứng chỉ gốc lên Android/iOS; chỉ dữ liệu tổng hợp; cookie `__Host-` và kiểm `Origin` chạy đúng qua proxy |
| Được sửa | `ops/https/**` (Caddyfile, hướng dẫn), `compose.yaml` (profile `demo`), `.env.example` |
| Nghiệm thu | Điện thoại trong LAN mở được qua HTTPS không cảnh báo sau khi cài chứng chỉ gốc; đăng nhập, CSRF, `getUserMedia` chạy; khóa riêng của CA không vào repo (`check.ps1`); cổng chỉ mở trong LAN |
| Lệnh | lệnh chung + `docker compose --profile demo up` |
| opus | Không |
| Dừng và hỏi | Cần tên miền thật, chứng chỉ công khai hoặc mở ra Internet |

### T08-L0B-12 — Rà ASVS chọn lọc và sửa (làn A) · + opus

| | |
|---|---|
| Mục tiêu | security §15: header bảo mật (helmet), CSP (không `unsafe-inline` cho script; cho phép `wasm-unsafe-eval` nếu `L0B-8` cần), cookie, tệp tải lên, lỗi không lộ chi tiết, `npm audit`; mỗi mục ghi đạt / không áp dụng + lý do; sửa hoặc ghi hạn chế |
| Được sửa | khởi động `apps/api` (header), `apps/web` (CSP meta nếu cần), `docs/reviews/asvs-wave1.md` |
| Nghiệm thu | NFR-03; không còn High/Critical của `npm audit` trong phụ thuộc chạy thật, hoặc có lý do; NT-A, NT-F vẫn đạt; MFA ghi "không áp dụng + rủi ro" (chưa duyệt) |
| Lệnh | lệnh chung + `npm audit --omit=dev` |
| opus | **Có** (plan) |
| Dừng và hỏi | Bản vá cần gói/phiên bản ngoài danh sách đã duyệt |

### T08-L0B-13 — E2E trình duyệt và DEMO-01 tự động (làn B)

| | |
|---|---|
| Mục tiêu | Playwright (chỉ Chromium trong CI) chạy trên Compose + seed. Phần 1: cấu hình, đăng nhập, shell theo vai trò, một ca 403. Phần 2: DEMO-01 (success-criteria §3) đến bước mà các lát đã merge cho phép |
| Được sửa | `e2e/**`, `playwright.config.*`, script `npm run e2e`, job CI riêng (A review) |
| Nghiệm thu | SC-101 (khi đủ lát); test không phụ thuộc thứ tự, reset seed trước mỗi lần; không ảnh/video chứa dữ liệu ngoài seed; thời gian chạy CI ghi vào PR |
| Lệnh | lệnh chung + `npm run e2e` |
| opus | Không |
| Dừng và hỏi | Cần trình duyệt ngoài Chromium trong CI; hạn mức phút Actions không đủ (AS-06) |

## 7. Điều kiện chung và điều kiện dừng

Giữ nguyên `slice-00-l0a.md` §7, thêm:
- **Gói:** chỉ dùng gói đã có trên `main` và gói ở mục 4.1 **sau khi được duyệt**. Gói ở mục 4.2 cột "Phương án gói" không được cài.
- **Vai DB:** bật `LOGIN` cho `sa_retention`/`sa_backup` bằng migration của chuỗi A; mật khẩu chỉ từ biến môi trường.
- **Mạng ra ngoài:** ứng dụng không gọi CDN hay dịch vụ ngoài (zxing `.wasm`, phông chữ, biểu tượng đều tự phục vụ).
- **Mục chưa duyệt:** không làm MFA/TOTP, Web Push, LLM ngoài, Payload Approval Policy, FR mới cho Kill Switch.
- **Kết thúc task:** PR đủ mục; checkpoint; một dòng `docs/plan/STATE.md`.

## 8. Điều kiện đóng `L0B`

`L0B` không có cổng đóng chung: mỗi task đóng khi merge. Các mốc kiểm:
- trước `S01-3`: `L0B-2` đã merge;
- trước `S13-3`: `L0B-4`, `L0B-5`, `L0B-9`, `L0B-12`, `L0B-13`, và `L0B-10` nếu được đồng ý (plan §7, dòng `S13-3`);
- trước `S14-3`: `L0B-3`, `L0B-8` (PoC-6 đạt hoặc đã chọn phương án);
- trước `S16-1`: `L0B-6`.

## 9. Cần người dùng duyệt (đã trả lời 31/10/2026: Q1–Q12 theo mặc định, D-101)

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| Q1 | Gỡ D-002 cho `T08-L0B-1…13` (trừ `L0B-10`)? | Gỡ cho 12 task; cho phép sửa `compose.yaml` (profile `demo`, volume sao lưu) và thêm job CI (E2E, kiểm lệch OpenAPI). Ghi decision-log khi duyệt |
| Q2 | Duyệt danh sách mục 4.1 (`@playwright/test` 1.64.1 + Chromium, `zxing-wasm` 3.1.5, image `caddy:2.11.7-alpine`)? | Duyệt; mỗi gói chỉ cài khi tới task tương ứng. `zxing-wasm` chỉ cài nếu PoC-6 cho thấy `BarcodeDetector` không có trên iPhone thử |
| Q3 | `L0B-10` (Dockerfile, workflow phát hành)? | **Vẫn chặn.** Xin đồng ý riêng ở E6, sau `L0B-4`, kèm brief nhỏ (base image, registry, secret) |
| Q4 | PWA: service worker viết tay hay `vite-plugin-pwa` (hướng gate3-closure §3)? | Viết tay (dự phòng đã ghi ở plan §5.3, không thêm 37 phụ thuộc Workbox); nếu PoC-5 phần PWA không đạt trên iOS thì xin `vite-plugin-pwa` 2.0.0 |
| Q5 | Công cụ HTTPS demo? | Caddy `tls internal` trong profile Compose `demo`, chỉ LAN. Không dùng đường hầm công khai; không dùng `mkcert` (ngừng phát hành từ 2022) |
| Q6 | Ngưỡng giới hạn tốc độ (PROPOSAL, đặt trong cấu hình)? | đăng nhập 10 lần/phút theo IP + tài khoản; quét QR 60/phút theo bảo vệ + cổng; hỏi A2 10/phút theo người dùng; ghi chung 120/phút; đọc 600/phút theo người dùng. Đo lại ở `S14-3` |
| Q7 | Ngưỡng sao lưu/retention (PROPOSAL)? | sao lưu 02:00 giờ Việt Nam hằng ngày, giữ 7 bản ngày + bản trước migrate, thư mục ngoài repo; log QR và ảnh đồng hồ 12 tháng (giữ chỗ FR-AUD-06); tệp chưa gắn 24 giờ (từ `L0A-9`); job `done` giữ ≥ 35 ngày để khử trùng slot |
| Q8 | Tách `L0B-13` thành hai PR (khung ở E2, DEMO-01 trước `S13-3`)? | Có, cùng một task id, không đổi plan |
| Q9 | Thời điểm `L0B-6`? | Giữ E8 theo plan (đợt 3); không làm ngay sau `L0A` |
| Q10 | Ngưỡng PoC-6 (≥ 19/20, ≤ 3 s, ≥ 1 iPhone + 1 Android) và PoC-5 PWA (cài được trên Android + iOS)? | Chấp nhận như plan §5.3 |
| Q11 | Thêm opus review cho `L0B-1` (và `L0B-5` nếu đổi GRANT)? | Có cho `L0B-1`; `L0B-5` chỉ khi đổi GRANT |
| Q12 | Ngưỡng ASVS: thế nào là "đạt" ở `L0B-12`? | Không còn High/Critical trong `npm audit --omit=dev` hoặc có lý do ghi rõ; mọi mục security §15 có kết quả đạt / không áp dụng |

## 10. Checkpoint

- **Đã xong:** DRAFT brief cho `T08-L0B-1…13`: phạm vi, tệp được sửa, phụ thuộc, nghiệm thu theo FR/NFR/SC/NT, lệnh, làn, opus; sơ đồ làn đối chiếu plan; danh sách gói tra registry ngày 31/10/2026.
- **Phát hiện:**
  - `vite-plugin-pwa` kéo `workbox-build` với 37 phụ thuộc trực tiếp (Babel, Rollup) ⇒ đề xuất SW viết tay;
  - `zxing-wasm` mặc định tải `.wasm` từ CDN jsDelivr ⇒ phải tự phục vụ; bản mới nhất 3.1.6 chưa đủ 14 ngày ⇒ ghim 3.1.5;
  - `mkcert` không còn phát hành từ 2022 ⇒ đề xuất Caddy (khớp ADR-P09);
  - `L0B-6` theo plan ở E8, không phải ngay sau `L0A`; DEMO-01 đầu-cuối cần `S07-3`;
  - `L0B-5` chỉ có `file_object` để dọn cho tới `S14`; thời hạn lưu ở `config_value` của `S02`.
- **Quyết định:** không có. Không ghi decision-log; các đề xuất nằm trong PR.
- **Câu hỏi mở:** Q1–Q12 ở mục 9.
- **Bước tiếp:** người dùng trả lời Q1–Q12 → ghi decision-log → `L0B-2` (làn A) và `L0B-11` (làn B) sau khi đóng `L0A`.
- **Cập nhật 31/10/2026:** người dùng duyệt theo mặc định (D-101); `AGENTS.md` § Active constraints thêm mục `L0B`.
