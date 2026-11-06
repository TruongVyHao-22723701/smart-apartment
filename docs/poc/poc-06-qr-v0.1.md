# PoC-6 — giải mã QR trên thiết bị thật

T08-L0B-8, D-101 Q2/Q10. **CHƯA NGHIỆM THU**: chưa có số đo trên iPhone/Android thật.
Trang thử được viết để người vận hành thu bằng chứng; test giả lập không thay cho phép đo này.

## 1. Phạm vi

- Trang `/dev/qr-poc`, chỉ dev hoặc Quản trị HT phạm vi global trong bản production;
  không có API nghiệp vụ, kiểm QR vào cổng, tạo pass, gửi ảnh hay tải kết quả lên máy chủ.
  Quản trị HT mở từ liên kết “Trang thử QR (PoC-6)” để tới được trang trong PWA đã cài.
- `BarcodeDetector.getSupportedFormats()` kiểm `qr_code`, rồi khởi tạo detector chỉ QR.
  Không suy hỗ trợ từ tên trình duyệt. Thiếu/lỗi hỗ trợ hiện rõ và vẫn có nhập tay.
- Chưa cài `zxing-wasm`: D-101 chỉ cho cài **3.1.5 khi thiếu BarcodeDetector trên iPhone thử**,
  với `.wasm` tự phục vụ. Chưa có bằng chứng thiết bị để kích hoạt điều kiện này.
  Khi có bằng chứng: thêm nhánh WASM ở PR kế tiếp, tự phục vụ tài sản, không gọi CDN.
- Camera sau là lựa chọn ưu tiên; không xin microphone. Chỉ mở sau thao tác người dùng;
  đóng/dừng/ẩn trang/rời trang thì dừng track. Kết quả xin quyền muộn sau khi rời trang cũng bị dừng.
- Đọc từng ca tối đa 3 giây từ khi bấm Đọc QR, sau khi đã có hình xem trước;
  không tính thời gian xin quyền. Kết quả native chậm sau hạn không biến timeout thành thành công.
- Bảng chỉ trong RAM, tối đa 500 lần thử; xuất CSV có thiết bị, OS/browser, UA, chế độ
  browser/standalone, HTTPS, trạng thái hỗ trợ native, ca/điều kiện, nhánh, payload tổng hợp,
  thời gian và kết quả. CSV thoát dấu nháy/dòng mới và chống công thức bảng tính.
  Nhập tay được ghi riêng, **không tính là giải mã camera**. Không tự kết luận PoC ĐẠT.

## 2. Cách người dùng chạy

1. Dùng bản chứa PR L0B-8, chạy HTTPS demo theo
   [hướng dẫn LAN/CA](../../ops/https/README.md). Máy và điện thoại cùng LAN,
   cài/tin cậy đúng CA thử; không bỏ kiểm TLS, không dùng dữ liệu cư dân thật.
2. Đăng nhập **Quản trị HT seed**, vào **Trang thử QR (PoC-6)**. Không chia sẻ mật khẩu.
   Điền model máy, phiên bản OS, trình duyệt/phiên bản; trang tự ghi chế độ và HTTPS.
3. Trước tiên chụp màn hình trạng thái hỗ trợ QR và chế độ; ảnh không chứa mật khẩu/token.
   Nếu iPhone báo “Không có hỗ trợ QR native”, gửi model/OS/Safari và ảnh trạng thái này.
   Chưa coi nhập tay là PoC camera đạt; Codex dùng bằng chứng đó để kích hoạt WASM đúng D-101.
4. Chuẩn bị **20 mã vật lý tổng hợp khác nhau**: P01…P20, payload tương ứng
   `SA-POC-06-P01`…`SA-POC-06-P20`. In một phần trên giấy, mở một phần trên màn hình
   khác; có đủ sáng và ánh sáng yếu. Không đưa QR khách/cư dân hay ảnh chứa người vào bộ thử.
5. Điền mã ca, điều kiện và payload mong đợi chính xác. Mở camera, chờ hình rồi đưa mã vào khung,
   bấm **Đọc QR**. Mỗi mã một ca riêng; giữ nguyên các lần lỗi, không xóa để cải thiện tỷ lệ.
   Bảng tóm tắt tính **lần thử đầu mỗi mã ca** theo thiết bị/OS/browser/chế độ; CSV giữ mọi lần thử.
