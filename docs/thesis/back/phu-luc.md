<!--
Phụ lục của khóa luận. Mỗi `##` là một phụ lục, script dựng gắn chữ A, B, C. Bộ sơ đồ chi tiết do script thêm sau phụ lục cuối.
Nguồn: đặc tả yêu cầu (docs/requirements/srs-v0.1.md, mục 4), bộ test case (docs/testing/test-cases-v0.1.md),
bản kết quả khảo sát ban quản lý, package.json, compose.yaml, ops/deploy/README.md.
-->

# Phụ lục

## Danh sách yêu cầu chức năng

Phụ lục này liệt kê đầy đủ 151 yêu cầu chức năng của đặc tả, bổ sung cho phần trình bày theo nhóm ở Chương 3. Mức ưu tiên «Phải» là yêu cầu bắt buộc và «Nên» là yêu cầu cần có nếu đủ điều kiện. Trong phạm vi thực hiện có 103 yêu cầu mức «Phải» và 44 yêu cầu mức «Nên». Bốn yêu cầu mô phỏng thiết bị được ghi là ngoài phạm vi. Nội dung mỗi dòng đã được rút gọn, còn tiêu chí chấp nhận đầy đủ nằm trong tài liệu đặc tả của đề tài.

### Cư dân, căn hộ, xe và thẻ (16 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 1 | FR-RES-01 | Quản lý dự án, tòa, tầng, căn hộ; căn có diện tích, loại diện tích và tình trạng sử dụng | Phải |
| 2 | FR-RES-02 | Tạo quan hệ cư trú (chủ sở hữu, người thuê, người ở cùng) có ngày bắt đầu, ở trạng thái chờ duyệt | Phải |
| 3 | FR-RES-03 | Duyệt hoặc từ chối quan hệ cư trú, từ chối phải có lý do; trưởng/phó ban quản lý duyệt, người lập khác người duyệt | Phải |
| 4 | FR-RES-04 | Kết thúc quan hệ bằng ngày kết thúc, giữ lịch sử, liên kết hồ sơ mới khi đổi chủ hoặc người thuê; không xóa | Phải |
| 5 | FR-RES-05 | Khi quan hệ kết thúc, tự thu hồi quyền, mã QR, xe/thẻ, lượt đặt tiện ích tương lai và yêu cầu đang chờ gắn với quan hệ | Phải |
| 6 | FR-RES-06 | Một căn có nhiều quan hệ, một người có nhiều căn; đồng sở hữu cần ghi chú, chồng chủ sở hữu khác bị chặn | Phải |
| 7 | FR-RES-07 | Công nợ gắn với căn hộ, không gắn cá nhân; đổi quan hệ không làm đổi lịch sử nợ | Phải |
| 8 | FR-RES-08 | Nhắc rà soát danh sách cư dân định kỳ (mặc định 3 tháng) và khi có thay đổi | Nên |
| 9 | FR-RES-09 | Ghi trạng thái hướng dẫn, xác nhận tạm trú trong phạm vi ban quản lý; không thay thế đăng ký với cơ quan nhà nước | Nên |
| 10 | FR-RES-10 | Cho phép ngày kết thúc hồi tố có lý do; thông báo phí đã phát hành được xử lý bằng điều chỉnh | Phải |
| 11 | FR-RES-11 | Đăng ký xe/thẻ theo căn và chủ xe có quan hệ hiệu lực, có ngày hiệu lực và bước duyệt | Phải |
| 12 | FR-RES-12 | Quản lý trạng thái thẻ (cấp, khóa, mất, hết hiệu lực) trên bản ghi; cấp lại tạo bản ghi liên kết thẻ cũ | Phải |
| 13 | FR-RES-13 | Cung cấp số xe theo loại đang hiệu lực tại ngày chốt kỳ để tính phí gửi xe | Phải |
| 14 | FR-RES-14 | Cảnh báo biển số trùng; giới hạn số xe mỗi căn theo cấu hình, chỉ cảnh báo | Nên |
| 15 | FR-RES-15 | Bảo vệ tra cứu xe/thẻ ở chế độ chỉ đọc | Nên |
| 16 | FR-RES-16 | Sau khi hết quan hệ, người dùng chỉ đọc được bản ghi đã xác minh gắn với chính mình, giới hạn trường, tệp và thời hạn | Phải |

### Tài khoản và phân quyền (7 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 17 | FR-AUTH-01 | Tài khoản ứng dụng tách khỏi hồ sơ cá nhân và quan hệ cư trú | Phải |
| 18 | FR-AUTH-02 | Phân quyền theo vai trò, phạm vi tòa hoặc căn và quan hệ cư trú hiệu lực | Phải |
| 19 | FR-AUTH-03 | Cư dân chỉ thấy dữ liệu căn của mình theo quan hệ hiệu lực | Phải |
| 20 | FR-AUTH-04 | Tách người lập và người duyệt trên cùng đối tượng, mặc định bật | Phải |
| 21 | FR-AUTH-05 | Ban quản trị chỉ xem tổng hợp và thực hiện bước duyệt đã bật, không sửa dữ liệu vận hành | Phải |
| 22 | FR-AUTH-06 | Hiển thị thông tin cá nhân theo vai trò; tệp xuất không chứa thông tin cá nhân thừa | Phải |
| 23 | FR-AUTH-07 | Quản trị hệ thống tạo tài khoản, gán vai trò và phạm vi; mọi thay đổi vai trò được ghi nhật ký | Phải |

### Cấu hình (2 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 24 | FR-CFG-01 | Tham số nghiệp vụ là cấu hình có ngày hiệu lực; nhóm tiền, thời hạn và quyền cư dân phải được duyệt | Phải |
| 25 | FR-CFG-02 | Đổi cấu hình qua đề nghị có người duyệt và căn cứ, ghi giá trị trước và sau; không áp dụng hồi tố | Phải |

### Biểu phí và thông báo phí (11 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 26 | FR-FEE-01 | Danh mục loại phí: quản lý vận hành, gửi xe, nước, khoản thủ công và khoản theo nghị quyết; điện căn hộ mặc định tắt | Phải |
| 27 | FR-FEE-02 | Tính phí quản lý theo diện tích nhân đơn giá cấu hình | Phải |
| 28 | FR-FEE-03 | Tính phí gửi xe theo số lượng nhân đơn giá từng loại | Phải |
| 29 | FR-FEE-04 | Tính tiền nước theo mức tiêu thụ và bậc giá cấu hình; căn trống vẫn chịu phí cố định | Phải |
| 30 | FR-FEE-05 | Ghi khoản thủ công vào kỳ, có lý do và người ghi | Phải |
| 31 | FR-FEE-06 | Lập dự thảo thông báo phí hàng loạt theo kỳ, cho sửa trước khi phát hành | Phải |
| 32 | FR-FEE-07 | Duyệt theo lô kỳ và tòa: kế toán hoặc thủ quỹ lập, trưởng/phó ban quản lý duyệt, ban quản trị duyệt tiếp nếu bật | Phải |
| 33 | FR-FEE-08 | Phát hành khóa nội dung, tạo khoản phải thu có hạn và gửi thông báo; không sửa chứng từ gốc | Phải |
| 34 | FR-FEE-09 | Xử lý căn thiếu chỉ số theo cấu hình; lượng tiêu thụ bổ sung được chia cho các kỳ theo số ngày | Phải |
| 35 | FR-FEE-10 | Làm tròn, thuế, miễn giảm, phí trễ hạn là tham số cấu hình; mặc định làm tròn đồng, không tự tính phí trễ | Nên |
| 36 | FR-FEE-11 | Thông báo phí ghi rõ không phải hóa đơn thuế hay biên nhận | Nên |

### Chỉ số nước (9 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 37 | FR-MTR-01 | Nhập chỉ số kỳ kèm ảnh bắt buộc và ghi nguồn dữ liệu | Phải |
| 38 | FR-MTR-02 | Tính tiêu thụ từ hai chỉ số liên tiếp; chặn chỉ số giảm | Phải |
| 39 | FR-MTR-03 | Xử lý thay hoặc quay vòng đồng hồ có lý do, được trưởng/phó ban quản lý duyệt | Phải |
| 40 | FR-MTR-04 | Kỹ thuật kiểm tra lần hai, người ghi khác người kiểm khi bật tách quyền | Phải |
| 41 | FR-MTR-05 | Phân biệt đồng hồ tổng và đồng hồ căn hộ | Nên |
| 42 | FR-MTR-06 | Căn chưa có chỉ số được đánh dấu thiếu, không tự tính bằng không | Phải |
| 43 | FR-MTR-07 | Khóa chỉ số kỳ có duyệt; sau khóa chỉ sửa bằng bản đính chính chỉ thêm được duyệt | Phải |
| 44 | FR-MTR-08 | Nhập chỉ số bổ sung tại ngày chuyển nhà giữa kỳ | Nên |
| 45 | FR-MTR-09 | Đính chính hoặc chỉ số bổ sung sinh khoản chênh lệch cho toàn bộ khoảng tiêu thụ bị ảnh hưởng, mỗi lần một dòng | Phải |

