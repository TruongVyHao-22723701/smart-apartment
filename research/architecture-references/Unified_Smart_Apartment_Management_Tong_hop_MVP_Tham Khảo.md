# Unified Smart Apartment Management
## Tổng hợp chọn lọc kiến trúc, phạm vi MVP và kế hoạch kiểm chứng

- **Ngày tổng hợp:** 18/10/2026.
- **Ngôn ngữ:** Tiếng Việt.
- **Nguồn:** Cuộc trò chuyện “Tóm tắt OCR đồng hồ nước” và yêu cầu tiếp nối hiện tại.
- **Mục đích:** Làm tài liệu nền để chốt đề cương, thiết kế hệ thống và triển khai MVP quản lý vận hành chung cư, lấy SOP và điều hành MEP làm trục chính.
- **Trạng thái:** Bản tổng hợp định hướng; chưa phải đặc tả nghiệm thu, quy chế vận hành hoặc ý kiến pháp lý.

> **Giới hạn nguồn:** Nội dung yêu cầu của người dùng trong cuộc trò chuyện cũ đã đọc được; các câu trả lời cũ chỉ trả về mã tham chiếu, không có nội dung đầy đủ. Vì vậy, tài liệu chỉ coi những lựa chọn được người dùng nêu rõ là quyết định có căn cứ. Các chi tiết hiệu chỉnh, trạng thái xử lý và tiêu chí triển khai bên dưới được ghi là đề xuất, cần xác nhận khi chốt đặc tả. Các số đính kèm trong văn bản cũ như “3”, “8”, “17” không phải tài liệu tham khảo có thể kiểm chứng và được loại bỏ.

## 1. Định hướng chung

Xây dựng một hệ thống thống nhất hỗ trợ ba nhóm công việc:

1. **Hướng 3 — QR và quy trình:** Số hóa công việc bảo trì, checklist hiện trường và kiểm soát yêu cầu ra/vào theo quyền hạn.
2. **Hướng 1A — OCR đồng hồ nước:** Hỗ trợ kỹ thuật viên đọc chỉ số từ ảnh, đối chiếu kỳ trước, kiểm duyệt và cảnh báo mức tiêu thụ bất thường.
3. **Hướng 2 — AI MEP/RAG:** Hỗ trợ phân loại sự cố, đề xuất mức ưu tiên và SOP phù hợp; tra cứu tài liệu nội bộ và nguồn pháp lý được phê duyệt.

MEP là nhóm hệ thống cơ điện, cấp thoát nước và các hạng mục kỹ thuật liên quan. SOP là quy trình thao tác chuẩn. SLA là cam kết thời gian phục vụ được cấu hình theo chính sách của đơn vị vận hành.

**Nguyên tắc hiệu chỉnh:** AI đưa ra kết quả gợi ý; quy tắc nghiệp vụ, quyền người dùng và bước xác nhận của người có thẩm quyền quyết định hành động chính thức. QR cung cấp phương tiện định danh/xác thực theo ngữ cảnh; không tự chứng minh công việc đã được thực hiện đúng.

**ESP32, cảm biến lưu lượng và MQTT thuộc giai đoạn sau MVP.** MVP hoàn chỉnh phải hoạt động độc lập với phần cứng IoT.

## 2. Quyết định có căn cứ và nội dung chưa chốt

| Nội dung | Trạng thái | Cách hiểu khi triển khai |
| --- | --- | --- |
| Lấy SOP và điều hành MEP làm trục cốt lõi | Người dùng đã nêu rõ | Dữ liệu, quyền và lịch sử xử lý phải gắn với quy trình |
| Kết hợp hướng 1A, hướng 2 và hướng 3 trong kiến trúc ba lớp | Người dùng đã nêu rõ | Các mô-đun dùng chung nền tảng nghiệp vụ |
| Phân biệt bảo trì nội bộ và phục vụ cư dân | Người dùng đã nêu rõ | Phân biệt luồng, quyền, hồ sơ và mục đích xử lý |
| Dùng YOLOv8 + PaddleOCR và Z-score/Moving Average làm định hướng cho 1A | Được nêu trong phương án | Cần thử nghiệm trước khi khóa lựa chọn mô hình và ngưỡng |
| AI phân loại sự cố, gợi ý SLA và ánh xạ SOP_ID; RAG tra cứu SOP/nội quy/pháp lý | Người dùng đã nêu rõ | Cần chốt nhãn, tài liệu và quyền phê duyệt |
| Hoãn ESP32/MQTT đến sau khi hoàn thành MVP | Người dùng yêu cầu rõ ràng | Sau MVP mới đánh giá có mở rộng hay không |
| Cấu trúc dữ liệu vật lý, công nghệ backend, lịch và ngân sách | Chưa chốt | Không suy diễn thành cam kết |
| Phạm vi màn hình, số loại sự cố và tiêu chí nghiệm thu cụ thể | Đề xuất trong tài liệu này | Cần xác nhận trước khi phát triển đầy đủ |

