# Kịch bản DEMO-03 (QR thiết bị), DEMO-04 (ra vào) và hạn chế của QR — v0.1

Phạm vi: T08-S14-4, T08-S15-1. Nguồn: [success-criteria](../analysis/success-criteria-v0.1.md) (DEMO-03, DEMO-04),
[SRS](../requirements/srs-v0.1.md) (FR-QR-01…12), [ui-flows](../design/ui-flows-v0.1.md) §7, §8.
Trạng thái: kịch bản để người chạy; **chưa nghiệm thu trên thiết bị thật** và chưa có biên bản chạy. Chỉ dùng dữ liệu
tổng hợp (`npm run db:reset`).

## 1. Chuẩn bị

- Tài khoản tổng hợp cho các vai: cư dân, Bảo vệ, Trưởng BQL, Kỹ thuật (hai người), cùng một tòa.
- Cờ `qr.enabled = true`. Cổng lấy từ dữ liệu seed.
- Ca bảo trì: khóa cấu hình `shift.morning` / `shift.afternoon` / `shift.night` (`HH:MM-HH:MM`, giờ Việt Nam); khi chưa
  cấu hình dùng 06:00–14:00, 14:00–22:00, 22:00–06:00 (ASSUMPTION). Việc không có ca: quét được cả ngày. Việc quá hạn:
  quét được trong giờ ca của bất kỳ ngày nào sau hạn, vẫn mang nhãn quá hạn (PROPOSAL theo D-081).
- Nhập bù: tối đa `qr.backfill_max_age_hours` giờ về trước, mặc định 72 (ASSUMPTION).
- Quét bằng camera cần HTTPS và trình duyệt có `BarcodeDetector`; nếu không, nhập chuỗi mã bằng tay.

## 2. DEMO-03 — Bảo trì theo lịch với QR (SC-112, SC-201)

| Bước | Người làm | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| 1 | Kỹ thuật, Trưởng BQL | Lập kế hoạch bảo trì, duyệt (kèm bước BQT nếu bật) | Đến hạn sinh việc và work order |
| 2 | Trưởng BQL (hoặc Kỹ thuật không được giao việc trên thiết bị đó) | `/maintenance` → QR thiết bị → tạo mã, in/lưu | Mã chỉ hiện một lần; máy chủ chỉ lưu bản băm. Người đang được giao việc còn mở trên thiết bị bị từ chối; không ai quét được mã do chính mình cấp |
| 3 | Kỹ thuật được giao | Trong ca, mở việc (chưa có checklist) → "Quét QR để mở checklist" → quét mã | Work order "Đã giao → Đang làm", checklist mở; nhật ký `qr.asset_scan`. Chưa quét thì không nộp được |
| 4 | Kỹ thuật khác | Quét cùng mã | Từ chối; nhật ký `qr.asset_denied` (NT-H4) |
| 5 | Kỹ thuật được giao | Quét ngoài cửa sổ giờ của ca | Từ chối; nhật ký `qr.asset_denied` (NT-H7) |
| 6 | Kỹ thuật được giao | Quét mã của thiết bị khác, hoặc mã đã bị thay | Từ chối |
| 7 | Kỹ thuật được giao | "QR hỏng": nhập mã thiết bị và ảnh | Mở checklist, gắn "ngoại lệ QR chờ BQL xác nhận" |
| 8 | Kỹ thuật, Trưởng BQL | Nộp checklist + ảnh; xác nhận kết quả | Ngoại lệ QR được ghi người xác nhận |
| 9 | Kỹ thuật | Phát hiện lỗi trong checklist | Sinh ticket liên kết |

## 3. DEMO-04 — Ra vào (SC-202…207)

