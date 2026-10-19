# TASK-001 — Discovery synthesis

**DRAFT — NOT APPROVED** · 18/10/2026 · Đầu vào cho Business Analysis và System Boundary Mapping

## 1. Cách đọc

ID nguồn và nhãn bằng chứng theo [01-source-inventory.md](01-source-inventory.md). Các domain dưới đây chỉ **phân loại thông tin**, không chốt danh sách module, MVP, SRS, architecture hoặc tech stack. Mỗi luồng được giữ ở mức nguồn mô tả; không tự hoàn thiện các bước còn thiếu.

**Kết luận bằng chứng:** có lời khảo sát cụ thể về cư dân/thu phí, một tài liệu quy trình chưa rõ hiệu lực và nhiều benchmark/đề xuất. Chưa có quy trình hiện hành được duyệt, bộ chứng từ nghiệp vụ hoặc bằng chứng tích hợp của một chung cư mục tiêu. Không nâng lời nguồn thành VERIFIED FACT về vận hành.

## 2. Actors và trách nhiệm cần phân biệt

| Actor/stakeholder | Trách nhiệm xuất hiện trong nguồn; điểm chưa xác nhận | Bằng chứng |
|---|---|---|
| Chủ sở hữu, người thuê, người ở cùng | Khai báo, có quan hệ/thời gian gắn căn hộ; quyền của từng nhóm chưa rõ. Không đồng nhất cá nhân, quan hệ cư trú và tài khoản ứng dụng. | SOURCE CLAIM: [S01] A1–A3b, L37–51. PROPOSAL tách tài khoản/quan hệ: [S03] L55–61. |
| Trưởng/phó BQL | Điều hành, giám sát; nằm trong nhóm kiểm tra/duyệt phí theo khảo sát. | SOURCE CLAIM: [S02] L24–63; [S01] B5b–B5c. |
| Hành chính/CSKH, lễ tân | Khảo sát nêu hành chính/CSKH tạo/xác nhận/cập nhật hồ sơ; benchmark bổ sung lễ tân tiếp nhận/phân luồng yêu cầu. Chưa được coi là cùng chức danh/quyền. | SOURCE CLAIM: [S01] A4a–A4c; [S04] §1.2, L78–84. |
| Kế toán và thủ quỹ | Có trách nhiệm lập phí, thu tiền/thu–chi; không mặc định hai vị trí là một hoặc cùng quyền duyệt. | SOURCE CLAIM: [S02] L65–78; [S01] B4a, B5a–B5c, B9b. |
| Kỹ thuật/bảo trì | Kiểm tra chỉ số, nhật ký, bàn giao ca, kiểm tra thiết bị, xử lý sự cố và giám sát nhà thầu. | SOURCE CLAIM: [S01] B4a–B4b; [S02] L129–175, L181–199. |
| Bảo vệ, vệ sinh, cảnh quan; nhà thầu | Có trong cơ cấu/tác nghiệp; chưa có xác nhận ai cần tài khoản trực tiếp. Nhà thầu bảo trì/đội thi công có vai trò thực hiện và bàn giao kết quả. | SOURCE CLAIM: [S02] L9–18, L155–157, L315–393; [S10] §2.3. |
| BQT; CĐT | Giữ **hai stakeholder riêng** với BQL và với nhau. S01 gộp “BQT/CĐT” trong lựa chọn nên chưa phân định được thẩm quyền; S02 thiên về báo cáo/xin duyệt CĐT. | SOURCE CLAIM: [S01] A4a–c, B5b–c/B9b; [S02] L93–113; [S03] Stakeholder Matrix, L100–116. |
| Hội nghị nhà chung cư; Ban kiểm soát; cơ quan nhà nước | Được nghiên cứu pháp lý nêu, chưa được khảo sát xác nhận tại dự án. Có vai trò nghiệp vụ không đồng nghĩa phải có tài khoản ứng dụng. | SOURCE CLAIM: [S04] §6.1; [S06] §Hội nghị, L27–40. |
| Quản trị hệ thống | Vai trò ứng dụng do báo cáo đề xuất; chưa có vị trí vận hành/ma trận quyền được duyệt. | PROPOSAL: [S03] L100–112; [S07] L27–41. |