## 3. Kiến trúc ba lớp đã hiệu chỉnh — đề xuất triển khai

### 3.1. Lớp 1 — Nền tảng nghiệp vụ, SOP và kiểm soát hiện trường

Đây là lớp lõi có thể vận hành ngay cả khi AI tạm thời không khả dụng.

- Quản lý tòa nhà, căn hộ, thiết bị, đồng hồ, người dùng và vai trò.
- Quản lý phiên bản SOP, checklist, lịch bảo trì và lệnh công việc.
- Quản lý ticket, người phụ trách, SLA, bằng chứng và nhật ký thao tác.
- Quản lý checkpoint QR cho thiết bị/vị trí và QR có thời hạn cho lượt ra/vào được duyệt.
- Áp dụng phân quyền cho cư dân, kỹ thuật viên, điều phối viên, bảo vệ và quản trị viên; xác định riêng ai được duyệt số nước, đóng ticket và cấp quyền ra/vào.

**Hai luồng nghiệp vụ:**

| Luồng | Đối tượng chính | Nội dung kiểm soát |
| --- | --- | --- |
| Bảo trì nội bộ | Thiết bị, kế hoạch, lệnh bảo trì | Lịch, người phụ trách, checkpoint, checklist, bằng chứng, nghiệm thu |
| Phục vụ cư dân | Căn hộ, ticket, yêu cầu dịch vụ/ra vào | Tiếp nhận, SLA, phê duyệt, thực hiện và phản hồi |

“Tách bạch” trước hết là tách mô hình nghiệp vụ, quyền và hồ sơ. Không mặc định phải dựng hai cơ sở dữ liệu vật lý. Với MVP, có thể dùng chung một cơ sở dữ liệu và phân tách bằng bảng, quan hệ và kiểm soát truy cập; lựa chọn cuối cùng còn mở.

**Chu trình SOP năm bước đề xuất** vì nguồn truy xuất không cung cấp tên chính thức của năm bước:

1. Tiếp nhận yêu cầu hoặc khởi tạo công việc theo lịch.
2. Phân loại, xác định ưu tiên và phê duyệt/phân công.
3. Xác nhận hiện trường, thực hiện checklist và thu thập bằng chứng.
4. Kiểm tra kết quả, nghiệm thu hoặc yêu cầu làm lại.
5. Đóng hồ sơ, phản hồi và lưu lịch sử phục vụ báo cáo.

Không buộc tất cả công việc vào cùng một nhánh: ticket cư dân, bảo trì và yêu cầu ra/vào cần máy trạng thái phù hợp với từng loại.

### 3.2. Lớp 2 — Thị giác máy tính và phân tích tiêu thụ nước

Tên lớp được thu hẹp thành **phân tích tiêu thụ nước** để khớp phạm vi MVP. Chưa có dữ liệu điện hoặc năng lượng khác để tuyên bố là hệ thống giám sát năng lượng tổng thể.

Luồng xử lý 1A:

```text
Chọn đồng hồ/căn hộ → chụp hoặc tải ảnh → phát hiện vùng số
→ OCR → kiểm tra quy tắc và độ tin cậy → kỹ thuật viên xác nhận/sửa
→ phê duyệt chỉ số → tính tiêu thụ → sàng lọc bất thường → tạo yêu cầu kiểm tra
```

- YOLOv8 là phương án định vị vùng cần đọc; PaddleOCR là phương án đọc số ban đầu.
- Lưu riêng ảnh gốc, đầu ra mô hình, giá trị người dùng sửa, giá trị được duyệt và người thực hiện.
- Chỉ dùng chỉ số đã duyệt để tính tiêu thụ chính thức hoặc xuất bảng chốt số.
- Khi có mô-đun hóa đơn, cho phép liên kết ảnh bằng chứng theo quyền truy cập; chưa mặc định triển khai thanh toán hay kế toán trong MVP.
- Moving Average/Z-score chỉ là phương pháp sàng lọc; phải xử lý trường hợp thiếu lịch sử, phương sai bằng 0, kỳ đọc không đều và dữ liệu sai.

**Giới hạn:** Ảnh chụp theo kỳ chỉ cho biết chỉ số tại thời điểm đọc. Tiêu thụ cao có thể do nhiều nguyên nhân. Không gọi cảnh báo thống kê là kết luận rò rỉ, không hứa phát hiện liên tục hoặc xác định vị trí rò rỉ tức thời tại hộp kỹ thuật.

