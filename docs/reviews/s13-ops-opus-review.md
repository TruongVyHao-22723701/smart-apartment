# Review S13-1/2 (báo cáo + nhật ký) — opus-architect

- Nhánh: `claude/s13-reports-audit`, thay đổi **chưa commit** trong worktree `cranky-torvalds-3e98b5` (13/11/2026). Không có SHA để ghim; review theo nội dung làm việc lúc đọc.
- Phạm vi (theo yêu cầu): (1) phân quyền/phạm vi, (2) rò rỉ PII/dữ liệu thừa, CSV injection, (3) tính append-only của đính chính, (4) SQL thô / tham số. Không xét chức năng khác.
- Đã đọc: migration `20261113140000_ops_report_views.sql`; `modules/ops/{ops.common,report.service,audit.service,ops.controller}.ts`, phần validate của `audit.dto.ts`/`report.dto.ts`; `platform/audit/audit.reader.ts`; `auth/policy/policy.service.ts` (scopeFor, STAFF_SCOPE); `auth/policy/grants.ts` dòng 58–60, 136–138; `permission-matrix.json` (audit.*, report.*); api-contract §8.12; security-design §9; SRS FR-AUD-01…05, 07; tên test trong `test/ops/ops-reports.test.ts`. Chưa chạy test.

## Kết luận

Không có lỗi **High**. 2 **Medium**, 5 **Low**. Phần lõi đúng: SQL thô đều tham số hóa, IDOR đính chính được chặn, `audit_log` chỉ có `SELECT, INSERT` cho `sa_app` nên append-only ở mức DB.

## Medium

**M1. BQT (audit_summary.read) lọc được theo người/đối tượng nên dựng lại được hoạt động từng cá nhân.**
`audit.service.ts:52-61` truyền nguyên `actor_user_id`, `object_id`, `action`, `object_type`, `from`/`to` vào `reader.summary` (`audit.reader.ts:181-196, 244-252`) cho cả đường tóm tắt.
Ví dụ lỗi: BQT gọi `GET /audit-logs?actor_user_id=<id kế toán>&from=D&to=D` lặp theo từng ngày, hoặc `object_type=residency&object_id=<id>`. Kết quả là đếm theo từng hành động của một nhân viên mỗi ngày, hoặc biết một hồ sơ cư trú cụ thể có bị thay đổi không. Như vậy là dữ liệu chi tiết lấy qua đường "tổng hợp", trái BR-784 / FR-AUD-04 ("BQT chỉ tổng hợp").
Sửa: trên đường summary chỉ nhận `building_id`, `from`, `to` (có thể thêm `action`/`object_type`); trả 400 khi có `actor_user_id`/`object_id`. Thêm test.

**M2. `category` của ticket là văn bản tự do, đi thẳng vào báo cáo chi tiết và tệp CSV.**
`ticket.category varchar(40)` nhận `@IsString @MaxLength(40)` tự do (`tkt.dto.ts:101-106`). View `v_report_ticket_open` lộ cột này; `overdue-tickets` nhóm theo nó khi `detailed` (`report.service.ts:77`), kể cả với KY và trong export.
Ví dụ lỗi: người tạo ticket gõ "Nguyen Van A 0912xxxxxx" vào category. Chuỗi đó xuất hiện nguyên văn trong báo cáo và tệp Excel, trái security §9 ("chỉ cột cần thiết; không PII thừa") và nhãn view "không có mô tả, người báo". Mỗi chuỗi lạ còn tạo một hàng gần như riêng cho một ticket.
Sửa (khuyến nghị): nhóm theo `scope` (enum) thay cho `category`. Nếu muốn giữ `category` thì phải là danh mục mã đóng. Đây là việc của TKT; nếu đổi SRS/thiết kế thì báo người dùng.

## Low