## 3. Nghiệp vụ, workflows và rule candidates

### D01 — Căn hộ, con người và biến động cư trú

- **Luồng tái dựng (PROPOSAL) từ lời khảo sát (SOURCE CLAIM):** tiếp nhận khai báo hoặc dữ liệu bàn giao → kiểm tra/xác nhận theo thẩm quyền → cập nhật người gắn căn hộ → khi đổi chủ/thuê, kết thúc hiệu lực hồ sơ cũ, giữ lịch sử và liên kết hồ sơ mới. Khảo sát chưa xác nhận trình tự đầy đủ hoặc thứ tự duyệt. [S01] A1–A6, L37–75.
- **Rule candidates R01–R02:** một căn có thể có nhiều người/nhóm thuê; hồ sơ theo dõi thời gian bắt đầu/kết thúc. Quyền ngừng hiệu lực còn mơ hồ vì A4d không trả lời bằng chức danh. BQL hướng dẫn cư dân tự đăng ký tạm trú và xác nhận thông tin trong phạm vi phụ trách; không có bằng chứng tích hợp cơ quan nhà nước. [S01] A2–A4d, A7–A8.
- **Benchmark bổ sung:** chủ hộ đăng ký thành viên, BQL/BQT xét duyệt; thu hồi quyền app khi rời đi là đề xuất cần kiểm chứng riêng. [S08] §2.3–2.4; [S09] UC-R03.

### D02 — Chỉ số tiêu thụ, biểu phí và phát hành thông báo phí

- **Luồng tái dựng (PROPOSAL) từ phân công khảo sát (SOURCE CLAIM):** ghi chỉ số (kế toán/thủ quỹ hoặc kỹ thuật) → kỹ thuật kiểm tra → kế toán/thủ quỹ lập thông báo → kiểm tra/phê duyệt trước phát hành. Chưa xác nhận trình tự đầy đủ, người duyệt cuối, duyệt nối tiếp hay thay thế nhau. [S01] B3–B5c, L111–133; [S02] L65–70.
- **R03–R04:** phí quản lý **theo diện tích**; xe theo số lượng/loại; điện/nước theo tiêu thụ/bậc giá hoặc lượt/thỏa thuận; tiện ích khác theo lượt/thỏa thuận. Chưa có đơn giá, loại diện tích, thuế, làm tròn, miễn giảm, ngày chốt hoặc công thức hoàn chỉnh. Không tự nâng thành “thông thủy × đơn giá đã được duyệt”. [S01] B1–B2d.
- **Bổ sung cần khảo sát:** đồng hồ tổng/nhánh, ảnh mặt đồng hồ, lịch sử/phiên ghi số và đối chiếu bất thường. Đây là benchmark/đề xuất, chưa phải quy trình của người khảo sát. [S10] §2.2–2.3 (dẫn S1 tr.5–8); [S11] §3–4 và §6.2. Điện BQL thu hay cư dân trả EVN vẫn mở; xem C03 trong file 03.

### D03 — Thu tiền, đối soát, công nợ và điều chỉnh

- **Luồng tái dựng (PROPOSAL) từ lời khảo sát (SOURCE CLAIM):** nhận tiền → kiểm tra phiếu thu/sao kê hoặc tín hiệu ngân hàng/phần mềm → xác nhận → theo dõi công nợ, nhắc quá hạn. Khảo sát liệt kê nhiều cơ chế, chưa xác nhận trình tự, việc cùng vận hành tại một dự án hoặc có API. [S01] B6–B7, B10a–b, L135–173.
- **R05–R07 / ngoại lệ giữ nguyên:** B8a chọn cả ghi thực thu–giữ nợ, chờ đủ mới ghi và bù dư; chưa chọn quy tắc. B8b có chuyển dư kỳ sau/hoàn/bù khoản khác sau xác nhận/xử lý theo ca. B8c có giao dịch chưa định danh và yêu cầu đối chiếu bằng chứng. **B8d chưa có câu trả lời dùng được**. [S01] B8a–B8d, L143–157.
- **R08:** khi sai đơn giá/chỉ số sau phát hành, người trả lời chọn thu hồi/hủy rồi phát hành lại; nhóm duyệt điều chỉnh được nêu nhưng thẩm quyền từng vai trò chưa rõ. Chưa biết xử lý khi đã thu tiền. Phải phân biệt thông báo phí, giao dịch tiền, biên nhận, công nợ và hóa đơn thuế. [S01] B9a–b; PROPOSAL phân biệt chứng từ: [S10] §2.2, L82–86; [S03] L146, L256.

