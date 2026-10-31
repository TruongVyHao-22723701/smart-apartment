# CR-003 — Gom các lệch giữa code L0A và bộ thiết kế Gate 3

**Trạng thái:** ĐÃ DUYỆT ngày 31/10/2026 — loại A theo D-102, loại B theo D-103; đã áp văn bản ở PR #56 (xếp chồng trên PR #54). Bản gốc dưới đây giữ nguyên làm hồ sơ đề xuất; mục A12 thêm khi review R56-03; khóa giới hạn B4 sửa theo R56-02.
**Ngày:** 31/10/2026 · **Nhánh:** `claude/l0a-13-design-cr` (từ `main` @ `51f765b`) · **Tác giả:** Claude (Sonnet 5.5)
**Đánh số:** `docs/requirements/change-request-cr-002-v0.1.md` đã dùng số CR-002 (CR của SRS), nên CR này lấy số kế tiếp **CR-003** (grep `CR-003` = 0 kết quả trước khi tạo). Tệp: `docs/design/cr-003-l0a-deviations.md`.
**Gốc:** bộ `docs/design/*` APPROVED (D-084); chỉ sửa qua CR có người dùng duyệt (`AGENTS.md`). Code L0A (#28…#52) đã lệch ở một số chỗ và được ghi "CR ở L0A-13" (D-093, `docs/poc/poc-results-v0.1.md` mục "Lệch thiết kế / CR đề xuất").

## 1. Tóm tắt

17 lệch: **12 loại A (chỉ đồng bộ tài liệu)** và **5 loại B (đổi hành vi, cần người dùng duyệt)**. Bảng dưới là chỉ mục; chi tiết từng lệch ở §3 và §4.

- **A** = tài liệu chỉ đuổi kịp điều đã build/đã chốt, không đổi hành vi người dùng thấy; duyệt gộp một lần.
- **B** = văn bản mới đổi hành vi, bảo mật, dữ liệu hoặc con số chưa duyệt; duyệt riêng từng mục. Mục B nào đã có quyết định (D-xxx) thì ghi rõ: quyết định đã có, CR chỉ xin duyệt **văn bản** sửa tài liệu APPROVED.

| # | Chủ đề | Loại | Tài liệu bị ảnh hưởng | Căn cứ |
|---|---|---|---|---|
| A1 | Hàng đợi: pg-boss không đạt, dùng `SKIP LOCKED`; `job_queue` khớp DBML | A | gate3-closure §3, sequence-detailed SQ-1, plan SQ-1/DN-4 | PoC-2, #38 |
| A2 | `role_assignment.valid_to` tính bao gồm + CHECK | A | DBML note, data-model §3 | D-093(b) |
| A3 | `file_object`: FK/CHECK thêm so với DBML | A | DBML `file_object` + Ref | #49 |
| A4 | Bảng L0A khác: ràng buộc thêm so với DBML | A | DBML (`approval_request`, `role_assignment`, `user_account`, `audit_log`, `job_queue`) | #34, #41, #38 |
| A5 | Mã 422 `FILE_TYPE_NOT_ALLOWED`, `FILE_TOO_LARGE` (+413/415) | A | api §3 | #49 |
| A6 | Sự kiện audit `auth.account_temp_locked` | A | security §8 | #34 |
| A7 | Số cặp ma trận 1.305; chữ "422" của PoC-4 | A | security §14.1; plan §5.3 | #36, #40 |
| A8 | Quan hệ "người được giao" thiếu trong security §4 | A | security §4 | #39 |
| A9 | `GET /jobs/{id}`: thân phản hồi, quy tắc 404 | A | api §8.17 | #38 |
| A10 | D-099 BQL thu hồi QR: còn thiếu ở ui-flows | A | ui-flows (BQL), security SEC-08 | D-099 |
| A11 | D-100 shell mặc định khi nhiều vai trò | A | ui-flows §2 | D-100 |
| A12 | Action audit L0A thiếu trong security §8 (thêm khi review R56-03) | A | security §8 | R54-02, R56-03 |
| B1 | Bỏ `ACCOUNT_LOCKED`, đăng nhập sai luôn 401 chung | B | api §3, ui-flows §5 | D-093(a) |
| B2 | Giới hạn tệp 5 MB ảnh / 10 MB tài liệu | B | security §10, api §8.15 | PROPOSAL #49 |
| B3 | Kế toán/Thủ quỹ chỉ thấy tên + căn (không SĐT che một phần) | B | security §9 | D-097 Q2, A30 |
| B4 | Giới hạn tần suất ghi `authz.denied` + đếm `suppressed` | B | security §3 b.9, §8; api §2 | D-097 Q4, A31 |
| B5 | Cột `job_queue.requested_by` (đang nằm trong `payload`) | B | DBML `job_queue`, data-model | D-097 Q6 |

Hai đối chiếu người dùng yêu cầu mà kết quả **khác** giả định ban đầu:
- Enum `data_origin` **đã có** trong DBML (`docs/design/dbml/smart-apartment.dbml:253`, cùng ba giá trị `real/synthetic/simulated` với migration), nên không phải lệch; chỉ thiếu FK/CHECK (A3).
- `GET /jobs/{id}` **đã có** trong api §8.17 (`api-contract-v0.1.md:391`); mục CR-J của `poc-results` ghi "không có" là chưa chính xác. Lệch thật chỉ là thân phản hồi và quy tắc 404 (A9).

## 2. Phương pháp và phạm vi

Đã đọc: `docs/plan/STATE.md`; `research/decision-log.md` D-089…D-099 (D-100 chỉ có trên nhánh `claude/review-l0a-10`, dòng 108, PR #53 — chưa vào `main`); `docs/poc/poc-results-v0.1.md`; `docs/reviews/codex-l0a-{1,2,3,5}.md`; `docs/reviews/claude-l0a-10.md` (nhánh `claude/review-l0a-10`); 8 migration trong `db/migrations/` đối chiếu `docs/design/dbml/smart-apartment.dbml`; code `apps/api/src` ở các chỗ dẫn. **Không chạy** code, test hay PlantUML/dbdiagram; DBML không parse lại. Số dòng là của `main` @ `51f765b`.

## 3. Loại A — chỉ đồng bộ tài liệu

### A1. Hàng đợi (SQ-1) và `job_queue`
- **Tài liệu:** `gate3-closure-v0.1.md` §3 hàng "Hàng đợi" (dòng 70) và SQ-1 (dòng 51); `sequence-detailed-v0.1.md` §SQ-1 (dòng 38, 102); `implementation-plan-v0.1.md` hàng SQ-1 (dòng 87) và DN-4 (dòng 103, 238).
- **Hiện trạng:** `db/migrations/20261031100000_platform_job_queue.sql` dựng `job_queue` đúng DBML (`dbml:1494-1517`): đủ 16 cột, cùng kiểu và mặc định, `dedupe_key` UNIQUE, ba chỉ mục (`job_queue_claim_idx (status, run_at)`, `ix_job_reaper` partial `WHERE status='running'`, `job_queue_parent_idx`), FK `parent_job_id`. **Khớp DBML về cột/kiểu/khóa/chỉ mục.** Thêm so với DBML (không thêm cột): CHECK `payload` là object (dòng 12), `attempts >= 0`, `max_attempts >= 1`, CHECK nhất quán lease/`status` (dòng 27) và `finished_at` (dòng 31). Thuộc A4.
- **Văn bản đề xuất:** thêm vào `gate3-closure` §3 và `sequence-detailed` SQ-1 một dòng: "Kết quả PoC-2 (30/10/2026, D-097 Q1): pg-boss 12.38.0 không đạt điều kiện 5 (khử trùng sau `done`) và 7 (cha/con cộng dồn `result`); chọn dự phòng tự dựng `SKIP LOCKED` trên `job_queue` sau `JobQueuePort`. DBML giữ nguyên." Ở plan: đánh dấu SQ-1 "đã chốt: tự dựng", DN-4 "không phát sinh" (DN-4 chỉ phát sinh khi pg-boss đạt).
- **Bằng chứng:** `docs/poc/poc-results-v0.1.md` PoC-2 (dòng 33-39); PR #38; `apps/api/test/platform/jobs/job-queue.test.ts` 8/8; D-097 Q1.
- **Ảnh hưởng:** thấp; không đổi DBML, không đổi API.

### A2. `role_assignment.valid_to` bao gồm ngày cuối
- **Tài liệu:** DBML `Table role_assignment` (cột `valid_to`); `data-model-v0.1.md` mục IAM; `security-design-v0.1.md` §3 (bước tính vai trò hiệu lực).
- **Hiện trạng:** hiệu lực là `[valid_from, valid_to]`: `apps/api/src/auth/policy/actor.loader.ts:17,41` (`valid_to >= today`, ngày kinh doanh Việt Nam), `apps/api/src/auth/auth.service.ts:163,178`. Migration `20261030180000_auth_iam.sql:60` thêm `CHECK (valid_to IS NULL OR valid_to >= valid_from)` và `COMMENT ON COLUMN role_assignment.valid_to`. DBML không nói bao gồm hay loại trừ.
- **Văn bản đề xuất:** DBML note của `valid_to`: "ngày kết thúc, có tính (hiệu lực [valid_from, valid_to], như residency FR-RES-05; D-093); CHECK valid_to >= valid_from." `data-model` thêm một dòng cùng ý ở bảng quy tắc IAM.
- **Bằng chứng:** D-093(b) (USER DECISION 31/10/2026); `docs/reviews/codex-l0a-5.md` mục 5; PR #34.
- **Ảnh hưởng:** thấp; DBML trước đó im lặng nên đây là làm rõ.

### A3. `file_object`: FK và CHECK thêm so với DBML
- **Tài liệu:** DBML `Table file_object` (`dbml:425-439`) và khối Ref (`dbml:1549`).
- **Hiện trạng:** `db/migrations/20261031120000_files_file_object.sql` — cột, kiểu, mặc định, `storage_key` UNIQUE khớp DBML. Thêm: FK `building_id → building(id)` (dòng 12); FK `uploaded_by → user_account(id)` (dòng 19, **đã có** Ref trong DBML `dbml:1549`); CHECK `sha256 ~ '^[0-9a-f]{64}$'` (dòng 14); CHECK `size_bytes > 0` (dòng 16); index `file_object_uploaded_by_idx (uploaded_by, created_at)`; GRANT chỉ `SELECT, INSERT` và `UPDATE (deleted_at)` (dòng 32-33). Enum `data_origin` (dòng 8) trùng DBML `dbml:253`.
- **Văn bản đề xuất:** thêm vào DBML: `Ref: file_object.building_id > building.id`; trong khối `Table file_object` thêm `indexes { (uploaded_by, created_at) }` và vào note: "sha256 là 64 ký tự hex thường; size_bytes > 0; sa_app chỉ UPDATE được deleted_at; không có cột 'đã gắn' (AF-014): module dùng tệp quyết định bằng `FileAttachPort.claim`." Cập nhật số quan hệ trong `data-model` (hiện 147 ở rev.4).
- **Bằng chứng:** PR #49; STATE.md dòng 2 ("đồng bộ DBML … CR khi rà DBML"); `apps/api/src/files/file.service.ts`.
- **Ảnh hưởng:** thấp; chỉ tài liệu. Ràng buộc đã chạy trong CI.

### A4. Ràng buộc thêm ở các bảng L0A khác
Cột và kiểu khớp DBML; chỉ có ràng buộc thêm, đều thắt chặt hơn DBML và đều kèm test.

| Bảng | Thêm so với DBML | Vị trí code |
|---|---|---|
| `approval_request` | FK `building_id` (không có Ref trong DBML); CHECK `step IN (1,2)`, `round >= 1`; CHECK trạng thái ↔ `decided_by/decided_at/reason` (dòng 25-30); trigger `sa_approval_request_guard` (dòng 50-107) giữ máy trạng thái và maker-checker; GUC `sa.separation_disabled` chỉ do service đặt trong giao dịch khi cấu hình tắt tách quyền; `cancelled` cho phép `decided_by` NULL (hệ thống hủy, ví dụ hết cư trú) | `20261031110000_platform_approval_request.sql`; `apps/api/src/platform/approval/pg-approval.service.ts:225,241` |
| `role_assignment` | CHECK hình dạng theo `scope` (`global` ⇒ không tòa/căn; `building` ⇒ có tòa; `unit` ⇒ có căn), dòng 56-59 | `20261030180000_auth_iam.sql` |
| `user_account` | chỉ mục UNIQUE `lower(login_id)` thay vì UNIQUE thường (DBML note đã nói "không phân biệt hoa thường"); `failed_count >= 0` | `20261030180000_auth_iam.sql:22` |
| `audit_log` | FK `actor_user_id → user_account` bổ sung sau L0A-5 (đã có Ref `dbml:1650`); FK `building_id` (chưa có Ref trong DBML) | `20261030150200_platform_audit_log.sql:13`, `…auth_iam.sql` cuối tệp |
| `job_queue` | CHECK liệt kê ở A1 | `20261031100000_platform_job_queue.sql` |

- **Văn bản đề xuất:** thêm các Ref còn thiếu (`approval_request.building_id`, `file_object.building_id`, `audit_log.building_id`) và một dòng note cho từng ràng buộc ở bảng trên; ở note của `approval_request` thay "kiểm ở service + trigger" bằng mô tả đúng cơ chế trigger + GUC, nêu rõ GUC là lớp phòng thủ thứ hai, không phải kiểm soát truy cập (`sa_app` đặt được).
- **Bằng chứng:** D-097 Q5 (chấp nhận trigger, `sa.separation_disabled`, `cancelled` với `decided_by` NULL, `step_role` bước 2 = `BQT_REP`); PR #41, #34, #28; `docs/reviews/codex-l0a-5.md` mục 4 (FK `person`/`unit` chờ S01 là có chủ ý, **không** thuộc CR này).
- **Ảnh hưởng:** thấp. Không dòng nào trong DBML sai, chỉ thiếu.

### A5. Mã lỗi 422 của tệp (và 413/415)
- **Tài liệu:** `api-contract-v0.1.md` §3 hàng 422 (dòng 62) và đoạn ghi chú dòng 67.
- **Hiện trạng:** `apps/api/src/files/files.controller.ts:54` trả 422 `FILE_TYPE_NOT_ALLOWED`; `files.controller.ts:60-70` đổi lỗi quá cỡ của multer (413 trong Nest) thành 422 `FILE_TOO_LARGE`; `apps/api/src/files/file.service.ts:126,135` kiểm lại ở service (magic bytes, giới hạn theo `purpose`). Ngoài ra `apps/api/src/platform/errors/problem.filter.ts:21-22` ánh xạ 413 và 415 chưa qua `files.controller` về 400 `BAD_REQUEST`, mà api §3 không có hàng 413/415.
- **Văn bản đề xuất:** (1) hàng 422 thêm `FILE_TYPE_NOT_ALLOWED` (loại/MIME/magic bytes không khớp `purpose`), `FILE_TOO_LARGE` (vượt giới hạn của `purpose`); (2) thêm câu: "Thân yêu cầu quá lớn hoặc `Content-Type` không hỗ trợ ngoài `POST /files` ⇒ 400 `BAD_REQUEST`."
- **Bằng chứng:** PR #49; STATE.md ("mã 422 FILE_* vào api §3").
- **Ảnh hưởng:** thấp; client sinh từ OpenAPI đã thấy các mã này.

### A6. Sự kiện audit `auth.account_temp_locked`
- **Tài liệu:** `security-design-v0.1.md` §8 hàng "Bảo mật" (dòng 253).
- **Hiện trạng:** `apps/api/src/auth/auth.service.ts:109` ghi `auth.account_temp_locked` (người thực hiện NULL = hệ thống) khi vượt ngưỡng sai; danh mục §8 chỉ có `auth.login_success`, `auth.login_fail`, `auth.logout`, `auth.session_revoked`, `authz.denied`.
- **Văn bản đề xuất:** thêm `auth.account_temp_locked` (khóa tạm do vượt ngưỡng đăng nhập sai; đối tượng `user_account`; không ghi tên đăng nhập nhập sai).
- **Bằng chứng:** `poc-results` CR-B; PR #34; `docs/reviews/codex-l0a-5.md`.
- **Ảnh hưởng:** thấp.

### A7. Số cặp ma trận và chữ "422" của PoC-4
- **Tài liệu:** `security-design-v0.1.md` §14.1 dòng 337; `implementation-plan-v0.1.md` §5.3 PoC-4.
- **Hiện trạng:** dòng 337 ghi "1.260 cặp ở rev.1" dù dòng 198 và `permission-matrix.json` cho 145 × 9 = 1.305 cặp (216 cấp). PoC-4 trong plan ghi lỗi kiểm tra đầu vào là "422"; api §3 dòng 55 xếp sai định dạng vào **400 `BAD_REQUEST`** và code đã theo đó (commit `5656874`, `poc-results` dòng 60).
- **Văn bản đề xuất:** security §14.1: "1.305 cặp (số sinh tự động ở dòng Quy mô)". Plan §5.3 PoC-4: "lỗi 400 `BAD_REQUEST` theo api §3". Chữ brief `slice-00-l0a.md` sửa ở PR riêng (nằm ngoài CR này, `docs/handoff/` không thuộc phạm vi).
- **Bằng chứng:** `poc-results` CR-C, CR-D, CR-K; PR #36, #40.
- **Ảnh hưởng:** không; đúng chính tả số liệu.

### A8. Quan hệ "người được giao" trong security §4
- **Tài liệu:** `security-design-v0.1.md` §4 (bảng quan hệ sở hữu, dòng 57…).
- **Hiện trạng:** §4 thiếu quan hệ cho `ticket.read_assigned`, `work_order.*`, `checklist.submit`, `asset_qr.scan`, `incident.log_assigned`, `incident.confirm_recovery`, `incident.assign_when_bql_absent`, và dòng cho `person.read_own`, `unit.read_own`, `ai.faq.ask`. Policy L0A chỉ kiểm vai trò + tòa (`apps/api/src/auth/policy/`); service module sau phải kiểm quan hệ.
- **Văn bản đề xuất:** bổ sung các dòng đó vào §4: "người được giao" = `assignee_id` của đối tượng (hoặc ca/thiết bị được giao), kiểm ở service của module sở hữu đối tượng; Policy giữ vai trò + tòa.
- **Bằng chứng:** `poc-results` CR-F; PR #39 (L0A-6).
- **Ảnh hưởng:** thấp; hiện chưa có consumer, ghi trước cho lát S01+.

### A9. `GET /jobs/{id}`: thân phản hồi và quy tắc 404
- **Tài liệu:** `api-contract-v0.1.md` §8.17 (dòng 387-393). Endpoint **đã có**; ghi chú rev.3 đã mô tả trạng thái tổng hợp từ job con.
- **Hiện trạng:** `apps/api/src/platform/jobs/jobs.controller.ts:39-56` trả `{id, kind, status, result, children{total,active,done,failed,dead}, created_at, finished_at}`; người không phải người yêu cầu, và job không có người yêu cầu (cron), nhận **404** `NOT_FOUND` (dòng 45-47) để không dò được id.
- **Văn bản đề xuất:** §8.17 thêm đoạn: "Thân 200: `id`, `kind`, `status`, `result`, `children{total,active,done,failed,dead}`, `created_at`, `finished_at`. Chỉ người đã yêu cầu job xem được; người khác và job hệ thống (cron) ⇒ 404." Gạch bỏ mục CR-J "không có trong api §8.17" ở `poc-results` khi cập nhật tài liệu đó.
- **Bằng chứng:** `poc-results` CR-J (cần đính chính); PR #38; D-097 Q6.
- **Ảnh hưởng:** thấp. Quyền xem job là PROPOSAL, nên đây là bản ghi cho khớp code, không phải quyết định mới (người yêu cầu dựa vào `requested_by`, xem B5).

### A10. D-099 — BQL thu hồi QR trong tòa mình
- **Tài liệu:** SRS §3 (đã sửa, rev.3), `security-design-v0.1.md` dòng 192 và SEC-08 dòng 474 (đã ghi "hàng 18 đã chốt D-099"), `permission-matrix.json` (có `access_pass.revoke` cho BQL), api §8.x `POST /access-passes/{id}/revoke` (dòng 294) — **đều đã khớp**. Chỉ còn `ui-flows-v0.1.md`: UF-R5 (dòng 91, 263) chỉ mô tả thu hồi bởi cư dân; không có màn hình/luồng cho BQL thu hồi QR của người khác.
- **Hiện trạng:** chưa có code (QR thuộc lát S10+); L0A-14 đã đưa D-099 vào fixture NT-A (PR #48).
- **Văn bản đề xuất:** `ui-flows` thêm một dòng ở luồng BQL (UF-B*): "Thu hồi QR khách/shipper trong tòa mình: danh sách QR của tòa (`GET /access-passes`, `access_pass.read`) → [Thu hồi ngay] (`POST /access-passes/{id}/revoke`, `access_pass.revoke`); tòa khác ⇒ 404; Hành chính/CSKH không có nút." Ở security SEC-08 chuyển mục (b) từ "câu hỏi mở" thành "đã chốt (D-099)".
- **Bằng chứng:** D-099; SRS rev.3; PR #48.
- **Ảnh hưởng:** thấp; quyết định đã có, đây chỉ là đuổi kịp ở ui-flows.

### A12. Action audit của code L0A thiếu trong security §8
- **Tài liệu:** `security-design-v0.1.md` §8.
- **Hiện trạng:** code ghi `file.upload` (`apps/api/src/files/file.service.ts:178`), `approval.request` (`pg-approval.service.ts:148`), `separation_disabled` (`:253`), `approval.cancel` (`:360`); danh mục §8 không có.
- **Văn bản đề xuất:** thêm hàng "Nền tảng (L0A)" vào §8 cho bốn action.
- **Bằng chứng:** review R54-02, R56-03; PR #28, #41, #49.
- **Ảnh hưởng:** thấp.

### A11. D-100 — shell mặc định khi có nhiều vai trò
- **Tài liệu:** `ui-flows-v0.1.md` §2 dòng 52 ("thấy bộ chọn 'Vào với tư cách…'").
- **Hiện trạng:** `apps/web/src/app/` (nhánh `codex/l0a-10-web-shell`, PR #51) mở shell của vai trò đầu theo thứ tự §2 (nhân viên kiêm cư dân vào Cư dân trước); người dùng đổi shell bằng bộ chọn. Chỉ là tiện lợi UI (ui-flows U1), không thay kiểm quyền phía server. D-100 nằm trên nhánh `claude/review-l0a-10` (PR #53), **chưa vào `main`**.
- **Văn bản đề xuất:** dòng 52 thêm: "Mặc định mở shell của vai trò đứng đầu theo thứ tự bảng này; người dùng đổi bằng bộ chọn. Chọn tòa/căn cụ thể làm ở lát RES (S01). Lọc shell chỉ là tiện lợi UI, quyền vẫn do server."
- **Bằng chứng:** D-100 (USER DECISION 31/10/2026); `docs/reviews/claude-l0a-10.md` L10-08.
- **Ảnh hưởng:** thấp. **Phụ thuộc:** CR này chỉ nên merge sau khi PR #53 vào `main` để D-100 có thật trong decision-log.

## 4. Loại B — đổi hành vi, cần người dùng duyệt

### B1. Bỏ `ACCOUNT_LOCKED`; đăng nhập sai luôn 401 chung
- **Tài liệu:** `api-contract-v0.1.md` §3 dòng 56 (hàng 401 liệt kê `UNAUTHENTICATED`, `ACCOUNT_LOCKED`); `ui-flows-v0.1.md` §5 dòng 195 (hàng "401 `ACCOUNT_LOCKED`" → màn hình "Tài khoản tạm khóa…"). `security-design` §6 dòng 211 đã nói "phản hồi lỗi không phân biệt" nên **không cần sửa**.
- **Hiện trạng:** `apps/api/src/auth/auth.service.ts:30-39` (`LOGIN_FAILED`): mọi lần thất bại — tên sai, mật khẩu sai, khóa tạm, tài khoản không `active` — trả cùng 401 `UNAUTHENTICATED`, thông điệp "Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đang tạm khóa. Hãy thử lại sau.". Không có mã `ACCOUNT_LOCKED` trong `apps/api/src`. Việc khóa vẫn xảy ra và ghi audit (A6). FE (`apps/web`, PR #51) hiển thị câu cố định, mất ý "có thể đang khóa" (review L10-01).
- **Văn bản đề xuất:** (1) api §3 hàng 401: chỉ `UNAUTHENTICATED`, thêm câu: "Đăng nhập thất bại vì bất kỳ lý do nào, kể cả khóa tạm, trả 401 `UNAUTHENTICATED` với cùng thông điệp, nhắc khả năng đang tạm khóa; không tiết lộ tài khoản có tồn tại hay đang khóa (NFR-01, NT-F3)." (2) ui-flows dòng 195: thay hàng bằng "401 `UNAUTHENTICATED` ở `POST /auth/login`: màn hình đăng nhập hiện đúng thông điệp máy chủ ('…hoặc tài khoản đang tạm khóa. Hãy thử lại sau'); không có màn hình khóa riêng và không đếm ngược." Đồng thời gạch `ACCOUNT_LOCKED` khỏi mọi chỗ còn nhắc (grep: chỉ hai tệp trên và `poc-results`).
- **Bằng chứng:** D-093(a) (USER DECISION 31/10/2026, chọn đúng mặc định opus-review); PR #34; `docs/reviews/codex-l0a-5.md` mục 1; review L10-01 (FE cần dùng đúng thông điệp máy chủ, sửa ở code FE chứ không phải CR).
- **Ảnh hưởng:** **đổi hành vi** (đóng kênh dò tài khoản đang bị khóa) — chuyển từ "cho biết khóa" sang "không cho biết". Đánh đổi: người dùng bị khóa không biết chắc nguyên nhân; chấp nhận vì NFR-01. Người dùng đã quyết định; CR xin duyệt văn bản.

### B2. Giới hạn tệp 5 MB (ảnh) / 10 MB (tài liệu)
- **Tài liệu:** `security-design-v0.1.md` §10 dòng 272 ("giới hạn kích thước/loại MIME theo `purpose`", không có số); `api-contract-v0.1.md` §8.15 (`POST /files` "kiểm loại/kích thước", dòng 376).
- **Hiện trạng:** `apps/api/src/files/file-rules.ts:7-9,17-38`: ảnh ≤ 5 MB, tài liệu ≤ 10 MB, `MAX_UPLOAD_BYTES = max(...)` làm trần multer (`files.controller.ts:48`); comment ghi "PROPOSAL (not approved)". Phân loại `purpose` ↔ ảnh/tài liệu theo `file-rules.ts` (ví dụ `ticket_photo` là ảnh). Chưa đo kích thước ảnh chụp điện thoại thật (UNKNOWN); nên đo trước khi chốt.
- **Văn bản đề xuất:** security §10 hàng "Tải lên": "PROPOSAL (chưa duyệt): ảnh ≤ 5 MB, tài liệu (PDF/văn bản) ≤ 10 MB; đổi ở một chỗ (`file-rules.ts`) mà không đổi API; vượt ⇒ 422 `FILE_TOO_LARGE` (A5). Máy chủ không nén hay xóa EXIF (xóa EXIF ngoài SRS, không làm)." Nếu người dùng muốn con số khác, sửa duy nhất hai hằng số.
- **Bằng chứng:** PR #49; STATE.md dòng 2 (PROPOSAL 5/10 MB, hoãn dọn tệp chưa gắn theo PROPOSAL 24 giờ).
- **Ảnh hưởng:** **đổi hành vi** (ảnh đồng hồ > 5 MB bị từ chối; FE phải nén/chọn độ phân giải). Cần người dùng chốt con số, đặc biệt cho `meter_photo` (ảnh bắt buộc, FR-MTR-01). Mặc định đề xuất nếu người dùng vắng: giữ 5/10 MB (đã chạy), vẫn gắn nhãn PROPOSAL.

### B3. Kế toán/Thủ quỹ chỉ thấy tên và căn
- **Tài liệu:** `security-design-v0.1.md` §9 dòng 262 ("SĐT hiển thị dạng che một phần cho vai trò không cần liên hệ") và SEC-06 dòng 473; mâu thuẫn `data-model-v0.1.md` §9 dòng 322 ("Kế toán/Thủ quỹ chỉ tên và căn khi cần").
- **Hiện trạng:** hai tài liệu APPROVED nói khác nhau; code/seed áp mức **chặt hơn** (Kế toán/Thủ quỹ không thấy SĐT/email, không che một phần).
- **Văn bản đề xuất:** security §9: "SĐT/email của cư dân: chủ thể, Hành chính/CSKH, Trưởng/phó BQL thấy đủ; Kế toán/Thủ quỹ chỉ thấy tên và căn (không SĐT/email, không che một phần); BQT, Bảo vệ, Kỹ thuật không thấy (trừ phạm vi đã duyệt)." SEC-06 đánh dấu "đã chốt: A30".
- **Bằng chứng:** D-097 Q2 (A30); `poc-results` CR-E, Q2.
- **Ảnh hưởng:** **đổi hành vi / riêng tư** (thu hẹp quyền xem PII của hai vai trò tài chính; nếu nghiệp vụ cần gọi nhắc nợ thì phải qua Hành chính/CSKH). Quyết định đã có; CR xin duyệt văn bản và chọn data-model §9 là chuẩn.

### B4. Giới hạn tần suất ghi `authz.denied`
- **Tài liệu:** `security-design-v0.1.md` §1 S3 dòng 16 ("cả hai ghi `authz.denied`"), §3 bước 9 dòng 47 ("quyết định từ chối **bất thường**"), §8 dòng 253; `api-contract-v0.1.md` dòng 69 ("Cả hai ghi `authz.denied`"). Hai chỗ không nhất quán nhau ("mọi" so với "bất thường").
- **Hiện trạng:** `apps/api/src/auth/policy/enforcer.ts:6` (cửa sổ PROPOSAL "placeholder, not an approved figure"), `:25` (`lastAudit` theo khóa), `:110` (`suppressed` ghi vào bản ghi kế tiếp), `:128`: mỗi cặp (người, action, đối tượng) ghi audit tối đa một lần trong cửa sổ, bản ghi sau mang số lần bị gộp `suppressed`; **log ứng dụng vẫn ghi đủ mọi lần** (D-097 Q4). Mục đích: chống làm đầy `audit_log` (chỉ-thêm, không xóa).
- **Văn bản đề xuất:** security S3 và §3 bước 9: "Mọi từ chối 403/404 ghi `authz.denied`, nhưng bản ghi audit bị giới hạn tần suất theo (người, action, đối tượng) trong một cửa sổ cấu hình; số lần bị gộp ghi ở `suppressed` của bản ghi kế tiếp. Log ứng dụng ghi đủ mọi lần. Cửa sổ là PROPOSAL (giá trị chốt khi có cấu hình, L0B)." api dòng 69 sửa tương tự.
- **Bằng chứng:** D-097 Q4 (A31); `poc-results` CR-G, Q4; PR #39.
- **Ảnh hưởng:** **đổi hành vi / bảo mật**: audit không còn một dòng cho mỗi lần từ chối (điều tra pháp y đếm bằng `suppressed`). Quyết định đã có; cửa sổ thời gian chưa duyệt (PROPOSAL).

### B5. Cột `job_queue.requested_by`
- **Tài liệu:** DBML `Table job_queue` (`dbml:1494-1517`) và `data-model-v0.1.md` mục JOB.
- **Hiện trạng:** DBML không có cột người yêu cầu. Code lưu `requested_by` **trong `payload`** (`apps/api/src/platform/jobs/pg-job-queue.ts:75-84`, job con kế thừa từ cha; `job-payload.ts:43` cho phép khóa này vì chỉ chứa id); `GET /jobs/{id}` (A9) dựa vào đó để kiểm quyền xem. Payload là JSONB nên không có FK, không có chỉ mục theo người, và khóa này phụ thuộc quy ước trong code.
- **Văn bản đề xuất:** DBML `job_queue` thêm `requested_by bigint [note: 'người khởi tạo (null = hệ thống/cron); quyền xem GET /jobs/{id}']` + `Ref: job_queue.requested_by > user_account.id`; cập nhật `data-model` (mục JOB, danh sách cột) và đổi code đọc/ghi cột thay vì payload ở PR migration riêng (D-097 Q6: làm "qua PR thiết kế riêng sau L0A").
- **Bằng chứng:** `poc-results` CR-I, Q6; D-097 Q6; PR #38.
- **Ảnh hưởng:** **đổi lược đồ** (thêm cột, migration mới, đổi code). Hướng đã được D-097 Q6 chấp nhận; chưa cần làm trong L0A. Mặc định: giữ payload đến khi lát S04/S06 (consumer đầu của job) cần; lúc đó làm cùng migration.

## 5. Ghi nhận ngoài phạm vi CR (không sửa tài liệu)

Các điểm dưới là lệch ở **code**, sửa ở PR code, không cần CR; liệt kê để không thất lạc.

| Điểm | Vị trí | Hướng |
|---|---|---|
| Approval trả 422 `VALIDATION` khi thiếu `reason` và 404 `APPROVAL_NOT_FOUND`, trong khi api §3 có `REASON_REQUIRED` (422) và `NOT_FOUND` (404) | `apps/api/src/platform/approval/pg-approval.service.ts:53,179,190` | đổi code về mã của api §3 (tài liệu giữ nguyên) |
| Ví dụ OpenAPI `VALIDATION_FAILED` không phải mã nào của api §3 (lỗi kiểm tra là `BAD_REQUEST`) | `apps/api/src/platform/errors/problem.dto.ts:24` | sửa ví dụ trong DTO |
| 401 trên FE đưa về `/login` thay vì hộp thoại đăng nhập lại tại chỗ (ui-flows §3.8, UI-RV-02) | review `claude-l0a-10` L10-04 | đúng brief L0A-10; làm ở lát có nháp/thao tác chờ |
| Lọc shell theo vai trò chỉ là tiện lợi UI | review L10-08 | đã nêu ở A11 |
| `GET /auth/me` chưa trả danh sách căn hiệu lực (api §2 "Ngữ cảnh căn") | `auth.service.ts:163` | chờ `unit`/`residency` ở S01, không phải lệch |
| FK `user_account.person_id`, `role_assignment.unit_id` chưa có | `…auth_iam.sql` đầu tệp | có chủ ý, thêm khi có bảng (S01) |
| Quyền theo `residency.type` (F-12) chưa áp | `poc-results` CR-H | giữ ASSUMPTION, D-097 Q3; không đổi tài liệu |
| Seed gán `BQL_HEAD` phạm vi `global` cho Kill Switch (D-050) và `billing_period.close` | `poc-results` L6-10; L0A-11 (#52) | chưa đối chiếu scope trong `permission-matrix.json`; **cần xác nhận** ở lát nơi hai action đầu tiên được dùng |

## 6. Đề xuất mục decision-log (chỉ đề xuất; không ghi trong PR này)

Sau khi người dùng duyệt, ghi qua `declog.py` ở PR áp dụng:
- **D-xxx** (USER DECISION): duyệt CR-003 mục A1…A11 và B1, B3, B4, B5 (áp văn bản vào api-contract §3/§8.17, ui-flows §2/§5, security §3/§4/§8/§9/§10/§14.1, DBML, data-model, gate3-closure, sequence-detailed, plan §5.3), nêu rõ không đổi quyết định nào đã có.
- **D-xxx** (USER DECISION) riêng cho B2: số giới hạn tệp (mặc định 5/10 MB) và việc đưa ra khỏi trạng thái PROPOSAL.
- **Cập nhật hậu quả:** `poc-results` đính chính CR-J; số lượng bảng/quan hệ của DBML sau A3/A4/B5.

## 7. Cách áp dụng nếu được duyệt

1. Một PR thiết kế riêng (nhánh `claude/apply-cr-003`), mỗi tài liệu một commit; chạy `scripts/check.ps1` và `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs`.
2. DBML: parse lại (`@dbml/core` 11.0.0) sau A3/A4/B5; sinh lại `docs/design/dbml/views/*.dbml` bằng `scripts/dbml_split.py`; `fr_matrix.py` nếu ma trận đổi.
3. Không đổi `permission-matrix.json` (A10 không cần).
4. Code: chỉ B5 (migration mới) cần PR code riêng; B1, B2, B3, B4 đã chạy.

## Checkpoint
- **Đã làm:** tìm 16 lệch (11 A, 5 B), mỗi lệch có tài liệu/mục, hiện trạng code, văn bản đề xuất, bằng chứng, mức ảnh hưởng.
- **Quyết định của tôi:** đánh số **CR-003** vì CR-002 đã tồn tại ở `docs/requirements/`; coi `data_origin` và `GET /jobs/{id}` là **không lệch/đã có** (hai điều ngược giả định); chia B theo "đổi hành vi", dù B1/B3/B4/B5 đã có D-xxx (CR chỉ xin duyệt văn bản).
- **Mở:** con số 5/10 MB (B2); seed `BQL_HEAD` scope `global` (mục §5 cuối); A11 phụ thuộc PR #53 (D-100 chưa vào `main`); số dòng DBML lấy từ `main` @ `51f765b`.
- **Bước tiếp:** người dùng duyệt (cả A một lần; từng B) → PR áp dụng → ghi decision-log.
