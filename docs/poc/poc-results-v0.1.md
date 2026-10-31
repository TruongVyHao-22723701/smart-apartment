# Kết quả PoC lát L0A (T08-L0A-13)

**Trạng thái:** ĐÃ DUYỆT KẾT LUẬN (USER DECISION D-097, 31/10/2026) · **Ngày:** 31/10/2026 · **Nguồn:** plan §5.3, brief `docs/handoff/codex/slice-00-l0a.md` §6 và §8.
**Người dùng chấp nhận các mặc định Q1…Q8 (D-097): PoC-1, 2, 4, 7 được chấp nhận; PoC-3 chốt sau L0A-14; PoC-5 phần PWA và PoC-6 hoãn. `L0A` chưa đóng.**
D-097 không biến nội dung thiết kế nào thành APPROVED; các CR vẫn phải qua PR thiết kế riêng. Số đo lấy từ nội dung PR đã merge và ghi chú review; chạy lại bằng lệnh ở từng mục.

Điều kiện chung để chạy lại: Node ≥ 22.22.2 (máy cục bộ đã nâng lên 22.23.2 ngày 31/10/2026, khớp `.nvmrc`), `docker compose up -d` (PG 17.10, cổng máy 5433), `npm ci`, `npm run env:init`, `npm run db:migrate`.

## Bảng tóm tắt

| PoC | Chủ đề | Kết quả đề xuất | PR |
|---|---|---|---|
| PoC-1 | SQL-first + lớp truy vấn có kiểu | ĐẠT | #28 |
| PoC-2 | Hàng đợi | ĐẠT bằng dự phòng đã duyệt (pg-boss KHÔNG ĐẠT) | #38 |
| PoC-3 | Xác thực/Policy | ĐẠT CÓ ĐIỀU KIỆN, CHƯA ĐẠT ĐỦ (chờ fixture NT-A đủ, L0A-14) | #34, #39 |
| PoC-4 | class-validator + OpenAPI | ĐẠT CÓ ĐIỀU KIỆN (4 khoảng trống) | #40 |
| PoC-5 | Build FE | Phần build ĐẠT (CI xanh từ L0A-1); phần PWA CHƯA CHẠY | #22 |
| PoC-6 | Giải mã QR | CHƯA CHẠY | - |
| PoC-7 | Ranh giới module | ĐẠT | #31 |

Điều kiện đóng `L0A` (brief §8) còn thiếu: đủ 15 task merge (còn L0A-9/10/11/14/15 làn B, và L0A-13 này), cờ `AUTHZ_ALLOW_MISSING_FIXTURE` còn trong CI, người dùng xác nhận.

## PoC-1 — SQL-first + lớp truy vấn có kiểu

