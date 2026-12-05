<!--
Dàn ý chương 2 (W1)
2.1 Nghiệp vụ quản lý vận hành chung cư: 2.1.1 Mô hình tổ chức; 2.1.2 Các mảng nghiệp vụ
2.2 Khung pháp lý liên quan: 2.2.1 Nhà ở và giá dịch vụ; 2.2.2 Dữ liệu cá nhân và an ninh mạng; 2.2.3 Cư trú, hóa đơn và phần chưa tra (bảng, D-156)
2.3 Hệ thống thông tin và phân tích yêu cầu: 2.3.1 HTTT; 2.3.2 Phân tích yêu cầu và chất lượng (29148, 25010)
2.4 Ngôn ngữ mô hình hóa: 2.4.1 UML 2.5.1; 2.4.2 BPMN và sơ đồ quy trình; 2.4.3 ERD Crow's Foot và DBML
2.5 Kiến trúc phần mềm: 2.5.1 Modular monolith; 2.5.2 Nhất quán dữ liệu và việc nền
2.6 Phân quyền và bảo mật: 2.6.1 RBAC; 2.6.2 Chính sách theo thuộc tính và quan hệ; 2.6.3 Tách nhiệm vụ, nhật ký, ASVS
2.7 Trí tuệ nhân tạo: 2.7.1 Phân loại văn bản; 2.7.2 RAG; 2.7.3 Bất thường; 2.7.4 OCR; 2.7.5 Người quyết định
2.8 QR và VietQR: 2.8.1 Mã QR; 2.8.2 VietQR và đối soát
2.9 Hệ thống tương tự (chỉ nguồn kiểm chứng được)
Tiểu kết
Nguồn pháp lý: docs/reports/legal-appendix-v0.1.md (D-156). Không tuyên bố tuân thủ.
-->

# Cơ sở lý thuyết

Chương này tập hợp các khái niệm, chuẩn và khung pháp lý mà phân tích và thiết kế ở các chương sau dựa vào. Phần đầu nói về nghiệp vụ quản lý vận hành chung cư và các văn bản pháp luật liên quan. Phần giữa trình bày hệ thống thông tin, các ký pháp mô hình hóa và nguyên lý kiến trúc, phân quyền. Phần cuối giới thiệu các kỹ thuật AI, mã QR và thanh toán VietQR mà hệ thống sử dụng, rồi khảo sát những sản phẩm tương tự.

## Nghiệp vụ quản lý vận hành chung cư

### Mô hình tổ chức

Một dự án chung cư gồm một hoặc nhiều tòa, mỗi tòa có nhiều tầng và căn hộ. Căn hộ là đơn vị gắn với diện tích, chỉ số nước, số xe và công nợ, còn con người gắn với căn hộ thông qua quan hệ cư trú là chủ sở hữu, người thuê hoặc người ở cùng. Nhóm tách ba khái niệm cá nhân, quan hệ cư trú và tài khoản ứng dụng, vì một người có thể đứng ở nhiều căn và quan hệ có thời hạn.

Về tổ chức, các tài liệu khảo sát phân biệt BQT là đại diện của chủ sở hữu với BQL là bộ phận vận hành. Chủ đầu tư bàn giao và bảo hành phần chung trong một giai đoạn, còn đơn vị vận hành có thể là công ty được BQT ký hợp đồng. Các mô tả này là SOURCE CLAIM, chưa đối chiếu với văn bản pháp luật gốc. Hệ thống vì vậy cho phép bật hoặc tắt bước duyệt của BQT ở từng luồng thay vì cố định thẩm quyền.

### Các mảng nghiệp vụ

Nghiệp vụ vận hành chia thành sáu mảng. Mảng cư trú quản lý hồ sơ căn hộ, quan hệ cư trú, xe và thẻ. Mảng tài chính gồm chỉ số nước, thông báo phí, thu tiền, công nợ và điều chỉnh. Mảng kỹ thuật gồm phản ánh, sự cố khẩn, tài sản và bảo trì định kỳ.

Ba mảng còn lại là truyền thông, ra vào và giám sát. Truyền thông gồm thông báo theo phạm vi và đặt tiện ích chung. Ra vào gồm mã QR cho khách, người giao hàng, chuyển đồ và thi công. Giám sát gồm nhật ký thao tác và báo cáo. Chương 3 mô tả từng mảng thành quy trình P-01 đến P-16.