### 3.3. Lớp 3 — AI hỗ trợ điều phối và tra cứu tri thức

Hai chức năng dùng chung nền tảng nhưng cần đánh giá riêng:

**A. Phân loại sự cố MEP**

- Đầu vào MVP ưu tiên mô tả văn bản; ảnh được lưu làm bằng chứng.
- Đầu ra gồm nhóm sự cố, mức ưu tiên đề xuất, SOP_ID ứng viên và trạng thái cần người kiểm tra.
- Mô-đun điều phối kiểm tra SOP còn hiệu lực, quyền truy cập và chính sách SLA trước khi ghi nhận chính thức.
- Với mô tả thiếu thông tin hoặc ngoài phạm vi, yêu cầu bổ sung/chuyển người xử lý.
- Không tự điều khiển thiết bị, tự cô lập nguồn điện/nước hoặc đưa lệnh thao tác nguy hiểm chỉ dựa trên kết quả AI.

Tên gọi “Multimodal Ticket Triage” là định hướng mở rộng. Chỉ nhận là đã có phân loại đa phương thức khi ảnh thực sự được mô hình sử dụng và được đánh giá; việc tải ảnh lên ticket chưa đủ.

**B. Trợ lý RAG cho SOP, nội quy và tài liệu pháp lý**

```text
Tài liệu được duyệt → chuẩn hóa và gắn metadata → chia đoạn → lập chỉ mục
→ truy xuất có lọc quyền → tùy chọn reranker → trả lời kèm nguồn
→ từ chối/kêu gọi kiểm tra khi nguồn không đủ
```

Metadata tối thiểu: tên tài liệu, đơn vị ban hành, phiên bản, phạm vi áp dụng, trạng thái hiệu lực, vị trí trích dẫn và quyền truy cập.

Hybrid Search (BM25 + vector) và reranker là phương án cần thử nghiệm với dữ liệu tiếng Việt, không phải điều kiện để có bản chạy đầu tiên. Không mặc định mọi mô hình được nhắc trong trao đổi có thể thay thế nhau ở vai trò embedding, reranking hoặc phân loại.

RAG phải dẫn được điều/mục/trang hoặc đoạn nguồn, phân biệt quy định nội bộ với văn bản pháp luật, và tránh suy diễn ngoài tài liệu. RAG không thay thế tư vấn pháp lý hoặc quyết định của người có thẩm quyền.

### 3.4. Quan hệ giữa các lớp

```text
Cư dân / Kỹ thuật viên / Bảo vệ / Điều phối viên
                         ↓
Lớp 1: Quyền + SOP + Ticket + SLA + QR + Nhật ký
                ↙                         ↘
Lớp 2: OCR và bất thường nước     Lớp 3: Phân loại MEP và RAG
                ↘                         ↙
           Gợi ý / bằng chứng / cảnh báo
                         ↓
          Xác nhận theo quyền → cập nhật hồ sơ
```

AI không được bỏ qua lớp nghiệp vụ để tự ghi đè chỉ số đã duyệt, cấp quyền ra/vào hoặc thay đổi trạng thái ngoài luồng cho phép.

## 4. Hướng 3 — Thiết kế QR đúng giới hạn

### 4.1. QR checkpoint thiết bị

- QR gắn trên tủ điện/phòng bơm tham chiếu thiết bị hoặc vị trí.
- Máy chủ kiểm tra người quét có được giao công việc, đúng thiết bị và đúng trạng thái hay không trước khi mở checklist.
- Ghi nhận thời gian phía máy chủ, người quét, công việc và kết quả xác thực.
- Ảnh, checklist và bước nghiệm thu hỗ trợ kiểm tra việc thực hiện.

**Không coi quét QR là bằng chứng tuyệt đối đã có mặt hoặc đã bảo trì đúng.** QR in tĩnh có thể bị sao chép; việc mở khóa checklist chỉ tạo một điều kiện quy trình. Kiểm tra “di chuyển bất khả thi” là tín hiệu nghi ngờ để xem xét, không tự động kết luận gian lận.

### 4.2. QR ra/vào có thời hạn

- Gắn với một yêu cầu đã được duyệt, phạm vi cổng/tòa nhà, thời hạn và số lượt sử dụng.
- Máy chủ kiểm tra token, trạng thái yêu cầu, thời gian, số lượt và quyền người xác thực.
- Hỗ trợ thu hồi; cập nhật lượt dùng theo thao tác nguyên tử để tránh hai cổng cùng chấp nhận một lượt.
- Dùng thời gian máy chủ làm chuẩn; hạn chế dữ liệu cá nhân xuất hiện trực tiếp trong mã.