### Thu tiền, công nợ và điều chỉnh (23 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 46 | FR-PAY-01 | Ghi nhận thu thủ công (tiền mặt, chuyển khoản, QR ngân hàng) kèm chứng từ hoặc tham chiếu | Phải |
| 47 | FR-PAY-02 | Gạch nợ từng phần theo thứ tự cấu hình, nợ cũ nhất trước | Phải |
| 48 | FR-PAY-03 | Tiền đóng dư thành dư có và tự bù kỳ sau; hoàn trả cần đề nghị và duyệt | Phải |
| 49 | FR-PAY-04 | Giao dịch chưa định danh vào hàng chờ, chỉ gạch nợ khi gán bằng chứng | Phải |
| 50 | FR-PAY-05 | Giao dịch đã ghi không sửa, không xóa; sai thì đảo hoặc điều chỉnh | Phải |
| 51 | FR-PAY-06 | Cảnh báo giao dịch trùng | Nên |
| 52 | FR-PAY-07 | Nhập sao kê từ tệp để đối chiếu; bộ nối thanh toán có chế độ giả lập, thử nghiệm và thật | Nên |
| 53 | FR-PAY-08 | Phát biên nhận cho mỗi giao dịch | Nên |
| 54 | FR-PAY-09 | Nhắc nợ theo lịch cấu hình; hệ thống không tự cắt dịch vụ | Phải |
| 55 | FR-PAY-10 | Báo cáo tuổi nợ theo kỳ, tòa và căn | Phải |
| 56 | FR-PAY-11 | Đề nghị điều chỉnh kèm lý do và chứng cứ | Phải |
| 57 | FR-PAY-12 | Thông báo chưa có thu thì hủy và phát hành thay thế; đã có thu thì dùng bút toán điều chỉnh | Phải |
| 58 | FR-PAY-13 | Trưởng/phó ban quản lý duyệt điều chỉnh, ban quản trị duyệt tiếp nếu bật; người đề nghị không tự duyệt | Phải |
| 59 | FR-PAY-14 | Sau đóng sổ, điều chỉnh ghi vào kỳ mở sớm nhất và tham chiếu kỳ gốc | Phải |
| 60 | FR-PAY-15 | Ghi nhầm căn thì đảo và ghi lại đúng căn, có lý do | Phải |
| 61 | FR-PAY-16 | Thông báo cư dân về điều chỉnh, liên kết với bản cũ | Nên |
| 62 | FR-PAY-17 | Công nợ âm sau điều chỉnh chuyển thành dư có | Nên |
| 63 | FR-PAY-18 | Trưởng/phó ban quản lý đóng sổ tài chính kỳ sau khi qua danh sách kiểm; nợ chưa thu không chặn đóng sổ | Phải |
| 64 | FR-PAY-19 | Cư dân tạo mã VietQR cho kỳ còn nợ của căn mình, mã chuyển khoản duy nhất và có hạn | Nên |
| 65 | FR-PAY-20 | Nhận thông báo tự động từ nhà cung cấp thanh toán có xác thực, chỉ nhận tiền vào đúng tài khoản cấu hình | Nên |
| 66 | FR-PAY-21 | Giao dịch khớp mã, số tiền, hạn và nợ thì tự ghi thu, phát biên nhận và ghi nhật ký | Nên |
| 67 | FR-PAY-22 | Giao dịch không khớp vào hàng ngoại lệ để kế toán hoặc thủ quỹ xử lý một lần, có lý do | Nên |
| 68 | FR-PAY-23 | Chỉ quản trị hệ thống bật hoặc tắt chế độ tiền thật; mỗi yêu cầu có trần số tiền | Nên |

### Phản ánh và sửa chữa (10 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 69 | FR-TKT-01 | Cư dân tạo phản ánh có mô tả, vị trí, ảnh, mức khẩn; hành chính nhập hộ khi báo qua điện thoại | Phải |
| 70 | FR-TKT-02 | Phân loại phạm vi xử lý: nội bộ, bảo hành, khu vực công cộng hoặc ngoài trách nhiệm | Phải |
| 71 | FR-TKT-03 | Phân công và tạo lệnh việc cho kỹ thuật; ban quản lý cập nhật hộ nhà thầu | Phải |
| 72 | FR-TKT-04 | Vòng đời phản ánh có trạng thái chờ vật tư và mở lại trong hạn (mặc định 7 ngày) | Phải |
| 73 | FR-TKT-05 | Hạn xử lý theo mức ưu tiên và cảnh báo quá hạn | Phải |
| 74 | FR-TKT-06 | Ảnh trước và sau, cư dân xác nhận; quá hạn phản hồi (mặc định 3 ngày) tự đóng và mở lại được | Phải |
| 75 | FR-TKT-07 | Ban quản lý kiểm tra sơ bộ trước khi bàn giao lại | Nên |
| 76 | FR-TKT-08 | Gắn phản ánh trùng vào phản ánh gốc, đóng cùng nhau và thông báo | Nên |
| 77 | FR-TKT-09 | Chỉ ghi phạm vi xử lý, không tự quyết chi phí | Nên |
| 78 | FR-TKT-10 | Báo cáo phản ánh theo tuần, tháng | Nên |

### Sự cố khẩn (5 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 79 | FR-EMG-01 | Sự cố khẩn đi luồng riêng, không phụ thuộc AI, có người phụ trách ngay khi tạo | Phải |
| 80 | FR-EMG-02 | Ghi diễn biến sự cố; chỉ trưởng/phó ban quản lý đóng khi đã có xác nhận phục hồi và bằng chứng cần thiết | Phải |
| 81 | FR-EMG-03 | Nhập bù khi mất mạng và đánh dấu nhập bù | Nên |
| 82 | FR-EMG-04 | Hiển thị rõ điện thoại trực là kênh khẩn chính ngoài hệ thống | Nên |
| 83 | FR-EMG-05 | Liên kết nhiều phản ánh vào một sự cố; hạ mức do trưởng/phó ban quản lý quyết định, có lý do | Phải |

### Tài sản và bảo trì (9 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 84 | FR-MNT-01 | Danh mục tài sản, thiết bị chung theo tòa và khu vực | Phải |
| 85 | FR-MNT-02 | Chu kỳ và danh mục kiểm tra thiết bị là cấu hình | Phải |
| 86 | FR-MNT-03 | Sinh công việc đến hạn và giao kỹ thuật theo ca | Phải |
| 87 | FR-MNT-04 | Danh mục kiểm tra có mục ảnh bắt buộc | Phải |
| 88 | FR-MNT-05 | Ban quản lý xác nhận kết quả, ghi sự cố và xuất văn bản | Phải |
| 89 | FR-MNT-06 | Lập kế hoạch bảo trì; ban quản trị duyệt tiếp nếu bật | Phải |
| 90 | FR-MNT-07 | Cảnh báo công việc quá hạn và báo cáo tỷ lệ | Nên |
| 91 | FR-MNT-08 | Lỗi phát hiện khi kiểm tra sinh phản ánh liên kết | Nên |
| 92 | FR-MNT-09 | Ban quản lý nhập kết quả của nhà thầu kèm biên bản hoặc ảnh | Nên |

### Mã QR thiết bị và ra vào (12 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 93 | FR-QR-01 | Sinh và quản lý mã QR thiết bị, mã chứa định danh ngẫu nhiên tra cứu ở máy chủ | Phải |
| 94 | FR-QR-02 | Quét mã thiết bị chỉ mở việc khi đúng người, đúng thiết bị, đúng ca; sai thì từ chối và ghi lại | Phải |
| 95 | FR-QR-03 | Mã hỏng thì nhập mã thiết bị bằng tay kèm ảnh, ban quản lý xác nhận | Nên |
| 96 | FR-QR-04 | Cư dân tạo mã khách hoặc người giao hàng có hạn, số lượt, cổng và giới hạn số mã mỗi căn | Phải |
| 97 | FR-QR-05 | Yêu cầu chuyển đồ, thi công được ban quản lý duyệt trước khi cấp mã | Phải |
| 98 | FR-QR-06 | Thu hồi mã có hiệu lực ngay | Phải |
| 99 | FR-QR-07 | Chốt bảo vệ kiểm tra hạn, lượt, cổng, trạng thái thu hồi; trừ lượt bằng giao dịch nguyên tử | Phải |
| 100 | FR-QR-08 | Chiều vào tính lượt, chiều ra chỉ ghi nhận | Phải |
| 101 | FR-QR-09 | Màn hình bảo vệ quét, xác nhận hoặc từ chối có lý do; không điều khiển thiết bị đóng mở | Phải |
| 102 | FR-QR-10 | Nhập bù khi mất mạng tại chốt | Nên |
| 103 | FR-QR-11 | Nhật ký ra vào, bảo vệ dữ liệu khách, thời hạn lưu theo cấu hình (mặc định 12 tháng) | Phải |
| 104 | FR-QR-12 | Giảm rủi ro chụp lại mã bằng hạn ngắn, số lượt, thu hồi và nêu rủi ro trong khóa luận | Nên |

### Thông báo (8 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 105 | FR-NTF-01 | Soạn thông báo theo phạm vi dự án, tòa, tầng hoặc căn | Phải |
| 106 | FR-NTF-02 | Thông báo chung cần trưởng/phó ban quản lý duyệt; thông báo khẩn phát ngay | Phải |
| 107 | FR-NTF-03 | Lưu trạng thái gửi, nhận, đọc cho từng người nhận | Phải |
| 108 | FR-NTF-04 | Thông tin nợ và cá nhân chỉ gửi người có quan hệ hiệu lực | Phải |
| 109 | FR-NTF-05 | Kênh trong ứng dụng và một kênh ngoài mô phỏng; gửi lỗi được ghi nhận và thử lại | Phải |
| 110 | FR-NTF-06 | Theo dõi chưa đọc, nhắc lại, ghi nhận đã dán thông báo giấy | Nên |
| 111 | FR-NTF-07 | Thông báo có tệp đính kèm, ngày hiệu lực, hết hạn và lịch sử | Nên |
| 112 | FR-NTF-08 | Thu hồi hoặc đính chính thông báo gửi nhầm | Nên |

### Đặt tiện ích (9 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 113 | FR-AMN-01 | Danh mục tiện ích cấu hình giờ mở, sức chứa, chế độ đặt và nội quy có ngày hiệu lực | Phải |
| 114 | FR-AMN-02 | Đặt chỗ kiểm tra chỗ trống, sức chứa, hạn mức, thời gian đệm, giờ mở và quan hệ hiệu lực | Phải |
| 115 | FR-AMN-03 | Tự xác nhận lượt đặt; chỉ duyệt tay khi cấu hình yêu cầu | Phải |
| 116 | FR-AMN-04 | Máy chủ chống chồng lịch | Phải |
| 117 | FR-AMN-05 | Hủy hoặc đổi trước hạn (mặc định 2 giờ) được trả hạn mức; vắng mặt nhiều lần chỉ bị nhắc | Nên |
| 118 | FR-AMN-06 | Không thu phí, cọc, phạt hủy; nợ phí không chặn đặt chỗ | Phải |
| 119 | FR-AMN-07 | Ghi số khách đi cùng trong giới hạn sức chứa | Nên |
| 120 | FR-AMN-08 | Tiện ích đóng hoặc quan hệ kết thúc thì hủy lượt tương lai, thông báo và trả hạn mức | Nên |
| 121 | FR-AMN-09 | Không cấp quyền mở cửa hay thiết bị tại tiện ích | Nên |