6. Trên **iPhone Safari**: thử trong Safari; sau đó Thêm vào Màn hình chính, mở PWA,
   đăng nhập QT và vào liên kết trang thử. Xác nhận trang ghi `standalone`, HTTPS Có;
   chạy đủ 20 mã. Trên **Android Chrome**: thử browser và PWA cài đặt tương tự.
   Đặc biệt kiểm: cấp/từ chối quyền, camera sau, ẩn/quay lại trang, nút Dừng camera.
7. Mở Network bằng công cụ phát triển/remote inspector khi có thể: không request tới CDN
   hoặc upload khung hình; chỉ origin demo. Xuất CSV **trước khi tải lại/đăng xuất** cho từng lượt.
   Giữ ảnh trạng thái + CSV tổng hợp ngoài repo; gửi kết quả để bổ sung vào PR/báo cáo.
8. Nếu camera lỗi ở standalone iOS, hoặc decoder không đạt: dừng nghiệm thu và báo
   model/OS/browser, browser hay standalone, kết quả từng ca. Không tự đổi thư viện/gói.
   Sau demo dừng camera và gỡ CA thử theo hướng dẫn HTTPS.

**Ngưỡng đã chấp nhận (D-101 Q10):** ≥ 20 mã thật mỗi thiết bị, ≥ 19/20 đọc đúng,
≤ 3 giây mỗi mã, ≥ 1 iPhone và 1 Android, PWA qua HTTPS. Các số này là mục tiêu;
chưa có bằng chứng để gắn ĐẠT. Nhập tay ở trang thử không cấp quyền nhập tay QR khách trong sản phẩm.

## 3. Ma trận bằng chứng

| Môi trường | Hỗ trợ / nhánh | Camera | Mã / đúng / thời gian | Kết luận |
|---|---|---|---|---|
| iPhone Safari, model/OS/version chờ bổ sung | NOT RUN | NOT RUN | NOT RUN | Chưa nghiệm thu |
| iPhone PWA standalone, cùng máy | NOT RUN | NOT RUN | NOT RUN | Chưa nghiệm thu |
| Android Chrome, model/OS/version chờ bổ sung | NOT RUN | NOT RUN | NOT RUN | Chưa nghiệm thu |
| Android PWA standalone, cùng máy | NOT RUN | NOT RUN | NOT RUN | Chưa nghiệm thu |
| Test tự động adapter/controller bằng fixture | Native giả lập + nhập tay | MediaStream giả lập | Kiểm timeout, hủy, so nội dung, cleanup, CSV | Không thay cho thiết bị thật |

## 4. Nguồn kỹ thuật và kiểm tra cục bộ

Kiểm nguồn ngày 05/11/2026: [WICG Shape Detection §2.3](https://wicg.github.io/shape-detection-api/#barcode-detection-api)
mô tả `getSupportedFormats`, `detect` và `rawValue`; browser có thể không cung cấp detector.
[MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
mô tả HTTPS/quyền, lời nhắc có thể chưa được người dùng trả lời và `facingMode`.
Không dùng các trang này làm bằng chứng đã hỗ trợ trên điện thoại của nhóm.

Lệnh tái lập: `npm ci`, `npm run test -w apps/web -- src/features/qr-poc`,
`npm run typecheck`, `npm run lint`, `npm run build`, `npm run format:check`,
`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`.
Kết quả chạy thực tế ghi trong PR; các hàng thiết bị thật vẫn NOT RUN cho tới khi có bằng chứng.

## Checkpoint

- Đã làm: trang thử native/nhập tay, giới hạn thời gian, lifecycle camera, bảng RAM/export CSV, test và hướng dẫn.
- Quyết định: không thêm; không gói mới/WASM, không đổi Policy/migration hoặc thiết kế APPROVED.
- Còn mở: phép đo iPhone/Android + bằng chứng thiếu native để bật WASM; không đóng cổng PoC-6/S14-3.
- Tiếp: review PR, người dùng chạy ma trận trên; nếu đạt/không đạt thì cập nhật báo cáo bằng số đo thật.
