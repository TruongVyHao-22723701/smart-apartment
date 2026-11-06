# Handoff S07 (PAY: ghi thu và công nợ) — cập nhật 06/11/2026

**Trạng thái:** S07-1 đã merge (#118). S07-2 và S07-3 cùng nhánh `claude/s07-2-queue-statements`, một PR, đã xong phần API + test
(`apps/api/test/pay/{queue,debt}.test.ts`). Chưa làm: UI KE-04/05 (form ghi thu, xác nhận trùng, hàng chờ, sao kê), màn cư dân xem nợ/biên nhận,
DEMO-01 đầu-cuối (cần S06-4), thông báo biên nhận cho cư dân.

**Đã có**
- S07-2: migration `pay_assignment_statement` (`payment_assignment`, `statement_import`, `statement_line`, FK `payment_txn.statement_line_id`);
  `GET /payments`, `POST /payments/{id}/assign` (bằng chứng `purpose=evidence` của chính người gọi); `POST /statement-imports`,
  `GET /statement-imports/{id}`, `POST /statement-lines/{id}/confirm`; RES `UnitCodeReader` (`findByCodes`, `codesOf`).
- S07-3: migration `pay_debt_reminder` (khóa `pay.reminder_days`, bảng `debt_reminder` append-only); `ReminderService` (job ngày
  `pay.debt_reminder` + `POST /debt-reminders/run`); `DebtService`: `GET /receivables`, `GET /units/{id}/credit`, `GET /units/{id}/receipts`,
  `GET /reports/debt-aging?group_by=tower|period|apartment&as_of=`.

**PROPOSAL cần người dùng chốt** (đã ghi trong PR)
1. Mốc nhắc mặc định `1,7,14` ngày sau hạn của khoản quá hạn cũ nhất, mỗi mốc một lần; căn có Dư có ≥ số quá hạn thì không nhắc.
2. Job ngày gửi thay mặt kế toán (hoặc thủ quỹ, trưởng BQL) đầu tiên của tòa (`StaffDirectoryPort`); chưa có tài khoản hệ thống.
3. Cư dân xem nợ/Dư có/biên nhận của căn mình bằng quyền `receivable.read_own` (AF-022 đề xuất `payment.read_own` riêng; chưa thêm quyền mới, không đổi grants).
4. DM-09: hàng chờ theo tòa cho KT/TQ.
5. `group_by=apartment` phân trang, `totals` chỉ cộng các dòng trả về.

**Tiếp:** S08 (điều chỉnh/đảo/đóng sổ) cần S06-4 + S07-3; UI KE-04/05. Môi trường: DB riêng cổng 5437 (`docker compose -p sa-s07`), `set -a; . ./.env`.
