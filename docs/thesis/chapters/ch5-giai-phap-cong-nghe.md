<!--
Dàn ý chương 5. Nguồn: kiến trúc đã duyệt (phần AI), docs/reports/a1-evaluation-v0.1.md, apps/api/src/modules/ai/kb/evaluation.md,
docs/analysis/a3-evaluation-v0.1.md, docs/evaluation/ocr-synthetic-v0.1.md, docs/reports/online-test-0512.md,
ops/deploy/README.md, ops/backup/; mã apps/api/src/modules/{ai,qr,pay,ntf}, apps/api/src/platform/jobs,
apps/web/src/features/meter/ocr, apps/web/src/pwa/worker.js.
Mỗi giải pháp: vấn đề → cách làm → lý do chọn → giới hạn.
-->

# Giải pháp công nghệ

Chương 4 đã trình bày kiến trúc, cơ sở dữ liệu, API và phân quyền của hệ thống. Chương này đi vào những giải pháp có độ phức tạp riêng: cổng AI và công tắc dừng khẩn cấp, bốn chức năng AI, mã QR ra vào, thanh toán VietQR, hàng đợi việc nền, thông báo đẩy, cùng sao lưu và khôi phục. Với mỗi giải pháp, chương nêu vấn đề cần giải quyết, cách làm, lý do chọn và giới hạn còn lại.

Các giải pháp đều chịu ba ràng buộc chung. Hệ thống chạy trên một máy chủ với một cơ sở dữ liệu PostgreSQL, không dùng thêm hạ tầng hàng đợi hay bộ nhớ đệm riêng. Dữ liệu cá nhân và ảnh của cư dân không được gửi tới dịch vụ AI bên ngoài, và toàn bộ dữ liệu của hệ thống đang chạy là dữ liệu tổng hợp. Cuối cùng, chức năng AI chỉ đưa ra gợi ý, còn người có thẩm quyền quyết định.

## Cổng AI và công tắc dừng khẩn cấp

Hệ thống có bốn chức năng dùng AI: phân loại phản ánh, hỏi đáp nội quy, phát hiện bất thường chỉ số nước và đọc chỉ số đồng hồ từ ảnh. Mục này trình bày cách bốn chức năng được kiểm soát tập trung trước khi đi vào từng chức năng.

### Vấn đề và hướng thiết kế

Nếu mỗi chức năng tự gọi mô hình của mình, các quy tắc về quyền, dữ liệu cá nhân, ca khẩn cấp và tắt khẩn cấp sẽ bị lặp lại ở bốn nơi và dễ lệch nhau. Một lỗi ở một chức năng cũng khó được dừng nhanh. Vì vậy nhóm thiết kế một cổng AI (AI Gateway) làm điểm duy nhất mà mọi lần chạy AI ở máy chủ phải đi qua, và các module gọi AI không được tự mở kết nối mạng hay nhập bộ công cụ của nhà cung cấp nào.

Cổng áp dụng ba chính sách. AI cục bộ, chạy ngay trên máy chủ hoặc thiết bị của người dùng, là mặc định. Mô hình ngôn ngữ lớn (LLM) bên ngoài tắt theo mặc định; thiết kế chỉ cho phép bật như một tùy chọn với dữ liệu tổng hợp đã che tên, số điện thoại và số căn, và ở phiên bản hiện tại chưa có thành phần nào gọi ra dịch vụ bên ngoài. Công tắc dừng toàn cục có hiệu lực cao hơn mọi cờ khác.

### Trình tự xử lý một lần chạy

Mỗi lần chạy AI đi qua một chuỗi bước cố định, như [@fig:aigateway]. Bước đầu kiểm quyền của người dùng trên hành động thật, và nếu bị từ chối thì chưa dữ liệu nào được nạp. Bước hai kiểm công tắc dừng toàn cục và cờ của từng chức năng. Bước ba mới nạp ngữ cảnh, trong đó quyền trên từng đối tượng vẫn được áp dụng, nên AI không đọc được dữ liệu mà người gọi không được đọc.

