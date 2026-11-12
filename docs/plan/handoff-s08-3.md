# Handoff S08-3 (đảo/chuyển giao dịch nhầm căn, chặn Dư có đã tiêu, hoàn tiền) — 10/11/2026

Brief ngắn cho session làm T08-S08-3 (plan §7 dòng `T08-S08-3`: PAY, cỡ M, rủi ro T, opus review bắt buộc). Phụ thuộc: S08-1 (#136,
đã merge), S08-4 (PR ghi ở `docs/plan/handoff-s08.md`; S08-3 dùng lại `netCharge`/`receivablesOfLines` nên rebase sau khi S08-4 merge).
Thứ tự S08: S08-4 → **S08-3** → S08-5. Không đụng QR (S14) hay ASVS/header (L0B-12).

## Mục tiêu
- FR-PAY-15 (CR-001): ghi nhầm căn ⇒ **đảo** giao dịch gốc `T` và ghi lại sang căn đúng, cùng một `adjustment` `kind=move_payment`
  (DBML ghi chú SEQ-F6: hai nhóm `ledger_entry` nối bằng `adjustment_id`), lý do + chứng cứ, duyệt theo mức trước/sau đóng sổ.
- AF-009 (data-model §5.3.1, PROPOSAL D-081): chặn đảo/chuyển khi phần `credit_in` của `T` đã tiêu, **13 ca tính tay** + ca 14 (RC-01).
- Hoàn tiền từ Dư có (AF-010, data-model §5.3.2; api §9.4a `kind=refund`), nếu nằm trong plan §6 S08 (kiểm lại mục `### S08`).

## Đọc (theo mục, không cả tệp)
| Cần | Ở đâu |
|---|---|
| Thuật toán hai lớp (FIFO + lớp bảo vệ `B_sau = B − C ≥ 0`), 13 ca | data-model §5.3, §5.3.1 (dòng ~161–215), §5.4 (ràng buộc dòng đảo) |
| RC-01…RC-07 (ca 14, UNIQUE đảo, RC-06 Dư có fungible) | `docs/reviews/opus-g3-rv-01-recheck.md` §1 và bảng finding (dòng ~60–105) |
| Luồng, endpoint | seq-04 (`docs/models/puml/` tìm `seq-04`), api §9.4 / §9.4a, SRS FR-PAY-11…17 (grep ID) |
| Mã dùng lại | `pay/adjustment.service.ts` (`apply`, khóa hàng → kỳ shared → căn), `pay/ledger.service.ts` (`lockUnits`, `netCharge`, `postNoticeAdjustment`), `LedgerReconciler.adjustment_mismatch`, `pay/payment.service.ts` |
| Mẫu test | `apps/api/test/pay/adjustment.test.ts`, `apps/api/test/fee/correction.test.ts` (Promise.all, reconciler sau mỗi test) |

## Bắt buộc (mặc định coordinator, đã chốt)
1. **RC-01:** `u = COALESCE(payment_txn.unit_id, payment_assignment.unit_id)`; khẳng định mọi `ledger_entry` của `T` có
   `unit_id = u` (lệch ⇒ lỗi kỹ thuật, không ghi); tính `C` từ dòng `unit_credit` có `txn_id = T` **không lọc theo `u`** rồi so khớp.
2. **RC-07:** UNIQUE một phần `ledger_entry.reverses_entry_id` và `payment_txn.reverses_txn_id WHERE kind='reversal'`; 23505 ⇒ 409.
3. **RC-02:** lớp bảo vệ chặn cả khi `C = 0`, ghi log. **RC-06:** Dư có fungible (đảo một dòng tiêu thì tiền được gán lại).
4. **S81-02:** đảo dòng điều chỉnh/tái phân loại ⇒ `netCharge` phải trừ đảo đó; cập nhật bất biến `adjustment_mismatch`.
5. Khóa: hàng `adjustment` → kỳ ghi sổ (shared, tăng dần) → căn (cả hai căn, tăng dần qua `lockUnits`). Đọc mọi dữ kiện sau khóa.
6. Kỳ: ghi ở kỳ chưa đóng sổ sớm nhất (FR-PAY-14); sau đóng sổ cần mức duyệt cao hơn (FR-PAY-15) — mức nào: xem api §9.4; không rõ ⇒ DỪNG hỏi.

## Test bắt buộc
13 ca §5.3.1 + ca 14 (giao dịch đã gán FR-PAY-04, căn có Dư có đã tiêu ⇒ 409); đảo hai lần cùng `T` ⇒ 409 (RC-07); hai approve
song song cùng `T` (`Promise.all`) ⇒ đúng một thành công; move_payment: công nợ hai căn đúng, thông báo cư dân cả hai căn
(không tên nhân viên, D-022); SoD; reconciler = [] và Dư có ≥ 0 sau mọi test.

