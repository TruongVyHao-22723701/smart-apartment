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