JWT, HMAC và TOTP là các cơ chế khác nhau; cần chọn theo mô hình đe dọa, không ghép tên gọi thành một giải pháp bảo mật mặc định. MVP có thể dùng token ngẫu nhiên khó đoán tra cứu phía máy chủ hoặc token được ký kèm quản lý trạng thái.

Ảnh chụp màn hình của QR còn hạn có thể vẫn dùng được nếu người khác lấy được mã. Thời hạn ngắn, số lượt và thu hồi giúp giảm rủi ro; không bảo đảm chống sao chép hoàn toàn. Bảo vệ vẫn phải đối chiếu đúng người, mục đích và hồ sơ theo quy chế.

QR không tự xác lập quyền sở hữu tài sản hoặc thay thế phê duyệt chuyển đồ. Chế độ mất mạng cần quy trình dự phòng riêng; MVP đề xuất xác thực trực tuyến và ghi nhận ngoại lệ do người có thẩm quyền xử lý.

## 5. Phạm vi MVP đề xuất

### 5.1. Trong MVP

| Hạng mục | Phạm vi tối thiểu có thể trình diễn và đánh giá |
| --- | --- |
| Nền tảng | Một tòa nhà thử nghiệm, danh mục căn hộ/thiết bị/đồng hồ, tài khoản và vai trò |
| SOP | Một bộ SOP mẫu có phiên bản, checklist, giao việc và bước nghiệm thu |
| Hai luồng | Bảo trì nội bộ và ticket cư dân có quyền, trạng thái và báo cáo riêng |
| QR hiện trường | Quét đúng thiết bị để truy cập công việc được giao; lưu dấu vết |
| QR ra/vào | Một loại yêu cầu thí điểm; duyệt, cấp mã, hết hạn, thu hồi và giới hạn lượt |
| OCR nước | Ảnh → đọc số → sửa/xác nhận → duyệt → tính tiêu thụ → tra cứu bằng chứng |
| Bất thường | Cảnh báo từ lịch sử tiêu thụ; dữ liệu giả lập được gắn nhãn rõ |
| AI MEP | Một tập nhãn giới hạn, phân loại văn bản, gợi ý ưu tiên/SOP và người xác nhận |
| RAG | Kho tài liệu nhỏ được duyệt, trả lời có nguồn và cơ chế từ chối khi thiếu căn cứ |
| Giám sát | Nhật ký thao tác, lỗi, sửa kết quả AI và báo cáo đánh giá cơ bản |

### 5.2. Ngoài MVP

- ESP32, cảm biến lưu lượng, MQTT và đối soát nước tổng–căn hộ tự động.
- Giám sát rò rỉ liên tục, tự đóng van, điều khiển hệ thống kỹ thuật.
- Hệ thống kế toán, quyết toán quỹ bảo trì, thanh toán và phát hành hóa đơn đầy đủ.
- Mở rộng đồng thời mọi loại thủ tục khách, nhà thầu, chuyển đồ và mọi nhóm MEP.
- Phân loại đa phương thức hoàn chỉnh nếu chưa có dữ liệu và đánh giá tương ứng.
- Vận hành đa tòa nhà quy mô lớn, tích hợp cổng kiểm soát vật lý và chế độ QR ngoại tuyến phức tạp.

### 5.3. Kịch bản nghiệm thu xuyên suốt

1. Cư dân gửi sự cố; AI gợi ý nhãn, ưu tiên và SOP; điều phối viên xác nhận, giao việc.
2. Kỹ thuật viên quét checkpoint đúng thiết bị, thực hiện checklist, nộp bằng chứng; người có quyền nghiệm thu và đóng hồ sơ.
3. Kỹ thuật viên đọc đồng hồ bằng ảnh; sửa một kết quả OCR sai; phê duyệt chỉ số; hệ thống tính tiêu thụ và tạo cảnh báo cần kiểm tra.
4. Một yêu cầu ra/vào được duyệt; bảo vệ xác thực QR; hệ thống từ chối lượt dùng lại, mã hết hạn hoặc đã thu hồi.
5. RAG trả lời một câu có nguồn phù hợp và từ chối một câu không có đủ nguồn.

## 6. Giới hạn nghiệp vụ và pháp lý

### 6.1. Bảo trì, kinh phí và trách nhiệm

