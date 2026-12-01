# CR-010 — SRS: khung bảo vệ dữ liệu cá nhân theo D-136

**Trạng thái:** ĐÃ DUYỆT theo D-156 (người dùng giao 02/12/2026, phương án do coordinator chọn); nội dung nền là D-136 (13/11/2026). Áp vào SRS rev.5.
**Đánh số:** grep `CR-009`, `CR-010` = 0 kết quả trước khi tạo.
**Gốc:** [kiểm kê tài liệu RC](../reports/rc-docs-inventory-v0.1.md) §2.2 và §6 câu 3.

## 1. Vấn đề
D-136 (Q7) đóng giả định A09: khung dữ liệu cá nhân là Luật 91/2025/QH15 và NĐ 356/2025/NĐ-CP, không tuyên bố tuân thủ.
SRS vẫn ghi luật «chưa chọn» hoặc để mở theo A09.

## 2. Thay đổi
| Vị trí SRS | Trước | Sau |
|---|---|---|
| Mục NFR-04 | «chưa chọn luật áp dụng (A09)» | Nêu khung D-136, không tuyên bố tuân thủ |
| Mục C-6 | «Luật bảo vệ dữ liệu cá nhân và các điều pháp lý chưa chọn/đối chiếu» | Khung D-136, chưa đối chiếu toàn văn; các điều pháp lý khác vẫn chưa chọn/đối chiếu |
| Mục SR-06 | «theo luật (A09)» | «theo khung» D-136, chưa đối chiếu điều khoản; mặc định giữ nguyên (12 tháng giữ chỗ, yêu cầu xóa chưa xác định) |

## 3. Không đổi
Acceptance Criteria, FR, mã, DBML. Cột truy vết của FR-AUD-06 vẫn dẫn A09 (lịch sử của giả định). Xóa hoặc ẩn danh dữ liệu cá nhân
(AF-028, AQ-11) vẫn mở. Văn bản chưa đọc toàn văn, tình trạng hiệu lực chưa xác nhận (kiểm kê §2.3).

**Chưa áp (ngoài phạm vi CR này):** `docs/design/security-design-v0.1.md` §9 gạch «Luật áp dụng» và
`docs/analysis/business-domain-and-boundary-v0.1.md` §16 (H-04) còn ghi «chưa chọn».

**Checkpoint:** done = CR + SRS rev.5; open = hai chỗ «Chưa áp»; next = đồng bộ khi viết phụ lục pháp lý.
