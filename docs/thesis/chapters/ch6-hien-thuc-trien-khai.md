<!--
Dàn ý Chương 6. Mục tiêu 12 đến 18 trang.
- Mở đầu: nối từ chương 5.
- Công nghệ sử dụng: giao diện; máy chủ và cơ sở dữ liệu; công cụ kiểm thử, đóng gói, vận hành.
- Cấu trúc mã nguồn: tổ chức kho mã; quy tắc phụ thuộc và mã sinh tự động.
- Các chức năng chính theo vai trò: đăng nhập và khung làm việc; chín vai trò.
- Triển khai hệ thống: môi trường chạy; tích hợp liên tục; triển khai và quay lui; sao lưu, dữ liệu và mức đã kiểm chứng.
- Tiểu kết dẫn sang chương 7.
-->

# Hiện thực và triển khai

Chương 4 đã mô tả thiết kế của hệ thống và Chương 5 trình bày các giải pháp cho những chức năng đặc thù. Chương này cho biết thiết kế đó được hiện thực bằng công nghệ nào, mỗi vai trò làm được gì trên giao diện và hệ thống được đưa lên máy chủ trực tuyến ra sao.

## Công nghệ sử dụng

Hệ thống là một ứng dụng web viết bằng TypeScript ở cả hai phía, dùng một cơ sở dữ liệu PostgreSQL. Dùng chung một ngôn ngữ giúp nhóm hai người dễ chuyển việc giữa giao diện và máy chủ. Các phiên bản được khóa chính xác trong tệp khai báo gói, nên mọi máy phát triển và máy chủ kiểm thử cài đúng cùng một bộ thư viện. [@tab:cong-nghe] tóm tắt các thành phần chính.