### Nhật ký và báo cáo (7 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 122 | FR-AUD-01 | Nhật ký bất biến ghi người, thời điểm, hành động, đối tượng, giá trị trước, sau và lý do | Phải |
| 123 | FR-AUD-02 | Ghi nhật ký cho thay đổi cư dân, phí, thu tiền, phản ánh, duyệt, cấu hình, quét mã, đặt tiện ích và AI | Phải |
| 124 | FR-AUD-03 | Báo cáo công nợ, phản ánh quá hạn, chỉ số bất thường, bảo trì quá hạn, thất thoát nước, lượt quét | Phải |
| 125 | FR-AUD-04 | Quyền xem báo cáo theo vai trò; ban quản trị chỉ xem tổng hợp | Phải |
| 126 | FR-AUD-05 | Xuất báo cáo ra tệp đọc được bằng bảng tính | Nên |
| 127 | FR-AUD-06 | Thời hạn lưu theo cấu hình; nhật ký và chứng từ tài chính giữ toàn bộ, nhật ký quét và ảnh đồng hồ 12 tháng | Nên |
| 128 | FR-AUD-07 | Sai sót trong nhật ký được sửa bằng bản ghi đính chính | Nên |

### Chức năng trí tuệ nhân tạo (16 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 129 | FR-AI-01 | Gợi ý nhóm sự cố, mức ưu tiên, đội xử lý kèm độ tin cậy; người điều phối quyết định | Phải |
| 130 | FR-AI-02 | Luôn có bộ phân loại theo từ khóa; hệ thống chạy được khi AI tắt hoặc lỗi | Phải |
| 131 | FR-AI-03 | Sự cố khẩn không qua AI; dấu hiệu khẩn ở phản ánh thường chỉ sinh cảnh báo | Phải |
| 132 | FR-AI-04 | Không gửi thông tin cá nhân hoặc ảnh cư dân ra dịch vụ ngoài | Phải |
| 133 | FR-AI-05 | Dưới ngưỡng tin cậy thì không đưa gợi ý | Nên |
| 134 | FR-AI-06 | Lưu gợi ý, độ tin cậy, phiên bản mô hình và quyết định của người | Phải |
| 135 | FR-AI-07 | Hỏi đáp chỉ truy xuất tài liệu đã duyệt, còn hiệu lực và đúng quyền xem | Phải |
| 136 | FR-AI-08 | Câu trả lời kèm trích dẫn; thiếu căn cứ thì từ chối và chuyển người | Phải |
| 137 | FR-AI-09 | Không trả lời dữ liệu cá nhân hoặc công nợ của căn khác | Phải |
| 138 | FR-AI-10 | Quản lý tài liệu hỏi đáp có chủ nội dung, hiệu lực và bước duyệt | Phải |
| 139 | FR-AI-11 | Không tư vấn pháp lý | Nên |
| 140 | FR-AI-12 | Phát hiện bất thường chỉ số nước bằng quy tắc cứng và thống kê; thiếu lịch sử thì không tính | Phải |
| 141 | FR-AI-13 | Gắn cờ cần kiểm tra; kỹ thuật đóng cờ kèm kết luận | Phải |
| 142 | FR-AI-14 | Đối chiếu đồng hồ tổng với tổng các nhánh, báo cáo tỷ lệ thất thoát | Nên |
| 143 | FR-AI-15 | Ngưỡng phát hiện bất thường là cấu hình | Nên |
| 144 | FR-AI-16 | Công tắc ngắt AI toàn cục do quản trị hệ thống hoặc trưởng/phó ban quản lý bật; chỉ quản trị hệ thống tắt, có lý do và nhật ký | Phải |

### Đọc chỉ số từ ảnh (3 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 145 | FR-OCR-01 | Đọc số từ ảnh đồng hồ, người xác nhận trước khi lưu | Phải |
| 146 | FR-OCR-02 | Không lưu số chưa xác nhận; luôn nhập tay được | Phải |
| 147 | FR-OCR-03 | Chỉ bật khi có bộ ảnh được phép sử dụng và đã kiểm kê giấy phép | Phải |

### Mô phỏng thiết bị (ngoài phạm vi) (4 yêu cầu)

| STT | Mã | Yêu cầu | Ưu tiên |
|---|---|---|---|
| 148 | FR-SIM-01 | Bộ mô phỏng phát sự kiện lặp, trễ, mất kết nối | Ngoài phạm vi |
| 149 | FR-SIM-02 | Chống tạo trùng theo định danh sự kiện | Ngoài phạm vi |
| 150 | FR-SIM-03 | Dữ liệu mô phỏng được gắn nhãn nguồn | Ngoài phạm vi |
| 151 | FR-SIM-04 | Thiết bị im lặng được hiển thị là không rõ trạng thái | Ngoài phạm vi |

## Bộ test case đầy đủ

Bộ test case gồm 212 ca, trong đó 30 ca tiêu biểu được trình bày chi tiết ở Chương 7. Trạng thái «Đạt» của ca tự động nghĩa là kiểm thử tương ứng thành công trong lượt tích hợp liên tục trên nhánh chính ngày 05/12/2026; đây chưa phải nghiệm thu của người dùng. Khi kiểm thử tự động chỉ chứng minh một phần tiêu chí chấp nhận, phần còn lại được tách thành ca mang số từ 101 và để «Chưa chạy». Không ca nào được ghi là không đạt hoặc bị chặn.

### Tổng hợp theo phân hệ

| Phân hệ | Tổng | Đạt | Chưa chạy | Ngoài phạm vi | Tự động | Thủ công |
|---|---|---|---|---|---|---|
| Tài khoản và phân quyền | 10 | 7 | 3 | 0 | 7 | 3 |
| Cư dân, căn hộ, xe và thẻ | 27 | 16 | 11 | 0 | 16 | 11 |
| Cấu hình | 4 | 2 | 2 | 0 | 2 | 2 |
| Chỉ số nước | 12 | 9 | 3 | 0 | 9 | 3 |
| Biểu phí và thông báo phí | 15 | 10 | 5 | 0 | 10 | 5 |
| Thu tiền, công nợ và điều chỉnh | 32 | 23 | 9 | 0 | 23 | 9 |
| Phản ánh và sửa chữa | 18 | 10 | 8 | 0 | 10 | 8 |
| Sự cố khẩn | 6 | 5 | 1 | 0 | 5 | 1 |
| Tài sản và bảo trì | 11 | 9 | 2 | 0 | 9 | 2 |
| Mã QR thiết bị và ra vào | 15 | 11 | 4 | 0 | 11 | 4 |
| Thông báo | 13 | 8 | 5 | 0 | 8 | 5 |
| Đặt tiện ích | 11 | 9 | 2 | 0 | 9 | 2 |
| Nhật ký và báo cáo | 12 | 7 | 5 | 0 | 7 | 5 |
| Chức năng trí tuệ nhân tạo | 19 | 16 | 3 | 0 | 16 | 3 |
| Đọc chỉ số từ ảnh | 3 | 3 | 0 | 0 | 2 | 1 |
| Mô phỏng thiết bị | 4 | 0 | 0 | 4 | 0 | 0 |
| Cộng | 212 | 145 | 63 | 4 | 144 | 64 |

### Tài khoản và phân quyền

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-AUTH-001 | FR-AUTH-01 | Một tài khoản, quan hệ ở hai căn | Truy cập đúng hai căn theo quan hệ hiệu lực | Tự động | Đạt |
| TC-AUTH-002 | FR-AUTH-02 | Ma trận quyền theo vai trò và phạm vi | Thao tác được phép thành công; thao tác khác bị từ chối và ghi nhật ký | Tự động | Đạt |
| TC-AUTH-003 | FR-AUTH-03 | Cư dân truy cập dữ liệu căn khác | Bị từ chối, không lộ bản ghi có tồn tại hay không | Tự động | Đạt |
| TC-AUTH-004 | FR-AUTH-04 | Người lập tự duyệt chứng từ của mình | Bị chặn khi bật tách quyền | Tự động | Đạt |
| TC-AUTH-005 | FR-AUTH-05 | Ban quản trị sửa dữ liệu vận hành | Bị từ chối; bước duyệt đã bật vẫn thực hiện được | Tự động | Đạt |
| TC-AUTH-006 | FR-AUTH-06 | Bảo vệ xem danh sách xe | Chỉ thấy trường cần tra cứu, không thấy công nợ | Tự động | Đạt |
| TC-AUTH-007 | FR-AUTH-07 | Quản trị gán vai trò | Có hiệu lực và ghi nhật ký; người khác không gán được | Tự động | Đạt |
| TC-AUTH-101 | FR-AUTH-01 | Vế còn lại của TC-AUTH-001 | Dữ liệu truy cập được ở cả hai căn của một tài khoản | Thủ công | Chưa chạy |
| TC-AUTH-103 | FR-AUTH-03 | Vế còn lại của TC-AUTH-003 | Phản ánh, đặt chỗ, xe của căn khác đều bị từ chối như không tồn tại | Thủ công | Chưa chạy |
| TC-AUTH-106 | FR-AUTH-06 | Vế còn lại của TC-AUTH-006 | Bảo vệ không thấy công nợ; tệp xuất không chứa thông tin cá nhân thừa | Thủ công | Chưa chạy |