Nguồn trao đổi có nhắc kế hoạch bảo trì năm và Quỹ bảo trì 2%. Tài liệu này không xác nhận mọi công việc bảo trì đều được chi từ quỹ đó, không xác định thẩm quyền duyệt chi và không coi trạng thái hoàn tất trên ứng dụng là chứng từ đủ điều kiện thanh toán.

Cần xác định riêng chủ thể quản lý, quyền sở hữu chung/riêng, loại công việc, nguồn kinh phí, hồ sơ và thẩm quyền phê duyệt trước khi triển khai thật. MVP chỉ quản lý hồ sơ và quy trình mẫu, không tự đưa ra kết luận pháp lý về nguồn chi.

### 6.2. Tài liệu pháp lý cho RAG

Thông tư 05/2024/TT-BXD là nguồn được nhắc trong cuộc trò chuyện, **chưa được rà soát hiệu lực, sửa đổi hay phạm vi áp dụng trong lần tổng hợp này**. Trước khi nạp dùng thực tế, cần đối chiếu bản chính thức cùng các văn bản liên quan và ghi rõ ngày kiểm tra.

Không gọi câu trả lời RAG là “đúng pháp luật” chỉ vì có trích dẫn. Phải kiểm tra nội dung nguồn, hiệu lực, phạm vi và bối cảnh. Khi nguồn mâu thuẫn hoặc thiếu căn cứ, chuyển người phụ trách kiểm tra.

### 6.3. Dữ liệu, hình ảnh và truy cập

- Xác định mục đích sử dụng ảnh đồng hồ, thông tin căn hộ và hồ sơ ra/vào; thu thập tối thiểu cần thiết.
- Phân quyền ảnh/bản ghi theo vai trò và phạm vi căn hộ/tòa nhà; tránh liên kết ảnh công khai lâu dài.
- Có chính sách lưu giữ, xóa, sao lưu, xử lý yêu cầu liên quan dữ liệu và quản lý nhật ký.
- Kiểm tra điều kiện sử dụng dữ liệu và mô hình công khai trước khi huấn luyện, phát hành hoặc dùng thương mại.
- Dữ liệu gửi dịch vụ AI bên ngoài cần được xem xét về quyền truy cập, lưu trữ và mục đích xử lý.

Đây là các yêu cầu cần làm rõ cho thiết kế; chưa phải kết luận tuân thủ pháp luật hiện hành.

### 6.4. Các tuyên bố cần điều chỉnh

| Tuyên bố trong trao đổi | Cách ghi nhận phù hợp |
| --- | --- |
| Giảm 60–70% tải CSKH | Giả thuyết giá trị; cần đo trước/sau |
| Hơn 90% chung cư còn ghi thủ công | Chưa có nguồn kiểm chứng; không dùng làm dữ kiện trong đề cương |
| QR triệt tiêu checklist khống | QR hỗ trợ truy vết và giảm một số hành vi; không bảo đảm loại bỏ gian lận |
| FAR = 0% | Có thể đặt mục tiêu không chấp nhận trái phép trong bộ ca thử; không suy thành bảo đảm thực tế |
| Xác thực dưới 2 giây | Mục tiêu dự kiến, phải xác định điểm đo, mạng, tải và phân vị độ trễ |
| Chi phí bằng 0 hoặc vài trăm nghìn | Ước lượng demo ban đầu; chưa gồm nhân công, máy chủ, lưu ảnh, API và bảo trì |
| Phát hiện rò rỉ tại chỗ bằng OCR | Cảnh báo tiêu thụ bất thường tại kỳ đọc, cần kiểm tra xác minh |

## 7. Dữ liệu và kế hoạch kiểm thử

### 7.1. Nguyên tắc chung

- Tách dữ liệu huấn luyện, hiệu chỉnh và kiểm thử; tránh cùng đồng hồ/cùng cảnh chụp xuất hiện ở cả tập học và tập kiểm thử khi đánh giá khả năng tổng quát.
- Công bố số lượng, nguồn, điều kiện chụp, phân bố nhãn và quy trình gán nhãn.
- Phân biệt dữ liệu thật với dữ liệu giả lập; không dùng kết quả trên dữ liệu giả lập làm bằng chứng hiệu quả vận hành thực tế.
- So sánh với phương án nền đơn giản; báo cáo lỗi và trường hợp phải chuyển người xử lý.
- Chốt ngưỡng nghiệm thu sau thử nghiệm thăm dò, trước lần đánh giá cuối; không điều chỉnh ngưỡng bằng tập kiểm thử cuối.

### 7.2. OCR và tiêu thụ nước

Nguồn trao đổi đề xuất dữ liệu công khai và khoảng 100–200 ảnh tự chụp. Tên bộ dữ liệu, số ảnh, loại đồng hồ, giấy phép và quyền sử dụng phải kiểm tra trước khi chọn; tài liệu này không xác nhận các con số trong trao đổi cũ.

