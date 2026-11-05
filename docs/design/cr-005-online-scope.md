# CR-005 — Khung sản phẩm online và cắt IoT giả lập

**Trạng thái:** ĐÃ DUYỆT (D-116 khung online, D-117 cắt S20), 05/11/2026; áp vào SRS rev.4, success-criteria, plan rev.2.
**Đánh số:** CR-004 là bản trước (`cr-004-forced-password-change.md`); grep `CR-005` chỉ có kickoff review trước khi tạo.

| Hạng mục | Thay đổi | Nguồn |
|---|---|---|
| SRS §1, C-2, NFR-07 | "Prototype" → "production-grade, triển khai online, dữ liệu tổng hợp, sẵn sàng pilot"; không cư dân/PII thật (D-022 giữ); không cam kết SLA | D-116 |
| Dòng FR-SIM-01…04, SC-501…504, DEMO-09 | Đánh dấu **CUT**, giữ dòng để truy vết; còn 142 FR | D-117 |
| SRS §9 | Sửa số FR theo module (141 → số hiện tại, tổng 146, trừ SIM = 142) | AUTO |
| Plan | rev.2: workstream DEP/PAY-LIVE/MOB/UXE/REL, mốc M0–M5, bỏ `S20` | D-116, D-118 |

**Chưa áp (chờ DR-06…09):** thanh toán thật (SRS §1 "Ngoài phạm vi: thanh toán thật") vẫn giữ nguyên cho đến khi người dùng duyệt DR-06.
**Không đổi:** ADR đã duyệt, DBML (bảng SIM chưa có trong migration), phạm vi FR khác.

**Checkpoint:** done = SRS/SC/plan đánh dấu; open = DR-06…09; next = PAY brief khi DR-06 được duyệt.
