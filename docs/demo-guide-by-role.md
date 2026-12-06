# Hướng dẫn demo theo vai trò (khớp seed `seed` + `seed:demo`)

Thay cho `ROLE_TEST.md` và `DEMO.md` (hai tệp này không có trên `main`; nội dung kiểm thử nằm ở `docs/plan/qa-roles-0612.md`,
kịch bản tự động ở `e2e/demo/` và `scripts/qa/`). Mọi dữ liệu là tổng hợp (D-022).

## 1. Chuẩn bị

```powershell
docker compose up -d
npm run env:init
npm run db:reset        # migrate + seed cơ sở; in bảng tài khoản và mật khẩu một lần, chép lại
npm run seed:demo       # dữ liệu giàu: 3 kỳ phí đủ trạng thái, phản ánh, nước 12 tháng, QR, hồ sơ khai hộ chờ duyệt
npm run dev --workspace apps/api   # API cổng 3000
npm run dev --workspace apps/web   # web cổng 5173, đăng nhập tại /login
```

Tài khoản (tên đăng nhập `…@example.test`, mật khẩu in ở bước `db:reset`):

| Vai trò | Tên đăng nhập | Phạm vi |
|---|---|---|
| Quản trị hệ thống | `sysadmin.demo` | toàn dự án |
| Trưởng/phó BQL | `bql.demo` | toàn dự án |
| Hành chính / CSKH | `cskh.demo` | toàn dự án |
| Kế toán | `ketoan.demo` | toàn dự án |
| Thủ quỹ | `thuquy.demo` | toàn dự án |
| Ban quản trị | `bqt.demo` | toàn dự án |
| Kỹ thuật | `kythuat.toa-a.demo`, `kythuat.toa-b.demo` | tòa A / tòa B |
| Cư dân | `cudan.demo` | căn A-0101 |
| Bảo vệ | `baove.toa-a.demo` | tòa A |
| Bảo vệ (buộc đổi mật khẩu) | `doimatkhau.demo` | tòa B |

## 2. Kịch bản theo vai trò (mỗi bước đã chạy được ở lần quét 06/12)

**Cư dân (`cudan.demo`, điện thoại hoặc màn hẹp)**
1. Trang chủ: nợ, thông báo chưa đọc, phản ánh đang mở. Chuông góc trên liệt kê cập nhật.
2. Phản ánh của tôi → Gửi phản ánh (kèm tối đa 3 ảnh) → bấm cả dòng để mở chi tiết, bình luận, xác nhận và đánh giá khi ở "Chờ xác nhận".
3. Khai báo cư trú hộ: nhập thành viên, ảnh CCCD hai mặt từ 14 tuổi → gửi; theo dõi trạng thái.
4. Thông báo phí của tôi / Công nợ và biên nhận: tạo mã VietQR hoặc báo đã chuyển khoản kèm ảnh minh chứng.
5. QR khách và shipper: tạo QR (hiện ngay, có nút tải), thu hồi khi không cần.
6. Xe và thẻ, Đặt tiện ích, Hỏi đáp nội quy, Trợ lý hỏi đáp.

**Hành chính/CSKH (`cskh.demo`)**: Phản ánh sự cố (tiếp nhận, phân loại, phân công kỹ thuật); Hồ sơ khai báo hộ (kiểm hồ sơ chờ);
Hồ sơ căn và cư trú; Soạn thông báo; Duyệt chuyển đồ/thi công.

**Trưởng/phó BQL (`bql.demo`)**: duyệt hồ sơ khai hộ (khác người kiểm), kiểm bàn giao phản ánh, duyệt thông báo phí và điều chỉnh,
báo cáo, thu hồi QR trong tòa, Điều khiển AI.

**Kỹ thuật (`kythuat.toa-a.demo`)**: Việc được giao → bắt đầu, hoàn thành (ảnh trước và sau); Việc bảo trì của tôi, Quét QR thiết bị,
Chỉ số nước, Cảnh báo bất thường nước.

**Kế toán (`ketoan.demo`)**: Chỉ số nước, Thông báo phí (lập, phát), **Chờ xác nhận chuyển khoản** (đối chiếu sao kê → xác nhận
→ biên nhận; khoản có thể trùng phải nhập lý do), Ghi thu, Công nợ, Đóng sổ kỳ, Báo cáo.

**Thủ quỹ (`thuquy.demo`)**: Ghi thu, Công nợ, Ngoại lệ chuyển khoản QR, Điều chỉnh và hoàn tiền (lập, người khác duyệt).

**Ban quản trị (`bqt.demo`)**: duyệt theo bước cấu hình, xem tổng hợp báo cáo và nhật ký (chỉ số lượng).

**Bảo vệ (`baove.toa-a.demo`)**: Quét QR tại chốt (camera hoặc nhập mã tay), Nhật ký chốt và nhập bù, Tra cứu xe và thẻ.

**Quản trị hệ thống (`sysadmin.demo`)**: Điều khiển AI (công tắc tắt khẩn), Đánh giá mô hình, Cấu hình tiện ích, Nhật ký thao tác.

## 3. Luồng hai chiều nên trình diễn

1. Phản ánh: cư dân gửi → CSKH tiếp nhận và phân công → kỹ thuật làm → BQL kiểm → cư dân nhận thông báo, đánh giá.
2. Cư trú: cư dân khai hộ → CSKH kiểm → BQL duyệt → cư dân thấy "Đã duyệt" và có thông báo.
3. Thu tiền: cư dân báo chuyển khoản → Kế toán xác nhận → biên nhận → công nợ giảm, cư dân có thông báo.
4. QR: cư dân tạo QR → bảo vệ quét → nhật ký chốt.

Kiểm tự động các luồng này: `scripts/qa/flows.mjs` (API) và `scripts/qa/ui-checks.mjs` (màn hình), xem đầu mỗi tệp để biết biến môi trường.