**Ca thử quan trọng:**

- Ảnh rõ, mờ, nghiêng, lóa, thiếu sáng, bị che, có nhiều đồng hồ hoặc không có đồng hồ.
- Số 0 đầu chuỗi; chữ số đang chuyển; phần nguyên/phần thập phân khác màu; đơn vị và số chữ số khác nhau.
- Nhầm đồng hồ/căn hộ; ảnh cũ hoặc trùng; sai kỳ đọc; nhập sửa và duyệt lại.
- Chỉ số giảm do đọc sai, thay đồng hồ hoặc vòng số; không tự tính tiêu thụ âm.
- Kỳ đọc không đều, thiếu lịch sử, tiêu thụ bằng 0, tăng bất thường và thay đổi số người ở.

**Chỉ số:** mAP cho định vị; độ chính xác ký tự; tỷ lệ đúng toàn bộ chuỗi; sai số chỉ số; tỷ lệ phải sửa; thời gian xử lý. Tách kết quả tự động thô khỏi kết quả sau xác nhận. Với bất thường, đo precision, recall, F1 và số cảnh báo giả theo kỳ; chỉ gọi nhãn “rò rỉ” khi có căn cứ xác minh.

Chuỗi tiêu thụ giả lập 12 tháng có thể phục vụ demo và kiểm thử logic; lịch sử ngắn chưa đủ để tuyên bố mô hình đã học được mùa vụ hoặc phát hiện rò rỉ ổn định.

### 7.3. Phân loại sự cố MEP

Nguồn trao đổi đề xuất 300–500 mô tả có nhãn. Đây là quy mô khởi đầu dự kiến; cần kiểm tra độ phủ từng nhóm và các mức khẩn cấp.

- Xây dựng hướng dẫn gán nhãn, nhãn “khác/không rõ”, ca nhiều sự cố và quy trình giải quyết bất đồng.
- Thử văn bản thiếu dấu, sai chính tả, quá ngắn, phủ định, thông tin mâu thuẫn và ngoài phạm vi.
- Đo Macro-F1, precision/recall từng lớp, confusion matrix và độ đúng của ánh xạ SOP.
- Báo cáo riêng tỷ lệ bỏ sót ca khẩn cấp và tỷ lệ chuyển người kiểm tra; không chỉ dùng điểm trung bình.
- So sánh với bộ quy tắc/từ khóa hoặc mô hình nền đơn giản trước khi chọn phương án phức tạp.

### 7.4. RAG

Nguồn trao đổi đề xuất khoảng 100 cặp hỏi–đáp chuẩn. Cần gắn mỗi đáp án với nguồn và có cả câu không thể trả lời từ kho tài liệu.

- Đo Hit Rate/Recall@K, MRR cho truy xuất; độ đúng và độ đầy đủ của trích dẫn; mức bám nguồn và mức liên quan của câu trả lời.
- Có thể dùng RAGAS hỗ trợ, nhưng cần người đọc kiểm tra mẫu và các câu nhạy cảm.
- Thử câu hỏi có phiên bản cũ/mới, nguồn mâu thuẫn, không có đáp án, tài liệu bị thu hồi và người dùng thiếu quyền.
- Thử tài liệu chứa chỉ dẫn độc hại, yêu cầu bỏ qua quy tắc hoặc tiết lộ dữ liệu căn hộ khác. Nội dung truy xuất chỉ là dữ liệu tham khảo, không được thay đổi quyền hệ thống.
- Kiểm tra chỉ mục được cập nhật khi thay phiên bản tài liệu và trích dẫn vẫn trỏ đúng đoạn nguồn.

### 7.5. QR, phân quyền và máy trạng thái

- Mã hợp lệ, hết hạn, chưa tới hạn, bị sửa, bị thu hồi, vượt số lượt và dùng sai cổng.
- Dùng lại ảnh chụp màn hình, quét đồng thời hai lần, lệch giờ thiết bị và thay đổi thời hạn.
- Quét đúng QR bằng tài khoản không được giao việc; sửa trực tiếp định danh hồ sơ để truy cập căn hộ khác.
- Đóng ticket khi chưa nghiệm thu; mở lại công việc; giao lại người xử lý; SOP đổi phiên bản khi công việc đang chạy.
- Mất mạng, yêu cầu gửi lại, mất phản hồi sau xác thực thành công và thao tác dự phòng của bảo vệ.

