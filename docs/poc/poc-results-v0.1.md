# Kết quả PoC lát L0A (T08-L0A-13)

**Trạng thái:** ĐÃ DUYỆT KẾT LUẬN (USER DECISION D-097, D-106, 31/10/2026); `L0A` ĐÃ ĐÓNG (D-106) · **Ngày:** 31/10/2026 · **Nguồn:** plan §5.3, brief `docs/handoff/codex/slice-00-l0a.md` §6 và §8.
**Người dùng chấp nhận các mặc định Q1…Q8 (D-097): PoC-1, 2, 4, 7 được chấp nhận; PoC-3 chốt sau L0A-14; PoC-5 phần PWA và PoC-6 hoãn. `L0A` chưa đóng tại D-097; đóng ở D-106.**
D-097 không biến nội dung thiết kế nào thành APPROVED; các CR vẫn phải qua PR thiết kế riêng. Số đo lấy từ nội dung PR đã merge và ghi chú review; chạy lại bằng lệnh ở từng mục.

**Bổ sung L0A-13 ngày 31/10/2026 (hồ sơ trước khi đóng; L0A đóng ở D-106, xem mục điều kiện đóng):** sau khi #48, #51, #58, #60, #61, #62 merge, PoC-3 đã có fixture đầy đủ và PoC-5 đã có bằng chứng build/UI. D-104 chấp nhận NT-A2 theo kiểm mẫu review #57; D-105 chốt seed BQL global. Các câu Q1…Q8 và đoạn D-097 ở trên là hồ sơ quyết định tại thời điểm ban đầu, không phải danh sách việc còn thiếu hiện nay. Phần PWA/QR vẫn chưa chạy, theo D-097/D-101.

Điều kiện chung để chạy lại: Node ≥ 22.22.2 (`.nvmrc`: 22.23.2), Docker với PostgreSQL 17.10. Trên **DB dev/test dùng một lần**, chạy `npm ci`, `npm run env:init`, rồi `docker compose up -d db`; đợi DB healthy trước `npm run db:migrate`. `.env` chỉ ở máy, không đưa nội dung/mật khẩu seed vào PR. `db:reset` xóa DB đích nên chỉ dùng môi trường dev/CI đã xác định; không dùng DB có dữ liệu cần giữ.

## Bảng tóm tắt

| PoC | Chủ đề | Kết quả đề xuất | PR |
|---|---|---|---|
| PoC-1 | SQL-first + lớp truy vấn có kiểu | ĐẠT | #28 |
| PoC-2 | Hàng đợi | ĐẠT bằng dự phòng đã duyệt (pg-boss KHÔNG ĐẠT) | #38 |
| PoC-3 | Xác thực/Policy | ĐẠT cổng L0A (người dùng chốt, D-106): NT-A đủ 1305 cặp, 1520 ca; NT-A2 được chấp nhận (D-104). Quan hệ thật kiểm lại ở S01 | #34, #39, #48, #58, #61, #62 |
| PoC-4 | class-validator + OpenAPI | ĐẠT CÓ ĐIỀU KIỆN (4 khoảng trống) | #40 |
| PoC-5 | Build FE | Phần build/UI ĐẠT (L0A-10/L0A-15); phần PWA CHƯA CHẠY, thuộc L0B-7 | #22, #51, #60 |
| PoC-6 | Giải mã QR | CHƯA CHẠY | - |
| PoC-7 | Ranh giới module | ĐẠT | #31 |

L0A-9/10/11/14/15 đều đã merge. `AUTHZ_ALLOW_MISSING_FIXTURE` đã gỡ ở #58; preflight hiện thất bại khi thiếu fixture, không dùng cờ bỏ qua trong lệnh tái lập. (Trước D-106:) bản tổng hợp cuối L0A-13 (PR #63) còn cần review/merge, kiểm CI của `main` sau merge và người dùng xác nhận đóng L0A; xem bảng điều kiện phía dưới. Không xem lệnh merge #60/#61/#62 là xác nhận đóng L0A.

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
- **Benchmark chunk 10/50/100 ~1.000 căn:** có khung `chunk-bench.ts`, KHÔNG có số đo; số thật ở `S06-4` (lệch một phần D-080, đã chấp nhận cùng PoC-2 ở D-097 Q1; số đo làm ở `S06-4`).
- **Tái lập:** `npm test -w apps/api -- job-queue`.
- **Dự phòng đã dùng:** có (tự dựng `SKIP LOCKED`). DBML giữ nguyên ⇒ **không cần CR DN-4** (DN-4 chỉ phát sinh khi pg-boss đạt).

