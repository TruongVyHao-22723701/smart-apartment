# Handoff / brief — S09 TKT (phản ánh và work order)

**Nhánh:** `claude/s09-tickets` · **Plan:** `implementation-plan-v0.1.md` §6 S09, §7 T08-S09-1…4 · **FR:** FR-TKT-01…10, SC-110, DEMO-02 (không AI).

## Đã làm (một PR, 4 task gộp)
- Migration `20261106130000_tkt_ticket.sql`: enum `ticket_status`, `ticket_scope`, `wo_status` (chỉ 4 giá trị đã duyệt, **không** `on_hold`/`cancelled`: CR-002 chưa duyệt), bảng `ticket`, `ticket_status_history` (append-only), `work_order`, `contractor_record`; 5 khóa cấu hình `ticket.sla_*`, `ticket.reopen_window`, `ticket.autoclose_after`.
- `apps/api/src/modules/tkt/`: tạo (cư dân / HC nhập hộ), danh sách và chi tiết theo phạm vi (NT-B1), tiếp nhận + phân loại, phân công (work order hoặc bên ngoài), tiến độ Kỹ thuật, kiểm sơ bộ BQL, xác nhận / mở lại, gộp trùng, biên bản nhà thầu, báo cáo tuần/tháng, job `tkt.autoclose` và `tkt.sla_check` (bộ lập lịch L0B-b, hourly).
- `contractor_report` là purpose tệp mới (1 dòng trong `files/file-rules.ts`) cho biên bản PDF/ảnh của nhà thầu.

## Quyết định tạm (PROPOSAL, đổi được bằng cấu hình/CR)
- Hạn mặc định khi chưa có giá trị cấu hình (O-11 chưa trả lời): khẩn 2h, cao 12h, thường 3 ngày lịch; mở lại 7 ngày; tự đóng 3 ngày. Đọc qua `ConfigReader` theo khóa `ticket.*` (duration ISO).
- `assign-approve` chỉ ghi người duyệt (`assign_approved_by`), không đổi trạng thái; luồng chính không bị chặn chờ BQL duyệt.
- Kỹ thuật báo "xong" ⇒ WO `submitted`, ticket vẫn Đang xử lý; BQL `handover-check` đạt ⇒ Chờ xác nhận (FR-TKT-07). Không đạt ⇒ WO về `in_progress`.
- Mở lại → `reopened` → HC phân công lại (WO mới; WO cũ giữ nguyên, **không** hủy: cần CR-002).
- Đóng spam/ngoài phạm vi: HC `PATCH` với `guidance` bắt buộc; spam không mở lại được.
- Ticket đang `waiting_material` không tính quá hạn (EX-702). Cảnh báo `ticket_overdue` cho ADMIN_CSKH + BQL_HEAD, một lần mỗi (ticket, due_at).
- Đóng ticket gốc đóng ticket con (`parent_closed`) và gửi thông báo chung đến căn của ticket con.
- Mô tả ticket là văn bản tự do có thể chứa PII: không vào audit/log, không gửi AI ngoài (D-022).

## Còn lại / ngoài phạm vi
- CR-002 (WO `on_hold`/`cancelled`, hủy WO khi giao lại): chưa cài.
- `ticket.close` (BQT) chưa có trong ma trận (CR-L); `ticket_summary.read` chưa có màn hình.
- DEMO-02 nhánh khẩn (S10) và gợi ý AI A1 (S16) để slice sau.
- Việc chạy trên thiết bị thật / nghiệm thu thuộc người dùng.

## Lệnh kiểm
`npm run db:migrate && db:types && openapi && api:client`, rồi `typecheck lint format:check build test test:authz deps:check` và `scripts/check.ps1`.