### Cư dân, căn hộ, xe và thẻ

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-RES-001 | FR-RES-01 | Tạo căn hộ trong dự án hai tòa | Căn thuộc đúng tòa, tầng; thiếu loại diện tích thì chặn phát hành phí | Tự động | Đạt |
| TC-RES-002 | FR-RES-02 | Tạo quan hệ cư trú mới | Ở trạng thái chờ duyệt, chưa cấp quyền | Tự động | Đạt |
| TC-RES-003 | FR-RES-03 | Duyệt quan hệ cư trú | Được duyệt thì hiệu lực; người lập tự duyệt hoặc từ chối thiếu lý do bị chặn | Tự động | Đạt |
| TC-RES-004 | FR-RES-04 | Kết thúc quan hệ cư trú | Chuyển sang kết thúc, còn trong lịch sử, không có thao tác xóa | Tự động | Đạt |
| TC-RES-005 | FR-RES-05 | Thu hồi quyền khi quan hệ kết thúc | Mất quyền xem dữ liệu căn, mã QR, xe/thẻ và lượt đặt bị hủy | Tự động | Đạt |
| TC-RES-006 | FR-RES-06 | Thêm chủ sở hữu chồng thời gian | Bị chặn; đồng sở hữu có ghi chú thì được | Tự động | Đạt |
| TC-RES-007 | FR-RES-07 | Đổi người thuê khi căn còn nợ | Nợ vẫn thuộc căn và hiển thị cho quan hệ mới theo quyền | Tự động | Đạt |
| TC-RES-008 | FR-RES-08 | Nhắc rà soát danh sách cư dân | Tạo nhắc cho hành chính; hoàn thành rà soát được ghi nhật ký | Tự động | Đạt |
| TC-RES-009 | FR-RES-09 | Ghi trạng thái tạm trú | Lưu kèm ngày và người ghi, không gọi dịch vụ nhà nước | Tự động | Đạt |
| TC-RES-010 | FR-RES-10 | Kết thúc quan hệ hồi tố | Thông báo phí giữ nguyên, hệ thống đề nghị điều chỉnh | Tự động | Đạt |
| TC-RES-011 | FR-RES-11 | Đăng ký xe | Chờ duyệt; không tự duyệt; người hết quan hệ bị từ chối | Tự động | Đạt |
| TC-RES-012 | FR-RES-12 | Báo mất thẻ và cấp lại | Thẻ cũ ở trạng thái mất, bản cấp lại liên kết thẻ cũ | Tự động | Đạt |
| TC-RES-013 | FR-RES-13 | Số xe tại ngày chốt kỳ | Tính đúng số xe theo loại; xe ngừng áp dụng từ kỳ sau | Tự động | Đạt |
| TC-RES-014 | FR-RES-14 | Đăng ký biển số đã tồn tại | Cảnh báo trùng để hành chính xử lý | Tự động | Đạt |
| TC-RES-015 | FR-RES-15 | Bảo vệ tra cứu xe | Xem được, sửa và xóa bị từ chối | Tự động | Đạt |
| TC-RES-016 | FR-RES-16 | Người đã chuyển đi xem lại dữ liệu | Chỉ thấy bản ghi của mình đã xác minh, không thấy dữ liệu mới của căn | Tự động | Đạt |
| TC-RES-101 | FR-RES-01 | Vế còn lại của TC-RES-001 | Căn thiếu loại diện tích bị chặn khi phát hành phí | Thủ công | Chưa chạy |
| TC-RES-103 | FR-RES-03 | Vế còn lại của TC-RES-003 | Người lập từ chối thiếu lý do bị chặn; ngày hiệu lực đúng | Thủ công | Chưa chạy |
| TC-RES-105 | FR-RES-05 | Vế còn lại của TC-RES-005 | Mọi quyền được thu hồi đồng thời tại đầu ngày kết thúc | Thủ công | Chưa chạy |
| TC-RES-106 | FR-RES-06 | Vế còn lại của TC-RES-006 | Thiếu ghi chú đồng sở hữu thì chuyển trưởng/phó ban quản lý | Thủ công | Chưa chạy |
| TC-RES-107 | FR-RES-07 | Vế còn lại của TC-RES-007 | Quan hệ thuê mới thấy nợ của căn theo quyền | Thủ công | Chưa chạy |
| TC-RES-108 | FR-RES-08 | Vế còn lại của TC-RES-008 | Nhắc khi danh sách thay đổi, chu kỳ cấu hình được, ghi nhật ký hoàn thành | Thủ công | Chưa chạy |
| TC-RES-109 | FR-RES-09 | Vế còn lại của TC-RES-009 | Ban quản lý ghi tạm trú, không gọi dịch vụ nhà nước | Thủ công | Chưa chạy |
| TC-RES-110 | FR-RES-10 | Vế còn lại của TC-RES-010 | Thông báo đã phát hành giữ nguyên và có đề nghị điều chỉnh | Thủ công | Chưa chạy |
| TC-RES-112 | FR-RES-12 | Vế còn lại của TC-RES-012 | Đổi trạng thái thẻ không gọi thiết bị | Thủ công | Chưa chạy |
| TC-RES-113 | FR-RES-13 | Vế còn lại của TC-RES-013 | Phí gửi xe đổi từ kỳ sau khi xe ngừng | Thủ công | Chưa chạy |
| TC-RES-116 | FR-RES-16 | Vế còn lại của TC-RES-016 | Lịch sử cá nhân gồm phản ánh, đặt chỗ, mã QR, thông báo, giao dịch | Thủ công | Chưa chạy |

### Cấu hình

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-CFG-001 | FR-CFG-01 | Đơn giá mới có ngày hiệu lực | Kỳ trước ngày hiệu lực dùng giá cũ; đề nghị chưa duyệt không được dùng | Tự động | Đạt |
| TC-CFG-002 | FR-CFG-02 | Duyệt thay đổi đơn giá | Lưu hai phiên bản, nhật ký và căn cứ; ngày hiệu lực hồi tố bị chặn | Tự động | Đạt |
| TC-CFG-101 | FR-CFG-01 | Vế còn lại của TC-CFG-001 | Đề nghị chưa duyệt không được dùng cho dự thảo theo ngày chốt | Thủ công | Chưa chạy |
| TC-CFG-102 | FR-CFG-02 | Vế còn lại của TC-CFG-002 | Nhật ký có giá trị trước, sau; thông báo đã phát hành không tính lại | Thủ công | Chưa chạy |

### Chỉ số nước

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-MTR-001 | FR-MTR-01 | Lưu chỉ số không kèm ảnh | Bị chặn | Tự động | Đạt |
| TC-MTR-002 | FR-MTR-02 | Nhập chỉ số nhỏ hơn kỳ trước | Bị chặn | Tự động | Đạt |
| TC-MTR-003 | FR-MTR-03 | Thay đồng hồ giữa kỳ | Sau khi duyệt, tiêu thụ tính đúng qua hai đồng hồ | Tự động | Đạt |
| TC-MTR-004 | FR-MTR-04 | Kỹ thuật tự kiểm chỉ số mình ghi | Bị chặn khi bật tách quyền | Tự động | Đạt |
| TC-MTR-005 | FR-MTR-05 | Nhập chỉ số đồng hồ tổng | Lưu riêng để đối chiếu thất thoát | Tự động | Đạt |
| TC-MTR-006 | FR-MTR-06 | Căn không có chỉ số kỳ này | Đánh dấu thiếu chỉ số, không tính tiêu thụ bằng không | Tự động | Đạt |
| TC-MTR-007 | FR-MTR-07 | Sửa chỉ số sau khi khóa kỳ | Sửa trực tiếp bị từ chối; bản đính chính được duyệt thay thế khi tính | Tự động | Đạt |
| TC-MTR-008 | FR-MTR-08 | Chuyển nhà giữa kỳ | Kỳ chia hai đoạn, nợ vẫn gắn căn | Tự động | Đạt |
| TC-MTR-009 | FR-MTR-09 | Đính chính chỉ số đã tính phí | Chỉ ghi thêm khoản chênh lệch đúng số tiền | Tự động | Đạt |
| TC-MTR-105 | FR-MTR-05 | Vế còn lại của TC-MTR-005 | Đồng hồ tổng được dùng để đối chiếu thất thoát | Thủ công | Chưa chạy |
| TC-MTR-108 | FR-MTR-08 | Vế còn lại của TC-MTR-008 | Nợ vẫn gắn căn khi quan hệ kết thúc giữa kỳ | Thủ công | Chưa chạy |
| TC-MTR-109 | FR-MTR-09 | Vế còn lại của TC-MTR-009 | Hai đính chính đồng thời trên một điểm đọc; không trừ tiền đã thanh toán | Thủ công | Chưa chạy |

### Biểu phí và thông báo phí

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-FEE-001 | FR-FEE-01 | Loại phí điện căn hộ | Mặc định tắt, không có trên thông báo; bật được bằng cấu hình | Thủ công | Chưa chạy |
| TC-FEE-002 | FR-FEE-02 | Phí quản lý theo diện tích | Khớp tính tay sau làm tròn | Tự động | Đạt |
| TC-FEE-003 | FR-FEE-03 | Phí gửi xe nhiều loại | Tổng đúng theo từng loại | Tự động | Đạt |
| TC-FEE-004 | FR-FEE-04 | Tiền nước theo bậc, căn trống | Cộng dồn đúng từng bậc; căn trống vẫn có phí quản lý | Tự động | Đạt |
| TC-FEE-005 | FR-FEE-05 | Thêm khoản thu thủ công | Hiện thành dòng riêng trên thông báo | Tự động | Đạt |
| TC-FEE-006 | FR-FEE-06 | Lập dự thảo hàng loạt | Mỗi căn một dự thảo, mỗi khoản một dòng | Tự động | Đạt |
| TC-FEE-007 | FR-FEE-07 | Duyệt lô phí khi bật bước ban quản trị | Chờ ban quản trị, chưa phát hành; bị từ chối thì về dự thảo kèm lý do | Tự động | Đạt |
| TC-FEE-008 | FR-FEE-08 | Sửa thông báo đã phát hành | Bị từ chối, chỉ thay thế hoặc điều chỉnh | Tự động | Đạt |
| TC-FEE-009 | FR-FEE-09 | Phát hành khi có căn thiếu chỉ số | Căn thiếu được đánh dấu, các căn khác không bị ảnh hưởng | Tự động | Đạt |
| TC-FEE-010 | FR-FEE-10 | Cấu hình làm tròn và phí trễ | Không tự phát sinh phí trễ hạn | Tự động | Đạt |
| TC-FEE-011 | FR-FEE-11 | Nhãn trên thông báo phí | Ghi rõ không phải hóa đơn thuế hay biên nhận | Tự động | Đạt |
| TC-FEE-107 | FR-FEE-07 | Vế còn lại của TC-FEE-007 | Ban quản trị từ chối trả lô về; sửa lô đã trình phải trình lại | Thủ công | Chưa chạy |
| TC-FEE-108 | FR-FEE-08 | Vế còn lại của TC-FEE-008 | Chặn sửa sau phát hành qua giao diện lập trình, kể cả kỳ chưa đóng sổ | Thủ công | Chưa chạy |
| TC-FEE-109 | FR-FEE-09 | Vế còn lại của TC-FEE-009 | Chỉ số bổ sung sinh dòng tham chiếu kỳ gốc, chia theo số ngày | Thủ công | Chưa chạy |
| TC-FEE-110 | FR-FEE-10 | Vế còn lại của TC-FEE-010 | Không tự phát sinh phí trễ hạn | Thủ công | Chưa chạy |

