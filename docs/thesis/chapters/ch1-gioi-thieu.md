<!--
Dàn ý chương 1 (W1)
1.1 Đặt vấn đề: 1.1.1 Bối cảnh quản lý chung cư ở Việt Nam; 1.1.2 Vấn đề của cách vận hành hiện nay
1.2 Mục tiêu: 1.2.1 Mục tiêu chung; 1.2.2 Mục tiêu cụ thể
1.3 Đối tượng và phạm vi: 1.3.1 Người dùng; 1.3.2 Phạm vi chức năng; 1.3.3 Giới hạn và phần ngoài phạm vi
1.4 Phương pháp thực hiện: 1.4.1 Quy trình; 1.4.2 AI hỗ trợ phát triển; 1.4.3 Phân công
1.5 Kết quả đạt được
1.6 Bố cục quyển báo cáo
Tiểu kết
Nguồn: research/proposal/de-xuat-pham-vi-v1.md; docs/analysis/business-domain-and-boundary-v0.1.md §3, §15, §16; docs/plan/STATE.md; SRS §1, §9.
-->

# Giới thiệu

Chương này trình bày lý do chọn đề tài, mục tiêu, phạm vi và cách nhóm thực hiện hệ thống thông tin quản lý chung cư thông minh. Phần đầu mô tả bối cảnh và những vướng mắc trong vận hành chung cư. Phần sau nêu đối tượng sử dụng, ranh giới của sản phẩm, phương pháp làm việc, kết quả tóm tắt và bố cục của toàn quyển.

## Đặt vấn đề

### Bối cảnh quản lý chung cư ở Việt Nam

Nhà chung cư là loại hình nhà ở có nhiều chủ sở hữu cùng dùng chung phần hạ tầng, thang máy, hệ thống điện nước và các tiện ích. Việc vận hành phần dùng chung này do pháp luật về nhà ở điều chỉnh, trong đó Luật Nhà ở được hợp nhất trong văn bản số 79/VBHN-VPQH [@ref:vbhn79] và Thông tư 05/2024/TT-BXD của Bộ Xây dựng [@ref:tt05] là hai văn bản mà nhóm ghi nhận trong phụ lục pháp lý của đề tài. Nhóm chỉ liệt kê các văn bản này để xác định phạm vi liên quan, chưa đọc toàn văn từng điều khoản và không tuyên bố hệ thống tuân thủ văn bản nào (quyết định D-156).

Theo các tài liệu nhóm thu thập ở giai đoạn khảo sát, một dự án chung cư thường có hai nhóm tổ chức với vai trò khác nhau. Ban quản trị (BQT) đại diện cho chủ sở hữu, giám sát và phê duyệt các nội dung quan trọng. Ban quản lý (BQL) hoặc đơn vị vận hành thực hiện công việc hằng ngày như thu phí, kỹ thuật, bảo vệ và chăm sóc khách hàng. Đây là mô tả làm việc rút từ khảo sát và báo cáo tham khảo, nên nhóm gắn nhãn SOURCE CLAIM và chưa coi là kết luận pháp lý.

Khối lượng công việc của BQL khá đa dạng: quản lý hồ sơ cư dân theo từng căn hộ, ghi chỉ số nước, lập thông báo phí, thu tiền và theo dõi công nợ, tiếp nhận phản ánh sửa chữa, bảo trì thiết bị chung, kiểm soát khách ra vào và thông báo đến cư dân. Mỗi nhóm việc có người phụ trách riêng và liên quan chặt chẽ với nhóm khác. Chỉ số nước sai làm thông báo phí sai, thông báo sai kéo theo điều chỉnh, và điều chỉnh phải để lại vết để có thể giải trình.

### Vấn đề của cách vận hành hiện nay

Dữ liệu khảo sát mà nhóm có là phiếu trả lời của một phía, cùng một quy trình nội bộ chưa rõ thời điểm hiệu lực. Vì vậy nhóm gọi mô tả hiện trạng là quy trình theo khảo sát (as-reported) chứ không gọi là hiện trạng đã xác thực. Theo nguồn này, nhiều bước vẫn dùng bảng tính, phiếu giấy, điện thoại và thông báo dán tại sảnh. Nhóm xem đó là giả định làm việc có căn cứ, không phải số liệu đo được tại một BQL cụ thể.

Từ các nguồn trên, nhóm xác định bốn vướng mắc điển hình. Thứ nhất, việc lập thông báo phí nhiều bước kiểm tra thủ công nên dễ lệch giữa chỉ số nước, số xe và biểu phí. Thứ hai, công nợ và các lần điều chỉnh khó truy vết khi chỉ nằm trong bảng tính. Thứ ba, phản ánh của cư dân đi qua nhiều kênh, khó theo dõi hạn xử lý và xác nhận kết quả. Thứ tư, thông tin đến cư dân không cho biết người nhận đã đọc hay chưa, còn việc kiểm soát khách ra vào dựa vào sổ tay tại chốt bảo vệ.

