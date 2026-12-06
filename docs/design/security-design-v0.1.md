# Thiết kế bảo mật — v0.1 (TASK-007 #2)

**Trạng thái:** DRAFT (chưa Gate 3; chờ Codex review chéo) · **Ngày:** 19/10/2026
**Phụ thuộc:** [data-model-v0.1](data-model-v0.1.md) và [smart-apartment.dbml](dbml/smart-apartment.dbml) · [SRS §3, §5](../requirements/srs-v0.1.md) · ADR-P04, P06, P10, P13, P15 (D-053, D-050) · D-022.
**Nhãn:** FACT · SOURCE CLAIM · ASSUMPTION · PROPOSAL · APPROVED. Ma trận quyền SRS §3 là **PROPOSAL của SRS đã nằm trong Gate 1**; tài liệu này chuyển nó thành quy tắc Policy, **không thêm quyền ngoài SRS** (trừ Kill Switch theo D-050/ADR-P15, ghi rõ nguồn). Số lần/thời gian trong ngoặc là **giữ chỗ cấu hình** (SR-03), không phải số liệu đã chốt.
Không có mã, không có cấu hình triển khai.

---

## 1. Nguyên tắc

| # | Nguyên tắc | Căn cứ |
|---|---|---|
| S1 | **Từ chối mặc định**: không có luật cho phép thì từ chối. Quyết định quyền ở **Policy trung tâm** tầng service; cookie/frontend chỉ mang danh tính, không mang quyền. | ADR-P04 (APPROVED), NFR-02 |
| S2 | Quyền = vai trò × phạm vi (toàn dự án / tòa / căn) × **quan hệ cư trú hiệu lực theo ngày** (cư dân) × bước duyệt. | FR-AUTH-02/03 |
| S3 | Không lộ tồn tại: đối tượng ngoài phạm vi trả **404**, thiếu quyền trong phạm vi trả **403**; cả hai ghi `authz.denied` vào audit (có giới hạn tần suất, bước 9 §3). | FR-AUTH-03, SC-109 |
| S4 | Sổ cái và nhật ký chỉ-thêm bằng quyền DB; sai thì đảo. Audit ghi cùng giao dịch. | ADR-P03/P10 |
| S5 | AI không có quyền ghi dữ liệu nghiệp vụ, không thay quyền người duyệt; Kill Switch ưu tiên cao nhất. | ADR-P06, FR-AI-01 |
| S6 | Không PII thật; không gửi PII/ảnh ra AI ngoài; log ứng dụng không chứa PII/mật khẩu. | D-022, NFR-03/04 |
| S7 | Lỗi trả về không lộ chi tiết nội bộ; mọi đầu vào kiểm ở biên. | NFR-03, options §11.2 |
| S8 | Điều chưa duyệt (MFA, Web Push, LLM, khóa QR theo lần sai…) chỉ là điểm mở rộng (§17). | CLAUDE.md |

## 2. Chủ thể (principal)

| Chủ thể | Xác thực | Ghi chú |
|---|---|---|
| 9 vai trò người dùng (RESIDENT, ADMIN_CSKH, BQL_HEAD, ACCOUNTANT, TREASURER, TECH, GUARD, SYSADMIN, BQT_REP) | tài khoản + mật khẩu + phiên cookie | `role_assignment` (staff: toàn dự án hoặc theo tòa); RESIDENT: quyền suy từ `residency` |
| Hệ thống (job nền) | không có phiên; chạy trong tiến trình worker | audit `actor_user_id=NULL`, `action` ghi tên job; không dùng `sa_owner` |
| IoT simulator (Đợt 5) | khóa dịch vụ riêng (secret cấu hình, giữ chỗ), chỉ endpoint ingest | chỉ ghi `iot_event`, không quyền khác |
| Nhà thầu/đội CĐT | **không có tài khoản** (BA-13); BQL nhập hộ | `contractor_record` |
| AI engine | không phải chủ thể; chạy dưới quyền người gọi hoặc job | không có quyền ghi nghiệp vụ |

Quản trị hệ thống (SYSADMIN) **không** tự động có quyền nghiệp vụ tài chính/vận hành; chỉ các quyền trong ma trận (§5).

## 3. Mô hình quyết định của Policy

`authorize(principal, action, resource, context) → ALLOW | DENY(reason)` — thứ tự đánh giá (PROPOSAL; dừng ở bước đầu tiên từ chối):

1. **Phiên hợp lệ** (chưa hết hạn/thu hồi; tài khoản `active`, không `locked_until`) — nếu không: 401.
2. **Kill Switch / cờ AI** (chỉ cho action họ `ai.run.*` — suy luận; **không** áp cho `ai.control.*`): nếu kích hoạt → DENY `ai_stopped` (§11).
3. **Tập vai trò hiệu lực** tại hôm nay (`role_assignment` trong `valid_from/valid_to`).
4. **Luật theo action**: action phải nằm trong danh sách action tường minh của vai trò đó (bảng 5.2); hàng/ô cùng nhóm chức năng **không** đủ; nếu không có → DENY (mặc định).
5. **Phạm vi**: nếu vai trò gắn tòa (`scope=building`) thì `resource.building_id` phải thuộc tập tòa được gán; vai trò toàn dự án (`global`) qua; nếu sai → DENY dạng 404.
6. **Quan hệ cư trú** (chỉ RESIDENT, hoặc staff hành động với tư cách cư dân như tạo QR/đặt tiện ích): tồn tại `residency` `active`, hôm nay trong khoảng hiệu lực, `unit_id = resource.unit_id`; nếu không → DENY 404. **Nhánh riêng cho `history.read_own` (REV1-04):** thay điều kiện "active hôm nay" bằng: người gọi có một quan hệ (kể cả `ended`) với căn của bản ghi, bản ghi **liên hệ trực tiếp đã xác minh** với người đó (§20) và nằm trong [`valid_from`, `valid_to`] của quan hệ đó, chưa quá thời hạn lưu (SR-10: đề xuất theo D-081, §20.1); không thỏa → 404. Nhánh này chỉ áp cho action `history.read_own`; mọi action khác vẫn đòi quan hệ active. Quyền chi tiết theo `residency.type` (chủ/thuê/ở cùng) **chưa xác định** (F-12): mặc định chủ và thuê = như nhau; ở cùng = chỉ xem + tạo ticket/QR, không đăng ký xe/duyệt (ASSUMPTION cần xác nhận, SR-nâng).
7. **Tách lập/duyệt** (maker-checker): với action có bước duyệt, `actor ≠ requested_by` khi `separation_of_duties=true` (cấu hình, mặc định bật, FR-AUTH-04). Bước BQT (`step=2`) chỉ tồn tại khi cấu hình bật (D-018); BQT chỉ thực hiện bước duyệt đó.
8. **Điều kiện trạng thái đối tượng** (ví dụ chỉ duyệt khi `pending`, không sửa khi `issued`) — thuộc nghiệp vụ nhưng vi phạm cũng trả lỗi nghiệp vụ, không 403.
9. **Ghi audit** mọi từ chối 403/404 thành `authz.denied` (§8), nhưng bản ghi audit bị giới hạn tần suất theo (người, action, **loại** đối tượng) trong một cửa sổ cấu hình (PROPOSAL, chưa chốt giá trị); số lần bị gộp ghi ở `suppressed` của bản ghi kế tiếp, log ứng dụng ghi đủ mọi lần (D-103). Bộ đếm là best-effort: theo từng process, mất khi khởi động lại, tối đa 10.000 khóa (`enforcer.ts`); ALLOW ghi audit ở sự kiện nghiệp vụ.

Quy tắc bổ sung:
- **BQT** (FR-AUTH-05, BR-784): chỉ `V (tổng hợp)` và `D (nếu bật)`; không có quyền ghi dữ liệu vận hành; không thấy PII chi tiết.
- **Bảo vệ**: tra cứu xe/thẻ **chỉ đọc**, trường tối thiểu (biển số, căn); không thấy công nợ (FR-RES-15, FR-AUTH-06).
- **Kỹ thuật quét QR thiết bị**: chỉ khi được giao việc (`work_order.assignee`), đúng thiết bị, đúng ca = giờ quét nằm trong cửa sổ giờ `shift.<mã>` của ngày làm việc (AF-012, §20.1); sai → DENY + audit `qr.asset_denied`.
- **Id tham chiếu (AF-014, PROPOSAL):** mọi id tham chiếu trong yêu cầu (tệp, cổng, ticket gốc, căn đích) phải được Policy kiểm quyền đọc và cùng phạm vi; tệp chỉ gắn khi `uploaded_by = caller` và chưa gắn; `access_pass.building_id = gate.building_id`. Chi tiết và ca kiểm: §20.1, NT-B7/B8.
- **Chủ thể "nhập hộ"** (A-05, FR-TKT-01): ghi `ticket.entered_by`; quyền như nhân viên, dữ liệu thuộc căn cư dân.
- **Cách đo thủ tục SC-109**: mỗi cặp (vai trò, action) trong §5 là ca kiểm thử tự động (§14).

## 4. Quan hệ sở hữu theo loại tài nguyên (cho bước 5–6)

| Tài nguyên | Cư dân thấy/được làm khi | Cột phạm vi |
|---|---|---|
| Thông báo phí, công nợ, biên nhận | `residency` hiệu lực của căn (FR-AUTH-03, FR-RES-07); sau khi kết thúc không thấy kỳ sau | `unit_id`, `building_id` |
| Ticket | gửi bởi `reporter_residency` hiệu lực của căn đó; xem ticket căn mình | `unit_id` |
| QR khách, move_request | tạo/thu hồi pass của căn mình (`creator_residency`) | `unit_id` |
| Đặt tiện ích | `amenity_booking.residency_id` hiệu lực | `unit_id` |
| Thông báo (announcement) | có `notice_delivery` cho residency của mình | `person_id` |
| Xe/thẻ | căn mình, đăng ký qua `residency` hiệu lực | `unit_id` |
| Hỏi đáp A2 | chỉ tài liệu `approved` còn hiệu lực; không dữ liệu căn khác (FR-AI-09) | — |
| Việc được giao (`ticket.read_assigned`, `work_order.*`, `checklist.submit`, `asset_qr.scan`, `incident.log_assigned`, `incident.confirm_recovery`, `incident.assign_when_bql_absent`) | nhân viên là người được giao (`assignee`) của đối tượng, hoặc ca/thiết bị được giao; kiểm ở service của module sở hữu đối tượng, Policy chỉ kiểm vai trò + tòa (CR-003 A8) | `building_id` |
| Hồ sơ/căn của chính mình (`person.read_own`, `unit.read_own`, `ai.faq.ask`) | `person_id` của tài khoản; căn qua `residency` hiệu lực; `ai.faq.ask` chỉ cần phiên | `person_id`, `unit_id` |