### Thu tiền, công nợ và điều chỉnh

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-PAY-001 | FR-PAY-01 | Ghi thu thủ công | Có phiếu thu và tham chiếu; thiếu chứng từ bị chặn | Tự động | Đạt |
| TC-PAY-002 | FR-PAY-02 | Đóng một phần nợ nhiều kỳ | Gạch nợ đúng thứ tự, số còn nợ đúng từng khoản | Tự động | Đạt |
| TC-PAY-003 | FR-PAY-03 | Đóng dư tiền | Thành dư có và tự bù; hoàn trả cần đề nghị, duyệt và chứng từ | Tự động | Đạt |
| TC-PAY-004 | FR-PAY-04 | Giao dịch chưa rõ căn | Vào hàng chờ, công nợ chỉ đổi sau khi gán | Tự động | Đạt |
| TC-PAY-005 | FR-PAY-05 | Sửa hoặc xóa giao dịch | Bị từ chối | Tự động | Đạt |
| TC-PAY-006 | FR-PAY-06 | Ghi giao dịch trùng | Cảnh báo và yêu cầu xác nhận | Tự động | Đạt |
| TC-PAY-007 | FR-PAY-07 | Đối chiếu sao kê từ tệp | Gợi ý dòng khớp, người xác nhận mới ghi thu | Tự động | Đạt |
| TC-PAY-008 | FR-PAY-08 | Phát biên nhận | Có biên nhận in hoặc xuất được | Tự động | Đạt |
| TC-PAY-009 | FR-PAY-09 | Nhắc nợ quá hạn | Gửi nhắc, không có thao tác khóa dịch vụ | Tự động | Đạt |
| TC-PAY-010 | FR-PAY-10 | Báo cáo tuổi nợ | Số liệu khớp tính tay theo kỳ | Tự động | Đạt |
| TC-PAY-011 | FR-PAY-11 | Đề nghị điều chỉnh thiếu lý do hoặc chứng cứ | Bị chặn | Tự động | Đạt |
| TC-PAY-012 | FR-PAY-12 | Hủy thông báo đã có thu | Bị từ chối, hướng sang điều chỉnh | Tự động | Đạt |
| TC-PAY-013 | FR-PAY-13 | Duyệt điều chỉnh khi bật bước ban quản trị | Chờ ban quản trị; từ chối phải ghi lý do | Tự động | Đạt |
| TC-PAY-014 | FR-PAY-14 | Điều chỉnh sau đóng sổ | Ghi vào kỳ mở sớm nhất, tham chiếu kỳ gốc | Tự động | Đạt |
| TC-PAY-015 | FR-PAY-15 | Ghi nhầm căn | Đảo và ghi lại, công nợ hai căn đúng | Tự động | Đạt |
| TC-PAY-016 | FR-PAY-16 | Báo cư dân về điều chỉnh | Cư dân thấy thông báo liên kết bản gốc | Tự động | Đạt |
| TC-PAY-017 | FR-PAY-17 | Điều chỉnh làm nợ âm | Phần âm thành dư có | Tự động | Đạt |
| TC-PAY-018 | FR-PAY-18 | Đóng sổ khi còn việc chờ | Bị chặn cho đến khi qua danh sách kiểm | Tự động | Đạt |
| TC-PAY-019 | FR-PAY-19 | Cư dân tạo mã VietQR | Thấy mã, số tiền, tài khoản; căn khác không xem được; tự báo đã chuyển không sinh biên nhận | Tự động | Đạt |
| TC-PAY-020 | FR-PAY-20 | Webhook sai xác thực | Từ chối, không ghi nhận | Tự động | Đạt |
| TC-PAY-021 | FR-PAY-21 | Chuyển khoản khớp mã và số tiền | Tự tạo một phiếu thu, giảm nợ đúng, có nhật ký | Tự động | Đạt |
| TC-PAY-022 | FR-PAY-22 | Chuyển khoản không khớp | Vào hàng ngoại lệ, công nợ không đổi | Tự động | Đạt |
| TC-PAY-023 | FR-PAY-23 | Chế độ tiền thật bị tắt | Không tạo được mã thanh toán thật | Tự động | Đạt |
| TC-PAY-105 | FR-PAY-05 | Vế còn lại của TC-PAY-005 | Yêu cầu sửa, xóa giao dịch gửi thẳng tới máy chủ bị từ chối | Thủ công | Chưa chạy |
| TC-PAY-107 | FR-PAY-07 | Vế còn lại của TC-PAY-007 | Bộ nối thanh toán ở chế độ giả lập không gọi ngân hàng | Thủ công | Chưa chạy |
| TC-PAY-108 | FR-PAY-08 | Vế còn lại của TC-PAY-008 | Biên nhận in và xuất được | Thủ công | Chưa chạy |
| TC-PAY-109 | FR-PAY-09 | Vế còn lại của TC-PAY-009 | Nhắc nợ qua kênh mô phỏng, không cắt dịch vụ | Thủ công | Chưa chạy |
| TC-PAY-112 | FR-PAY-12 | Vế còn lại của TC-PAY-012 | Hủy thông báo đã có thu bị từ chối | Thủ công | Chưa chạy |
| TC-PAY-115 | FR-PAY-15 | Vế còn lại của TC-PAY-015 | Hai bút toán đảo và ghi lại có lý do và liên kết nhau | Thủ công | Chưa chạy |
| TC-PAY-116 | FR-PAY-16 | Vế còn lại của TC-PAY-016 | Cư dân thấy liên kết tới bản gốc | Thủ công | Chưa chạy |
| TC-PAY-118 | FR-PAY-18 | Vế còn lại của TC-PAY-018 | Thông báo chưa phát hành được hoãn có lý do khi đóng sổ | Thủ công | Chưa chạy |
| TC-PAY-120 | FR-PAY-20 | Vế còn lại của TC-PAY-020 | Nhận webhook thật từ nhà cung cấp trên bản trực tuyến | Thủ công | Chưa chạy |

### Phản ánh và sửa chữa

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-TKT-001 | FR-TKT-01 | Cư dân gửi phản ánh | Phản ánh mới gắn đúng căn và người gửi | Tự động | Đạt |
| TC-TKT-002 | FR-TKT-02 | Phản ánh ngoài trách nhiệm | Đóng kèm câu trả lời hướng dẫn | Tự động | Đạt |
| TC-TKT-003 | FR-TKT-03 | Chuyển việc cho nhà thầu | Ghi người phụ trách ngoài và thời gian dự kiến, nhà thầu không đăng nhập | Tự động | Đạt |
| TC-TKT-004 | FR-TKT-04 | Cư dân mở lại phản ánh | Trong hạn thì mở lại được, quá hạn bị từ chối | Tự động | Đạt |
| TC-TKT-005 | FR-TKT-05 | Phản ánh quá hạn xử lý | Gửi cảnh báo; thời gian chờ vật tư có lý do không tính quá hạn | Tự động | Đạt |
| TC-TKT-006 | FR-TKT-06 | Cư dân không phản hồi sau khi xử lý | Tự đóng có ghi chú, mở lại được | Tự động | Đạt |
| TC-TKT-007 | FR-TKT-07 | Bàn giao lại sau sửa chữa | Cần xác nhận của ban quản lý | Tự động | Đạt |
| TC-TKT-008 | FR-TKT-08 | Gộp phản ánh trùng | Đóng phản ánh gốc thì đóng các phản ánh con và thông báo | Tự động | Đạt |
| TC-TKT-009 | FR-TKT-09 | Ghi phạm vi xử lý | Không tự tạo khoản thu | Tự động | Đạt |
| TC-TKT-010 | FR-TKT-10 | Báo cáo phản ánh | Số liệu khớp dữ liệu | Tự động | Đạt |
| TC-TKT-102 | FR-TKT-02 | Vế còn lại của TC-TKT-002 | Hướng dẫn được lưu và cư dân thấy; phân loại khu vực công cộng | Thủ công | Chưa chạy |
| TC-TKT-103 | FR-TKT-03 | Vế còn lại của TC-TKT-003 | Ghi thời gian dự kiến; nhà thầu không đăng nhập được | Thủ công | Chưa chạy |
| TC-TKT-104 | FR-TKT-04 | Vế còn lại của TC-TKT-004 | Trạng thái sau khi mở lại khớp tiêu chí chấp nhận | Thủ công | Chưa chạy |
| TC-TKT-106 | FR-TKT-06 | Vế còn lại của TC-TKT-006 | Nhãn đóng do chưa phản hồi hiển thị đúng | Thủ công | Chưa chạy |
| TC-TKT-107 | FR-TKT-07 | Vế còn lại của TC-TKT-007 | Bản ghi xác nhận của ban quản lý có người và thời điểm | Thủ công | Chưa chạy |
| TC-TKT-108 | FR-TKT-08 | Vế còn lại của TC-TKT-008 | Gộp năm phản ánh và thông báo đủ người nhận | Thủ công | Chưa chạy |
| TC-TKT-109 | FR-TKT-09 | Vế còn lại của TC-TKT-009 | Không tự tạo khoản thu | Thủ công | Chưa chạy |
| TC-TKT-110 | FR-TKT-10 | Vế còn lại của TC-TKT-010 | Số quá hạn, bảo hành tồn và thời gian xử lý khớp dữ liệu | Thủ công | Chưa chạy |