## PoC-3 — Xác thực / Policy

- **Tiêu chí:** NT-A chạy hết cặp sinh từ ma trận, 0 ca lọt; NT-F1…F7 đạt; khóa/phiên còn sau khởi động lại; quan hệ cư trú theo ngày qua stub `ResidencyReader`. Không đạt ⇒ chặn đóng `L0A`.
- **Kết quả đề xuất:** ĐẠT cổng L0A trong phạm vi fixture giả lập và NT-F (người dùng chốt, D-106); NT-A2 được người dùng chấp nhận theo kiểm mẫu review #57 (D-104). Không suy rộng thành đã kiểm mọi quan hệ cư trú/PII ở module nghiệp vụ thật.
- **Bằng chứng lịch sử:** PR #34 (L0A-5) kiểm NT-F1…F7, argon2id m=19456/t=2/p=1 và khóa/phiên nằm trong DB; review L0A-5 ghi AUTH-RV-01 Low hoãn tới luồng đổi/reset mật khẩu L0B-1. PR #39 (L0A-6) cung cấp Policy/Guard từ chối mặc định và harness qua `PolicyEnforcer`. Không dùng số smoke ban đầu làm độ phủ fixture hiện tại.
- **Bằng chứng đủ cặp (#48, #57, #61):** 18 tệp fixture; 145 action × 9 vai = **1305/1305 cặp**, **1520 ca** = 216 allow + 1089 deny trong phạm vi + 205 deny ngoài tòa/căn (404) + 10 deny action project khi chỉ có vai tòa (403). Sau #61, cả 1099 ca 403 đều được ghim status; không đổi bộ role/action/scope/expected. `compare_fixture.py`: 0 lệch/thiếu/lỗi; `test:authz`: **58/58 test**, 5 tệp, 0 ca lọt theo harness. CI #61 chạy PG 17.10 thật; lần chạy cục bộ cùng lượt cũng đạt 58/58 với `CI=true`, không bỏ fixture.
- **Giới hạn độc lập:** grants và phép đối chiếu đều dùng ma trận nên NT-A không tự bắt lỗi ánh xạ SRS → ma trận; D-104 chấp nhận nghiệm thu bằng kiểm mẫu, không tuyên bố đã rà thủ công toàn bộ 1520 dòng. SEC-08(a)/(c) vẫn PROPOSAL; `ai.faq.ask` không có đối tượng căn để tạo ca other-unit, chống rò A2 còn kiểm ở NT-G5/S17. Seed BQL global cho hai tòa được chốt D-105, đã có ở #52.
- **Cổng CI hiện hành (#58):** preflight không có nhánh bỏ qua fixture; thiếu fixture ⇒ exit 1. Bằng chứng fixture không thay thế kiểm quan hệ thật tại `S01-2` hoặc kiểm consumer dùng `scopeFor`.
- **Tái lập:** `python tests/authz/compare_fixture.py`; `npm run test:authz`; `npm test -w apps/api -- auth`. Thiết lập DB và `CI=true` như mục lệnh kiểm phía dưới; không đặt cờ bỏ fixture.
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
- **Ghi chú hợp đồng:** brief L0A-8 còn ghi "422" cho kiểm tra đầu vào, nhưng api §3 xếp cú pháp/định dạng sai vào **400 `BAD_REQUEST`** và 422 cho quy tắc nghiệp vụ; code #40 đã theo 400. Plan đã đồng bộ bởi CR-003 A7 (#56, D-102); chữ 422 ở brief §6 và api §10.1 còn là phần văn bản cần đồng bộ qua phê duyệt tài liệu riêng. Bốn khoảng trống trên vẫn là nghĩa vụ của consumer, không tự coi đã hết vì CR. OpenAPI sinh ra là 3.0.0.
- **Tái lập:** `npm run openapi:check` và `npm test -w apps/api -- validation-openapi`.
- **Dự phòng đã dùng:** không.

## PoC-5 — Build FE (Vite)

- **Tiêu chí:** build chạy trên Node ≥ 22.12 (repo yêu cầu ≥ 22.22.2); Tailwind hoạt động; manifest/service worker và cài trên Android/iOS thuộc `L0B-7` (plan gọi `L0B-g`).
- **Kết quả đề xuất:** phần build/UI ĐẠT; phần PWA CHƯA CHẠY. D-101 chọn manifest và service worker tự viết, chỉ dùng dự phòng plugin khi người dùng đồng ý nếu PoC PWA không đạt.
- **Bằng chứng trên main:** #51 (L0A-10) có đăng nhập, shell theo vai, CSRF và ánh xạ lỗi; #60 (L0A-15) có token/component/form/bảng/cursor/lý do/ảnh/trạng thái dữ liệu, định dạng VND và ngày Việt Nam qua nửa đêm. Stack trong lockfile: Vite 8.3.4 + React 19.3.1 + Tailwind 4.3.3; không thêm gói ở #60. CI #60 xanh; API **141/141**, web **40/40**, build/typecheck/lint/format đạt. Đây là số test của cả app tại #60, không phải 40 phép thử PWA.
- **Kiểm giao diện #60:** ảnh thật [375 px](../../apps/web/src/ui/evidence/sample-375.jpg) và [1280 px](../../apps/web/src/ui/evidence/sample-1280.jpg), không tràn ngang; Enter mở hộp thoại lý do, Tab/Shift+Tab vòng trong hộp thoại, Escape trả focus về nút mở. Trang mẫu `/src/app/ui-sample.html` là entry dev riêng, không vào menu/JS production. [Hướng dẫn UI](../../apps/web/src/ui/README.md). Chưa kiểm iPhone thật hoặc máy đọc màn hình.
- **Tái lập:** `npm run build -w apps/web`.
- **Dự phòng:** chưa dùng.

## PoC-6 — Giải mã QR

- **Tiêu chí:** ≥ 19/20 mã thật mỗi thiết bị, ≤ 3 s mỗi mã, PWA qua HTTPS trên ≥ 1 iPhone và 1 Android (ngưỡng đã được người dùng chấp nhận ở D-101 Q10, chưa có số đo).
- **Kết quả đề xuất:** CHƯA CHẠY. L0A-15 đã có, nhưng HTTPS demo `L0B-11`, PWA `L0B-7` và ca QR trên thiết bị thật `L0B-8` chưa có kết quả. Ngưỡng được người dùng chấp nhận theo D-101 Q10, chưa có số đo. Không chặn đóng L0A theo brief §8; cổng trước các lát QR vẫn phải đạt theo plan.
- **Dự phòng đã được cho phép (D-101):** `BarcodeDetector` khi có; `zxing-wasm` 3.1.5 chỉ khi thiếu trên iPhone thử, tự phục vụ `.wasm`. Nhập tay QR **thiết bị** theo FR-QR-03; không suy rộng thành nhập tay QR khách. Không gắn ĐẠT khi chỉ chạy trên giả lập desktop.

## PoC-7 — Ranh giới module

- **Tiêu chí:** hai module gọi nhau qua service nhận `TxContext`, lỗi cuối luồng ⇒ không còn dòng nào; luật phụ thuộc đỏ khi thêm import ngược hoặc SQL chéo bảng; kiểm lần hai ở `S08`.
- **Kết quả đề xuất:** ĐẠT (lần một); lần hai (đính chính song song, không deadlock) thuộc `S08`.
- **Bằng chứng (PR #31):** `test/platform/poc7-tx.test.ts`: thành công 1/1/1/1 dòng, lỗi cuối luồng 0/0/0/0, handler sự kiện lỗi 0/0/0/0. `test/platform/deps-rules.test.ts`: fixture `deps-bad` báo `layer-platform`, `layer-res`, `public-api-res`; SQL chéo bảng bị bắt; `apps/api/src` thật sạch. `deps:check` = dependency-cruiser 18.6.0 + `scripts/deps/check-tables.mjs`. NT-J1…J6 đạt trên PG 17.10.
- **Tái lập:** `npm run deps:check && npm test -w apps/api -- poc7 deps-rules`.
- **Dự phòng:** không cần (gộp FEE + PAY thành BILLING không dùng).

## Lệch thiết kế / CR đã xử lý và còn mở

Đối chiếu [CR-003](../design/cr-003-l0a-deviations.md): D-102 duyệt A1…A12,
D-103 duyệt B1…B5; văn bản đã áp ở #56. Bảng giữ mã CR-A…K của báo cáo cũ để
truy vết, không phải các CR mới và không thay đổi quyết định đã duyệt. Các mục
còn mở chỉ là đề xuất/bàn giao; không sửa thiết kế APPROVED trong PR tổng hợp.

| # | Lệch | Đề xuất |
|---|---|---|
| CR-A | 401 chung, bỏ `ACCOUNT_LOCKED` | Đã áp CR-003 B1, D-103, #56; UI #51 đã nhắc khả năng tạm khóa theo D-093 |
| CR-B | Audit `auth.account_temp_locked` | Đã áp CR-003 A6/A12, D-102, #56 |
| CR-C | Chữ 422 ở brief L0A-8 và api §10.1 còn lệch code 400; api §3 và plan đã theo 400 | Phần plan đã xử lý qua CR-003 A7; đề xuất đồng bộ phần brief/api §10.1 còn lại bằng phê duyệt/CR tài liệu riêng, không đổi code hoặc quy tắc 422 nghiệp vụ |
| CR-D | Quy mô ma trận 145 × 9 = 1305 cặp, 216 cặp cấp | Đã áp CR-003 A7, #56; fixture #48/#61 đủ cặp, không còn thiếu sửa số ở security §14.1 |
| CR-E | PII Kế toán/Thủ quỹ | Đã áp CR-003 B3, D-097 Q2/D-103, #56: chỉ tên + căn, không SĐT/email |
| CR-F | Quan hệ người được giao / chủ đối tượng / FAQ | Văn bản đã áp CR-003 A8, #56; kiểm quan hệ thật vẫn là nghĩa vụ consumer, không được coi Policy vai/tòa là đủ |
| CR-G | Audit `authz.denied` cho 403/404 | Đã áp CR-003 B4, D-102/D-103, #56: giới hạn theo người/action/loại đối tượng, đếm suppressed best-effort; không coi log ứng dụng bị giới hạn theo audit |
| CR-H | Quyền theo `residency.type` | D-097 Q3 hoãn đến S01-2, chủ và thuê như nhau; không tự bổ sung quyền theo loại quan hệ ở L0A |
| CR-I | `job_queue.requested_by` | DBML đã thêm qua CR-003 B5 (D-103/#56); migration và code còn dùng payload, bàn giao PR triển khai riêng khi consumer đầu cần ở S04/S06; không ghi đã hoàn tất code |
| CR-J | `GET /jobs/{id}` | Đính chính báo cáo cũ: endpoint vốn đã có ở api §8.17; phần thiếu là thân 200 và quy tắc 404, đã bổ sung bởi CR-003 A9/#56 |
| CR-K | Chữ 422 ở plan PoC-4 | Đã áp CR-003 A7/#56, plan dùng 400; phần brief/api §10.1 còn lại theo CR-C |
| CR-L (L14-04) | security §14.1 dùng ví dụ BQT `ticket.close`, action không có trong ma trận | Còn mở, cần CR tài liệu riêng: đề xuất thay bằng BQT `ticket.update` (action có thật và BQT không được cấp). Không sửa security-design hoặc thêm action giả vào fixture; #61 DEFER sang tổng hợp này |

## Bàn giao cho lát sau

| Mục | Task đích |
|---|---|
| AUTH-RV-01 (Low): `s.created_at >= u.password_changed_at` giữ phiên cùng timestamp; thêm test biên khi có đổi/reset mật khẩu | `L0B-1` (đặt lại: thu hồi tường minh) và PR code CR-004 (đổi mật khẩu, NT-F9/F11; D-107) |
| `trust proxy` (IP đúng sau reverse proxy; HMAC IP phụ thuộc) | `L0B-3` / `L0B-11` |
| Kiểm `building_id` của đối tượng ở phạm vi `unit` (Policy chỉ biết unit đã tải) | `S01` |
| Bộ quét `deps:check` có giới hạn: bỏ sót nối bằng dấu phẩy, `sql.table`; chỉ bắt literal | theo dõi, cải tiến khi gặp |
| `JobWorker` chưa khởi động trong `main.ts` (`start()/stop()` sẵn) | `L0B-2` (brief L0B §6), trước `S04` / `S06` |
| Cột `requested_by` cho `job_queue`: DBML đã duyệt/áp (D-103), migration + bỏ khóa payload chưa làm | PR triển khai riêng khi consumer đầu cần, `S04` / `S06` |
| L4-03: trùng `dedupe_key` trả id job của người khác ⇒ use case phải trả trạng thái nghiệp vụ hoặc 409, không trả job id; quyền xem job là PROPOSAL | `S06` |
| L4-12: con cuối cùng phải khóa hàng cha/lô trước khi đặt `fee_batch.issue_state='issued'` | brief `S06` |
| L4-18: heartbeat mở giao dịch mỗi job cùng pool 10 kết nối (timeout kết nối 2 s) chung với HTTP ⇒ pool riêng cho worker | `S06-4` |
| L4-19: `query_timeout: 2000` áp cho mọi câu, chunk phát hành/`retention.sweep` có thể vượt ⇒ timeout riêng cho handler job | `S06-4` |
| L6-10: seed `BQL_HEAD` global cho hai tòa | Đã có ở #52 và người dùng chốt D-105/#62; không còn câu hỏi seed mở |
| `scopeFor` bắt buộc dùng trong mọi truy vấn danh sách (lọc theo phạm vi) | mọi lát có list |
| Tham số số trong đường dẫn dùng `ParseIntPipe` | mọi lát |
| DTO lồng nhau cần `@ValidateNested()` + `@Type()` | mọi lát |
| `npm ls` thoát mã 1 vì override TypeScript cho `openapi-typescript` (transitive, vô hại) | ghi nhận |
| Biến Scarf telemetry cũng phải đặt trong Dockerfile | `L0B-10` |
| Node cục bộ phải ≥ 22.22.2 | Máy đã nâng 22.23.2 trong lượt L0A-10; người chạy mới vẫn kiểm `node --version`, CI dùng `.nvmrc` |
| ~~`npm audit`: 2 high (multer)~~ — đã xử lý: overrides multer 2.5.0 (D-095, PR #43) | xong |
| Từ chối tự phê duyệt (L0A-7) không để lại audit vì giao dịch rollback; cần audit ở lớp controller/exception | consumer đầu tiên của approval |
| Fixture NT-A bắt buộc, thiếu phải làm cổng CI thất bại | Đã gỡ cờ ở #58, preflight không có nhánh bỏ qua; giữ cổng này ở mọi lát |
| Ví dụ `ticket.close` không tồn tại trong security §14.1 (L14-04/CR-L) và chữ 422 còn lại (CR-C) | PR đồng bộ tài liệu sau phê duyệt CR; không tự sửa APPROVED |
| DS-1: phần tầng/căn/diện tích và thay person_id/unit_id giữ chỗ bằng FK thật | `S01`, theo bàn giao seed #52 |
| Tải ảnh: nối ImagePicker với FILE API, kiểm quyền/purpose/magic bytes vẫn ở máy chủ | Consumer nghiệp vụ đầu tiên sau nền #49/#60, trong brief lát tương ứng |
| Dọn `file_object` chưa gắn đối tượng sau 24 giờ (PROPOSAL, L0A-9 hoãn) | Lát có job retention (`S13`) hoặc consumer đầu tiên của FILE |
| Máy chủ không xóa EXIF (ngoài SRS, CR-003/security §10): giới hạn riêng tư đã biết; muốn xóa phải có CR yêu cầu | ghi nhận |
| Giới hạn 5/10 MB chưa đo với ảnh điện thoại thật (D-103 ghi UNKNOWN) | `L0B-8` hoặc consumer ảnh đầu tiên |
| Benchmark chunk 10/50/100 với ~1.000 căn (khung `chunk-bench.ts`, chưa có số đo) | `S06-4` |

## Đối chiếu đầu ra 15 task L0A

| Task | Bằng chứng trên main / phần còn lại |
|---|---|
| L0A-1 | #22: monorepo, Compose dev, health/ready |
| L0A-2 | #28: SQL-first, DB roles/GRANT, PoC-1 |
| L0A-3 | #31: Clock/transaction/audit/idempotency/event bus, PoC-7 |
| L0A-4 | #38: JobQueuePort + SKIP LOCKED; PoC-2 theo dự phòng |
| L0A-5 | #34: phiên DB/CSRF/khóa tạm, NT-F; AUTH-RV-01 còn ở L0B-1 |
| L0A-6 | #39: Policy/Guard/harness, phạm vi tòa/căn qua stub |
| L0A-7 | #41: approval/maker-checker, NT-D1…D3 |
| L0A-8 | #40: ValidationPipe/OpenAPI/client; PoC-4 có điều kiện consumer |
| L0A-9 | #49: FILE và NT-B7, giới hạn tệp đã chốt D-103 |
| L0A-10 | #51, review #53: login/shell/CSRF/lỗi, sửa L10-01 |
| L0A-11 | #52: seed tổng hợp tất định; BQL global được chốt D-105 |
| L0A-12 | #24: GitHub Actions; #58 làm fixture bắt buộc |
| L0A-13 | #42 là bản tổng hợp đầu; bản cập nhật cuối là PR #63, không tự ghi task/lát đã đóng |
| L0A-14 | #48, review #57, sửa Low #61; NT-A2 được người dùng chấp nhận D-104/#62 |
| L0A-15 | #60: UI kit, trang dev, test và ảnh 375/1280 px |

Các PR đã merge không đồng nghĩa các ô re-check của review tự được điền. Re-check
các sửa Low của #61 đã được reviewer điền trong `docs/reviews/claude-l0a-14.md`
(PR #65). Quyền đóng L0A tách khỏi thao tác merge.

## Lệnh kiểm đề xuất cho TASK-009

Theo `AGENTS.md` Tooling và CI hiện hành; không sửa AGENTS/CI hoặc thêm gói trong
PR này (queue §3.4b). Đầu ra "AGENTS Tooling" của brief §6 đã có sẵn trên `main`. Các lệnh dưới đây là hướng dẫn tái lập, không phải tất cả
đều được chạy mới trong lượt sửa tài liệu này.

1. `node --version`; `npm ci`; `npm run env:init`; `docker compose up -d db`.
   Đợi healthy. Chỉ chọn DB dev/test riêng và không in/commit `.env`.
2. `npm run db:reset`; `node db/seed/verify-deterministic.mjs` (script tự reset
   hai lần và so dữ liệu trừ password_hash); `npm run db:migrate` (lần sau không
   áp thêm); `npm run db:types:check`. CI còn so schema dump hai lần, exit diff 0.
3. `npm run lint`; `npm run typecheck`; `npm run format:check`;
   `npm run deps:check`; `npm run build`; `npm run openapi:check`.
4. Đặt `CI=true` để thiếu DB phải thất bại, rồi `npm test`;
   `python tests/authz/compare_fixture.py`; `npm run test:authz`.
   PowerShell: `$env:CI='true'`. Không đặt cờ bỏ fixture; tránh báo PASS nếu
   integration test bị skip vì chưa thiết lập DB.
5. `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`;
   `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs`;
   `python .claude/skills/decision-log-keeper/scripts/declog.py check` với
   `PYTHONIOENCODING=utf-8`; `git diff --check`.

## Điều kiện đóng L0A (đã đóng, D-106)

| Điều kiện brief §8 | Trạng thái tại bản tổng hợp này | Hành động tiếp |
|---|---|---|
| Đủ 15 task merge | 14 task khác đã có đầu ra; L0A-13 có bản đầu #42, bản cập nhật cuối là PR #63 | Review/merge PR tổng hợp, không tự đánh dấu hoàn tất trước merge |
| PoC-1…4, PoC-7 và build PoC-5 | Đã có kết quả/bằng chứng ở trên; PoC-4 giữ 4 nghĩa vụ consumer, PoC-2 dùng dự phòng đã chốt D-097 | Người dùng xem kết luận và giới hạn, chốt PoC-3 ĐẠT cùng Q7; PWA/QR làm ở L0B-7/8 theo D-101 |
| CI xanh trên main | PASS run sau #62: [41176127446](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41176127446), gồm mã #60/#61 và quyết định #62 | Vẫn phải xanh trên main chứa bản tổng hợp sau merge, không dùng CI PR thay thế |
| db:reset lặp lại được | CI #60/#61/#62 xanh với bước reset/so schema hai lần và kiểm seed tất định; không phải đo lại cục bộ ở lượt docs | Giữ nguyên kiểm này ở CI/main |
| Re-check Low L0A-14 (#61) (không thuộc brief §8, nên làm trước Q7) | Đã điền trong `docs/reviews/claude-l0a-14.md`, PR #65 | Không còn việc |
| Người dùng xác nhận đóng L0A | **ĐÃ CÓ** (D-106, 31/10/2026, sau merge #63): đóng L0A, chốt PoC-3 ĐẠT | Bắt đầu L0B theo D-101, `docs/handoff/codex/queue-l0b.md` |

**Đề xuất trước D-106 (đã thực hiện ở D-106):** nếu
người dùng duyệt Q7, ghi quyết định đóng L0A, chốt PoC-3 ĐẠT, cùng các điều kiện
bàn giao còn lại (PoC-4, quan hệ thật S01, PWA/QR L0B-7/8, CR-C/CR-L, requested_by S04/S06).
Không thêm quyết định hoặc chuyển sang code L0B chỉ từ bản đề xuất này.

## Bằng chứng xác minh ở lượt tổng hợp cuối

Ngày kiểm 31/10/2026; baseline là main sau merge #60/#61/#62. Đã kiểm trạng thái
merged của ba PR và đọc kết quả từng bước [CI main 41176127446](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41176127446):
checks **SUCCESS**, từ 13:20:47 đến 13:22:51 giờ Việt Nam. Đây là CI trên baseline
chứa mã thật, không phải kết quả chạy ứng dụng cục bộ mới của PR tài liệu.

- PASS lint/typecheck/format/deps/build; migration reset hai lần so schema không
  lệch; seed tất định; migrate lần hai không thêm migration; types/OpenAPI/client
  không cũ; toàn bộ test app và cổng NT-A; repo check. Các bước đều SUCCESS.
- Log CI: seed hai lần có cùng snapshot **6341 byte** (trừ password_hash);
  `NT-A pairs run: smoke 21, slips 0; fixture L0A-14 1520, slips 0`.
  API 14 tệp test đạt, web 4 tệp đạt, NT-A 5 tệp đạt; không dùng smoke 21 thay
  cho 1305 cặp/1520 ca fixture thật.
- PASS cục bộ `python tests/authz/compare_fixture.py`: 1305/1305 cặp, 1520 ca,
  0 lệch/thiếu/lỗi. Đọc workflow/preflight xác nhận không còn nhánh bỏ fixture.
- Kết quả kiểm tài liệu (trace lint/decision-log/secret scan/diff) của bản
  tổng hợp này ghi trong PR; không đưa test chưa chạy thành PASS.
- NOT RUN cục bộ trong lượt docs: build/test app/reset DB, benchmark ~1000 căn,
  PWA/QR/iPhone/Android, máy đọc màn hình. CI và bằng chứng #60/#61 được dẫn riêng,
  không thay các phép đo thiết bị/thực địa chưa thực hiện.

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

Q1…Q8 ở trên giữ nội dung lịch sử D-097. Khi đọc trạng thái hiện tại dùng bảng
tóm tắt/điều kiện đóng và D-102…D-105: CR-003 đã áp ở #56; NT-A2/seed đã chốt ở
#62. Riêng Q4 không được dùng để tự nâng nhãn giá trị cửa sổ audit thành quyết
định mới: D-103 vẫn ghi giá trị cửa sổ là PROPOSAL. Q7 được người dùng
xác nhận đóng lát ở D-106 (31/10/2026).

## Checkpoint

- **Đã xong:** cập nhật PoC-3/5 từ #48/#51/#58/#60/#61/#62; đối chiếu 15 task, CR-003 và L14-04; đề xuất lệnh kiểm/bàn giao; xác nhận CI main sau #62 SUCCESS, fixture 1305/1305 cặp/1520 ca/0 lệch.
- **Quyết định:** không ghi mới hoặc đổi APPROVED; dẫn D-095/D-097/D-101…D-105. Kết luận tổng hợp bổ sung là PROPOSAL, L0A chưa đóng.
- **Câu hỏi mở:** Q7 (đóng L0A); CR-C/CR-L cần đồng bộ tài liệu riêng; các nghĩa vụ consumer và PWA/QR theo bảng bàn giao. Re-check Low #61 đã xong (`docs/reviews/claude-l0a-14.md`, PR #65).
- **Đóng L0A (31/10/2026):** người dùng duyệt Q7 (D-106) sau merge #63; PoC-3 ĐẠT; bảng bàn giao là việc của các lát sau. Các câu "chưa đóng" ở trên và các dòng Checkpoint còn lại là hồ sơ trước khi đóng. Bằng chứng: CI `main` sau merge #63 [41180353600](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41180353600) success tại `accfa2a`.
- **Bước tiếp (trước D-106):** reviewer xem PR tổng hợp này → merge theo quyền người dùng → CI main xanh → xin người dùng quyết định Q7 riêng; sau khi đóng L0A mới làm các task L0B đủ phụ thuộc. Codex không tự merge PR mới này hoặc tự đóng lát.