### D04 — Tiếp nhận phản ánh, sửa chữa và sự cố

- **SOURCE CLAIM / luồng từ S02:** cư dân điền Phiếu Yêu Cầu Sửa Chữa → phân loại → điện/nước cơ bản chuyển kỹ thuật kiểm tra, tài liệu yêu cầu giải quyết trong ngày; phần bảo hành liên quan CĐT chuyển đội thi công và xác nhận thời gian dự kiến → sửa xong lấy chữ ký cư dân, ảnh trước/sau → BQL tiếp nhận phản hồi, kiểm tra/bàn giao và tổng hợp báo cáo. Đây là quy trình tham khảo chưa xác nhận hiện hành. [S02] L315–337.
- **R09:** phân biệt phạm vi xử lý nội bộ, bảo hành CĐT/nhà thầu, phần chung và sửa chữa riêng; chưa có căn cứ áp quy tắc “miễn phí/có phí” cho mọi ca. Kẹt thang/mất điện có phối hợp kỹ thuật–bảo vệ–nhà cung cấp, ghi nhận diễn biến và báo cáo BQL. [S02] L181–199; PROPOSAL phân định chi phí: [S05] §2.2, L58–59.
- **PROPOSAL bổ sung:** phân công có hạn, cư dân nghiệm thu/đánh giá, mở lại, gom nhiều phản ánh vào một sự cố gốc. Chưa có máy trạng thái hay SLA được duyệt. S01 phần C chỉ có tiêu đề, **không cung cấp xác nhận khảo sát cho luồng này**. [S05] L59–62; [S11] §6.1; [S01] L179–183.

### D05 — Tài sản, bảo trì, dịch vụ hiện trường và nhà thầu

- **Luồng tham chiếu (PROPOSAL) tổng hợp từ S02 (SOURCE CLAIM):** lập/theo dõi kế hoạch → kiểm tra/bảo trì → ghi văn bản, thông số/sự cố và nhật ký → BQL xác nhận/giám sát nhà thầu → báo cáo. Phân biệt công việc theo lịch, sự cố phát sinh và bàn giao ca; chưa suy ra số bảng hay kiến trúc. [S02] L129–175, L203–313; [S05] §2.2.
- **R10:** S02 yêu cầu kiểm tra định kỳ có văn bản và BQL xác nhận, ghi toàn bộ sự cố; có thống kê thất thoát điện/nước hàng tháng. Vệ sinh có phân công và tần suất ngày/tuần/tháng/quý. Các chu kỳ và thông số kỹ thuật chỉ áp dụng sau khi đối chiếu thiết bị, hướng dẫn nhà cung cấp và quy trình còn hiệu lực. [S02] L141–175, L369–393.
- **Benchmark/PROPOSAL:** checklist theo ca, QR/ảnh, lịch sử tài sản, tự sinh việc khi quá ngưỡng, KPI và nhật ký nhà thầu. Quét QR không tự chứng minh có mặt hay hoàn thành kiểm tra. [S10] §2.3 (dẫn S1 tr.4–7); [S05] §1.3/§2.2/§3.3.

### D06 — Truyền thông, hồ sơ và giám sát tài chính/quản trị

- **SOURCE CLAIM:** S02 nêu thông báo giấy tại sảnh, trực điện thoại khẩn, báo cáo thu–chi và làm việc CĐT; S01 nêu nhắc nợ bằng điện thoại/tin nhắn, email/app, giấy, trực tiếp và tự động. Mốc công khai tài chính ngày 5–10 trong S02 chưa được xác nhận hiện hành. [S02] L46–57, L81–113; [S01] B10b.
- **Benchmark:** thông báo theo căn/nhóm/toàn tòa, tệp đính kèm, chat và lịch sử gửi. Phát hành, gửi, nhận và đọc là các sự kiện khác nhau; nguồn chưa đưa ra bảo đảm mọi cư dân nhận được cảnh báo. [S08] §7; [S09] §2.6/UC-R04.
- **SOURCE CLAIM pháp lý / PROPOSAL phần mềm:** các báo cáo nêu hồ sơ bàn giao, quỹ vận hành/quỹ bảo trì, BQT/BKS, công khai và hội nghị. Chưa xác minh văn bản gốc, điều kiện áp dụng, thời hạn hoặc việc đưa các nghiệp vụ này vào hệ thống; không mặc định có sổ cái, biểu quyết hoặc giải ngân trực tuyến. [S04] §5–6; [S06] L11–61; [S03] §Legal baseline và L509–513.

