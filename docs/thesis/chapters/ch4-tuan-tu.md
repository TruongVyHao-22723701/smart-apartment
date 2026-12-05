## Thiết kế tuần tự theo use case

Mục này trình bày sơ đồ tuần tự của từng use case đã đặc tả ở chương 3, theo cùng tám nhóm. Mỗi sơ đồ cho thấy thông điệp giữa giao diện, API, các dịch vụ nghiệp vụ, cổng AI hoặc hàng đợi khi có, và cơ sở dữ liệu. Những sơ đồ đã phân tích ở mục thiết kế luồng nghiệp vụ tiêu biểu được tham chiếu lại thay vì vẽ lại.

### Nhóm G1: cư trú, căn hộ, xe và thẻ, tài khoản

Các use case nhóm này đi qua module cư trú và module xác thực. Thao tác ghi đều chạy qua lớp kiểm tra quyền rồi mới chạm cơ sở dữ liệu, và các bước duyệt ghi nhật ký thao tác trong cùng giao dịch.

#### UC-01: Khai báo / tạo quan hệ cư trú

![Sơ đồ tuần tự UC-01 khai báo / tạo quan hệ cư trú: thông điệp giữa màn hình, API cư trú, dịch vụ duyệt và cơ sở dữ liệu](../../diagrams/detail/png/uc-01-sq.png){#fig:uc01-sq}

#### UC-02: Duyệt hoặc từ chối quan hệ cư trú

![Sơ đồ tuần tự UC-02 duyệt hoặc từ chối quan hệ cư trú: trình tự gọi API duyệt, từ chối và ghi quyết định](../../diagrams/detail/png/uc-02-sq.png){#fig:uc02-sq}

#### UC-03: Kết thúc quan hệ, thu hồi quyền, đổi chủ/thuê

![Sơ đồ tuần tự UC-03 kết thúc quan hệ, thu hồi quyền, đổi chủ/thuê: trình tự kết thúc quan hệ và phát sự kiện ResidencyEnded](../../diagrams/detail/png/uc-03-sq.png){#fig:uc03-sq}

#### UC-04: Quản lý dự án, tòa, tầng, căn hộ

![Sơ đồ tuần tự UC-04 quản lý dự án, tòa, tầng, căn hộ: trình tự gọi API không gian và căn hộ](../../diagrams/detail/png/uc-04-sq.png){#fig:uc04-sq}

#### UC-05: Rà soát danh sách cư dân định kỳ

![Sơ đồ tuần tự UC-05 rà soát danh sách cư dân định kỳ: job nhắc rà soát và API hoàn thành rà soát](../../diagrams/detail/png/uc-05-sq.png){#fig:uc05-sq}

#### UC-06: Đăng ký / ngừng xe, thẻ

![Sơ đồ tuần tự UC-06 đăng ký / ngừng xe, thẻ: trình tự đăng ký xe, tạo bước duyệt và ghi yêu cầu thẻ](../../diagrams/detail/png/uc-06-sq.png){#fig:uc06-sq}

#### UC-07: Duyệt xe/thẻ, khóa, báo mất, cấp lại

![Sơ đồ tuần tự UC-07 duyệt xe/thẻ, khóa, báo mất, cấp lại: trình tự các thao tác trên xe và thẻ](../../diagrams/detail/png/uc-07-sq.png){#fig:uc07-sq}

#### UC-08: Tra cứu xe/thẻ (chỉ đọc)

![Sơ đồ tuần tự UC-08 tra cứu xe/thẻ (chỉ đọc): truy vấn theo biển số trong phạm vi tòa](../../diagrams/detail/png/uc-08-sq.png){#fig:uc08-sq}

#### UC-09: Quản lý tài khoản, vai trò, phạm vi

![Sơ đồ tuần tự UC-09 quản lý tài khoản, vai trò, phạm vi: trình tự các API quản trị tài khoản và vai trò](../../diagrams/detail/png/uc-09-sq.png){#fig:uc09-sq}

#### UC-10: Đăng nhập và xem dữ liệu căn của mình

![Sơ đồ tuần tự UC-10 đăng nhập và xem dữ liệu căn của mình: trình tự đăng nhập, lấy phiên và đọc lịch sử cư trú](../../diagrams/detail/png/uc-10-sq.png){#fig:uc10-sq}

### Nhóm G2: cấu hình, chỉ số nước và thông báo phí

Nhóm này nối module chỉ số nước với module phí. Các sơ đồ cho thấy dữ liệu chỉ số phải được khóa kỳ trước khi lập thông báo phí, và việc phát hành chỉ diễn ra sau vòng duyệt.

#### UC-11: Cấu hình tham số có ngày hiệu lực

![Sơ đồ tuần tự UC-11 cấu hình tham số có ngày hiệu lực: trình tự đề nghị, duyệt và áp dụng cấu hình](../../diagrams/detail/png/uc-11-sq.png){#fig:uc11-sq}

#### UC-12: Nhập chỉ số nước kèm ảnh

![Sơ đồ tuần tự UC-12 nhập chỉ số nước kèm ảnh: tải ảnh, kiểm tra và lưu chỉ số](../../diagrams/detail/png/uc-12-sq.png){#fig:uc12-sq}

#### UC-13: Duyệt ngoại lệ thay/quay vòng đồng hồ

![Sơ đồ tuần tự UC-13 duyệt ngoại lệ thay/quay vòng đồng hồ: trình tự lập và duyệt hồ sơ thay đồng hồ](../../diagrams/detail/png/uc-13-sq.png){#fig:uc13-sq}

#### UC-14: Kiểm tra lần hai và khóa kỳ chỉ số

![Sơ đồ tuần tự UC-14 kiểm tra lần hai và khóa kỳ chỉ số: trình tự kiểm chỉ số và khóa kỳ](../../diagrams/detail/png/uc-14-sq.png){#fig:uc14-sq}

#### UC-15: Lập dự thảo thông báo phí hàng loạt

![Sơ đồ tuần tự UC-15 lập dự thảo thông báo phí hàng loạt: trình tự lập dự thảo, job và sửa thông báo nháp](../../diagrams/detail/png/uc-15-sq.png){#fig:uc15-sq}

#### UC-16: Kiểm tra và duyệt phát hành thông báo phí

![Sơ đồ tuần tự UC-16 kiểm tra và duyệt phát hành thông báo phí: trình tự chuỗi duyệt lô phí](../../diagrams/detail/png/uc-16-sq.png){#fig:uc16-sq}

#### UC-17: BQT duyệt nối tiếp (bật/tắt)

![Sơ đồ tuần tự UC-17 bqt duyệt nối tiếp (bật/tắt): BQT duyệt hoặc trả về lô phí](../../diagrams/detail/png/uc-17-sq.png){#fig:uc17-sq}

#### UC-18: Phát hành thông báo phí

![Sơ đồ tuần tự UC-18 phát hành thông báo phí: trình tự job phát hành, sổ công nợ và thông báo](../../diagrams/detail/png/uc-18-sq.png){#fig:uc18-sq}

#### UC-19: Xem thông báo phí và công nợ của căn mình

![Sơ đồ tuần tự UC-19 xem thông báo phí và công nợ của căn mình: trình tự đọc thông báo phí và công nợ](../../diagrams/detail/png/uc-19-sq.png){#fig:uc19-sq}

### Nhóm G3: thu tiền, công nợ và điều chỉnh

Các luồng tiền dùng khóa chống ghi lặp và giao dịch cơ sở dữ liệu để một khoản thu không bị ghi hai lần. Đối soát chuyển khoản nhận sự kiện từ cổng thanh toán qua một điểm nhận có kiểm tra chữ ký.

#### UC-20: Ghi nhận thu (tiền mặt, chuyển khoản, QR)

Sơ đồ tuần tự của use case này đã được trình bày ở [@fig:uc20-sq].

Ngoài luồng ghi thu, quá trình thanh toán VietQR còn hai sơ đồ bổ sung: trình tự nhận sự kiện giao dịch trực tuyến và trạng thái của một sự kiện thanh toán.

![Trình tự nhận sự kiện giao dịch chuyển khoản trực tuyến](../../diagrams/detail/png/pay01-sq-live.png){#fig:pay01-sq-live}

![Trạng thái của sự kiện thanh toán nhận từ cổng thanh toán](../../diagrams/detail/png/pay01-sd-event.png){#fig:pay01-sd-event}

#### UC-21: Xử lý giao dịch chưa định danh / nhập sao kê tay

![Sơ đồ tuần tự UC-21 xử lý giao dịch chưa định danh / nhập sao kê tay](../../diagrams/detail/png/uc-21-sq.png){#fig:uc21-sq}

#### UC-22: Nhắc nợ theo lịch

![Sơ đồ tuần tự UC-22 nhắc nợ theo lịch](../../diagrams/detail/png/uc-22-sq.png){#fig:uc22-sq}

#### UC-23: Xem báo cáo công nợ

![Sơ đồ tuần tự UC-23 xem báo cáo công nợ](../../diagrams/detail/png/uc-23-sq.png){#fig:uc23-sq}

#### UC-24: Đề nghị điều chỉnh / đảo giao dịch

![Sơ đồ tuần tự UC-24 đề nghị điều chỉnh / đảo giao dịch](../../diagrams/detail/png/uc-24-sq.png){#fig:uc24-sq}

#### UC-25: Duyệt điều chỉnh, thực hiện, thông báo cư dân

Sơ đồ tuần tự của use case này đã được trình bày ở [@fig:uc25-sq].

### Nhóm G4: phản ánh, sửa chữa và sự cố khẩn

Phản ánh đi qua module ticket; gợi ý phân loại của AI chỉ là đề xuất, người điều phối quyết định. Sự cố khẩn được ưu tiên gửi thông báo ngay khi ghi nhận.

#### UC-26: Gửi phản ánh

![Sơ đồ tuần tự UC-26 gửi phản ánh](../../diagrams/detail/png/uc-26-sq.png){#fig:uc26-sq}

#### UC-27: Tiếp nhận, phân loại, gộp ticket trùng

![Sơ đồ tuần tự UC-27 tiếp nhận, phân loại, gộp ticket trùng](../../diagrams/detail/png/uc-27-sq.png){#fig:uc27-sq}

#### UC-28: Phân công, xử lý work order, cập nhật hộ nhà thầu

![Sơ đồ tuần tự UC-28 phân công, xử lý work order, cập nhật hộ nhà thầu](../../diagrams/detail/png/uc-28-sq.png){#fig:uc28-sq}

#### UC-29: Xác nhận hoàn tất / mở lại / tự đóng

![Sơ đồ tuần tự UC-29 xác nhận hoàn tất / mở lại / tự đóng](../../diagrams/detail/png/uc-29-sq.png){#fig:uc29-sq}

#### UC-30: Theo dõi hạn xử lý và báo cáo ticket

![Sơ đồ tuần tự UC-30 theo dõi hạn xử lý và báo cáo ticket](../../diagrams/detail/png/uc-30-sq.png){#fig:uc30-sq}

#### UC-31: Báo và xử lý sự cố khẩn

![Sơ đồ tuần tự UC-31 báo và xử lý sự cố khẩn](../../diagrams/detail/png/uc-31-sq.png){#fig:uc31-sq}

### Nhóm G5: bảo trì, mã QR và ra vào

Nhóm này dùng mã QR cho hai mục đích: xác định thiết bị khi bảo trì và cấp quyền ra vào cho khách. Việc kiểm tra và trừ lượt đều diễn ra ở máy chủ.

#### UC-32: Quản lý thiết bị chung và lập kế hoạch bảo trì

![Sơ đồ tuần tự UC-32 quản lý thiết bị chung và lập kế hoạch bảo trì](../../diagrams/detail/png/uc-32-sq.png){#fig:uc32-sq}

#### UC-33: Thực hiện bảo trì: quét QR thiết bị, checklist, ảnh

![Sơ đồ tuần tự UC-33 thực hiện bảo trì: quét qr thiết bị, checklist, ảnh](../../diagrams/detail/png/uc-33-sq.png){#fig:uc33-sq}

#### UC-34: Xác nhận kết quả và theo dõi quá hạn bảo trì

![Sơ đồ tuần tự UC-34 xác nhận kết quả và theo dõi quá hạn bảo trì](../../diagrams/detail/png/uc-34-sq.png){#fig:uc34-sq}

#### UC-35: Tạo / thu hồi QR khách, shipper

![Sơ đồ tuần tự UC-35 tạo / thu hồi qr khách, shipper](../../diagrams/detail/png/uc-35-sq.png){#fig:uc35-sq}

#### UC-36: Yêu cầu và duyệt chuyển đồ / thi công

![Sơ đồ tuần tự UC-36 yêu cầu và duyệt chuyển đồ / thi công](../../diagrams/detail/png/uc-36-sq.png){#fig:uc36-sq}

#### UC-37: Quét và xác nhận tại chốt, nhập bù

Sơ đồ tuần tự của use case này đã được trình bày ở [@fig:uc37-sq].

### Nhóm G6: thông báo và đặt tiện ích

Thông báo được phát theo phạm vi tòa hoặc căn, kèm kênh đẩy tùy chọn trên trình duyệt. Đặt tiện ích kiểm tra trùng khung giờ ở cơ sở dữ liệu.

#### UC-38: Soạn, duyệt, phát thông báo theo phạm vi

![Sơ đồ tuần tự UC-38 soạn, duyệt, phát thông báo theo phạm vi](../../diagrams/detail/png/uc-38-sq.png){#fig:uc38-sq}

#### UC-39: Nhận, đọc thông báo; theo dõi chưa đọc

![Sơ đồ tuần tự UC-39 nhận, đọc thông báo; theo dõi chưa đọc](../../diagrams/detail/png/uc-39-sq.png){#fig:uc39-sq}

#### UC-40: Quản lý danh mục tiện ích và đóng bảo trì

![Sơ đồ tuần tự UC-40 quản lý danh mục tiện ích và đóng bảo trì](../../diagrams/detail/png/uc-40-sq.png){#fig:uc40-sq}

#### UC-41: Đặt / hủy tiện ích

Sơ đồ tuần tự của use case này đã được trình bày ở [@fig:uc41-sq].

#### UC-42: Duyệt lượt đặt (tiện ích cấu hình cần duyệt)

![Sơ đồ tuần tự UC-42 duyệt lượt đặt (tiện ích cấu hình cần duyệt)](../../diagrams/detail/png/uc-42-sq.png){#fig:uc42-sq}

#### Thông báo đẩy trên trình duyệt

Thông báo đẩy là kênh tùy chọn: cư dân đăng ký trên thiết bị, máy chủ gửi nội dung chung không chứa dữ liệu cá nhân, và người dùng có thể hủy đăng ký bất cứ lúc nào.

![Trình tự đăng ký và gửi thông báo đẩy](../../diagrams/detail/png/fn-webpush-sq.png){#fig:webpush-sq}

### Nhóm G7: AI và nhận dạng ảnh

Mọi lời gọi AI đi qua cổng AI, nơi kiểm tra công tắc ngắt và ghi nhật ký trước khi chuyển tới mô hình chạy cục bộ. Khi AI tắt hoặc lỗi, luồng quay về thao tác thủ công.

#### UC-43: Nhận gợi ý phân loại phản ánh (A1)

![Sơ đồ tuần tự UC-43 nhận gợi ý phân loại phản ánh (a1)](../../diagrams/detail/png/uc-43-sq.png){#fig:uc43-sq}

#### UC-44: Hỏi đáp nội quy có trích dẫn (A2)

![Sơ đồ tuần tự UC-44 hỏi đáp nội quy có trích dẫn (a2)](../../diagrams/detail/png/uc-44-sq.png){#fig:uc44-sq}

![Trình tự tra cứu câu hỏi thường gặp trước khi gọi mô hình hỏi đáp](../../diagrams/detail/png/fn-faq-sq.png){#fig:faq-sq}

#### UC-45: Quản lý tài liệu nội quy/FAQ

![Sơ đồ tuần tự UC-45 quản lý tài liệu nội quy/faq](../../diagrams/detail/png/uc-45-sq.png){#fig:uc45-sq}

#### UC-46: Xem và đóng cờ bất thường chỉ số nước (A3)

![Sơ đồ tuần tự UC-46 xem và đóng cờ bất thường chỉ số nước (a3)](../../diagrams/detail/png/uc-46-sq.png){#fig:uc46-sq}

#### UC-47: Đọc chỉ số từ ảnh bằng OCR, người xác nhận (A4)

![Sơ đồ tuần tự UC-47 đọc chỉ số từ ảnh bằng ocr, người xác nhận (a4)](../../diagrams/detail/png/uc-47-sq.png){#fig:uc47-sq}

#### Công tắc ngắt AI

Công tắc ngắt áp dụng chung cho mọi chức năng AI. Khi được bật, cổng AI từ chối lời gọi mới và giao diện chuyển sang thao tác thủ công.

![Trình tự bật và tắt công tắc ngắt AI](../../diagrams/detail/png/fn-killswitch-sq.png){#fig:killswitch-sq}

### Nhóm G8: nhật ký và báo cáo

Nhật ký và báo cáo chỉ đọc dữ liệu, có lọc theo phạm vi của người xem. Việc xuất báo cáo và dọn dữ liệu hết hạn lưu giữ chạy qua hàng đợi việc nền.

#### UC-49: Xem nhật ký thao tác

![Sơ đồ tuần tự UC-49 xem nhật ký thao tác](../../diagrams/detail/png/uc-49-sq.png){#fig:uc49-sq}

#### UC-50: Xem và xuất báo cáo, quản lý retention

![Sơ đồ tuần tự UC-50 xem và xuất báo cáo, quản lý retention (xem và xuất báo cáo)](../../diagrams/detail/png/uc-50-sq-baocao.png){#fig:uc50-sq}

![Sơ đồ tuần tự UC-50: dọn dữ liệu hết hạn lưu giữ](../../diagrams/detail/png/uc-50-sq-retention.png){#fig:uc50-sq-retention}

### Sơ đồ trạng thái

Một số đối tượng có vòng đời nhiều bước, nên nhóm vẽ thêm sơ đồ trạng thái để xác định các chuyển trạng thái hợp lệ. Máy chủ từ chối mọi chuyển trạng thái không có trên sơ đồ. Sơ đồ trạng thái của yêu cầu chuyển đồ đã trình bày ở [@fig:stmove].

![Trạng thái lượt đặt tiện ích](../../diagrams/detail/png/st-amenity-booking.png){#fig:stamenity}

![Trạng thái cờ bất thường chỉ số nước](../../diagrams/detail/png/st-anomaly-flag.png){#fig:stanomaly}

![Trạng thái phiên bản tài liệu nội quy dùng cho hỏi đáp](../../diagrams/detail/png/st-kb-version.png){#fig:stkb}

![Trạng thái đăng ký nhận thông báo đẩy](../../diagrams/detail/png/st-push-subscription.png){#fig:stpushsub}

![Trạng thái một thông báo đẩy](../../diagrams/detail/png/st-push-message.png){#fig:stpushmsg}

<!-- @include ch4-trang-thai.md -->