Điểm chung của các mảng là cần lưu vết. Với tiền, nguyên tắc kế toán quen thuộc là không xóa bút toán đã ghi mà chỉ đảo hoặc điều chỉnh bằng bút toán mới. Hệ thống áp nguyên tắc đó cho giao dịch thu, thông báo phí đã phát hành và nhật ký.

## Khung pháp lý liên quan

### Nhà ở và giá dịch vụ

Hoạt động quản lý, sử dụng nhà chung cư chịu sự điều chỉnh của Luật Nhà ở, được hợp nhất trong văn bản số 79/VBHN-VPQH [@ref:vbhn79], và của Thông tư 05/2024/TT-BXD cùng các thông tư sửa đổi [@ref:tt05]. Các văn bản này liên quan đến cách tính phí quản lý vận hành, phí trông giữ xe, bảo trì phần sở hữu chung và hồ sơ cư dân. Về giá nước, Thông tư 145/2025/TT-BTC [@ref:tt145] hướng dẫn phương pháp định giá nước sạch do Nhà nước định giá.

Hệ thống không cố định đơn giá hay công thức trong mã nguồn. Biểu phí, bậc giá nước và các ngưỡng là cấu hình có ngày hiệu lực, lấy từ phiếu đề nghị có căn cứ. Nhờ đó khi văn bản pháp luật hoặc quyết định giá thay đổi, người có quyền chỉ cần tạo phiên bản cấu hình mới mà không sửa chương trình.

### Dữ liệu cá nhân và an ninh mạng

Khung bảo vệ dữ liệu cá nhân mà đề tài chọn (quyết định D-136) gồm Luật 91/2025/QH15 [@ref:luat91] và Nghị định 356/2025/NĐ-CP [@ref:nd356]. Luật An ninh mạng số 116/2025/QH15 [@ref:luat116] là văn bản thứ ba trong nhóm này. Nhóm ghi nhận các văn bản và gắn chúng với những yêu cầu như NFR-04 và việc lưu giữ nhật ký, nhưng chưa đối chiếu điều khoản và không đánh giá mức đáp ứng.

Vì hệ thống chỉ dùng dữ liệu tổng hợp, nguyên tắc thiết kế là tối thiểu hóa dữ liệu cá nhân và không gửi dữ liệu cư dân hoặc ảnh sang dịch vụ AI bên ngoài (quyết định D-022). Quyền yêu cầu xóa dữ liệu so với nhật ký chỉ ghi thêm là một điểm chưa có đường xử lý, được nêu như hạn chế ở Chương 8.

### Cư trú, hóa đơn và phần chưa tra

Hệ thống ghi nhận trạng thái hướng dẫn tạm trú trong phạm vi BQL và không thay thế đăng ký cư trú của nhà nước. Thông báo phí được gắn nhãn không phải hóa đơn thuế, vì hóa đơn điện tử và kế toán thuế nằm ngoài phạm vi, trong khi Nghị định 254/2026/NĐ-CP [@ref:nd254] là văn bản gần nhất về hóa đơn điện tử mà nhóm ghi nhận. Bảng [@tab:phap-ly] tóm tắt các văn bản chính và tính năng liên quan.