Nhu cầu trên khớp với các nhóm chức năng mà những phần mềm quản lý tòa nhà hiện có đều cung cấp, như hồ sơ cư dân, thông báo phí, phản ánh và thông báo (xem mục khảo sát hệ thống tương tự ở Chương 2). Phần chưa được các sản phẩm đó mô tả rõ, hoặc chỉ có tài liệu quảng bá, là việc đưa mã QR và trí tuệ nhân tạo vào luồng nghiệp vụ mà vẫn giữ quyền quyết định cho người. Đây là khoảng trống mà đề tài chọn để làm, trên nền một lõi nghiệp vụ hoàn chỉnh.

## Mục tiêu

### Mục tiêu chung

Đề tài xây dựng một hệ thống thông tin quản lý vận hành cho một dự án chung cư gồm nhiều tòa, dùng chung một BQL. Hệ thống có giao diện web cho BQL, kế toán, kỹ thuật và BQT, cùng ứng dụng web có thể cài như ứng dụng di động (PWA) cho cư dân và bảo vệ. Sản phẩm được làm theo tiêu chuẩn kỹ thuật của một hệ thống chạy thật, triển khai trực tuyến và sẵn sàng thử nghiệm, nhưng chạy trên dữ liệu tổng hợp (quyết định D-116).

### Mục tiêu cụ thể

Về phân tích, nhóm cần xác lập quy trình nghiệp vụ, tác nhân, yêu cầu chức năng và phi chức năng có thể kiểm chứng, kèm tiêu chí chấp nhận. Về thiết kế, nhóm cần một kiến trúc đủ nhỏ để hai sinh viên vận hành, nhưng vẫn tách module rõ, phân quyền theo vai trò và theo phạm vi, và lưu vết mọi thao tác ảnh hưởng đến tiền hoặc quyền. Về công nghệ, nhóm cần đưa QR và AI vào đúng chỗ của quy trình, với phương án thay thế khi AI tắt hoặc sai.

Về kết quả cuối, nhóm đặt ba cam kết có thể kiểm tra. Hệ thống chạy được một vòng nghiệp vụ khép kín, từ chỉ số nước đến thông báo phí, ghi thu và báo cáo nợ. Mọi chức năng đã nêu trong phạm vi đều có truy vết từ quy trình tới yêu cầu, thiết kế, mã nguồn và kiểm thử. Hệ thống được triển khai trên hai môi trường riêng (thử nghiệm và chính thức) với quy trình phát hành và quay lui có kiểm soát.

## Đối tượng và phạm vi

### Người dùng của hệ thống

Hệ thống phục vụ mười hai nhóm tác nhân có thể có tài khoản, được mô tả kỹ ở Chương 3. Nhóm cư dân gồm chủ sở hữu, người thuê và thành viên ở cùng. Nhóm vận hành gồm trưởng hoặc phó BQL, hành chính và chăm sóc khách hàng, kế toán, thủ quỹ, kỹ thuật, bảo vệ, điều phối viên phản ánh và quản trị hệ thống. BQT là nhóm giám sát, có tài khoản để xem báo cáo tổng hợp và thực hiện bước duyệt khi luồng tương ứng được bật.

Ngoài ra còn các bên không đăng nhập: khách, người giao hàng và đội chuyển đồ chỉ cầm mã QR do cư dân hoặc BQL tạo, còn chủ đầu tư, nhà thầu và cơ quan nhà nước làm việc với BQL ngoài hệ thống. Nhóm tách BQT khỏi BQL ngay từ mô hình phân quyền. BQT không mặc nhiên có quyền sửa dữ liệu vận hành.

### Phạm vi chức năng

Phạm vi chức năng gồm lõi nghiệp vụ, lớp QR và lớp AI, được đề xuất ở giai đoạn đầu rồi chốt qua các cổng duyệt (Bảng [@tab:pham-vi]).