![Trình tự xử lý một lần chạy AI qua cổng AI, các nhánh từ chối đều đưa về thao tác thủ công](../figures/w2-ai-gateway.svg){#fig:aigateway}

Bước bốn loại các ca khẩn cấp ra khỏi AI hoàn toàn, vì chậm trễ hoặc phân loại sai một sự cố cháy hay ngập có hậu quả nghiêm trọng. Bước năm chọn nhánh xử lý, trong đó nhánh bên ngoài hiện luôn bị chặn. Bước sáu gọi mô hình cục bộ với thời hạn chờ. Kết quả sai định dạng, lỗi hoặc quá hạn đều trả về một giá trị dự phòng để người dùng tiếp tục làm thủ công.

Nguyên tắc chung của cổng là khi có nghi ngờ thì không gọi mô hình: cờ cấu hình hỏng hay cơ sở dữ liệu lỗi đều dẫn tới từ chối. Kết quả của mô hình được coi là chưa tin cậy cho đến khi hàm kiểm tra của chức năng gọi chấp nhận. Đầu vào đưa cho mô hình có cấu trúc rõ ràng, không ghép văn bản tự do của người dùng vào câu lệnh. Nhật ký sử dụng AI ghi trạng thái từng lần chạy, kể cả bị chặn hay bị từ chối, nên có thể kiểm tra về sau.

### Công tắc dừng toàn cục

Công tắc dừng giải quyết tình huống một chức năng AI hành xử sai và cần dừng ngay mà không chờ triển khai lại. Quyền kích hoạt thuộc về quản trị hệ thống hoặc trưởng, phó ban quản lý. Quyền bật lại chỉ thuộc về quản trị hệ thống và phải kèm lý do. Sự bất đối xứng này là chủ ý: dừng phải dễ và nhanh, còn bật lại phải do người chịu trách nhiệm kỹ thuật. [@fig:killswitchad] mô tả hai luồng.

![Hoạt động bật và tắt công tắc dừng AI theo vai trò](../../diagrams/detail/png/fn-killswitch-ad.png){#fig:killswitchad}

Trạng thái công tắc được đọc từ cơ sở dữ liệu ở mỗi lần gọi, không lưu đệm, nên thay đổi có hiệu lực ngay sau khi giao dịch hoàn tất. Các thao tác điều khiển công tắc không bị chính công tắc chặn, nếu không sẽ không ai bật lại được. Mọi lần bật, tắt và đổi cờ đều được ghi vào nhật ký thao tác. Giới hạn của giải pháp là cổng mới được kiểm chứng với các mô hình nhỏ chạy cục bộ, chưa với một mô hình ngôn ngữ lớn thật.

## Các chức năng AI

Bốn chức năng AI được chọn vì gắn với những việc lặp lại trong vận hành chung cư. Mỗi chức năng được so với một phương pháp đơn giản hơn (baseline) trên dữ liệu tổng hợp, để biết AI có thực sự thêm giá trị. Số liệu chi tiết và cách đo được trình bày ở Chương 7; mục này chỉ nêu những kết quả cần để đánh giá lựa chọn thiết kế.

### Gợi ý phân loại phản ánh

Người tiếp nhận phải gán nhóm sự cố và mức ưu tiên cho từng phản ánh, và gán nhầm nhóm làm việc đến sai đội. Chức năng gợi ý một trong chín nhóm sự cố, như điện, nước, thang máy hay tiếng ồn, kèm mức ưu tiên cao hoặc thường. Chức năng không bao giờ gợi ý mức khẩn cấp, và khi độ tin cậy dưới ngưỡng thì không hiển thị gợi ý nào. Luồng lấy gợi ý và lưu quyết định được thể hiện ở [@fig:uc43sq].

![Tuần tự lấy gợi ý phân loại qua cổng AI và lưu quyết định của người điều phối](../../diagrams/detail/png/uc-43-sq.png){#fig:uc43sq}

Mô hình là hồi quy logistic trên đặc trưng TF-IDF, tức trọng số theo tần suất từ, do nhóm tự cài đặt. Nhóm chọn cách này thay cho một mô hình ngôn ngữ vì ba lý do: văn bản của cư dân không rời khỏi máy chủ, mô hình chạy được trên máy chủ 2 vCPU, 4 GB, và cùng dữ liệu huấn luyện cho cùng kết quả nên kiểm thử lặp lại được. Cảnh báo khẩn là hợp của bộ từ khóa và bộ phát hiện học máy, nên mô hình chỉ có thể thêm cảnh báo, không bỏ được cảnh báo của quy tắc từ khóa.

Trên tập thử tổng hợp 90 câu, mô hình đạt macro-F1 0,839 so với 0,407 của baseline từ khóa, và tỉ lệ phát hiện ca khẩn 80,0% so với 73,3%. Dữ liệu do một người soạn và gán nhãn nên kết quả có thể lạc quan và không cho phép suy ra hiệu quả trên phản ánh thật. Gợi ý của mô hình và quyết định của người được lưu riêng, nên khi có dữ liệu thật có thể đo mức độ đồng ý.

### Hỏi đáp nội quy

Cư dân thường hỏi lặp lại những câu giống nhau về hồ bơi, giờ sử dụng tiện ích hay phân loại rác. Chức năng hỏi đáp trả lời bằng cách trích đoạn từ các bài hỏi đáp do ban quản lý soạn và duyệt, không sinh văn bản mới. Mỗi bài có phiên bản và ngày hiệu lực, người soạn khác người duyệt, và chức năng chỉ đọc các bản đã duyệt còn hiệu lực trong tòa của người hỏi. [@fig:faqad] mô tả luồng trả lời.

![Hoạt động hỏi đáp nội quy: truy hồi trên tài liệu đã duyệt hoặc chuyển ban quản lý](../../diagrams/detail/png/fn-faq-ad.png){#fig:faqad}

Việc truy hồi dùng tìm kiếm toàn văn có sẵn của PostgreSQL nên không cần thêm dịch vụ tìm kiếm. Khi không đủ căn cứ, chức năng từ chối trả lời thay vì đoán. Câu hỏi về công nợ, thông tin căn hộ hay pháp lý được chuyển sang ban quản lý. Chức năng không có đường nào đọc dữ liệu công nợ hay người ở. Bộ lọc này có thể từ chối nhầm một câu hỏi chung, và nhóm chấp nhận điều đó để không có nguy cơ lộ dữ liệu của căn khác.

Phép đo trên 14 câu cho thấy tìm kiếm toàn văn chưa tốt hơn baseline từ khóa: nó tìm đúng tài liệu cho 5 trên 6 câu có đáp án, còn baseline đạt cả 6. Nguyên nhân là cấu hình tìm kiếm hiện giữ dấu tiếng Việt, nên không khớp được câu gõ không dấu như «ho boi». Cả hai cách đều không để lộ dữ liệu của căn khác. Bỏ dấu khi lập chỉ mục là hướng cải thiện trước mắt.

### Phát hiện bất thường chỉ số nước

Chỉ số nước tăng vọt, hoặc bằng không trong nhiều kỳ, thường là dấu hiệu rò rỉ hoặc hỏng đồng hồ. Chức năng kết hợp hai quy tắc cứng, gồm chỉ số bằng không từ hai kỳ liên tiếp và mức dùng nhảy lên từ ba lần trung bình trượt, với phép đo độ lệch chuẩn (z-score) từ 3 trở lên trên cửa sổ 12 kỳ. Chức năng chỉ chạy khi căn hộ có ít nhất 6 kỳ lịch sử. Kết quả là một cờ cần kiểm tra, với vòng đời như [@fig:stanom].

![Sơ đồ trạng thái của cờ bất thường chỉ số nước](../../diagrams/detail/png/st-anomaly-flag.png){#fig:stanom}

Nhóm chọn phương pháp thống kê thay cho mô hình học máy phức tạp vì mỗi căn chỉ có ít điểm dữ liệu và kỹ thuật viên cần hiểu vì sao một căn bị gắn cờ. Trên chuỗi tổng hợp 200 căn trong 24 kỳ, chức năng phát hiện đủ 83 trên 83 sự cố có nhãn, trong khi baseline «tăng trên 200%» chỉ phát hiện 31. Đổi lại, độ chính xác của cảnh báo là 0,75 so với 1,00 của baseline, và cảnh báo giả chủ yếu đến từ các căn bỏ trống. Dữ liệu do nhóm tự sinh nên kết quả chủ yếu chứng minh mã chạy đúng thiết kế. Hướng giảm cảnh báo giả là cho chức năng biết tình trạng cư trú của căn; phần phân tích vận hành bên dưới đã bổ sung thuộc tính căn và đánh giá lại trên bộ dữ liệu giả lập mới.

### Đọc chỉ số đồng hồ bằng OCR

Nhập chỉ số bằng tay chậm và dễ nhầm chữ số. Chức năng nhận dạng ký tự quang học (OCR) cho phép kỹ thuật viên chụp ảnh đồng hồ và nhận gợi ý chỉ số. Vì ảnh không được gửi ra dịch vụ bên ngoài, nhóm chạy thư viện `tesseract.js` [@ref:w2-tesseract] ngay trong trình duyệt, với bộ nhận dạng và dữ liệu ngôn ngữ được phục vụ từ chính máy chủ của ứng dụng. Chính sách bảo mật nội dung (CSP) của máy chủ chặn mọi yêu cầu ra ngoài nguồn gốc của ứng dụng.

Máy chủ không lưu gợi ý hay độ tin cậy, chỉ nhận chỉ số cuối cùng đã được người dùng xác nhận. Chức năng tắt theo mặc định và chỉ đọc phần nguyên của số. Trên bộ 100 ảnh tổng hợp dành riêng cho việc chấm, OCR đọc đúng 97 ảnh, thời gian trung vị khoảng 1,4 giây trên máy phát triển. Một ảnh đọc sai vẫn có độ tin cậy 87, gần mức trung vị của ảnh đọc đúng, nên độ tin cậy không đủ để bỏ bước người xác nhận. Kết quả mới có trên ảnh tổng hợp, chưa đo trên ảnh chụp thực địa và trên điện thoại.

## Mã QR ra vào và mã QR thiết bị

Hệ thống dùng mã QR cho khách và người giao hàng, cho việc chuyển đồ, thi công, và cho thiết bị cần bảo trì. Mục này trình bày cách sinh mã, cách quét và giới hạn trên thiết bị thật.

### Sinh mã an toàn

Rủi ro chung của mã QR là bị đoán, bị chụp lại hoặc dùng lại. Mỗi mã chứa ít nhất 128 bit ngẫu nhiên, cơ sở dữ liệu chỉ lưu giá trị băm SHA-256, và mã thiết bị chỉ hiển thị một lần khi tạo. Nếu cơ sở dữ liệu bị lộ, kẻ tấn công cũng không dựng lại được mã để qua cổng.

Mã thông thường được sinh từ 16 byte ngẫu nhiên của hệ điều hành. Riêng mã khách và mã giao hàng được tính bằng HMAC-SHA256, một hàm băm có khóa bí mật, trên người tạo, khóa chống ghi lặp và thời điểm tạo, rồi cắt còn 128 bit. Nhờ vậy khi cư dân gửi lại đúng một yêu cầu do mạng lỗi, máy chủ dựng lại được đúng mã đã cấp mà không phải lưu mã gốc, còn người không có khóa bí mật thì không đoán được.

### Quét hai bước và xử lý đồng thời

Tại cổng, bảo vệ quét mã theo hai bước kiểm tra và quyết định, như sơ đồ tuần tự [@fig:uc37-sq] ở Chương 4. Hai bước có giới hạn tốc độ riêng, nên một lượt quét đầy đủ không bị tính hai lần. Khi hai bảo vệ cùng xác nhận một mã chỉ còn một lượt, việc trừ lượt được thực hiện nguyên tử trong cơ sở dữ liệu nên đúng một người thành công; tình huống này có trong kịch bản kiểm thử ở Chương 7.

Chiều ra vẫn được ghi nhận dù mã đã hết lượt vào, để nhật ký phản ánh đúng ai đã rời đi. Khi mất mạng, bảo vệ nhập bù sau khi có mạng lại; bản ghi được gắn nhãn nhập bù, lưu cả thời điểm thực tế và thời điểm nhập, và chỉ cho nhập trong 72 giờ. Với mã thiết bị, hệ thống chỉ chấp nhận người được giao đúng thiết bị trong ca làm việc. Khi mã dán trên thiết bị bị hỏng, kỹ thuật viên nhập mã thiết bị kèm ảnh, và lần làm việc đó được đánh dấu ngoại lệ chờ ban quản lý xác nhận.

### Quét bằng camera và giới hạn

Trên thiết bị, trang quét dùng giao diện nhận dạng mã vạch có sẵn của trình duyệt (`BarcodeDetector`) và hỏi trình duyệt xem có hỗ trợ định dạng QR hay không thay vì đoán theo tên trình duyệt [@ref:w2-mdn-barcode]. Khi không hỗ trợ, trang báo rõ và cho nhập mã bằng tay. Camera chỉ mở sau khi người dùng bấm, và dừng ngay khi rời trang. Cách làm này không cần thêm thư viện giải mã, nhưng một số trình duyệt, đặc biệt trên iPhone, có thể không hỗ trợ giao diện này. Nhóm chưa nghiệm thu việc quét trên thiết bị thật, nên đây là hạn chế cần kiểm chứng trước khi đưa vào sử dụng.

## Thanh toán VietQR và đối soát tự động

Cư dân cần trả phí bằng chuyển khoản, còn ban quản lý cần biết khoản tiền nào trả cho căn nào mà không phải dò sao kê và nhập tay. Mục này trình bày cách hệ thống tạo mã thanh toán, nhận báo có và các chế độ chạy.

### Tạo mã thanh toán

Nhóm chọn chuẩn VietQR cho phía cư dân và SePay, một dịch vụ báo biến động số dư qua webhook, cho phía đối soát. Chuỗi VietQR được sinh ngay tại máy chủ của hệ thống, không dùng dịch vụ tạo ảnh QR của bên thứ ba, vì dịch vụ đó sẽ nhìn thấy số tài khoản và số tiền. Mỗi lệnh thanh toán có một mã nội dung chuyển khoản riêng và hết hạn sau 72 giờ theo mặc định. Cư dân chuyển khoản kèm mã đó, và hệ thống dùng mã để biết khoản tiền thuộc lệnh nào. [@fig:pay01ad] mô tả toàn bộ luồng từ lúc tạo mã đến khi gạch nợ.

![Hoạt động thanh toán VietQR: tạo mã, chuyển khoản, nhận báo có, gạch nợ tự động hoặc đưa vào ngoại lệ](../../diagrams/detail/png/pay01-ad.png){#fig:pay01ad}

### Nhận báo có và khớp giao dịch

Webhook do bên ngoài gọi vào nên không có phiên đăng nhập; hệ thống xác thực nó bằng khóa API hoặc chữ ký HMAC-SHA256. Mỗi sự kiện được lưu với ràng buộc duy nhất theo mã giao dịch của nhà cung cấp, nên khi nhà cung cấp gửi lại, hệ thống không ghi hai lần. Việc khớp không chạy ngay trong yêu cầu webhook mà được xếp vào hàng đợi, rồi một việc nền khớp sự kiện với lệnh thanh toán, phân bổ vào khoản phải thu và ghi nhật ký.

Tách bước nhận khỏi bước khớp giúp webhook trả lời nhanh và cho phép thử lại mà không mất sự kiện. Khóa chống ghi lặp ở mức giao dịch thu là lớp bảo vệ thứ hai chống ghi hai lần. Khoản không khớp được, chẳng hạn chuyển thiếu tiền, được đưa vào danh sách ngoại lệ để kế toán xử lý, không bị bỏ qua. Giao dịch tự động được ghi dưới một tài khoản hệ thống không đăng nhập được và không có vai trò, nên nhật ký phân biệt rõ khoản do máy ghi và khoản do người ghi.

### Các chế độ chạy và phạm vi đã kiểm chứng

Hệ thống có ba chế độ, như [@tab:paymodes]. Chế độ giả lập là mặc định và cho phép diễn tập toàn bộ luồng mà không liên quan tới ngân hàng. Chế độ dùng tiền thật phải bật thêm một công tắc trong ứng dụng và mỗi lệnh bị giới hạn số tiền, mặc định 50.000 đồng, để một lỗi cấu hình không gây thiệt hại lớn.

Bảng: Ba chế độ của cổng thanh toán {#tab:paymodes}
| Chế độ | Nguồn báo có | Tiền | Điều kiện bật |
|---|---|---|---|
| Giả lập (mặc định) | màn hình giả lập của quản trị hệ thống | không có | không cần |
| Thử nghiệm SePay | công cụ mô phỏng của SePay | giả | cấu hình khóa thử nghiệm |
| Vận hành SePay | biến động tài khoản thật | thật | cấu hình, công tắc trong ứng dụng, giới hạn mỗi lệnh |

Ở thời điểm viết, luồng giả lập đã được kiểm thử trên môi trường trực tuyến, gồm cả trường hợp chuyển thiếu rơi vào ngoại lệ. Phần xác thực chữ ký và khớp giao dịch được kiểm bằng kiểm thử tự động. Webhook thật từ SePay, cả thử nghiệm lẫn vận hành, chưa được kiểm chứng trên môi trường trực tuyến.

## Hàng đợi việc nền trên PostgreSQL

Nhiều việc không nên chạy trong yêu cầu của người dùng: đối soát thanh toán, lập và phát hành thông báo phí, nhắc nợ, gửi thông báo, dọn dữ liệu quá hạn. Mục này trình bày cách hệ thống xử lý các việc đó mà không thêm hạ tầng mới.

### Cơ chế nhận việc và thử lại

Hàng đợi là một bảng trong PostgreSQL. Lợi ích chính là việc xếp hàng nằm trong cùng giao dịch với dữ liệu nghiệp vụ: nếu thao tác bị hủy thì việc cũng không tồn tại, và nếu thao tác thành công thì việc chắc chắn được ghi. Một hệ thống hàng đợi tách rời không bảo đảm được điều này nếu không thêm cơ chế đồng bộ.

Bộ thực thi nhận việc bằng truy vấn `FOR UPDATE SKIP LOCKED`, nên nhiều tiến trình không giành cùng một dòng và không phải chờ nhau [@ref:w2-pg-skip-locked]. Một việc có thể mang khóa chống trùng, nên xếp hàng hai lần chỉ tạo một việc. Khi lỗi, việc được thử lại sau khoảng chờ tăng gấp đôi, bắt đầu từ 30 giây, tối đa 1 giờ và cộng một độ lệch ngẫu nhiên, mặc định tối đa 5 lần. Độ lệch ngẫu nhiên tránh nhiều việc lỗi cùng lúc lại thử lại cùng lúc. Mỗi trình xử lý được viết sao cho chạy lại không gây ghi lặp.

### Lịch chạy định kỳ

Các việc định kỳ được khai báo trong mã theo giờ Việt Nam. Mỗi lần kiểm tra, bộ lập lịch xếp vào hàng đợi lượt đến hạn gần nhất của mỗi lịch, với khóa chống trùng gắn loại việc và lượt chạy. Hai tiến trình cùng chạy bộ lập lịch vì thế không sinh việc trùng. Khi máy chủ bị dừng rồi chạy lại, hệ thống chỉ bù lượt gần nhất, không chạy dồn mọi lượt đã lỡ.

Bộ thực thi và bộ lập lịch chạy trong cùng tiến trình với API. Cách này đơn giản và đủ cho một máy chủ nhỏ, nhưng việc nặng sẽ cạnh tranh tài nguyên với yêu cầu của người dùng. Do mã nghiệp vụ chỉ làm việc qua một giao diện hàng đợi, việc tách bộ thực thi ra tiến trình riêng hoặc thay bằng công cụ khác là thay đổi về triển khai.

## Thông báo đẩy trên web

Thông báo trong ứng dụng chỉ đến được người đang mở ứng dụng. Mục này trình bày kênh thông báo đẩy trên web (Web Push), cho phép nhắc cư dân ngay cả khi ứng dụng đã đóng.

### Phạm vi và quyền riêng tư

Web Push được thiết kế ở mức tối thiểu. Người dùng phải tự bật, chỉ ba loại thông báo được đẩy là cập nhật phản ánh của mình, nhắc phí và nợ, và cảnh báo khẩn. Nội dung đẩy là văn bản chung, không chứa tên, số căn hay số tiền, vì thông báo đi qua dịch vụ đẩy của hãng trình duyệt và có thể hiện trên màn hình khóa. Chi tiết chỉ xem được trong ứng dụng sau khi đăng nhập.

### Cơ chế và vòng đời đăng ký

Hệ thống dùng chuẩn Web Push [@ref:w2-rfc8030], định danh máy chủ VAPID [@ref:w2-rfc8292] và mã hóa nội dung theo chuẩn tương ứng [@ref:w2-rfc8291]. Trình duyệt đăng ký qua service worker [@ref:w2-sw] rồi gửi đăng ký lên máy chủ. [@fig:webpush] mô tả luồng đăng ký, thu hồi và gửi.

![Tuần tự thông báo đẩy: đăng ký thiết bị, thu hồi và gửi nội dung chung](../../diagrams/detail/png/fn-webpush-sq.png){#fig:webpush}

Một đăng ký được thu hồi khi dịch vụ đẩy báo nó không còn tồn tại hoặc khi người dùng hết quan hệ cư trú. Lỗi gửi khác được ghi lại và thử lại bằng hàng đợi. Khi chưa cấu hình đủ khóa VAPID, tính năng tự tắt và ghi cảnh báo, nên mặc định hệ thống không gửi gì ra ngoài. Trên iPhone, Web Push chỉ hoạt động khi ứng dụng đã được thêm vào màn hình chính, và nhóm chưa kiểm thử trên thiết bị thật. Vì vậy đây là kênh bổ sung, thông báo trong ứng dụng vẫn là kênh chính.

## Sao lưu và khôi phục

Hệ thống chạy trên một máy chủ duy nhất nên sao lưu là biện pháp chính chống mất dữ liệu. Mục tiêu đặt ra là mất tối đa 24 giờ dữ liệu và khôi phục trong tối đa 4 giờ. Mục này trình bày cách đạt mục tiêu với chi phí thấp nhất.

### Sao lưu và bảo vệ trước triển khai

Mỗi ngày, một tác vụ hẹn giờ của hệ điều hành tạo bản sao cơ sở dữ liệu bằng `pg_dump` ở định dạng nén, cùng bản sao thư mục tệp và giá trị băm SHA-256 để kiểm tra nguyên vẹn. Bản sao dùng một vai trò cơ sở dữ liệu chỉ đọc. Nếu máy chủ tắt đúng giờ hẹn, tác vụ được chạy bù khi máy bật lại. Mỗi môi trường giữ 7 bản hằng ngày cộng một số bản có nhãn, như bản chụp trước khi triển khai. [@fig:backup] mô tả luồng.

![Sao lưu hằng ngày và trước triển khai, khôi phục thử và cổng chặn triển khai](../figures/w2-backup.svg){#fig:backup}

Bản sao chỉ có giá trị khi khôi phục được, nên việc triển khai lên môi trường vận hành bị chặn nếu chưa thỏa hai điều kiện. Bản sao hằng ngày mới nhất phải không quá 26 giờ và đúng giá trị băm. Lần khôi phục thử gần nhất phải đạt. Khi qua được cổng này, quy trình còn tự sao lưu thêm một lần ngay trước khi cập nhật.

### Khôi phục thử và giới hạn

Khôi phục thử nạp bản sao vào một cơ sở dữ liệu tạm, so số dòng của từng bảng, danh sách migration và giá trị băm của từng tệp, rồi ghi biên bản. Khôi phục thử đã đạt trên môi trường vận hành sau lần triển khai đầu tiên. Kết quả diễn tập khôi phục và thời gian đo được trình bày ở Chương 7.

Giới hạn lớn nhất là bản sao nằm trên cùng máy chủ: mất máy chủ là mất cả bản sao, trừ khi người vận hành chép ra ngoài theo hướng dẫn. Hệ thống không có máy dự phòng hay nhân bản dữ liệu, nên mức mất dữ liệu tối đa là một ngày. Đây là đánh đổi chi phí phù hợp với một hệ thống dùng dữ liệu tổng hợp; khi vận hành thật cần tự động chép bản sao ra một nơi lưu trữ khác.

## Dữ liệu giả lập và phân tích vận hành

Ban quản lý cần biết căn nào dùng nước hoặc điện bất thường, nhưng một hệ thống chưa có cư dân thật thì không có dữ liệu để phân tích. Mục này trình bày cách nhóm sinh dữ liệu giả lập có cấu trúc, các phép so sánh tiêu thụ đưa lên màn hình, cách biến cờ bất thường thành phiếu kiểm tra và những phép đo đánh giá. Mọi con số trong mục lấy từ kết quả chạy notebook phân tích [@ref:notebook-phan-tich] và đặc tả chỉ số [@ref:khung-phan-tich].

### Vì sao dùng dữ liệu giả lập

Hệ thống chỉ chạy với dữ liệu tổng hợp, không có cư dân và đồng hồ thật, nên mọi số liệu phân tích đều do nhóm sinh. Điều này kéo theo hai ràng buộc. Thứ nhất, dữ liệu không được dùng để kết luận về thực tế, nên mọi màn hình ghi nhãn «Dữ liệu giả lập» và mọi bảng lưu cột nguồn dữ liệu. Thứ hai, không có thông tin cá nhân nào được tạo ra hay gửi ra ngoài, vì dữ liệu chỉ gồm mã căn, số người ở và số đo tiêu thụ.

Tập dữ liệu công khai về giá thuê căn hộ mà giảng viên hướng dẫn gợi ý không chứa số đo vận hành theo kỳ, nên không thay thế được dữ liệu này. Nhóm chỉ dùng nó cho một phép thử riêng về dự đoán giá thuê, trình bày ở chương 7, và học từ nó hai điều: so sánh chỉ có nghĩa trong nhóm căn tương tự, và phải chia dữ liệu huấn luyện và kiểm tra đúng cách.

### Cách sinh dữ liệu

Bộ sinh dữ liệu tạo hai tòa, mỗi tòa 10 tầng và 6 căn mỗi tầng, tổng 120 căn, với 24 kỳ từ tháng 12 năm 2024 đến tháng 11 năm 2026 [@ref:notebook-phan-tich]. Mỗi căn có bộ thuộc tính gồm loại căn, số phòng ngủ, hướng, vị trí trên tầng, số người ở và tình trạng ở. Dự án demo chỉ có hai loại căn là hai phòng ngủ và ba phòng ngủ. Nước tiêu thụ của mỗi căn phụ thuộc số người, mùa và một nhiễu ngẫu nhiên; số người bình quân là 3,46 mỗi căn có người và nước trung bình là 14,4 m³ mỗi căn mỗi kỳ. Đồng hồ tổng của tòa bằng tổng tiêu thụ thật của các căn nhân với một hệ số thất thoát nền.

Trên dữ liệu sạch đó, bộ sinh chèn sẵn các bất thường có nhãn: rò rỉ tăng dần, đồng hồ kẹt, ghi nhầm gấp mười lần, tăng vọt một kỳ, căn trống nhưng có nước, và thất thoát tổng–nhánh tăng đột ngột ở cấp tòa. Nhãn nằm trong bảng riêng và không hiện cho người vận hành, chỉ dùng để chấm điểm các luật phát hiện. Bộ sinh chạy tất định: chạy lại cho cùng kết quả byte từng byte, nên mọi con số trong báo cáo kiểm tra lại được. Các tham số không có nguồn thực tế, chẳng hạn mức dùng nước theo đầu người, đều là giả định và ghi rõ ở đầu notebook.

Điện được sinh riêng và chỉ dùng để phân tích. Theo giả định của nhóm, căn hộ thường ký hợp đồng điện trực tiếp với công ty điện lực nên ban quản lý không lập hóa đơn điện. Vì vậy số điện giả lập nằm trong một bảng riêng, không đi vào thông báo phí hay công nợ, và giao diện ghi «giả lập, không tính phí».

### So sánh tiêu thụ và nhóm căn tương tự

Một con số tiêu thụ chỉ có nghĩa khi đặt cạnh mốc so sánh. Hệ thống tính bốn phép so sánh cho mỗi căn và mỗi kỳ, như [@fig:so-sanh-tieu-thu] mô tả: so với kỳ trước, so với cùng kỳ năm trước, so với trung bình sáu kỳ gần nhất, và so với trung vị của nhóm căn tương tự. Nhóm tương tự gồm các căn cùng loại và cùng nhóm số người (một, hai, ba đến bốn, từ năm người); nếu nhóm có dưới năm căn thì bỏ điều kiện số người, và nếu vẫn nhỏ thì không so. Căn được xếp hạng thấp, trung bình hoặc cao theo vị trí trong nhóm.

![Tính và hiển thị so sánh tiêu thụ cho ban quản lý và cư dân](../../diagrams/detail/png/fn-usage-compare-ad.png){#fig:so-sanh-tieu-thu}

Với cư dân, hệ thống ghép các số này vào một câu giải thích theo mẫu cố định, chẳng hạn mức dùng tháng này cao hơn bao nhiêu phần trăm so với tháng trước và gấp mấy lần căn tương tự. Câu được điền từ số đã tính, không dùng mô hình ngôn ngữ, nên không có dữ liệu nào rời khỏi máy chủ. Kỳ chưa khóa chỉ số được dự kiến ghi «tạm tính»; bản hiện tại chỉ hiển thị kỳ đã khóa.

### Cờ bất thường và phiếu kiểm tra

Cờ bất thường dùng lại các quy tắc đã trình bày ở phần phát hiện bất thường chỉ số nước. Ngoài cờ, hệ thống tính thêm hai gợi ý không ghi thành cờ: căn trống nhưng có tiêu thụ nước, và căn lệch nhiều so với nhóm tương tự. Ngưỡng của hai gợi ý là tham số cấu hình.

Từ một cờ đang mở, trưởng hoặc phó ban quản lý có thể tạo phiếu kiểm tra giao cho kỹ thuật. Mỗi cờ chỉ có một phiếu: khi bấm lần hai, hệ thống trả lại phiếu cũ, và khi căn đã có phiếu kiểm tra rò rỉ đang mở thì cờ được gắn vào phiếu đó. [@fig:tao-phieu-tu-co] mô tả trình tự. Bảng nối giữa cờ và phiếu có khóa chính là mã cờ, nên hai yêu cầu đồng thời cũng không tạo được hai phiếu.

![Trình tự tạo phiếu kiểm tra từ một cờ bất thường, chống tạo trùng](../../diagrams/detail/png/fn-anomaly-ticket-sq.png){#fig:tao-phieu-tu-co}

### Đánh giá luật và mô hình dự báo

Nhóm đánh giá theo ba câu hỏi, kết quả ở chương 7. Luật bất thường được chấm trên nhãn chèn, so với baseline «tăng gấp đôi kỳ trước». Dự báo nước và điện được chấm bằng cách chia dữ liệu theo thời gian: huấn luyện đến tháng 5 năm 2026, kiểm tra từ tháng 6 đến tháng 11, và luôn đặt cạnh hai phương pháp đơn giản là lặp lại kỳ trước và lặp lại cùng kỳ năm trước. Việc chia theo thời gian tránh lỗi dùng thông tin tương lai, một lỗi nhóm thấy ở các bài phân tích mẫu trên dữ liệu giá thuê.

## Tiểu kết

Chương này đã trình bày các giải pháp cho những chức năng đặc thù của hệ thống, kể cả cách sinh dữ liệu giả lập và các phép so sánh tiêu thụ phục vụ phân tích vận hành. Cổng AI gom kiểm quyền, công tắc dừng, loại trừ ca khẩn cấp và đường dự phòng thủ công vào một điểm, và cả bốn chức năng AI đều chạy cục bộ. Mã QR chỉ lưu giá trị băm và được quét theo hai bước. Thanh toán VietQR khớp giao dịch tự động qua webhook chống ghi lặp và hàng đợi trong PostgreSQL. Thông báo đẩy chỉ mang nội dung chung, và sao lưu có cổng chặn trước khi triển khai.

Mỗi giải pháp đều còn giới hạn: các mô hình AI mới đánh giá trên dữ liệu tổng hợp, quét QR và thông báo đẩy chưa thử trên thiết bị thật, webhook SePay thật chưa được kiểm chứng, và bản sao lưu nằm cùng máy chủ. Chương 6 trình bày cách các thiết kế ở Chương 4 và Chương 5 được hiện thực và triển khai, còn Chương 7 đánh giá kết quả đạt được.
