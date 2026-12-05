# Biên bản bấm thử DEMO-01…08 qua giao diện (02–04/12/2026)

Người thực hiện: Claude (script điều khiển trình duyệt, ngoài repo). Không sửa mã ứng dụng. Dữ liệu tổng hợp (D-022).

## 1. Cách chạy

- Commit đã thử: `main` 990d4b2. Stack Compose `sa-demo-qa`, loopback `https://127.0.0.1:8443`, DB seed mới
  (migrate 191 s, seed 120 s, dựng lần đầu 358 s). Ngày 04/12 bật lại stack cũ: khoảng 4 phút đến khi API trả 200
  (trong lúc đó Caddy trả 502).
- Playwright + Chromium headless, mỗi vai một phiên, khổ 1280×800; cư dân, bảo vệ và một phần Kỹ thuật ở 375×812.
- Dữ liệu nền một phần tạo qua API (kỳ, chỉ số mốc, tài khoản cư dân mới ở DEMO-07, mã QR thiết bị ca sáng).
- Chưa làm: camera và điện thoại thật, Safari, LAN, người bấm tay. Thời gian dưới đây là thời gian máy chạy các bước,
  **không phải thời lượng diễn** (chưa đo với người).

## 2. Kết quả

| Kịch bản | Kết quả | Thời gian máy | Đã bấm được; phần chưa phủ |
|---|---|---|---|
| Kịch bản DEMO-01 | **Đạt có lưu ý (1 lỗi Cao)** | ≈ 1–2 phút | Cư trú, chỉ số có ảnh, số giảm bị từ chối, khóa, dự thảo (5 s), duyệt, phát hành 60 phiếu, BQT xem, cư dân thấy 748.250 ₫, thu 500.000 ₫ còn 248.250 ₫, cảnh báo trùng, thông báo nhắc nợ, CSV, nhật ký. Chưa: BQT duyệt (đang tắt), cư dân mới đăng nhập, OCR. Bấm đôi nút «Phát hành» chạy ở phiên 02/12, không đọc được kết quả; chỉ kiểm sau đó: 60 phiếu, không trùng căn |
| Kịch bản DEMO-02 | Đạt | ≈ 40 s | Gửi ảnh, gợi ý A1 (99%), phân công, mở lại, đóng; kill switch, phân loại tay; báo khẩn, hồ sơ sự cố, đóng; bật lại AI |
| Kịch bản DEMO-03 | Đạt có lưu ý | ≈ 40 s | Thiết bị, kế hoạch, sinh việc ngay, sai tòa bị 404, mã sai và sai ca bị từ chối, thiếu ảnh bị chặn, phản ánh liên kết, báo cáo, nhật ký. Mã nhập tay lấy qua API (QA-40) |
| Kịch bản DEMO-04 | Đạt có lưu ý | ≈ 30 s | Sai cổng, cho vào, hết lượt, chiều ra, mã lạ, thu hồi (cư dân, BQL), chuyển đồ chờ duyệt rồi CSKH duyệt, hai màn quét một lượt cuối chỉ một được vào. Chuyển đồ chỉ thử cho ngày mai (đã quá 17 h); 8 yêu cầu song song và nhập bù chưa thử |
| Kịch bản DEMO-05 | Đạt | ≈ 17 s | Đặt, tab cũ đặt trùng bị chặn, hạn mức 2 lượt/tuần, hủy, đóng bảo trì (đòi lý do), thông báo, mở lại. Chưa: nhiều hộ tranh một chỗ |
| Kịch bản DEMO-06 | Đạt | ≈ 18 s | Thay thế phiếu chưa thu (779.900 → 675.000 ₫), phiếu đã thu bị từ chối, điều chỉnh −50.000 ₫ do người khác duyệt, nhật ký, tra rỗng |
| Kịch bản DEMO-07 | Đạt | ≈ 40 s | Kết thúc cư trú: người cũ mất quyền (403), xe ngừng, thẻ hết hạn, QR bị thu hồi; người mới do BQL duyệt; lịch sử giữ; nợ 704.900 ₫ vẫn gắn căn. Người mới chưa đăng nhập |
| Kịch bản DEMO-08 | **Đạt phần A2; A3 chưa thử** | ≈ 11 s | Ba câu sát chữ và một câu diễn đạt khác có trích nguồn; câu ngoài tài liệu và câu hỏi nợ căn khác bị từ chối. A3: không tạo 6 kỳ lịch sử (hết ngân sách phiên); chỉ thấy màn cờ trống |

