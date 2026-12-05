<!--
Dàn ý chương 5 (W2). Nguồn: ADR §1.2-1.5, §2, §6; docs/reports/a1-evaluation-v0.1.md, apps/api/src/modules/ai/kb/evaluation.md,
docs/analysis/a3-evaluation-v0.1.md, docs/evaluation/ocr-synthetic-v0.1.md, docs/poc/poc-06-qr-v0.1.md, docs/evaluation/demo-03-04-qr-v0.1.md,
ops/deploy/README.md §9 và §11, ops/backup/, D-050/D-098/D-122/D-135/D-139/D-164/D-167; mã apps/api/src/modules/{ai,qr,pay,ntf},
apps/api/src/platform/jobs, apps/web/src/features/meter/ocr, apps/web/src/pwa/worker.js (đối chiếu 05/12/2026).
5.1 AI Gateway và Global AI Kill Switch
5.2 Các chức năng AI: A1, A2, A3, OCR
5.3 QR ra vào và QR thiết bị
5.4 Thanh toán VietQR và cổng SePay
5.5 Hàng đợi việc nền trên PostgreSQL
5.6 Web Push
5.7 Sao lưu và khôi phục
5.8 Tiểu kết
-->

# Giải pháp công nghệ

Chương 4 trình bày kiến trúc, cơ sở dữ liệu, API và phân quyền của hệ thống. Chương này đi vào các giải pháp công nghệ có độ phức tạp riêng: cổng AI và công tắc dừng khẩn cấp, bốn chức năng AI, QR ra vào, thanh toán VietQR, hàng đợi việc nền, Web Push, cùng sao lưu và khôi phục. Với mỗi giải pháp, nhóm nêu vấn đề cần giải quyết, cách làm, lý do chọn và giới hạn còn lại. Số đo chi tiết thuộc Chương 7, nên chương này chỉ nhắc kết quả khi cần để đánh giá việc chọn thiết kế.

Mọi giải pháp dưới đây tuân theo ba ràng buộc đã được phê duyệt từ đầu dự án. Thứ nhất, hệ thống chỉ chạy trên một máy chủ với một cơ sở dữ liệu PostgreSQL, không dùng Redis, Kafka hay Kubernetes. Thứ hai, dữ liệu cư dân và ảnh không được gửi tới dịch vụ AI bên ngoài (D-022), và toàn bộ dữ liệu của hệ thống đang chạy là dữ liệu tổng hợp. Thứ ba, các chức năng hỗ trợ bằng AI chỉ đưa ra gợi ý, người có thẩm quyền vẫn là bên quyết định.

## AI Gateway và Global AI Kill Switch

### Vấn đề và quyết định thiết kế

Hệ thống có bốn chức năng AI: A1 phân loại phản ánh, A2 hỏi đáp FAQ, A3 phát hiện bất thường chỉ số nước và A4 đọc chỉ số đồng hồ bằng nhận dạng ký tự quang học (OCR). Nếu mỗi chức năng tự gọi mô hình, các quy tắc về quyền, dữ liệu cá nhân và tắt khẩn cấp sẽ bị lặp lại và dễ lệch nhau. Vì vậy ADR-P06 quy định mọi lần chạy AI đi qua một điểm duy nhất là AI Gateway, và mô-đun gọi AI không được tự nhập một thư viện mạng hay SDK nào.

Ba chính sách nền tảng được phê duyệt cho cổng này. AI cục bộ là mặc định. Mô hình ngôn ngữ lớn (LLM) bên ngoài nằm ở mức L0, tức tắt, và theo D-122 chỉ được phép bật như tùy chọn với dữ liệu tổng hợp đã che tên, số điện thoại và số căn. Công tắc dừng toàn cục (Global AI Kill Switch) luôn có hiệu lực cao nhất. Tại thời điểm viết, hệ thống chưa cài adapter LLM bên ngoài nào; nhánh này chỉ tồn tại như một cổng đóng.

### Thứ tự kiểm tra khi chạy

