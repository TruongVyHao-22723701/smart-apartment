<!--
Dàn ý Chương 8. Mở đầu nối chương 7.
- Kết quả đạt được theo mục tiêu
- Những việc chưa làm được
- Hạn chế của đề tài
- Hướng phát triển theo ưu tiên
- Tiểu kết
-->

# Kết luận

Chương 7 đã đánh giá hệ thống qua kiểm thử, bản chạy trực tuyến và các phép đo cho chức năng trí tuệ nhân tạo (AI). Chương này tổng kết kết quả theo mục tiêu đặt ra ở Chương 1, nêu những việc chưa làm được và các hạn chế, rồi đề xuất hướng phát triển.

## Kết quả đạt được

Về phân tích, nhóm đã xác định tác nhân, quy trình và yêu cầu có tiêu chí chấp nhận từ khảo sát ban quản lý và tài liệu quy trình. Các mô hình UML (Unified Modeling Language) và sơ đồ dữ liệu là căn cứ chung cho thiết kế, hiện thực và kiểm thử.

Về thiết kế và hiện thực, hệ thống gồm một ứng dụng máy chủ chia module theo nghiệp vụ, cơ sở dữ liệu PostgreSQL, giao diện web cho nhân viên và ứng dụng web cài được cho cư dân. Quyền truy cập gắn với vai trò, phạm vi tòa hoặc căn hộ và quan hệ cư trú còn hiệu lực. Các thao tác về tiền và quyền ra vào được lưu vết.

Về công nghệ, đề tài dùng mã QR cho ra vào và kiểm tra thiết bị, cùng mã VietQR có đối soát tự động ở chế độ giả lập. Ba chức năng AI và chức năng đọc chỉ số từ ảnh đều chạy cục bộ, có phương án làm tay và chịu một công tắc dừng chung. Trên dữ liệu tổng hợp, gợi ý phân loại và cảnh báo chỉ số nước có độ phủ cao hơn phương pháp đối chứng, còn hỏi đáp nội quy thì chưa.

Về phân tích dữ liệu, nhóm xây bộ sinh dữ liệu giả lập tất định cho 120 căn trong 24 kỳ có nhãn bất thường, các phép so sánh tiêu thụ theo kỳ và theo nhóm căn tương tự, bảng điều khiển theo vai trò và màn hình điện nước cho cư dân. Trên nhãn chèn, luật phát hiện đạt độ chính xác 0,676 và độ phủ theo sự kiện 0,87, so với 0,094 và 0,13 của baseline [@ref:notebook-phan-tich].

Về kết quả kiểm tra được, vòng nghiệp vụ từ ghi chỉ số nước đến báo cáo công nợ chạy trọn trong kiểm thử tự động. Mọi yêu cầu chức năng trong phạm vi đều có ca kiểm thử, dù chỉ một phần được kiểm đủ mọi vế. Hệ thống đã được triển khai trên hai môi trường trực tuyến có quy trình phát hành, sao lưu theo lịch và khôi phục thử.

## Những việc chưa làm được

Hai phép đo về người dùng chưa được thực hiện. Nhóm chưa đánh giá tính dễ dùng theo thang System Usability Scale (SUS) và chưa đo thời gian xử lý so với cách làm cũ. Do đó đề tài chưa trả lời được câu hỏi về giá trị thực tế, tức là ban quản lý có làm việc tốt hơn khi dùng hệ thống hay không.

Một số phần chưa được kiểm trong điều kiện thật, gồm thanh toán qua SePay, cài ứng dụng và quét camera trên điện thoại, thông báo đẩy và đọc chỉ số từ ảnh thực địa. Quay lui phiên bản trên máy chủ và tải đồng thời cũng chưa có biên bản.

Phần mô phỏng thiết bị Internet vạn vật (IoT) được loại khỏi phạm vi. Một số chức năng còn thiếu giao diện hoặc API, như tạo tòa và tầng, ghi hoàn thành rà soát cư dân trên web, và lịch chạy tự động cho cảnh báo bất thường. Xác thực nhiều yếu tố chưa được làm, và đường dùng mô hình AI bên ngoài đang bị chặn.

## Hạn chế

Hạn chế lớn nhất về nghiệp vụ là nguồn khảo sát hẹp. Chỉ một người thuộc ban quản lý trả lời bảng hỏi, nhóm không phỏng vấn thêm và không khảo sát cư dân, bảo vệ hay ban quản trị. Luồng phản ánh, quy tắc tiện ích và thẩm quyền của ban quản trị vì thế dựa một phần trên giả định, dù nhiều quy tắc đã được thiết kế thành cấu hình.

