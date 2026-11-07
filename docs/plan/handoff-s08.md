# Handoff S08 (PAY điều chỉnh/đảo/đính chính/đóng sổ) — 06/11/2026

**S08-1 xong** (PR từ nhánh `claude/admiring-albattani-87ce24`, review `docs/reviews/opus-s08-1.md`: 0 High, 3 Medium đã sửa).
DB riêng: `docker compose -p sa-s08 up -d db`, cổng 5458 (`.env` git-ignored; worktree mới thì chép `.env` và `npm ci`).
Đặc tả gốc: SRS FR-PAY-11…18, FR-MTR-09, api §8.4–8.6/§9.4/§9.4a, DBML, seq-04/05, data-model §5.2–§5.4, §6;
`docs/reviews/opus-g3-rv-01-recheck.md` (RC-01…07).

## Thứ tự và mặc định (từ coordinator)
S08-1 → S08-2 → S08-4 → S08-3 → S08-5, mỗi task một PR, review opus (`docs/reviews/`), sửa hết High/Medium, không tự merge.
Mặc định: RC-06 Dư có fungible; RC-02 lớp bảo vệ chặn cả khi C=0 + log; D-124 hold → S07/S13, issue_rest; AF-018 FIFO.
D-127: `target_receivable_id` (tùy chọn ở API, bắt buộc với `adjust_notice` ở DB) đã vào DBML/api §9.4/data-model.

## S08-1 đã có (dùng lại)
- `adjustment` (migration `20261106210000`): guard INSERT (sinh ra `pending`, không kỳ ghi sổ), guard UPDATE, cấm DELETE;
  CHECK `ledger_entry`: dòng `adjustment` phải có `adjustment_id`.
- `NoticeFactsRegistry` (PAY) ← `PayNoticeFacts` (FEE đăng ký lúc khởi động). `BookingPeriodSource.get/earliestOpenFrom`.
- `LedgerService`: `lockPeriodShared/Exclusive` (advisory `pay.period:{id}`), `netCharge` (từ sổ cái), `postNoticeAdjustment`.
- `LedgerReconciler`: thêm `adjustment_mismatch` (approved ⇔ có bút toán; ròng = amount; đúng kỳ ghi sổ).
- `AdjustmentService`: ủy quyền theo action bước người gọi giữ; bước cụ thể kiểm sau claim idempotency (`stepToDecide`).

## Việc mang sang
- **S08-3:** RC-01 bắt buộc: `u = COALESCE(payment_txn.unit_id, payment_assignment.unit_id)`, mọi dòng sổ cái của T thuộc u, ca 14.
  Đảo một dòng điều chỉnh/tái phân loại ⇒ cập nhật `netCharge` và bất biến `adjustment_mismatch` (review S81-02).
  RC-07: UNIQUE một phần `ledger_entry.reverses_entry_id`, `payment_txn.reverses_txn_id WHERE kind='reversal'`, 23505 ⇒ 409.
- **S08-4:** PoC-7 lần hai; thêm ca hai approve song song thật (`Promise.all`) trên cùng khoản (S81-10).
- **S08-5:** ghi thu S07 (`payment.service` khóa căn trước khi đọc kỳ, `queue.service`) và phát hành FEE (khóa lô FOR SHARE)
  chưa lấy `lockPeriodShared` ⇒ thêm, đúng thứ tự kỳ → căn (S81-08). Đóng sổ giữ kỳ exclusive chỉ ĐỌC `adjustment`
  (approve hiện khóa hàng `adjustment`/`approval_request` trước khóa kỳ, S81-04).
- **Ngoài S08:** Policy khóa cứng bước BQT (`ClosedBqtStepFlag`, không export) ⇒ bật BQT trong cấu hình không mở `*_bqt`;
  cần task nối cờ với `ApprovalSettingsPort`. Danh sách `GET /adjustments` lọc sau phân trang (S81-07, làm khi có màn hình).
