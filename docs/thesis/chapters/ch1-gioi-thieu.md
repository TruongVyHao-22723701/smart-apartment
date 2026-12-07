<!--
Dàn ý chương 1
1.1 Đặt vấn đề: bối cảnh; những vướng mắc trong vận hành
1.2 Mục tiêu: mục tiêu chung; mục tiêu cụ thể
1.3 Đối tượng và phạm vi: người dùng; phạm vi chức năng; giới hạn
1.4 Phương pháp thực hiện: thu thập yêu cầu; phân tích đến đánh giá; công cụ AI hỗ trợ và phân công
1.5 Kết quả đạt được
1.6 Bố cục quyển báo cáo
Tiểu kết
-->

# Giới thiệu

Chương này trình bày lý do chọn đề tài, mục tiêu, phạm vi và phương pháp mà nhóm sử dụng để xây dựng hệ thống thông tin quản lý chung cư thông minh. Nội dung đi từ bối cảnh và vướng mắc trong vận hành đến phạm vi sản phẩm, cách làm, kết quả chính và bố cục quyển báo cáo.

## Đặt vấn đề

### Bối cảnh quản lý vận hành chung cư

Nhà chung cư là loại hình nhà ở có nhiều chủ sở hữu cùng sử dụng chung kết cấu, thang máy, hệ thống điện nước và tiện ích. Việc quản lý phần dùng chung này được pháp luật về nhà ở điều chỉnh, trong đó có Luật Nhà ở được hợp nhất tại văn bản số 79/VBHN-VPQH [@ref:vbhn79] và Thông tư 05/2024/TT-BXD của Bộ Xây dựng [@ref:tt05].

Một chung cư thường có hai tổ chức đảm nhận hai vai trò khác nhau. Ban quản trị (BQT) đại diện cho chủ sở hữu, giám sát và phê duyệt những nội dung quan trọng. Ban quản lý (BQL), hoặc đơn vị vận hành, thực hiện công việc hằng ngày như thu phí, kỹ thuật, an ninh, vệ sinh và chăm sóc cư dân.

Khối lượng công việc của BQL đa dạng và liên kết chặt với nhau. Nhân viên quản lý hồ sơ cư dân theo căn hộ, ghi chỉ số nước, lập thông báo phí, thu tiền, theo dõi công nợ, tiếp nhận phản ánh sửa chữa, bảo trì thiết bị chung và kiểm soát khách ra vào. Chỉ số nước sai chẳng hạn sẽ làm thông báo phí sai, kéo theo một lần điều chỉnh mà BQL phải giải trình.

### Những vướng mắc trong vận hành

Để tìm hiểu cách làm hiện tại, nhóm thu thập thông tin từ một phiếu khảo sát gửi ban quản lý và một tài liệu quy trình do nhân viên ban quản lý cung cấp (trình bày chi tiết ở Chương 3). Theo hai nguồn này, nhiều công việc vẫn dựa vào bảng tính, phần mềm kế toán riêng lẻ, giấy tờ, điện thoại và thông báo dán tại sảnh. Vì chỉ có một người trả lời khảo sát, nhóm coi đây là mô tả hiện trạng theo lời kể, chưa phải số liệu đo tại một dự án cụ thể.

Từ các nguồn trên, nhóm xác định bốn vướng mắc cần giải quyết. Thứ nhất, việc lập thông báo phí qua nhiều bước ghi và kiểm tra thủ công nên dễ lệch giữa chỉ số nước, số xe và biểu phí. Thứ hai, công nợ và các lần điều chỉnh khó truy vết khi dữ liệu nằm rải rác trong bảng tính. Thứ ba, phản ánh của cư dân đến từ nhiều kênh nên khó theo dõi người phụ trách, hạn xử lý và kết quả. Thứ tư, BQL khó biết cư dân đã nhận và đọc thông báo hay chưa.

Công việc tại chốt bảo vệ và hiện trường kỹ thuật cũng cần được hỗ trợ bằng việc xác nhận khách nhanh và lưu bằng chứng kiểm tra thiết bị. Mã QR và trí tuệ nhân tạo (Artificial Intelligence, AI) có thể giúp ở những điểm này, với điều kiện con người vẫn giữ quyền quyết định.

