# Đối chiếu chức năng với các app tham khảo (06/12/2026)

Nguồn: tóm tắt HomeID (phân hệ BQL, cư dân), SaLink, Sity, LOVAD, quy trình BQL thật và khảo sát KS-001 trong
`research/orginal/` (git-ignore, không chép nguyên văn). Hiện trạng đối chiếu trên `main` đến #287. Quyết định: D-175.

Ưu tiên: **P0** = luồng cốt lõi bị đứt hoặc biểu mẫu thiếu trường cơ bản · **P1** = app nào cũng có · **P2** = hay nhưng
không cần · **ASK** = SRS §1 đã ghi ngoài phạm vi hoặc là luật nghiệp vụ cần người dùng chọn.

## 1. Đã có (các lỗi GVHD đã sửa ở #273–#287)

Thông báo cá nhân và chuông (#273, #281), cư dân báo chuyển khoản và hàng đợi kế toán xác nhận (#275), trang chủ vai trò có số
liệu (#276), khai báo cư trú hộ có CCCD và BQL duyệt (#279, #287), QR hiện đúng chỗ, trao đổi và đánh giá phản ánh (#274), trợ
lý AI (#285). Phần còn lại khớp với app tham khảo: thông báo phí có ảnh đồng hồ nước (SaLink), VietQR (SaLink, HomeID), nhắc nợ
(HomeID E), nháp → duyệt → phát hành và thu hồi/phát hành lại (HomeID F, KS-001 B9a), ghi thu thủ công và in phiếu thu (HomeID C),
đồng hồ tổng và thất thoát (Sity, quy trình BQL), bảo trì có checklist và QR thiết bị (SaLink), thông báo theo dự án/tòa/tầng/căn
(HomeID 7.4), xe và thẻ (Sity), đặt tiện ích có duyệt và hạn mức (SaLink S2, Sity), QR khách và báo khách đến (LOVAD), chuyển
đồ/thi công có duyệt và bảo vệ xem (SaLink UC-03), sự cố khẩn, kết quả nhà thầu do BQL nhập (FR-MNT-09).

## 2. Bảng khoảng trống

| # | Chức năng / biểu mẫu | App nguồn | Hiện trạng | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| G1 | Thông báo cư dân khi xe/thẻ được duyệt, từ chối, kết thúc | Sity 6.4, HomeID 2.3 | thiếu | P0 | `res/vehicle/vehicle.service.ts`, `card.service.ts` không phát gì. RES không được import NTF: phát sự kiện qua `EventBus` như `ntf/residency-notices.ts` |
| G2 | Thông báo cư dân khi đơn chuyển đồ/thi công được duyệt, từ chối | SaLink UC-03 | thiếu | P0 | `qr/move-request.service.ts` `approveIn`/`rejectIn`; dùng `NotificationPort.notifyUser` (như `gate-scan.service.ts:225`) |
| G3 | Thông báo cư dân khi lượt đặt tiện ích được duyệt, từ chối, bị hủy bởi BQL | Sity 6.5, SaLink UC-05 | thiếu | P0 | `amn/booking.service.ts:320,363,486` chỉ có cảnh báo nhân viên |
| G4 | Thông báo cư dân khi kế toán/thủ quỹ ghi thu thủ công (phiếu thu) | HomeID 2.1, UC-R02 | thiếu | P0 | `pay/payment.service.ts` không phát; PR tiền → opus review (D-137) |
| G5 | Biểu mẫu đăng ký chuyển đồ/thi công thiếu trường cơ bản | SaLink 2.1, HomeID 2.2 | thiếu một phần | P0 | Bảng `move_request` chỉ có loại, ngày, ca, cổng, ghi chú. Thêm: đơn vị vận chuyển/thi công, SĐT người phụ trách (liên hệ công việc, dữ liệu tổng hợp), số người, biển số xe chở hàng, danh mục đồ/hạng mục, ngày kết thúc (thi công nhiều ngày), xác nhận nội quy. Migration chỉ thêm cột null được |
| G6 | Biểu mẫu đăng ký xe thiếu hãng, màu | Sity 6.4 | thiếu một phần | P0 | `vehicle` chỉ có loại, biển số. Thêm `brand`, `color` (null được); bảo vệ tra cứu thấy |
| G7 | Khảo sát ý kiến và đánh giá chất lượng dịch vụ theo đợt (bắt đầu/kết thúc, khóa khi hết hạn, thống kê) | SaLink S1 tr.3–4, Sity "đánh giá dịch vụ", quy trình BQL (tổng hợp ý kiến cư dân hằng tháng) | thiếu | P1 | Module mới. Chỉ là lấy ý kiến, **không phải biểu quyết** (biểu quyết ngoài phạm vi SRS §1). BQL soạn → phát hành theo phạm vi → cư dân trả lời một lần mỗi căn/người → hết hạn khóa → BQL/BQT xem tổng hợp (BQT chỉ tổng hợp, FR-AUD-04) |
| G8 | Bưu phẩm, hàng gửi tại sảnh | HomeID 2.2 (tiếp đón, giao/nhận hàng tại sảnh) | thiếu | P1 | Bảo vệ/CSKH ghi nhận (căn, mô tả, ảnh tùy chọn) → cư dân nhận thông báo kèm mã nhận → bảo vệ giao, ghi người nhận và giờ → quá N ngày nhắc lại. Không lưu tên người gửi ngoài |
| G9 | Nhật ký vận hành / sổ trực ca (kỹ thuật, bảo vệ) | SaLink S1 tr.4, quy trình BQL (sổ nhật trình, báo cáo hằng ngày, giao ca) | thiếu | P1 | Ghi sự vụ trong ca, diễn biến, kết quả, ảnh; Trưởng BQL xem và xác nhận; BQT xem tổng hợp |
| G10 | Danh bạ BQL và đường dây nóng cho cư dân | Sity "liên hệ trực tiếp", quy trình BQL (điện thoại bàn 24/24, giờ làm việc 8h–17h) | thiếu | P1 | Số trực đang "chưa cấu hình" (audit §3 #25). Giá trị cấu hình có ngày hiệu lực + trang cư dân |
| G11 | In thông báo phí cho căn không dùng app | HomeID 8.II.D | thiếu một phần | P1 | Có in phiếu thu (`PaymentPage`), chưa có bản in thông báo phí theo lô |
| G12 | QR khách: số người, biển số xe, mục đích | LOVAD 2.9, HomeID 2.2 | thiếu một phần | P1 | `access_pass` chỉ có `guest_label`; biển số là PII trực tiếp → chỉ lưu khi nhập, theo hạn lưu nhật ký chốt |
| G13 | Tài liệu dự án cho cư dân (nội quy, hướng dẫn, biểu mẫu tải về) | Sity (tài liệu dự án), HomeID 7.5 | thiếu một phần | P2 | Có tài liệu hỏi đáp phía nhân viên và trợ lý; chưa có danh sách tải về cho cư dân |
| G14 | Lọc căn hộ theo tình trạng/tầng/diện tích, nhập Excel căn và cư dân | HomeID 1.3–1.4 | thiếu một phần | P2 | Demo dùng seed tổng hợp |
| G15 | Chuyên mục tin, nhóm cộng đồng | HomeID 7.2–7.3, Sity | thiếu | P2 | Không cần cho vận hành |
| G16 | Phân kỳ thanh toán | HomeID 8.IV.B | thiếu | P2 / ASK | Luật tiền, cần người dùng chọn |
| G17 | Công khai tài chính thu–chi hằng tháng, phiếu chi | Quy trình BQL (ngày 5–10 hằng tháng) | thiếu | **ASK** | SRS §1 ghi "công khai tài chính" ngoài phạm vi (đã duyệt); cần CR |
| G18 | Quỹ bảo trì, hội nghị, biểu quyết | — | thiếu | **ASK** | SRS §1 ngoài phạm vi |
| G19 | Khóa nước căn nợ quá hạn | Quy trình BQL | thiếu | **ASK** | Luật nghiệp vụ nhạy cảm (pháp lý), không tự làm |
| G20 | Marketplace, dịch vụ đời sống, OTA, bảo hiểm, camera, nhận diện khuôn mặt, barrier | HomeID 3, SaLink 3, Sity, LOVAD | thiếu | ngoài phạm vi | SRS §1 |

## 3. Kế hoạch PR (mỗi nhóm merge độc lập)

1. **gap-a-notify** (G1–G3): thông báo cư dân cho xe/thẻ, chuyển đồ, tiện ích + tài liệu này + D-175. Không đụng PAY.
2. **gap-a-pay-notify** (G4): thông báo phiếu thu thủ công; opus review.
3. **gap-b-forms** (G5, G6): migration thêm cột, DTO, form web, màn bảo vệ, seed.
4. **gap-c-survey** (G7) · 5. **gap-c-parcel** (G8) · 6. **gap-c-oplog** (G9) · 7. **gap-c-contacts-print** (G10, G11) · 8. G12.

Mỗi PR: test, migration chỉ thêm (tên `date -u +%Y%m%d%H%M%S`), seed tổng hợp, `npm run sync:main -- --push` trước khi báo sẵn sàng.

## 4. Checkpoint

- Xong: trích xuất 5 tài liệu + quy trình BQL + KS-001, đối chiếu `main` đến #287, bảng trên.
- Quyết định: D-175 (người dùng 06/12/2026).
- Câu hỏi cho người dùng: G17 (công khai thu–chi có làm không, cần CR sửa SRS §1), G16, G19.
- Tiếp: PR 1 → 8 theo §3; bàn giao `docs/plan/handoff-gap-apps.md`.