Mỗi lần chạy đi qua sáu bước theo thứ tự cố định, thể hiện ở mã nguồn của `GatewayService` và ở [@fig:ar08]. Bước đầu là kiểm tra Policy trên hành động thật của người dùng; bị từ chối thì dừng, chưa nạp dữ liệu nào. Bước hai kiểm tra công tắc dừng: nếu đang dừng, lần chạy bị từ chối bằng mã `AI_STOPPED` và được ghi trạng thái `refused_kill_switch`; nếu cờ của riêng chức năng đang tắt thì bỏ qua. Chỉ sau đó cổng mới nạp ngữ cảnh, trong đó Policy mức đối tượng vẫn áp dụng (FR-AI-09).

Bước bốn loại các ca khẩn cấp ra khỏi AI hoàn toàn (FR-AI-03, FR-EMG-01), dù người gọi yêu cầu gì. Bước năm chọn nhánh: nhánh cục bộ là mặc định; nhánh ngoài bị chặn ở L0, được ghi `blocked_by_guard`, và lần chạy tiếp tục cục bộ. Bước sáu gọi mô hình cục bộ với thời hạn chờ; kết quả sai định dạng, lỗi hoặc quá hạn đều trả về một giá trị dự phòng để luồng thủ công tiếp tục. Mọi lỗi của chính cổng, chẳng hạn cờ hỏng hoặc cơ sở dữ liệu lỗi, khiến lần chạy bị từ chối, vì cổng không gọi mô hình khi còn nghi ngờ.