Về pháp lý, nhóm chưa đối chiếu toàn văn và hiệu lực của các văn bản được nhắc đến, nên quyển báo cáo không khẳng định hệ thống tuân thủ quy định nào. Một vấn đề còn mở, đã nêu ở Chương 2, là quyền yêu cầu xóa dữ liệu cá nhân so với nhật ký chỉ cho phép ghi thêm. Đề tài chưa giải quyết được mâu thuẫn này.

Về dữ liệu và đánh giá, toàn bộ cư dân, căn hộ và giao dịch là dữ liệu tổng hợp của hai tòa. Dữ liệu huấn luyện và dữ liệu đo AI do nhóm tự soạn hoặc tự sinh, cỡ mẫu nhỏ. Các số đo vì vậy chỉ cho phép so sánh trong điều kiện thử, còn hiệu quả với dữ liệu thật chưa được biết.

Về phân tích dữ liệu, mọi số đo đến từ dữ liệu giả lập do nhóm tự sinh với tham số giả định, chỉ có 23 sự kiện bất thường và nhiễu được chặn ở 8%. Kết quả chứng minh luật và mô hình chạy đúng thiết kế, chưa chứng minh chúng đúng với tòa nhà thật. Điện chỉ là mô phỏng, giả định căn hộ trả điện trực tiếp cho công ty điện lực, và chưa đối chiếu với hóa đơn thật. Dự báo chưa vượt rõ cách lặp lại cùng kỳ năm trước ở mọi tòa.

Về kỹ thuật, mọi thành phần chạy trên một máy chủ ảo không có máy dự phòng. Bản sao lưu nằm cùng máy chủ nếu người vận hành không chép ra ngoài, và dữ liệu phát sinh sau bản sao gần nhất, tối đa khoảng một ngày, có thể mất. Mã QR có thể bị chụp lại và không chứng minh người cầm mã là người được mời. Hệ thống cũng không điều khiển cửa, barrier hay thang máy.

## Hướng phát triển

Ưu tiên thứ nhất là xác nhận nghiệp vụ và dùng thử có kiểm soát với một ban quản lý. Trước đó cần phỏng vấn thêm nhiều vai, đối chiếu văn bản pháp luật và thống nhất cách xử lý yêu cầu xóa dữ liệu. Một đề xuất là tách thông tin định danh khỏi bản ghi nhật ký để ẩn danh hóa được hồ sơ mà vẫn giữ dấu vết nghiệp vụ, và hướng này cần được tư vấn pháp lý. Đợt dùng thử cũng là dịp đo SUS và thời gian thao tác.

Ưu tiên thứ hai là nghiệm thu những phần đã xây dựng trong điều kiện thật. Công việc gồm thử SePay ở chế độ thử nghiệm trước khi dùng tiền thật, quét mã và cài ứng dụng trên điện thoại Android và iPhone, bổ sung cách giải mã cho trình duyệt thiếu hỗ trợ, và chạy thử quay lui. Bản sao lưu cần được tự động chép sang nơi lưu trữ khác, và tài khoản đặc quyền nên có xác thực nhiều yếu tố.

Ưu tiên thứ ba là hoàn thiện các chức năng còn dở. Nhóm cần bổ sung giao diện quản lý cấu trúc tòa nhà, sửa các lỗi hiển thị còn mở và viết thêm kiểm thử cho những vế yêu cầu chưa có bằng chứng. Với AI, các bước trước mắt là bỏ dấu khi lập chỉ mục hỏi đáp, cho cảnh báo chỉ số nước biết căn đang bỏ trống, chạy cảnh báo theo lịch và lưu gợi ý OCR để đo tỉ lệ người sửa.

Ưu tiên tiếp theo là thay dữ liệu giả lập bằng số đo thật khi có ban quản lý đồng ý dùng thử: đối chiếu số điện với hóa đơn, hiệu chỉnh các tham số giả định, đo lại độ chính xác của luật và dự báo, rồi mới cân nhắc mô hình phức tạp hơn. Việc này cần xử lý dữ liệu cá nhân theo quy định trước khi thực hiện.

Ưu tiên cuối là mở rộng khi nhu cầu đã được chứng minh, như tích hợp thiết bị IoT, hỗ trợ nhiều dự án hoặc mô hình AI bên ngoài chỉ nhận dữ liệu đã che. Mỗi hạng mục làm tăng chi phí hoặc rủi ro dữ liệu nên cần được đánh giá riêng.

## Tiểu kết

Kết quả của đề tài mới được chứng minh trên dữ liệu tổng hợp và trong môi trường thử. Bước tiếp theo có ý nghĩa nhất là kiểm chứng các giả định với người dùng thật.
