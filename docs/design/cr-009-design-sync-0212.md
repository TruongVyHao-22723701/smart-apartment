# CR-009 — đồng bộ tài liệu thiết kế: ô QR của BQL (D-152), ví dụ NT-A1 (D-159), hàng chờ chưa định danh (D-161)

**Trạng thái:** ĐÃ ÁP ngày 02/12/2026. C1 theo D-152 (USER DECISION); C2 theo D-159 (AUTO/PROPOSE theo ủy quyền người dùng); C3, C4 theo D-161 (USER DECISION «Giữ mã, sửa tài liệu»).
**Đánh số:** grep `CR-009` = 0 kết quả trước khi tạo.
**Gốc:** D-099; L14-04 (`docs/reviews/claude-l0a-14.md`), CR-L (`docs/poc/poc-results-v0.1.md`), DR-17.

## 1. Thay đổi
| # | Vị trí `security-design-v0.1.md` | Trước | Sau | Đối chiếu (FACT, đọc `apps/api/src/auth/policy/grants.ts`) |
|---|---|---|---|---|
| C1 | §5.1, dòng «Tạo QR khách/shipper», ô BQL | `V` | `V + thu hồi` (như SRS §3) | `access_pass.revoke` chỉ cấp `BQL_HEAD`; §5.2 đã liệt kê |
| C3 | `data-model-v0.1.md` §4A (dòng «Cấp dự án/toàn cục», dòng `payment_txn.building_id`) và DM-09 | `statement_import`, `statement_line` và hàng chờ `payment_txn` ghi là cấp dự án, chỉ `global` thấy | thuộc phạm vi tòa: KT/TQ gán theo tòa thấy và gán được hàng chờ của tòa mình, `global` thấy mọi tòa | `payment_txn_scope_check` (`20261106090000_pay_payment_txn.sql`); `statement_import.building_id NOT NULL` (`20261106140000_pay_assignment_statement.sql`); `queue.service.ts` `list` lọc `p.building_id` theo phạm vi; `statement.service.ts` `buildingScope` |
| C4 | `security-design-v0.1.md` SEC-09 | «Không, chỉ `global`» | như C3 | như C3 |
| C2 | §14.1, ví dụ NT-A1 | BQT `ticket.close` | BQT `ticket.update` | không có `ticket.close`; `ticket.update` chỉ cấp `ADMIN_CSKH`; `ticket_summary.read` cấp `BQT_REP` |

## 2. Không đổi
Mã, `permission-matrix.json`, `grants.ts`, fixture NT-A, Policy, SRS. Dòng 123 (`NULL` = cấp dự án) giữ nguyên. Bản HTML trong `docs/viewer/` không sinh lại.

**Chưa áp (ngoài phạm vi):** số cặp và số action ở đoạn NT-A1 (§14.1) cũ hơn dòng «Quy mô» của §5.2; chữ 422 ở api-contract §10.1 và
brief L0A-8 (CR-C).

**Checkpoint:** done = C1…C4; open = hai mục «Chưa áp»; next = đồng bộ ở đợt tài liệu sau.