![Kiến trúc AI Gateway: Policy, Kill Switch, PayloadGuard, nhánh cục bộ và nhánh ngoài đóng](../../architecture/diagrams/ar-08.html){#fig:ar08}

Kết quả của mô hình luôn được coi là chưa tin cậy cho đến khi hàm kiểm tra của bên gọi chấp nhận. Đầu vào đến mô hình có cấu trúc và có ranh giới rõ, không nối văn bản tự do vào câu lệnh. Bộ lọc PayloadGuard dò các mẫu như số điện thoại trước khi dữ liệu có thể rời nhánh cục bộ; vì nhánh ngoài đang đóng nên bộ lọc này là lớp chặn dự phòng, chưa phải đường dữ liệu đang chạy. Nhật ký sử dụng (`ai_usage_log`) ghi trạng thái từng lần chạy, gồm `ok`, `error`, `timeout`, `blocked_by_guard`, `refused_kill_switch` và `below_threshold`, nên việc tắt hay chặn đều có dấu vết.

### Kill Switch và quyền điều khiển

Công tắc dừng giải quyết tình huống một chức năng AI hành xử sai và quản trị cần dừng ngay mà không phải triển khai lại. Theo D-050, việc kích hoạt thuộc về Quản trị hệ thống hoặc Trưởng hay Phó Ban quản lý (BQL), còn việc hủy kích hoạt chỉ thuộc về Quản trị hệ thống và phải kèm lý do. Các cờ AI cục bộ và cờ LLM bên ngoài cũng chỉ Quản trị hệ thống được sửa. Sự bất đối xứng này có chủ ý: dừng phải dễ và nhanh, còn bật lại phải có người chịu trách nhiệm kỹ thuật. Mọi thao tác đều được ghi vào nhật ký kiểm toán.

Trạng thái công tắc được đọc từ cơ sở dữ liệu ở mỗi lần gọi, không có bộ nhớ đệm, nên một tiến trình khác thấy thay đổi ngay khi giao dịch hoàn tất. Các route điều khiển (`ai.control.*`) không bị công tắc chặn, vì nếu chặn thì không ai hủy được trạng thái dừng. D-050 là quyết định của người dùng nhưng SRS chưa có yêu cầu chức năng cho công tắc, nên điểm này được ghi nhận như một đề nghị thay đổi riêng.

![Hoạt động bật và tắt Kill Switch theo vai trò](../../diagrams/detail/png/fn-killswitch-ad.png){#fig:killswitchad}

Giới hạn của giải pháp là mô hình cục bộ cho A1 là một bộ phân loại tự cài đặt, không phải mô hình ngôn ngữ; cổng chỉ trừu tượng hóa việc gọi qua `LocalAiProvider`. Điều này đủ cho phạm vi đồ án, nhưng kiến trúc cổng chưa được kiểm chứng với một LLM thực.

## Các chức năng AI

### A1: gợi ý phân loại phản ánh

Người tiếp nhận phản ánh phải gán nhóm sự cố và mức ưu tiên cho từng ticket, và nhầm nhóm làm việc đến sai đội. A1 gợi ý nhóm trong chín nhóm (như điện, nước, thang máy, tiếng ồn) và mức ưu tiên `high` hoặc `normal`. A1 không bao giờ gợi ý mức `urgent` (BR-753), và dưới ngưỡng tin cậy thì không hiển thị gợi ý (FR-AI-05).

Mô hình là hồi quy logistic trên đặc trưng TF-IDF, viết tay, huấn luyện tất định và chạy cục bộ không cần gói ngoài. Nhóm chọn cách này thay cho một mô hình ngôn ngữ vì ba lý do: không cần gửi văn bản của cư dân đi đâu, chạy được trên máy chủ 2 vCPU và 4 GB, và cùng dữ liệu cho cùng kết quả nên kiểm thử lặp lại được. Cảnh báo khẩn của A1 là hợp của cảnh báo từ khóa và bộ dò học máy, nên AI chỉ thêm cảnh báo, không bao giờ bỏ cảnh báo của quy tắc từ khóa (FR-AI-03).

Trên tập thử tổng hợp 90 câu, macro-F1 của A1 là 0,839 so với 0,407 của baseline từ khóa, và recall ca khẩn là 80,0% so với 73,3% (chi tiết ở Chương 7). Dữ liệu do một người soạn và gán nhãn, nên số đo có thể lạc quan và không cho phép suy ra hiệu quả trên phản ánh thật. Ngưỡng tin cậy mặc định là một đề xuất cấu hình, và nhóm không chỉnh nó theo tập thử.

### A2: hỏi đáp dựa trên FAQ đã duyệt

Cư dân thường hỏi lại những câu giống nhau về hồ bơi, giờ sử dụng hay rác tái chế. A2 trả lời bằng cách trích đoạn từ các bài FAQ do BQL soạn và duyệt, không sinh văn bản mới. Mỗi bài có phiên bản và ngày hiệu lực, việc soạn và duyệt tách người (maker và checker), và A2 chỉ đọc các bản đã duyệt còn hiệu lực trong phạm vi tòa nhà của người hỏi.

Truy xuất dùng tìm kiếm toàn văn của PostgreSQL với cấu hình `simple`, nên không cần dịch vụ tìm kiếm riêng. Khi không đủ căn cứ, A2 từ chối thay vì đoán, và các câu về công nợ, thông tin căn hộ hay pháp lý được chuyển sang BQL. A2 không có đường đọc dữ liệu công nợ hay người ở, không gọi AI bên ngoài và không tự tạo ticket. Đây là thiết kế phòng thủ: bộ từ khóa chặn có thể từ chối nhầm một câu hỏi chung, và nhóm chấp nhận cái giá đó để không làm lộ dữ liệu căn khác.

Phép đo trên 14 câu cho thấy truy xuất toàn văn chưa hơn baseline từ khóa (Recall@5 là 5/6 so với 6/6), vì cấu hình `simple` giữ dấu nên không tìm ra câu viết không dấu như `ho boi`. Điều kiện cứng là không rò dữ liệu căn khác đạt trên cả hai bộ truy xuất. Nhóm công bố kết quả này như một hạn chế và không tuyên bố A2 cải thiện chất lượng truy xuất.

![Hoạt động hỏi đáp FAQ của A2](../../diagrams/detail/png/fn-faq-ad.png){#fig:faqad}

### A3: phát hiện bất thường chỉ số nước

Chỉ số nước tăng vọt hoặc bằng không kéo dài thường là rò rỉ hoặc hỏng đồng hồ, và kỹ thuật viên cần biết sớm. A3 kết hợp quy tắc cứng (số 0 kéo dài từ hai kỳ trở lên, nhảy từ ba lần trung bình trượt) với z-score từ 3 trở lên trên cửa sổ 12 kỳ, và chỉ chạy khi có tối thiểu 6 kỳ lịch sử. A3 chỉ phát hiện mức tăng bất thường. Quy tắc chỉ số giảm đã được mô-đun đo đếm chặn từ đầu bằng trạng thái `rejected`, nên A3 không lặp lại.

Trên chuỗi tổng hợp 200 căn và 24 kỳ, A3 phát hiện đủ 83 trên 83 sự cố có nhãn, so với 31 của baseline tăng trên 200 phần trăm. Đổi lại precision của A3 là 0,75 so với 1,00, và nguồn cảnh báo giả chính là các căn trống, vì A3 chưa biết tình trạng cư trú. Dữ liệu do chính nhóm sinh nên kết quả chỉ chứng minh mã chạy đúng thiết kế. Hướng giảm cảnh báo giả là đọc trạng thái cư trú qua cổng của mô-đun cư trú, việc này cần một quyết định riêng.

### A4: OCR đọc chỉ số trên thiết bị

Nhập chỉ số bằng tay chậm và hay nhầm chữ số. Chức năng OCR cho phép người dùng chụp ảnh đồng hồ để hệ thống gợi ý số. Theo D-022, ảnh đồng hồ không được gửi ra dịch vụ ngoài, nên nhóm chạy `tesseract.js` [@ref:w2-tesseract] ngay trong trình duyệt, với engine, tệp WebAssembly và dữ liệu ngôn ngữ tự phục vụ cùng nguồn gốc với ứng dụng. Chính sách bảo mật nội dung (CSP) của máy chủ chặn mọi yêu cầu ra ngoài nguồn gốc, và bộ chấm điểm chạy dưới đúng CSP này.

Máy chủ không lưu gợi ý hay độ tin cậy của OCR, chỉ nhận chỉ số cuối cùng mà người dùng đã xác nhận. Cờ `feature_ocr` mặc định tắt (D-139), và chức năng chỉ đọc phần nguyên của số, bỏ các bánh số thập phân. Kết quả luôn qua bước người xác nhận.

Trên bộ 100 ảnh tổng hợp giữ riêng, OCR khớp đúng 97 ảnh, với thời gian trung vị khoảng 1,4 giây trên máy phát triển (số đầy đủ ở Chương 7). Một ảnh sai vẫn có độ tin cậy 87, gần mức trung vị của ảnh đúng, nên độ tin cậy không đủ để bỏ bước xác nhận. Kết quả này chỉ là đánh giá trên ảnh tổng hợp, chưa có ảnh thực địa, và chưa đo trên điện thoại.

## QR ra vào và QR thiết bị

### Vấn đề và mô hình mã

Hệ thống cần ba loại mã QR: mã khách và mã chuyển đồ cho cổng ra vào, và mã gắn thiết bị để kỹ thuật viên chứng minh có mặt khi làm việc bảo trì. Rủi ro chung là mã bị đoán, bị chép hoặc dùng lại. Nhóm đặt các quy tắc: mã chứa ít nhất 128 bit ngẫu nhiên (BR-741), cơ sở dữ liệu chỉ lưu giá trị băm SHA-256 của mã, và mã thiết bị chỉ hiển thị một lần khi tạo.

Mã thông thường lấy từ 16 byte ngẫu nhiên của hệ điều hành, mã hóa base64url thành 22 ký tự. Với mã khách và mã giao hàng, nhóm dùng HMAC-SHA256 có phân tách miền trên người gọi, khóa Idempotency-Key và thời điểm tạo, rồi cắt còn 128 bit. Cách này cho phép dựng lại đúng mã khi cùng một yêu cầu được gửi lại, nên bảng idempotency không phải giữ mã gốc, trong khi mã vẫn không đoán được nếu không có khóa. Thời điểm tạo ngăn một khóa idempotency dùng lại sau 24 giờ sinh ra cùng mã.

### Quét hai bước và xử lý đồng thời

Cổng ra vào chia việc quét thành hai bước: kiểm tra (`check`) rồi quyết định (`decide`). Bảo vệ thấy hạn, lượt còn lại và cổng ở bước một, rồi mới xác nhận cho vào hoặc từ chối kèm lý do ở bước hai. Hai bước có hai nhóm giới hạn tốc độ riêng, để một lần quét đầy đủ không tiêu hai lượt trong cùng một hạn mức. Khi hai bảo vệ xác nhận cùng lúc một mã còn một lượt, hệ thống bảo đảm đúng một lần thành công (SC-204, kiểm bằng kịch bản DEMO-04).

Chiều ra luôn được ghi nhận kể cả khi hết lượt vào, vì chặn người ra không phục vụ mục tiêu an ninh nào. Khi mất mạng, bảo vệ nhập bù sự việc sau đối soát; dòng nhật ký mang nhãn nhập bù, có hai mốc thời gian và không trừ lượt, trong giới hạn mặc định 72 giờ về trước. Với mã thiết bị, việc quét phải đúng người được giao, đúng thiết bị và trong ca làm việc, nếu không bị từ chối và ghi `qr.asset_denied`. Khi mã hỏng, kỹ thuật viên nhập mã thiết bị và ảnh, và hệ thống gắn nhãn ngoại lệ chờ BQL xác nhận.

![Lược đồ tiến trình quét QR tại cổng](../../diagrams/detail/png/uc-45-sq.png){#fig:uc45sq}

### Quét bằng camera và giới hạn

Phía thiết bị, trang quét dùng giao diện `BarcodeDetector` của trình duyệt khi có, và kiểm tra hỗ trợ định dạng `qr_code` bằng `getSupportedFormats()` chứ không đoán theo tên trình duyệt [@ref:w2-mdn-barcode]. Khi thiếu hỗ trợ, trang hiện rõ và cho nhập mã bằng tay. D-101 cho phép cài thêm `zxing-wasm` bản 3.1.5 với tệp `.wasm` tự phục vụ, nhưng chỉ khi iPhone thử thiếu `BarcodeDetector`; chưa có bằng chứng từ thiết bị nên gói này chưa được cài. Camera chỉ mở sau thao tác người dùng, và track được dừng khi trang ẩn hoặc rời đi.

Nhật ký quét QR và ảnh đồng hồ được xóa sau 12 tháng tính theo giờ Việt Nam; tác vụ dọn chỉ có quyền đọc và xóa. Hạn này nằm cố định trong mã, trong khi SRS ghi là giá trị cấu hình. Người dùng chấp nhận lệch này ngày 02/12/2026 (D-164) và nhóm ghi vào hạn chế. Cuối cùng, PoC giải mã trên thiết bị thật (PoC-6) chưa được nghiệm thu: mã và trang thử đã có, nhưng chưa có số đo trên iPhone hay Android thật. Đây là hạn chế quan trọng nhất của giải pháp QR.

## Thanh toán VietQR và cổng SePay

### Vấn đề và hướng chọn

Cư dân cần trả phí bằng chuyển khoản, và BQL cần đối soát khoản nhận với khoản phải thu mà không nhập tay từng giao dịch. Nhóm chọn VietQR cho phía cư dân và SePay, tức dịch vụ báo biến động số dư qua webhook, cho phía đối soát. Quyết định D-167 đặt nguyên tắc về chuỗi VietQR: nó được sinh ở máy chủ bằng bộ mã QR đã có trong dự án với mức sửa lỗi L, không dùng dịch vụ tạo ảnh QR của bên thứ ba, vì dịch vụ đó sẽ nhìn thấy số tài khoản và số tiền.

Mỗi yêu cầu thanh toán có một mã thanh toán gắn tiền tố `SA` và hết hạn sau 72 giờ theo cấu hình mặc định. Cư dân chuyển khoản kèm mã đó; khi ngân hàng báo tiền vào, SePay gọi webhook của hệ thống và bước khớp tự động ghi nhận khoản thanh toán.

### Webhook, tính lặp và khớp giao dịch

Webhook không có phiên đăng nhập và không có CSRF, nên được xác thực bằng khóa API trong tiêu đề `Authorization` hoặc chữ ký HMAC-SHA256 trong `X-SePay-Signature`. Mỗi sự kiện được lưu vào bảng `provider_event` với ràng buộc duy nhất trên mã giao dịch của nhà cung cấp, nên một webhook gửi lại không sinh bản ghi thứ hai. Việc khớp không chạy ngay trong yêu cầu webhook: sự kiện được xếp vào hàng đợi với khóa chống trùng `pay.gateway_match:<id>`, rồi job `pay.gateway_match` khớp với khoản phải thu, phân bổ thanh toán theo FR-PAY-02 và ghi kiểm toán.

Tách bước nhận khỏi bước khớp làm webhook trả lời nhanh và cho phép thử lại bằng hàng đợi mà không mất sự kiện. Khóa chống trùng ở mức thanh toán (`gw:<nhà cung cấp>:<mã giao dịch>`) là lớp bảo vệ thứ hai. Giao dịch không khớp được, ví dụ do thiếu tài khoản hệ thống `system.payment_gateway`, rơi vào hàng ngoại lệ để BQL xử lý tay, không bị bỏ. Tài khoản hệ thống đó do seed tạo, bị vô hiệu hóa và không có vai trò, nên không ai đăng nhập được bằng nó.

![Hoạt động thanh toán VietQR và đối soát](../../diagrams/detail/png/pay01-ad.png){#fig:pay01ad}

### Ba chế độ và trạng thái thực tế

Cấu hình `PAYMENT_PROVIDER` có ba giá trị. Chế độ `mock` là mặc định: cư dân vẫn tạo được QR, và Quản trị hệ thống dùng màn giả lập thay ngân hàng. Chế độ `sepay_sandbox` dùng công cụ mô phỏng của SePay với tiền giả. Chế độ `sepay_live` dùng tiền thật, phải bật thêm một công tắc trong ứng dụng, và mỗi yêu cầu bị giới hạn bởi `PAYMENT_LIVE_CAP_VND`, mặc định 50.000 đồng. Khi chạy ở chế độ `mock`, webhook SePay bị bỏ qua và ghi cảnh báo.

Về trạng thái thực tế: webhook SePay thật, sandbox và Live chưa được chạy thử trên môi trường trực tuyến. Các phần này mới được kiểm bằng kiểm thử API (chữ ký, khớp, ngoại lệ) và kịch bản e2e DEMO-09 ở chế độ `mock`. Việc bật Live phụ thuộc vào việc người dùng mở tài khoản SePay, nên đây là hạn chế cần nêu rõ khi đánh giá mức hoàn thiện.

## Hàng đợi việc nền trên PostgreSQL

### Lựa chọn và cơ chế

Hệ thống có nhiều việc chạy nền: khớp thanh toán, nhắc nợ, chốt kỳ, dọn log, gửi thông báo và các tác vụ định kỳ. Ràng buộc không dùng Redis hay hệ thống hàng đợi riêng nên nhóm tự xây hàng đợi trên bảng `job_queue` của PostgreSQL, với lợi ích là việc xếp hàng có thể nằm trong cùng giao dịch với dữ liệu nghiệp vụ. Mô-đun làm việc qua một cổng trừu tượng `JobQueuePort`, nên có thể thay bằng công cụ khác nếu quy mô tăng.

Worker nhận việc bằng truy vấn `FOR UPDATE SKIP LOCKED`, nên nhiều worker hay nhiều tiến trình không giành cùng một dòng và không chờ nhau [@ref:w2-pg-skip-locked]. Một việc có thể mang khóa chống trùng `dedupe_key` (tối đa 150 ký tự) với ràng buộc duy nhất, nên xếp hàng hai lần chỉ tạo một việc. Khi lỗi, việc được thử lại với thời gian chờ bằng min(30 giây nhân 2 mũ (n trừ 1), 1 giờ) cộng tối đa 10 phần trăm nhiễu ngẫu nhiên, và tối đa 5 lần thử theo mặc định. Nhiễu tránh việc nhiều job lỗi cùng lúc thử lại đồng thời.

### Lịch chạy theo khe thời gian

Bộ lập lịch khai báo lịch trong mã, không dùng biểu thức cron, theo giờ Việt Nam. Mỗi lần kiểm tra, nó xếp vào hàng đợi khe đến hạn gần nhất của mỗi lịch, với khóa chống trùng dạng `cron:<loại>:<khe>`. Hệ quả có chủ ý: nếu hai tiến trình cùng chạy bộ lập lịch, hoặc khe đã xong, thì không phát sinh việc mới; nếu máy bị dừng, khi chạy lại hệ thống chỉ bù khe mới nhất, không bù hết các khe đã lỡ. Dữ liệu việc mang theo khe để trình xử lý biết kỳ nào mình đang phục vụ.

Worker và bộ lập lịch chạy ngay trong tiến trình `api`, không có dịch vụ thứ hai trong Compose. Cách này đơn giản và đủ cho một máy chủ, nhưng nghĩa là việc nặng cạnh tranh tài nguyên với yêu cầu web. Nếu cần, việc tách worker ra một tiến trình riêng là thay đổi triển khai chứ không đổi mã nghiệp vụ.

## Web Push

### Phạm vi và nguyên tắc riêng tư

Thông báo trong ứng dụng chỉ đến người đang mở ứng dụng. Web Push là kênh ngoài của FR-NTF-05, cho phép nhắc cư dân khi ứng dụng đã đóng. D-135 duyệt ở mức tối thiểu: người dùng tự bật, chỉ ba loại thông báo (cập nhật ticket của mình, nhắc phí và nợ, cảnh báo khẩn), và nội dung chung, không kèm thông tin cá nhân hay số tiền. Chi tiết xem trong ứng dụng sau khi đăng nhập. Nguyên tắc này theo D-022, vì nội dung đẩy đi qua dịch vụ đẩy của hãng trình duyệt.

### Cơ chế và vòng đời đăng ký

Hệ thống dùng chuẩn Web Push [@ref:w2-rfc8030] với định danh máy chủ VAPID [@ref:w2-rfc8292] và gói `web-push` để gửi, còn nội dung được mã hóa theo chuẩn mã hóa thông điệp Web Push [@ref:w2-rfc8291]. Trình duyệt đăng ký qua service worker của PWA [@ref:w2-sw] và gửi đăng ký lên máy chủ, nơi nó được lưu theo người dùng. Khóa VAPID chỉ nằm ở GitHub Environments và trên VPS. Tính năng chỉ hoạt động khi `WEB_PUSH_ENABLED=true` và đủ ba giá trị VAPID hợp lệ; thiếu hoặc sai thì tắt và ghi cảnh báo, nên mặc định hệ thống không gửi gì.

Đăng ký được thu hồi khi dịch vụ đẩy trả về 404 hoặc 410, tức đăng ký không còn tồn tại, và khi người dùng hết quan hệ cư trú. Lỗi gửi khác được ghi trạng thái gửi lỗi và thử lại (FR-NTF-05). Nếu cờ thông báo tắt thì không gửi.

![Vòng đời đăng ký Web Push](../../diagrams/detail/png/st-push-subscription.png){#fig:stpushsub}

Giới hạn: Web Push trên iPhone chỉ hoạt động khi ứng dụng đã được cài vào màn hình chính, và nhóm chưa thử trên thiết bị thật. Hành vi của từng hãng trình duyệt với kênh này nằm ngoài quyền kiểm soát của hệ thống, nên push chỉ là kênh bổ sung, không phải kênh duy nhất cho cảnh báo khẩn.

## Sao lưu và khôi phục

### Mục tiêu và cách đạt

D-098 đặt mục tiêu RPO 24 giờ và RTO 4 giờ (NFR-12) cho một hệ thống một máy, không có bản sao hay máy thứ hai. Nhóm chọn cách rẻ nhất đạt được mục tiêu đó: một bản `pg_dump` định dạng custom, nén, cùng bản sao thư mục tệp mỗi ngày, kèm giá trị băm sha256 để kiểm tra nguyên vẹn. Bản dump dùng một vai trò chỉ đọc để giảm quyền.

Systemd timer `sa-backup@.timer` chạy lúc 02:30 giờ Việt Nam với `Persistent=true`, nên một lần lỡ lịch do máy tắt sẽ được chạy bù khi máy bật. Mỗi môi trường giữ 7 bản hằng ngày, cộng 5 bản có nhãn, ví dụ bản chụp ngay trước khi deploy. Hai dự án Compose `staging` và `prod` có thư mục và timer riêng, và sơ đồ ở [@fig:archbackup] cho thấy luồng sao lưu và khôi phục.

### Cổng chặn trước deploy

Sao lưu chỉ có giá trị nếu khôi phục được, nên deploy lên prod bị chặn khi hai điều kiện chưa thỏa. Điều kiện thứ nhất là timer sao lưu hằng ngày đang bật, và bản mới nhất không quá 26 giờ và đúng sha256. Điều kiện thứ hai là biên bản khôi phục thử mới nhất của prod ở trạng thái ĐẠT. Chỉ systemd timer được tính, nên một công việc cron do ai đó tự thêm không mở được cổng. Khi cổng thông qua, script tự sao lưu ngay trước deploy, và rollback theo thẻ phiên bản của ảnh Docker.

Khôi phục thử chạy vào một cơ sở dữ liệu tạm bằng `restore-check.sh`, rồi ghi biên bản. Nhóm lặp lại bước này sau lần deploy đầu, khi đã có volume tệp, và trước buổi demo. [[TODO: ghi số lần khôi phục thử đạt trên prod và thời gian khôi phục đo được theo biên bản; số liệu thuộc Chương 7, W3 cung cấp]]

Giới hạn là bản sao nằm cùng máy chủ nên mất máy là mất cả bản sao, trừ khi người vận hành chép ra ngoài VPS theo hướng dẫn của `ops/backup`. Đây là sự đánh đổi chi phí đã được chấp nhận ở D-098: không có sao chép ngoài máy, không HA, và RPO tối đa là một ngày dữ liệu.

## Tiểu kết

Chương này trình bày các giải pháp công nghệ cho chức năng đặc thù của hệ thống. AI Gateway đưa Policy, công tắc dừng, loại ca khẩn cấp và dự phòng thủ công vào một điểm duy nhất, và các chức năng A1 đến A4 chạy cục bộ với dữ liệu tổng hợp. Mã QR chỉ lưu giá trị băm và được quét theo hai bước. Thanh toán VietQR dùng webhook idempotent và hàng đợi PostgreSQL. Web Push chỉ gửi nội dung chung, còn sao lưu có cổng chặn trước deploy.

Các giới hạn được nêu cùng giải pháp: AI đánh giá trên dữ liệu tổng hợp, QR chưa nghiệm thu trên thiết bị thật, SePay chưa chạy Live, Web Push chưa thử trên thiết bị thật, và bản sao lưu nằm cùng máy chủ. Chương 6 mô tả cách các thiết kế này được hiện thực và triển khai thành các lát chức năng, quy trình CI/CD và môi trường chạy trực tuyến, còn Chương 7 trình bày số đo kiểm chứng chúng.