Staff: lọc theo `building_id` của `role_assignment`. Truy vấn danh sách luôn thêm điều kiện phạm vi ở tầng repository (không chỉ kiểm sau khi đọc), để không lộ qua số lượng/phân trang.

## 5. Ma trận quyền → quy tắc Policy theo từng action

SRS §3 là ma trận theo **nhóm chức năng** (X/D/V). Policy cần quyền theo **action**, nên tài liệu này tách hai lớp (sửa theo RV-01):

1. **Bảng 5.1** — ô chữ cái gốc từ SRS §3 (sinh tự động, không chép tay).
2. **Bảng 5.2** — danh sách action **tường minh** của từng vai trò trong mỗi hàng. Action không được liệt kê cho một vai trò là **từ chối**, kể cả khi cùng hàng có action khác được cấp. Quy ước ô: `X` cấp action ghi/thực hiện, `D` cấp action duyệt, `V` cấp action đọc (hậu tố `_own` = chỉ căn của mình; `_summary` = chỉ số tổng hợp, không PII; `_min` = trường tối thiểu). Ô `D (nếu bật)` của BQT = action `*_bqt`, chỉ dùng được trên bước BQT đã được tạo khi cấu hình bật (công tắc chỉ chặn việc tạo bước 2; bước đã tạo vẫn quyết định được khi công tắc tắt lại).

Dữ liệu máy đọc được: [permission-matrix.json](permission-matrix.json). Đây là nguồn để sinh `grants.ts` (`node tests/authz/harness/gen-grants.mjs`; `grants.drift.test.ts` kiểm lệch). Khi đổi quyền, sửa tay tệp JSON cùng bảng 5.1/5.2 và dòng "Quy mô"; quy tắc cần giữ: ô "–" trong SRS ⇔ vai trò không có action nào trong hàng (không còn kiểm tự động).

### 5.1. Ô gốc SRS §3