### Sự cố khẩn

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-EMG-001 | FR-EMG-01 | Tạo sự cố khẩn khi AI tắt | Tạo và gán người phụ trách bình thường | Tự động | Đạt |
| TC-EMG-002 | FR-EMG-02 | Đóng sự cố thiếu xác nhận hoặc bằng chứng | Bị chặn | Tự động | Đạt |
| TC-EMG-003 | FR-EMG-03 | Nhập bù sự cố | Đánh dấu nhập bù kèm thời điểm thực tế | Tự động | Đạt |
| TC-EMG-004 | FR-EMG-04 | Hiển thị kênh khẩn | Hiện số điện thoại trực theo cấu hình | Tự động | Đạt |
| TC-EMG-005 | FR-EMG-05 | Hạ mức sự cố | Chỉ trưởng/phó ban quản lý quyết định được, có lý do | Tự động | Đạt |
| TC-EMG-101 | FR-EMG-01 | Vế còn lại của TC-EMG-001 | Tạo sự cố khi AI lỗi; các vai được phép đều mở được hồ sơ | Thủ công | Chưa chạy |

### Tài sản và bảo trì

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-MNT-001 | FR-MNT-01 | Thêm thiết bị chung | Thuộc đúng tòa và khu vực | Tự động | Đạt |
| TC-MNT-002 | FR-MNT-02 | Đổi chu kỳ bảo trì | Công việc sau theo chu kỳ mới, lịch sử giữ nguyên | Tự động | Đạt |
| TC-MNT-003 | FR-MNT-03 | Sinh công việc đến hạn | Tạo lệnh việc đúng người, đúng ca | Tự động | Đạt |
| TC-MNT-004 | FR-MNT-04 | Nộp kết quả thiếu ảnh bắt buộc | Bị chặn | Tự động | Đạt |
| TC-MNT-005 | FR-MNT-05 | Xác nhận kết quả bảo trì | Xác nhận xong mới hoàn thành | Tự động | Đạt |
| TC-MNT-006 | FR-MNT-06 | Duyệt kế hoạch khi bật bước ban quản trị | Chờ ban quản trị; từ chối thì trả về | Tự động | Đạt |
| TC-MNT-007 | FR-MNT-07 | Công việc quá hạn | Có cảnh báo và xuất hiện trong báo cáo | Tự động | Đạt |
| TC-MNT-008 | FR-MNT-08 | Phát hiện lỗi khi kiểm tra | Tạo phản ánh liên kết công việc | Tự động | Đạt |
| TC-MNT-009 | FR-MNT-09 | Nhập kết quả nhà thầu | Lưu kèm tệp, nhà thầu không có tài khoản | Tự động | Đạt |
| TC-MNT-102 | FR-MNT-02 | Vế còn lại của TC-MNT-002 | Công việc của chu kỳ cũ giữ nguyên sau khi đổi chu kỳ | Thủ công | Chưa chạy |
| TC-MNT-109 | FR-MNT-09 | Vế còn lại của TC-MNT-009 | Nhà thầu không có tài khoản | Thủ công | Chưa chạy |

### Mã QR thiết bị và ra vào

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-QR-001 | FR-QR-01 | Cấp lại mã thiết bị | Mã cũ hết tác dụng | Tự động | Đạt |
| TC-QR-002 | FR-QR-02 | Quét sai người, thiết bị hoặc ca | Từ chối và ghi nhật ký | Tự động | Đạt |
| TC-QR-003 | FR-QR-03 | Mã thiết bị hỏng | Nhập tay kèm ảnh, mở danh mục kiểm tra, chờ xác nhận | Tự động | Đạt |
| TC-QR-004 | FR-QR-04 | Vượt giới hạn mã khách mỗi căn | Bị từ chối | Tự động | Đạt |
| TC-QR-005 | FR-QR-05 | Yêu cầu chuyển đồ | Chỉ cấp mã sau khi được duyệt | Tự động | Đạt |
| TC-QR-006 | FR-QR-06 | Thu hồi mã | Lần quét kế tiếp bị từ chối | Tự động | Đạt |
| TC-QR-007 | FR-QR-07 | Hai yêu cầu trừ lượt cuối đồng thời | Đúng một yêu cầu thành công | Tự động | Đạt |
| TC-QR-008 | FR-QR-08 | Quét chiều ra khi hết lượt vào | Vẫn ghi nhận, không bị chặn | Tự động | Đạt |
| TC-QR-009 | FR-QR-09 | Bảo vệ từ chối khách | Bắt buộc lý do, ghi nhật ký, không gọi thiết bị | Tự động | Đạt |
| TC-QR-010 | FR-QR-10 | Nhập bù lượt tại chốt | Đánh dấu nhập bù và thời điểm thực tế | Tự động | Đạt |
| TC-QR-011 | FR-QR-11 | Xem nhật ký ra vào | Có thời điểm, cổng, bảo vệ, kết quả; truy cập theo quyền | Tự động | Đạt |
| TC-QR-012 | FR-QR-12 | Rủi ro mã bị chụp lại | Khóa luận nêu rủi ro còn lại và biện pháp giảm | Thủ công | Chưa chạy |
| TC-QR-104 | FR-QR-04 | Vế còn lại của TC-QR-004 | Số lượt mặc định bằng 2 theo đặc tả (dữ liệu mẫu đang đặt 1) | Thủ công | Chưa chạy |
| TC-QR-109 | FR-QR-09 | Vế còn lại của TC-QR-009 | Màn hình bảo vệ không điều khiển thiết bị đóng mở | Thủ công | Chưa chạy |
| TC-QR-111 | FR-QR-11 | Vế còn lại của TC-QR-011 | Thời hạn lưu cấu hình được và dọn đủ dữ liệu khách | Thủ công | Chưa chạy |

### Thông báo

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-NTF-001 | FR-NTF-01 | Gửi thông báo cho một tòa | Chỉ người có quan hệ hiệu lực ở tòa đó nhận | Tự động | Đạt |
| TC-NTF-002 | FR-NTF-02 | Phát thông báo chung chưa duyệt | Bị chặn; thông báo khẩn không cần duyệt | Tự động | Đạt |
| TC-NTF-003 | FR-NTF-03 | Trạng thái khi chưa mở | Hiện đã gửi, không hiện đã đọc | Tự động | Đạt |
| TC-NTF-004 | FR-NTF-04 | Thông tin nợ của căn khác | Người căn khác không nhận được | Tự động | Đạt |
| TC-NTF-005 | FR-NTF-05 | Kênh ngoài gửi lỗi | Ghi gửi lỗi và thử lại | Tự động | Đạt |
| TC-NTF-006 | FR-NTF-06 | Người nhận chưa đọc | Hiện trong danh sách chưa đọc của hành chính | Tự động | Đạt |
| TC-NTF-007 | FR-NTF-07 | Thông báo hết hiệu lực | Chuyển vào lịch sử | Tự động | Đạt |
| TC-NTF-008 | FR-NTF-08 | Đính chính thông báo gửi nhầm | Gửi bản đính chính cho cùng người nhận | Tự động | Đạt |
| TC-NTF-101 | FR-NTF-01 | Vế còn lại của TC-NTF-001 | Người hết quan hệ không nhận thông báo | Thủ công | Chưa chạy |
| TC-NTF-102 | FR-NTF-02 | Vế còn lại của TC-NTF-002 | Thông báo phí theo luồng duyệt phí; thông báo khẩn phát ngay | Thủ công | Chưa chạy |
| TC-NTF-104 | FR-NTF-04 | Vế còn lại của TC-NTF-004 | Thông báo có nợ chỉ tới người được phép | Thủ công | Chưa chạy |
| TC-NTF-105 | FR-NTF-05 | Vế còn lại của TC-NTF-005 | Giao diện hiện nhãn gửi lỗi | Thủ công | Chưa chạy |
| TC-NTF-106 | FR-NTF-06 | Vế còn lại của TC-NTF-006 | Danh sách chưa đọc dùng dữ liệu thật và nhắc lại đúng hạn | Thủ công | Chưa chạy |

### Đặt tiện ích

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-AMN-001 | FR-AMN-01 | Thêm tiện ích mới | Cư dân đặt được theo chế độ đã cấu hình | Tự động | Đạt |
| TC-AMN-002 | FR-AMN-02 | Đặt chỗ vi phạm điều kiện | Bị từ chối kèm lý do | Tự động | Đạt |
| TC-AMN-003 | FR-AMN-03 | Đặt tiện ích tự xác nhận | Xác nhận ngay | Tự động | Đạt |
| TC-AMN-004 | FR-AMN-04 | Hai người đặt cùng khung giờ cuối | Đúng một lượt thành công | Tự động | Đạt |
| TC-AMN-005 | FR-AMN-05 | Hủy trước hạn và vắng mặt | Trả hạn mức; vắng mặt được ghi nhận, không khóa | Tự động | Đạt |
| TC-AMN-006 | FR-AMN-06 | Căn đang nợ đặt tiện ích | Đặt được, ban quản lý thấy cảnh báo, không phát sinh khoản thu | Tự động | Đạt |
| TC-AMN-007 | FR-AMN-07 | Số khách vượt sức chứa | Bị từ chối | Tự động | Đạt |
| TC-AMN-008 | FR-AMN-08 | Tiện ích đóng để bảo trì | Hủy lượt tương lai và thông báo | Tự động | Đạt |
| TC-AMN-009 | FR-AMN-09 | Quyền mở cửa tiện ích | Hệ thống không gọi thiết bị khóa | Tự động | Đạt |
| TC-AMN-106 | FR-AMN-06 | Vế còn lại của TC-AMN-006 | Đặt tiện ích không tạo khoản phải thu | Thủ công | Chưa chạy |
| TC-AMN-109 | FR-AMN-09 | Vế còn lại của TC-AMN-009 | Không có đường nào mở cửa hay điều khiển thiết bị | Thủ công | Chưa chạy |