### D07 — Xe, thẻ, khách, chuyển đồ và thi công

- **SOURCE CLAIM sản phẩm:** đăng ký xe/thẻ; đăng ký tài sản ra/vào để BQL xác nhận và bảo vệ tra cứu; kiểm soát khách/thang máy bằng QR, thẻ hoặc sinh trắc học được LOVAD giới thiệu. [S10] §2.1 (dẫn S1 tr.2); [S11] §2–4/§6.4; [S12] §2.3–2.4/§2.9.
- **PROPOSAL cần khảo sát:** yêu cầu → thẩm tra/phê duyệt → bảo vệ đối chiếu tại chốt → ghi nhận thực tế/thu hồi. Chưa rõ lịch thang hàng, đặt cọc thi công, điều kiện cấp/khóa thẻ, khách/shipper và quyền thiết bị. Duyệt trên phần mềm chưa đồng nghĩa barrier/thang máy đã nhận quyền. [S10] UC-03; [S04] §2.3; [S11] L209–218.

### D08 — Tiện ích, cộng đồng và dịch vụ gia tăng

- **SOURCE CLAIM sản phẩm:** đăng ký tiện ích; S10 phân biệt đăng ký–xác nhận với đề xuất booking khung giờ. Sity/HomeID còn có cộng đồng và dịch vụ đời sống; SaLink đề cập cho thuê, OTA, bảo hiểm, chatbot. Không có khảo sát xác nhận nhu cầu tại dự án. [S10] §2.4/§3; [S11] §2/§6.5–6.6; [S09] §3.
- **PROPOSAL phân tích:** tách sử dụng tiện ích chung khỏi giao dịch nhà cung cấp ngoài; tách khảo sát ý kiến khỏi biểu quyết có giá trị pháp lý. Sức chứa, chồng lịch, phí/cọc, hủy, nhà cung cấp và khiếu nại còn mở. [S10] L120–147; [S09] L89; [S06] §Hội nghị.

## 4. External systems / điểm trao đổi dữ liệu ứng viên

Đây là danh sách cần xác minh khi vẽ boundary, **chưa chọn tích hợp hoặc quyết định trong/ngoài hệ thống**.

| Hệ thống/đối tác | Dữ liệu hoặc handoff nguồn nêu | Trạng thái bằng chứng |
|---|---|---|
| Excel/Sheets, phần mềm kế toán/quản lý hiện có | Hồ sơ cư dân, chỉ số, khoản thu, giao dịch, công nợ; chiều đồng bộ và bên giữ bản chính chưa rõ. | SOURCE CLAIM: [S01] A5/B3/B10a; [S08] §1.3/§8-II-B/F. |
| Ngân hàng, cổng thanh toán/ví | Thanh toán, sao kê/thông báo, đối soát; S10 liệt kê QR ngân hàng, VNPay, MoMo, ZaloPay, ShopeePay. | SOURCE CLAIM: [S01] B6–B7; [S10] §2.2, dẫn S1 tr.6. Chưa có tài khoản, API, hợp đồng hoặc sandbox. |
| Email, SMS, Zalo, push | Chuyển thông báo/nhắc nợ; dữ liệu người nhận, kết quả gửi. | SOURCE CLAIM: [S01] B10b; [S08] §7/§8-V; [S04] L83. Chưa xác minh kết nối hay độ phủ. |
| Đồng hồ, BMS/BAS/SCADA | Chỉ số/thông số thiết bị, sự kiện/cảnh báo. “BMS” trong S08 dùng cho nhập dữ liệu quản lý, S06 dùng theo góc tự động hóa; cần làm rõ nghĩa. | SOURCE CLAIM: [S01] B3; [S08] §1.3/§8-II-B; PROPOSAL AIoT: [S06] L65–66. Không có giao thức/thiết bị mục tiêu. |
| CCTV/VMS, bãi xe/barrier, Access Control/thang máy, PCCC | Sự kiện vào/ra, quyền thẻ, camera/cảnh báo; khả năng điều khiển được vendor giới thiệu. | SOURCE CLAIM: [S12] §1–2. Chưa có quyền kết nối, đặc tả hoặc phân định giám sát/điều khiển. |
| CĐT, nhà thầu, điện lực/cấp nước, cơ quan nhà nước | Bàn giao, sửa chữa, nghiệm thu, hồ sơ/báo cáo; nhiều trao đổi có thể ngoài phần mềm. | SOURCE CLAIM: [S02] L28–31/§sửa chữa; [S01] A7; [S06] L11–40. Không suy ra có government API. |
| Đối tác dịch vụ, bảo hiểm, OTA | Đặt dịch vụ/trao đổi lịch, giao dịch thương mại; chỉ khi nhu cầu được xác nhận. | SOURCE CLAIM sản phẩm/ý tưởng bổ sung: [S09] §3; [S10] §3.3–3.7. |