- **L1. Mặc định "chi tiết" tính trên mọi tòa khi người dùng giữ nhiều vai.** `report.service.ts:131-133, 160-167`: `visible` là hợp của phạm vi READ+SUMMARY, còn `detailed=true` chỉ cần một phạm vi chi tiết ở bất kỳ đâu. Ví dụ: một người là BQT_REP ở tòa A và ACCOUNTANT ở tòa B sẽ thấy cả tòa A ở dạng tách theo kỳ/danh mục. Khả năng xảy ra thấp. Sửa: tính `detailed` theo từng tòa, hoặc chỉ dùng phạm vi chi tiết khi `detailed`.
- **L2. Tham số đường dẫn `:id` của đính chính không được validate.** `ops.controller.ts:291` → `audit.reader.ts:263`. Truyền `id=abc` gây lỗi ép kiểu `22P02` của PG, có thể thành 500 thay vì 400/404 (chưa kiểm bộ ánh xạ lỗi). Không phải injection vì Kysely đã tham số hóa. Sửa: `ID.test(id)` hoặc `ParseIdPipe`, nếu sai trả 404.
- **L3. Cấm "đính chính một bản đính chính" mới chỉ có ở tầng ứng dụng** (`audit.service.ts:122`). DB không có CHECK/trigger. Hiện chấp nhận được vì chỉ một đường ghi; ghi chú cho S13-3/retention.
- **L4. `before`/`after` trả nguyên văn cho `audit.read` (BQL_HEAD, SYSADMIN), không có lớp che.** Grep các lệnh `audit.record` hiện có không thấy SĐT/email/biển số (đây là ASSUMPTION; mới grep theo mẫu, chưa duyệt hết 128 lệnh gọi). Theo §9, SYSADMIN không nằm trong nhóm được thấy PII đầy đủ. Đề xuất: allowlist khóa trong `AuditReader.search` hoặc quy ước "audit chỉ ghi id" và kiểm bằng test.
- **L5. Chống CSV injection** (`report.service.ts:196-201`) đủ cho dữ liệu hiện tại: chuỗi đã `trim`, prefix `'` cho `= + - @ \t \r`, sau đó mới quote. Còn ký tự full-width `＝` chưa xử lý; bỏ qua được nếu làm M2.

## Đã kiểm, không có lỗi

- Đính chính: `authorizeAction` → `once` → `find` → `authorize(buildingId)`. Bản ghi có `building_id` null mà người gọi chỉ có phạm vi tòa thì nhận `out_of_scope` → 404 (`policy.service.ts:176`), giống hệt bản ghi không tồn tại, nên không dò được ID. Idempotency gắn user, endpoint và hash `{id, body}`; claim nằm trong cùng tx nên rollback khi bị 404. Bản đính chính chép `building_id` của bản gốc nên phạm vi đọc vẫn đúng.
- Nhật ký: hàng có `building_id` null chỉ hiện với phạm vi `all` (`= ANY(...)` loại NULL); test `rowNone` có phủ. Lọc `building_id` ngoài phạm vi trả `false`.
- Báo cáo: tên bị giới hạn bởi `REPORT_NAMES`; KY chỉ có `report.read_technical`, khi mở `debt-aging-summary`/`meter-anomalies` nhận 403 có audit. Export chỉ cho `report.read`, có ghi audit, `Cache-Control: no-store`, tên tệp an toàn.
- SQL: mọi giá trị đi qua tham số; `sql.ref` chỉ nhận hằng (`keys`, `KINDS`, `'building_id'`); `limit` và cursor đã validate. View không có cột người/căn hộ; DB không dùng RLS nên view chạy quyền owner là đúng ý đồ cho `sa_report`.

## Ngoài trọng tâm (báo cáo, không tự xử lý)

FR-AUD-03 có liệt kê "thất thoát nước" và "lượt QR", nhưng chưa có báo cáo nào cho hai mục này. Cần xác nhận đây là phần của lát sau hay đã thiếu.

## Checkpoint

- Đã xong: review đọc mã, không sửa code.
- Mở: M1, M2 (cần sửa trước khi merge theo D-110); L1–L5 tùy chọn.
- Cần người dùng quyết định: M2 đụng TKT (category tự do). Mặc định: báo cáo nhóm theo `scope`, chưa đổi TKT.