Báo cáo số ca trái phép bị chặn/tổng số ca thử và số ca hợp lệ bị từ chối. Nếu không có lần chấp nhận sai, ghi “0 lần trong N ca thử”, kèm giới hạn bộ thử. Đo độ trễ p50/p95 và tỷ lệ lỗi theo điều kiện mạng, tải đồng thời; mục tiêu dưới 2 giây chỉ được chốt sau khi thống nhất cách đo.

### 7.6. Kiểm thử tích hợp và vận hành

- Kiểm thử các kịch bản xuyên suốt ở mục 5.3 bằng dữ liệu đã chuẩn bị.
- Xác minh ảnh, chỉ số, ticket và checkpoint liên kết đúng đối tượng.
- Kiểm tra thao tác lặp không tạo bản ghi trùng, nhật ký lưu đủ người/thời gian/lý do sửa.
- Thử AI không phản hồi, OCR lỗi và RAG không khả dụng; luồng thủ công vẫn có thể tiếp tục theo quyền.
- Thử sao lưu/khôi phục và kiểm tra quyền truy cập sau khôi phục trước khi dùng dữ liệu thật.

## 8. Rủi ro và cách xử lý ưu tiên

| Rủi ro | Hệ quả | Biện pháp trong MVP |
| --- | --- | --- |
| Phạm vi quá rộng | Nhiều tính năng dở dang | Chốt một kịch bản đầy đủ cho mỗi hướng; hoãn IoT và tích hợp lớn |
| OCR sai chuỗi hoặc sai đơn vị | Chốt chỉ số/tiêu thụ sai | Lưu ảnh, kiểm tra quy tắc, người duyệt và theo dõi chỉnh sửa |
| Thiếu dữ liệu tại chung cư Việt Nam | Kết quả demo khó áp dụng | Thu ảnh đại diện, tách tập kiểm thử và công bố giới hạn |
| Cảnh báo thống kê bị hiểu là rò rỉ | Xử lý sai hoặc mất niềm tin | Dùng nhãn “cần kiểm tra”, yêu cầu xác minh hiện trường |
| AI bỏ sót sự cố khẩn cấp | Chậm xử lý | Người xác nhận, quy tắc ưu tiên và đánh giá riêng ca khẩn |
| RAG bịa, dùng tài liệu cũ hoặc sai phạm vi | Tư vấn không có căn cứ | Quản lý phiên bản, trích nguồn, từ chối và chuyển người kiểm tra |
| QR bị sao chép hoặc phát lại | Truy cập sai/chấm công khống | Kiểm tra phía máy chủ, lượt dùng, thu hồi, quyền và bằng chứng bổ sung |
| Tranh chấp trạng thái khi quét đồng thời | Dùng vượt lượt | Giao dịch nguyên tử và kiểm thử đồng thời |
| Lộ ảnh/dữ liệu cư dân | Xâm phạm quyền riêng tư | Quyền theo đối tượng, truy cập có hạn và chính sách lưu giữ |
| Ước lượng chi phí quá thấp | Không đủ nguồn lực vận hành | Đo chi phí trên ảnh/câu hỏi, lưu trữ và thời gian kiểm duyệt |

## 9. Lộ trình triển khai theo cổng hoàn thành

Không ấn định tuần hoặc ngày vì chưa có thông tin nhân lực và tiến độ.

1. **Chốt nghiệp vụ và dữ liệu:** Danh sách SOP, vai trò, trạng thái, nhãn MEP, loại đồng hồ và tài liệu RAG. Hoàn thành khi có mẫu hồ sơ và bộ ca nghiệm thu.
2. **Dựng nền tảng và QR:** Hoàn thành hai luồng, phân quyền, nhật ký và kiểm tra hết hạn/thu hồi/lượt dùng; demo được bằng thao tác thủ công.
3. **Tích hợp OCR:** Chạy từ ảnh tới chỉ số được duyệt; có bộ kiểm thử độc lập và thống kê lỗi.
4. **Tích hợp AI MEP/RAG:** Chạy được gợi ý SOP, xác nhận của điều phối viên, câu trả lời có nguồn và cơ chế từ chối.
5. **Đánh giá MVP:** Chạy toàn bộ kịch bản xuyên suốt, đo chất lượng/độ trễ/chi phí, ghi nhận giới hạn và sửa lỗi ảnh hưởng nghiệp vụ.
6. **Xem xét mở rộng:** Chỉ sau khi MVP đạt tiêu chí đã chốt mới quyết định có thử ESP32/MQTT hay không.

## 10. ESP32/MQTT — hoãn sau MVP

### 10.1. Ý tưởng mở rộng

Dùng một bộ ESP32 và cảm biến lưu lượng làm điểm đo thử nghiệm, gửi dữ liệu qua MQTT để nghiên cứu đối soát nước cấp với tiêu thụ trong một phạm vi xác định.

