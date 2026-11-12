# Handoff S08 (PAY điều chỉnh/đảo/đính chính/đóng sổ) — 06/11/2026

**S08-1 xong, đã merge** (PR #136, review `docs/reviews/opus-s08-1.md`). **S08-2: PR #140** (nhánh `claude/s08-2-notice-replace`, review `docs/reviews/opus-s08-2.md`: 0 High, S82-01 đã sửa, **S82-02 ASK người dùng**: bù Dư có có tính là "đã thu"?). **S08-4: PR #152** (nhánh `claude/s08-4-final`, review `docs/reviews/opus-s08-4.md`: 0 High; S84-01/02/04 đã sửa; **S84-03 ASK**: Δ đính chính có cần bước BQT?). **S08-3: PR #159** (nhánh `claude/s08-3-move-payment`, review `docs/reviews/opus-s08-3.md`: 0 High, S83-01 Medium đã sửa + re-check; S83-03 DEFER; **ASK**: giữ chặn 409 khi phần đã gạch bị tái phân loại? hoàn tiền khi còn nợ mở?). Tiếp theo: S08-5 (`docs/plan/handoff-s08-5.md`).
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

## Brief S08-2 (hủy–thay thế thông báo chưa thu; FR-PAY-12, AF-003, D-075)
- Luồng (api §8.5): `POST /fee-notices/{id}/replacement` (`fee_notice.draft`) lập **nháp** bản mới (`batch_id` NULL,
  `replaces_notice_id`, `version`+1, chép dòng và hạn); sửa bằng `PATCH`/`lines` sẵn có; `submit` → `review` → `approve`
  (→ `approve-bqt`) → `issue` (`fee_notice.approve`); `reject` trả về nháp. Bản cũ giữ `issued` đến lúc phát hành bản mới.
- Duyệt riêng qua `ApprovalPort` (subject `fee_notice`, bước 1 `BQL_HEAD`); người lập/trình ≠ người duyệt khi bật tách quyền.
- Phát hành, một giao dịch: khóa kỳ (shared) → khóa căn → kỳ chưa đóng, bản cũ còn `issued`, **không có `allocation` còn hiệu
  lực** và không có `adjustment` (chờ/đã duyệt) trên bản cũ ⇒ PAY đảo mọi dòng còn hiệu lực của các khoản phải thu cũ
  (`charge`, hai chân `credit_apply`) bằng `reversal` ở kỳ của thông báo → bản cũ `replaced` → khoản phải thu mới, bù Dư có,
  thông báo cư dân. FEE gọi `LedgerService` (PAY không biết FEE).
- DB (PROPOSAL, AF-003 "AUTO cho chỉ mục"): UNIQUE một `issued` + tối đa một bản mở (`draft…approved`) mỗi (căn, kỳ);
  `fee_notice.status` thêm `approved` (chỉ bản duyệt riêng); cột `submitted_by/at`, `reviewed_by/at`; guard INV-6 phủ cột mới.
- Mặc định (PROPOSAL, ghi PR): bù Dư có không tính là "đã thu" (đảo về Dư có, bù lại cho bản mới); kỳ đã đóng ⇒ 409, dùng điều
  chỉnh. Ngoài phạm vi: "ngoại lệ" không thay thế, hủy nháp bản thay thế.
- Test: thay thế đủ vòng, có thu ⇒ 409, thu chen giữa duyệt và phát hành ⇒ 409, Dư có đã bù quay lại và bù cho bản mới,
  tách quyền, bước BQT, idempotency, reconciler = [] sau mỗi test.