## 5. Technology & smart feature candidates

Tất cả là **PROPOSAL cho dự án**. Cột nguồn phân biệt ý tưởng nghiên cứu với claim của sản phẩm; không kế thừa accuracy, chi phí, SLA hay thứ tự ưu tiên.

| Nhóm | Ý tưởng và giá trị có thể khảo sát | Điều kiện/bằng chứng còn thiếu | Truy vết |
|---|---|---|---|
| Rule automation / analytics | Nhắc phí, nhắc/chuyển cấp việc trễ, lịch bảo trì; aging công nợ, thời gian xử lý, lỗi lặp. | Policy, lịch làm việc, dữ liệu lịch sử và KPI có định nghĩa; không gọi mọi rule/dashboard là AI. | [S03] L332–359. |
| OCR + anomaly chỉ số | Đọc ảnh mặt đồng hồ, người ghi xác nhận; cảnh báo sai số/tăng bất thường. | Ảnh được phép dùng, loại đồng hồ, tập kiểm thử; thay/quay vòng đồng hồ, thiếu lịch sử, ngưỡng và phê duyệt. | [S05] §3.1; [S07] L65–67; ngoại lệ: [S11] L194. |
| NLP / AI triage | Gợi ý nhóm sự cố, ưu tiên/người xử lý, liên kết SOP; có ý tưởng Speech-to-Text. | Nhãn chuẩn, lịch sử tiếng Việt, đánh giá bỏ sót ca khẩn; quyền người duyệt. | [S03] L365–366; [S05] §3.2; [S06] L98–101. |
| RAG / chatbot FAQ | Tra cứu nội quy/SOP có nguồn và chuyển nhân viên. SaLink bổ sung FAQ 24/7; Condo Control được S03 mô tả dùng nội dung cộng đồng đã duyệt. | Tài liệu còn hiệu lực, quyền xem, chủ sở hữu nội dung, bộ câu hỏi kiểm chứng và cách xử lý trả lời sai. | [S05] L83; [S10] §3.6, dẫn S2 tr.4; [S03] L181–183/367. |
| IoT / smart meter / rò rỉ | Dữ liệu lưu lượng/mực nước qua MQTT/HTTP; đề xuất ESP32, học bất thường và simulator. | Thiết bị/đường truyền, độ chính xác đo, cấp nguồn, mất kết nối, quyền thao tác; phân biệt dữ liệu thật/giả lập và đo giám sát/đo tính phí. | [S05] L78; [S06] L83–90; [S07] §4.3. |
| Predictive maintenance / BIM | Phân tích rung/dòng/nhiệt và lịch sử lỗi; ý tưởng BIM/digital twin. | Dữ liệu thiết bị, nhãn lỗi, phép đánh giá và khả năng chuyển từ mô hình bàn thử sang hiện trường; chưa có dataset mục tiêu. | [S03] L369–374; [S06] L92–96/112–114. |
| CCTV / computer vision | VMS tập trung, ANPR, liên kết camera với sự kiện; nhận diện người/biển số là claim LOVAD. | Phạm vi người được xem/trích xuất, sinh trắc học, retention, model/API và bằng chứng khả năng tương thích. | [S12] §1/§2.3/§2.9–2.10. |
| Access Control / QR | Thẻ/quyền tầng, khách có QR; QR checkpoint và QR động được nghiên cứu đề xuất. | Quyền cấp/thu hồi, chống dùng lại, mất mạng, xác nhận tại chốt; QR không tự bảo đảm chống gian lận. | [S12] §2.4/§2.9; [S05] §3.3; [S10] §2.3. |
| BMS / năng lượng / PCCC | Theo dõi cảnh báo; ý tưởng PIR/HVAC và điều khiển van/thiết bị. | Thiết bị, trách nhiệm an toàn, quyền giám sát so với điều khiển, quy trình con người khi cảnh báo sai. | [S06] L66/102–113; claim vendor: [S12] §2.6. |
| AI dịch vụ cư dân | Sity giới thiệu cá nhân hóa/trợ lý mua sắm và “Smart AI Decoration”. | Chưa chứng minh công nghệ, tính năng hoạt động hoặc nhu cầu; không suy ra AR từ hình giới thiệu. | [S11] §1/§2.1–2.2, dẫn slide 2–6. |