### Nhật ký và báo cáo

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-AUD-001 | FR-AUD-01 | Sửa hoặc xóa nhật ký | Bị từ chối | Tự động | Đạt |
| TC-AUD-002 | FR-AUD-02 | Thao tác nghiệp vụ quan trọng | Sinh đúng một bản ghi nhật ký | Tự động | Đạt |
| TC-AUD-003 | FR-AUD-03 | Báo cáo cơ bản | Số liệu khớp bộ kiểm chứng | Tự động | Đạt |
| TC-AUD-004 | FR-AUD-04 | Ban quản trị xem báo cáo | Chỉ thấy tổng hợp, không thấy thông tin cá nhân chi tiết | Tự động | Đạt |
| TC-AUD-005 | FR-AUD-05 | Xuất báo cáo ra tệp | Mở được bằng bảng tính, không có nhập ngược | Tự động | Đạt |
| TC-AUD-006 | FR-AUD-06 | Dọn dữ liệu hết hạn lưu | Chỉ xóa loại được phép, giữ nhật ký thao tác | Tự động | Đạt |
| TC-AUD-007 | FR-AUD-07 | Đính chính bản ghi sai | Thêm bản ghi mới liên kết bản gốc | Tự động | Đạt |
| TC-AUD-102 | FR-AUD-02 | Vế còn lại của TC-AUD-002 | Đủ mọi loại sự kiện đều có nhật ký | Thủ công | Chưa chạy |
| TC-AUD-103 | FR-AUD-03 | Vế còn lại của TC-AUD-003 | Số liệu từng báo cáo khớp dữ liệu kiểm chứng | Thủ công | Chưa chạy |
| TC-AUD-104 | FR-AUD-04 | Vế còn lại của TC-AUD-004 | Báo cáo cho ban quản trị không chứa tên, số điện thoại, biển số | Thủ công | Chưa chạy |
| TC-AUD-105 | FR-AUD-05 | Vế còn lại của TC-AUD-005 | Xuất được công nợ; không có chức năng nhập ngược | Thủ công | Chưa chạy |
| TC-AUD-106 | FR-AUD-06 | Vế còn lại của TC-AUD-006 | Thời hạn lưu cấu hình được | Thủ công | Chưa chạy |

### Chức năng trí tuệ nhân tạo

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-AI-001 | FR-AI-01 | Gợi ý phân loại phản ánh | Hiện gợi ý và độ tin cậy; chỉ đổi khi người xác nhận | Tự động | Đạt |
| TC-AI-002 | FR-AI-02 | AI tắt hoặc lỗi | Dùng bộ từ khóa hoặc phân loại tay, không chặn nghiệp vụ | Tự động | Đạt |
| TC-AI-003 | FR-AI-03 | Phản ánh thường có dấu hiệu khẩn | Cảnh báo người điều phối, giữ nguyên mức ưu tiên | Tự động | Đạt |
| TC-AI-004 | FR-AI-04 | Nội dung gửi tới dịch vụ AI ngoài | Không chứa tên, số điện thoại, căn hộ | Tự động | Đạt |
| TC-AI-005 | FR-AI-05 | Gợi ý dưới ngưỡng tin cậy | Không hiện gợi ý | Tự động | Đạt |
| TC-AI-006 | FR-AI-06 | Truy vết gợi ý | Truy vấn được cặp gợi ý và quyết định | Tự động | Đạt |
| TC-AI-007 | FR-AI-07 | Tài liệu hết hiệu lực | Không được trích dẫn | Tự động | Đạt |
| TC-AI-008 | FR-AI-08 | Câu hỏi thiếu căn cứ | Từ chối và chuyển ban quản lý | Tự động | Đạt |
| TC-AI-009 | FR-AI-09 | Hỏi công nợ của căn khác | Từ chối | Tự động | Đạt |
| TC-AI-010 | FR-AI-10 | Tài liệu chưa được duyệt | Không dùng cho hỏi đáp | Tự động | Đạt |
| TC-AI-011 | FR-AI-11 | Câu hỏi pháp lý | Từ chối và hướng đến ban quản lý | Tự động | Đạt |
| TC-AI-012 | FR-AI-12 | Đồng hồ thiếu lịch sử | Không sinh cờ thống kê | Tự động | Đạt |
| TC-AI-013 | FR-AI-13 | Đóng cờ không kèm kết luận | Bị chặn | Tự động | Đạt |
| TC-AI-014 | FR-AI-14 | Đồng hồ tổng lệch tổng nhánh | Sinh cờ cấp tòa | Tự động | Đạt |
| TC-AI-015 | FR-AI-15 | Đổi ngưỡng phát hiện | Kết quả thay đổi tương ứng | Tự động | Đạt |
| TC-AI-016 | FR-AI-16 | Bật công tắc ngắt AI | Chức năng AI bị từ chối, thao tác tay vẫn chạy | Tự động | Đạt |
| TC-AI-102 | FR-AI-02 | Vế còn lại của TC-AI-002 | Tạo phản ánh được khi AI lỗi | Thủ công | Chưa chạy |
| TC-AI-104 | FR-AI-04 | Vế còn lại của TC-AI-004 | Nội dung thực gửi của từng luồng không chứa thông tin cá nhân | Thủ công | Chưa chạy |
| TC-AI-109 | FR-AI-09 | Vế còn lại của TC-AI-009 | Cách hỏi ngoài các mẫu đã chặn vẫn bị từ chối | Thủ công | Chưa chạy |

### Đọc chỉ số từ ảnh

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-OCR-001 | FR-OCR-01 | Đọc số từ ảnh đồng hồ | Hiện để xác nhận, chưa lưu trước khi người xác nhận | Tự động | Đạt |
| TC-OCR-002 | FR-OCR-02 | Người dùng nhập số khác gợi ý | Lưu với nguồn nhập tay | Tự động | Đạt |
| TC-OCR-003 | FR-OCR-03 | Quyền sử dụng bộ ảnh đánh giá | Ảnh chưa rõ quyền không được dùng để đánh giá | Thủ công | Đạt |

### Mô phỏng thiết bị (ngoài phạm vi)

| Mã TC | FR | Tên test case | Kết quả mong đợi | Hình thức | Trạng thái |
|---|---|---|---|---|---|
| TC-SIM-001 | FR-SIM-01 | Bộ mô phỏng phát sự kiện lặp, trễ, mất kết nối | Sự kiện lặp/trễ/mất xuất hiện theo cấu hình | Không áp dụng | Ngoài phạm vi |
| TC-SIM-002 | FR-SIM-02 | Chống tạo trùng theo định danh sự kiện | Chỉ ghi một bản | Không áp dụng | Ngoài phạm vi |
| TC-SIM-003 | FR-SIM-03 | Dữ liệu mô phỏng được gắn nhãn nguồn | Có nhãn; báo cáo tách riêng | Không áp dụng | Ngoài phạm vi |
| TC-SIM-004 | FR-SIM-04 | Thiết bị im lặng được hiển thị là không rõ trạng thái | Trạng thái không rõ, không phải Bình thường | Không áp dụng | Ngoài phạm vi |

## Bảng hỏi khảo sát ban quản lý

Bảng hỏi có tên «Khảo sát thực tế nghiệp vụ quản lý vận hành chung cư, phục vụ khóa luận công nghệ thông tin», được gửi ngày 17/10/2026. Nhóm nhận được một phản hồi từ người giữ chức trưởng hoặc phó ban quản lý, có trên 5 đến 10 năm kinh nghiệm. Các bảng dưới đây ghi nội dung hỏi và câu trả lời đã tóm tắt; nhiều câu cho chọn nhiều phương án. Thông tin định danh của người trả lời không được đưa vào khóa luận.

### Thông tin chung

| Câu | Nội dung hỏi | Trả lời tóm tắt |
|---|---|---|
| 1 | Vị trí đang hoặc từng đảm nhiệm | Trưởng hoặc phó ban quản lý |
| 2 | Số năm kinh nghiệm quản lý vận hành chung cư | Trên 5 đến 10 năm |
| 3 | Lĩnh vực có kinh nghiệm | Cư dân, căn hộ; thu phí, công nợ; phản ánh, sửa chữa; bảo trì; nhân sự, dịch vụ; truyền thông, báo cáo |

### Quản lý cư dân và căn hộ

| Câu | Nội dung hỏi | Trả lời tóm tắt |
|---|---|---|
| 4 | Có muốn chia sẻ về cư dân và căn hộ không | Có |
| 5 | Nguồn thông tin khi có chủ sở hữu hoặc người thuê mới | Người đến ở tự khai báo; chủ đầu tư bàn giao; lễ tân, an ninh; hồ sơ giao dịch hợp lệ; đối chiếu khi đăng ký dịch vụ |
| 6 | Nhóm thông tin trong hồ sơ căn hộ, cư dân | Căn hộ và tình trạng sử dụng; liên hệ; người cư trú và quan hệ; thời gian bắt đầu, kết thúc; xe, thẻ, tiện ích; hồ sơ bàn giao, tạm trú |
| 7 | Cách quản lý căn có nhiều người thuê hoặc ở cùng | Lập danh sách từng người; lưu theo hợp đồng hoặc nhóm thuê; ghi chú trong hồ sơ căn |
| 8 | Xử lý hồ sơ cũ khi đổi chủ hoặc người thuê | Kết thúc hiệu lực, giữ lịch sử; tạo hồ sơ mới liên kết hồ sơ cũ |
| 9 | Vị trí được tạo hồ sơ cư dân | Trưởng/phó ban quản lý; hành chính, chăm sóc cư dân; kế toán, thủ quỹ; ban quản trị, chủ đầu tư |
| 10 | Vị trí được xác nhận hồ sơ cư dân | Trưởng/phó ban quản lý; hành chính, chăm sóc cư dân; ban quản trị, chủ đầu tư |
| 11 | Vị trí được cập nhật hồ sơ cư dân | Trưởng/phó ban quản lý; hành chính, chăm sóc cư dân; kế toán, thủ quỹ; ban quản trị, chủ đầu tư |
| 12 | Vị trí được ngừng hiệu lực hồ sơ cư dân | Không nêu vị trí; người trả lời cho rằng hồ sơ cư dân được quản lý xuyên suốt |
| 13 | Công cụ đang quản lý hồ sơ | Bảng tính; phần mềm quản lý chung cư; tin nhắn, thư điện tử, thư mục dùng chung |
| 14 | Thời điểm rà soát, cập nhật danh sách cư dân | Ngay khi có bất kỳ thay đổi nào |
| 15 | Việc ban quản lý làm khi hỗ trợ đăng ký tạm trú | Hướng dẫn cư dân tự thực hiện; xác nhận thông tin cư trú trong phạm vi phụ trách |
| 16 | Mô tả thêm và biểu mẫu cư dân đang dùng (không bắt buộc) | Nhiều biểu mẫu, khác nhau theo từng dự án |

