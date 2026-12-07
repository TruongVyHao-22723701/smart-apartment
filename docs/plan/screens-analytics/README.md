# Ảnh chụp giao diện phân tích (07/12/2026)

Chụp bằng Playwright trên bản dev của app, API thay bằng dữ liệu mẫu mang số demo trong `ml/sim/README.md` (A-0101 dùng 23,9 m³, thất thoát tòa A 23,3%, tòa B −8,27%). Chỉ để xem giao diện; số thật xem trên staging.

| Ảnh | Vai | Trang |
|---|---|---|
| `01-bql-tong-quan.png`, `01b-…-mo-giai-thich.png` | Trưởng BQL | `/analytics` (01b: mọi phần "Số liệu này là gì?" đã mở) |
| `02-bql-chi-tiet-can-A-0101.png` | Trưởng BQL | `/analytics/units/:id` |
| `03-cu-dan-dien-nuoc-cua-toi.png` | Cư dân | `/my-usage` |
| `04-ke-toan-tong-quan.png` | Kế toán | `/analytics` (khối "Thu phí và công nợ" lên đầu) |
| `05-cach-doc-so-lieu.png` | mọi vai | `/analytics/guide` |
| `06-bql-toa-B-that-thoat-am.png` | Trưởng BQL, tòa B | thất thoát âm có giải thích riêng |
| `01c-bql-tung-can.png` | Trưởng BQL | `/analytics?tab=tung-can` (lưới tầng × căn) |
| `01d-bql-xu-huong.png` | Trưởng BQL | `/analytics?tab=xu-huong` (24 tháng, thất thoát % có vạch 20%, phản ánh theo tòa/loại) |
| `07-dien-thoai-tab-tung-can.png` | Trưởng BQL, màn 390 px | hàng tab trên điện thoại |
| `08-cskh-phan-anh-theo-toa.png` | CSKH | `/analytics` (phản ánh theo tòa và theo loại, UX-6) |

Cập nhật 07/12 sau D-190 (#347, #350): chụp lại 01, 01b, 04, 06 và thêm 01c, 01d, 07, 08. Ảnh `02`, `03`, `05` là bản
trước, chưa có dải "căn giống mình" (K1, #346) ở trang chi tiết căn. Trong API giả lập mọi vai đều có đủ quyền xem,
nên ảnh CSKH có thêm thẻ mà API thật không trả cho vai này.
