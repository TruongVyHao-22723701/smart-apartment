# Handoff S07 (PAY: ghi thu và công nợ) — cập nhật 06/11/2026

**Trạng thái**
- S07-1: PR #118 (`claude/s07-1-record-payment`) mở, CI chờ; opus review xong (không High), ghi chú `side-session-notes/local_87fdc8b3…/s07-1-opus-review.md`. Coordinator merge.
- S07-2: nhánh `claude/s07-2-queue-statements` (cắt từ nhánh S07-1; rebase lên main sau khi #118 merge). **Chưa PR.** Đã có (typecheck sạch, chưa chạy test):
  migration `20261106100000_pay_assignment_statement` (payment_assignment append-only + trigger bảo toàn hoãn COMMIT + chặn ledger cho txn chưa định danh;
  statement_import, statement_line, FK `payment_txn.statement_line_id`); `queue.service.ts` (GET /payments, POST /payments/{id}/assign);
  `statement.service.ts` (POST /statement-imports, GET /statement-imports/{id}, POST /statement-lines/{id}/confirm qua `PaymentService.record(..., link)`);
  `pay.files.ts`; DTO `queue.dto.ts`; RES `UnitCodeReader` (tệp mới `res/space/unit-code.reader.ts` + 1 dòng export + provider/export trong `space.module.ts`);
  `LedgerReconciler` nối qua assignment. PayModule.register(auth, files, cfg, space, period).
- S07-3: chưa bắt đầu.

**Việc còn lại S07-2**
1. `npm run openapi && npm run api:client`, `db:types` (đã chạy sau migration, chạy lại nếu đổi).
2. Test `apps/api/test/pay/queue.test.ts` (mẫu `payment.test.ts`): hàng chờ chỉ theo tòa (NT-B1), chưa định danh không gạch nợ, assign cần evidence (file `purpose=evidence` do chính người gọi tải lên: INSERT file_object bằng owner như `metering.test.ts` `photo()`), assign hai lần/đồng thời → 409, reconciler sạch, import sao kê (file `purpose=statement`), gợi ý theo mã căn, confirm một dòng hai lần → 409 STATEMENT_LINE_HANDLED, confirm ghi đúng số tiền/ngày, dòng chưa xác nhận không ghi gì.
3. Lưu ý đã biết: sa_app không có UPDATE trên payment_txn nên không dùng `FOR UPDATE` trên nó; `statement_line` chỉ UPDATE (status, confirmed_txn_id) một lần.
4. DM-09: hàng chờ theo tòa cho KT/TQ (PROPOSAL), ghi vào PR; `RES` thêm `UnitCodeReader` — nói rõ trong PR (ngoài PAY).
5. Chạy đủ lệnh kiểm (xem skill implement-business-slice §4), PR theo template, báo coordinator.

**Việc S07-3** (task T08-S07-3): nhắc nợ qua `JobScheduler` (có trên main, L0B-b) + `NotificationPort`; `GET /reports/debt-aging` (`report.read`); cư dân xem nợ/biên nhận (`receivable.read_own`, AF-022 PROPOSAL); không đọc bảng FEE; DEMO-01 đầu-cuối cần S06-4.

**Chờ người dùng/coordinator:** AF-018 (`pay_first` đã bỏ), UI KE-04/05 (form ghi thu, xác nhận trùng) chưa làm, thông báo biên nhận chưa làm. Môi trường: DB riêng cổng 5433 (`docker compose -p sa-s07`), `set -a; . ./.env`; vài test web/res flaky khi chạy song song, chạy riêng PASS.