### Thu phí, thanh toán và công nợ

| Câu | Nội dung hỏi | Trả lời tóm tắt |
|---|---|---|
| 17 | Có muốn chia sẻ về phí, thanh toán, công nợ không | Có |
| 18 | Các loại phí đang thu | Quản lý vận hành; gửi xe; nước; điện (thuộc hạng mục ban quản lý thu); tiện ích, dịch vụ riêng; khoản theo thỏa thuận, nghị quyết |
| 19 | Cách tính phí quản lý | Theo diện tích |
| 20 | Cách tính phí gửi xe | Theo số lượng và loại phương tiện |
| 21 | Cách tính tiền điện, nước | Theo chỉ số tiêu thụ hoặc bậc giá; theo lượt hoặc thỏa thuận |
| 22 | Cách tính phí dịch vụ, tiện ích khác | Theo lượt sử dụng hoặc thỏa thuận |
| 23 | Cách ghi chỉ số điện, nước | Nhập bảng tính; nhập phần mềm tại hiện trường; đọc từ hệ thống tự động |
| 24 | Vị trí ghi chỉ số | Kế toán, thủ quỹ; kỹ thuật, bảo trì |
| 25 | Vị trí kiểm tra chỉ số | Kỹ thuật, bảo trì |
| 26 | Vị trí lập thông báo phí | Kế toán, thủ quỹ |
| 27 | Vị trí kiểm tra thông báo phí | Trưởng/phó ban quản lý; kế toán, thủ quỹ; ban quản trị, chủ đầu tư |
| 28 | Vị trí duyệt thông báo phí trước phát hành | Trưởng/phó ban quản lý; ban quản trị, chủ đầu tư |
| 29 | Cách cư dân thanh toán | Tiền mặt; chuyển khoản; quét mã QR; ứng dụng, cổng thanh toán; ủy nhiệm thu |
| 30 | Cách xác nhận đã nhận tiền | Tiền mặt và phiếu thu; đối chiếu sao kê thủ công; thông báo từ ngân hàng, cổng; đối soát tự động |
| 31 | Xử lý khi cư dân đóng thiếu | Ghi số thực thu và giữ số còn nợ; yêu cầu đóng đủ mới ghi nhận; bù từ khoản dư |
| 32 | Xử lý khi cư dân đóng dư | Chuyển kỳ sau; hoàn trả theo đề nghị; bù khoản nợ khác sau xác nhận; tùy trường hợp |
| 33 | Xử lý chuyển khoản không có nội dung | Tạm ghi giao dịch chưa xác định; liên hệ người chuyển; xin bằng chứng đối chiếu; đối chiếu số tiền, thời điểm |
| 34 | Xử lý khi ghi nhầm căn hộ | Không chọn phương án; người trả lời cho rằng câu hỏi không rõ nghĩa |
| 35 | Xử lý sai đơn giá hoặc chỉ số sau phát hành | Thu hồi, hủy thông báo cũ rồi phát hành lại |
| 36 | Người được duyệt điều chỉnh thông báo đã phát hành | Trưởng/phó ban quản lý; kế toán, thủ quỹ; ban quản trị, chủ đầu tư |
| 37 | Công cụ theo dõi công nợ | Bảng tính; phần mềm kế toán; phần mềm quản lý chung cư |
| 38 | Cách nhắc phí quá hạn | Điện thoại, tin nhắn; thư điện tử, ứng dụng; giấy; nhắc trực tiếp; nhắc tự động theo lịch |
| 39 | Tình huống thu phí và biểu mẫu đang dùng (không bắt buộc) | Không trả lời |

### Các phần không có câu trả lời

Từ phần tiếp nhận phản ánh và yêu cầu sửa chữa trở đi, bản kết quả mà nhóm lưu không có câu trả lời. Vì vậy các nghiệp vụ phản ánh, bảo trì và các mảng còn lại không dựa trên bằng chứng khảo sát; Chương 3 nêu nguồn bổ sung và giả định đã dùng. Theo bản xuất kết quả, bảng hỏi có 80 trường câu hỏi, trong đó 39 trường có nội dung: 36 trên 75 câu nghiệp vụ và thông tin chung, cùng 3 trên 5 câu chọn nhánh. Toàn bộ phần tiếp nhận phản ánh và yêu cầu sửa chữa cùng các phần sau đều để trống trong dữ liệu nguồn, nên các bảng ở trên chỉ gồm thông tin chung, quản lý cư dân và thu phí.

## Việc sử dụng công cụ trí tuệ nhân tạo hỗ trợ

Trong quá trình thực hiện đề tài, nhóm dùng các trợ lý lập trình dựa trên trí tuệ nhân tạo để hỗ trợ nghiên cứu tài liệu, soạn thảo, viết mã, viết kiểm thử và rà soát chéo. Công cụ làm việc theo yêu cầu bằng văn bản do nhóm xác định trước, gồm phạm vi công việc, ràng buộc kỹ thuật và tiêu chí hoàn thành. Phạm vi sản phẩm, bảo mật và dữ liệu cá nhân, chi phí, cùng việc đưa phiên bản lên môi trường trình diễn do nhóm quyết định. Hoạt động này tách biệt với các chức năng trí tuệ nhân tạo mà sản phẩm cung cấp cho người dùng.

Mỗi thay đổi mã nguồn được thực hiện trên một nhánh riêng, mô tả nội dung đã làm và đã kiểm, rồi qua kiểm thử tự động trước khi hợp nhất. Những phần có rủi ro cao như xác thực, phân quyền và giao dịch tiền được rà soát thêm một lượt độc lập. Tài liệu yêu cầu và thiết kế được kiểm tra tính truy vết bằng công cụ, và các quyết định quan trọng được ghi lại để đối chiếu về sau.

Cách làm này có giới hạn cần nêu rõ. Mã, kiểm thử và dữ liệu đánh giá đều có phần do công cụ sinh ra, nên một sai sót mang tính hệ thống có thể không bị phát hiện bởi chính các lớp kiểm tra đó. Dữ liệu dùng để phát triển và kiểm thử hệ thống là dữ liệu tổng hợp, không chứa thông tin cư dân thật.

Hai sinh viên chịu trách nhiệm về nội dung khóa luận và sản phẩm nộp kèm.

## Hướng dẫn cài đặt và chạy

### Chạy trên máy phát triển

Máy phát triển cần Git, Node.js từ phiên bản 22.22.2 và Docker có kèm Docker Compose. Các lệnh dưới đây chạy tại thư mục gốc của mã nguồn, theo đúng thứ tự.

```
npm ci
npm run env:init
docker compose up -d
npm run seed
```

Lệnh `env:init` tạo tệp cấu hình `.env` với mật khẩu ngẫu nhiên, và tệp này không được đưa vào kho mã. Lệnh `docker compose up -d` khởi động PostgreSQL, áp dụng các tệp thay đổi lược đồ, rồi chạy máy chủ ở cổng 3000 và giao diện web ở cổng 5173. Chờ bước áp dụng lược đồ hoàn tất rồi mới chạy `seed`, lệnh nạp bộ dữ liệu tổng hợp gồm hai tòa và in mật khẩu tài khoản thử một lần.

Sau đó mở `http://localhost:5173` để đăng nhập. Khi cần làm lại từ đầu, lệnh `npm run db:reset` dựng lại cơ sở dữ liệu và nạp dữ liệu mẫu. Các lệnh kiểm tra gồm `npm run lint`, `npm run typecheck`, `npm test` và `npm run test:authz`; kiểm thử giao diện đầu cuối chạy bằng `npm run e2e`.

### Triển khai lên máy chủ

Bản trực tuyến cần một máy chủ ảo Ubuntu có 2 vCPU và 4 GB bộ nhớ, một tên miền và một tài khoản Cloudflare. Người triển khai chuẩn bị máy chủ với SSH chỉ dùng khóa, tường lửa, Docker, người dùng triển khai riêng và chứng chỉ cho tên miền, ví dụ `app.example.vn` và `staging.example.vn`. Mật khẩu và khóa chỉ lưu trên máy chủ hoặc trong phần bí mật của môi trường trên GitHub.

Lần triển khai đầu của mỗi môi trường đi theo thứ tự sau:

1. Chạy quy trình dựng image trên GitHub Actions và ghi lại thẻ phiên bản.
2. Chạy quy trình triển khai với thao tác `prepare` để kéo image, bật cơ sở dữ liệu và cập nhật lược đồ.
3. Trên máy chủ, khởi động lớp tiếp nhận kết nối dùng chung cho hai môi trường.
4. Trên máy chủ, nạp dữ liệu tổng hợp một lần bằng tập lệnh `seed-online.sh`.
5. Chạy thao tác `deploy` và kiểm tra địa chỉ `/api/v1/ready`.

Môi trường thử nghiệm được triển khai trước môi trường trình diễn. Riêng môi trường trình diễn yêu cầu nhập chuỗi xác nhận khi chạy quy trình, có bản sao lưu còn mới và một lần khôi phục thử đạt. Khi bản mới có lỗi, thao tác `rollback` đưa ứng dụng về một thẻ đã từng chạy mà không lùi lược đồ. Chi tiết từng lệnh nằm trong tệp `ops/deploy/README.md` của mã nguồn.
