# ERD chi tiết theo module (DIAG-C, mô tả hiện trạng)

Nguồn chuẩn của hình: lược đồ dựng từ toàn bộ `db/migrations/*.sql` (54 tệp, đến `20261204111345_pay_qr_gateway.sql`)
trên một PostgreSQL 17 tạm, đọc từ catalog. Khi lệch với `docs/design/dbml/smart-apartment.dbml` (D-056) thì **migration
thắng**; DBML đã được đồng bộ theo migration ở PR #255 (78/78 bảng, 252/252 khóa ngoại). Tổng: 15 sơ đồ, 78/78 bảng, mỗi bảng vẽ đầy đủ
đúng một lần. Nguồn PlantUML: `docs/models/puml/detail/data/`.

## 1. Quy ước đọc

- Ký pháp Crow's Foot (IE). Chấm đặc trước cột = NOT NULL. Nhãn trên cạnh = cột khóa ngoại.
- Đầu bảng cha: `||` bắt buộc, `|o` tùy chọn (FK cho phép NULL). Đầu bảng con: `o{` nhiều, `o|` tối đa một (FK có UNIQUE,
  kể cả UNIQUE một phần dạng "cột IS NOT NULL"). Các UNIQUE một phần theo trạng thái ghi ở ghi chú, cạnh vẫn là nhiều.
- Khung `<<module khác>>` chỉ có khóa chính.
- FK tới `user_account` (người thao tác) liệt kê trong ô bảng, không vẽ cạnh, trừ hình tài khoản và phân quyền.
- Cạnh FK phạm vi `building_id` được lược ở bảng con đã nối qua `unit` hoặc bảng cha; cột vẫn mang `<<FK>>`. FK ghép
  `(unit_id, building_id)` vẽ thành một cạnh `unit_id`. Hình sổ công nợ lược cạnh tới `billing_period` và `file_object`.
- Đã bỏ `updated_at` và phần lớn `created_at` lặp lại để dễ đọc (giữ ở `auth_session`, `job_queue`, `idempotency_key`,
  `file_object`).
- Ghi chú chỉ tóm tắt ràng buộc chính; định nghĩa đầy đủ của CHECK, EXCLUDE, trigger và GRANT nằm trong migration.
- Chín view không vẽ: `v_receivable_balance`, `v_unit_balance`, `v_ai_control_state`, `v_report_debt_aging`,
  `v_report_ticket_open`, `v_report_maintenance_open`, `v_report_water_loss`, `v_report_meter_anomaly`, `v_report_qr_scan`.

## 2. Danh sách hình

### 2.1. Căn hộ, cư dân, xe và thẻ

![ERD res](../../diagrams/detail/svg/erd-res.svg)

Dự án, tòa, căn hộ, người, quan hệ cư trú; xe và thẻ gắn quan hệ cư trú và căn.

### 2.2. Chỉ số nước

![ERD mtr](../../diagrams/detail/svg/erd-mtr.svg)

Kỳ, đồng hồ, chỉ số kèm ảnh, đề nghị đính chính và thay đồng hồ.

### 2.3. Cấu hình có ngày hiệu lực

![ERD cfg](../../diagrams/detail/svg/erd-cfg.svg)

Tham số, đề nghị thay đổi, giá trị theo ngày hiệu lực, loại phí và bậc giá nước.

### 2.4. Thông báo phí

![ERD fee](../../diagrams/detail/svg/erd-fee.svg)

Lô duyệt kỳ theo tòa, thông báo phí có phiên bản và dòng phí.

### 2.5. Sổ công nợ và giao dịch

![ERD pay-a](../../diagrams/detail/svg/erd-pay-a.svg)

Khoản phải thu, bút toán, giao dịch thu, gán giao dịch, liên kết người nộp, điều chỉnh và nhắc nợ.

### 2.6. Kênh thu: sao kê và cổng QR

![ERD pay-b](../../diagrams/detail/svg/erd-pay-b.svg)