## Lưu ý môi trường (từ S08-4)
- Pool `query_timeout` 2000 ms: trên máy chậm, request song song chờ khóa căn > 2 s bị 500 (không phải deadlock). Test song song có thể
  chập chờn khi cả bộ chạy cùng lúc; chạy riêng tệp để xác nhận. DB worktree: chép `.env` + `npm ci`; `docker start sa-s08b-db` (cổng 5459).

## Câu hỏi mở (ASK nếu chạm)
- Mức duyệt sau đóng sổ cho FR-PAY-15 (nếu api/SRS không nói rõ).
- Hoàn tiền: hình thức chi (tiền mặt/chuyển khoản) và chứng từ — chỉ ghi sổ, không tích hợp ngân hàng.

## Trạng thái 10/11/2026 (session 1 dừng ở ~260k token, bàn giao)
Nhánh `claude/s08-3-move-payment` (cắt từ `main` sau #152), commit "feat(pay): reverse, move and refund payments (S08-3)". Đã có:
- Migration `20261110140000_pay_reversal_refund.sql` (đổi từ 130000 vì trùng `qr_move_request` trên main): UNIQUE `payment_txn_reverses_key` (RC-07), guard `payment_txn_kind_guard`.
- `ledger.service.ts`: `assessCreditReversal` (thuần, §5.3.1 + RC-02/03/06), `creditReversalCheck` (khóa căn, RC-01 khẳng định căn +
  so C), `reversePaymentLines`, `postRefund`, `postPayment(adjustmentId)`, `netCharge` trừ đảo (S81-02).
- `payment-correction.ts` (`PaymentCorrection`): `receipt` (u = COALESCE), `assertCreditUntouched` (409 + log khi lớp bảo vệ),
  `postReversal` (kỳ shared → khóa u,v tăng dần → đọc lại → đảo → move: thu lại BN- ở căn đúng), `postRefund`; thông báo cả hai căn.
- `adjustment.service.ts`: nhận `reverse_payment`/`move_payment`, `requestRefund` (khóa căn, Dư có − hoàn đang chờ), `apply` phân nhánh,
  23505 ⇒ 409 `PAYMENT_ALREADY_REVERSED`; DTO `payment_txn_ids`, `CreateRefundDto`; `refund.controller.ts` (`POST /units/{id}/refund-requests`).
- `AppError.extensions` (409 kèm `credit_in_vnd`, `consumed_vnd`); reconciler: `reversal_mismatch` + bất biến reverse/move/refund.
- Test thuần `test/pay/credit-reversal.test.ts`: 14/14 PASS. Typecheck, lint PASS.
Mặc định đã áp (ghi PR): mức duyệt sau đóng sổ = cùng chuỗi BQL_HEAD (+BQT nếu bật), theo process-catalog O-03; move chỉ trong cùng tòa;
hoàn tiền `method='bank_transfer'`, `reference_no='HT-<adjustment id>'` (chỉ ghi sổ; câu hỏi mở cho người dùng); không tự bù Dư có sau đảo.

## Còn lại cho session 2
1. `apps/api/test/pay/reversal.test.ts` (mẫu `adjustment.test.ts` dòng 1–325: setup, `payCash`, `issuedNotice`, afterEach reconciler):
   ca 1,3,4,5,8,9,10 (đảo credit_apply qua `ledger.reverseNoticeReceivables`),11 (hoàn tiền thật),12 (adjust_notice giảm dưới đã thu),
   13 (fixture qua ADMIN_DATABASE_URL `SET session_replication_role=replica`; reconciler phải báo đúng `reversal_mismatch`, rồi bỏ căn khỏi
   `touched`), 6 (Promise.all duyệt đảo ∥ `ledger.applyCredit` cùng căn), 7 (move bị chặn ⇒ không `payment_txn` mới), 14 (giao dịch chưa
   định danh gán qua `POST /payments/{id}/assign`, Dư có đã tiêu ⇒ 409); đảo hai lần ⇒ 409; hai approve song song (hai đề nghị cùng T, hai
   BQL) ⇒ đúng một 200; UNIQUE ở DB (insert trùng ⇒ 23505); move: công nợ hai căn + thông báo hai căn không tên nhân viên; SoD; hoàn tiền:
   hai đề nghị ⇒ cái sau 422, Dư có giảm lúc chờ ⇒ 409; kỳ gốc đã đóng ⇒ ghi kỳ mở sớm nhất.
2. `npm run openapi`, `api:client`, `deps:check`, `format:check`, `build`, `test:authz`, `check.ps1`; test tuần tự `--no-file-parallelism`.
3. `opus-architect` review nền ⇒ `docs/reviews/opus-s08-3.md`; sửa High/Medium; PR (template đủ), ghi số PR vào `handoff-s08.md`. KHÔNG merge.
DB riêng: container `sa-s08c-db` cổng 5460 (`.env` đã chép, git-ignored; `docker start sa-s08c-db`).