Đếm: 8 kịch bản, 0 «Không đạt», 4 đạt, 4 đạt có lưu ý hoặc đạt một phần. Lỗi mức Chặn: 0. Lỗi mức Cao: 1.

Đường lỗi đã thử và ổn: thiếu ô, bấm đôi (không thấy bản ghi trùng ở các nút đã kiểm), tải lại, Back, mở URL sai vai
(lô phí, chốt bảo vệ, điều khiển AI), 375 px không tràn ngang ở các màn đã đo.

## 3. Phát hiện mới

Chi tiết và tệp liên quan: [qa-findings-0312.md](../plan/qa-findings-0312.md).

| Mã phát hiện | Mức | Tóm tắt và cách tái hiện |
|---|---|---|
| Lỗi QA-39 | **Cao** | «Công nợ» → «Báo cáo tuổi nợ», nhóm Căn, tòa có hơn 50 căn nợ: «Tổng còn nợ» chỉ cộng trang vừa tải. Tòa A: mở màn 36.641.750 ₫, bấm «Tải thêm» còn 7.547.750 ₫, đúng là 44.189.500 ₫ (trước bước điều chỉnh) |
| Lỗi QA-40 | Vừa | «QR thiết bị» chỉ hiện hình QR, không hiện chuỗi: camera hỏng thì Kỹ thuật không có gì để nhập tay nếu không đọc hình bằng công cụ khác |
| Lỗi QA-41 | Thấp | Cảnh báo trùng biên nhận lộ chữ kỹ thuật «Gửi lại với khóa mới, confirm_duplicate…» |
| Lỗi QA-42 | Thấp | QR chuyển đồ đã duyệt cho ngày mai, quét hôm nay báo «Mã đã hết hạn» |
| Lỗi QA-43 | Thấp | Trang chủ cư dân hiện «gọi điện thoại trực (chưa cấu hình)» trên DB seed |
| Lỗi QA-44 | Thấp | Còn mã số và khóa thô: «Tòa / tầng» `1 / 3`, `2 / 1`; «Ca morning»; «Căn mã 3»; «mã kỳ 10 · mã tòa 1»; ngày `2026-11-09` trong thông báo |

## 4. Bẫy khi diễn

- Không mở «Báo cáo tuổi nợ» nhóm theo Căn để đọc tổng (QA-39); dùng «Báo cáo vận hành» hoặc nhóm theo Tòa
  (nhóm Tòa không phân trang theo mã; chưa bấm thử).
- «Chạy nhắc nợ» trả «Đã nhắc 0 căn»: lịch hằng ngày đã nhắc khi API khởi động. Trình diễn bằng thông báo ở phía cư dân.
- DEMO-03: không có camera thì chuẩn bị sẵn cách đọc hình QR (QA-40). Kế hoạch có ca thì ngoài giờ ca bị từ chối.
- DEMO-04: sau 17 h chuyển đồ phải đặt ngày mai, quét ngay sẽ bị từ chối (QA-42, QA-29).
- DEMO-05: sân cầu lông giới hạn 2 lượt mỗi căn mỗi tuần; chạy thử trước buổi diễn sẽ tiêu hạn mức.
- DEMO-08: A3 cần 6 kỳ lịch sử, seed không có; nhập trước hoặc bỏ khỏi phần diễn trực tiếp.
- Giới hạn 20 lần đăng nhập/5 phút: đăng nhập sẵn từng vai. Bật stack trước giờ diễn ít nhất 20 phút.
- Stack `sa-demo-qa` đã bị dùng nhiều (kỳ khóa, phiếu phát hành, căn A-0202 đổi người): diễn trên DB seed mới.

## Checkpoint

Đã làm: bấm DEMO-01…07 và A2 của DEMO-08. Còn mở: sửa QA-39 hay không (người dùng quyết, đã tới hạn đóng băng);
A3, nghiệm thu điện thoại thật.