| Bước | Người làm | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| 1 | Cư dân | `/access-passes` → tạo QR khách (2 lượt, chọn cổng) | QR hiển thị; có hạn, lượt, cổng |
| 2 | Bảo vệ | `/gate` → quét → xem → xác nhận cho vào | Lượt còn lại giảm 1; một dòng nhật ký |
| 3 | Bảo vệ | Quét tiếp đến khi hết lượt | Bị chặn; chiều ra vẫn ghi nhận |
| 4 | Bảo vệ | Từ chối một lượt hợp lệ | Bắt buộc lý do; không điều khiển thiết bị nào |
| 5 | Cư dân | Thu hồi QR; bảo vệ quét lại | Bị từ chối ngay |
| 6 | Cư dân, BQL | Yêu cầu chuyển đồ → BQL duyệt → QR theo ngày | Chưa duyệt thì không có QR |
| 7 | Hai Bảo vệ (hai trình duyệt) | Xác nhận đồng thời một QR còn 1 lượt | Đúng một lượt thành công (SC-204) |
| 8 | Bảo vệ | `/gate/logs` → nhập bù sự việc lúc mất mạng sau khi đối soát | Dòng gắn nhãn "Nhập bù", hai mốc thời gian, không trừ lượt (SC-207) |
| 9 | Trưởng BQL | Báo cáo "Lượt quét QR tại chốt" | Chỉ số đếm theo tòa/tháng, không dữ liệu khách |

## 4. Hạn chế còn tồn tại của QR (FR-QR-12, SC-208, BR-747, EX-725)

QR là chuỗi bí mật tĩnh hiển thị thành hình: **ai có ảnh chụp đều trình được như người nhận gốc**. Hệ thống không
loại bỏ được rủi ro này, chỉ thu hẹp:

| Biện pháp | Tác dụng | Phần còn lại |
|---|---|---|
| Hạn ngắn (mặc định 1 ngày, cấu hình) | Ảnh cũ mất giá trị | Trong hạn vẫn dùng được |
| Giới hạn lượt, trừ lượt nguyên tử | Không dùng quá số lượt, kể cả quét song song | Người chụp lại có thể dùng trước người thật |
| Cư dân/BQL thu hồi ngay | Chặn từ lượt quét kế tiếp | Chỉ khi phát hiện kịp |
| Quét hai bước, bảo vệ quyết định | Bảo vệ thấy nhãn khách, căn và có thể từ chối | Không xác minh danh tính; phụ thuộc con người |
| Chiều vào, chiều ra đều ghi nhật ký | Truy vết sau sự việc | Không ngăn được tại thời điểm đó |
| QR thiết bị: kiểm người được giao, thiết bị, ca | Ảnh mã thiết bị không giúp người khác mở việc | Người được giao có ảnh mã vẫn quét được khi vắng mặt tại thiết bị |
| QR thiết bị: phải quét trước khi nộp checklist; người được giao không tự cấp mã, không quét mã mình cấp | Chặn nộp khi chưa quét; Kỹ thuật không tự tạo mã rồi quét từ xa | Hai người thông đồng (người khác cấp mã rồi gửi ảnh) vẫn qua được, chỉ còn nhật ký `asset_qr.generate`; máy chủ vẫn trả nội dung checklist trước khi quét, chỉ giao diện ẩn |
| QR hỏng: ảnh + BQL xác nhận | Có người xem lại ngoại lệ | Máy chủ không kiểm nội dung ảnh |

Hạn chế khác của phiên bản này:

- Không có đồng bộ ngoại tuyến tự động. Máy chủ không nối bản nhập bù với lệnh quét bị mất phản hồi (UI-16): bảo vệ
  phải đối soát nhật ký trước, vẫn có thể ghi trùng nếu bỏ qua.
- Bản nhập bù không lưu tên khách, căn, ghi chú tự do (bảng nhật ký không có cột); chỉ liên kết được khi còn mã QR.
- Bảo vệ xem và ghi tại mọi cổng của tòa được giao (chưa có phân công bảo vệ theo cổng).
- Nhật ký chốt được dọn sau 12 tháng bởi tác vụ định kỳ (FR-AUD-06, D-153, D-162, PR #229); tác vụ chỉ chạy khi có `SA_RETENTION_PASSWORD`, hạn 12 tháng cố định trong mã (D-164).
- Camera trên iPhone/Android chưa nghiệm thu trên thiết bị thật (PoC-6).

## Checkpoint

- Đã làm: kịch bản DEMO-03/04 và mục hạn chế.
- Còn mở: chạy thật và ghi biên bản.
- Bước tiếp: người dùng chạy trên thiết bị thật.