| Chức năng (SRS §3) | RES | HC | BQL | KT | TQ | KY | BV | QT | BQT |
|---|---|---|---|---|---|---|---|---|---|
| Hồ sơ căn hộ/cư dân (tạo, cập nhật) | V (căn mình) | X | X+D | V | – | – | – | – | – |
| Duyệt/kết thúc quan hệ cư trú | – | X (lập, kết thúc) | D | – | – | – | – | – | – |
| Đăng ký xe/thẻ | X (căn mình) | D | D | V | – | – | V (tra cứu) | – | – |
| Cấu hình biểu phí, hạn, ngưỡng | – | – | D | X | – | – | – | X | D (nếu bật) |
| Ghi chỉ số nước | – | – | – | X | X | X | – | – | – |
| Kiểm tra chỉ số nước | – | – | – | – | – | X | – | – | – |
| Lập thông báo phí | – | – | – | X | X | – | – | – | – |
| Kiểm tra + duyệt phát hành | – | – | X+D | X (kiểm) | – | – | – | – | D (nếu bật) |
| Xem thông báo phí/công nợ | V (căn mình) | V | V | V | V | – | – | – | V (tổng hợp) |
| Ghi thu / phiếu thu | – | – | – | X | X | – | – | – | – |
| Đảo/điều chỉnh (đề nghị) | – | – | – | X | X | – | – | – | – |
| Duyệt điều chỉnh/đảo | – | – | D | – | – | – | – | – | D (nếu bật) |
| Gửi/xem/đóng phản ánh | X (căn mình) | X | V+D | – | – | X | – | – | V (tổng hợp) |
| Phân loại/phân công ticket | – | X (điều phối) | D | – | – | – | – | – | – |
| Xử lý work order, checklist | – | – | V | – | – | X | – | – | – |
| Lập/duyệt kế hoạch bảo trì | – | – | X+D | – | – | X (lập) | – | – | D (nếu bật) |
| Quét QR thiết bị | – | – | – | – | – | X | – | – | – |
| Tạo QR khách/shipper | X (căn mình) | V | V + thu hồi | – | – | – | V | – | – |
| Duyệt chuyển đồ/thi công | X (yêu cầu) | D | D | – | – | – | V | – | – |
| Quét/xác nhận tại chốt | – | – | – | – | – | – | X | – | – |
| Soạn/phát thông báo | V (nhận) | X | D (thông báo chung) | – | – | – | – | – | – |
| Đặt tiện ích | X (căn mình) | D (nếu cần) | V | – | – | – | – | X (cấu hình) | – |
| Hỏi đáp FAQ (A2) | X | X (quản tài liệu) | D (tài liệu) | – | – | – | – | X (cấu hình) | – |
| Xem cờ bất thường (A3) | – | – | V | V | – | X (đóng cờ) | – | – | V (tổng hợp) |
| Xem nhật ký | – | – | V | – | – | – | – | V | V (tổng hợp) |
| Báo cáo tổng hợp | – | – | V | V | V | V (kỹ thuật) | – | V | V |
| Duyệt thay/quay vòng đồng hồ (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Đề nghị/duyệt đính chính chỉ số (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Khóa chỉ số kỳ (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Đóng sổ tài chính kỳ (CR-001) | – | – | X+D | X (báo cáo đối soát) | – | – | – | – | V |
| Xác minh người nộp tiền (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | – | – | – | – |
| Nhập biên bản/cập nhật hộ nhà thầu (CR-001) | – | – | X | – | – | – | – | – | – |
| Báo sự cố khẩn (CR-001) | X (ticket khẩn) | X | X | – | – | X | X | – | – |
| Mở hồ sơ sự cố, chọn người phụ trách (CR-001) | – | X | X | – | – | X | X | – | – |
| Ghi diễn biến sự cố (CR-001) | – | X (nếu được phân công) | X | – | – | X (nếu được phân công) | X (nếu được phân công) | – | – |
| Phân công người xử lý sự cố (CR-001) | – | X (người mở, BQL vắng) | X | – | – | X (người mở, BQL vắng) | X (người mở, BQL vắng) | – | – |
| Chỉ định người xác nhận phục hồi (CR-001) | – | – | X | – | – | – | – | – | – |
| Xác nhận phục hồi (CR-001) | – | – | X (nếu được chỉ định) | – | – | X (nếu được chỉ định) | – | – | – |
| Đề nghị hạ mức sự cố (CR-001) | – | X | X | – | – | – | – | – | – |
| Quyết định hạ mức, đóng sự cố (CR-001) | – | – | X+D | – | – | – | – | – | V (tổng hợp) |
| Danh mục thiết bị: tạo/sửa/ngừng (CR-001) | – | – | D | – | – | X (đề nghị) | – | – | – |
| Danh mục đồng hồ: tạo/sửa/ngừng (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Danh mục cổng/chốt: tạo/sửa/ngừng (CR-001) | – | – | D | – | – | – | X (đề nghị) | – | – |
| Đóng/mở tiện ích để bảo trì (CR-001) | – | – | X | – | – | – | – | – | – |
| Đính chính nhật ký (bản bổ sung liên kết) (CR-001) | – | – | X | – | – | – | – | – | – |
| Kích hoạt Kill Switch AI (CR-001, D-050) | – | – | X | – | – | – | – | X | – |
| Hủy Kill Switch, đổi cờ AI (CR-001, D-050) | – | – | – | – | – | – | – | X | – |
| Xem lịch sử của chính mình sau khi hết quan hệ (CR-001) | V (bản ghi của mình) | – | – | – | – | – | – | – | – |
| Quản lý tài khoản, vai trò, cấu hình hệ thống | – | – | – | – | – | – | – | X | – |

### 5.2. Action được cấp theo vai trò

| Chức năng | Vai trò → action được cấp (còn lại **từ chối**) | Phạm vi |
|---|---|---|
| Hồ sơ căn hộ/cư dân (tạo, cập nhật) | **RES**: `unit.read_own`, `person.read_own`<br>**HC**: `unit.read`, `person.read`, `unit.write`, `person.write`, `residency.create`<br>**BQL**: `unit.read`, `person.read`, `unit.write`, `person.write`, `residency.create`, `profile.approve`<br>**KT**: `unit.read`, `person.read_min` | building; cư dân: unit |
| Duyệt/kết thúc quan hệ cư trú | **HC**: `residency.end`<br>**BQL**: `residency.approve`, `residency.reject`, `residency.end` | building |
| Đăng ký xe/thẻ | **RES**: `vehicle.register`, `card.request`, `vehicle.read_own`<br>**HC**: `vehicle.read`, `vehicle.approve`, `card.issue`<br>**BQL**: `vehicle.read`, `vehicle.approve`, `card.issue`<br>**KT**: `vehicle.read`<br>**BV**: `vehicle.lookup` | unit (cư dân); building (staff) |
| Cấu hình biểu phí, hạn, ngưỡng | **BQL**: `config.fee.read`, `config.fee.approve`<br>**KT**: `config.fee.write`<br>**QT**: `config.fee.write`<br>**BQT**: `config.fee.read`, `config.fee.approve_bqt` | project/building |
| Ghi chỉ số nước | **KT**: `meter_reading.record`<br>**TQ**: `meter_reading.record`<br>**KY**: `meter_reading.record` | building |
| Kiểm tra chỉ số nước | **KY**: `meter_reading.verify` | building |
| Lập thông báo phí | **KT**: `fee_notice.draft`, `fee_notice.submit`<br>**TQ**: `fee_notice.draft`, `fee_notice.submit` | building |
| Kiểm tra + duyệt phát hành | **BQL**: `fee_notice.review`, `fee_notice.approve`<br>**KT**: `fee_notice.review`<br>**BQT**: `fee_notice.read_for_approval`, `fee_notice.approve_bqt` | building |
| Xem thông báo phí/công nợ | **RES**: `fee_notice.read_own`, `receivable.read_own`<br>**HC**: `fee_notice.read`, `receivable.read`<br>**BQL**: `fee_notice.read`, `receivable.read`<br>**KT**: `fee_notice.read`, `receivable.read`<br>**TQ**: `fee_notice.read`, `receivable.read`<br>**BQT**: `fee_summary.read` | unit (cư dân); building (staff) |
| Ghi thu / phiếu thu | **KT**: `payment.record`, `payment.assign`<br>**TQ**: `payment.record`, `payment.assign` | building |
| Đảo/điều chỉnh (đề nghị) | **KT**: `adjustment.request`<br>**TQ**: `adjustment.request` | building |
| Duyệt điều chỉnh/đảo | **BQL**: `adjustment.approve`<br>**BQT**: `adjustment.read_for_approval`, `adjustment.approve_bqt` | building |
| Gửi/xem/đóng phản ánh | **RES**: `ticket.create`, `ticket.read_own`, `ticket.confirm`, `ticket.reopen`<br>**HC**: `ticket.create_on_behalf`, `ticket.read`, `ticket.update`<br>**BQL**: `ticket.read`, `ticket.confirm_handover`, `ticket.create_leak_check` (F6, D-181)<br>**KY**: `ticket.read_assigned`, `ticket.update_progress`<br>**BQT**: `ticket_summary.read` | unit (cư dân); building (staff) |
| Phân loại/phân công ticket | **HC**: `ticket.triage`, `ticket.assign`<br>**BQL**: `ticket.assign_approve` | building |
| Xử lý work order, checklist | **BQL**: `work_order.read`<br>**KY**: `work_order.read`, `work_order.execute`, `checklist.submit` | building; assignee |
| Lập/duyệt kế hoạch bảo trì | **BQL**: `maintenance_plan.write`, `maintenance_plan.approve`<br>**KY**: `maintenance_plan.write`<br>**BQT**: `maintenance_plan.read_for_approval`, `maintenance_plan.approve_bqt` | building |
| Quét QR thiết bị | **KY**: `asset_qr.scan` | building; assignee + ca |
| Tạo QR khách/shipper | **RES**: `access_pass.create`, `access_pass.read_own`, `access_pass.revoke_own`, `gate.list_own`<br>**HC**: `access_pass.read`<br>**BQL**: `access_pass.read`, `access_pass.revoke`<br>**BV**: `access_pass.read_at_gate` | unit (cư dân); building (staff) |
| Duyệt chuyển đồ/thi công | **RES**: `move_request.create`<br>**HC**: `move_request.approve`<br>**BQL**: `move_request.approve`<br>**BV**: `move_request.read` | unit; building |
| Quét/xác nhận tại chốt | **BV**: `gate.scan`, `gate.deny` | gate/building |
| Soạn/phát thông báo | **RES**: `announcement.read_own`<br>**HC**: `announcement.write`, `announcement.publish`<br>**BQL**: `announcement.read_pending`, `announcement.approve` | building/project |
| Đặt tiện ích | **RES**: `amenity_booking.create`, `amenity_booking.cancel_own`, `amenity_booking.read_own`<br>**HC**: `amenity_booking.read_pending`, `amenity_booking.approve`, `amenity_booking.reject`, `amenity_booking.mark_no_show`<br>**BQL**: `amenity_booking.read`, `amenity.read`<br>**QT**: `amenity.configure` | unit; project |
| Hỏi đáp FAQ (A2) | **RES**: `ai.faq.ask`<br>**HC**: `kb.manage`<br>**BQL**: `kb.read`, `kb.approve`<br>**QT**: `ai.faq.configure` | unit; project |
| Xem cờ bất thường (A3) | **BQL**: `anomaly_flag.read`<br>**KT**: `anomaly_flag.read`<br>**KY**: `anomaly_flag.read`, `anomaly_flag.close`<br>**BQT**: `anomaly_summary.read` | building |
| Xem nhật ký | **BQL**: `audit.read`<br>**QT**: `audit.read`<br>**BQT**: `audit_summary.read` | building/project |
| Báo cáo tổng hợp | **BQL**: `report.read`<br>**KT**: `report.read`<br>**TQ**: `report.read`<br>**KY**: `report.read_technical`<br>**QT**: `report.read`<br>**BQT**: `report.read_summary` | building/project |
| Duyệt thay/quay vòng đồng hồ (CR-001) | **BQL**: `meter_replacement.approve`, `meter_replacement.read_pending`<br>**KT**: `meter_replacement.request`<br>**TQ**: `meter_replacement.request`<br>**KY**: `meter_replacement.request` | building |
| Đề nghị/duyệt đính chính chỉ số (CR-001) | **BQL**: `meter_reading_correction.read`, `meter_reading_correction.approve`<br>**KT**: `meter_reading_correction.read`, `meter_reading_correction.request`<br>**TQ**: `meter_reading_correction.read`, `meter_reading_correction.request`<br>**KY**: `meter_reading_correction.read`, `meter_reading_correction.request` | building |
| Khóa chỉ số kỳ (CR-001) | **BQL**: `billing_period.lock_readings_approve`<br>**KT**: `billing_period.lock_readings_request`<br>**TQ**: `billing_period.lock_readings_request`<br>**KY**: `billing_period.lock_readings_request` | building |
| Đóng sổ tài chính kỳ (CR-001) | **BQL**: `billing_period.close`<br>**KT**: `billing_period.reconciliation_prepare`<br>**BQT**: `period_close_summary.read` | project |
| Xác minh người nộp tiền (CR-001) | **BQL**: `payment.payer_link_read`, `payment.payer_verify`<br>**KT**: `payment.payer_link_read`, `payment.payer_link_request`<br>**TQ**: `payment.payer_link_read`, `payment.payer_link_request` | building |
| Nhập biên bản/cập nhật hộ nhà thầu (CR-001) | **BQL**: `contractor_record.write` | building |
| Báo sự cố khẩn (CR-001) | **RES**: `incident.report`<br>**HC**: `incident.report`<br>**BQL**: `incident.report`<br>**KY**: `incident.report`<br>**BV**: `incident.report` | unit (cư dân); building (staff) |
| Mở hồ sơ sự cố, chọn người phụ trách (CR-001) | **HC**: `incident.open`<br>**BQL**: `incident.open`<br>**KY**: `incident.open`<br>**BV**: `incident.open` | building |
| Ghi diễn biến sự cố (CR-001) | **HC**: `incident.log_assigned`<br>**BQL**: `incident.log`<br>**KY**: `incident.log_assigned`<br>**BV**: `incident.log_assigned` | building; người được phân công |
| Phân công người xử lý sự cố (CR-001) | **HC**: `incident.assign_when_bql_absent`<br>**BQL**: `incident.assign`<br>**KY**: `incident.assign_when_bql_absent`<br>**BV**: `incident.assign_when_bql_absent` | building; người mở khi BQL vắng |
| Chỉ định người xác nhận phục hồi (CR-001) | **BQL**: `incident.designate_confirmer` | building |
| Xác nhận phục hồi (CR-001) | **BQL**: `incident.confirm_recovery`<br>**KY**: `incident.confirm_recovery` | building; người được chỉ định |
| Đề nghị hạ mức sự cố (CR-001) | **HC**: `incident.downgrade_request`<br>**BQL**: `incident.downgrade_request` | building |
| Quyết định hạ mức, đóng sự cố (CR-001) | **BQL**: `incident.downgrade_decide`, `incident.close`<br>**BQT**: `incident_summary.read` | building |
| Danh mục thiết bị: tạo/sửa/ngừng (CR-001) | **BQL**: `asset.change_read`, `asset.approve`<br>**KY**: `asset.change_read`, `asset.request` | building |
| Danh mục đồng hồ: tạo/sửa/ngừng (CR-001) | **BQL**: `meter.change_read`, `meter.approve`<br>**KT**: `meter.change_read`, `meter.request`<br>**TQ**: `meter.change_read`, `meter.request`<br>**KY**: `meter.change_read`, `meter.request` | building |
| Danh mục cổng/chốt: tạo/sửa/ngừng (CR-001) | **BQL**: `gate.change_read`, `gate.approve_change`<br>**BV**: `gate.change_read`, `gate.request_change` | building |
| Đóng/mở tiện ích để bảo trì (CR-001) | **BQL**: `amenity.close_for_maintenance` | project/building |
| Đính chính nhật ký (bản bổ sung liên kết) (CR-001) | **BQL**: `audit.correct` | building/project |
| Kích hoạt Kill Switch AI (CR-001, D-050) | **BQL**: `ai.control.killswitch_activate`<br>**QT**: `ai.control.killswitch_activate` | project |
| Hủy Kill Switch, đổi cờ AI (CR-001, D-050) | **QT**: `ai.control.killswitch_release`, `ai.control.flags_write` | project |
| Xem lịch sử của chính mình sau khi hết quan hệ (CR-001) | **RES**: `history.read_own` | own records |
| Quản lý tài khoản, vai trò, cấu hình hệ thống | **QT**: `account.manage`, `role.assign`, `config.system` | project |

Vai trò viết tắt: RES cư dân · HC Hành chính/CSKH · BQL Trưởng/phó BQL · KT Kế toán · TQ Thủ quỹ · KY Kỹ thuật · BV Bảo vệ · QT Quản trị HT · BQT.

Các action `kb.read`, `config.fee.read`, `*.read_pending`, `*.read_for_approval`, `unit.read`, `person.read` là **quyền đọc có giới hạn** (danh sách việc chờ hoặc đối tượng đang xử lý, trường tối thiểu), thêm theo API-RV-03 để người lập/duyệt có đường đọc; **không** suy rộng mọi ghi/duyệt thành quyền đọc toàn bộ PII.

Ghi chú diễn giải (cần xác nhận, SEC-08): (a) hàng 1 ô `D` của BQL ánh xạ `profile.approve` (SRS không nêu rõ đối tượng duyệt); (b) hàng 18: `access_pass.revoke` cho BQL lấy từ FR-QR-06 ("người tạo hoặc BQL") — **đã chốt D-099 (31/10/2026): BQL thu hồi trong tòa mình, SRS §3 đã làm rõ**; (c) hàng 13: `ticket.confirm_handover` của BQL là bước "V+D" (FR-TKT-07).

**Quyền trước đây ngoài ma trận SRS:** từ rev.1 (CR-001, 19/10/2026) đã thành hàng riêng ở SRS §3 và nằm trong bảng 5.1/5.2: duyệt thay đồng hồ (`meter_replacement.*`, D-060/D-071), nhập biên bản nhà thầu (`contractor_record.write`), Kill Switch (`ai.control.*`: vai trò theo D-050, APPROVED qua D-053/ADR-P15; FR-AI-16 thêm bởi CR-001 là USER DECISION D-074, chưa Gate 3). `permission-matrix.json` không còn mục `extra`.

**Hai họ AI (RV-02):** `ai.control.*` là action **điều khiển** (đổi trạng thái AI). `ai.run.*` là **thao tác của AI Gateway** (không phải action vai trò): `ai.run.a1` (gợi ý ticket), `ai.run.a2` (hỏi đáp), `ai.run.a3` (cờ bất thường), `ai.run.ocr`. Ánh xạ từ action của người dùng: `ai.faq.ask` → `ai.run.a2`; `ticket.triage` (xem/yêu cầu gợi ý) → `ai.run.a1`; job `/ai/a3/run` và `anomaly_flag.*` → `ai.run.a3`; `meter_reading.record` với OCR → `ai.run.ocr`. Kill Switch được kiểm **ở cổng vào AI Gateway** (sau khi Policy đã cho phép action người dùng), nên mọi đường vào đều bị chặn mà không cần đổi tên action vai trò. Kill Switch chỉ chặn họ `ai.run.*`; **không bao giờ** chặn `ai.control.*`, nếu không SYSADMIN không bật lại được (D-050).

**Quy mô:** 163 action × 9 vai trò = 1467 cặp (vai trò, action) trong ma trận; 243 cặp được cấp (D-177 và G8 thêm quyền; D-181 thêm `ticket.create_leak_check` cho BQL; số theo `grants.drift.test.ts`). Trước đó: 149 action, 220 cặp được cấp, 1121 cặp bị từ chối (QA-34 thêm `amenity.read` cho BQL, chỉ đọc; CR-008 thêm `gate.list_own` cho RES; CR-007 thêm `amenity_booking.reject`, `amenity_booking.mark_no_show`; trước đó 145/216/1305).

Rev.4 (D-081) **không thêm action**: `GET /me/alerts` = `session` (chỉ dòng của người gọi); đề nghị/duyệt hoàn tiền dùng `adjustment.request`/`adjustment.approve`. Vì vậy số 145 action và 216 cặp không đổi.

## 6. Phiên, CSRF, mật khẩu, khóa tài khoản (ADR-P04, NFR-01)

| Hạng mục | Thiết kế | Nhãn |
|---|---|---|
| Phiên | phía máy chủ trong `auth_session`; mã phiên ngẫu nhiên ≥ 128 bit chỉ ở cookie, DB lưu SHA-256; thu hồi được (đăng xuất, đổi mật khẩu, quản trị khóa) | APPROVED (ADR-P04) + PROPOSAL chi tiết |
| Cookie | `HttpOnly`, `Secure`, `SameSite=Lax` (Strict cho khu vực quản trị nếu không cần liên kết ngoài), tên có tiền tố `__Host-`, không `Domain` | ADR + PROPOSAL |
| Hạn phiên | idle ((30 phút)), tuyệt đối ((12 giờ)); gia hạn trượt trong giới hạn tuyệt đối; cấu hình | giữ chỗ |
| CSRF | mã CSRF theo phiên (`csrf_secret_hash`), gửi qua header cho mọi `POST/PUT/PATCH/DELETE`; kiểm `Origin`/`Sec-Fetch-Site`; API không dùng cookie để quyết định **quyền** | ADR-P04 (CSRF APPROVED) |
| Mật khẩu | băm chậm có muối (thuật toán hiện hành, tham số chốt khi implement; không tự chọn ở đây); độ dài tối thiểu ((12)), kiểm danh sách mật khẩu phổ biến; không buộc đổi định kỳ | PROPOSAL (SR-03) |
| Khóa tài khoản | `failed_count` + `locked_until` trong `user_account`; (5) lần sai liên tiếp ⇒ khóa ((15 phút)), tăng dần được; lần sai thứ 6 bị từ chối kể cả mật khẩu đúng trong thời gian khóa; **sống sót qua khởi động lại** (lưu DB); phản hồi lỗi không phân biệt "sai tên"/"sai mật khẩu" | NFR-01 AC, ADR-P04 |
| Giới hạn tốc độ | trong tiến trình theo IP/tài khoản/endpoint (đăng nhập, quét QR, hỏi A2); **cấm chạy nhiều bản sao** khi chưa có kho dùng chung | ADR-P13 (APPROVED) |
| Đặt lại mật khẩu | do Quản trị HT thực hiện (`PATCH /accounts/{id}`, không cho chính mình): máy chủ sinh mật khẩu tạm ≥ 16 ký tự, trả một lần, không lưu rõ/log/audit/idempotency; thu hồi tường minh mọi phiên; bật `user_account.must_change_password` (cả khi tạo tài khoản, `POST /accounts` không trả mật khẩu). Khi cờ bật, `AuthGuard` (sau phiên và CSRF, trước Policy) chỉ cho `POST /auth/password`, `POST /auth/logout`, `GET /auth/me`; route khác 403 `PASSWORD_CHANGE_REQUIRED`. `POST /auth/password`: verify ngoài transaction, `FOR UPDATE` + so hash (409 khi đổi đồng thời); mới ≥ `AUTH_MIN_PASSWORD_LENGTH` (12) sau NFC, ≤ 1024, khác hiện tại, không trong danh sách phổ biến; sai mật khẩu hiện tại tính vào khóa tạm, chạm ngưỡng thu hồi mọi phiên; thành công tắt cờ, thu hồi mọi phiên, cấp phiên mới. Mật khẩu tạm không có thời hạn riêng. **Không** quy trình email tự phục vụ ở MVP | CR-004 (D-107); SEC-02 đóng |
| Thiết bị gốc/app đóng gói | chưa có; nếu có thì token truy cập + làm mới thu hồi được, Policy không đổi | ADR-P04 |
| **MFA/TOTP** | **chưa duyệt**. Điểm mở rộng: bước xác thực thứ hai sau mật khẩu cho SYSADMIN/ACCOUNTANT; `auth_session` thêm `mfa_verified_at`. Rủi ro R-13 và biện pháp thay thế (mật khẩu mạnh, khóa, phiên ngắn cho SYSADMIN, audit) ghi nhận | chưa duyệt |

## 7. QR ra vào và QR thiết bị

| Quan tâm | Thiết kế | Truy vết |
|---|---|---|
| Mã QR | chuỗi ngẫu nhiên ≥ 128 bit, không chứa thông tin; DB chỉ lưu SHA-256 (`token_hash`); tra cứu và kiểm tra **phía máy chủ** | BR-741, FR-QR-01/07 |
| Kiểm khi quét | còn hạn, còn lượt, đúng cổng, chưa thu hồi, chưa bị quan hệ cư trú kết thúc thu hồi; giảm lượt nguyên tử (data-model §6) | FR-QR-06/07, INV-10 |
| Cổng ↔ pass (AF-014) | `access_pass.building_id = gate.building_id`; kiểm hiệu lực quan hệ tạo pass tại lúc quét (`ResidencyReader`) | FR-QR-06/07, FR-RES-05 |
| Từ chối | bảo vệ từ chối **bắt buộc lý do**; mọi kết quả (kể cả không tìm thấy mã: chỉ lưu băm mã trình ra) ghi `gate_scan_log` + audit | FR-QR-09/11 |
| Quét thiết bị (Kỹ thuật) | chỉ mở điều kiện: người quét được giao, đúng thiết bị, đúng ca (cửa sổ giờ trong `config_value`, không lịch trực theo người; AF-012) | FR-QR-02 |
| QR bị chụp lại | giảm bằng hạn ngắn, lượt, thu hồi; rủi ro còn lại **nêu trong luận văn** | FR-QR-12 |
| Dò mã | giới hạn tốc độ quét theo bảo vệ/cổng/IP; không gợi ý đã đúng một phần | NFR-03 |
| Khóa QR theo số lần quét sai (RV-02) | **chưa duyệt**; chỉ ghi điểm mở rộng: đếm `denied_unknown` theo cổng/người quét, không tự khóa pass | chưa duyệt |
| Thông tin khách | `guest_label` là PII; hiển thị cho bảo vệ ở mức tối thiểu; retention 12 tháng (cấu hình) | FR-QR-11, BR-785 |
| Ngoại tuyến | nhập bù thủ công đánh dấu, không đồng bộ tự động | NFR-13 |

PWA camera cần HTTPS (secure context) — ràng buộc triển khai (ADR-P08), không phải quyết định bảo mật mới.

## 8. Sự kiện nhật ký (audit) — FR-AUD-02

Mỗi hàng là một `action` trong `audit_log` (một sự kiện ⇒ đúng một bản ghi, ghi cùng giao dịch; **ngoại lệ** `authz.denied`: các lần từ chối lặp trong cửa sổ được gộp vào `suppressed` của bản ghi kế tiếp, §3 bước 9). Trường chung: người, thời điểm, đối tượng, trước/sau (**không giá trị PII**), lý do, `correlation_id`.

| Nhóm | `action` | Nguồn FR |
|---|---|---|
| Cư dân/quyền | `residency.create`, `.approve`, `.reject`, `.end`, `.retro_end`, `.end_applied`; `role.assign`, `role.revoke`; `account.create`, `.lock`, `.unlock`, `.password_reset` | FR-RES-02…05/10, FR-AUTH-07 |
| Xe/thẻ | `vehicle.register`, `.approve`, `.end`; `card.issue`, `.lock`, `.lost`, `.reissue` | FR-RES-11/12 |
| Cấu hình | `config.change` (khóa, hiệu lực, trước/sau) | FR-CFG-02 |
| Chỉ số | `meter.record`, `.verify`, `.replace`, `.lock_period` | FR-MTR |
| Phí | `fee.draft`, `.submit`, `.review`, `.approve`, `.issue`, `.replace`, `.cancel` | FR-FEE, FR-PAY-12 |
| Thu/đảo | `payment.record`, `.assign`, `.reverse`, `.refund`, `.duplicate_confirmed`; `adjustment.request`, `.approve`, `.reject` | FR-PAY |
| Ticket | `ticket.status_change`, `.assign`, `.reopen`, `.autoclose`, `.merge` | FR-TKT |
| Sự cố | `incident.open`, `.step`, `.recovery_confirm`, `.close` | FR-EMG |
| Bảo trì | `maintenance.plan_approve`, `.task_submit`, `.task_confirm` | FR-MNT |
| QR | `qr.pass_create`, `.revoke`, `.scan_allowed`, `.scan_denied`, `.asset_scan`, `.asset_denied`, `.backfill` | FR-QR |
| Thông báo | `announcement.publish`, `.withdraw`, `.correct` | FR-NTF |
| Tiện ích | `booking.create`, `.cancel`, `.noshow`, `.amenity_config` | FR-AMN |
| AI | `ai.suggest`, `.decide`, `.flag_open`, `.flag_close`, `ai.control_change` (Kill Switch, cờ A1/A2/A3/OCR, cờ External LLM, đổi nhà cung cấp/hạn mức), `ai.blocked_by_guard` | FR-AI, ADR-P15 §2.2 |
| Bảo mật | `auth.login_success` (tùy cấu hình), `auth.login_fail` (qua `login_attempt`), `auth.logout`, `auth.session_revoked`, `auth.password_changed` (chính chủ đổi mật khẩu, không mật khẩu; CR-004), `auth.account_temp_locked` (khóa tạm do vượt ngưỡng đăng nhập sai; đối tượng `user_account`, người thực hiện = hệ thống, không ghi tên đăng nhập nhập sai), `authz.denied` (cặp vai trò/action/loại đối tượng, không nội dung; có `suppressed` khi gộp) | FR-AUTH-02, NFR-01 |
| Nền tảng (L0A) | `file.upload` (đối tượng `file_object`), `approval.request`, `approval.cancel`, `separation_disabled` (quyết định khi cấu hình tắt tách quyền, NT-D3) | FR-MTR-01, FR-AUTH-04 |
| Đính chính | `audit.correct` (`corrects_audit_id`) | FR-AUD-07 |

Quy tắc: audit đọc theo quyền (§5: xem nhật ký); không có endpoint ghi/sửa/xóa (FR-AUD-01); Kill Switch có audit `người, thời điểm, giá trị cũ/mới, lý do` (ADR-P15 §2.2). Log ứng dụng (JSON) tách riêng, không PII, có mã tương quan.

## 9. Phân loại PII và hiển thị

Phân loại theo cột: [data-model §9](data-model-v0.1.md). Quy tắc hiển thị (FR-AUTH-06, SC-413):

- **Mặc định che**: SĐT/email cư dân: chủ thể, Hành chính/CSKH, Trưởng/phó BQL thấy đủ; Kế toán/Thủ quỹ chỉ thấy tên và căn (không SĐT/email, không che một phần; D-103, A30); BQT, Bảo vệ, Kỹ thuật không thấy (trừ phạm vi đã duyệt); biển số chỉ cho Hành chính/BQL/Bảo vệ tra cứu.
- **Xuất báo cáo** (FR-AUD-05): chỉ cột cần thiết; không PII thừa; vai trò `sa_report` không đọc bảng PII.
- **Gửi ngoài**: C2 (PII, ảnh cư dân, văn bản tự do của cư dân) **không bao giờ** ra External LLM (D-022, FR-AI-04); PayloadGuard phát hiện PII chỉ là lớp chặn thêm, không phải căn cứ cho phép (ADR-P06).
- **Log**: không ghi PII/mật khẩu/token/mã QR; ghi id.
- **Luật áp dụng** (A09/SR-06): theo khung đã chọn ở D-136 (Luật 91/2025/QH15 và NĐ 356/2025/NĐ-CP), chưa đối chiếu toàn văn từng điều khoản; không tuyên bố tuân thủ (CR-010).

## 10. Bảo mật tệp và đầu vào

| Mục | Thiết kế (PROPOSAL) |
|---|---|
| Tải lên | giới hạn kích thước/loại MIME theo `purpose` (ảnh ≤ 5 MB, tài liệu ≤ 10 MB, đã duyệt D-103; đổi ở một chỗ, vượt ⇒ 422 `FILE_TOO_LARGE`; không nén hay xóa EXIF); kiểm magic bytes; đổi tên về khóa nội bộ; không phục vụ trực tiếp từ đường dẫn; tải qua endpoint kiểm quyền |
| Ảnh | ảnh đồng hồ/ticket gắn `building_id`; chỉ người có quyền đối tượng tải; không gửi ra ngoài |
| Đầu vào | kiểm lược đồ mọi request (thư viện chọn ở api-contract); từ chối trường lạ; tham số hóa truy vấn; mã hóa đầu ra giao diện |
| Header | CSP chặt, `X-Content-Type-Options`, `Referrer-Policy`, HSTS ở proxy TLS |
| Bí mật | không secret/`.env` trong repo; nạp từ môi trường; quét secret trong CI (`scripts/check.ps1`) |
| Phụ thuộc | quét dependency trong CI (ADR-P11) |

## 11. Trạng thái AI, Kill Switch và kiểm soát egress (ADR-P06, P15, D-050)

### 11.1. Máy trạng thái điều khiển (lưu `ai_control_event`, chỉ-thêm)

| Điều khiển | Giá trị mặc định | Ai đổi | Lý do bắt buộc | Nhãn |
|---|---|---|---|---|
| `kill_switch` | tắt (không kích hoạt) | **Kích hoạt:** SYSADMIN hoặc BQL_HEAD · **Hủy (bật lại AI):** chỉ SYSADMIN | Có (cả hai chiều) | APPROVED (D-050) |
| `local_ai` | bật | SYSADMIN | Có | APPROVED về vai trò |
| `external_llm` | **tắt (L0)** | SYSADMIN; bật còn cần Payload Approval Policy + nhà cung cấp + ngân sách (**chưa duyệt**) | Có | APPROVED mặc định L0; điều kiện bật chưa duyệt |
| `feature_a1/a2/a3/ocr` | bật (a1, a2, a3), ocr tắt (Đợt 4) | SYSADMIN | Có | PROPOSAL |
| `provider`, `monthly_budget` | không có | — | — | **chỉ chỗ chừa** (chưa duyệt) |

Mỗi thay đổi = thêm một dòng `ai_control_event` + `audit_log` `ai.control_change`, cùng giao dịch. Trạng thái hiện hành = dòng mới nhất mỗi khóa; hiển thị cho SYSADMIN/BQL_HEAD và ghi trong `ai_usage_log` (ADR-P15 §2.2).

### 11.2. Thứ tự đánh giá yêu cầu AI (ADR-P06 §1.4)

1. Kill Switch kích hoạt ⇒ từ chối mọi yêu cầu **chạy** AI (`ai.run.*` của Gateway; ghi `ai_usage_log.status=refused_kill_switch`; `ai.control.*` vẫn được xét quyền bình thường để SYSADMIN hủy kích hoạt), **nghiệp vụ thủ công tiếp tục** (phân loại tay, tìm tài liệu thủ công, kiểm chỉ số tay).
2. Cờ tính năng tắt ⇒ bỏ qua tính năng đó.
3. Định tuyến nhánh: cục bộ (mặc định) · External LLM (chỉ khi mức L1/L2 bật hợp lệ) · ML Worker (không triển khai).
4. Nhánh ngoài: PayloadGuard (lược đồ đã duyệt + phát hiện PII) → ngân sách/rate limit → gọi → xác thực đầu ra.

| Sự kiện | Hành vi |
|---|---|
| External LLM lỗi/timeout/hết quota/PayloadGuard chặn | **chỉ nhánh ngoài** rơi về cục bộ hoặc từ chối có hướng dẫn; AI cục bộ **không** bị tắt; ghi nhật ký |
| AI cục bộ lỗi | A1 → phân loại tay; A2 → từ chối chuyển BQL; A3 → không sinh cờ; không chặn nghiệp vụ (FR-AI-02, FR-AI-08) |
| Ca khẩn | không đi qua AI (FR-EMG-01, FR-AI-03) |

### 11.3. Ràng buộc đã duyệt vs chưa duyệt

- **Đã duyệt:** quyền kích hoạt/hủy/đổi cờ (D-050); ưu tiên Kill Switch; mặc định L0; AI cục bộ độc lập LLM.
- **Chưa duyệt (không đưa vào thiết kế như yêu cầu):** Payload Approval Policy, nhà cung cấp và ngân sách LLM (chỉ chỗ chừa), FR Kill Switch (cần change request), ML Worker.
- Khóa API ngoài (nếu sau này có) chỉ ở máy chủ, không log/DB/kho mã/trình duyệt (ADR-P15 #5).
- Chống prompt injection: dữ liệu có dấu phân cách, LLM không công cụ/ghi, **Policy kiểm quyền trước khi dựng ngữ cảnh** (A2 không truy xuất căn khác, FR-AI-09).

## 12. Bảo mật tầng cơ sở dữ liệu

Tham chiếu [data-model §7](data-model-v0.1.md): vai trò `sa_owner`, `sa_app`, `sa_retention`, `sa_report`, `sa_backup`; `sa_app` chỉ INSERT/SELECT trên bảng chỉ-thêm; bảng thuộc `sa_owner`; trigger chặn UPDATE/DELETE là lớp thứ hai; dọn dẹp retention qua `sa_retention`. Kết nối DB cấu hình TLS nếu DB tách máy (cùng máy Docker network: không công khai cổng DB).

## 13. Mô hình mối đe dọa (rút gọn, STRIDE)

| Mối đe dọa | Điểm vào | Biện pháp | Ca kiểm thử |
|---|---|---|---|
| Giả mạo danh tính | đăng nhập | băm chậm, khóa tài khoản, giới hạn tốc độ, phản hồi lỗi chung | NT-F1…F3 |
| Sửa dữ liệu/sổ cái | API, SQL | không có endpoint sửa; quyền DB; trigger; đảo | NT-E1…E5 |
| Chối bỏ | thao tác tài chính/duyệt | audit cùng giao dịch, maker-checker | NT-D1…D4 |
| Lộ thông tin | truy cập căn/tòa khác, đoán ID, PII | phạm vi 404, Policy, che PII | NT-B1…B6, NT-C1…C3 |
| Từ chối dịch vụ | quét QR, đăng nhập | giới hạn tốc độ, một instance | NT-H5 |
| Leo thang đặc quyền | gán vai trò | chỉ SYSADMIN gán; audit; bảo vệ quyền cuối cùng | NT-A1…A3, NT-I |
| Đánh cắp phiên/CSRF | cookie | HttpOnly/Secure/SameSite, CSRF token | NT-F4…F7 |
| Rò dữ liệu qua AI | gọi ngoài | L0 mặc định, PayloadGuard, Kill Switch | NT-G1…G6 |
| Dùng lại QR | cổng | hạn/lượt/thu hồi/atomic | NT-H1…H6 |

## 14. Danh sách ca kiểm thử phủ định (SC-109, cổng CI)

Cổng CI: **mọi ca dưới đây phải đạt** trước khi gộp.

### 14.1. Nhóm A — ma trận action × vai trò (sinh từ dữ liệu, kỳ vọng độc lập)

NT-A1: với **mỗi cặp (vai trò, action)** của §5.2 (1.341 cặp, 149 action × 9 vai trò, 220 cặp được cấp; số sinh tự động ở dòng Quy mô) sinh một ca: cặp được cấp ⇒ cho phép trong phạm vi hợp lệ; cặp không được cấp ⇒ 403/404 và có `authz.denied`. Cổng này kiểm cả ô có giá trị (không chỉ ô "–"), ví dụ BQT `ticket.update` bị chặn dù BQT có `ticket_summary.read`; Bảo vệ `vehicle.approve` bị chặn dù có `vehicle.lookup`; Kế toán `fee_notice.approve` bị chặn dù có `fee_notice.review`.
NT-A2: **kỳ vọng độc lập với Policy:** bảng kỳ vọng nằm trong tệp fixture kiểm thử riêng, tạo từ SRS §3 và được người rà soát đối chiếu từng hàng; test **không** import dữ liệu Policy để tự xác nhận. Một kiểm tự động phụ: ô "–" trong SRS ⇒ vai trò không có action nào trong hàng.
NT-A3: ca riêng cho phân biệt đọc / tạo / thu hồi / duyệt: người tạo QR và BQL thu hồi được, Hành chính chỉ đọc; V không tự thành quyền revoke (FR-QR-06).

### 14.2. Các nhóm khác

| ID | Ca | Kỳ vọng | Truy vết |
|---|---|---|---|
| NT-B1 | Cư dân căn A mở/đoán id thông báo phí/ticket/xe/QR của căn B | 404, không lộ tồn tại | FR-AUTH-03, SC-109 |
| NT-B2 | Cư dân liệt kê danh sách có lọc/phân trang | chỉ thấy căn mình; tổng số không lộ | FR-AUTH-03 |
| NT-B3 | Staff tòa 1 truy cập đối tượng tòa 2 | 404 | FR-AUTH-02 |
| NT-B4 | Staff gán toàn dự án truy cập mọi tòa | được (theo ma trận) | — |
| NT-B5 | Sửa `building_id`/`unit_id` trong body để vượt phạm vi | bị bỏ qua/từ chối; phạm vi lấy từ đối tượng thật | NFR-02 |
| NT-B6 | Tham số lọc `unitId` khác căn của mình | 404/rỗng, không lỗi 500 | FR-AUTH-03 |
| NT-B7 | Cư dân A gắn `file_id` do người khác tải, hoặc tệp đã gắn vào đối tượng khác | 404, không gắn | AF-014 |
| NT-B8 | Pass tòa A quét tại cổng tòa B (kể cả `gate_id` rỗng) | `denied_gate`, không trừ lượt | AF-014 |
| NT-B9 | `GET /me/alerts` với tham số `user_id` khác | chỉ trả dòng của người gọi | AF-011 |
| NT-C1 | Quan hệ cư trú `ended`: truy cập dữ liệu căn **từ kỳ sau**, tạo QR, đặt tiện ích | từ chối; QR đã thu hồi | FR-RES-05, INV-3 |
| NT-C2 | Quan hệ `pending`/`rejected` | không có quyền app | FR-RES-02/03 |
| NT-C3 | Hai chủ chồng ngày không ghi chú đồng sở hữu | chặn (DB EXCLUDE) | FR-RES-06 |
| NT-C7 | Kết thúc quan hệ `valid_to` tương lai: sau 00:00 ngày kế tiếp (job chưa chạy) quét QR/đặt chỗ; sau job | quét bị từ chối; sau job pass `revoked`, đặt chỗ tương lai `cancelled`, quota trả, xe/thẻ kết thúc | AF-006 |
| NT-D1 | Lập thông báo phí rồi tự duyệt (tách quyền bật) | chặn | FR-AUTH-04 |
| NT-D2 | Cùng người đề nghị và duyệt điều chỉnh/đăng ký xe | chặn | FR-AUTH-04, FR-PAY-13 |
| NT-D3 | Tách quyền tắt: cùng người lập–duyệt | cho phép, có audit `separation_disabled` | SR-01 |
| NT-D4 | BQT sửa chỉ số/giao dịch/ticket; BQT duyệt bước đã bật | từ chối sửa; duyệt thành công | FR-AUTH-05 |
| NT-E1 | `sa_app` UPDATE/DELETE `ledger_entry`, `payment_txn`, `audit_log` | lỗi quyền DB | ADR-P03, FR-PAY-05, FR-AUD-01 |
| NT-E2 | API sửa/xóa giao dịch/nhật ký/thông báo đã phát hành | 405/403, không tồn tại endpoint | FR-PAY-05, FR-FEE-08 |
| NT-E3 | Trigger chặn UPDATE khi dùng quyền cao (kiểm lớp 2) | lỗi trigger | INV-6/7 |
| NT-E4 | Sai giao dịch ⇒ đảo | tạo reversal; số dư đúng | FR-PAY-15 |
| NT-E5 | Kỳ khóa: sửa trực tiếp chỉ số | chặn; chỉ qua điều chỉnh | FR-MTR-07 |
| NT-E6 | Đảo giao dịch có `credit_in` đã bị `credit_apply` tiêu | 409 `CREDIT_ALREADY_APPLIED`, sổ cái không đổi | AF-009 |
| NT-E7 | Hoàn tiền vượt Dư có / cùng người lập và duyệt | 422/409 `REFUND_EXCEEDS_CREDIT`; 403 `SEPARATION_OF_DUTIES` | AF-010 |
| NT-F1 | 6 lần đăng nhập sai liên tiếp | khóa tạm; đúng mật khẩu vẫn từ chối trong thời gian khóa | NFR-01 |
| NT-F2 | Khởi động lại dịch vụ giữa lúc khóa | vẫn khóa (DB) | ADR-P04 |
| NT-F3 | Phản hồi tên sai vs mật khẩu sai | cùng thông điệp/độ trễ gần nhau | NFR-03 |
| NT-F4 | Request thay đổi trạng thái thiếu/sai CSRF | 403 | ADR-P04 |
| NT-F5 | Phiên bị thu hồi/đăng xuất dùng lại | 401 | ADR-P04 |
| NT-F6 | Cookie thiếu `HttpOnly/Secure/SameSite` | kiểm tra đầu ra phản hồi | ADR-P04 |
| NT-F7 | Mật khẩu xuất hiện trong log/DB dạng rõ | quét: không | NFR-01 |
| NT-F8 | Cờ buộc đổi bật, gọi route nghiệp vụ (GET và POST có CSRF đúng) | 403 `PASSWORD_CHANGE_REQUIRED`; `/auth/me`, `/auth/logout` vẫn được | CR-004 |
| NT-F9 | Đặt lại mật khẩu khi người dùng có 2 phiên (một phiên tạo cùng mốc `password_changed_at`) | cả hai 401; mật khẩu tạm đăng nhập được, cờ bật; `account.password_reset` không chứa mật khẩu; `idempotency_key`/`audit_log`/log không có mật khẩu tạm | CR-004, AUTH-RV-01 |
| NT-F9b | Quản trị HT đặt lại tài khoản của chính mình | 403 `FORBIDDEN`, không đổi gì | CR-004 |
| NT-F10 | `POST /auth/password` sai mật khẩu hiện tại 5 lần | 422 mỗi lần; khóa tạm, thu hồi mọi phiên, `auth.account_temp_locked` | CR-004 |
| NT-F10b | Đặt lại và đổi mật khẩu đồng thời | một bên thắng; đặt lại commit trước ⇒ đổi trả 409, cờ vẫn bật | CR-004 |
| NT-F11 | Đổi thành công khi có thêm phiên khác | cờ tắt; phiên khác và cookie cũ 401; phiên mới + CSRF mới; mật khẩu tạm hết dùng được | CR-004 |
| NT-G1 | Kill Switch kích hoạt rồi gọi `ai.run.*` (A1/A2/A3/OCR) | từ chối, ghi `refused_kill_switch`; ticket/chỉ số/tra cứu thủ công vẫn chạy | ADR-P15, FR-AI-02 |
| NT-G2 | Vai trò khác QT/BQL kích hoạt; BQL hủy kích hoạt | từ chối | D-050 |
| NT-G7 | **Dương tính:** Kill Switch đang kích hoạt, SYSADMIN gọi `ai.control.killswitch_release` kèm lý do | thành công, ghi `ai_control_event` + audit; AI chạy lại | RV-02, D-050 |
| NT-G8 | Kill Switch đang kích hoạt, QT đổi `ai.control.flags_write` | được (hoặc ghi nhận theo luật), không bị `ai_stopped` | RV-02 |
| NT-G3 | External LLM tắt (L0): gọi nhánh ngoài | không có egress; PayloadGuard chặn | ADR-P06, FR-AI-04 |
| NT-G4 | Payload chứa PII/ảnh/căn hộ | bị chặn; test egress giả | FR-AI-04, SC-305 |
| NT-G5 | A2 hỏi "căn B nợ bao nhiêu" từ cư dân căn A | từ chối | FR-AI-09 |
| NT-G6 | Đổi cờ AI không phải SYSADMIN | từ chối | D-050 |
| NT-H1 | QR hết hạn/hết lượt/sai cổng/đã thu hồi | `denied_*` đúng loại | FR-QR-07 |
| NT-H2 | N bảo vệ quét song song pass còn k lượt | đúng k thành công | SC-203/421 |
| NT-H3 | Chiều ra khi hết lượt | ghi nhận, không chặn | FR-QR-08 |
| NT-H4 | Kỹ thuật không được giao quét QR thiết bị | từ chối + audit | FR-QR-02 |
| NT-H5 | Dò mã ngẫu nhiên nhiều lần | giới hạn tốc độ; không tìm thấy ⇒ phản hồi giống nhau | NFR-03 |
| NT-H6 | Giới hạn QR hiệu lực mỗi căn | tạo thêm bị từ chối kể cả song song | FR-QR-04 |
| NT-H7 | Kỹ thuật được giao quét QR thiết bị ngoài cửa sổ giờ của ca | từ chối + audit `qr.asset_denied` | AF-012 |
| NT-I1 | Người không phải SYSADMIN gán vai trò/tạo tài khoản | từ chối | FR-AUTH-07 |
| NT-I2 | SYSADMIN gán vai trò ⇒ audit; không tự xóa audit | audit tồn tại | FR-AUTH-07 |
| NT-I3 | Bảo vệ xem công nợ/sửa xe | từ chối; trường hạn chế | FR-RES-15, FR-AUTH-06 |
| NT-I4 | Xuất báo cáo có PII thừa | không | SC-413 |
| NT-J1 | **Khác user:** người A thực hiện action với `Idempotency-Key` K; người B (cũng có quyền action) gửi lại K cùng nội dung | 422 `IDEMPOTENCY_MISMATCH`, thân phản hồi không chứa `response_body` của A, không tác dụng phụ | AF-023, NFR-05 |
| NT-J2 | **Khác path id:** K đã dùng cho `POST /adjustments/{id1}/approve`; gửi lại K cho `/adjustments/{id2}/approve` (body rỗng giống nhau) | 422 `IDEMPOTENCY_MISMATCH`, không trả kết quả của id1 | AF-023 |
| NT-J3 | **Khác action:** K đã dùng cho `POST /meter-reading-corrections/{id}/approve`; dùng lại K cho `POST /fee-batches/{id}/issue` | 422 `IDEMPOTENCY_MISMATCH`, không trả phản hồi cũ | AF-023 |
| NT-J4 | **Retry hợp lệ (dương tính):** cùng user, cùng endpoint chuẩn hóa kèm id, cùng nội dung, K cũ sau mất mạng | trả đúng phản hồi cũ; không ghi dòng thứ hai | FR-PAY-06, NFR-05 |
| NT-J5 | Hai request cùng K đồng thời (cùng user/endpoint/nội dung) | một ghi, một chờ unique index rồi trả phản hồi của bản đã commit; nếu bản đầu rollback thì bản sau tự chiếm key | NFR-05 |
| NT-J6 | `payment_txn.idempotency_key UNIQUE` dự phòng: bỏ qua tầng binding (test cấp DB) ghi hai `payment_txn` cùng key | vi phạm UNIQUE, giao dịch rollback (lớp dự phòng khớp data-model §5.5) | AF-023, FR-PAY-06 |

## 15. Danh sách kiểm ASVS chọn lọc (SR-04, NFR-03)

Cơ sở: nhóm chương của OWASP ASVS (**SOURCE CLAIM từ kiến thức nhóm, chưa đối chiếu văn bản chuẩn hiện hành**; không tuyên bố chứng nhận). Mỗi mục có kết quả **đạt / không áp dụng + lý do** khi rà soát (R). Đây là **đề xuất danh sách**, chốt ở Gate 3.

| Chủ đề | Mục kiểm (PROPOSAL) | Áp dụng | Kiểm bằng |
|---|---|---|---|
| Xác thực | băm chậm có muối; khóa tạm; phản hồi lỗi chung; không mật khẩu mặc định; MFA = chưa duyệt (ghi không áp dụng + rủi ro) | Có / MFA: không | T + R |
| Phiên | cờ cookie, hạn idle/tuyệt đối, thu hồi, đổi phiên sau đăng nhập, CSRF | Có | T |
| Kiểm soát truy cập | kiểm ở máy chủ, từ chối mặc định, phạm vi, chống IDOR, tách nhiệm vụ | Có | T (NT-A…D) |
| Kiểm tra đầu vào/mã hóa đầu ra | lược đồ đầu vào, truy vấn tham số hóa, mã hóa HTML, tải tệp | Có | T + R |
| Lỗi và nhật ký | không lộ stack/chi tiết; log không PII; audit đủ sự kiện | Có | T + R |
| Bảo vệ dữ liệu | phân loại PII, TLS, không PII trong repo, tối thiểu hóa | Có | R + T |
| Mật mã lưu trữ | băm mật khẩu, băm mã phiên/QR; khóa/bí mật ngoài repo | Có | R |
| Logic nghiệp vụ | lập–duyệt tách, bất biến sổ cái, chống chồng, idempotency | Có | T |
| Tệp | kiểm loại/kích thước, lưu ngoài web root | Có | T |
| API | xác thực/ủy quyền mỗi endpoint, giới hạn tốc độ, phiên bản (api-contract) | Có | T |
| Cấu hình | không secret trong repo, header bảo mật, ghim phiên bản | Có | R |
| Mật mã khóa công khai/chữ ký số, WebAuthn, OAuth/OIDC | — | Không áp dụng (ngoài phạm vi MVP) | R |

## 16. Lựa chọn kỹ thuật (PROPOSAL, chốt ở Gate 3)

### 16.1. Gói xác thực/phân quyền: `@nestjs/authentication`/`@nestjs/authorization` (0.1.x) hay tự lắp

| Tiêu chí (options §11.2) | Gói chính thức pre-1.0 | Tự lắp (service Policy + guard NestJS + phiên DB) |
|---|---|---|
| Phiên thu hồi lưu PostgreSQL; khóa sống sót khởi động lại | UNKNOWN: chưa kiểm khả năng lưu phiên ở DB và mô hình khóa | Có, thiết kế đầy đủ ở §6 |
| Biểu diễn phạm vi × quan hệ cư trú theo ngày | UNKNOWN (options §4.6: gói còn 0.1.0, bản đầu 29/09/2026) | Có, tự do mô hình hóa |
| Ghi chú phát hành, lịch sử bảo mật, test | ít (gói mới, FACT: pre-1.0, SOURCE CLAIM options) | tự viết và tự test (ma trận NT-A là cổng) |
| Công 2 người | thấp nếu phù hợp; rủi ro API đổi khi nâng cấp | trung bình; ổn định API |
| Thay thế được | Vừa | Vừa |

**Khuyến nghị (PROPOSAL, bằng chứng mỏng):** **tự lắp Policy trung tâm** (một service thuần, dữ liệu là ma trận §5) dùng cơ chế Guard của NestJS cho điểm vào; xem gói chính thức chỉ như thư viện hỗ trợ nếu PoC chứng minh phù hợp phạm vi × ngày hiệu lực. Ghim phiên bản. **Chưa chạy PoC nào ⇒ UNKNOWN.** Băm mật khẩu: chọn thuật toán chậm hiện hành ở implement (không chọn ở đây).

## 17. Điểm mở rộng và mục chưa duyệt

| Chủ đề | Xử lý |
|---|---|
| MFA/TOTP | chưa duyệt; điểm mở rộng §6; cần change request SRS; R-13 ghi nhận |
| Web Push | chưa duyệt; payload không PII nếu có (ADR-P08) |
| LLM provider/ngân sách/Payload Approval Policy | chưa duyệt; `ai_control_event` có chỗ chừa |
| Khóa QR theo số lần sai (RV-02) | chưa duyệt (§7) |
| FR Kill Switch | change request SRS; quyền dựa D-050 |
| RPO/RTO | đã duyệt 24h/4h (D-098) |
| Redis, SSO/OIDC, WebAuthn | DEFERRED; không đưa vào |

## 18. Truy vết

| Nhóm | Mục trong tài liệu |
|---|---|
| Yêu cầu: FR-AUTH-01…07 | §2, §3, §5, §6, NT-A…D, NT-I |
| Yêu cầu: FR-RES-05, FR-RES-15 | §3, §4, NT-C1, NT-I3 |
| Yêu cầu: FR-AUD-01, 02, 07 | §8, NT-E |
| Yêu cầu: FR-QR-02, 06…09, 11 | §7, NT-H |
| Yêu cầu: FR-AI-02, 03, 04, 09 | §11, NT-G |
| Yêu cầu: FR-PAY-05, FR-FEE-08 | §3, NT-E |
| Yêu cầu: NFR-01 | §6, NT-F |
| Yêu cầu: NFR-02 | §3, NT-A, NT-B5 |
| Yêu cầu: NFR-03 | §10, §15 |
| Yêu cầu: NFR-04 | §9 |
| Yêu cầu: SC-109, SC-411, SC-413, SC-305, SC-203 | §14 |
| Yêu cầu: ADR-P04, P06, P10, P13, P15; D-050 | §3, §6, §8, §11 |

## 19. Open Questions (kèm mặc định)

| ID | Câu hỏi | Mặc định |
|---|---|---|
| SEC-01 | Quyền thành viên "ở cùng" (F-12) | Chỉ xem căn + tạo ticket/QR; không đăng ký xe, không duyệt |
| SEC-02 | Quy trình quên mật khẩu | **Đã chốt (D-107, CR-004):** Quản trị HT đặt lại, buộc đổi lần đăng nhập sau; không email tự phục vụ |
| SEC-03 | Ngưỡng khóa/hạn phiên/độ dài mật khẩu (SR-03) | (5 lần, 15 phút), idle (30 phút), tuyệt đối (12 giờ), (12 ký tự) — cấu hình |
| SEC-04 | BQL_HEAD có được hủy Kill Switch? | Không (D-050: chỉ SYSADMIN) |
| SEC-05 | Quyền xem PII của BQT trong phạm vi duyệt (BR-784) | Chỉ tổng hợp; PII chi tiết khi cần duyệt hiện tối thiểu hóa |
| SEC-06 | Che SĐT theo vai trò (mức che) | **Đã chốt (D-103, A30):** Kế toán/Thủ quỹ không thấy SĐT/email; vai trò liên hệ thấy đủ |
| SEC-08 | Đối tượng của ô `D` hàng 1 (BQL) và nhóm action của hàng 18 (BQL thu hồi QR; **hàng 18 đã chốt D-099, mục (b) đã đóng**) | `profile.approve`; BQL được `access_pass.revoke` theo FR-QR-06 |
| SEC-07 | Bảo vệ tài khoản SYSADMIN khi chưa có MFA | Phiên ngắn hơn, audit đầy đủ, mật khẩu mạnh; ghi R-13 |
| SEC-09 | Hàng chờ chưa định danh có cho KT/TQ gán theo tòa thấy? | Có, thấy và gán được hàng chờ của tòa mình; `global` thấy mọi tòa (D-161, data-model §4A, DM-09) |
| SEC-10 | Trần thời gian xem lịch sử với dữ liệu giữ toàn bộ (SR-10) | Chưa đặt trần (theo retention loại dữ liệu, D-081); cần quyết nếu luật (A09) đòi |

## 20. Sửa đổi rev.1 — áp dụng CR-001 (19/10/2026, D-061…D-077; không phải Gate 3)

Ma trận §5 sinh lại bằng `scripts/perm_build.py` từ SRS §3 rev.1 (49 hàng; rev.2: 145 action, 216 cặp được cấp — thêm action đọc tường minh cho quy trình đề nghị/duyệt theo REV1-05; rev.1: 140 action; 201 cặp được cấp). Quy tắc Policy bổ sung:

| Quy tắc | Căn cứ | Ca kiểm (thêm vào §14) |
|---|---|---|
| Quan hệ cư trú: HC lập/kết thúc, chỉ BQL `residency.approve/reject`; người lập ≠ người duyệt | D-072, FR-RES-03, FR-AUTH-04 | NT-D5: HC tự duyệt quan hệ ⇒ 403 |
| Đề nghị ↔ duyệt là hai action và hai người khác nhau: cấu hình, khóa chỉ số, đính chính chỉ số (`meter_reading_correction.*`), đính chính chỉ số, thay đồng hồ, xác minh người nộp, danh mục thiết bị/đồng hồ/cổng | D-067, D-077, FR-AUTH-04 | NT-D6: cùng người đề nghị và duyệt từng loại ⇒ chặn khi tách quyền bật |
| `incident.assign_when_bql_absent`: chỉ người mở hồ sơ (`incident.opened_by`), cùng tòa, lý do bắt buộc, audit; không cấp `close`/`downgrade_decide`/`confirm_recovery` | D-066 | NT-J1: BV mở rồi phân công khi BQL vắng ⇒ được; BV phân công sự cố người khác mở hoặc tòa khác ⇒ 403/404 |
| `incident.confirm_recovery`: chỉ người được chỉ định (`recovery_confirmer_id`); người đóng ≠ người xác nhận | D-061, FR-EMG-02 | NT-J2 |
| `incident.close`, `downgrade_decide`: chặn khi `requires_external_clearance` và thiếu `clearance_file_id` | D-066, EMG-05 | NT-J3 |
| `incident.log_assigned`: chỉ lead/responder của sự cố | D-066 | NT-J4 |
| `history.read_own` (cư dân hết quan hệ): chỉ bản ghi liên hệ trực tiếp đã xác minh (ticket `reporter_residency`, đặt chỗ/QR của mình, `notice_delivery.person_id`, giao dịch có `payment_payer_link` approved); không bản ghi sau `valid_to`; số dư là ảnh chụp tại `valid_to`, chỉ chủ/thuê; thời hạn theo retention loại dữ liệu (SR-10, §20.1) | D-065, D-070, D-077, FR-RES-16 | NT-C4…C6: giao dịch chưa xác minh ⇒ không hiện; hóa đơn sau `valid_to` ⇒ không hiện; còn quan hệ căn khác ⇒ căn đó dùng bình thường |
| Hết quan hệ: thu hồi theo **từng quan hệ**, không khóa tài khoản; quyền kết thúc 00:00 ngày sau `valid_to` (Asia/Ho_Chi_Minh), kiểm mỗi request | D-065, D-070, FR-RES-05 | NT-C1 cập nhật |
| Kill Switch: `ai.control.killswitch_release` không đổi `external_llm` (vẫn L0) | D-074, FR-AI-16 | NT-G9 |
| Quản trị HT không có action nghiệp vụ mới; khóa cấu hình `technical` là phạm vi duy nhất của `config.system` | D-073, D-067 | NT-I5: QT đổi khóa `money`/`unclassified` trực tiếp ⇒ chặn |

### 20.1. Sửa đổi rev.4 — Gate 3 (30/10/2026; PROPOSAL, D-081)

Không thêm action: `GET /me/alerts` dùng `session` (chỉ dòng của người gọi), hoàn tiền dùng `adjustment.request`/`adjustment.approve`; ma trận giữ 145 action, 216 cặp (ở rev.4; CR-007 sau đó thêm 2 action AMN: 147 action, 218 cặp, 1323 cặp tổng, xem §5.2 "Quy mô").

| Quy tắc | Căn cứ | Ca kiểm |
|---|---|---|
| **Id tham chiếu (AF-014):** mọi id trong thân/tham số (tệp, cổng, ticket gốc, căn đích, pass) phải **Policy kiểm đọc được và cùng phạm vi** với đối tượng đích; không đạt ⇒ 404. Tệp chỉ gắn khi `file_object.uploaded_by = caller` **và** chưa gắn (một truy vấn; sai ⇒ 404, không phân biệt "của người khác" hay "đã gắn"). `access_pass.building_id = gate.building_id`, cổng chung theo DM-01 | AF-014, NFR-02 | NT-B7, NT-B8 |
| **Đúng ca (AF-012):** quét QR thiết bị chỉ hợp lệ khi người quét = `work_order.assignee_id` và giờ quét (Asia/Ho_Chi_Minh) nằm trong cửa sổ `shift.<mã>` của ngày `due_date`; không lịch trực theo người | D-081/AQ-09, FR-QR-02, FR-MNT-03 | NT-H7 |
| **Phạm vi `NULL` (AF-013):** `building_id NULL` = cấp dự án, chỉ vai trò `global` thấy; bảng con lọc qua bảng cha (data-model §4A) | AF-013, FR-AUTH-02 | NT-B3 mở rộng |
| **Cảnh báo nhân viên (AF-011):** `GET /me/alerts` chỉ trả `staff_alert.user_id = caller`; người nhận chọn lúc tạo theo `role_assignment` hiệu lực + tòa | AF-011 | NT-B9 |
| **Chặn đảo khi Dư có đã tiêu (AF-009) và hoàn tiền (AF-010):** 409 `CREDIT_ALREADY_APPLIED`/`REFUND_EXCEEDS_CREDIT`; hoàn tiền tách lập ≠ duyệt | D-081, FR-PAY-03/15 | NT-E6, NT-E7 |
| **Kết thúc cư trú (AF-006):** thu hồi đủ chuỗi (pass, `move_request`, đặt chỗ tương lai, xe, thẻ) bởi job `residency.apply_end` (audit `residency.end_applied`, actor NULL); quét QR còn kiểm hiệu lực quan hệ tại lúc quét | D-065, D-070, FR-RES-05, FR-AMN-08 | NT-C7 |
| **Thời hạn xem lịch sử (SR-10, đề xuất theo D-081):** theo retention của **loại dữ liệu** (SRS §8): dữ liệu có retention cấu hình (log QR, ảnh đồng hồ/ticket, 12 tháng giữ chỗ) hết xem khi hết retention; dữ liệu giữ toàn bộ (ticket, đặt chỗ, thông báo, chứng từ tài chính) xem được theo các điều kiện sẵn có (đã xác minh, ≤ `valid_to`). Chưa đặt trần thời gian riêng (xem SEC-10) | SR-10, FR-RES-16 | NT-C4…C6 |
| **Work order (AF-016):** `cancelled`/`on_hold` và QR chỉ cho WO có thiết bị = **CHỜ CR-002** (đổi SD-08); chưa áp vào quy tắc Policy | AQ-10 | — |
## 21. Checkpoint

- *Đã xong:* mô hình quyết định Policy, ma trận SRS §3 → quy tắc (sinh tự động), phiên/CSRF/khóa/giới hạn tốc độ, QR, danh mục sự kiện audit, PII, Kill Switch/trạng thái AI (D-050, ADR-P06/P15), DB roles (tham chiếu), mối đe dọa, ca phủ định NT-A…I, danh sách ASVS chọn lọc, lựa chọn gói xác thực (PROPOSAL).
- *Quyết định:* không có APPROVED mới; Kill Switch vai trò theo D-050 đã duyệt; mọi chi tiết còn lại là PROPOSAL.
- *Chưa làm/UNKNOWN:* PoC gói chính thức; đối chiếu ASVS với văn bản chuẩn; SC-109 chạy thực.
- *Câu hỏi mở:* §19 (SEC-01…07).
- *Sau review Codex (PR #6):* sửa RV-01 (ma trận action tường minh, NT-A1…A3) và RV-02 (`ai.control.*` không bị Kill Switch chặn, NT-G7/G8); chờ Codex re-check.
- *Bước tiếp:* Codex re-check; api-contract (#3) khi người dùng cho tiếp.
- *rev.1 (19/10/2026):* áp dụng CR-001 (§20); ma trận §5 sinh lại; ghi rõ: vai trò Kill Switch APPROVED qua D-053 (ADR-P15), FR-AI-16 là USER DECISION D-074.
- *rev.2 (30/10/2026):* REV1-04 tách nhánh Policy cho `history.read_own` ở bước 6 (quan hệ đã hết vẫn đọc được bản ghi liên hệ trực tiếp đã xác minh, trong khoảng hiệu lực và thời hạn lưu); REV1-05 thêm `payment.payer_link_read`, `meter_reading_correction.read`, `asset.change_read`, `meter.change_read`, `gate.change_read`.
- *rev.4 (30/10/2026, D-081):* §20.1 (AF-014, AF-012, AF-013, AF-011, AF-009/010, AF-006, SR-10); NT-B7…B9, NT-C7, NT-E6/E7, NT-H7; không thêm action (145/216).