Nhập sao kê tay, yêu cầu thanh toán VietQR, sự kiện từ nhà cung cấp và cờ bật Live.

### 2.7. Phản ánh và phiếu việc

![ERD tkt-a](../../diagrams/detail/svg/erd-tkt-a.svg)

Phản ánh, lịch sử trạng thái, phiếu việc (dùng chung với bảo trì) và hồ sơ nhà thầu.

### 2.8. Sự cố khẩn

![ERD tkt-emg](../../diagrams/detail/svg/erd-tkt-emg.svg)

Sự cố, người ứng cứu và nhật ký xử lý chỉ ghi thêm.

### 2.9. Bảo trì thiết bị

![ERD mnt](../../diagrams/detail/svg/erd-mnt.svg)

Thiết bị, QR thiết bị, mẫu checklist, kế hoạch, công việc và kết quả.

### 2.10. QR khách và chốt bảo vệ

![ERD qr](../../diagrams/detail/svg/erd-qr.svg)

Chốt, yêu cầu chuyển đồ hoặc thi công, mã ra vào và nhật ký quét.

### 2.11. Thông báo và Web Push

![ERD ntf](../../diagrams/detail/svg/erd-ntf.svg)

Thông báo theo phạm vi, trạng thái giao, đăng ký và tin đẩy, cảnh báo cho nhân viên.

### 2.12. Tiện ích

![ERD amn](../../diagrams/detail/svg/erd-amn.svg)

Danh mục tiện ích, luật có phiên bản, lượt đặt và tải theo khung giờ.

### 2.13. AI

![ERD ai](../../diagrams/detail/svg/erd-ai.svg)

Tài liệu nội quy có phiên bản, gợi ý phân loại, cờ bất thường, sự kiện điều khiển và nhật ký sử dụng AI.

### 2.14. Tài khoản và phân quyền

![ERD auth](../../diagrams/detail/svg/erd-auth.svg)

Tài khoản, vai trò theo phạm vi, phiên phía máy chủ và lần đăng nhập.

### 2.15. Nền tảng

![ERD platform](../../diagrams/detail/svg/erd-platform.svg)

Phê duyệt, nhật ký thao tác, đề nghị đổi danh mục, hàng đợi việc, khóa idempotency, tệp và đính kèm.

## 3. Truy vết

| Module | Bảng | FR / UC | Thư mục code |
|---|---|---|---|
| Module res | project, building, unit, person, residency, vehicle, card | FR-RES-01…15; UC-01…UC-08 | `apps/api/src/modules/res` |
| Module mtr | billing_period, meter, meter_reading, meter_reading_correction, meter_replacement | FR-MTR-01…08; UC-12…UC-14 | `apps/api/src/modules/mtr` |
| Module cfg | fee_type, config_key, config_change_request, config_value, water_tier, water_tier_draft | FR-CFG-01, FR-CFG-02, FR-FEE-10; UC-11 | `apps/api/src/modules/cfg` |
| Module fee | fee_batch, fee_notice, fee_notice_line | FR-FEE-01…11; UC-15…UC-19 | `apps/api/src/modules/fee` |
| Module pay | receivable, ledger_entry, payment_txn, payment_assignment, payment_payer_link, adjustment, debt_reminder, statement_import, statement_line, payment_intent, provider_event, payment_gateway_setting | FR-PAY-01…17; UC-20…UC-25 | `apps/api/src/modules/pay` |
| Module tkt (phản ánh) | ticket, ticket_status_history, work_order, contractor_record | FR-TKT-01…10; UC-26…UC-30 | `apps/api/src/modules/tkt` |
| Module tkt (sự cố khẩn) | incident, incident_responder, incident_log | FR-EMG-01…04; UC-31 | `apps/api/src/modules/tkt` |
| Module mnt | asset, asset_qr, checklist_template, checklist_item, maintenance_plan, maintenance_task, checklist_result | FR-MNT-01…09, FR-QR-01…03; UC-32…UC-34 | `apps/api/src/modules/mnt` |
| Module qr | gate, move_request, access_pass, gate_scan_log | FR-QR-04…12; UC-35…UC-37 | `apps/api/src/modules/qr` |
| Module ntf | announcement, notice_delivery, push_subscription, push_message, staff_alert | FR-NTF-01…08; UC-38, UC-39 | `apps/api/src/modules/ntf` |
| Module amn | amenity, amenity_rule, amenity_booking, amenity_slot_load | FR-AMN-01…09; UC-40…UC-42 | `apps/api/src/modules/amn` |
| Module ai | kb_document, kb_document_version, ai_suggestion, anomaly_flag, ai_control_event, ai_usage_log | FR-AI-01…15; UC-43…UC-46 | `apps/api/src/modules/ai` |
| Module analytics (CR-012) | project_profile, building_profile, unit_profile, elec_reading_sim, sim_anomaly_label, anomaly_flag_ticket | FR-ANL-01…06; UC-51, UC-52 | `apps/api/src/modules/analytics` |
| Module auth | user_account, role, role_assignment, auth_session, login_attempt | FR-AUTH-01…07, NFR-01; UC-09, UC-10 | `apps/api/src/auth` |
| Module platform | approval_request, audit_log, master_data_change, job_queue, idempotency_key, file_object, attachment | FR-AUD-01…07; UC-49, UC-50 | `apps/api/src/platform`, `apps/api/src/files` |

