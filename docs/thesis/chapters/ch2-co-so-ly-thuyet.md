<!--
Dàn ý chương 2
2.1 Nghiệp vụ quản lý vận hành chung cư: mô hình tổ chức; các mảng nghiệp vụ; đặc điểm dữ liệu
2.2 Khung pháp lý liên quan: nhà ở và giá nước; dữ liệu cá nhân và an ninh mạng; cư trú, hóa đơn và giới hạn
2.3 Hệ thống thông tin và phân tích yêu cầu: HTTT quản lý; thu thập yêu cầu; yêu cầu và chất lượng
2.4 Mô hình hóa: UML; sơ đồ quy trình và BPMN; ERD và DBML
2.5 Kiến trúc phần mềm: ứng dụng web và API; modular monolith; giao dịch và việc nền
2.6 Phân quyền và bảo mật: RBAC; thuộc tính và quan hệ; tách nhiệm vụ, nhật ký, kiểm thử bảo mật
2.7 Trí tuệ nhân tạo: phân loại văn bản; RAG; bất thường; OCR; con người quyết định
2.8 Mã QR và VietQR: mã QR; VietQR và đối soát
Tiểu kết
Nguồn pháp lý: docs/reports/legal-appendix-v0.1.md (chỉ liệt kê, không tuyên bố tuân thủ).
-->

# Cơ sở lý thuyết

Chương này trình bày các khái niệm, chuẩn kỹ thuật và khung pháp lý mà phân tích và thiết kế ở các chương sau dựa vào. Phần đầu nói về nghiệp vụ quản lý vận hành chung cư và văn bản pháp luật liên quan. Phần tiếp theo trình bày hệ thống thông tin, ngôn ngữ mô hình hóa, kiến trúc phần mềm và phân quyền. Phần cuối giới thiệu các kỹ thuật trí tuệ nhân tạo (AI), mã QR và thanh toán VietQR được dùng trong hệ thống.

## Nghiệp vụ quản lý vận hành chung cư

### Mô hình tổ chức

Một dự án chung cư gồm một hoặc nhiều tòa, mỗi tòa có nhiều tầng và căn hộ. Căn hộ là đơn vị gắn với diện tích, đồng hồ nước, phương tiện và công nợ. Con người gắn với căn hộ thông qua quan hệ cư trú, có thể là chủ sở hữu, người thuê hoặc thành viên ở cùng.

Hệ thống cần phân biệt ba khái niệm cá nhân, quan hệ cư trú và tài khoản đăng nhập. Một người có thể sở hữu nhiều căn, một căn có thể có nhiều người ở, và mỗi quan hệ có thời điểm bắt đầu và kết thúc. Nếu gộp ba khái niệm làm một, người đã chuyển đi vẫn có thể nhìn thấy dữ liệu của căn hộ cũ.

Về tổ chức, ban quản trị (BQT) đại diện cho chủ sở hữu, còn ban quản lý (BQL) hoặc đơn vị vận hành thực hiện công việc hằng ngày. Chủ đầu tư bàn giao nhà và chịu trách nhiệm bảo hành trong một thời gian. Thẩm quyền cụ thể giữa các bên có thể khác nhau giữa các dự án, nên hệ thống cho phép bật hoặc tắt bước duyệt của BQT ở từng luồng thay vì cố định.

### Các mảng nghiệp vụ

Công việc vận hành chung cư có thể chia thành sáu mảng liên kết với nhau, tóm tắt trong [@tab:mang-nv]. Ba mảng đầu tạo ra dữ liệu và dòng tiền chính, ba mảng sau hỗ trợ giao tiếp, an ninh và giám sát.