**Benchmark bổ sung từ báo cáo AI — chỉ SOURCE CLAIM:** BuildingCare/Landsoft gợi ý liên thông phí–thông báo–công việc; PiHome nêu PMS/AMS và IoT; BuildingLink gợi ý hồ sơ vận hành/bưu phẩm/tiện ích; Buildium gợi ý kế toán–thanh toán và API phụ thuộc gói. [S03] L163–211. CyHome, Savills Property Cube, Vinhomes Resident và Salto được S04 dùng để bàn về nhiều dự án, giao diện cư dân và mobile key; điều đó chưa chứng minh kiến trúc triển khai hoặc API phù hợp cho dự án này. [S04] §1.3, L86–98. Việc S04 gọi chung Landsoft là ERP không phủ định sản phẩm Landsoft Building nêu trong S03; cần định danh đúng sản phẩm/phiên bản trước khi so sánh.

## 6. Giả thiết chưa được phép dùng làm baseline

| ID / nhãn | Giả thiết cần kiểm chứng | Nguồn cho thấy còn thiếu |
|---|---|---|
| A01 — ASSUMPTION | Mọi lựa chọn đa đáp án trong KS-001 cùng thuộc một dự án, một thời kỳ và một workflow. Chưa đủ cơ sở ghép thành luồng thống nhất. | [S01] §0, A4/B3/B6–B9; không nêu dự án/thời kỳ. |
| A02 — ASSUMPTION | S02 còn là quy trình đang áp dụng tại chung cư mục tiêu. Chưa có ngày/phiên bản/xác nhận. | [S02] L1–25 và toàn bộ tài liệu; [S01] A6 khác nhịp rà soát tại S02 L52. |
| A03 — ASSUMPTION | Có thể lấy được dữ liệu, API hoặc phần cứng hợp lệ để làm AI/IoT và tích hợp thật. Chưa có vật chứng/quyền sử dụng trong folder. | [S03] L691–709; [S09] §8; [S11] §8. |

Các giả thiết trên chỉ là cảnh báo diễn giải. Bước tiếp theo là xử lý [mâu thuẫn, câu hỏi và quyết định mở](03-gaps-and-decisions.md), không chuyển thẳng thành schema hoặc backlog triển khai.

## 7. Bổ sung chọn lọc từ ChatGPT Research.rar — 18/10/2026

Gói mới chủ yếu bổ sung **điều kiện/ngoại lệ cho domain đã có**, không thay D01–D08 hoặc chọn phạm vi. Phần trùng không lặp lại; mã Fxx dưới đây là mã ý tưởng trong S15.