## 4. Lệch DBML

Mục này ghi lệch tại thời điểm vẽ ERD; các lệch dưới đây đã được sửa trong DBML ở PR #255 (so lại tự động với catalog:
bảng, cột, NULL, kiểu, default, enum, unique, FK đều khớp).

So tự động tên bảng, tên cột và khả năng NULL; chưa so kiểu dữ liệu, giá trị mặc định, index thường và nội dung CHECK.

| Bảng / cột | DBML | Migration |
|---|---|---|
| Bảng debt_reminder | không có | có (nhắc nợ, FR-PAY-09) |
| Bảng iot_device, iot_event | có | không có (S20 đã cắt, D-117) |
| Bảng ocr_attempt | có | không có bảng (FR-OCR-01…03) |
| ai_suggestion.urgent_hint | không có | có |
| amenity.created_at; amenity_rule.created_at, created_by | không có | có |
| amenity_booking.cancel_reason, created_by, slot_start | không có | có |
| fee_batch.created_at, created_by | không có | có |
| incident.closed_by, downgraded_by | không có | có |
| kb_document_version.created_by | không có | có |
| kb_document_version.effective_from | cho phép NULL | NOT NULL |
| maintenance_plan.created_at, shift; maintenance_task.overdue_at | không có | có |
| move_request.reject_reason; person.created_by; statement_import.building_id | không có | có |
| ticket.assign_approved_by, created_by, handover_checked_at, handover_checked_by, row_version, waiting_until | không có | có |
| job_queue.requested_by | có | không có |
| work_order.cancel_reason, cancelled_at, cancelled_by, hold_reason, replaces_work_order_id | có (chờ CR-002) | không có |
| announcement.fee_notice_id | khai Ref tới fee_notice | cột không có FK |
| FK ghép phạm vi, ví dụ (unit_id, building_id), (gate_id, building_id), (receivable_id, unit_id) | khai Ref đơn | FK ghép trong CSDL |
| Nhiều FK người thao tác, tệp, kỳ và phạm vi tòa | không thấy dòng Ref tương ứng | có FK |

Tham chiếu không có FK trong CSDL (cố ý hoặc đa hình): `approval_request.subject_type/subject_id`,
`attachment.owner_type/owner_id`, `staff_alert.object_type/object_id`, `master_data_change.object_type/object_id`,
`config_value.param_key`, `config_change_request.param_key`, `debt_reminder.announcement_id`, `idempotency_key.user_id`,
`user_account.created_by`.

## 5. Checkpoint

Xong: 15 ERD, bảng truy vết, đối chiếu DBML; DBML đã đồng bộ theo migration ở PR #255. Chưa làm: so nội dung CHECK
từng cột.