- **Tiêu chí (plan §5.3):** migration tạo `EXCLUDE` chồng slot và chồng ngày chủ sở hữu + GRANT; vi phạm trả đúng mã; `sa_app` UPDATE/DELETE bảng chỉ-thêm bị lỗi quyền (NT-E1); kiểu sinh ra khớp lược đồ, lệch = 0.
- **Kết quả đề xuất:** ĐẠT.
- **Bằng chứng (PR #28, PG 17.10):** `apps/api/test/db/poc1-exclude.test.ts`: chồng slot và chồng ngày owner ⇒ `23P01`; khoảng chỉ chạm nhau và người ở cùng thì được. `sa_app` UPDATE/DELETE/TRUNCATE `audit_log` ⇒ `42501`; `sa_owner` bị trigger chặn ⇒ `23001` (NT-E3). `db:types:check` báo up-to-date; `db:migrate` lần hai không có migration mới. Test quyền: `sa_app` không có DELETE/TRUNCATE ngoài 3 bảng dọn dẹp, không có UPDATE trên 16 bảng chỉ-thêm.
- **Tái lập:** `npm run db:reset && npm run db:migrate && npm run db:types:check && npm test`.
- **Dự phòng đã dùng:** không. Lưu ý: so lệch bằng `kysely-codegen --verify` thay vì `pg_dump` (khác phiên bản server); chưa kiểm trên checkout Windows CRLF.

## PoC-2 — Hàng đợi

- **Tiêu chí:** 8 điều kiện (schema bằng vai migration, enqueue+complete cùng giao dịch có lease, nhận lại sau lease, từ chối hoàn tất trễ, `dedupe_key` sau `done`, khử trùng slot cron, cha `done` khi mọi con `done`, payload chỉ id) + khung benchmark chunk.
- **Kết quả đề xuất:** pg-boss 12.38.0 KHÔNG ĐẠT (điều kiện 5 và 7); dùng dự phòng đã duyệt: tự dựng `SKIP LOCKED` trên `job_queue` theo DBML sau `JobQueuePort`.
- **Bằng chứng pg-boss (spike trên PG thật, đã xóa):** (5) `singletonKey` gửi lại sau `completed` vẫn tạo job mới, chỉ chặn bằng mẹo `id` UUID tất định; (7) chỉ có `dependsOn`, không có fan-out động cộng dồn `result`. Thêm: id là UUID trong khi `fee_batch.issue_job_id` là bigint; không có `created_by`/`result`/`parent_job_id`; `queue_stats_*` là DDL lúc chạy. Các điều kiện 1-4, 6 đạt hoặc đạt có điều kiện.
- **Bằng chứng bản tự dựng (PR #38):** `apps/api/test/platform/jobs/job-queue.test.ts`: 8/8 điều kiện đạt; claim song song 20 job với 2 claim ⇒ không chồng; race 6 giao dịch cùng `dedupe_key` ⇒ đúng 1 job; complete trễ ⇒ `JobLeaseLostError` (409) và ghi nghiệp vụ rollback; hết `max_attempts` ⇒ `dead`; cron theo giờ Việt Nam qua 00:00. Review opus: 0 High/Medium mở (L4-01…19, xem mục bàn giao).
- **Benchmark chunk 10/50/100 ~1.000 căn:** có khung `chunk-bench.ts`, KHÔNG có số đo; số thật ở `S06-4` (lệch một phần D-080, plan §14 cần người dùng chấp nhận).
- **Tái lập:** `npm test -w apps/api -- job-queue`.
- **Dự phòng đã dùng:** có (tự dựng `SKIP LOCKED`). DBML giữ nguyên ⇒ **không cần CR DN-4** (DN-4 chỉ phát sinh khi pg-boss đạt).

## PoC-3 — Xác thực / Policy

- **Tiêu chí:** NT-A chạy hết cặp sinh từ ma trận, 0 ca lọt; NT-F1…F7 đạt; khóa/phiên còn sau khởi động lại; quan hệ cư trú theo ngày qua stub `ResidencyReader`. Không đạt ⇒ chặn đóng `L0A`.
- **Kết quả đề xuất:** ĐẠT CÓ ĐIỀU KIỆN, **CHƯA ĐẠT ĐỦ**: cơ chế xong, nhưng NT-A đủ cặp chưa chạy vì chưa có fixture đầy đủ.
- **Bằng chứng:** (a) PR #34 (L0A-5): NT-F1…F7 đạt, argon2id m=19456/t=2/p=1, trạng thái khóa/phiên nằm trong DB; opus review 3 Medium + 11 Low đã xử lý. (b) PR #39 (L0A-6): `PolicyPort`, `PolicyGuard` từ chối mặc định, 145 action / 216 cặp được cấp sinh từ `permission-matrix.json`; `npm test` api 90 + web 1; `test:authz` 54 đạt, 3 bỏ qua. Fixture **smoke 22 cặp**, 0 lọt; harness chạy qua `PolicyEnforcer` và kiểm đúng 1 hàng `authz.denied` mỗi ca từ chối. Opus review L6-01…13 đã sửa (L6-10 chỉ là ghi chú).
- **Còn thiếu:** fixture NT-A đầy đủ (145 × 9 cặp theo ma trận) thuộc L0A-14 (làn B, chưa merge). CI đang đặt `AUTHZ_ALLOW_MISSING_FIXTURE=1` (`.github/workflows/ci.yml`); **phải gỡ cờ này khi L0A-14 merge**, sau đó `test:authz` thiếu fixture sẽ là lỗi. Kiểm quan hệ cư trú chạy lại với bản thật ở `S01-2`.
- **Tái lập:** `npm run test:authz` (thêm `AUTHZ_ALLOW_MISSING_FIXTURE=1` khi chưa có fixture L0A-14); `npm test -w apps/api -- auth`.
- **Dự phòng:** không có lựa chọn thay thế (plan); băm mật khẩu dùng argon2id (dự phòng `node:crypto` scrypt).

## PoC-4 — class-validator + @nestjs/swagger

- **Tiêu chí:** 3 endpoint mẫu (ghi thu, quét QR, đặt tiện ích) ở dạng stub: OpenAPI lệch 0 trường so với api §8/§9; lỗi đúng định dạng api §3; stub không merge.
- **Kết quả đề xuất:** ĐẠT CÓ ĐIỀU KIỆN (không cần dự phòng Zod).
- **Bằng chứng (PR #40):** `POST /payments`, `/gate/scans/check`, `/gate/scans`, `/amenity-bookings` khớp đường dẫn, tham số, mã phản hồi; lỗi `problem+json` có `errors[]` đúng. Thêm 6 test (trường lạ, sai kiểu, thân rỗng, quá dài, JSON hỏng, tài liệu OpenAPI); `npm test` api 70 + web 1. Stub đã xóa, không nằm trong git.
- **Bốn khoảng trống (điều kiện):**
  1. `end_at > start_at` (liên trường) không có decorator sẵn ⇒ cần validator tự viết hoặc kiểm ở service.
  2. `IsISO8601` chấp nhận chỉ-ngày (`2026-10-20`) ⇒ cần regex/validator có offset.
  3. Mã nghiệp vụ `REFERENCE_REQUIRED` (422) và `REASON_REQUIRED` không biểu diễn được bằng DTO (DTO trả `VALIDATION_FAILED`) ⇒ service phải ném `AppError`.
  4. Ràng buộc `min/max/pattern/maxLength` không vào OpenAPI nếu không lặp trong `@ApiProperty` ⇒ trùng lặp; swagger CLI plugin không chạy dưới đường SWC/vitest.
- **Ghi chú hợp đồng:** brief ghi "422" cho lỗi kiểm tra đầu vào, nhưng api §3 xếp cú pháp/định dạng sai vào **400 `BAD_REQUEST`** và 422 cho quy tắc nghiệp vụ. Bản đầu của PR #40 dùng 422; commit `5656874` (đã merge) đổi sang 400 theo api §3. Lệch chữ của brief được ghi ở mục CR. Ngoài ra `class-transformer` không có bản mới từ 2021 (rủi ro bảo trì). OpenAPI sinh ra là 3.0.0.
- **Tái lập:** `npm run openapi:check` và `npm test -w apps/api -- validation-openapi`.
- **Dự phòng đã dùng:** không.

## PoC-5 — Build FE (Vite)

- **Tiêu chí:** build chạy trên Node ≥ 22.12; Tailwind hoạt động; (ở `L0B-g`) manifest + service worker cài được trên Android và iOS.
- **Kết quả đề xuất:** phần build ĐẠT theo bằng chứng L0A-1; phần PWA CHƯA CHẠY (thuộc `L0B-g`).
- **Bằng chứng:** PR #22: `apps/web` Vite 8.3.4 + React 19.3.1 + Tailwind 4.3.3, `npm run build` đạt trong CI. **Chưa có bằng chứng riêng của L0A-10/L0A-15 (làn B) trên `main`**; kết luận cuối do người dùng chốt sau khi L0A-15 merge.
- **Tái lập:** `npm run build -w apps/web`.
- **Dự phòng:** chưa dùng.

## PoC-6 — Giải mã QR

- **Tiêu chí:** ≥ 19/20 mã thật mỗi thiết bị, ≤ 3 s mỗi mã (ngưỡng PROPOSAL), PWA qua HTTPS trên ≥ 1 iPhone và 1 Android.
- **Kết quả đề xuất:** CHƯA CHẠY. Cần task L0A-15 (nền giao diện) và HTTPS demo (L0B-11) cùng thiết bị thật; không có bằng chứng trên `main`. Không chặn đóng `L0A` (brief §8 không liệt kê PoC-6); chặn `S14`, `S15`.
- **Dự phòng:** luôn giữ nhập mã tay (FR-QR-03).

## PoC-7 — Ranh giới module

- **Tiêu chí:** hai module gọi nhau qua service nhận `TxContext`, lỗi cuối luồng ⇒ không còn dòng nào; luật phụ thuộc đỏ khi thêm import ngược hoặc SQL chéo bảng; kiểm lần hai ở `S08`.
- **Kết quả đề xuất:** ĐẠT (lần một); lần hai (đính chính song song, không deadlock) thuộc `S08`.
- **Bằng chứng (PR #31):** `test/platform/poc7-tx.test.ts`: thành công 1/1/1/1 dòng, lỗi cuối luồng 0/0/0/0, handler sự kiện lỗi 0/0/0/0. `test/platform/deps-rules.test.ts`: fixture `deps-bad` báo `layer-platform`, `layer-res`, `public-api-res`; SQL chéo bảng bị bắt; `apps/api/src` thật sạch. `deps:check` = dependency-cruiser 18.6.0 + `scripts/deps/check-tables.mjs`. NT-J1…J6 đạt trên PG 17.10.
- **Tái lập:** `npm run deps:check && npm test -w apps/api -- poc7 deps-rules`.
- **Dự phòng:** không cần (gộp FEE + PAY thành BILLING không dùng).

## Lệch thiết kế / CR đề xuất

Tất cả là PROPOSAL; sửa tài liệu thiết kế cần người dùng đồng ý và PR thiết kế riêng (không sửa trong lát).

| # | Lệch | Đề xuất |
|---|---|---|
| CR-A | D-093: đăng nhập thất bại luôn 401 `UNAUTHENTICATED` chung, kể cả khi khóa tạm; api §3 và ui-flows còn mô tả `ACCOUNT_LOCKED` | Sửa api §3 và ui-flows theo D-093 |
| CR-B | `auth.account_temp_locked` (sự kiện audit khi khóa tạm) chưa có trong security §8 | Thêm vào danh mục sự kiện security §8 |
| CR-C | Brief ghi lỗi kiểm tra đầu vào là 422; api §3 quy định 400 `BAD_REQUEST` (422 chỉ cho quy tắc nghiệp vụ); code đã theo api §3 | Giữ api §3; sửa chữ brief; thêm `VALIDATION_FAILED` vào api §3 nếu cần mã riêng |
| CR-D | security §14.1 ghi "1.260 cặp" (rev.1) trong khi `permission-matrix.json` có 1.305 cặp (216 cấp) khớp §5.2 | Sửa §14.1 thành 1.305 |
| CR-E | security §9 ("che một phần SĐT") mâu thuẫn data-model §9 ("Kế toán/Thủ quỹ chỉ tên và căn") | Cần người dùng; đang áp mức chặt hơn (xem câu hỏi) |
| CR-F | security §4 thiếu quan hệ "người được giao" cho `ticket.read_assigned`, `work_order.*`, `checklist.submit`, `asset_qr.scan`, `incident.log_assigned`, `incident.confirm_recovery`, `incident.assign_when_bql_absent`; cũng thiếu dòng cho `person.read_own`, `unit.read_own`, `ai.faq.ask` | Bổ sung §4; hiện Policy chỉ kiểm vai trò + tòa, service phải kiểm quan hệ |
| CR-G | AF-024: security §3 bước 9 ("bất thường") khác api ("mọi 403/404") | Chọn một (xem câu hỏi) |
| CR-H | Quyền theo `residency.type` (F-12) là ASSUMPTION chưa xác nhận | Giữ chưa áp |
| CR-I | `job_queue` thiếu cột người yêu cầu; `requested_by` đang lưu trong `payload` | Thêm cột `requested_by` qua CR DBML sau (không bắt buộc ở L0A) |
| CR-J | `GET /jobs/{id}` không có trong api §8.17; thân phản hồi là đề xuất | Bổ sung api §8.17 |
| CR-K | Plan §5.3 PoC-4 ghi "lỗi 422"; thực tế 400 (cùng gốc CR-C) | Sửa chữ plan |

## Bàn giao cho lát sau

| Mục | Task đích |
|---|---|
| AUTH-RV-01 (Low): `s.created_at >= u.password_changed_at` giữ phiên cùng timestamp; thêm test biên khi có đổi/reset mật khẩu | `L0B-1` |
| `trust proxy` (IP đúng sau reverse proxy; HMAC IP phụ thuộc) | `L0B-3` / `L0B-11` |
| Kiểm `building_id` của đối tượng ở phạm vi `unit` (Policy chỉ biết unit đã tải) | `S01` |
| Bộ quét `deps:check` có giới hạn: bỏ sót nối bằng dấu phẩy, `sql.table`; chỉ bắt literal | theo dõi, cải tiến khi gặp |
| `JobWorker` chưa khởi động trong `main.ts` (`start()/stop()` sẵn) | `S04` / `S06` |
| Cột `requested_by` cho `job_queue` (đề xuất CR-I) | CR DBML sau |
| L4-03: trùng `dedupe_key` trả id job của người khác ⇒ use case phải trả trạng thái nghiệp vụ hoặc 409, không trả job id; quyền xem job là PROPOSAL | `S06` |
| L4-12: con cuối cùng phải khóa hàng cha/lô trước khi đặt `fee_batch.issue_state='issued'` | brief `S06` |
| L4-18: heartbeat mở giao dịch mỗi job cùng pool 10 kết nối (timeout kết nối 2 s) chung với HTTP ⇒ pool riêng cho worker | `S06-4` |
| L4-19: `query_timeout: 2000` áp cho mọi câu, chunk phát hành/`retention.sweep` có thể vượt ⇒ timeout riêng cho handler job | `S06-4` |
| L6-10: seed `BQL_HEAD` gán phạm vi `global` (Kill Switch D-050 và `billing_period.close` cần) | `L0A-11` / seed |
| `scopeFor` bắt buộc dùng trong mọi truy vấn danh sách (lọc theo phạm vi) | mọi lát có list |
| Tham số số trong đường dẫn dùng `ParseIntPipe` | mọi lát |
| DTO lồng nhau cần `@ValidateNested()` + `@Type()` | mọi lát |
| `npm ls` thoát mã 1 vì override TypeScript cho `openapi-typescript` (transitive, vô hại) | ghi nhận |
| Biến Scarf telemetry cũng phải đặt trong Dockerfile | `L0B-10` |
| Node cục bộ 22.18 < 22.22.2 yêu cầu | máy dev; CI dùng `.nvmrc` |
| ~~`npm audit`: 2 high (multer)~~ — đã xử lý: overrides multer 2.5.0 (D-095, PR #43) | xong |
| Từ chối tự phê duyệt (L0A-7) không để lại audit vì giao dịch rollback; cần audit ở lớp controller/exception | consumer đầu tiên của approval |
| Gỡ `AUTHZ_ALLOW_MISSING_FIXTURE=1` khỏi CI khi L0A-14 merge | khi L0A-14 merge |

## Câu hỏi cho người dùng (đã trả lời, D-097)

| # | Câu hỏi | Mặc định đề xuất (người dùng chấp nhận, D-097) |
|---|---|---|
| Q1 | Chấp nhận các kết luận PoC ở bảng tóm tắt (PoC-1, 2, 7 đạt; PoC-4 đạt có điều kiện; PoC-3 chờ fixture; PoC-5/6 chưa chạy)? | Chấp nhận PoC-1, 2, 4, 7; PoC-3 chỉ chốt sau L0A-14; PoC-6 hoãn đến khi có thiết bị |
| Q2 | Kế toán/Thủ quỹ có thấy SĐT/email cư dân không (security §9 và data-model §9 lệch nhau)? | Chỉ tên + căn (đang áp, chặt hơn) |
| Q3 | Áp quyền theo `residency.type` (F-12) khi nào? | Chưa áp đến `S01-2`; chủ và thuê như nhau |
| Q4 | AF-024: ghi `authz.denied` cho "bất thường" hay "mọi" lần từ chối? | Giới hạn tần suất (1 hàng / user / action / loại đối tượng / 5 phút) + đếm `suppressed`; log đủ mọi lần |
| Q5 | L0A-7 (#41): (1) denial của tự phê duyệt cần audit ngoài giao dịch, đặt ở đâu? (2) `step_role` bước 2 là `BQT_REP`? (3) `cancelled` cho phép `decided_by` NULL (hệ thống)? (4) trigger + biến giao dịch `sa.separation_disabled` thay cho CHECK thuần? | (1) làm ở controller/exception khi có consumer đầu; (2) `BQT_REP`; (3) cho phép; (4) chấp nhận |
| Q6 | Thêm cột `job_queue.requested_by` (CR-I) và `GET /jobs/{id}` vào api §8.17? | Có, qua PR thiết kế riêng sau L0A |
| Q7 | Đóng `L0A`? | Chỉ người dùng quyết; đề xuất đợi: 15 task merge, bỏ cờ fixture, CI xanh trên `main`, `db:reset` lặp lại được |
| Q8 | Nâng Multer (D-091) để hết 2 high của `npm audit`? | Đã duyệt và áp: multer 2.5.0 qua overrides (D-095, PR #43) |

## Checkpoint

- **Đã xong:** tổng hợp bằng chứng PoC-1…7 từ PR #22, #28, #31, #34, #38, #39, #40, #41 (L0A-7, đã merge sau review opus).
- **Quyết định:** D-097 (chấp nhận mặc định Q1…Q8; A30, A31 chốt thành D-097); D-095 (Multer).
- **Câu hỏi mở:** chỉ còn Q7 — người dùng xác nhận đóng `L0A` khi đủ điều kiện.
- **Bước tiếp:** L0A-14 → gỡ cờ fixture; L0A-9/10/11/15 làn B; sau đó trình người dùng đóng `L0A` (Q7).
