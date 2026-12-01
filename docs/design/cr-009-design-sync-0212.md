# CR-009 — security-design: ô QR của BQL (D-152) và ví dụ NT-A1 (CR-L, D-159)

**Trạng thái:** ĐÃ ÁP ngày 02/12/2026. C1 theo D-152 (USER DECISION); C2 theo D-159 (AUTO/PROPOSE theo ủy quyền người dùng).
**Đánh số:** grep `CR-009` = 0 kết quả trước khi tạo.
**Gốc:** D-099; L14-04 (`docs/reviews/claude-l0a-14.md`), CR-L (`docs/poc/poc-results-v0.1.md`), DR-17.

## 1. Thay đổi
| # | Vị trí `security-design-v0.1.md` | Trước | Sau | Đối chiếu (FACT, đọc `apps/api/src/auth/policy/grants.ts`) |
|---|---|---|---|---|
| C1 | §5.1, dòng «Tạo QR khách/shipper», ô BQL | `V` | `V + thu hồi` (như SRS §3) | `access_pass.revoke` chỉ cấp `BQL_HEAD`; §5.2 đã liệt kê |
| C2 | §14.1, ví dụ NT-A1 | BQT `ticket.close` | BQT `ticket.update` | không có `ticket.close`; `ticket.update` chỉ cấp `ADMIN_CSKH`; `ticket_summary.read` cấp `BQT_REP` |

## 2. Không đổi
`permission-matrix.json`, `grants.ts`, fixture NT-A, Policy, SRS. Bản HTML trong `docs/viewer/` không sinh lại.

**Chưa áp (ngoài phạm vi):** số cặp và số action ở đoạn NT-A1 (§14.1) cũ hơn dòng «Quy mô» của §5.2; chữ 422 ở api-contract §10.1 và
brief L0A-8 (CR-C).

**Checkpoint:** done = C1, C2; open = hai mục «Chưa áp»; next = đồng bộ ở đợt tài liệu sau.