Bảng: Các mảng nghiệp vụ quản lý vận hành chung cư {#tab:mang-nv}

| Mảng | Công việc chính | Dữ liệu liên quan |
|---|---|---|
| Cư trú | Hồ sơ căn hộ, quan hệ cư trú, xe và thẻ | Căn hộ, cư dân, phương tiện |
| Tài chính | Chỉ số nước, thông báo phí, thu tiền, công nợ, điều chỉnh | Biểu phí, chỉ số, giao dịch |
| Kỹ thuật | Phản ánh, sự cố khẩn, tài sản và bảo trì định kỳ | Yêu cầu sửa chữa, thiết bị |
| Truyền thông và tiện ích | Thông báo theo phạm vi, đặt tiện ích chung | Thông báo, lịch đặt |
| Ra vào | Khách, người giao hàng, chuyển đồ, thi công | Mã QR, nhật ký ra vào |
| Giám sát | Nhật ký thao tác, báo cáo | Nhật ký, số liệu tổng hợp |

### Đặc điểm của dữ liệu vận hành

Điểm chung của các mảng nghiệp vụ là dữ liệu phải giải trình được. Với dòng tiền, thực hành kế toán quen thuộc là không xóa giao dịch đã ghi mà đảo hoặc điều chỉnh bằng giao dịch mới. Nhờ đó người kiểm tra luôn đọc được lịch sử vì sao một số dư thay đổi.

Nhiều dữ liệu cũng phụ thuộc thời gian. Đơn giá, bậc giá nước và quan hệ cư trú đều có ngày hiệu lực, nên một phép tính của kỳ cũ phải dùng đúng giá trị đang hiệu lực tại kỳ đó. Đây là lý do các tham số nghiệp vụ được lưu thành phiên bản có ngày bắt đầu áp dụng.

## Khung pháp lý liên quan

### Nhà ở và giá nước

Việc quản lý, sử dụng nhà chung cư chịu sự điều chỉnh của Luật Nhà ở, được hợp nhất trong văn bản số 79/VBHN-VPQH [@ref:vbhn79], và Thông tư 05/2024/TT-BXD cùng các thông tư sửa đổi [@ref:tt05]. Các văn bản này liên quan đến phí quản lý vận hành, trông giữ xe, bảo trì phần sở hữu chung và hồ sơ cư dân. Đối với giá nước, Thông tư 145/2025/TT-BTC [@ref:tt145] hướng dẫn nội dung định giá nước sạch do Nhà nước định giá.

Hệ thống không cố định đơn giá hay công thức pháp định trong mã nguồn. Biểu phí, bậc giá nước và các ngưỡng là cấu hình có ngày hiệu lực do người có quyền nhập kèm căn cứ. Khi quyết định giá thay đổi, người quản lý tạo phiên bản cấu hình mới mà không cần sửa chương trình.

### Dữ liệu cá nhân và an ninh mạng

Thông tin cư dân là dữ liệu cá nhân, nên đề tài lấy Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 [@ref:luat91] và Nghị định 356/2025/NĐ-CP [@ref:nd356] làm khung tham chiếu. Luật An ninh mạng số 116/2025/QH15 [@ref:luat116] là văn bản liên quan đến bảo vệ hệ thống thông tin nói chung. Các văn bản này định hướng yêu cầu tối thiểu hóa dữ liệu, kiểm soát truy cập và lưu vết.

Vì hệ thống chỉ chạy trên dữ liệu tổng hợp, nguyên tắc thiết kế là không đưa dữ liệu cá nhân thật vào hệ thống và không gửi dữ liệu cư dân hay hình ảnh sang dịch vụ AI bên ngoài. Một vấn đề còn mở là quyền yêu cầu xóa dữ liệu cá nhân so với nhật ký chỉ cho phép ghi thêm. Đề tài chưa giải quyết vấn đề này và ghi nhận nó như một hạn chế ở Chương 8.

### Cư trú, hóa đơn và giới hạn của việc tra cứu

Hệ thống chỉ ghi nhận việc BQL hướng dẫn cư dân đăng ký tạm trú, không thay thế thủ tục với cơ quan nhà nước. Thông báo phí được ghi rõ không phải hóa đơn thuế, vì hóa đơn điện tử, được quy định tại Nghị định 254/2026/NĐ-CP [@ref:nd254], nằm ngoài phạm vi đề tài. Các văn bản chính và phần chức năng liên quan được tổng hợp trong [@tab:phap-ly].

Bảng: Văn bản pháp luật liên quan và chức năng chạm tới {#tab:phap-ly}

| Văn bản | Lĩnh vực | Chức năng liên quan |
|---|---|---|
| VBHN 79/VBHN-VPQH (Luật Nhà ở hợp nhất) | Nhà ở | Phí quản lý, phí trông giữ xe, bảo trì |
| Thông tư 05/2024/TT-BXD và các thông tư sửa đổi | Nhà chung cư | Phí dịch vụ, bảo trì, hồ sơ cư dân |
| Thông tư 145/2025/TT-BTC | Giá nước | Bậc giá nước cấu hình |
| Luật 91/2025/QH15, Nghị định 356/2025/NĐ-CP | Dữ liệu cá nhân | Phân quyền, hiển thị thông tin, lưu giữ nhật ký |
| Luật An ninh mạng 116/2025/QH15 | An ninh mạng | Bảo mật chung của hệ thống |
| Nghị định 254/2026/NĐ-CP | Hóa đơn điện tử | Ghi chú "không phải hóa đơn" trên thông báo phí |

Nhóm đã mở trang công bố chính thức của các văn bản nhưng chưa nghiên cứu toàn văn từng điều khoản và chưa xác nhận tình trạng hiệu lực. Các chủ đề như pháp luật cư trú, phòng cháy chữa cháy, giao dịch điện tử và quyết định giá của địa phương chưa được tra cứu. Đề tài không đưa ra ý kiến pháp lý và không tuyên bố hệ thống tuân thủ bất kỳ văn bản nào.

## Hệ thống thông tin và phân tích yêu cầu

### Hệ thống thông tin quản lý

Hệ thống thông tin là sự phối hợp giữa con người, quy trình, dữ liệu và công nghệ để thu thập, xử lý, lưu trữ và phân phối thông tin phục vụ điều hành tổ chức [@ref:laudon]. Với một BQL chung cư, thông tin cần quản lý gồm hồ sơ căn hộ, số liệu tiêu thụ, khoản phải thu và yêu cầu dịch vụ. Một hệ thống tốt bảo đảm mỗi dữ liệu có một nguồn chính và mỗi thay đổi có người chịu trách nhiệm.

Phát triển hệ thống thông tin thường đi qua các bước xác định nhu cầu, phân tích, thiết kế, hiện thực và đánh giá [@ref:kendall]. Phân tích và thiết kế hướng đối tượng bổ sung cách nhìn theo lớp khái niệm, hành vi và trách nhiệm của đối tượng, trong đó use case là đơn vị mô tả yêu cầu từ góc nhìn người dùng [@ref:larman]. Đề tài kết hợp hai hướng này và xây dựng sản phẩm tăng dần theo từng nhóm nghiệp vụ.

### Thu thập yêu cầu

Các kỹ thuật thu thập yêu cầu phổ biến gồm phỏng vấn, bảng hỏi, quan sát và nghiên cứu tài liệu [@ref:kendall]. Bảng hỏi tiết kiệm thời gian và cho câu trả lời có cấu trúc, nhưng khó đào sâu khi câu trả lời chưa rõ. Nghiên cứu tài liệu cho thấy quy trình trên giấy, song không bảo đảm quy trình đó còn được thực hiện đúng.

Vì mỗi kỹ thuật có điểm mù riêng, người phân tích cần đối chiếu nhiều nguồn và phân biệt điều đã được xác nhận với giả định. Chương 3 áp dụng nguyên tắc này khi trình bày kết quả khảo sát và tài liệu quy trình mà nhóm thu được.

### Yêu cầu và chất lượng phần mềm

Tiêu chuẩn ISO/IEC/IEEE 29148 hướng dẫn quy trình kỹ thuật yêu cầu và đặc tính của một yêu cầu tốt [@ref:iso29148]. Đề tài áp dụng có chọn lọc: mỗi yêu cầu chức năng (Functional Requirement, FR) có mã định danh, mô tả một hành vi kiểm chứng được và có tiêu chí chấp nhận theo mẫu Given, When, Then. Mỗi yêu cầu cũng truy vết được về quy trình, quy tắc nghiệp vụ và tiêu chí thành công.

Yêu cầu phi chức năng (Non-Functional Requirement, NFR) mô tả chất lượng mà hệ thống phải đạt. Mô hình chất lượng của ISO/IEC 25010, phiên bản 2011, gồm tám đặc tính: phù hợp chức năng, hiệu quả hiệu năng, tương thích, khả dụng, tin cậy, bảo mật, bảo trì được và khả chuyển [@ref:iso25010]. Đề tài chọn những đặc tính gắn với rủi ro của hệ thống như bảo mật, toàn vẹn dữ liệu, sao lưu và khả năng kiểm thử, và dùng chuẩn này làm khung tham chiếu chứ không để chứng nhận.

## Ngôn ngữ mô hình hóa

### UML 2.5.1

UML (Unified Modeling Language) phiên bản 2.5.1 của Object Management Group định nghĩa các sơ đồ cấu trúc và sơ đồ hành vi để mô tả hệ thống phần mềm [@ref:uml]. Đề tài sử dụng năm loại chính. Sơ đồ use case mô tả mục tiêu của tác nhân; sơ đồ lớp thể hiện khái niệm miền; sơ đồ hoạt động mô tả luồng xử lý; sơ đồ tuần tự mô tả thông điệp giữa các thành phần; sơ đồ trạng thái mô tả vòng đời đối tượng.

Khi vẽ, nhóm tuân theo các quy ước ký pháp cơ bản. Tác nhân đứng ngoài ranh giới hệ thống, use case là mục tiêu chứ không phải màn hình, và sơ đồ hoạt động có nút bắt đầu, nút kết thúc cùng điều kiện ở mỗi nhánh rẽ. Mã nguồn sơ đồ được viết bằng PlantUML để quản lý phiên bản như mã chương trình. [@fig:uml-mau] minh họa quan hệ tổng quát hóa giữa các tác nhân cư dân.

![Ví dụ sơ đồ use case: quan hệ tổng quát hóa giữa các tác nhân cư dân](../../diagrams/svg/uc-g0.svg){#fig:uml-mau}

Sơ đồ trạng thái đặc biệt hữu ích với đối tượng có vòng đời rõ, ví dụ một lượt đặt tiện ích trong [@fig:st-mau]. Mỗi trạng thái và điều kiện chuyển có thể chuyển trực tiếp thành ca kiểm thử, nhất là các trường hợp biên.

![Ví dụ sơ đồ trạng thái: vòng đời một lượt đặt tiện ích](../../diagrams/detail/png/st-amenity-booking.png){#fig:st-mau}

### Sơ đồ quy trình nghiệp vụ và BPMN

BPMN (Business Process Model and Notation) là ký pháp chuẩn cho quy trình nghiệp vụ, được công bố thành ISO/IEC 19510 [@ref:bpmn]. BPMN dùng sự kiện, công việc, cổng rẽ nhánh và làn để người làm nghiệp vụ đọc được quy trình. Sơ đồ hoạt động của UML cũng có làn và nhánh rẽ nên đáp ứng cùng mục đích.

Đề tài mô tả mười sáu quy trình nghiệp vụ bằng sơ đồ hoạt động UML chia làn theo tác nhân. Cách này giữ một ký pháp thống nhất giữa mô hình nghiệp vụ và mô hình thiết kế, giảm công sức chuyển đổi giữa hai bộ ký hiệu.

### Sơ đồ thực thể liên kết và DBML

Mô hình thực thể liên kết do Chen đề xuất mô tả dữ liệu bằng thực thể, thuộc tính và mối quan hệ [@ref:chen]. Ký pháp Crow's Foot biểu diễn bản số của quan hệ bằng ký hiệu ở đầu đường nối và được dùng rộng rãi khi thiết kế cơ sở dữ liệu quan hệ. Sơ đồ thực thể liên kết (Entity Relationship Diagram, ERD) của đề tài được chia theo cụm module để dễ đọc.

Lược đồ vật lý được mô tả bằng DBML (Database Markup Language), một ngôn ngữ văn bản có thể quản lý phiên bản và kết xuất thành sơ đồ. [@fig:erd-mau] là ví dụ cho cụm bảng của chức năng mã QR.

![Ví dụ sơ đồ thực thể liên kết ký pháp Crow's Foot: cụm bảng mã QR](../../diagrams/detail/png/erd-qr.png){#fig:erd-mau}

## Kiến trúc phần mềm

### Ứng dụng web và giao diện lập trình

Hệ thống web điển hình tách giao diện chạy trên trình duyệt với máy chủ xử lý nghiệp vụ, hai bên trao đổi qua giao diện lập trình ứng dụng (Application Programming Interface, API). Phong cách REST do Fielding mô tả tổ chức API quanh tài nguyên, dùng giao thức không lưu trạng thái giữa các yêu cầu [@ref:fielding]. Mọi quy tắc nghiệp vụ và kiểm tra quyền được thực hiện ở máy chủ.

Ứng dụng web tiến bộ (Progressive Web App, PWA) cho phép người dùng cài trang web lên màn hình chính điện thoại, dùng được camera và nhận thông báo đẩy trên các nền tảng hỗ trợ [@ref:pwa]. So với ứng dụng riêng cho từng hệ điều hành, PWA chỉ cần một mã nguồn và không phải phát hành qua kho ứng dụng. Đổi lại, một số khả năng phụ thuộc trình duyệt và phiên bản hệ điều hành.

### Kiến trúc nguyên khối chia module

Kiến trúc nguyên khối chia module (modular monolith) đóng gói ứng dụng thành một đơn vị triển khai nhưng chia mã bên trong thành các module có ranh giới và giao diện rõ ràng. Newman chỉ ra rằng vi dịch vụ giải quyết bài toán triển khai và mở rộng độc lập, nhưng kéo theo chi phí vận hành và nhất quán dữ liệu phân tán [@ref:newman]. [@tab:kien-truc] so sánh ba lựa chọn theo các tiêu chí quan trọng với đề tài.

Bảng: So sánh ba kiểu tổ chức ứng dụng {#tab:kien-truc}

| Tiêu chí | Nguyên khối thường | Nguyên khối chia module | Vi dịch vụ |
|---|---|---|---|
| Triển khai | Đơn giản | Đơn giản | Phức tạp, nhiều dịch vụ |
| Ranh giới nghiệp vụ | Dễ lẫn | Rõ, kiểm tra được | Rõ, tách tiến trình |
| Giao dịch dữ liệu | Một cơ sở dữ liệu | Một cơ sở dữ liệu | Phân tán |
| Phù hợp nhóm nhỏ | Giai đoạn đầu | Phù hợp | Khó duy trì |

Cách chia module theo ranh giới nghiệp vụ lấy ý tưởng từ thiết kế hướng miền, trong đó mỗi phân vùng có mô hình và ngôn ngữ riêng [@ref:evans]. Các quyết định kiến trúc quan trọng được ghi lại dưới dạng bản ghi quyết định gồm bối cảnh, lựa chọn và hệ quả [@ref:nygard]. Chương 4 trình bày lựa chọn kiến trúc cụ thể và lý do.

### Giao dịch và xử lý việc nền

Một cơ sở dữ liệu quan hệ cho phép dùng giao dịch ACID (nguyên tử, nhất quán, cô lập, bền vững) tại những thao tác cần toàn vẹn [@ref:fowler]. Ghi thu tiền, trừ lượt mã QR và giữ chỗ tiện ích phải thành công trọn vẹn hoặc không thay đổi gì. Cập nhật có điều kiện trong một câu lệnh giúp hai yêu cầu đồng thời không cùng chiếm một tài nguyên.

Các việc không cần trả kết quả ngay, như gửi thông báo, đối soát thanh toán hay dọn dữ liệu, được đưa vào hàng đợi việc nền. Khi hàng đợi nằm trong cùng cơ sở dữ liệu, việc cần làm được ghi trong cùng giao dịch với dữ liệu nghiệp vụ nên không bị mất. Bộ xử lý phải có tính lũy đẳng (idempotent), tức là chạy lại cùng một việc không tạo thêm tác dụng, vì một việc có thể được thực hiện nhiều hơn một lần sau lỗi.

## Phân quyền và bảo mật

### Kiểm soát truy cập theo vai trò

Kiểm soát truy cập theo vai trò (Role-Based Access Control, RBAC) gán quyền cho vai trò rồi gán vai trò cho người dùng. Mô hình của Sandhu và cộng sự gồm lõi RBAC, phân cấp vai trò và ràng buộc [@ref:sandhu], còn đề xuất chuẩn của NIST bổ sung tách nhiệm vụ tĩnh và động [@ref:ferraiolo]. Ưu điểm của RBAC là bảng quyền gọn và dễ kiểm tra.

Trong chung cư, vai trò chưa đủ để quyết định quyền. Cùng là kế toán nhưng chỉ được thao tác trong tòa được phân công, và cư dân chỉ được xem căn hộ mà mình còn quan hệ cư trú. Hệ thống vì thế kết hợp vai trò với phạm vi và quan hệ.

### Kiểm soát theo thuộc tính và quan hệ

Kiểm soát truy cập theo thuộc tính (Attribute-Based Access Control, ABAC) ra quyết định dựa trên thuộc tính của người dùng, tài nguyên và ngữ cảnh [@ref:abac]. Phạm vi tòa, căn hộ và thời hạn quan hệ cư trú là những thuộc tính như vậy. Máy chủ kiểm tra quyền ở mọi yêu cầu, còn việc ẩn nút trên giao diện chỉ giúp thuận tiện.

Một biện pháp bổ sung là trả lời "không tồn tại" khi cư dân truy cập dữ liệu của căn hộ khác, thay vì "không có quyền". Cách này tránh để lộ việc một mã dữ liệu có tồn tại hay không.

### Tách nhiệm vụ, nhật ký và kiểm thử bảo mật

Tách nhiệm vụ yêu cầu những người khác nhau thực hiện bước lập và bước duyệt, một nguyên tắc được hình thức hóa trong mô hình toàn vẹn của Clark và Wilson [@ref:clark]. Đề tài áp dụng cho lô thông báo phí, điều chỉnh, quan hệ cư trú, đăng ký xe và đính chính chỉ số. Nhật ký thao tác chỉ cho phép ghi thêm, không có chức năng sửa hay xóa.

Dự án OWASP Application Security Verification Standard (ASVS) cung cấp danh sách yêu cầu kiểm chứng bảo mật cho ứng dụng web [@ref:asvs]. Nhóm chọn một tập con về xác thực, quản lý phiên, kiểm soát truy cập, kiểm tra đầu vào và ghi nhật ký. Mật khẩu được lưu dưới dạng băm có muối, tài khoản bị khóa tạm sau nhiều lần đăng nhập sai và phiên đăng nhập có thời hạn.

## Trí tuệ nhân tạo trong hệ thống

### Phân loại văn bản

Phân loại văn bản gán nhãn cho một đoạn văn, ví dụ nhóm sự cố hoặc mức ưu tiên của một phản ánh. Với tiếng Việt, mô hình ngôn ngữ huấn luyện trước như PhoBERT là một hướng tiêu biểu [@ref:phobert]. Phương pháp đơn giản hơn dựa trên từ khóa có độ chính xác thấp hơn nhưng minh bạch và luôn chạy được, nên thường được dùng làm mốc so sánh và phương án dự phòng.

Chất lượng phân loại nhiều lớp thường đo bằng độ chính xác (precision), độ phủ (recall) và F1. Chỉ số macro-F1 lấy trung bình F1 của từng lớp nên lớp hiếm không bị lớp phổ biến che khuất [@ref:sokolova]. Với phản ánh, độ phủ của các ca khẩn quan trọng hơn độ chính xác trung bình, vì bỏ sót một ca khẩn gây hậu quả lớn.

### Sinh văn bản có truy hồi

Sinh văn bản có truy hồi (Retrieval-Augmented Generation, RAG) kết hợp bước tìm đoạn tài liệu liên quan với bước tạo câu trả lời dựa trên các đoạn đó [@ref:lewis]. Câu trả lời có thể kèm nguồn dẫn, và nội dung được cập nhật bằng cách thay tài liệu mà không phải huấn luyện lại mô hình. Hạn chế là chất lượng phụ thuộc mạnh vào bước truy hồi.

Bước truy hồi có thể dùng tìm kiếm toàn văn sẵn có của PostgreSQL [@ref:pgfts] mà không cần cơ sở dữ liệu vector riêng. Chất lượng truy hồi thường đo bằng tỉ lệ tìm được đoạn đúng trong K kết quả đầu (Recall@K) và thứ hạng nghịch đảo trung bình (Mean Reciprocal Rank, MRR) [@ref:manning]. Hệ thống còn yêu cầu từ chối trả lời khi thiếu căn cứ.

### Phát hiện bất thường

Phát hiện bất thường tìm các điểm dữ liệu lệch khỏi mô thức thông thường. Chandola và cộng sự phân biệt bất thường điểm, bất thường theo ngữ cảnh và bất thường tập thể [@ref:chandola]. Với chỉ số nước, số đọc giảm hoặc tăng vọt là bất thường điểm, còn mức tiêu thụ lệch nhiều so với lịch sử của chính căn hộ là bất thường theo ngữ cảnh.

Một đại lượng đơn giản để đo độ lệch là điểm z:

```
z = (x - trung bình các kỳ trước) / độ lệch chuẩn các kỳ trước
```

Giá trị tuyệt đối của z càng lớn thì kỳ hiện tại càng khác lịch sử. Phương pháp này cần đủ số kỳ quan sát, nên căn hộ mới chưa đủ lịch sử chỉ được kiểm tra bằng các quy tắc cứng. Kết quả chỉ là dấu hiệu cần kiểm tra, chưa phải kết luận rò rỉ.

### Nhận dạng ký tự quang học

Nhận dạng ký tự quang học (Optical Character Recognition, OCR) chuyển ảnh chứa chữ hoặc số thành văn bản. Tesseract là một công cụ OCR mã nguồn mở tiêu biểu [@ref:smith]. Ảnh đồng hồ nước thường có số cơ khí đang lăn dở, bị phản chiếu hoặc chụp nghiêng, nên độ chính xác phụ thuộc nhiều vào chất lượng ảnh.

Vì rủi ro đọc sai ảnh hưởng trực tiếp đến tiền nước, kết quả OCR chỉ được dùng như gợi ý điền sẵn. Người ghi chỉ số phải xác nhận trước khi lưu, và nhập tay luôn dùng được.

### Con người quyết định cuối cùng

Nguyên tắc chung cho các chức năng AI của đề tài là AI chỉ gợi ý, con người quyết định mọi thao tác ảnh hưởng đến tiền, quyền ra vào hoặc chỉ số. Hệ thống lưu gợi ý, độ tin cậy, phiên bản mô hình và quyết định của người để đánh giá sau này. Một công tắc ngắt chung cho phép tắt toàn bộ AI khi có sự cố, trong khi nghiệp vụ thủ công vẫn hoạt động.

## Mã QR và thanh toán VietQR

### Mã QR

Mã QR theo chuẩn ISO/IEC 18004 là mã ma trận hai chiều có khả năng sửa lỗi [@ref:iso18004]. Mã chỉ mang một chuỗi dữ liệu, không tự chứng minh người cầm mã là ai hoặc đang ở đâu. Vì vậy hệ thống chỉ đặt vào mã một định danh ngẫu nhiên và để máy chủ kiểm tra thời hạn, số lượt, cổng và trạng thái thu hồi.

Rủi ro điển hình là mã bị chụp lại và dùng trong thời hạn. Hạn ngắn, giới hạn số lượt, khả năng thu hồi ngay và trừ lượt bằng giao dịch nguyên tử làm giảm rủi ro này nhưng không loại bỏ hoàn toàn. Bảo vệ vẫn cần đối chiếu thông tin hiển thị với người đến.

### VietQR và đối soát

EMVCo công bố đặc tả mã QR cho hình thức người bán trình mã, quy định cấu trúc dữ liệu mà ứng dụng thanh toán đọc được [@ref:emvco]. Theo Công ty Cổ phần Thanh toán Quốc gia Việt Nam (NAPAS), chuẩn VietQR tuân theo chuẩn thanh toán QR của EMVCo và tiêu chuẩn cơ sở về mã QR do Ngân hàng Nhà nước ban hành [@ref:napas]. Mã VietQR có thể điền sẵn tài khoản nhận, số tiền và nội dung chuyển khoản, giúp giảm nhập sai.

Mã QR chỉ khởi tạo việc chuyển khoản, còn để biết tiền đã đến thì hệ thống cần thông báo từ ngân hàng hoặc nhà cung cấp trung gian. SePay là một dịch vụ gửi thông báo giao dịch về hệ thống của người bán qua webhook, tức một lời gọi HTTP tự động khi có sự kiện [@ref:sepay]. Hệ thống phải xác thực nguồn gửi, chỉ ghi nhận mỗi giao dịch một lần và chuyển các trường hợp không khớp cho người xử lý.

## Tiểu kết chương

Chương này đã trình bày nghiệp vụ quản lý vận hành chung cư, các văn bản pháp luật liên quan và nền tảng lý thuyết về hệ thống thông tin, mô hình hóa, kiến trúc, phân quyền, AI, mã QR và VietQR. Hai nguyên tắc xuyên suốt là dữ liệu phải giải trình được và con người giữ quyền quyết định cuối cùng. Chương 3 áp dụng các khái niệm này để thu thập và phân tích yêu cầu của hệ thống.