## Mục tiêu đề tài

### Mục tiêu chung

Đề tài xây dựng một hệ thống thông tin quản lý vận hành cho một dự án chung cư nhiều tòa do cùng một BQL phụ trách. Hệ thống cung cấp giao diện web cho BQL, kế toán, kỹ thuật, bảo vệ, quản trị hệ thống và BQT, cùng ứng dụng web có thể cài lên điện thoại (Progressive Web App, PWA) cho cư dân. Sản phẩm được làm theo tiêu chuẩn kỹ thuật của một hệ thống vận hành thật và được triển khai trực tuyến, nhưng chạy trên dữ liệu tổng hợp.

### Mục tiêu cụ thể

Về phân tích, nhóm xác định tác nhân, quy trình nghiệp vụ và các yêu cầu có tiêu chí chấp nhận, thể hiện bằng ngôn ngữ mô hình hóa thống nhất (Unified Modeling Language, UML) để làm căn cứ cho thiết kế và kiểm thử.

Về thiết kế, hệ thống cần một kiến trúc đủ gọn để hai sinh viên xây dựng và vận hành, nhưng vẫn chia module theo nghiệp vụ. Quyền truy cập phải gắn với vai trò, phạm vi tòa hoặc căn hộ và quan hệ cư trú còn hiệu lực. Mọi thao tác ảnh hưởng đến tiền hoặc quyền ra vào phải được lưu vết.

Về công nghệ, đề tài áp dụng mã QR cho ra vào và kiểm tra thiết bị, mã chuyển khoản VietQR cho thanh toán, và AI cho ba việc: gợi ý phân loại phản ánh, hỏi đáp nội quy có trích dẫn và cảnh báo chỉ số nước bất thường. Nhận dạng chỉ số từ ảnh đồng hồ được bổ sung như một tiện ích tùy chọn. Mỗi chức năng AI phải có cách làm thủ công thay thế khi AI tắt hoặc trả kết quả sai.

Về kết quả, nhóm đặt ba mục tiêu kiểm tra được. Hệ thống phải chạy được trọn một vòng nghiệp vụ từ ghi chỉ số nước, lập và duyệt thông báo phí, ghi thu đến báo cáo công nợ. Các yêu cầu trong phạm vi phải truy vết được từ quy trình đến kiểm thử. Hệ thống phải được triển khai trên môi trường trực tuyến có quy trình phát hành, sao lưu và khôi phục.

## Đối tượng và phạm vi

### Người dùng của hệ thống

Người dùng có tài khoản được chia thành hai nhóm lớn. Nhóm cư dân gồm chủ sở hữu, người thuê và thành viên ở cùng. Nhóm vận hành và giám sát gồm trưởng hoặc phó ban quản lý, hành chính và chăm sóc khách hàng, kế toán, thủ quỹ, kỹ thuật, bảo vệ, điều phối viên phản ánh, quản trị hệ thống và BQT. Một số bên tham gia vào nghiệp vụ nhưng không đăng nhập. Khách, người giao hàng và đội chuyển đồ chỉ sử dụng mã QR do cư dân hoặc BQL tạo. Chủ đầu tư, nhà thầu, đơn vị cấp điện nước và cơ quan nhà nước làm việc với BQL ngoài hệ thống, và BQL ghi nhận kết quả khi cần.

### Phạm vi chức năng

Phạm vi chức năng được chia thành lõi nghiệp vụ và các lớp công nghệ bổ sung, như trong [@tab:pham-vi]. Lõi nghiệp vụ được ưu tiên trước, vì các lớp QR, thanh toán và AI đều dựa trên dữ liệu mà lõi tạo ra.

