Các sơ đồ trên mô tả đối tượng phụ trợ. Mười bốn đối tượng nghiệp vụ chính có vòng đời được vẽ ở mức phân tích trong các hình tiếp theo; mỗi chuyển trạng thái ghi sự kiện và điều kiện canh trong ngoặc vuông.

Quan hệ cư trú ([@fig:sd-01]) bắt đầu ở trạng thái chờ duyệt và chỉ có hiệu lực khi một người khác người lập duyệt. Quan hệ không bị xóa mà kết thúc bằng ngày kết thúc, nhờ vậy lịch sử cư trú được giữ nguyên.

![Sơ đồ trạng thái quan hệ cư trú](../figures/models/png/sd-01.png){#fig:sd-01}

Chỉ số nước kỳ ([@fig:sd-02]) có hai lối vào: nhập số kèm ảnh hoặc thiếu chỉ số khi chốt kỳ. Chỉ số bất thường phải qua bước kiểm tra trước khi khóa. Sau khi khóa, bản gốc không đổi; mọi đính chính là bản ghi thêm và được duyệt riêng.

![Sơ đồ trạng thái chỉ số nước kỳ](../figures/models/png/sd-02.png){#fig:sd-02}

Thông báo phí ([@fig:sd-03]) được trình và duyệt theo lô của một kỳ và một tòa. Bước duyệt của ban quản trị chỉ xuất hiện khi tham số tương ứng được bật. Thông báo đã phát hành chỉ có thể được thu đủ hoặc bị thay thế khi chưa có tiền thu.

![Sơ đồ trạng thái thông báo phí](../figures/models/png/sd-03.png){#fig:sd-03}

Giao dịch thu ([@fig:sd-04]) được ghi ngay khi xác định được căn và khoản; nếu chưa xác định được thì nằm ở trạng thái chưa định danh chờ gán. Giao dịch đã ghi chỉ có thể bị đảo, có lý do và được duyệt. Đề nghị điều chỉnh ([@fig:sd-05]) đi qua một hoặc hai cấp duyệt rồi mới được thực hiện.

![Sơ đồ trạng thái giao dịch thu](../figures/models/png/sd-04.png){#fig:sd-04}

![Sơ đồ trạng thái đề nghị điều chỉnh](../figures/models/png/sd-05.png){#fig:sd-05}

Xe và thẻ ([@fig:sd-06]) chỉ được duyệt khi quan hệ cư trú còn hiệu lực. Thẻ có thể bị khóa rồi mở lại, còn báo mất và ngừng là trạng thái kết thúc.

![Sơ đồ trạng thái xe và thẻ](../figures/models/png/sd-06.png){#fig:sd-06}

Phản ánh ([@fig:sd-07]) đi từ mới, tiếp nhận, phân công đến xử lý, có nhánh chờ vật tư. Sau khi xử lý xong, phản ánh chờ cư dân xác nhận; quá hạn không phản hồi thì tự đóng, còn trong thời hạn mở lại cư dân có thể mở lại. Phiếu việc ([@fig:sd-08]) chỉ chuyển sang đang làm khi kỹ thuật viên quét đúng mã QR thiết bị, đúng người và đúng ca. Công việc bảo trì theo lịch ([@fig:sd-09]) chuyển sang quá hạn nếu chưa hoàn thành đúng hạn.

![Sơ đồ trạng thái phản ánh](../figures/models/png/sd-07.png){#fig:sd-07}

![Sơ đồ trạng thái phiếu việc](../figures/models/png/sd-08.png){#fig:sd-08}

![Sơ đồ trạng thái công việc bảo trì theo lịch](../figures/models/png/sd-09.png){#fig:sd-09}

Mã QR cho phép vào ([@fig:sd-10]) có hiệu lực ngay với khách và người giao hàng, còn với chuyển đồ và thi công thì phải chờ duyệt. Mã kết thúc khi dùng hết lượt, hết hạn hoặc bị thu hồi. Lượt đặt tiện ích ([@fig:sd-11]) được xác nhận tự động hoặc qua duyệt tùy loại tiện ích.

![Sơ đồ trạng thái mã QR cho phép vào](../figures/models/png/sd-10.png){#fig:sd-10}

![Sơ đồ trạng thái lượt đặt tiện ích ở mức phân tích](../figures/models/png/sd-11.png){#fig:sd-11}

Thông báo ([@fig:sd-12]) có thể cần duyệt trước khi phát hành, sau đó được gửi tới từng người nhận; bản gửi lỗi được thử lại. Kỳ thanh toán ([@fig:sd-13]) đi qua ba mốc khóa chỉ số, phát hành và đóng sổ; nợ chưa thu không chặn việc đóng sổ.

![Sơ đồ trạng thái thông báo và bản gửi theo người nhận](../figures/models/png/sd-12.png){#fig:sd-12}

![Sơ đồ trạng thái kỳ thanh toán](../figures/models/png/sd-13.png){#fig:sd-13}

Sự cố khẩn ([@fig:sd-14]) được ghi nhận bởi bảo vệ, kỹ thuật, hành chính hoặc ban quản lý. Việc hạ mức sự cố phải do ban quản lý quyết định, và chỉ trưởng hoặc phó ban quản lý được đóng hồ sơ sau khi đã xác nhận phục hồi.

![Sơ đồ trạng thái sự cố khẩn](../figures/models/png/sd-14.png){#fig:sd-14}
