# Kịch bản demo 3 tính năng thông minh: nước, chỉ số, phân loại phản ánh

Cập nhật 06/12/2026. Dữ liệu tổng hợp (D-022). Mật khẩu: tệp "Tài khoản test", không chép vào đây.

## 0. Vì sao trước đây trang trống

| Trang                  | Hiện tượng                                            | Nguyên nhân                                                                                                                                                                                  |
| ---------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theo dõi tiêu thụ nước | 0/60 căn, mọi căn "Chưa có chỉ số"                    | Online chưa chạy `demo-rich`, nên không có lịch sử chỉ số. Ngay cả khi đã chạy, bản cũ không khóa 13 kỳ, mà trang này chỉ đọc kỳ đã khóa. Kỳ 2026-12 do người thử khóa, không có chỉ số nào. |
| Chỉ số nước            | "Vai trò của bạn không có quyền xem danh sách chỉ số" | Đúng thiết kế: Trưởng BQL và CSKH chỉ xem và khóa **kỳ**. Danh sách chỉ số dành cho Kỹ thuật, Kế toán, Thủ quỹ.                                                                              |
| Điều phối sự cố (AI)   | 0 sự cố gộp, nhóm "Chưa phân nhóm"                    | Ba phản ánh thử đều chọn **Khẩn cấp**, mà phản ánh khẩn luôn đi đường người xử lý, không qua AI (BR-753). Muốn có sự cố gộp thì phải có nhiều hộ khác nhau cùng báo một việc trong 48 giờ.   |

## 1. Chuẩn bị (người dùng chạy trên VPS, sau khi deploy tag có bản sửa này)

Chạy staging trước, xem ổn rồi mới chạy prod. Thay host bằng host thật của môi trường.

```bash
sh /srv/sa/repo/ops/deploy/seed-online.sh prod --confirm-synthetic-data=app.sa-chungcu.site demo-rich
sh /srv/sa/repo/ops/deploy/seed-online.sh prod --confirm-synthetic-data=app.sa-chungcu.site demo-flagship
```

- `demo-rich` cần tệp `/srv/sa/seed-prod.env` (quyền 600). Nếu đã xóa tệp này thì tạo lại trước khi chạy (README §7).
- Lệnh chạy trong một giao dịch: lỗi giữa chừng thì không dòng nào được thêm. Nếu báo lỗi trùng cư trú (căn đã có cư dân do người thử tạo), gửi nguyên văn lỗi để sửa.
- **Ngày demo:** chạy lại `demo-flagship` trong vòng 24 giờ trước buổi trình bày. Bảng điều phối chỉ gộp phản ánh của 48 giờ gần nhất; lần chạy lại chỉ làm mới giờ gửi, không thêm dòng.

## 2. Luồng demo

### 2.1. Theo dõi tiêu thụ nước (Trưởng BQL `bql.demo`, hoặc Kế toán, Kỹ thuật)

1. Menu **Theo dõi tiêu thụ nước**, chọn **Tòa A**. Dòng vàng báo kỳ 2026-12 đã chốt nhưng chưa có chỉ số, nên trang hiện kỳ 2026-11. Dòng này đúng và nên giải thích khi demo.
2. Bật **Chỉ căn cần kiểm tra**. Căn **A-0206** dùng 0 m³ hai kỳ liền, được đánh dấu "Cần kiểm tra". Cột "12 kỳ gần nhất" có biểu đồ nhỏ, cột "Dự kiến kỳ tới" có số dự báo.
3. Đổi kỳ sang **2026-08**: **A-0201** tăng gấp 5 lần. Kỳ **2026-06**: **A-0403** cao bất thường.
4. Ý cần nói: so với mức thường dùng của chính căn đó, chỉ là gợi ý kiểm tra, không kết luận rò rỉ.

### 2.2. Chỉ số nước (Kỹ thuật tòa A `kythuat.toa-a.demo`)

1. Menu **Chỉ số nước**, chọn kỳ **2026-11**. Danh sách có chỉ số từng căn, trạng thái "Đã khóa".
2. Mở **Cảnh báo bất thường nước** (Trưởng BQL hoặc Kỹ thuật): có cảnh báo đang mở của A-0201, A-0206, A-0403 và hao hụt đồng hồ tổng tòa A kỳ 2026-07.

### 2.3. AI đoán nhóm khi tạo phản ánh (Cư dân `cudan.demo`)

1. **Gửi phản ánh**, mức ưu tiên để **Bình thường** (không chọn Khẩn cấp).
2. Gõ "Bồn cầu bị rò nước ra sàn nhà tắm". Khi gõ, ô gợi ý hiện nhóm AI đoán (Nước) kèm lý do và số phản ánh tương tự gần đây.
3. Chọn thử Khẩn cấp để cho thấy AI tự đứng ngoài và phản ánh đi thẳng tới người xử lý.

### 2.4. Điều phối sự cố (CSKH `cskh.demo`)

1. Menu **Điều phối sự cố (AI)**. Hai **Sự cố gộp**: mất nước tòa A (4 hộ, trong đó một câu không dấu và một câu cư dân chọn sai nhóm "Cơ sở vật chất" nhưng AI vẫn gộp đúng), và thang máy tòa B (3 hộ, mỗi hộ tả một kiểu).
2. Mỗi cụm có lý do bằng số: số hộ, khoảng thời gian, mức ưu tiên AI gợi ý, nguy cơ trễ hạn.
3. Bấm **Tách khỏi cụm** ở một phản ánh ra khỏi cụm để cho thấy CSKH là người quyết định. Lần tính sau không gộp lại phản ánh đó.
4. Bốn phản ánh lẻ (ồn, rác, đèn, xe) đứng riêng, không bị gộp sai.

## Checkpoint

- Xong: seed khóa 13 kỳ, `demo-flagship` chạy được online và làm mới được, README §7.1, §7.1.1.
- Mở: người dùng deploy, rồi chạy hai lệnh ở §1 trên staging, sau đó prod.