Bảng: Công nghệ chính được sử dụng {#tab:cong-nghe}
| Lớp | Công nghệ và phiên bản | Vai trò trong hệ thống |
|---|---|---|
| Giao diện | React 19.3.1, TypeScript 6.0.3 | Xây dựng màn hình theo thành phần |
| Giao diện | Vite 8.3.4, Tailwind CSS 4.3.3 | Đóng gói và định kiểu |
| Giao diện | React Router 8.4.0, openapi-fetch 0.17.0 | Điều hướng và gọi API có kiểu |
| Máy chủ | Node.js 22, NestJS 12.1.3 | Dịch vụ API theo module |
| Truy cập dữ liệu | Kysely 0.29.6, node-pg-migrate 9.0.0 | Truy vấn có kiểu và migration |
| Cơ sở dữ liệu | PostgreSQL 17.10 | Dữ liệu, hàng đợi việc nền |
| Bảo mật | argon2 0.45.1 | Băm mật khẩu |
| Kiểm thử | Vitest 5.0.5, Playwright 1.64.1 | Kiểm thử mã và trình duyệt |
| Vận hành | Docker Compose, Caddy 2.11.7, GitHub Actions | Đóng gói, máy chủ web, tự động hóa |

### Công nghệ phía giao diện

Giao diện được viết bằng React [@ref:react] và đóng gói bằng Vite [@ref:vite], phần định kiểu dùng Tailwind CSS [@ref:tailwind]. Ứng dụng được tổ chức thành ứng dụng web tiến bộ (Progressive Web App, PWA) nên người dùng có thể thêm vào màn hình chính của điện thoại [@ref:pwa]. Service worker do nhóm tự viết và chỉ lưu phần vỏ giao diện. Khi mất mạng, ứng dụng hiện thông báo và từ chối thao tác ghi, nên người dùng không nhầm rằng dữ liệu đã được lưu.

Hai chức năng cần xử lý ngay trên thiết bị là đọc mã QR bằng camera và nhận dạng số trên ảnh đồng hồ nước. Đọc mã QR dựa vào khả năng có sẵn của trình duyệt [@ref:w2-mdn-barcode], kèm ô nhập mã bằng tay cho trình duyệt không hỗ trợ. Nhận dạng ký tự quang học (Optical Character Recognition, OCR) dùng thư viện tesseract.js chạy trong trình duyệt [@ref:w2-tesseract]. Ảnh đồng hồ vì thế không phải gửi ra dịch vụ bên ngoài.

### Công nghệ phía máy chủ và cơ sở dữ liệu

Máy chủ dùng NestJS [@ref:nestjs] theo kiến trúc nguyên khối chia module đã chọn ở Chương 4. Toàn bộ nghiệp vụ chạy trong một dịch vụ API, nên các thao tác về phí và công nợ dùng được giao dịch cơ sở dữ liệu chung. Dữ liệu đầu vào được kiểm tra bằng lớp khai báo trước khi vào nghiệp vụ, và mô tả API theo chuẩn OpenAPI được sinh từ chính mã này [@ref:w2-openapi].

Truy cập dữ liệu dùng thư viện truy vấn có kiểm tra kiểu Kysely [@ref:kysely]. Cấu trúc bảng được viết bằng SQL trong các tệp migration, nên ràng buộc, chỉ mục và quyền của cơ sở dữ liệu nằm rõ trong mã nguồn. PostgreSQL [@ref:pg17] đảm nhận cả hàng đợi việc nền và lịch chạy định kỳ như Chương 5 đã trình bày.

### Công cụ kiểm thử, đóng gói và vận hành

Vitest chạy kiểm thử đơn vị và kiểm thử API với một PostgreSQL thật, còn Playwright [@ref:playwright] điều khiển trình duyệt Chromium đi qua các luồng người dùng. Hệ thống được đóng gói thành image Docker và chạy bằng Docker Compose [@ref:compose], với máy chủ web Caddy [@ref:caddy] ở phía trước. GitHub Actions [@ref:gha] đảm nhận kiểm tra tự động, dựng image và triển khai. Cách tổ chức và kết quả kiểm thử được trình bày ở Chương 7.

## Cấu trúc mã nguồn

Giao diện, máy chủ, cơ sở dữ liệu và công cụ vận hành nằm trong một kho mã duy nhất. Nhờ vậy một thay đổi đi trọn từ bảng dữ liệu đến màn hình trong cùng một đề nghị hợp nhất.

### Tổ chức kho mã

Kho mã gồm hai ứng dụng, thư mục cơ sở dữ liệu và các công cụ hỗ trợ, như [@fig:cau-truc-ma] minh họa. Ứng dụng giao diện chia theo tính năng, mỗi thư mục tương ứng một nhóm màn hình như thu phí, công nợ, chỉ số nước, phản ánh, ra vào hay hỏi đáp.

![Tổ chức mã nguồn gồm ứng dụng giao diện, ứng dụng máy chủ, cơ sở dữ liệu và công cụ hỗ trợ](../figures/w3/ch6-code-structure.svg){#fig:cau-truc-ma}

Phía máy chủ, mỗi module nghiệp vụ có bộ điều khiển nhận yêu cầu, lớp dịch vụ xử lý quy tắc và các việc nền của riêng nó. Phần xác thực và phân quyền nằm trong một thành phần dùng chung, và việc tải tệp lên hoặc xuống đi qua một thành phần có kiểm tra quyền trên từng đối tượng. Lớp nền chứa các cơ chế mà module nào cũng cần, gồm giao dịch, nhật ký kiểm toán, đồng hồ nghiệp vụ theo giờ Việt Nam, hàng đợi và chống ghi lặp. Sơ đồ thành phần và quan hệ phụ thuộc giữa các module đã được trình bày ở [@fig:archcomp] và [@fig:archmod].

Thư mục cơ sở dữ liệu gồm các tệp migration, định nghĩa vai trò cơ sở dữ liệu và bộ sinh dữ liệu tổng hợp. Dữ liệu này được sinh theo cách tất định, nên kiểm thử và trình diễn bắt đầu từ trạng thái biết trước.

### Quy tắc phụ thuộc và mã sinh tự động

Khi cần dữ liệu của module khác, một module phải gọi qua giao diện lập trình do lớp nền khai báo và không đọc trực tiếp bảng của module đó. Lớp nền cũng không được phụ thuộc vào phần xác thực hay module nghiệp vụ. Một công cụ kiểm tra phụ thuộc chạy trong quy trình tích hợp, nên đoạn mã vi phạm không thể hợp nhất vào nhánh chính.

Ba loại tệp được sinh tự động từ nguồn: kiểu dữ liệu của cơ sở dữ liệu, mô tả OpenAPI và phần khai báo kiểu để giao diện gọi API. Quy trình kiểm tra sinh lại các tệp này và báo lỗi khi bản trong kho khác bản vừa sinh. Khi một trường đổi tên ở máy chủ, màn hình còn dùng tên cũ sẽ bị phát hiện ngay ở bước kiểm kiểu.

Logic nghiệp vụ cũng chỉ lấy giờ từ một đồng hồ chung theo ngày làm việc Việt Nam, nên kiểm thử đặt được ngày bất kỳ để kiểm tra hạn thanh toán hoặc lịch bảo trì.

## Các chức năng chính theo vai trò

Giao diện được tổ chức quanh chín vai trò đã xác định ở Chương 3. Mục này mô tả những gì mỗi vai trò thấy và làm được trên bản đã hiện thực. Các ảnh màn hình được chụp từ bản chạy thử trên máy phát triển với dữ liệu tổng hợp. Một số ảnh thuộc phiên bản giao diện sớm hơn nên nhiều danh sách còn trống và chưa có thanh điều hướng theo vai trò.

### Đăng nhập và khung làm việc chung

Người dùng đăng nhập bằng tài khoản được cấp, hệ thống không có chức năng tự đăng ký. [@fig:dang-nhap] là màn hình đăng nhập trên máy tính, và trên điện thoại hai nửa của màn hình được xếp chồng lên nhau. Tài khoản được đặt lại mật khẩu bị buộc đổi mật khẩu trước khi vào bất kỳ chức năng nào khác.

![Màn hình đăng nhập trên máy tính (bản phát triển, dữ liệu tổng hợp)](../../design/evidence/fe-ui-01/pr1-login-desktop.png){#fig:dang-nhap}

Sau khi đăng nhập, mỗi người vào khung làm việc của vai trò mình với menu chia theo nhóm công việc. Người giữ nhiều vai trò chọn vai trò đang dùng trong ô «Vào với tư cách». Menu chỉ giúp người dùng tìm đúng chức năng, còn quyền thật sự được máy chủ kiểm tra ở từng yêu cầu theo mô hình phân quyền của Chương 4. [@tab:vai-menu] tóm tắt thiết bị chính và các nhóm công việc của từng vai trò.

Bảng: Khung làm việc theo vai trò {#tab:vai-menu}
| Vai trò | Thiết bị chính | Công việc chính trên menu |
|---|---|---|
| Cư dân | Điện thoại | Thông báo, phản ánh, phí, công nợ, QR, tiện ích |
| Trưởng, phó ban quản lý | Máy tính | Duyệt, giám sát, báo cáo, nhật ký |
| Hành chính, chăm sóc khách hàng | Máy tính | Hồ sơ cư trú, thông báo, phản ánh, xe và thẻ |
| Kế toán | Máy tính | Thông báo phí, ghi thu, công nợ, đóng sổ |
| Thủ quỹ | Máy tính | Ghi thu, công nợ, điều chỉnh, giao dịch ngoại lệ |
| Kỹ thuật | Điện thoại | Việc được giao, bảo trì, QR thiết bị, chỉ số nước |
| Bảo vệ | Điện thoại | Quét QR tại chốt, nhật ký chốt, tra cứu xe |
| Quản trị hệ thống | Máy tính | Tài khoản, công tắc AI, cấu hình kỹ thuật |
| Ban quản trị | Máy tính | Duyệt bước cuối, xem báo cáo và nhật ký |

### Cư dân

Trang chủ của cư dân đặt thông tin khẩn cấp lên đầu, như [@fig:cu-dan-trang-chu] cho thấy. Khối cảnh báo nêu rõ kênh khẩn chính là điện thoại trực nằm ngoài hệ thống, rồi mới đến nút báo sự cố qua ứng dụng. Trong dữ liệu dùng để chụp ảnh, số điện thoại trực chưa được cấu hình. Bên dưới là thông báo chưa đọc và thông tin căn hộ của người đăng nhập.

![Trang chủ của cư dân với khối liên hệ khẩn, nút báo sự cố và thông báo chưa đọc](../../design/evidence/fe-ui-01/r2-cudan-desktop-home.png){#fig:cu-dan-trang-chu}

Trên điện thoại, menu thu vào nút «Menu» và mở ra thành một danh sách dọc. [@fig:cu-dan-menu] cho thấy menu đang mở phía trên trang công nợ và biên nhận của căn 0101 tòa A. Cư dân xem số còn nợ, phần quá hạn, số dư có và danh sách biên nhận. Khi có kỳ cần trả, cùng trang này cho tạo mã chuyển khoản VietQR đã trình bày ở Chương 5.

![Menu của cư dân trên điện thoại và trang công nợ, biên nhận của một căn](../../design/evidence/fe-ui-01/r2-cudan-mobile-menu.png){#fig:cu-dan-menu}

Với phản ánh sự cố, cư dân gửi mới, theo dõi trạng thái và lọc các phản ánh quá hạn. Khi kỹ thuật báo hoàn tất, cư dân xác nhận đã đạt hoặc chọn chưa đạt kèm lý do. Các chức năng còn lại gồm đăng ký xe và yêu cầu thẻ, đặt tiện ích theo khung giờ, xem lịch sử cư trú và đổi mật khẩu. Cư dân cũng tạo mã QR cho khách hoặc người giao hàng, thu hồi mã, và gửi yêu cầu chuyển đồ hoặc thi công để chờ duyệt.

Phần hỏi đáp nội quy trả lời dựa trên tài liệu đã được ban quản lý duyệt và hiển thị đoạn trích làm nguồn. Khi trợ lý không đủ căn cứ, đang bị tắt hoặc gặp câu hỏi pháp lý, màn hình đề nghị cư dân gửi phản ánh cho ban quản lý. Trang thông báo còn có lựa chọn đăng ký thông báo đẩy, vốn mặc định tắt. [@fig:scr-cu-dan-hoi-dap-vietqr] đặt cạnh nhau hai màn hình trên điện thoại: câu trả lời kèm nguồn trích dẫn và mã VietQR của một khoản phí còn nợ, tạo bằng nhà cung cấp giả lập.

![Hỏi đáp nội quy có trích nguồn (trái) và mã VietQR thanh toán phí (phải) trên điện thoại của cư dân](../figures/screens/cu-dan-hoi-dap-vietqr.png){#fig:scr-cu-dan-hoi-dap-vietqr}

Màn hình «Điện nước của tôi» cho cư dân biết nhà mình dùng nhiều hay ít. Màn hình hiện mức dùng nước hoặc điện của kỳ mới nhất, mũi tên tăng giảm so với tháng trước và cùng kỳ năm trước, hạng thấp, trung bình hoặc cao so với các căn tương tự, và một câu giải thích theo mẫu cố định. Khi nghi rò rỉ, cư dân bấm «Báo rò rỉ» để tạo phản ánh có sẵn số liệu của kỳ. Điện luôn kèm nhãn «giả lập, không tính phí». [[TODO: ảnh màn hình «Điện nước của tôi» chụp từ bản trực tuyến, đặt ở docs/thesis/figures/screens/]]

### Trưởng và phó ban quản lý

Trưởng và phó ban quản lý là người duyệt ở phần lớn quy trình có tách người lập và người duyệt. Họ duyệt quan hệ cư trú, thông báo, tài liệu hỏi đáp, kế hoạch bảo trì, đề nghị khóa chỉ số nước và đề nghị thay đồng hồ. Ở nghiệp vụ tiền, họ duyệt rồi phát hành lô thông báo phí, duyệt đề nghị điều chỉnh và thực hiện đóng sổ kỳ. Quy tắc người duyệt khác người lập được máy chủ kiểm tra.

[@fig:bql-cong-no] là màn hình công nợ nhìn từ vai trò này. Thanh bên cho thấy các nhóm công việc, gồm kỹ thuật và chỉ số, ra vào và an ninh, phí và thanh toán, báo cáo và giám sát. Phần nội dung cho chọn tòa, xem công nợ của một căn và lập báo cáo tuổi nợ chia theo các khoảng quá hạn.

![Màn hình công nợ và báo cáo tuổi nợ của trưởng ban quản lý](../../design/evidence/fe-ui-01/r2-bql-desktop-debts.png){#fig:bql-cong-no}

Trong xử lý phản ánh, trưởng ban duyệt phân công, kiểm tra bàn giao và ghi biên bản khi việc được giao cho đơn vị bên ngoài. Với sự cố khẩn, họ chỉ định người xác nhận phục hồi, đóng hoặc mở lại hồ sơ và quyết định đề nghị hạ mức. Họ cũng thu hồi mã QR trong tòa, đóng tiện ích để bảo trì và được quyền kích hoạt công tắc dừng AI khi có phạm vi toàn dự án.

Ngoài các luồng duyệt, trưởng và phó ban quản lý dùng màn hình «Tổng quan vận hành» để theo dõi tòa theo kỳ. Phía trên là các thẻ chỉ số có mũi tên so với kỳ trước và cùng kỳ năm trước. Bên dưới là biểu đồ 24 kỳ có đường cùng kỳ năm trước và điểm dự báo, bản đồ nhiệt mỗi ô là một căn, mức thất thoát giữa đồng hồ tổng và tổng các căn, và bảng bất thường. Bấm vào một căn mở trang chi tiết với hồ sơ căn và chuỗi tiêu thụ; bấm «Tạo phiếu» ở một cờ mở tạo phiếu kiểm tra giao cho kỹ thuật. Ban quản trị xem cùng màn hình ở chế độ chỉ đọc. Các biểu đồ là thành phần SVG tự viết, không thêm thư viện vẽ biểu đồ. [[TODO: ảnh màn hình «Tổng quan vận hành» tòa A kỳ 2026-11]]

### Hành chính và chăm sóc khách hàng

Vai trò hành chính, chăm sóc khách hàng nhập liệu và tiếp nhận yêu cầu hằng ngày. Họ tạo hồ sơ cá nhân và quan hệ cư trú ở trạng thái chờ duyệt, kết thúc quan hệ khi cư dân chuyển đi và ghi nhận việc hướng dẫn tạm trú. [@fig:cskh-ho-so] là tab chờ duyệt của màn hình hồ sơ căn và cư trú, với bộ lọc theo tòa và tầng.

![Màn hình hồ sơ căn và cư trú ở tab chờ duyệt, có bộ lọc theo tòa và tầng](../../design/evidence/fe-ui-01/pr2-bql-desktop-res.png){#fig:cskh-ho-so}

Ở phần phản ánh, họ tiếp nhận, phân loại, gộp phản ánh trùng, đánh dấu thư rác và phân công cho kỹ thuật theo họ tên. Khi chức năng gợi ý phân loại được bật, họ xem gợi ý rồi tự quyết định dùng hay bỏ. [@fig:danh-sach-phan-anh] cho thấy danh sách phản ánh của khối quản lý cùng báo cáo theo kỳ ở phía dưới.

![Danh sách phản ánh sự cố và báo cáo phản ánh theo tuần của khối quản lý](../../design/evidence/fe-ui-01/pr2-bql-desktop-tickets.png){#fig:danh-sach-phan-anh}

Hành chính còn soạn thông báo gửi toàn dự án, theo tòa, tầng hoặc căn, rồi theo dõi trạng thái gửi và đọc. Với cư dân chưa đọc, họ có thể ghi nhận việc dán thông báo giấy tại sảnh. Các việc khác gồm soạn tài liệu hỏi đáp, duyệt đăng ký xe và cấp thẻ, duyệt lượt đặt tiện ích, duyệt yêu cầu chuyển đồ hoặc thi công để cấp mã QR.

### Kế toán

Kế toán phụ trách chu trình phí từ lúc lập thông báo đến lúc đóng kỳ. Họ lập dự thảo lô thông báo phí theo kỳ và tòa, thêm hoặc sửa khoản thủ công rồi trình duyệt. Căn thiếu chỉ số nước được giữ riêng để không bị tính sai tiền nước. Khi ghi thu, hệ thống sinh biên nhận để in và cảnh báo nếu giao dịch có dấu hiệu trùng.

Dữ liệu nước đầu vào cho lô phí được theo dõi ở màn hình chỉ số nước, như [@fig:ke-toan-chi-so]. Người dùng chọn kỳ, xem các chỉ số đã ghi và hồ sơ thay hoặc quay vòng đồng hồ. Menu bên trái cho thấy kế toán còn truy cập cảnh báo bất thường nước, thông báo phí, ghi thu và công nợ.

![Màn hình chỉ số nước trong khung làm việc của kế toán](../../design/evidence/fe-ui-01/r2-ketoan-desktop-meters.png){#fig:ke-toan-chi-so}

Sai sót sau phát hành được xử lý bằng đề nghị chờ duyệt. Kế toán lập đề nghị điều chỉnh thông báo phí, đảo hoặc chuyển giao dịch thu, hoàn tiền từ số dư có, hoặc lập bản thay thế thông báo phí. Cuối kỳ họ đính kèm báo cáo đối soát đã ký để trưởng ban quản lý đóng sổ. Họ cũng xử lý các giao dịch chuyển khoản QR không tự khớp được và gửi nhắc nợ. [@fig:scr-ke-toan-lo-phi] là một lô thông báo phí đã phát hành. [@fig:scr-ke-toan-bien-nhan] là kết quả ghi thu một phần, gồm số biên nhận, cách phân bổ vào khoản nợ cũ nhất và số còn nợ.

![Màn hình thông báo phí của kế toán với một lô đã phát hành](../figures/screens/ke-toan-lo-phi.png){#fig:scr-ke-toan-lo-phi}

![Kết quả ghi thu có số biên nhận và phần phân bổ công nợ](../figures/screens/ke-toan-bien-nhan.png){#fig:scr-ke-toan-bien-nhan}

### Thủ quỹ

Thủ quỹ chia sẻ với kế toán phần việc liên quan đến dòng tiền. Họ ghi thu, in biên nhận, xem công nợ và báo cáo tuổi nợ, gửi nhắc nợ và xử lý giao dịch chuyển khoản ngoại lệ. Với mỗi giao dịch ngoại lệ, thủ quỹ ghi thu vào đúng căn hoặc bỏ qua khoản không phải tiền phí, kèm lý do.

Thủ quỹ được lập đề nghị điều chỉnh, đảo giao dịch và bản thay thế thông báo phí, nhưng không duyệt các đề nghị đó. Menu của họ không có chức năng lập lô thông báo phí hay đóng sổ kỳ. [@fig:scr-thu-quy-ngoai-le] cho thấy hai giao dịch giả lập đang chờ xử lý, một khoản chuyển thiếu và một khoản dùng lại mã đã thanh toán.

![Danh sách ngoại lệ chuyển khoản QR của thủ quỹ](../figures/screens/thu-quy-ngoai-le.png){#fig:scr-thu-quy-ngoai-le}

### Kỹ thuật

Màn hình của kỹ thuật được thiết kế cho điện thoại và dùng chữ lớn hơn các vai trò làm việc trên máy tính. Trong mục việc được giao, nhân viên bắt đầu xử lý, báo đang chờ vật tư, tiếp tục và báo hoàn tất. Họ cũng tham gia hồ sơ sự cố khẩn và ghi diễn biến.

Với bảo trì định kỳ, kỹ thuật đề nghị thêm hoặc thay đổi thiết bị và kế hoạch, rồi chờ ban quản lý duyệt. Tại hiện trường, họ quét mã QR dán trên thiết bị để mở danh mục kiểm tra của đúng thiết bị đó, và chụp ảnh ở những mục bắt buộc. Trường hợp không quét được mã, ngoại lệ phải được ban quản lý xác nhận.

Kỹ thuật ghi chỉ số nước kèm ảnh đồng hồ. Khi chức năng OCR được bật, con số đọc từ ảnh được điền như một gợi ý và người ghi phải đánh dấu đã đối chiếu với ảnh trước khi lưu. Chức năng này mặc định tắt, và khi không chạy được trên thiết bị thì người dùng nhập tay. [@fig:scr-ky-thuat-quet-thiet-bi] là phiếu công việc mở ra sau khi nhập chuỗi mã của thiết bị thay cho camera. [@fig:scr-ky-thuat-ocr] là biểu mẫu chỉ số nước với gợi ý đọc từ một ảnh đồng hồ tổng hợp. Hai ảnh được chụp ở khổ máy tính.

![Phiếu công việc bảo trì mở bằng mã QR của thiết bị](../figures/screens/ky-thuat-quet-thiet-bi.png){#fig:scr-ky-thuat-quet-thiet-bi}

![Nhập chỉ số nước có gợi ý OCR chờ người ghi đối chiếu](../figures/screens/ky-thuat-ocr.png){#fig:scr-ky-thuat-ocr}

### Bảo vệ

Bảo vệ chọn cổng và chiều ra vào, rồi quét mã bằng camera hoặc nhập mã tay. Hệ thống trả kết quả kiểm tra trước, sau đó bảo vệ mới xác nhận cho vào hoặc từ chối kèm lý do. Trình tự hai bước này đã được phân tích ở Chương 5. Bảo vệ còn tra cứu xe và thẻ, xem cảnh báo và tham gia hồ sơ sự cố khẩn.

Khi mất mạng, chốt vẫn có thể ghi lại sự việc sau đó bằng chức năng nhập bù ở [@fig:bao-ve-nhat-ky]. Biểu mẫu yêu cầu cổng, chiều, thời điểm thực tế và quyết định đã đưa ra, mã QR là thông tin tùy chọn. Bản ghi nhập bù chỉ ghi lại sự việc đã xảy ra và không trừ lượt của mã.

![Màn hình nhật ký chốt trên điện thoại với biểu mẫu nhập bù lúc mất mạng](../figures/w3/ch6-bao-ve-nhat-ky.png){#fig:bao-ve-nhat-ky}

[@fig:scr-bao-ve-quet-qr] là bước kiểm tra một mã khách trên điện thoại. Kết quả cho biết có thể cho vào, và hệ thống chỉ ghi nhận lượt sau khi bảo vệ bấm một trong hai nút xác nhận.

![Kết quả kiểm tra mã QR tại chốt trước khi bảo vệ xác nhận](../figures/screens/bao-ve-quet-qr.png){#fig:scr-bao-ve-quet-qr}

### Quản trị hệ thống

Quản trị hệ thống lo tài khoản và các thiết lập kỹ thuật, không thay người nghiệp vụ quyết định về cư dân hay tiền. Họ tạo tài khoản, gán và kết thúc vai trò theo phạm vi toàn dự án, tòa hoặc căn, đặt lại mật khẩu và xem danh sách nhân viên. Mật khẩu tạm chỉ hiển thị một lần.

Màn hình điều khiển AI cho kích hoạt hoặc hủy công tắc dừng toàn cục, bật tắt AI chạy cục bộ và từng chức năng AI, đồng thời liệt kê các thay đổi gần nhất. Quản trị hệ thống còn cấu hình tiện ích, mở kỳ chỉ số, chạy phát hiện bất thường trên kỳ đã khóa, xem trạng thái cổng thanh toán QR và giả lập báo có của ngân hàng. Màn hình cấu hình có ngày hiệu lực hiện chưa có mục trong menu và phải mở bằng đường dẫn. [@fig:scr-quan-tri-tai-khoan] và [@fig:scr-quan-tri-dieu-khien-ai] là hai màn hình tài khoản và điều khiển AI.

![Màn hình tài khoản và vai trò của quản trị hệ thống](../figures/screens/quan-tri-tai-khoan.png){#fig:scr-quan-tri-tai-khoan}

![Màn hình điều khiển AI với công tắc dừng và các cờ chức năng](../figures/screens/quan-tri-dieu-khien-ai.png){#fig:scr-quan-tri-dieu-khien-ai}

### Ban quản trị

Đại diện ban quản trị chủ yếu giám sát và duyệt ở bước cuối. Kế hoạch bảo trì cần ban quản trị duyệt sau bước của ban quản lý. Khi cấu hình yêu cầu, lô thông báo phí, đề nghị điều chỉnh và bản thay thế thông báo phí cũng chuyển sang chờ ban quản trị. Ở các bước này, ban quản trị chọn duyệt hoặc từ chối.

Ngoài việc duyệt, họ xem kế hoạch bảo trì, sự cố khẩn, cảnh báo bất thường nước, báo cáo vận hành và nhật ký thao tác. Báo cáo vận hành gồm công nợ theo tuổi, phản ánh và bảo trì quá hạn, bất thường và thất thoát nước, lượt quét tại chốt. Máy chủ giới hạn nội dung theo vai trò, nên cùng một màn hình có thể trả phạm vi dữ liệu khác nhau. [@fig:scr-bqt-bao-cao] là báo cáo công nợ theo tuổi nợ, còn [@fig:scr-bqt-nhat-ky] là nhật ký ở dạng số lượng theo hành động, không tra cứu cá nhân cụ thể.

![Báo cáo công nợ theo tuổi nợ trong khung làm việc của ban quản trị](../figures/screens/bqt-bao-cao.png){#fig:scr-bqt-bao-cao}

![Nhật ký thao tác tổng hợp dành cho ban quản trị](../figures/screens/bqt-nhat-ky.png){#fig:scr-bqt-nhat-ky}

## Triển khai hệ thống

Hệ thống được triển khai trực tuyến trên một máy chủ ảo riêng (Virtual Private Server, VPS) với hai môi trường thử nghiệm và vận hành, theo mô hình ở [@fig:archdeploy]. Toàn bộ dữ liệu trên cả hai môi trường là dữ liệu tổng hợp.

### Môi trường chạy và đóng gói

Máy chủ có 2 vCPU, 4 GB bộ nhớ và chạy Ubuntu 24.04. Tên miền được quản lý và làm proxy qua Cloudflare, với chế độ mã hóa dự kiến là Full (strict) giữa Cloudflare và máy chủ [@ref:cf-strict]. Một lớp Caddy ở biên nhận kết nối HTTPS bằng chứng chỉ gốc của Cloudflare rồi chuyển vào đúng môi trường. Tường lửa được cấu hình để chỉ dải địa chỉ của Cloudflare vào được cổng HTTPS, và máy chủ chỉ cho đăng nhập quản trị bằng khóa.

Mỗi môi trường là một dự án Docker Compose riêng gồm cơ sở dữ liệu, bước migration, API và máy chủ web. Cơ sở dữ liệu, tệp tải lên, mật khẩu và mạng nội bộ của hai môi trường tách biệt, nên thử nghiệm không chạm được dữ liệu vận hành. Máy chủ web trong mỗi dự án vừa phục vụ giao diện vừa chuyển các yêu cầu API, nhờ đó hai phần dùng chung một nguồn gốc và không cần cấu hình chia sẻ chéo nguồn. Máy chủ web này cũng gắn các tiêu đề bảo mật, trong đó có chính sách bảo mật nội dung (Content Security Policy, CSP).

Hệ thống có image riêng cho API, migration, máy chủ web và nạp dữ liệu ban đầu. Image API chạy bằng người dùng không có quyền quản trị và chỉ chứa thư viện cần lúc chạy. Giá trị bí mật nằm trong tệp cấu hình trên máy chủ hoặc trong kho bí mật của GitHub, không nằm trong image và mã nguồn.

### Tích hợp liên tục và dựng bản phát hành

Mọi thay đổi vào nhánh chính phải đi qua đề nghị hợp nhất và vượt qua một bộ kiểm tra bắt buộc, như [@fig:ci-pipeline] thể hiện. Bộ kiểm tra cài thư viện theo tệp khóa, kiểm tra cú pháp, kiểu và định dạng, quy tắc phụ thuộc, rồi build. Sau đó nó dựng cơ sở dữ liệu từ đầu bằng migration, nạp dữ liệu tổng hợp, đối chiếu tệp sinh tự động và chạy các bộ kiểm thử, trong đó có bộ kiểm tra phân quyền.

![Quy trình từ đề nghị hợp nhất đến triển khai trên máy chủ](../figures/w3/ch6-ci-pipeline.svg){#fig:ci-pipeline}

Kiểm thử trên trình duyệt chạy sau khi thay đổi đã vào nhánh chính, vì nó cần trình duyệt và một môi trường riêng nên tốn thời gian hơn. Khi một thay đổi đụng đến Dockerfile hoặc tập lệnh vận hành, một quy trình khác dựng thử image và chạy thử cả chuỗi triển khai trên máy dùng một lần.

Image dùng để triển khai chỉ được đẩy lên GitHub Container Registry (GHCR) từ mã đã có trên nhánh chính. Mỗi image mang thẻ phiên bản theo mã định danh của lần ghi mã, nên người vận hành biết chính xác phiên bản đang chạy. Phiên bản mới được đưa lên môi trường thử nghiệm trước rồi mới đến môi trường vận hành.

### Triển khai thủ công và quay lui

Việc triển khai luôn do người vận hành chủ động chạy; hợp nhất mã không tự động cập nhật máy chủ. Quy trình trên GitHub Actions kết nối đến máy chủ qua SSH với khóa máy chủ được ghim sẵn. Với môi trường vận hành, người chạy phải gõ lại chuỗi xác nhận gồm tên môi trường và thẻ phiên bản. Đây là biện pháp chống nhầm lẫn, chưa phải cơ chế phê duyệt hai người. [@fig:deploy-flow] tóm tắt trình tự.

![Trình tự triển khai lần đầu, triển khai thường lệ và quay lui](../figures/w3/ch6-deploy-flow.svg){#fig:deploy-flow}

Lần đầu, môi trường được chuẩn bị cơ sở dữ liệu, bật lớp biên, nạp dữ liệu tổng hợp một lần rồi mới bật ứng dụng. Lệnh nạp dữ liệu từ chối chạy khi cơ sở dữ liệu đã có dữ liệu, khi mật khẩu yếu hoặc khi cờ xác nhận không khớp môi trường. Ở các lần sau, migration chạy trước khi đổi phiên bản, và hệ thống chỉ ghi nhận thành công khi API và máy chủ web báo khỏe. Nếu migration lỗi, phiên bản đang chạy được giữ nguyên.

Quay lui đưa API và máy chủ web về một thẻ đã từng chạy trên chính môi trường đó. Thao tác này không đảo ngược migration, vì đảo cấu trúc dữ liệu tự động có thể làm mất dữ liệu mới. Do đó thay đổi cấu trúc cần được viết sao cho phiên bản liền trước vẫn chạy được trên lược đồ mới.

### Sao lưu, vận hành và mức đã kiểm chứng

Trên môi trường vận hành, triển khai và quay lui đều bị chặn khi chưa có bản sao lưu hằng ngày đủ mới và đúng giá trị băm, hoặc khi lần khôi phục thử gần nhất không đạt. Qua được điều kiện đó, hệ thống sao lưu thêm một lần ngay trước khi đổi phiên bản. Cơ chế sao lưu đã được mô tả ở [@fig:backup], còn kết quả diễn tập khôi phục được trình bày ở Chương 7.

Đến ngày 05/12/2026, cả hai môi trường đã được triển khai trực tuyến và chạy cùng một phiên bản. Địa chỉ kiểm tra sẵn sàng trả kết quả thành công, kết nối HTTP thường được chuyển sang HTTPS và các tiêu đề bảo mật có mặt. Lịch sao lưu đã được bật và khôi phục thử trên môi trường vận hành đã đạt. Thanh toán QR đang chạy ở chế độ giả lập, chưa nối với giao dịch ngân hàng thật.

Một số mục vận hành chưa có ghi nhận kiểm chứng. Thao tác quay lui mới được chạy trong môi trường kiểm tra tự động, chưa chạy trên máy chủ thật. Việc chép bản sao lưu ra ngoài máy chủ, giới hạn truy cập từ ngoài Cloudflare, chế độ mã hóa trên bảng điều khiển Cloudflare và thông báo đẩy trực tuyến cũng chưa được xác nhận. Cài ứng dụng và quét camera trên điện thoại thật còn chờ thử.

## Tiểu kết

Chương này đã trình bày bộ công nghệ, cách tổ chức mã nguồn và chức năng của chín vai trò trên giao diện. Hệ thống đi qua kiểm tra tự động và được triển khai thủ công lên hai môi trường trên một máy chủ. Một số thao tác vận hành và việc dùng trên điện thoại thật còn chưa được kiểm chứng.

Việc một chức năng đã có trên giao diện chưa cho biết nó đáp ứng yêu cầu đến mức nào. Chương 7 trình bày phương pháp kiểm thử, các kịch bản kiểm thử, kết quả đánh giá chức năng AI và các yêu cầu phi chức năng, rồi đối chiếu với mục tiêu đã đặt ra ở Chương 1.