Bảng: Phạm vi chức năng của đề tài và trạng thái cuối {#tab:pham-vi}

| Nhóm | Nội dung | Trạng thái |
|---|---|---|
| Lõi nghiệp vụ | Cư dân và căn hộ, xe/thẻ, phân quyền, cấu hình có ngày hiệu lực, chỉ số nước, thông báo phí, thu tiền và công nợ, điều chỉnh, phản ánh, sự cố khẩn, bảo trì, thông báo, đặt tiện ích, nhật ký và báo cáo | Hoàn thành, đã triển khai |
| Lớp QR | QR checkpoint thiết bị, QR khách/shipper, chuyển đồ và thi công, quét tại chốt bảo vệ | Hoàn thành ở mức giả lập chốt |
| Lớp AI | A1 phân loại phản ánh, A2 hỏi đáp nội quy có trích dẫn, A3 bất thường chỉ số nước | Hoàn thành, có baseline khi AI tắt |
| OCR | Đọc số đồng hồ từ ảnh, người xác nhận trước khi lưu | Có, mặc định tắt |
| Thanh toán QR | VietQR và đối soát qua nhà cung cấp, chế độ mô phỏng mặc định | Có, chưa chạy với nhà cung cấp thật |
| IoT giả lập | Simulator sự kiện thiết bị | Đã cắt (D-117) |

Cách chia này kế thừa đề xuất phạm vi ban đầu [@ref:proposal], nơi lõi nghiệp vụ là đợt bắt buộc và các lớp còn lại có thứ tự cắt khi thiếu thời gian. Thứ tự đó giúp nhóm giữ lõi nghiệp vụ nguyên vẹn khi phải bỏ phần IoT.

### Giới hạn và phần ngoài phạm vi

Hệ thống chạy trên hai tòa với dữ liệu tổng hợp, không có cư dân thật và không có dữ liệu cá nhân thật. Hệ thống đã được đưa lên môi trường trực tuyến nhưng chưa thử nghiệm với một BQL hay nhóm cư dân thực tế, nên mọi nhận xét về hiệu quả vận hành trong quyển báo cáo là kết quả trên dữ liệu mô phỏng. Các chỉ số như mức độ hài lòng người dùng hay thời gian xử lý so với cách làm cũ chưa được đo, và quyển báo cáo ghi rõ đó là hạn chế.

Những việc nằm ngoài phạm vi gồm tiền điện sinh hoạt, hóa đơn thuế và kế toán thuế, quỹ bảo trì và biểu quyết của hội nghị nhà chung cư, nhận diện biển số hoặc khuôn mặt, điều khiển barrier, khóa hay thang máy, và việc thay thế đăng ký cư trú của nhà nước. Thanh toán thật qua nhà cung cấp chỉ được thiết kế và cấu hình, còn việc chạy ở chế độ tiền thật chưa thực hiện trong thời gian làm đề tài.

## Phương pháp thực hiện

### Quy trình từ phân tích đến kiểm thử

Nhóm làm việc theo chuỗi các sản phẩm trung gian, mỗi sản phẩm là đầu vào của bước sau. Bước một là nghiên cứu nghiệp vụ và hệ thống tương tự, cho ra bảng ranh giới và danh mục tác nhân. Bước hai là phân tích yêu cầu: danh mục quy trình P-01 đến P-16, quy tắc nghiệp vụ, đặc tả yêu cầu (SRS) và tiêu chí thành công. Bước ba là mô hình hóa bằng UML, chốt ở cổng duyệt thứ nhất.

Sau đó nhóm quyết định kiến trúc ở cổng thứ hai, thiết kế chi tiết ở cổng thứ ba và lập kế hoạch giao hàng theo lát cắt ở cổng thứ tư. Mỗi lát cắt (slice) là một nhóm chức năng làm trọn từ cơ sở dữ liệu đến giao diện, có kiểm thử và được hợp nhất vào nhánh chính qua pull request. Cổng kiểm tra tự động trên GitHub Actions là căn cứ cuối cùng cho việc hợp nhất.

Mọi quyết định được ghi vào nhật ký quyết định với mã D-xxx, và mọi thay đổi yêu cầu sau khi duyệt đi qua một phiếu thay đổi (CR). Nhóm giữ nhãn FACT, SOURCE CLAIM, ASSUMPTION, PROPOSAL và APPROVED để không lẫn thông tin đã kiểm chứng với suy đoán. Cách làm này làm chậm một phần tiến độ nhưng giúp các chương sau trích được nguồn rõ ràng.

### Trí tuệ nhân tạo hỗ trợ phát triển

Nhóm dùng trợ lý AI (Claude Code và Codex) trong nghiên cứu, soạn tài liệu, viết mã và rà soát chéo. Người trong nhóm là bên đề ra yêu cầu, quyết định và duyệt; trợ lý chuẩn bị bản nháp và thực hiện các việc lặp lại. Mỗi pull request ghi rõ phần đã thử và bỏ, cùng thay đổi về ràng buộc, để phiên làm việc sau không lặp lại hướng đã loại.

Việc dùng AI trong phát triển khác với AI là chức năng của sản phẩm. Ở sản phẩm, AI chỉ gợi ý và người dùng quyết định. Phụ lục của quyển báo cáo mô tả phương pháp làm việc có AI, gồm phân quyền giữa các phiên, quy tắc hợp nhất và các bài học rút ra.

### Phân công

Theo quyết định D-136, Trương Vỹ Hào phụ trách phần phía máy chủ, dữ liệu và bảo mật. Nguyễn Nhật Minh Quang phụ trách giao diện, QR, đánh giá các chức năng AI và kiểm thử. Quyển báo cáo trình bày theo cùng cách chia này ở các chương thiết kế và đánh giá.

## Kết quả đạt được

Về tài liệu phân tích, nhóm có mười sáu quy trình nghiệp vụ, năm mươi use case (trong đó UC-48 về IoT giả lập bị cắt), 147 yêu cầu chức năng trong phạm vi (cộng bốn yêu cầu mô phỏng đã cắt), mười ba yêu cầu phi chức năng và bộ tiêu chí thành công kèm kịch bản trình diễn. Bộ sơ đồ UML gồm use case, hoạt động, tuần tự, trạng thái và lớp, cùng sơ đồ chi tiết vẽ theo mã đang chạy. Phần chênh giữa sơ đồ và SRS được ghi trong mục "Lệch SRS" của từng nhóm hình.

Về sản phẩm, hệ thống gồm máy chủ NestJS trên một cơ sở dữ liệu PostgreSQL, ứng dụng web React và bộ dịch vụ AI chạy cục bộ với công tắc ngắt toàn cục. Phiên bản đóng băng vào ngày 05/12/2026 đang chạy trên hai môi trường trực tuyến, thử nghiệm và chính thức, với dữ liệu tổng hợp. Có sao lưu hằng ngày, đã diễn tập khôi phục, và quy trình phát hành thủ công kèm quay lui theo thẻ phiên bản.

Về kiểm thử, các yêu cầu được truy vết tới bộ kiểm thử tự động chạy trong cổng kiểm tra của pull request, và 15 luồng nghiệp vụ được kiểm thử trên bản trực tuyến mà không phát hiện lỗi mức Lỗi. Kết quả đo AI và OCR trên dữ liệu tổng hợp được trình bày ở Chương 7. Các hạn chế nêu ở mục 1.3.3, cùng việc chưa chạy thanh toán với nhà cung cấp thật và chưa thử trên thiết bị thật, được nhắc lại ở Chương 8.

## Bố cục quyển báo cáo

Quyển báo cáo gồm tám chương theo mẫu của Khoa (Bảng [@tab:bo-cuc]). Các chương đầu đặt nền cho phân tích, các chương giữa là thiết kế và hiện thực, hai chương cuối là đánh giá và kết luận.

Bảng: Bố cục các chương của quyển báo cáo {#tab:bo-cuc}

| Chương | Tên | Nội dung chính |
|---|---|---|
| 1 | Giới thiệu | Bối cảnh, mục tiêu, phạm vi, phương pháp, kết quả |
| 2 | Cơ sở lý thuyết | Nghiệp vụ và khung pháp lý, HTTT, UML, kiến trúc, phân quyền, AI, QR, hệ thống tương tự |
| 3 | Phân tích yêu cầu | Tác nhân, quy trình, use case, yêu cầu chức năng và phi chức năng, tiêu chí thành công |
| 4 | Thiết kế hệ thống | Kiến trúc, module, cơ sở dữ liệu, API, bảo mật, giao diện |
| 5 | Giải pháp công nghệ | AI Gateway, A1, A2, A3, OCR, QR, VietQR, việc nền, Web Push, sao lưu |
| 6 | Hiện thực và triển khai | Công nghệ, mã nguồn, các lát cắt, CI/CD, triển khai |
| 7 | Đánh giá và thảo luận | Chiến lược kiểm thử, kết quả, đánh giá AI, ưu và nhược điểm |
| 8 | Kết luận | Kết quả, hạn chế, hướng phát triển |

Chương 2 cung cấp khái niệm và chuẩn tham chiếu mà các chương sau dùng đến. Chương 3 chuyển nhu cầu vận hành đã nêu ở mục 1.1 thành yêu cầu cụ thể. Từ Chương 4, quyển báo cáo mô tả cách hệ thống đáp ứng các yêu cầu đó.

## Tiểu kết chương

Chương này đã nêu bối cảnh vận hành chung cư, bốn vướng mắc chính và mục tiêu xây dựng một hệ thống thông tin có lõi nghiệp vụ hoàn chỉnh, thêm lớp QR và AI có kiểm soát. Phạm vi được giới hạn ở hai tòa, dữ liệu tổng hợp và triển khai trực tuyến chưa thử nghiệm với người dùng thật. Chương tiếp theo trình bày cơ sở lý thuyết làm nền cho phân tích và thiết kế.