```text
Cảm biến → ESP32 → MQTT broker → dịch vụ tiếp nhận
→ chuẩn hóa thời gian/đơn vị → lưu số đo → đối soát → cảnh báo cần kiểm tra
```

Đây là kiến trúc tham khảo sau MVP, không phải hạng mục đã cam kết thực hiện.

### 10.2. Điều kiện phải giải quyết trước khi làm

- Xác định đồng hồ tổng đo toàn tòa nhà hay chỉ một trục/nhánh; các đồng hồ con phải thuộc cùng ranh giới cấp nước.
- Cùng cửa sổ thời gian, cùng đơn vị, có hiệu chuẩn và xử lý mất/trùng dữ liệu.
- Tách tiêu thụ khu vực chung, thay đổi lượng nước trong bể và các dòng nước hợp lệ khác khi có liên quan đến ranh giới đo.
- Không đối chiếu trực tiếp tổng nước thời gian thực với số căn hộ đọc ở các thời điểm khác nhau rồi kết luận thất thoát.
- Bảo vệ thiết bị, thông tin xác thực MQTT, quyền theo topic và xử lý kết nối lại.
- Xác định yêu cầu lắp đặt, độ phù hợp cảm biến và quyền can thiệp vào hệ thống nước thực tế; demo bàn thử không chứng minh đủ điều kiện lắp thật.

Chênh lệch nước là dấu hiệu cần điều tra; có thể do sai số đo, lệch thời gian, tiêu thụ chưa ghi nhận hoặc thất thoát. Một bộ thử nghiệm chỉ chứng minh luồng thu thập/xử lý trong phạm vi thử.

## 11. Câu hỏi còn mở trước khi khóa đặc tả

1. Đây là đồ án trình diễn hay thí điểm vận hành thật? Có bao nhiêu người và bao nhiêu thời gian triển khai?
2. Tòa nhà, số căn hộ, số đồng hồ và loại mặt số nào nằm trong MVP? Có ảnh thật và quyền sử dụng hay chưa?
3. Năm bước SOP chính thức là gì? Ai duyệt chỉ số, nghiệm thu, đóng ticket và cấp QR ra/vào?
4. Bộ nhãn MEP gồm những nhóm nào? Tiêu chí khẩn cấp và SLA nào đã được đơn vị vận hành phê duyệt?
5. QR ra/vào thí điểm cho khách, nhà thầu hay chuyển đồ? Cần kiểm soát lượt vào, lượt ra hay cả hai?
6. Có bắt buộc xác thực vị trí ngoài checkpoint QR không? Chấp nhận rủi ro sao chép mã đến mức nào?
7. Chỉ số nước chỉ xuất bảng chốt hay phải tích hợp hóa đơn? Quy tắc số lẻ, thay đồng hồ và vòng số là gì?
8. Tài liệu SOP/nội quy/pháp lý nào được phép nạp RAG? Ai xác nhận phiên bản, hiệu lực và phạm vi áp dụng?
9. AI chạy cục bộ hay dùng API? Ngân sách, thiết bị, nơi lưu ảnh và thời hạn lưu dữ liệu là gì?
10. Ngưỡng nghiệm thu cho OCR, ca MEP khẩn cấp, RAG và độ trễ QR là bao nhiêu? Ai duyệt bộ kiểm thử?
11. Nếu mở rộng sau MVP, điểm đo ESP32 nằm ở đâu và có đủ đồng hồ con cùng ranh giới để đối soát không?

## 12. Hồ sơ nên có khi chốt MVP

- Đặc tả phạm vi, vai trò, máy trạng thái và phiên bản SOP.
- Danh mục dữ liệu, tài liệu nguồn, giấy phép và hướng dẫn gán nhãn.
- Bộ ca thử, kết quả đo, ví dụ lỗi và tiêu chí nghiệm thu đã chốt.
- Kịch bản demo xuyên suốt cho ba hướng.
- Danh sách giới hạn còn tồn tại và đề xuất mở rộng; ESP32/MQTT nằm riêng trong danh sách sau MVP.

---

**Tham chiếu hội thoại:** [Tóm tắt OCR đồng hồ nước](chatgpt-conversation://6ad4b7dd-9c90-83ec-951e-11d957cc049a).

**Lưu ý sử dụng:** Tài liệu tổng hợp nội dung hội thoại và các đề xuất thiết kế được ghi rõ, không bổ sung xác nhận bên ngoài về hiệu quả, dữ liệu công khai, chi phí hoặc hiệu lực pháp lý.
