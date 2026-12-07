<!--
Dàn ý chương 4. Nguồn: thiết kế kiến trúc đã duyệt, docs/models/detail/{arch,data,g1-g2,g3-g5,g6-g8}.md,
docs/design/{security-design,api-contract,ui-flows,ui-motion-direction}-v0.1.md, mã apps/api/src, db/migrations, apps/web/src.
Mạch: yêu cầu ở chương 3 → lập luận chọn kiến trúc → kiến trúc (thành phần, module, triển khai) → dữ liệu → API
→ phân quyền và bảo mật → luồng nghiệp vụ tiêu biểu theo nhóm chức năng → giao diện → tiểu kết.
-->

# Thiết kế hệ thống

Chương 3 đã xác định tác nhân, quy trình, yêu cầu và quy tắc nghiệp vụ. Chương này trình bày cách nhóm chuyển chúng thành thiết kế, từ kiến trúc, cơ sở dữ liệu, giao diện lập trình ứng dụng (API), phân quyền và bảo mật đến các luồng nghiệp vụ tiêu biểu và giao diện người dùng.

Các giải pháp công nghệ có độ phức tạp riêng, gồm cổng AI, quét mã QR, thanh toán VietQR, hàng đợi việc nền, thông báo đẩy và sao lưu, được tách sang Chương 5. Chương này chỉ đưa các sơ đồ tiêu biểu cho từng nhóm chức năng; bộ sơ đồ chi tiết cho từng use case nằm ở phụ lục.

## Cơ sở lựa chọn kiến trúc

Kiến trúc chỉ đánh giá được khi biết nó phải thỏa những điều kiện nào, nên mục này bắt đầu từ các điều kiện đó.

### Các yếu tố chi phối thiết kế

Năm điều kiện của đề tài quyết định hình dạng kiến trúc. Thứ nhất, dữ liệu tài chính và nhật ký thao tác phải bất biến: một khoản thu ghi sai được xử lý bằng bút toán đối ứng, không sửa hay xóa bản ghi cũ. Yêu cầu này xuất phát từ nhu cầu giải trình của ban quản lý trước cư dân và ban quản trị, đã nêu ở Chương 3.

Thứ hai, quyền của cư dân không thể chỉ gắn với vai trò. Một người chỉ được xem phí, gửi phản ánh hay tạo mã khách cho căn hộ mà họ đang có quan hệ cư trú còn hiệu lực, và quyền đó mất đi khi quan hệ kết thúc. Vì vậy cơ chế phân quyền phải xét đồng thời vai trò, phạm vi tòa nhà và quan hệ cư trú theo ngày.

Thứ ba, nhóm thực hiện chỉ có hai sinh viên và hạ tầng là một máy chủ ảo 2 vCPU, 4 GB bộ nhớ. Kiến trúc phải đủ đơn giản để hai người xây dựng, kiểm thử và vận hành trong khoảng thời gian của khóa luận. Thứ tư, dữ liệu cá nhân và ảnh của cư dân không được gửi tới dịch vụ AI bên ngoài, nên các chức năng AI phải chạy cục bộ theo mặc định.

Thứ năm, hệ thống được triển khai trực tuyến với dữ liệu tổng hợp để hội đồng và người dùng thử truy cập được. Điều này đòi hỏi quy trình phát hành có phiên bản, có sao lưu trước khi cập nhật và có đường quay lui khi bản mới lỗi. Bốn điều kiện đầu chủ yếu tác động tới thiết kế nghiệp vụ và dữ liệu, còn điều kiện cuối tác động tới thiết kế triển khai.

### So sánh các phương án kiến trúc

Nhóm cân nhắc ba phương án kiến trúc cho phần máy chủ: một ứng dụng nguyên khối thông thường, kiến trúc vi dịch vụ (microservices) và kiến trúc nguyên khối theo module (modular monolith). [@tab:archoptions] tóm tắt so sánh theo các điều kiện ở mục trên.

