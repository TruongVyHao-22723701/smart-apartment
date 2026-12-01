# Bàn giao — quyết định 02/12, bổ sung DM-09/SEC-09 (PR #225)

Lý do: context guard ≥ 250k (D-119). Nhánh `claude/decisions-02-12`; đẩy bằng `git push origin HEAD:claude/decisions-02-12`.
Báo cáo và merge: coordinator 16 `local_ad09a31d-f9dc-487c-a326-6d871c47daf6`. **Chưa merge #225** trước khi xong việc dưới.
Hạn 12:00 ngày 03/12. Chỉ tài liệu; không đổi mã; không sửa `qa-findings-0312.md`, `fr-test-matrix`, `opus-s17-faq.md`,
`STATE.md`, `state-history.md`.

## Trạng thái
Đã có trong PR: D-149…D-160, CR-009, CR-010 (SRS rev.5), bảng DR, `rc-docs-inventory` §6, handoff coordinator.
`check.ps1` đạt ở commit `d214b50`. Chưa làm: D-161 và các sửa dưới.

## Nguồn của D-161 (coordinator 16 chuyển lời, 02/12)
Câu hỏi: «DM-09/SEC-09: Kế toán/Thủ quỹ một tòa thấy hàng chờ của tòa mình thì xử lý thế nào?» Người dùng trả lời nguyên văn:
«Giữ mã, sửa tài liệu».

## Việc
1. `declog.py add-decision` (`PYTHONIOENCODING=utf-8`), nhãn `USER DECISION (02/12/2026)`. Nội dung: DM-09/SEC-09 giữ mã:
   Kế toán/Thủ quỹ gán theo tòa thấy và gán được hàng chờ chưa định danh của tòa mình, vai trò `global` thấy mọi tòa; thay
   mặc định «chỉ global» và phần «Còn mở» của D-160. Rồi `add-log`, `check`. Không sửa tay D-160.
2. Kiểm mã trước khi viết chữ (FACT): `db/migrations/20261106090000_pay_payment_txn.sql` (`payment_txn.building_id` bắt buộc),
   `db/migrations/20261106140000_pay_assignment_statement.sql` (cột tòa của `statement_import`, `statement_line`),
   `apps/api/src/modules/pay/queue.service.ts` `list`, `statement.service.ts` `buildingScope`.
3. Sửa:
   - `docs/design/data-model-v0.1.md` §4A: dòng 135 (liệt kê `statement_import`, `statement_line` ở cấp dự án: sửa theo kết
     quả bước 2), dòng 137 (`payment_txn.building_id NULL` ⇒ cấp dự án, chỉ global), dòng 432 (hàng DM-09). Quy tắc chung
     «NULL = cấp dự án» ở dòng 123 giữ nguyên.
   - `docs/design/security-design-v0.1.md` dòng 485 (hàng SEC-09). Dòng 513 là quy tắc chung, giữ.
   - Thêm hai thay đổi này vào `docs/design/cr-009-design-sync-0212.md` (tiêu đề, trạng thái, bảng §1, D-161).
   - `docs/plan/kickoff-review-v0.1.md` §D, bảng «Trạng thái 02/12», hàng DR-17: bỏ «Còn mở», ghi chốt ở D-161.
   - `docs/plan/handoff-coordinator.md` «Câu cần hỏi người dùng»: bỏ gạch DM-09, thêm D-161 vào dòng đã chốt.
   - Hồ sơ lịch sử (`gate3-closure`, `implementation-plan`, `handoff-s07`, `docs/audit`): không sửa.
4. `scripts/check.ps1`, trace lint 0 ERROR; commit, push; cập nhật mô tả PR #225 («Tried and dropped», «Còn chờ»: còn
   DR-09, DR-16, `rc-docs-inventory` §6 câu 1). Xóa tệp bàn giao này trong cùng commit.
5. Báo coordinator 16 head mới; coordinator đợi `checks` xanh đúng head rồi merge.

## Còn mở khác (không làm trong PR này)
PR mã cho D-149, D-153. Chữ chưa đồng bộ: api-contract §10.1 và brief L0A-8 (422), security-design §9 và H-04 (D-136), số cặp
security §14.1, data-model §6A (DN-1); dòng CR-L/DR cũ trong `STATE.md`.