Bảng: Phạm vi chức năng của đề tài {#tab:pham-vi}
| Nhóm | Nội dung | Mức hoàn thành |
|---|---|---|
| Lõi nghiệp vụ | Cư dân, căn hộ, xe và thẻ; phân quyền; chỉ số nước; thông báo phí; thu tiền, công nợ, điều chỉnh; phản ánh, sự cố khẩn; bảo trì; thông báo; tiện ích; nhật ký, báo cáo | Hoàn thành |
| Mã QR | Kiểm tra thiết bị, khách và người giao hàng, chuyển đồ và thi công, quét tại chốt | Hoàn thành, chưa thử đầy đủ trên thiết bị thật |
| Thanh toán | Mã VietQR và đối soát qua nhà cung cấp trung gian | Hoàn thành, đang chạy chế độ giả lập |
| Trí tuệ nhân tạo | Phân loại phản ánh, hỏi đáp nội quy, cảnh báo chỉ số bất thường | Hoàn thành, có phương án khi tắt AI |
| Nhận dạng ảnh | Đọc chỉ số từ ảnh đồng hồ, người xác nhận trước khi lưu | Hoàn thành, mặc định tắt |
| Phân tích vận hành | Dữ liệu giả lập 120 căn trong 24 kỳ; so sánh tiêu thụ nước và điện theo kỳ và theo nhóm căn tương tự; bảng điều khiển theo vai trò; điện nước của cư dân | Hoàn thành trên dữ liệu giả lập |
| Mô phỏng thiết bị | Sinh sự kiện thiết bị Internet vạn vật (IoT) | Loại khỏi phạm vi |

### Giới hạn và phần ngoài phạm vi

Hệ thống mô phỏng một dự án gồm hai tòa nhà, toàn bộ dữ liệu cư dân, căn hộ và tài chính là dữ liệu tổng hợp. Hệ thống đã được đưa lên máy chủ trực tuyến nhưng chưa được dùng thử với một BQL hay cư dân thật. Vì vậy, các nhận xét về hiệu quả trong quyển báo cáo chỉ có giá trị trên dữ liệu mô phỏng.

Mức độ dễ dùng theo thang System Usability Scale (SUS) và thời gian xử lý so với cách làm cũ chưa được đo. Chức năng thanh toán chưa chạy với giao dịch tiền thật. Những điểm này được nhắc lại ở Chương 7 và Chương 8.

Đề tài không thực hiện tiền điện sinh hoạt, hóa đơn thuế và kế toán thuế, quản lý quỹ bảo trì và biểu quyết của hội nghị nhà chung cư. Nhận diện biển số hoặc khuôn mặt và điều khiển cửa, barrier, thang máy cũng nằm ngoài phạm vi. Hệ thống không thay thế thủ tục đăng ký cư trú với cơ quan nhà nước.

## Phương pháp thực hiện

### Thu thập yêu cầu

Nhóm thu thập yêu cầu bằng một bảng hỏi gửi ban quản lý ngày 17/10/2026. Phiếu được một người giữ chức trưởng hoặc phó ban quản lý, có 5 đến 10 năm kinh nghiệm, trả lời. Bên cạnh đó, nhóm sử dụng một tài liệu quy trình làm việc do nhân viên ban quản lý cung cấp để hiểu cơ cấu tổ chức và công việc kỹ thuật, sửa chữa, vệ sinh.

Cách thu thập này có hạn chế rõ ràng vì chỉ có một người trả lời và nhóm không phỏng vấn thêm được. Ở những điểm hai nguồn chưa trả lời, nhóm đặt giả định, thiết kế các tham số thành cấu hình để thay đổi được, và ghi rõ đó là giả định.

### Phân tích, thiết kế, hiện thực và đánh giá

Nhóm thực hiện đề tài theo trình tự phân tích nghiệp vụ, đặc tả yêu cầu, mô hình hóa, thiết kế, hiện thực rồi đánh giá, và rà soát kết quả mỗi bước trước khi đi tiếp. Khi hiện thực, sản phẩm được xây dựng tăng dần theo từng nhóm nghiệp vụ, mỗi phần làm trọn từ cơ sở dữ liệu đến giao diện. Mã nguồn được quản lý bằng Git; mỗi thay đổi phải qua kiểm thử tự động và rà soát trước khi hợp nhất. Đánh giá gồm kiểm thử chức năng, kiểm thử phân quyền, kiểm thử luồng trên bản trực tuyến và đo các chức năng AI trên bộ dữ liệu tổng hợp.

### Công cụ AI hỗ trợ và phân công

Nhóm sử dụng các trợ lý lập trình dựa trên AI để hỗ trợ nghiên cứu, soạn thảo tài liệu, viết mã và rà soát chéo. Nhóm là người đặt yêu cầu, ra quyết định và duyệt kết quả. Việc dùng AI trong quá trình phát triển khác với các chức năng AI của sản phẩm và được mô tả thêm ở phụ lục.

Trương Vỹ Hào phụ trách phía máy chủ, cơ sở dữ liệu và bảo mật. Nguyễn Nhật Minh Quang phụ trách giao diện, chức năng mã QR, đánh giá chức năng AI và kiểm thử.

## Kết quả đạt được

Về phân tích và thiết kế, nhóm đã hoàn thành đặc tả yêu cầu cho mười sáu quy trình nghiệp vụ và bộ sơ đồ từ use case đến kiến trúc. Các sơ đồ chi tiết được đối chiếu với mã nguồn để phản ánh đúng hệ thống đã xây dựng.

Về sản phẩm, hệ thống gồm một ứng dụng máy chủ viết bằng NestJS, cơ sở dữ liệu PostgreSQL, ứng dụng web viết bằng React và các dịch vụ AI chạy cục bộ có công tắc ngắt chung. Theo góp ý của giảng viên hướng dẫn, hệ thống có thêm phần phân tích dữ liệu quản lý trên dữ liệu giả lập: so sánh tiêu thụ điện nước theo kỳ và theo nhóm căn tương tự, bảng điều khiển cho ban quản lý và màn hình điện nước cho cư dân, cùng báo cáo đánh giá các quy tắc phát hiện và mô hình dự báo. Hệ thống được triển khai trên hai môi trường trực tuyến, một để thử nghiệm và một để trình diễn chính thức, cùng có sao lưu hằng ngày và đã diễn tập khôi phục. Các luồng nghiệp vụ chính được kiểm thử trên bản trực tuyến; kết quả và các điểm còn thiếu được trình bày ở Chương 7.

## Bố cục quyển báo cáo

Quyển báo cáo gồm tám chương theo mẫu của Khoa, được tóm tắt trong [@tab:bo-cuc].

Bảng: Bố cục các chương của quyển báo cáo {#tab:bo-cuc}
| Chương | Tên chương | Nội dung chính |
|---|---|---|
| 1 | Giới thiệu | Bối cảnh, mục tiêu, phạm vi, phương pháp, kết quả |
| 2 | Cơ sở lý thuyết | Nghiệp vụ, pháp lý, mô hình hóa, kiến trúc, bảo mật, AI, mã QR |
| 3 | Phân tích yêu cầu | Thu thập yêu cầu, tác nhân, quy trình, use case, yêu cầu |
| 4 | Thiết kế hệ thống | Kiến trúc, cơ sở dữ liệu, giao diện lập trình, bảo mật, giao diện |
| 5 | Giải pháp công nghệ | AI, mã QR, thanh toán, việc nền, thông báo đẩy, sao lưu |
| 6 | Hiện thực và triển khai | Công nghệ sử dụng, chức năng theo vai trò, triển khai |
| 7 | Đánh giá và thảo luận | Kiểm thử, mức đáp ứng yêu cầu, đánh giá AI, ưu và nhược điểm |
| 8 | Kết luận | Kết quả, hạn chế, hướng phát triển |

## Tiểu kết chương

Chương này đã nêu bốn vướng mắc trong quản lý vận hành chung cư và mục tiêu xây dựng hệ thống thông tin kết hợp mã QR, AI cho dự án mô phỏng hai tòa. Trước khi phân tích yêu cầu, Chương 2 trình bày các khái niệm, chuẩn và khung pháp lý làm nền cho đề tài.
