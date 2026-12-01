# CR-009 — đồng bộ tài liệu thiết kế: ô QR của BQL (D-152), ví dụ NT-A1 (D-159), hàng chờ chưa định danh (D-161), chữ lệch còn lại (D-136, D-160)

**Trạng thái:** ĐÃ ÁP ngày 02/12/2026. C1 theo D-152 (USER DECISION); C2 theo D-159 (AUTO/PROPOSE theo ủy quyền người dùng); C3, C4 theo D-161 (USER DECISION «Giữ mã, sửa tài liệu»).
**Đánh số:** grep `CR-009` = 0 kết quả trước khi tạo.
**Gốc:** D-099; L14-04 (`docs/reviews/claude-l0a-14.md`), CR-L (`docs/poc/poc-results-v0.1.md`), DR-17.

## 1. Thay đổi
| # | Vị trí `security-design-v0.1.md` | Trước | Sau | Đối chiếu (FACT, đọc `apps/api/src/auth/policy/grants.ts`) |
|---|---|---|---|---|
| C1 | §5.1, dòng «Tạo QR khách/shipper», ô BQL | `V` | `V + thu hồi` (như SRS §3) | `access_pass.revoke` chỉ cấp `BQL_HEAD`; §5.2 đã liệt kê |
| C3 | `data-model-v0.1.md` §4A (dòng «Cấp dự án/toàn cục», dòng `payment_txn.building_id`) và DM-09 | `statement_import`, `statement_line` và hàng chờ `payment_txn` ghi là cấp dự án, chỉ `global` thấy | thuộc phạm vi tòa: KT/TQ gán theo tòa thấy và gán được hàng chờ của tòa mình, `global` thấy mọi tòa | `payment_txn_scope_check` (`20261106090000_pay_payment_txn.sql`); `statement_import.building_id NOT NULL` (`20261106140000_pay_assignment_statement.sql`); `queue.service.ts` `list` lọc `p.building_id` theo phạm vi; `statement.service.ts` `buildingScope` |
| C4 | `security-design-v0.1.md` SEC-09 | «Không, chỉ `global`» | như C3 | như C3 |
| C5 | `api-contract-v0.1.md` §10.1 và `docs/handoff/codex/slice-00-l0a.md` T08-L0A-8 | «lỗi 422 đúng định dạng», «ánh xạ 422», «Test 422» cho lỗi kiểm tra đầu vào | lỗi kiểm tra đầu vào trả 400 `BAD_REQUEST`, 422 chỉ cho quy tắc nghiệp vụ (D-160, CR-C) | `apps/api/src/platform/errors/validation.ts`: `exceptionFactory` ném `AppError(400, …)` |
| C6 | `security-design-v0.1.md` §9 gạch «Luật áp dụng»; `business-domain-and-boundary-v0.1.md` §16 H-04 | «chưa chọn» luật | theo khung D-136 (Luật 91/2025/QH15, NĐ 356/2025/NĐ-CP), chưa đối chiếu toàn văn, không tuyên bố tuân thủ (như CR-010) | `declog.py show D-136` (Q7) |
| C7 | `security-design-v0.1.md` §14.1, đoạn NT-A1 | 1.332 cặp, 148 action | 1.341 cặp, 149 action, 220 cặp được cấp (khớp dòng «Quy mô» §5.2) | đếm `grants.ts`: 149 action, 220 cặp được cấp, 149 × 9 = 1341 |
| C8 | `data-model-v0.1.md` §6A, câu «Cạnh ngang cùng lớp» | chỉ ngoại lệ MNT→TKT | thêm NTF→RES, chỉ đọc qua cổng `AudiencePort` (D-160 DN-1; sơ đồ đã có cạnh này) | `modules/ntf/*.service.ts` nhập `AudiencePort` từ `../res` |
| C2 | §14.1, ví dụ NT-A1 | BQT `ticket.close` | BQT `ticket.update` | không có `ticket.close`; `ticket.update` chỉ cấp `ADMIN_CSKH`; `ticket_summary.read` cấp `BQT_REP` |

## 2. Không đổi
Mã, `permission-matrix.json`, `grants.ts`, fixture NT-A, Policy, SRS. Dòng 123 (`NULL` = cấp dự án) giữ nguyên. Bản HTML trong `docs/viewer/` không sinh lại.

**Chưa áp:** không còn mục nào. Hồ sơ lịch sử (gate3-closure, implementation-plan, handoff-s07, `docs/audit`) giữ nguyên.

**Checkpoint:** done = C1…C8; open = không; next = không.