Bảng: Văn bản pháp luật liên quan và phạm vi ghi nhận {#tab:phap-ly}

| Văn bản | Nhóm | Tính năng liên quan |
|---|---|---|
| VBHN 79/VBHN-VPQH (Luật Nhà ở hợp nhất) | Nhà ở | Phí quản lý, phí trông giữ xe, bảo trì |
| Thông tư 05/2024/TT-BXD và các thông tư sửa đổi | Nhà ở | Phí dịch vụ, kế hoạch bảo trì, hồ sơ cư trú |
| Thông tư 145/2025/TT-BTC | Giá nước | Bậc giá nước cấu hình |
| Luật 91/2025/QH15 | Dữ liệu cá nhân | NFR-04, lưu giữ nhật ký, AI không gửi dữ liệu cư dân |
| Nghị định 356/2025/NĐ-CP | Dữ liệu cá nhân | Như dòng trên |
| Luật An ninh mạng 116/2025/QH15 | An ninh mạng | Bảo mật chung của hệ thống |
| Nghị định 254/2026/NĐ-CP | Hóa đơn điện tử | Nhãn "không phải hóa đơn" trên thông báo phí |

Phụ lục pháp lý của đề tài ghi mười ba văn bản ở mức đã mở trang chính thức, chưa đọc toàn văn và chưa xác nhận tình trạng hiệu lực. Những chủ đề chưa tra gồm Luật Cư trú 2020, quyết định giá nước của địa phương, quy định về phí trông giữ xe, pháp luật phòng cháy chữa cháy và pháp luật về giao dịch điện tử. Nhóm không tư vấn pháp lý và không tuyên bố hệ thống tuân thủ bất kỳ văn bản nào (quyết định D-156).

## Hệ thống thông tin và phân tích yêu cầu

### Hệ thống thông tin quản lý

Hệ thống thông tin quản lý là tập hợp con người, quy trình, dữ liệu và công nghệ phối hợp để thu thập, xử lý và phân phối thông tin hỗ trợ điều hành tổ chức [@ref:laudon]. Với một BQL chung cư, thông tin cần quản lý gồm hồ sơ căn hộ, số liệu tiêu thụ, khoản phải thu và yêu cầu dịch vụ. Hệ thống tốt phải bảo đảm dữ liệu có một nguồn đúng duy nhất và mọi thay đổi có người chịu trách nhiệm.

Giáo trình phân tích thiết kế hệ thống đi theo chuỗi xác định nhu cầu, mô hình hóa quy trình và dữ liệu, thiết kế, hiện thực rồi đánh giá [@ref:kendall]. Phân tích thiết kế hướng đối tượng bổ sung cách nhìn từ lớp khái niệm, hành vi và trách nhiệm của từng đối tượng, với use case làm đơn vị mô tả yêu cầu [@ref:larman]. Đề tài theo chuỗi này nhưng rút ngắn bằng cách chia sản phẩm thành các lát cắt chức năng, mỗi lát làm trọn từ dữ liệu đến giao diện.

### Phân tích yêu cầu và chất lượng

Về tài liệu yêu cầu, nhóm tham chiếu cấu trúc của ISO/IEC/IEEE 29148 ở mức chọn lọc [@ref:iso29148]. Mỗi yêu cầu chức năng có mã (FR), có tiêu chí chấp nhận viết theo dạng Given, When, Then và có truy vết về quy trình, quy tắc nghiệp vụ và tiêu chí thành công. Cách này làm cho yêu cầu kiểm chứng được và cho phép kiểm tra tự động xem còn yêu cầu nào thiếu tiêu chí.

Yêu cầu phi chức năng được nhóm theo mô hình chất lượng của ISO/IEC 25010 [@ref:iso25010], gồm tám đặc tính: tính phù hợp chức năng, hiệu quả hiệu năng, tương thích, khả năng sử dụng, độ tin cậy, bảo mật, khả năng bảo trì và tính khả chuyển. Đề tài không dùng đủ tám nhóm mà chọn những nhóm gắn với rủi ro của hệ thống như bảo mật, toàn vẹn dữ liệu, sao lưu và khả năng kiểm thử. Chuẩn này chỉ là khung tham chiếu, nhóm không tuyên bố đạt chứng nhận.

## Ngôn ngữ mô hình hóa

### UML 2.5.1

Ngôn ngữ mô hình hóa thống nhất (Unified Modeling Language, UML) phiên bản 2.5.1 của Object Management Group định nghĩa mười bốn loại sơ đồ, chia thành nhóm cấu trúc và nhóm hành vi [@ref:uml]. Đề tài dùng năm loại. Sơ đồ use case mô tả mục tiêu của tác nhân với hệ thống, sơ đồ lớp thể hiện khái niệm miền, sơ đồ hoạt động có làn bơi mô tả luồng xử lý, sơ đồ tuần tự mô tả thông điệp giữa các thành phần và sơ đồ trạng thái mô tả vòng đời đối tượng.

Nhóm giữ các điểm ký pháp dễ sai. Tác nhân nằm ngoài ranh giới hệ thống, use case là mục tiêu chứ không phải màn hình, và sơ đồ hoạt động có nút đầu, nút cuối, điều kiện rẽ nhánh. Nguồn của mọi sơ đồ UML là tệp PlantUML, ảnh được xuất từ đó (Hình [@fig:uml-mau]).

![Ví dụ sơ đồ use case: phân cấp tác nhân cư dân thành chủ sở hữu, người thuê và thành viên ở cùng](../../diagrams/svg/uc-g0.svg){#fig:uml-mau}

Sơ đồ trạng thái dùng cho các đối tượng có vòng đời rõ, như lượt đặt tiện ích trong Hình [@fig:st-mau]. Trạng thái và điều kiện chuyển được dùng làm cơ sở cho kiểm thử các ca biên.

![Ví dụ sơ đồ trạng thái: vòng đời lượt đặt tiện ích theo mã đang chạy](../../diagrams/detail/png/st-amenity-booking.png){#fig:st-mau}

### BPMN và sơ đồ quy trình

Ký pháp mô hình quy trình nghiệp vụ BPMN 2.0 được chuẩn hóa thành ISO/IEC 19510 [@ref:bpmn]. Ký pháp này có sự kiện, nhiệm vụ, cổng rẽ nhánh và làn bơi, phù hợp để người nghiệp vụ đọc được quy trình. Đề tài không dựng mô hình BPMN đầy đủ. Quy trình P-01 đến P-16 được vẽ bằng sơ đồ hoạt động UML có làn bơi, cùng ý tưởng về làn và cổng nhưng chung một ký pháp với các sơ đồ còn lại.

### ERD Crow's Foot và DBML

Mô hình thực thể liên kết do Chen đề xuất mô tả dữ liệu bằng thực thể, thuộc tính và mối quan hệ [@ref:chen]. Biến thể Crow's Foot (chân chim) biểu diễn bản số của quan hệ bằng ký hiệu ở đầu đường nối, được dùng rộng rãi cho cơ sở dữ liệu quan hệ. Lược đồ vật lý của hệ thống được viết bằng DBML và vẽ thành sơ đồ theo từng cụm module (Hình [@fig:erd-mau]).

![Ví dụ sơ đồ thực thể liên kết Crow's Foot: cụm bảng của module QR](../../diagrams/detail/png/erd-qr.png){#fig:erd-mau}

## Kiến trúc phần mềm

### Modular monolith

Kiến trúc nguyên khối chia module (modular monolith) đóng gói toàn bộ ứng dụng thành một đơn vị triển khai, nhưng chia mã bên trong thành các module có ranh giới và giao diện rõ ràng. Newman phân tích rằng vi dịch vụ giải quyết bài toán quy mô tổ chức và triển khai độc lập, nhưng kéo theo chi phí vận hành và nhất quán dữ liệu phân tán [@ref:newman]. Với một nhóm hai người và một máy chủ, nguyên khối chia module là điểm cân bằng hợp lý.

Ý tưởng chia module bám theo ranh giới nghiệp vụ lấy từ thiết kế hướng miền, nơi mỗi miền con có mô hình và ngôn ngữ riêng [@ref:evans]. Trong đề tài, ranh giới đó là các module cư trú, phí, chỉ số nước, thu tiền, phản ánh, bảo trì, QR, thông báo, đặt tiện ích và AI. Quy tắc phụ thuộc giữa các lớp có công cụ kiểm tra tự động. Quyết định kiến trúc được ghi dạng ADR (architecture decision record), mỗi bản ghi nêu bối cảnh, lựa chọn và hệ quả [@ref:nygard].

### Nhất quán dữ liệu và việc nền

Một cơ sở dữ liệu quan hệ duy nhất cho phép dùng giao dịch ACID ở những chỗ cần toàn vẹn, như ghi thu tiền, giảm số lượt QR và giữ chỗ tiện ích [@ref:fowler]. Giao dịch bảo đảm một thao tác hoặc ghi đủ hoặc không ghi gì. Cách này tránh được sự phức tạp của giao dịch phân tán.

Với việc chạy nền như gửi thông báo, khớp thanh toán hay dọn dữ liệu, một hàng đợi đặt ngay trong cơ sở dữ liệu cho phép ghi việc cần làm cùng giao dịch với dữ liệu nghiệp vụ. Bộ xử lý phải idempotent, nghĩa là xử lý lại cùng một việc không tạo thêm kết quả, vì không có cơ chế nào bảo đảm một thông điệp chỉ được giao đúng một lần. Nhóm không dùng Redis, Kafka hay nền tảng điều phối container, một ràng buộc đã được duyệt ở cổng thiết kế.

## Phân quyền và bảo mật

### Kiểm soát truy cập theo vai trò

Kiểm soát truy cập theo vai trò (RBAC) gán quyền cho vai trò, rồi gán vai trò cho người dùng. Họ mô hình của Sandhu và cộng sự gồm lõi RBAC, phân cấp vai trò và ràng buộc [@ref:sandhu], còn chuẩn đề xuất của NIST thêm tách nhiệm vụ tĩnh và động [@ref:ferraiolo]. Ưu điểm là bảng quyền gọn, dễ kiểm toán.

RBAC thuần chưa đủ cho chung cư, vì cùng vai Kế toán nhưng chỉ được thao tác trong tòa mình, còn cư dân chỉ thấy căn mình có quan hệ cư trú còn hiệu lực. Nhóm vì vậy dùng quyền là tích của vai trò, phạm vi tòa hoặc căn và quan hệ hiệu lực. Ma trận quyền của hệ thống được viết thành dữ liệu và chạy bộ kiểm thử quyền trên đó.

### Chính sách theo thuộc tính và quan hệ

Kiểm soát truy cập theo thuộc tính (ABAC) quyết định dựa trên thuộc tính của người dùng, tài nguyên và ngữ cảnh [@ref:abac]. Phần phạm vi tòa và quan hệ cư trú trong hệ thống thuộc về hướng này. Việc kiểm tra luôn thực hiện ở máy chủ, giao diện ẩn nút chỉ để thuận tiện.

Một nguyên tắc khác là khi cư dân truy cập mã dữ liệu của căn không thuộc mình, hệ thống trả về không tồn tại thay vì từ chối, để không lộ sự tồn tại của dữ liệu. Nhóm áp dụng nguyên tắc này cho phí, công nợ, phản ánh, đặt tiện ích và xe.

### Tách nhiệm vụ, nhật ký và danh sách kiểm bảo mật

Tách nhiệm vụ (separation of duties) yêu cầu hai người khác nhau cho các bước lập và duyệt, một ý tưởng có từ mô hình toàn vẹn của Clark và Wilson [@ref:clark]. Hệ thống áp dụng cho thông báo phí, điều chỉnh, quan hệ cư trú, đăng ký xe và đính chính chỉ số, với cấu hình bật hoặc tắt. Nhật ký thao tác chỉ ghi thêm, không có chức năng sửa hay xóa.

Về kiểm thử bảo mật, nhóm chọn một tập con của OWASP Application Security Verification Standard [@ref:asvs] làm danh sách kiểm, gồm xác thực, quản lý phiên, kiểm soát truy cập, xác thực đầu vào và ghi nhật ký. Mức này không phải chứng nhận. Mật khẩu được lưu dạng băm có muối, tài khoản bị khóa tạm sau nhiều lần sai và phiên có thời hạn.

## Trí tuệ nhân tạo trong hệ thống

### Phân loại văn bản

Phân loại văn bản gán nhãn cho một đoạn văn như nhóm sự cố hay mức ưu tiên. Với tiếng Việt, các mô hình ngôn ngữ huấn luyện trước như PhoBERT là hướng tiêu biểu [@ref:phobert], còn luật từ khóa là baseline đơn giản và minh bạch. Nhóm giữ luật từ khóa luôn sẵn sàng, để hệ thống chạy được khi mô hình AI tắt hoặc lỗi.

Chỉ số đánh giá dùng macro-F1, tức trung bình điểm F1 của từng lớp, để lớp hiếm không bị che bởi lớp phổ biến [@ref:sokolova]. Với phản ánh, recall của ca khẩn quan trọng hơn độ chính xác chung. Ca khẩn được thiết kế đi luồng riêng, không chờ mô hình.

### Sinh văn bản có truy hồi

Sinh văn bản có truy hồi (retrieval-augmented generation, RAG) kết hợp bước tìm đoạn tài liệu liên quan với bước sinh câu trả lời dựa trên các đoạn đó [@ref:lewis]. Ưu điểm là câu trả lời có nguồn dẫn và nội dung có thể cập nhật bằng cách đổi tài liệu, không phải huấn luyện lại. Hệ thống hỏi đáp nội quy của đề tài chỉ truy hồi từ tài liệu đã duyệt và còn hiệu lực, trả lời kèm trích dẫn và từ chối khi thiếu căn cứ.

Bước truy hồi dùng tìm kiếm toàn văn của PostgreSQL [@ref:pgfts], không cần cơ sở dữ liệu vector riêng. Chất lượng truy hồi được đo bằng Recall@K và MRR, hai chỉ số quen thuộc của truy hồi thông tin [@ref:manning]. Nhóm đặt thêm yêu cầu không trả lời dữ liệu cá nhân hay công nợ của căn khác và không đưa ý kiến pháp lý.

### Phát hiện bất thường

Phát hiện bất thường tìm các điểm dữ liệu lệch khỏi mô thức thông thường. Chandola và cộng sự phân loại thành bất thường điểm, bất thường theo ngữ cảnh và bất thường tập thể [@ref:chandola]. Với chỉ số nước, số đọc giảm hoặc nhảy vượt ngưỡng là bất thường điểm, còn chuỗi tiêu thụ lệch so với lịch sử của chính căn đó là bất thường theo ngữ cảnh.

Hệ thống kết hợp quy tắc cứng với thống kê trung bình trượt và điểm z. Căn thiếu đủ số kỳ lịch sử thì không tính thống kê. Kết quả chỉ là cờ cần kiểm tra, không gọi là rò rỉ đã xác nhận, và kỹ thuật viên đóng cờ kèm kết luận.

### Nhận dạng ký tự quang học

Nhận dạng ký tự quang học (OCR) chuyển ảnh chứa chữ thành văn bản. Tesseract là một công cụ mã nguồn mở tiêu biểu, được mô tả trong bài báo của Smith [@ref:smith]. Với đồng hồ nước, ảnh có số dạng cơ khí, phản chiếu và nghiêng, nên độ chính xác phụ thuộc mạnh vào dữ liệu.

Vì thế đề tài đặt OCR sau cùng trong các chức năng AI, mặc định tắt, và luôn để người xác nhận trước khi lưu. Số sai hoặc chưa xác nhận không được lưu, và nhập tay luôn dùng được. Việc dùng ảnh có quyền sử dụng được kiểm soát để không đưa ảnh chưa rõ nguồn vào đánh giá.

### Người quyết định cuối cùng

Nguyên tắc chung cho cả bốn chức năng là AI chỉ gợi ý, người xác nhận mọi thao tác ảnh hưởng đến tiền, quyền ra vào hoặc chỉ số. Hệ thống lưu gợi ý, độ tin cậy, phiên bản mô hình và quyết định của người để sau này đánh giá. Một công tắc ngắt (kill switch) toàn cục cho phép tắt mọi chức năng AI mà nghiệp vụ thủ công vẫn chạy bình thường.

## Mã QR và thanh toán VietQR

### Mã QR

Mã QR theo chuẩn ISO/IEC 18004 là ma trận hai chiều mã hóa dữ liệu và có mã sửa lỗi [@ref:iso18004]. Mã chỉ là cách mang một chuỗi, không tự chứng minh người cầm mã là ai hay đang có mặt ở đâu. Hệ thống do đó mã hóa một định danh ngẫu nhiên, và máy chủ tra cứu để kiểm tra hạn, số lượt, cổng và trạng thái thu hồi.

Rủi ro điển hình là mã bị chụp lại và dùng trong thời hạn. Nhóm giảm rủi ro bằng hạn ngắn, giới hạn lượt, thu hồi ngay và cập nhật lượt bằng giao dịch nguyên tử, và nêu rủi ro còn lại ở Chương 8. Quét QR thiết bị chỉ mở điều kiện cho đúng checklist của người được giao, không chứng minh có mặt thật.

### VietQR và đối soát

Chuẩn mã QR thanh toán EMV cho hình thức người bán xuất mã quy định cấu trúc dữ liệu mà ứng dụng ngân hàng đọc được [@ref:emvco]. VietQR là mã chuyển khoản tại Việt Nam dùng cấu trúc tương tự, trong đó số tài khoản, số tiền và nội dung chuyển khoản được mã hóa sẵn. [[TODO: dẫn trang đặc tả VietQR của NAPAS; chưa kiểm chứng được nguồn chính thức trong lúc viết]]

Để biết tiền đã vào, hệ thống cần nhận thông báo từ ngân hàng hoặc từ nhà cung cấp trung gian. Tài liệu của SePay mô tả cơ chế webhook gửi giao dịch về hệ thống của người bán [@ref:sepay]. Đề tài xử lý webhook theo hướng xác thực, lưu sự kiện một lần, khớp qua việc nền và cho phép xử lý thủ công các trường hợp không khớp; chế độ mặc định là mô phỏng.

## Hệ thống tương tự

Nhóm khảo sát bằng tài liệu công khai của nhà cung cấp, nên kết quả là mô tả chức năng do chính nhà cung cấp công bố, chưa phải đánh giá độc lập. HomeID là phần mềm quản lý tòa nhà của một công ty Việt Nam, trang chủ nêu chức năng lập hóa đơn định kỳ, thông báo đến căn hộ, tiếp nhận phản ánh và thanh toán trực tuyến, kèm bảng giá theo căn hộ mỗi tháng [@ref:homeid]. Ứng dụng phía cư dân được cung cấp miễn phí theo trang giới thiệu.

Condo Control là sản phẩm nước ngoài với phần đặt tiện ích có khung giờ, giới hạn theo căn, thời gian đệm và sức chứa. Tài liệu hỗ trợ của hãng cho biết lượt đặt có thể tự duyệt hoặc duyệt tay, và có tùy chọn thu tiền cọc [@ref:condo]. Nhóm đối chiếu các điểm đó khi thiết kế phân hệ đặt tiện ích, nhưng quyết định không thu phí hay cọc trong hệ thống (quyết định D-025).

Bảng [@tab:so-sanh] so sánh theo nhóm chức năng, chỉ ghi những gì có trong tài liệu công khai đã dẫn. Nhóm cũng đọc tài liệu giới thiệu của một số sản phẩm khác, nhưng chúng là tài liệu quảng bá chưa kiểm chứng độc lập nên không đưa vào bảng.

Bảng: So sánh chức năng theo tài liệu công khai của nhà cung cấp {#tab:so-sanh}

| Nhóm chức năng | HomeID | Condo Control | Đề tài này |
|---|---|---|---|
| Hồ sơ cư dân, căn hộ | Có | Có | Có, kèm quan hệ cư trú có thời hạn |
| Hóa đơn, thông báo phí | Có | Không rõ trong nguồn đã dẫn | Có, lô phí qua kiểm và duyệt |
| Phản ánh, yêu cầu dịch vụ | Có | Không rõ trong nguồn đã dẫn | Có, kèm sự cố khẩn riêng |
| Đặt tiện ích | Không rõ trong nguồn đã dẫn | Có | Có, không thu phí |
| Thanh toán trực tuyến | Có | Có | VietQR, mặc định mô phỏng |
| QR khách, chuyển đồ | Không rõ trong nguồn đã dẫn | Không rõ trong nguồn đã dẫn | Có |
| AI gợi ý, hỏi đáp có nguồn | Không rõ trong nguồn đã dẫn | Không rõ trong nguồn đã dẫn | Có, người quyết định cuối |

Khoảng trống rõ nhất nằm ở cột cuối: tài liệu công khai nhóm tìm được không nêu QR ra vào có số lượt hoặc AI có kiểm soát. Nhóm không kết luận các sản phẩm đó không có chức năng này, chỉ ghi rằng nguồn đã dẫn không mô tả.

## Tiểu kết chương

Chương này đã trình bày nghiệp vụ quản lý chung cư, các văn bản pháp luật được ghi nhận mà không tuyên bố tuân thủ, và nền tảng về hệ thống thông tin, mô hình hóa, kiến trúc, phân quyền, AI, QR và VietQR. Các sản phẩm tương tự có chung lõi quản lý cư dân, phí và phản ánh, còn lớp QR và AI có kiểm soát là phần đề tài tập trung. Chương tiếp theo dùng các khái niệm này để phân tích tác nhân, quy trình và yêu cầu của hệ thống.