| Bổ sung | Domain / điểm cần map | Bằng chứng và giới hạn |
|---|---|---|
| Công ty quản lý và BQL tại dự án là hai cấp tác nghiệp cần khảo sát riêng | Actors, quyền trên danh mục tòa/bổ nhiệm BQL so với quyền vận hành tại tòa | **SOURCE CLAIM vendor:** [S23] tr.6–8 mô tả các nhóm quyền riêng. Chưa xác nhận công ty quản lý là người dùng của dự án này hoặc suy ra mô hình multi-tenant. |
| Hàng chờ ngoại lệ đối soát | D03: một giao dịch trả nhiều khoản, giao dịch trùng/không rõ tham chiếu, người được quyền xác nhận kết quả ghép | **PROPOSAL:** [S15] F12, L56. Bổ sung cách khảo sát ca không ghép chắc chắn; chưa chọn thuật toán, thứ tự phân bổ hoặc tự động ghi sổ. |
| Booking và quyền cửa có vòng đời liên quan nhưng không đồng nhất | D07–D08: quota/cọc/thời gian đệm; đổi/hủy sau khi cấp quyền, thu hồi khi controller mất mạng | **SOURCE CLAIM:** [S13] §4.3/[S14] L42/L48 dẫn Condo Control và Spaceflow–Accessy; nguồn nêu có trường hợp mở qua app Accessy. **PROPOSAL:** luồng giữ chỗ/cấp/thu hồi và xác nhận tại thiết bị; chưa kiểm chứng tích hợp hoặc áp mốc 15 phút cho dự án. |
| Cảnh báo → incident → người nhận → xác nhận phục hồi | D04–D05: trùng/đến muộn/lệch giờ, thiết bị im lặng; không dùng trạng thái “bình thường” thay cho “không biết” | **PROPOSAL:** [S13] §4.4, L63–67; [S15] §2/F05. Cần định danh sự kiện, chất lượng/tần suất đo, cách gom và người xác nhận phục hồi; simulator không chứng minh mạng/cảm biến thật. |
| Quyền và mức tài liệu của API/giao thức | Boundary: chiều đọc/ghi, chủ giữ quyền thiết bị, phiên bản/license và kết quả xác nhận từ bên ngoài | **SOURCE CLAIM:** [S14] L35/L47 mô tả Resident API chỉ đọc và Buildium có tài liệu/sandbox; [S15] §2 dẫn Suprema, ONVIF, MQTT, BACnet/BOPTEST. Chưa gọi API, chạy emulator hoặc đọc các PDF chuẩn thiếu trong RAR; không suy ra quyền ghi hay tương thích thiết bị mục tiêu. |
| Voice-to-ticket và cách đánh giá “smart” | D04 và chất lượng: giọng nói → bản chép → người gửi xác nhận trước tạo phiếu; đánh giá cả lỗi nghiệp vụ sau AI | **PROPOSAL:** [S15] F11/§4, L55/L58–67. So với baseline; tách dữ liệu thật/công khai/synthetic, tránh câu gần trùng giữa train/test; đo lỗi khẩn cấp, lỗi số căn, rò dữ liệu và can thiệp của người dùng. Chưa nhận số mẫu/chi phí trong báo cáo làm tiêu chí đã duyệt. |

**Giới hạn chuyển miền:** Resident/AppFolio thiên về BĐS cho thuê; case Facilio được nguồn đặt trong bán lẻ; case BrainBox là lời vendor và PDF không có trong RAR. Không dùng các nguồn này để xác nhận quy trình hoặc hiệu quả tại chung cư nhiều chủ ở Việt Nam. [S14] L35/L46; [S15] §1, L15–16. Phát hiện bất thường thiết bị cũng chưa chứng minh dự báo thời điểm hỏng/RUL; [S15] F08/§4 giữ phân biệt này.

[S01]: 01-source-inventory.md#s01
[S02]: 01-source-inventory.md#s02
[S03]: 01-source-inventory.md#s03
[S04]: 01-source-inventory.md#s04
[S05]: 01-source-inventory.md#s05
[S06]: 01-source-inventory.md#s06
[S07]: 01-source-inventory.md#s07
[S08]: 01-source-inventory.md#s08
[S09]: 01-source-inventory.md#s09
[S10]: 01-source-inventory.md#s10
[S11]: 01-source-inventory.md#s11
[S12]: 01-source-inventory.md#s12
[S13]: 01-source-inventory.md#s13
[S14]: 01-source-inventory.md#s14
[S15]: 01-source-inventory.md#s15
[S23]: 01-source-inventory.md#s23