Bảng: So sánh các phương án kiến trúc máy chủ {#tab:archoptions}
| Tiêu chí | Nguyên khối thông thường | Vi dịch vụ | Nguyên khối theo module |
|---|---|---|---|
| Giao dịch dữ liệu nhiều nghiệp vụ | dễ, một cơ sở dữ liệu | khó, cần giao dịch phân tán hoặc bù trừ | dễ, một cơ sở dữ liệu |
| Ranh giới giữa các nghiệp vụ | dễ bị xóa nhòa | rõ, tách theo tiến trình | rõ, kiểm bằng quy tắc phụ thuộc |
| Chi phí vận hành | thấp | cao: nhiều dịch vụ, hàng đợi, giám sát | thấp |
| Phù hợp máy chủ 2 vCPU, 4 GB | có | khó | có |
| Khả năng tách dịch vụ về sau | thấp | đã tách sẵn | trung bình, tách theo module |

Nguyên khối thông thường đáp ứng được giao dịch và chi phí, nhưng khi mã lớn dần, các nghiệp vụ dễ đọc thẳng bảng dữ liệu của nhau. Khi đó một thay đổi ở phần thu tiền có thể làm hỏng phần phản ánh mà không ai nhận ra. Nguyên khối theo module giữ được ưu điểm của hai phương án kia: một tiến trình, một cơ sở dữ liệu, nhưng mã được chia thành module có ranh giới và quy tắc phụ thuộc được kiểm tra tự động.

Vi dịch vụ cho ranh giới rõ nhất nhưng không phù hợp. Nhiều thao tác đụng tới nhiều nhóm dữ liệu trong một bước, chẳng hạn ghi thu vừa ghi giao dịch, vừa phân bổ, vừa ghi nhật ký; tách thành nhiều dịch vụ thì khó bảo đảm các bước cùng thành công hoặc cùng thất bại. Nguyên khối thông thường giữ được giao dịch, nhưng khi mã lớn dần các nghiệp vụ dễ đọc thẳng bảng của nhau. Nguyên khối theo module giữ một tiến trình, một cơ sở dữ liệu và bổ sung ranh giới được kiểm tra tự động.

### Phương án được chọn

Nhóm chọn kiến trúc nguyên khối theo module với một cơ sở dữ liệu PostgreSQL. Phần máy chủ viết bằng Node.js với khung NestJS, vì NestJS có sẵn khái niệm module, cơ chế tiêm phụ thuộc và hỗ trợ sinh tài liệu OpenAPI. Phần giao diện là ứng dụng web đáp ứng viết bằng React, TypeScript và Tailwind CSS, cài được như ứng dụng web tiến bộ (PWA) để cư dân, bảo vệ và kỹ thuật viên dùng trên điện thoại mà không cần cài từ kho ứng dụng.

Quyết định dùng một cơ sở dữ liệu kéo theo hai quyết định khác: hàng đợi việc nền xây trên chính PostgreSQL để việc xếp hàng nằm trong cùng giao dịch với dữ liệu, và sổ cái được bảo vệ bằng quyền cơ sở dữ liệu và trigger.

Phần triển khai dùng Docker Compose trên một máy chủ. Redis, Kafka, Kubernetes, MQTT và vi dịch vụ không được đưa vào sản phẩm; nhóm ghi rõ điều kiện để cân nhắc lại, ví dụ chỉ khi chạy nhiều bản sao API mới cần kho đếm dùng chung. Xác thực hai lớp và việc gửi nội dung cho mô hình ngôn ngữ bên ngoài nằm ngoài phạm vi. Phần mô phỏng thiết bị IoT cũng được loại khỏi phạm vi để tập trung cho nghiệp vụ quản lý.

## Kiến trúc tổng thể

Kiến trúc được mô tả theo thành phần khi chạy, tổ chức module và mô hình triển khai.

### Các thành phần và luồng gọi

Hệ thống có bốn khối chính, như [@fig:archcomp] minh họa. Trình duyệt chạy ứng dụng React, hiển thị giao diện theo vai trò của người dùng và gọi API qua một client có kiểu được sinh từ tài liệu OpenAPI. Phía trình duyệt còn có service worker để lưu đệm phần vỏ ứng dụng và nhận thông báo đẩy, bộ đọc chỉ số đồng hồ bằng nhận dạng ký tự quang học (OCR) và bộ quét QR dùng camera.

![Sơ đồ thành phần tổng thể: giao diện React, API NestJS một tiến trình, PostgreSQL, volume tệp và các dịch vụ bên ngoài](../../diagrams/detail/png/arch-component.png){#fig:archcomp}

Khối thứ hai là API NestJS chạy trong một tiến trình duy nhất. Bên trong tiến trình này có các module nghiệp vụ, module xác thực và phân quyền, module tệp và lớp nền tảng (platform). Lớp nền tảng chứa những dịch vụ mà mọi module dùng chung: quản lý giao dịch, ghi nhật ký thao tác, phê duyệt, chống ghi lặp, bộ thực thi việc nền và bộ lập lịch.

Khối thứ ba là kho dữ liệu, gồm một PostgreSQL 17 và một volume tệp. Khối cuối là các dịch vụ bên ngoài: SePay gọi webhook khi có tiền vào tài khoản, còn hệ thống gọi dịch vụ đẩy của trình duyệt khi gửi thông báo; cả hai kênh đều tắt theo mặc định. Bộ thực thi việc nền nằm trong tiến trình API nên hệ thống chạy được trên máy chủ nhỏ, đổi lại việc nền nặng phải chia CPU với yêu cầu HTTP.

### Phân rã module và quy tắc phụ thuộc

Mã máy chủ được chia thành ba phần dùng chung và mười hai module nghiệp vụ. Mỗi module được xếp vào một lớp từ L0 đến L5 theo mức độ phụ thuộc, và chỉ được gọi xuống lớp thấp hơn qua tệp `index.ts` công khai của module đó. [@tab:layers] liệt kê các lớp, trách nhiệm và nhóm bảng dữ liệu mà từng module sở hữu.

Bảng: Các lớp module, trách nhiệm và nhóm bảng dữ liệu {#tab:layers}
| Module (lớp) | Phụ trách | Nhóm bảng |
|---|---|---|
| `platform` (L0) | giao dịch, nhật ký thao tác, phê duyệt, chống ghi lặp, hàng đợi việc, lưu giữ dữ liệu | platform |
| `auth`, `files` (L1) | tài khoản, phiên, phân quyền; tệp và đính kèm | iam, files |
| `res`, `cfg`, `ntf` (L2) | cư trú và xe; cấu hình; thông báo và Web Push | space, people, vehicle, config, notify |
| `mtr`, `pay`, `tkt`, `mnt`, `qr`, `amn` (L3) | chỉ số nước; thu tiền; phản ánh; bảo trì; ra vào; tiện ích | metering, payment, ticket, maintenance, access, amenity |
| `fee` (L4) | đợt phí và thông báo phí | fee |
| `ai`, `ops` (L5) | chức năng AI cục bộ; báo cáo và tra cứu nhật ký | ai, các view báo cáo |

Mỗi module sở hữu riêng nhóm bảng của mình, và module khác không được đọc thẳng các bảng đó. Quy tắc này cùng với quy tắc chỉ gọi xuống được một công cụ kiểm tra phụ thuộc chạy trong mỗi lần tích hợp liên tục (CI) bảo vệ. Chỉ có hai ngoại lệ được cho phép và ghi rõ: bảo trì gọi sang phản ánh để dùng chung phiếu việc, và thông báo gọi sang cư trú để xác định người nhận theo căn hộ. [@fig:archmod] là sơ đồ phụ thuộc rút ra từ các lệnh import thực tế, trong đó mọi mũi tên đều đi xuống.

![Phụ thuộc giữa các module theo lớp, chiều gọi luôn đi từ lớp cao xuống lớp thấp](../../diagrams/detail/png/arch-component-modules.png){#fig:archmod}

Đôi khi một lớp thấp cần một khả năng do lớp cao cung cấp. Chẳng hạn, module tệp cần biết người dùng có được xem một tệp đính kèm hay không, nhưng phân quyền lại do module xác thực đảm nhiệm. Thiết kế giải quyết bằng nguyên lý đảo ngược phụ thuộc: lớp thấp khai báo một giao diện (cổng, port), lớp cao hiện thực giao diện đó, và việc nối hai bên diễn ra ở gốc ghép (composition root) của ứng dụng. Theo cách này, module chỉ số nước dùng được chức năng đọc OCR mà không phải import module AI.

### Mô hình triển khai

Hệ thống chạy trực tuyến trên một máy chủ ảo đặt sau Cloudflare, như [@fig:archdeploy] minh họa. Cloudflare quản lý tên miền, làm proxy và mã hóa kết nối từ trình duyệt tới máy chủ. Trên máy chủ, Docker Compose chạy một lớp biên (edge) dùng máy chủ web Caddy làm điểm vào duy nhất ở cổng 443, và hai môi trường độc lập là thử nghiệm (staging) và vận hành (production).

![Mô hình triển khai: một máy chủ ảo, lớp biên Caddy và hai môi trường thử nghiệm, vận hành độc lập](../../diagrams/detail/png/arch-deploy.png){#fig:archdeploy}

Hai môi trường dùng chung một tệp cấu hình Compose nhưng có cơ sở dữ liệu, volume tệp và mạng riêng, nên dữ liệu thử nghiệm không lẫn vào dữ liệu vận hành. Caddy phục vụ ứng dụng React và chuyển các đường dẫn bắt đầu bằng `/api` tới API trên cùng một nguồn gốc (origin). Thiết kế cùng nguồn gốc giúp cookie phiên và cơ chế chống giả mạo yêu cầu giữa các trang (CSRF) hoạt động mà không phải cấu hình chia sẻ tài nguyên khác nguồn gốc.

Mỗi bản chạy trên máy chủ đều truy được về một phiên bản mã cụ thể. Mã chỉ vào nhánh chính khi các bước kiểm tra trên GitHub Actions đạt; khi phát hành, image được build và gắn nhãn theo phiên bản mã nguồn. Triển khai lên môi trường vận hành do người vận hành chạy tay và gõ xác nhận, máy chủ không tự build.

Trước khi khởi động bản mới, quy trình sao lưu rồi cập nhật lược đồ bằng các tệp migration, viết theo kiểu mở rộng trước, thu hẹp sau. Nếu kiểm tra sức khỏe thất bại, người vận hành quay lui bằng cách triển khai lại phiên bản trước. Mục tiêu khôi phục là mất tối đa 24 giờ dữ liệu (RPO) và khôi phục trong tối đa 4 giờ (RTO); cách đạt mục tiêu được trình bày ở Chương 5.

<!-- @include ch4-arch-them.md -->

## Thiết kế cơ sở dữ liệu

Các ràng buộc nghiệp vụ quan trọng nhất được cưỡng chế ngay trong cơ sở dữ liệu, vì kiểm tra ở tầng ứng dụng không ngăn được hai yêu cầu đồng thời.

### Quy ước thiết kế

Lược đồ gồm gần 80 bảng và một số view báo cáo trên PostgreSQL 17, được tạo hoàn toàn bằng các tệp migration. Các tệp này là nguồn chuẩn của lược đồ. Kiểu dữ liệu TypeScript dùng trong mã được sinh tự động từ lược đồ, nên khi lược đồ đổi mà mã chưa đổi theo thì bước kiểm tra trong CI báo lỗi.

Quy ước chung gồm khóa chính là số nguyên 64 bit tự tăng, tiền là số nguyên đồng kèm ràng buộc CHECK, thời điểm có múi giờ và ngày nghiệp vụ theo giờ Việt Nam. Dữ liệu thuộc một tòa mang cột mã tòa, và khóa ngoại ghép căn với tòa khiến cơ sở dữ liệu tự từ chối bản ghi gắn nhầm tòa. Thời gian trong nghiệp vụ lấy từ một thành phần đồng hồ riêng, nên quy tắc về hạn nộp hay ngày kết thúc cư trú kiểm thử được.

<!-- @include ch4-lop.md -->

### Sơ đồ quan hệ thực thể theo nhóm

Lược đồ được vẽ thành các sơ đồ quan hệ thực thể (ERD) theo ký pháp Crow's Foot, mỗi sơ đồ ứng với nhóm bảng của một module. Chương này trình bày năm sơ đồ của các nghiệp vụ trung tâm: tài khoản, cư trú, thông báo phí, công nợ và phản ánh; các sơ đồ còn lại nằm ở phụ lục.

Nhóm tài khoản ([@fig:erdauth]) tách người dùng (`user_account`) khỏi vai trò (`role`) bằng bảng gán vai trò `role_assignment`. Mỗi bản gán có phạm vi toàn dự án hoặc một tòa cụ thể và có ngày hiệu lực, nên một nhân viên có thể là kế toán của tòa A mà không có quyền ở tòa B. Phiên đăng nhập được lưu phía máy chủ trong bảng `auth_session`. Cư dân không có bản gán vai trò theo tòa; quyền của họ được suy ra từ quan hệ cư trú.

![Sơ đồ quan hệ thực thể nhóm tài khoản và phân quyền](../../diagrams/detail/png/erd-auth.png){#fig:erdauth}

Nhóm cư trú ([@fig:erdres]) là trung tâm phụ thuộc của nhiều module khác. Bảng `residency` nối một người với một căn hộ trong một khoảng ngày, kèm loại quan hệ (chủ sở hữu, người thuê, thành viên) và trạng thái duyệt. Xe và thẻ gắn vào quan hệ cư trú chứ không gắn thẳng vào người, nên khi quan hệ kết thúc, quyền gửi xe và thẻ ra vào cũng kết thúc theo. Một quan hệ thay thế quan hệ cũ trỏ về bản cũ, giữ được lịch sử cư trú của căn hộ.

![Sơ đồ quan hệ thực thể nhóm căn hộ, cư dân, xe và thẻ](../../diagrams/detail/png/erd-res.png){#fig:erdres}

Nhóm thông báo phí ([@fig:erdfee]) gồm lô duyệt theo tòa, thông báo phí của từng căn và các dòng phí. Thông báo đã phát hành không bị sửa. Khi cần đổi, hệ thống tạo một phiên bản mới trỏ về bản cũ, và cư dân luôn thấy được bản nào đã thay bản nào.

![Sơ đồ quan hệ thực thể nhóm thông báo phí](../../diagrams/detail/png/erd-fee.png){#fig:erdfee}

Nhóm công nợ ([@fig:erdpay]) là phần dữ liệu nhạy cảm nhất. Mỗi dòng phí được phát hành sinh một khoản phải thu (`receivable`). Mỗi giao dịch thu (`payment_txn`) được phân bổ vào một hoặc nhiều khoản phải thu, và mọi biến động đều được ghi thành bút toán (`ledger_entry`). Số dư không được lưu thành một cột có thể sửa mà được tính từ bút toán qua view, nên số dư luôn khớp với lịch sử giao dịch.

![Sơ đồ quan hệ thực thể nhóm công nợ và giao dịch thu](../../diagrams/detail/png/erd-pay-a.png){#fig:erdpay}

Nhóm phản ánh ([@fig:erdtkt]) lưu phản ánh của cư dân, lịch sử trạng thái của từng phản ánh và phiếu việc giao cho kỹ thuật viên. Bảng phiếu việc `work_order` được dùng chung với nghiệp vụ bảo trì, vì về bản chất đó cùng là một việc được giao cho một người trong một khoảng thời gian. Lịch sử trạng thái nằm ở bảng riêng để mỗi lần chuyển trạng thái đều có người thực hiện và thời điểm.

![Sơ đồ quan hệ thực thể nhóm phản ánh và phiếu việc](../../diagrams/detail/png/erd-tkt-a.png){#fig:erdtkt}

<!-- @include ch4-erd-them.md -->

### Nhóm bảng phân tích vận hành

Để phân tích, cơ sở dữ liệu có thêm sáu bảng mà không sửa bảng cũ nào. Ba bảng hồ sơ mô tả dự án (địa chỉ hai cấp tỉnh hoặc thành và phường hoặc xã, tọa độ, tiện ích chung), tòa (số tầng, năm bàn giao) và căn (loại căn, số phòng ngủ, hướng, vị trí, số người ở, tình trạng ở); mỗi bảng có khóa chính cũng là khóa ngoại tới bảng gốc nên quan hệ là một-một. Diện tích không lưu lại mà dùng cột có sẵn của căn.

Bảng điện giả lập lưu mức tiêu thụ điện theo căn và kỳ, duy nhất theo cặp căn và kỳ, và không đi qua bảng chỉ số nước nên không thể lọt vào thông báo phí hay công nợ. Bảng nhãn bất thường lưu các sự cố đã chèn vào dữ liệu để chấm điểm các quy tắc phát hiện. Bảng nối cờ và phiếu có khóa chính là mã cờ, nhờ đó mỗi cờ chỉ có một phiếu kiểm tra dù hai yêu cầu đến cùng lúc. Mọi hàng giả lập mang cột nguồn dữ liệu.

Module phân tích không đọc trực tiếp bảng của module khác. Nó đọc qua bốn khung nhìn chỉ có mã căn, mã kỳ và số đo, không có tên người hay thông tin liên hệ. Quy tắc này giữ đúng nguyên tắc phụ thuộc đã nêu ở mục phân rã module.

### Bất biến và toàn vẹn dữ liệu

Tính bất biến của sổ cái và nhật ký được bảo đảm bằng hai lớp độc lập. Lớp thứ nhất là phân quyền trong cơ sở dữ liệu: ứng dụng kết nối bằng một vai trò chỉ có quyền đọc và thêm trên các bảng chỉ thêm, không có quyền sửa hay xóa. Lớp thứ hai là một trigger chặn mọi lệnh UPDATE, DELETE và TRUNCATE trên các bảng đó, nên ngay cả vai trò sở hữu bảng cũng không sửa được bản ghi đã ghi.

Cơ sở dữ liệu dùng năm vai trò với quyền tách biệt. Vai trò sở hữu chỉ dùng để chạy migration; vai trò ứng dụng phục vụ các yêu cầu; vai trò lưu giữ chỉ được đánh dấu xóa tệp quá hạn; vai trò báo cáo chỉ đọc các view báo cáo không chứa dữ liệu cá nhân; vai trò sao lưu dành cho việc sao lưu. Cách tách này bảo đảm một lỗi trong mã ứng dụng, hay một lỗi chèn câu lệnh SQL, không đủ để làm hỏng sổ cái.

Khi một khoản thu hay phí sai, hệ thống ghi bút toán đối ứng trỏ về bút toán gốc. Mọi thao tác tiền trên cùng một căn được xếp tuần tự bằng khóa tư vấn của PostgreSQL, nên hai giao dịch đồng thời không thể cùng phân bổ vào một khoản phải thu.

Các ràng buộc toàn vẹn nghiệp vụ khác cũng được đặt ở cơ sở dữ liệu. Hai ràng buộc loại trừ trên khoảng thời gian ngăn một căn có hai chủ sở hữu trùng thời gian và ngăn hai lượt đặt trùng khung giờ của cùng một tiện ích. Ràng buộc duy nhất từng phần, CHECK và kiểu liệt kê giữ cho trạng thái luôn hợp lệ. Như vậy, khi hai người cùng đặt một khung giờ, cơ sở dữ liệu chỉ chấp nhận một lượt, kể cả khi cả hai đã vượt qua bước kiểm tra ở tầng ứng dụng.

Nhật ký thao tác được ghi trong cùng giao dịch với thao tác nghiệp vụ. Vì vậy không có thao tác nào thành công mà thiếu dấu vết, và cũng không có dấu vết nào cho một thao tác đã bị hủy. Mỗi dòng nhật ký ghi người thực hiện (để trống nếu là việc nền), thời điểm, hành động, đối tượng, giá trị trước và sau, lý do và mã tương quan để lần theo yêu cầu gốc. Muốn sửa một dòng nhật ký sai cũng phải thêm một dòng đính chính trỏ về dòng cũ.

## Thiết kế API

API là cổng duy nhất để giao diện tác động vào nghiệp vụ, và mọi quyền được kiểm ở máy chủ cho từng hành động.

### Nguyên tắc và quy ước chung

API theo phong cách REST, dùng JSON mã hóa UTF-8 trên HTTPS. Đường dẫn có dạng `/api/v1/<tài-nguyên-số-nhiều>`. Các hành động nghiệp vụ không thuộc nhóm tạo, đọc, sửa, xóa được biểu diễn bằng `POST /<tài-nguyên>/{id}/<hành-động>`, ví dụ duyệt (`approve`), thu hồi (`revoke`) hay đảo (`reverse`), để tên điểm cuối nói rõ ý định nghiệp vụ.

Tên trường khớp tên cột, định danh trả về dạng chuỗi để không mất chính xác trong JavaScript, tiền có hậu tố `_vnd` và ngày nghiệp vụ theo giờ Việt Nam.

Hợp đồng API tuân theo ba nguyên tắc rút ra từ yêu cầu nghiệp vụ. Thứ nhất, không có điểm cuối sửa hoặc xóa giao dịch, bút toán, nhật ký hay thông báo phí đã phát hành; sai thì dùng điểm cuối đảo hoặc điều chỉnh. Thứ hai, ghi dữ liệu nghiệp vụ, ghi nhật ký và xếp việc nền nằm trong một giao dịch, và phản hồi chỉ được trả sau khi giao dịch hoàn tất. Thứ ba, điểm cuối AI không ghi dữ liệu nghiệp vụ; quyết định cuối cùng luôn đi qua điểm cuối do người dùng gọi.

### Tổ chức điểm cuối và hợp đồng

Các điểm cuối được nhóm theo module, mỗi nhóm có tiền tố đường dẫn riêng. Nhóm thu tiền và thông báo phí có nhiều thao tác nhất, vì đây là nơi tập trung các bước kiểm, duyệt, phát hành, đảo và điều chỉnh.

Tài liệu OpenAPI 3.0 [@ref:w2-openapi] được sinh tự động từ chú thích trong mã NestJS, và dữ liệu đầu vào được kiểm hợp lệ ngay ở biên của API. Từ tài liệu này, công cụ sinh mã tạo ra kiểu TypeScript và một client có kiểu cho giao diện. Nhờ vậy giao diện và máy chủ dùng chung một hợp đồng: khi một điểm cuối đổi tham số mà giao diện chưa sửa theo, lỗi hiện ra ngay ở bước biên dịch thay vì khi người dùng bấm nút. CI kiểm tra rằng tài liệu và client sinh ra luôn khớp với mã.

### Xử lý lỗi

Lỗi được trả về theo định dạng `application/problem+json` của RFC 9457 [@ref:w2-rfc9457], gồm loại lỗi, tiêu đề, mã trạng thái HTTP, mã lỗi ổn định, mô tả và mã yêu cầu. Mã lỗi ổn định cho phép giao diện xử lý từng trường hợp, còn mô tả viết bằng tiếng Việt để hiển thị cho người dùng. Lỗi kiểm hợp lệ kèm danh sách lỗi theo từng trường để giao diện đánh dấu đúng ô nhập.

Một quyết định đáng chú ý là đối tượng ngoài phạm vi của người gọi được trả về 404 thay vì 403, để không ai đoán định danh mà biết được một căn hộ hay phản ánh của người khác có tồn tại. [@tab:errors] nêu các nhóm lỗi tiêu biểu.

Bảng: Các nhóm lỗi tiêu biểu của API {#tab:errors}
| HTTP | Khi nào | Ví dụ mã lỗi |
|---|---|---|
| 401 | chưa đăng nhập, phiên hết hạn, tài khoản đang khóa tạm | `UNAUTHENTICATED` |
| 403 | thiếu quyền, sai mã CSRF, người duyệt trùng người lập, AI đang dừng, phải đổi mật khẩu | `FORBIDDEN`, `SEPARATION_OF_DUTIES`, `AI_STOPPED` |
| 404 | không tồn tại hoặc ngoài phạm vi | `NOT_FOUND` |
| 409 | xung đột trạng thái, trùng khung giờ, nghi trùng giao dịch, kỳ đã khóa | `SLOT_TAKEN`, `PAYMENT_DUPLICATE_WARNING`, `PERIOD_LOCKED` |
| 412 | phiên bản dữ liệu đã đổi | `VERSION_MISMATCH` |
| 422 | đúng cú pháp nhưng sai quy tắc nghiệp vụ | `READING_DECREASE`, `REASON_REQUIRED` |
| 429 | vượt giới hạn tốc độ | `RATE_LIMITED` |

### Chống ghi lặp và cập nhật đồng thời

Trên điện thoại, mạng chập chờn khiến người dùng dễ bấm gửi hai lần hoặc trình duyệt tự gửi lại. Với các thao tác mà ghi hai lần gây hậu quả, như ghi thu, hoàn tiền, quét tại chốt, đặt tiện ích, tạo mã khách hay phát hành lô phí, API yêu cầu tiêu đề `Idempotency-Key`. Máy chủ lưu khóa cùng người gọi, điểm cuối, giá trị băm của nội dung và phản hồi trong 24 giờ.

Khi nhận lại đúng khóa từ cùng người với cùng nội dung, máy chủ trả lại phản hồi đã lưu mà không ghi lần hai. Cùng khóa nhưng khác nội dung bị từ chối, vì đó nhiều khả năng là lỗi của phía gọi. [@fig:uc20-sq] minh họa luồng này trong trường hợp ghi thu, gồm nhánh trả lại kết quả cũ và nhánh cảnh báo nghi trùng.

![Tuần tự ghi thu có khóa chống ghi lặp và cảnh báo trùng nghiệp vụ](../../diagrams/detail/png/uc-20-sq.png){#fig:uc20-sq}

Chống ghi lặp chỉ giải quyết việc gửi lại về mặt kỹ thuật; trùng lặp về nghiệp vụ được xử lý riêng. Hai lần ghi thu với hai khóa khác nhau nhưng cùng căn, cùng số tiền, cùng số tham chiếu và cùng ngày có thể là hai lần nhập một biên lai. Trường hợp này nhận cảnh báo nghi trùng, và người dùng chỉ ghi được khi xác nhận kèm lý do; việc xác nhận cũng được ghi nhật ký.

Với tài nguyên nhiều người cùng sửa như phản ánh, API dùng cơ chế khóa lạc quan. Mỗi bản ghi có cột phiên bản; yêu cầu cập nhật gửi kèm phiên bản đã đọc trong tiêu đề `If-Match`, và nếu bản ghi đã bị người khác đổi thì máy chủ trả 412 để người dùng tải lại. Các bất biến cứng như chống trùng khung giờ hay trừ lượt của mã QR không dựa vào phiên bản mà dựa vào ràng buộc và câu lệnh nguyên tử trong cơ sở dữ liệu.

## Phân quyền và bảo mật

Quyền được quyết định tại một thành phần chính sách (Policy) trung tâm theo kiểu từ chối mặc định; cookie chỉ mang danh tính.

### Vai trò và cách Policy ra quyết định

Hệ thống có chín vai trò: cư dân, hành chính và chăm sóc khách hàng, trưởng hoặc phó ban quản lý, kế toán, thủ quỹ, kỹ thuật, bảo vệ, quản trị hệ thống và đại diện ban quản trị. Nhân viên được gán vai trò cho toàn dự án hoặc cho từng tòa, còn quyền của cư dân suy ra từ quan hệ cư trú còn hiệu lực. Quản trị hệ thống không tự động có quyền tài chính hay vận hành, để người quản lý kỹ thuật không thể tự ghi thu hay duyệt phí. Nhà thầu bên ngoài không có tài khoản; ban quản lý nhập biên bản thay họ.

Với mỗi yêu cầu, Policy xét lần lượt các điều kiện dưới đây và dừng ở điều kiện đầu tiên không thỏa. Thứ tự này được chọn để những kiểm tra rẻ và chung chạy trước, những kiểm tra cần đọc dữ liệu chạy sau.

1. Phiên hợp lệ, tài khoản đang hoạt động và không bị khóa tạm.
2. Với hành động có dùng AI, công tắc dừng AI toàn cục không ở trạng thái kích hoạt.
3. Tập vai trò của người dùng còn hiệu lực tại ngày hôm nay.
4. Hành động nằm trong danh sách hành động được phép của ít nhất một vai trò; không có thì từ chối.
5. Đối tượng thuộc phạm vi tòa của vai trò; nếu không, trả 404.
6. Với cư dân, có quan hệ cư trú đang hiệu lực với đúng căn hộ của đối tượng.
7. Với thao tác duyệt, người duyệt khác người lập.
8. Đối tượng đang ở trạng thái cho phép hành động, ví dụ chỉ duyệt khi đang chờ duyệt.

Mọi lần từ chối 403 và 404 đều được ghi thành sự kiện trong nhật ký, có gộp theo khoảng thời gian để một người dò thử liên tục không làm tràn nhật ký. Với truy vấn danh sách, điều kiện phạm vi được thêm thẳng vào câu truy vấn thay vì lọc sau khi đọc. Nếu lọc sau, tổng số bản ghi hay số trang vẫn có thể để lộ thông tin về dữ liệu ngoài phạm vi.

Ma trận quyền theo nhóm chức năng ở Chương 3 được chi tiết hóa thành quyền theo từng hành động. Mỗi cặp vai trò và hành động trở thành một ca kiểm thử tự động với kỳ vọng được viết độc lập với mã, và bộ kiểm thử này là điều kiện bắt buộc để mã được đưa vào nhánh chính. Kết quả kiểm thử phân quyền được trình bày ở Chương 7.

### Phiên đăng nhập và mật khẩu

Nhóm chọn phiên lưu phía máy chủ thay vì mã thông báo tự chứa (như JWT), vì phiên phía máy chủ thu hồi được ngay khi người dùng đăng xuất, đổi mật khẩu hay bị khóa. Mã phiên là chuỗi ngẫu nhiên chỉ nằm trong một cookie có các thuộc tính `HttpOnly`, `Secure`, `SameSite=Lax` và tiền tố `__Host-`, nên mã độc chạy trong trang không đọc được và trình duyệt không gửi cookie sang miền khác. Cơ sở dữ liệu chỉ lưu giá trị băm SHA-256 của mã phiên, nên một bản sao lộ ra cũng không dùng được để đăng nhập.

Phiên hết hạn sau 30 phút không hoạt động hoặc 12 giờ kể từ khi đăng nhập. Mọi yêu cầu ghi phải kèm mã CSRF gắn với phiên trong một tiêu đề riêng, và máy chủ còn kiểm tra nguồn gốc của yêu cầu. Hai lớp này ngăn một trang web khác lợi dụng cookie của người dùng để gửi lệnh thay họ.

Mật khẩu được băm bằng thuật toán argon2id với tham số tối thiểu theo khuyến nghị của OWASP [@ref:w2-owasp-password]. Mật khẩu mới phải dài ít nhất 12 ký tự và không nằm trong danh sách mật khẩu phổ biến. Đăng nhập sai 5 lần liên tiếp làm tài khoản bị khóa 15 phút, và bộ đếm lưu trong cơ sở dữ liệu nên không mất khi máy chủ khởi động lại. Thông báo lỗi giống nhau cho mọi trường hợp đăng nhập thất bại, và thời gian xử lý được cân bằng để kẻ tấn công không đoán được tên đăng nhập nào tồn tại.

Khi quản trị viên đặt lại mật khẩu, hệ thống sinh mật khẩu tạm chỉ hiển thị một lần và buộc đổi mật khẩu trước khi làm bất kỳ thao tác nào khác.

### Giới hạn tốc độ

Giới hạn tốc độ bảo vệ hệ thống khỏi dò mật khẩu và lạm dụng điểm cuối tốn tài nguyên. [@tab:ratelimit] nêu các ngưỡng mặc định, đều điều chỉnh được bằng cấu hình. Bộ đếm nằm trong bộ nhớ tiến trình API nên mất khi khởi động lại, vì vậy việc khóa tài khoản sau nhiều lần sai được lưu riêng trong cơ sở dữ liệu.

Bảng: Ngưỡng giới hạn tốc độ mặc định {#tab:ratelimit}
| Loại yêu cầu | Ngưỡng mặc định | Đếm theo |
|---|---|---|
| Đăng nhập | 20 lần mỗi 5 phút | địa chỉ IP |
| Đăng nhập | 10 lần mỗi 5 phút | tên đăng nhập |
| Quét QR tại chốt | 30 lần mỗi phút | người quét |
| Hỏi đáp nội quy bằng AI | 10 lần mỗi phút | người dùng |
| Ghi nói chung | 120 lần mỗi phút | người dùng |
| Đọc nói chung | 600 lần mỗi phút | người dùng |

### Tách người lập và người duyệt

Các thao tác có hệ quả tài chính hoặc ảnh hưởng tới quyền truy cập đều đi qua một dịch vụ phê duyệt chung ở lớp nền tảng. Mỗi yêu cầu phê duyệt lưu người đề nghị, người duyệt, bước duyệt và kết quả. Quy tắc cốt lõi là người duyệt phải khác người lập; tắt quy tắc này là một thay đổi cấu hình có ghi nhật ký.

Nguyên tắc này được áp dụng ở nhiều luồng: duyệt quan hệ cư trú, kiểm và duyệt lô thông báo phí, đề nghị điều chỉnh và hoàn tiền, thay đổi cấu hình và danh mục, duyệt tài liệu cho chức năng hỏi đáp. Bước duyệt thứ hai của ban quản trị là tùy chọn và bật bằng cấu hình, vì mức độ tham gia của ban quản trị khác nhau giữa các chung cư. Với sự cố khẩn, nhóm bổ sung một quy tắc tương tự: người đóng hồ sơ phải khác người xác nhận đã khắc phục.

Kết hợp với nhật ký ghi trong cùng giao dịch, mọi thay đổi về tiền và quyền đều trả lời được ai đề nghị, ai duyệt và vào lúc nào.

### Nhật ký thao tác và dữ liệu cá nhân

Nhật ký thao tác ghi các sự kiện về cư trú và quyền, xe và thẻ, cấu hình, chỉ số, phí, thu và đảo, phản ánh, sự cố, bảo trì, mã QR, thông báo, tiện ích, AI, bảo mật và đính chính. Không có điểm cuối nào ghi, sửa hay xóa nhật ký; người có quyền chỉ được đọc trong phạm vi của mình. Nhật ký kỹ thuật của ứng dụng được tách riêng khỏi nhật ký nghiệp vụ và không chứa dữ liệu cá nhân, mật khẩu, mã phiên hay mã QR.

Dữ liệu cá nhân được phân loại theo cột và che theo vai trò. Số điện thoại và email của cư dân hiển thị đầy đủ cho chính cư dân đó, cho bộ phận hành chính và cho trưởng hoặc phó ban quản lý. Kế toán và thủ quỹ chỉ thấy tên và căn hộ; đại diện ban quản trị, bảo vệ và kỹ thuật không thấy các thông tin này. Vai trò báo cáo trong cơ sở dữ liệu không đọc được bảng chứa dữ liệu cá nhân, nên báo cáo xuất ra không thể vô tình chứa thông tin liên lạc của cư dân.

Tệp tải lên bị giới hạn kích thước, kiểm loại bằng các byte đầu, đổi tên nội bộ và chỉ phục vụ qua điểm cuối có kiểm quyền. Với AI, mô hình ngôn ngữ bên ngoài tắt theo mặc định, thông tin cá nhân và ảnh của cư dân không được gửi ra ngoài, và Policy kiểm quyền trước khi dựng ngữ cảnh. Hệ thống hiện chỉ chứa dữ liệu tổng hợp, và nhóm không tuyên bố đã đáp ứng đầy đủ yêu cầu pháp lý khi vận hành với dữ liệu thật.

### Mô hình đe dọa

Nhóm phân tích các mối đe dọa theo khung STRIDE ở mức rút gọn, lấy các điểm vào của hệ thống làm xuất phát. [@tab:stride] liệt kê các đe dọa chính và biện pháp tương ứng trong thiết kế. Mỗi biện pháp đều có ca kiểm thử phủ định, tức ca thử cố tình vi phạm và kỳ vọng hệ thống từ chối.

Bảng: Mô hình đe dọa rút gọn và biện pháp {#tab:stride}
| Đe dọa | Điểm vào | Biện pháp |
|---|---|---|
| Giả mạo danh tính | đăng nhập | băm mật khẩu chậm, khóa tài khoản, giới hạn tốc độ, thông báo lỗi chung |
| Sửa dữ liệu, sổ cái | API, SQL | không có điểm cuối sửa, quyền cơ sở dữ liệu, trigger, bút toán đảo |
| Chối bỏ thao tác | duyệt, tiền | nhật ký ghi cùng giao dịch, tách người lập và người duyệt |
| Lộ thông tin | đoán định danh, căn hoặc tòa khác | trả 404 ngoài phạm vi, lọc trong truy vấn, che dữ liệu cá nhân |
| Từ chối dịch vụ | quét QR, đăng nhập | giới hạn tốc độ |
| Leo thang đặc quyền | gán vai trò | chỉ quản trị gán vai trò, ghi nhật ký, không cho gỡ quản trị viên cuối cùng |
| Đánh cắp phiên, CSRF | cookie | thuộc tính cookie, mã CSRF, kiểm nguồn gốc |
| Rò dữ liệu qua AI | gọi dịch vụ ngoài | tắt mặc định, bộ lọc nội dung, công tắc dừng AI |
| Dùng lại mã QR | cổng ra vào | hạn dùng, số lượt, thu hồi, trừ lượt nguyên tử |

## Thiết kế các luồng nghiệp vụ tiêu biểu

Các chức năng được chia thành tám nhóm theo nghiệp vụ. Mỗi nhóm có sơ đồ hoạt động và tuần tự mức hệ thống, cộng sơ đồ trạng thái cho đối tượng có vòng đời phức tạp. Mục này chọn những sơ đồ thể hiện rõ nhất các quyết định thiết kế; sơ đồ của nhóm chức năng AI nằm ở Chương 5.

### Cư trú, xe và thẻ

Quan hệ cư trú quyết định quyền của cư dân trên toàn hệ thống, nên luồng lập và duyệt quan hệ được thiết kế chặt nhất. [@fig:uc02ad] mô tả luồng này. Bộ phận hành chính lập quan hệ ở trạng thái chờ duyệt; ngay ở bước này hệ thống kiểm tra xem căn hộ có chủ sở hữu khác trong cùng khoảng thời gian hay không.

![Hoạt động duyệt hoặc từ chối quan hệ cư trú, người duyệt khác người lập](../../diagrams/detail/png/uc-02-ad.png){#fig:uc02ad}

Trưởng hoặc phó ban quản lý xem hồ sơ rồi duyệt hoặc từ chối kèm lý do. Nút rẽ nhánh trên sơ đồ thể hiện điều kiện người duyệt khác người lập; nếu cùng một người, hệ thống từ chối thao tác. Chỉ sau khi được duyệt, quan hệ mới có hiệu lực và cư dân mới có quyền với căn hộ, nhờ vậy một hồ sơ nhập sai chưa thể tạo ra quyền truy cập.

Khi một quan hệ kết thúc, một việc nền áp dụng thay đổi đúng vào ngày hiệu lực và phát sự kiện kết thúc cư trú. Các module khác phản ứng độc lập: mã QR của căn bị thu hồi, yêu cầu chuyển đồ đang chờ bị hủy, lượt đặt tiện ích bị hủy và hạn mức được trả lại. Đăng ký xe và cấp thẻ cũng đi qua bước duyệt tương tự. Bảo vệ chỉ tra cứu được thông tin xe ở mức tối thiểu để kiểm tra tại cổng và không thấy công nợ của căn.

### Chỉ số nước và thông báo phí

Luồng tính phí có ba giai đoạn nối tiếp: ghi chỉ số, lập thông báo và phát hành. Ở giai đoạn đầu, kỹ thuật viên ghi chỉ số nước kèm ảnh đồng hồ. Hệ thống chặn bản ghi trùng và chặn chỉ số nhỏ hơn kỳ trước, trừ khi có biên bản thay đồng hồ; sau khi kiểm xong, kỳ được khóa và chỉ còn sửa được bằng đính chính có duyệt.

Ở giai đoạn thứ hai, kế toán lập dự thảo thông báo phí cho cả tòa bằng một việc nền, vì việc tính phí cho hàng trăm căn không nên chạy trong một yêu cầu HTTP. Người kiểm phải khác người lập, rồi lô được trưởng hoặc phó ban quản lý duyệt, kèm bước duyệt của ban quản trị nếu cấu hình bật.

Giai đoạn phát hành chuyển lô đã duyệt thành khoản phải thu, như [@fig:uc18ad] mô tả. Khi lô được duyệt, hệ thống lưu một dấu vân tay của nội dung lô; nếu nội dung đổi sau khi duyệt, việc phát hành bị chặn. Một việc nền ghi khoản phải thu cho từng dòng phí và công bố thông báo cho cư dân trong ứng dụng.

![Hoạt động phát hành lô thông báo phí bằng việc nền: ghi khoản phải thu và công bố thông báo](../../diagrams/detail/png/uc-18-ad.png){#fig:uc18ad}

Sơ đồ còn thể hiện nhánh xử lý khi một căn thiếu chỉ số nước. Thay vì chặn cả lô hay tính phí ước lượng, hệ thống giữ thông báo của riêng căn đó ở trạng thái chờ, phát hành phần còn lại, và cho phép trưởng hoặc phó ban quản lý phát hành lẻ sau khi bổ sung chỉ số. Cách này tránh để một căn thiếu dữ liệu làm chậm việc thu phí của cả tòa.

### Thu tiền, công nợ và thanh toán VietQR

Ghi thu thủ công là thao tác tiền chính của kế toán và thủ quỹ. Hệ thống kiểm tra dữ liệu, cảnh báo nghi trùng, phân bổ số tiền vào các khoản phải thu theo thứ tự cũ trước và tạo biên nhận. Toàn bộ các bước này nằm trong một giao dịch có khóa theo căn hộ, nên hai người cùng ghi thu cho một căn không thể phân bổ trùng.

Bên cạnh kênh thủ công, cư dân có thể tự thanh toán bằng chuyển khoản qua mã VietQR, và hệ thống được thiết kế để tự gạch nợ khi tiền về ([@fig:pay01sq]). Cư dân tạo mã trên màn hình công nợ; hệ thống thay thế mã cũ cùng căn và kỳ nếu có, rồi trả về số tiền, tài khoản nhận và chuỗi VietQR. Sơ đồ tuần tự cho thấy bước đối soát không chạy trong yêu cầu webhook mà được đẩy sang một việc nền.

![Tuần tự thanh toán VietQR: tạo mã, nhận webhook và đối soát bằng việc nền](../../diagrams/detail/png/pay01-sq.png){#fig:pay01sq}

Khi ngân hàng báo có, nhà cung cấp dịch vụ gọi webhook của hệ thống. Máy chủ xác thực lời gọi, lưu sự kiện với ràng buộc duy nhất theo mã giao dịch của nhà cung cấp, rồi xếp một việc đối soát vào hàng đợi. Việc đối soát so sự kiện với lệnh thanh toán: khớp đúng căn và số tiền thì ghi thu tự động, không khớp thì sự kiện được đưa vào danh sách ngoại lệ để kế toán xử lý. Cơ chế xác thực, các chế độ chạy và phạm vi đã kiểm chứng được trình bày ở Chương 5.

Lệnh thanh toán có vòng đời riêng, thể hiện ở [@fig:pay01sd]. Cơ sở dữ liệu chỉ lưu ba trạng thái gốc là đang chờ, đã thanh toán và đã bị thay thế. Hai trạng thái mà cư dân nhìn thấy, «đang chờ ngân hàng xác nhận» và «đã hết hạn», được suy ra từ thời điểm cư dân bấm «Tôi đã chuyển» và hạn hiệu lực của mã. Thiết kế này tránh phải có việc nền cập nhật trạng thái hết hạn cho từng lệnh.

![Sơ đồ trạng thái của lệnh thanh toán VietQR](../../diagrams/detail/png/pay01-sd.png){#fig:pay01sd}

Sai sót sau khi phát hành được xử lý bằng đề nghị điều chỉnh, đảo hoặc hoàn tiền, không bằng sửa dữ liệu ([@fig:uc25-sq]). Người lập tạo đề nghị kèm lý do; người duyệt, khác người lập, thực hiện đề nghị. Hệ thống ghi bút toán đối ứng và cập nhật trạng thái đề nghị trong cùng một giao dịch, sau đó mới gửi thông báo cho cư dân qua hàng đợi.

![Tuần tự duyệt và thực hiện đề nghị điều chỉnh: ghi bút toán trong cùng giao dịch](../../diagrams/detail/png/uc-25-sq.png){#fig:uc25-sq}

### Phản ánh, sửa chữa và sự cố khẩn

Cư dân gửi phản ánh kèm ảnh. Bộ phận hành chính tiếp nhận, phân loại, gộp các phản ánh trùng hoặc đóng phản ánh ngoài phạm vi. Phản ánh sau đó được giao cho kỹ thuật viên nội bộ qua phiếu việc, hoặc giao cho đơn vị bên ngoài; ban quản lý kiểm tra kết quả bàn giao và cư dân xác nhận hoàn tất. [@fig:uc28ad] mô tả luồng này.

![Hoạt động phân công, xử lý phiếu việc và kiểm bàn giao, gồm nhánh đơn vị bên ngoài](../../diagrams/detail/png/uc-28-ad.png){#fig:uc28ad}

Sơ đồ có hai nhánh song song sau bước phân công. Ở nhánh nội bộ, hệ thống tạo phiếu việc và kỹ thuật viên cập nhật tiến độ trên điện thoại. Ở nhánh đơn vị bên ngoài, hệ thống không tạo phiếu việc vì nhà thầu không có tài khoản, mà yêu cầu ban quản lý nhập biên bản của nhà thầu trước khi kiểm bàn giao. Ràng buộc này bảo đảm mọi phản ánh giao ra ngoài đều có bằng chứng xử lý.

Phản ánh tự đóng nếu cư dân không xác nhận sau một thời hạn, và một việc nền theo dõi hạn xử lý để cảnh báo khi quá hạn. Sự cố khẩn như cháy, ngập hay mắc kẹt thang máy đi theo một luồng riêng. Luồng này không qua bước gợi ý của AI, có danh sách người ứng cứu, nhật ký diễn biến chỉ cho thêm và quy tắc người đóng hồ sơ khác người xác nhận đã khắc phục.

### Bảo trì và ra vào bằng mã QR

Bảo trì định kỳ sinh công việc từ kế hoạch đã duyệt. Mỗi thiết bị có một mã QR dán tại chỗ; kỹ thuật viên quét mã để mở phiếu, và hệ thống chỉ chấp nhận khi người quét được giao đúng thiết bị trong đúng ca. Thiết kế này dùng mã QR như bằng chứng kỹ thuật viên có mặt tại thiết bị.

Phần ra vào có hai đối tượng: mã QR cho khách và người giao hàng do cư dân tạo, và yêu cầu chuyển đồ hoặc thi công. Yêu cầu chuyển đồ cần được duyệt mới được cấp mã, và có vòng đời như [@fig:stmove]. Từ trạng thái chờ duyệt, yêu cầu có thể được duyệt, bị từ chối, bị cư dân hủy hoặc bị hệ thống hủy khi quan hệ cư trú của người yêu cầu kết thúc.

![Sơ đồ trạng thái của yêu cầu chuyển đồ và thi công](../../diagrams/detail/png/st-move-request.png){#fig:stmove}

Tại chốt, bảo vệ quét mã theo hai bước, như [@fig:uc37-sq] minh họa. Bước kiểm tra chỉ đọc: hệ thống trả về mã hợp lệ hay không, lý do, hạn dùng và số lượt còn lại. Bước quyết định mới ghi nhận cho vào hoặc từ chối, kèm khóa chống ghi lặp.

![Tuần tự quét QR tại chốt: kiểm tra, quyết định và nhập bù khi mất mạng](../../diagrams/detail/png/uc-37-sq.png){#fig:uc37-sq}

Tách hai bước cho phép bảo vệ đối chiếu thông tin với người trước mặt rồi mới quyết định, và gửi lại cùng khóa khi mạng chập chờn không làm trừ lượt hai lần. Nếu mất mạng hoàn toàn, bảo vệ xử lý trên giấy rồi nhập bù, và bản ghi nhập bù được đánh dấu riêng.

### Thông báo và tiện ích

Thông báo được soạn, duyệt (với thông báo chung) và phát theo phạm vi tòa hoặc căn hộ; thông báo khẩn được phát ngay không cần duyệt. Việc gửi qua kênh bên ngoài chạy bằng việc nền có thử lại, và kênh ngoài được dùng là thông báo đẩy trên trình duyệt cho tin khẩn, nhắc phí và cập nhật phản ánh. Nội dung đẩy luôn là văn bản chung, không chứa dữ liệu cá nhân; chi tiết được trình bày ở Chương 5.

Đặt tiện ích như sân tennis hay phòng sinh hoạt chung là thao tác đồng bộ, như [@fig:uc41-sq] mô tả. Máy chủ kiểm quy tắc của tiện ích, hạn mức theo căn hộ và chống trùng khung giờ ngay trong cơ sở dữ liệu. Kết quả chỉ hiển thị sau khi máy chủ trả lời, để cư dân không thấy một lượt đặt «thành công» mà thực ra đã bị người khác lấy mất.

![Tuần tự đặt tiện ích, chống trùng khung giờ phía máy chủ](../../diagrams/detail/png/uc-41-sq.png){#fig:uc41-sq}

Lượt đặt có các trạng thái chờ duyệt, đã xác nhận, hoàn tất, vắng mặt, bị từ chối và đã hủy. Lượt chờ duyệt mà tới giờ sử dụng vẫn chưa được duyệt sẽ tự hủy, để khung giờ không bị giữ vô thời hạn.

### Nhật ký, báo cáo và lưu giữ dữ liệu

Báo cáo đọc từ các view chuyên dụng như tuổi nợ, phản ánh và bảo trì còn mở, thất thoát nước hay lượt quét QR, bằng vai trò chỉ có quyền đọc các view đó. Việc xuất tệp CSV cũng được ghi nhật ký, vì đây là một lối dữ liệu đi ra khỏi hệ thống.

Dữ liệu quá hạn lưu giữ được dọn bằng một việc nền chạy dưới vai trò chỉ có quyền đánh dấu xóa tệp quá hạn. Nhật ký quét QR và ảnh đồng hồ được giữ 12 tháng. Thời hạn này hiện được đặt cố định trong mã, trong khi yêu cầu ban đầu là một giá trị cấu hình được; nhóm ghi nhận đây là một hạn chế.

<!-- @include ch4-tuan-tu.md -->

## Thiết kế giao diện

Giao diện là ứng dụng web đáp ứng, dùng chung một mã nguồn React cho mọi vai trò.

### Nguyên tắc và tổ chức theo vai trò

Nguyên tắc đầu tiên của giao diện là giao diện chỉ phục vụ sự tiện lợi, còn quyền được quyết định ở máy chủ. Menu và nút được ẩn theo vai trò để người dùng không bị rối, nhưng giao diện vẫn phải hiển thị đúng khi máy chủ trả 403 hay 404. Không có nút sửa hay xóa giao dịch, nhật ký và thông báo phí đã phát hành, và mọi chức năng có AI phải dùng được khi AI tắt.

Thiết bị chủ đạo được chọn theo công việc. Cư dân, bảo vệ và kỹ thuật viên dùng điện thoại nên giao diện của họ ưu tiên di động: rộng từ 360 px, chữ tối thiểu 16 px, vùng chạm tối thiểu 48 px. Các vai trò văn phòng làm việc trên màn hình rộng từ 1280 px với bảng dữ liệu nhiều cột.

Cư dân làm việc với trang chủ, phí và nợ, phản ánh, mã QR và tiện ích; kỹ thuật viên với danh sách việc, quét QR và chỉ số nước; bảo vệ với chốt và nhật ký ra vào. Các vai trò văn phòng có hộp việc chờ duyệt, hồ sơ, thu tiền, báo cáo và quản trị. Sau đăng nhập, máy chủ trả về vai trò và căn hộ đang cư trú để giao diện chọn khung màn hình, và người có nhiều vai trò chọn bối cảnh làm việc bằng một bộ chọn.

### Quy ước màn hình dùng chung

Mọi danh sách trong hệ thống có bốn trạng thái: đang tải, rỗng kèm gợi ý hành động, lỗi hiển thị theo mã lỗi của API, và có dữ liệu. Trạng thái nghiệp vụ dùng chung một bộ nhãn như dự thảo, chờ duyệt, đã duyệt, đã phát hành, đã thay thế, từ chối và đã đảo; nhãn luôn có chữ, không chỉ phân biệt bằng màu. Các hành động cần lý do như từ chối, đảo hay hạ mức sự cố dùng chung một hộp thoại có ô lý do bắt buộc.

Thao tác ghi tiền, quét QR và đặt tiện ích được thiết kế đồng bộ: nút bị khóa khi đang gửi và kết quả chỉ hiện sau khi máy chủ trả lời. Mỗi lần mở biểu mẫu sinh một khóa chống ghi lặp, và khi gửi lại do lỗi mạng giao diện dùng đúng khóa đó. Khi hết thời gian chờ, mất kết nối hoặc nhận lỗi máy chủ, giao diện không khẳng định lệnh «chưa được ghi» mà báo kết quả chưa rõ, cho phép thử lại với cùng khóa hoặc kiểm tra lại trong lịch sử.

Khi phiên hết hạn, hộp thoại đăng nhập mở ngay trên màn hình đang dùng; dữ liệu chưa gửi chỉ nằm trong bộ nhớ trang và bị xóa nếu người khác đăng nhập. Giao diện không đưa dữ liệu cá nhân vào URL hay bộ nhớ cục bộ của trình duyệt.

### PWA và hoạt động khi mất mạng

Ứng dụng có tệp mô tả (manifest) và một service worker [@ref:w2-sw] do nhóm tự viết. Service worker chỉ lưu đệm phần vỏ của ứng dụng gồm HTML, JavaScript, CSS, phông chữ và biểu tượng, theo một danh sách sinh ra lúc build. Các yêu cầu tới API, tệp đính kèm và mọi lệnh ghi không đi qua bộ nhớ đệm, và API trả tiêu đề cấm lưu đệm, để người dùng không bao giờ thấy số dư hay trạng thái cũ.

Nhóm quyết định không xây hàng đợi ngoại tuyến tự gửi lại lệnh ghi khi có mạng trở lại. Với một hệ thống có thao tác tiền và quét cổng, tự gửi lại một lệnh cũ có thể ghi sai thời điểm hoặc xung đột với thao tác người khác đã làm trong lúc mất mạng. Khi mất mạng, một băng thông báo hiện lên và các nút ghi bị khóa; ứng dụng kiểm tra lại kết nối định kỳ và chỉ mở lại nút ghi khi máy chủ phản hồi. Riêng tại chốt bảo vệ, thao tác trong lúc mất mạng được xử lý bằng nhập bù thủ công có đánh dấu.

### Hướng thị giác và chuyển động

Giao diện theo phong cách biên tập ấm: nền màu giấy kem, chữ màu mực nâu và màu nhấn đất nung. Các màu được định nghĩa thành biến thiết kế (design token) dùng chung, nên đổi màu chỉ cần sửa một nơi. Tiêu đề dùng phông có chân Cormorant Garamond, còn thân văn bản, biểu mẫu và bảng dùng Be Vietnam Pro, một phông thiết kế cho tiếng Việt; cả hai phông được lưu trữ cùng ứng dụng, không tải từ dịch vụ bên ngoài.

Độ tương phản của các cặp chữ và nền chính đạt mức AA của WCAG 2.1 [@ref:w2-wcag], tức từ 4,5 trở lên. Chuyển động được dùng tiết chế, không áp dụng cho số tiền và biểu đồ, và tắt khi hệ điều hành bật chế độ giảm chuyển động.

## Tiểu kết

Chương này đã chuyển yêu cầu của Chương 3 thành thiết kế. Kiến trúc nguyên khối theo module với một PostgreSQL giữ được giao dịch đơn giản cho nghiệp vụ tài chính và phù hợp với nguồn lực của nhóm, trong khi ranh giới module vẫn được kiểm tra tự động.

Bất biến quan trọng nhất nằm ở cơ sở dữ liệu; hợp đồng API thống nhất, Policy từ chối mặc định, tách người lập và người duyệt tạo thành lớp bảo vệ thứ hai ở tầng ứng dụng.

Một số phần vượt khỏi khung tạo, đọc, sửa, xóa thông thường: các chức năng AI, mã QR, thanh toán VietQR, việc nền, thông báo đẩy và sao lưu. Chương 5 trình bày các giải pháp này.
