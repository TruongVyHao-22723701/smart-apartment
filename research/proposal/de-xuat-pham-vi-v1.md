# Đề xuất phạm vi đề tài — v1

**Đề tài:** Hệ thống thông tin quản lý chung cư thông minh
**Ngày:** 18/10/2026
**Trạng thái:** **PROPOSAL — chưa phê duyệt.** Không dùng làm SRS, MVP chốt hay baseline kiến trúc cho đến khi người dùng xác nhận mục 8.

**Nhãn dùng trong tài liệu:** FACT = đã đối chiếu trực tiếp nội dung file gốc · SOURCE CLAIM = lời nguồn (khảo sát, báo cáo AI, tài liệu vendor) chưa xác minh · ASSUMPTION = giả định làm việc · PROPOSAL = đề xuất của tôi · USER = ý của bạn.

---

## 1. Phạm vi đọc đã thực hiện

| Nguồn | Mức đọc | Ghi chú |
|---|---|---|
| Khảo sát KS-001, quy trình BQL (S02) | Đọc đầy đủ | Phần C khảo sát trống |
| Gemini: báo cáo BA, SOP/MEP, khung pháp lý & AIoT, tóm tắt | Đọc đầy đủ phần chính; bỏ sót vài đoạn cuối (SOP 85–107, pháp lý 74–121) | Nội dung lặp nhiều, nhiều công thức/hình bị mất |
| ChatGPT: báo cáo chuyên sâu (stakeholder, quy trình, requirement, pháp lý, MVP) | Đọc các mục chính: 98–270, 485–610 | Không đọc hết mục rủi ro, bàn giao |
| ChatGPT: discovery, so sánh 13 sản phẩm, AI/IoT | Đọc đầy đủ | |
| SaLink, Sity, HomeID (BQL + cư dân), LOVAD | Đọc đầy đủ | |
| 4 PDF (HomeID, Landsoft ×2, RAG) | **Chưa đọc trực tiếp** | Dựa vào tóm tắt đã đối chiếu ở TASK-001 |
| Quản lý vận hành tòa nhà.txt, 04/05 sổ nguồn, README, CSV | Chưa đọc | Là dữ liệu dẫn xuất |

---

## 2. Nghiệp vụ có ở các sản phẩm khác (tổng hợp)

| Nhóm nghiệp vụ | Sản phẩm có bằng chứng | Ghi nhận |
|---|---|---|
| Hồ sơ căn hộ, cư dân, quan hệ cư trú | HomeID, SaLink, Sity, Resident, Condo Control | FACT: phân biệt chủ hộ, thành viên, người thuê. Phân quyền theo căn hộ có thời hạn (SaLink §6) |
| Thông báo phí, công nợ, thanh toán | HomeID (hóa đơn nháp → xác nhận → đẩy kế toán), SaLink (ảnh đồng hồ kèm thông báo phí), Resident (gạch nợ) | FACT: lập phí hàng loạt, nhắc nợ tự động, gạch nợ từng phần |
| Phản ánh → phân công → đóng | HomeID, SaLink, Sity, ADDA, AppFolio | FACT: trạng thái, người phụ trách, chat. Mở lại ticket chỉ ADDA ghi rõ |
| Checklist, bảo trì định kỳ, QR tại thiết bị | SaLink (QR checkpoint, ảnh bắt buộc), Building Care | FACT (SaLink). QR không chứng minh có mặt |
| Ghi chỉ số nước/điện có ảnh | SaLink, Sity (phiên ghi số, đồng hồ tổng và căn hộ) | FACT: phân biệt đồng hồ tổng và nhánh |
| Đặt tiện ích theo slot, quota, cọc, hủy | Condo Control (FACT, có tài liệu), SaLink P1, Sity | Quota và thời gian đệm là phần khó |
| Thông báo theo phạm vi, khẩn cấp | HomeID, LOVAD, Neigbrs | Gửi ≠ đã đọc |
| Ra vào: khách, shipper, chuyển đồ, thi công | LOVAD (QR khách, mặt bằng), Mygate (RFID, timed/recurring), SaLink (đăng ký chuyển đồ) | FACT: có quyền thời hạn. Không suy ra mở khóa thiết bị |
| Bãi xe, biển số, thẻ | LOVAD (ANPR), Building Care, Mygate | VENDOR CLAIM. Camera và biển số có rủi ro riêng tư |
| AI | AppFolio (triage, dispatch), Condo Control (trả lời từ nội dung đã duyệt), ADDA (voice AI chỉ là mockup) | Bằng chứng triển khai chủ yếu là vendor công bố |
| IoT | BuildingLink Aware, PiHome, Spaceflow–Accessy | Không có kiểm chứng độc lập |

**Kết luận của tôi:** phần giao nhau đáng tin nhất là **cư dân/căn hộ + phí/công nợ + phản ánh/work order + tài sản/bảo trì + thông báo + báo cáo cơ bản**. Đây là nền để đưa QR và AI vào như lớp tăng giá trị. Không nên copy một sản phẩm thương mại có hơn 60 module.

---

## 3. Đề xuất phạm vi

### 3.1. Định vị (PROPOSAL)

Hệ thống quản lý vận hành **một dự án chung cư** (có thể gồm nhiều tòa), dùng chung một BQL. Có hai giao diện: web cho BQL/kế toán/kỹ thuật và ứng dụng di động/web cho cư dân và nhân viên hiện trường. Mục tiêu học thuật: chứng minh luồng nghiệp vụ xuyên suốt, và QR + AI được tích hợp vào luồng đó với kiểm soát của con người.

### 3.2. Phân loại chức năng

**A. Lõi nghiệp vụ (bắt buộc, làm hoàn chỉnh end-to-end)**

| ID | Chức năng | Nguồn bằng chứng |
|---|---|---|
| L1 | Dự án → tòa → tầng → căn hộ; cư dân; quan hệ chủ/thuê/thành viên có thời hạn | Khảo sát A1–A4; SaLink §6; ChatGPT BR-RES |
| L2 | Phân quyền theo vai trò × phạm vi tòa/căn hộ × quan hệ đang hiệu lực | ChatGPT RBAC; Sity §5.4 |
| L3 | Cấu hình loại phí và công thức theo diện tích, phương tiện, chỉ số; phát hành thông báo phí theo kỳ. **Bước duyệt BQT** (bật/tắt được, nối tiếp sau BQL) — theo [D-018](../decision-log.md) | Khảo sát B1–B5; HomeID §8 |
| L4 | Ghi chỉ số nước (nhập tay kèm ảnh); tiêu thụ = kỳ này − kỳ trước; chặn số giảm | Khảo sát B3; SaLink UC-02 |
| L5 | Ghi nhận thu thủ công có chứng từ; công nợ; gạch nợ từng phần; điều chỉnh có lưu vết, không xóa giao dịch đã ghi. **Điều chỉnh sau phát hành có bước duyệt BQT** (bật/tắt được) — theo [D-018](../decision-log.md) | Khảo sát B7–B9; Gemini §4.3 |
| L6 | Phản ánh/sửa chữa: tiếp nhận, phân loại, phân công, cập nhật, đóng, mở lại | Khảo sát Phần C **trống** → dựa vào SaLink UC-01, HomeID §3 |
| L7 | Bảo trì tài sản chung: danh mục thiết bị, lịch định kỳ, công việc theo lịch, ảnh nghiệm thu. **Kế hoạch bảo trì có bước duyệt BQT** (bật/tắt được) — theo [D-018](../decision-log.md) | Khảo sát B4b, phụ lục kỹ thuật S02; ChatGPT §Recommended MVP |
| L8 | Thông báo theo phạm vi (toàn tòa / tòa / căn hộ); bảng tin; ghi nhận người nhận | HomeID §7; SaLink §2.1 |
| L9 | Nhật ký thao tác bất biến; báo cáo cơ bản (công nợ, ticket quá hạn, chỉ số bất thường) | ChatGPT BR-AUD, BR-REP |
| V1 | **Đăng ký xe/thẻ** (bổ sung 18/10/2026 theo **quyết định D-017** của người dùng, không phải từ nghiên cứu): hồ sơ xe (loại, biển số, căn hộ, chủ xe, hiệu lực), đăng ký–duyệt–ngừng; thẻ xe và thẻ cư dân chỉ ở mức bản ghi (cấp/khóa/mất). Số xe theo loại là đầu vào của L3. **Ngoài V1:** ANPR/nhận diện biển số, đọc/ghi thẻ vật lý, barrier. Đợt ưu tiên: chưa xác định (boundary tạm xếp cùng đợt 1) | [D-017](../decision-log.md); ranh giới: [boundary §5.5](../../docs/analysis/business-domain-and-boundary-v0.1.md) |
| U1 | **Đặt tiện ích chung** (bổ sung 18/10/2026 theo **quyết định D-025** của người dùng): danh mục tiện ích do BQL cấu hình, khung giờ/slot, sức chứa, quota, đặt–đổi–hủy–xác nhận. Chỉ tiện ích **thuộc chung cư và do chung cư quản lý**. **Ngoài U1:** tiện ích/dịch vụ của bên ngoài (nhà cung cấp, marketplace, OTA, bảo hiểm), cấp quyền mở cửa/thiết bị, thanh toán thật. Bản đầu **không tính phí/cọc/phạt hủy trong hệ thống** (nếu cần, ghi như khoản thủ công qua L3/L5); danh mục tiện ích do người dùng cung cấp sau, tạm cấu hình được. Ai duyệt, quota, đợt ưu tiên: chưa xác định | [D-025](../decision-log.md); [boundary §5.5](../../docs/analysis/business-domain-and-boundary-v0.1.md); benchmark: Condo Control, SaLink P1, Sity (§2) |

**B. Lớp QR (đưa vào phạm vi ban đầu theo ý bạn)**

| ID | Chức năng | Ranh giới đề xuất |
|---|---|---|
| Q1 | **QR checkpoint thiết bị:** quét QR tại tủ điện, phòng bơm, thang máy để mở đúng checklist của đúng thiết bị đang được giao | QR chỉ mở điều kiện quy trình. Máy chủ kiểm tra người quét có được giao việc, đúng thiết bị, đúng ca. Không chứng minh có mặt thật |
| Q2 | **QR khách/shipper/thi công/chuyển đồ** có thời hạn, số lượt, phạm vi cổng, thu hồi được | Mã ngẫu nhiên, tra cứu phía máy chủ, cập nhật lượt bằng giao dịch nguyên tử. Ảnh chụp QR vẫn dùng được trong thời hạn; giảm rủi ro bằng thời hạn ngắn và thu hồi |
| Q3 | Bảo vệ quét và xác nhận tại chốt (giả lập bằng trình duyệt/điện thoại) | Không điều khiển barrier hay khóa thật trong phạm vi |

**C. Lớp AI (đưa vào phạm vi ban đầu theo ý bạn; mọi kết quả AI đều chờ người xác nhận)**

| ID | Chức năng | Ràng buộc |
|---|---|---|
| A1 | **Phân loại và gợi ý ưu tiên phản ánh** tiếng Việt (nhóm sự cố, mức khẩn, đội gợi ý) | Gợi ý, người điều phối quyết định. Có quy tắc từ khóa làm baseline. Mọi ca khẩn cấp đi luồng riêng, không chờ mô hình |
| A2 | **Trợ lý hỏi đáp nội quy/FAQ có trích dẫn** (RAG) | Chỉ tài liệu đã được BQL duyệt và có ngày hiệu lực. Trả lời kèm nguồn, từ chối khi thiếu căn cứ, chuyển người. Kiểm tra quyền trước khi truy xuất |
| A3 | **Phát hiện bất thường chỉ số nước** bằng thống kê (trung bình trượt, z-score, quy tắc chặn số giảm), kèm đối chiếu đồng hồ tổng với tổng nhánh nếu có. Điện sinh hoạt ngoài phạm vi — theo [D-020](../decision-log.md) và D-014 | Nhãn "cần kiểm tra", không gọi là rò rỉ đã xác nhận. Thiếu lịch sử thì không tính |
| A4 | **OCR đọc số đồng hồ nước** từ ảnh, người xác nhận trước khi lưu | **Đưa vào phạm vi nhưng để sau A1–A3.** Lý do: cần 100–200 ảnh có quyền sử dụng và kiểm tra giấy phép mô hình. Nhập tay (L4) là phương án dự phòng |

**D. Mở rộng sau (IoT — theo ý bạn)**

- Cảm biến lưu lượng, ESP32, MQTT, đồng hồ tổng tự động, cảnh báo thời gian thực.
- Thiết kế sẵn: lớp tiếp nhận dữ liệu qua giao diện chuẩn (adapter), trường `nguồn dữ liệu` = `nhập tay` | `OCR` | `giả lập` | `thiết bị`. Giai đoạn đầu chỉ dùng **giả lập**.
- Không đưa vào đồ án: camera nhận diện khuôn mặt, barrier thật, điều khiển van/thang máy.

**E. Ngoài phạm vi (ghi rõ để tránh phình)**

Kế toán thuế doanh nghiệp, ERP công ty quản lý, thanh toán thật (chỉ làm adapter mô phỏng), HNNCC trực tuyến có giá trị pháp lý, marketplace/ki-ốt, OTA, bảo hiểm, đăng tin cho thuê, dự báo bảo trì (predictive), BIM.

### 3.3. Thứ tự ưu tiên

| Đợt | Nội dung | Điều kiện hoàn thành |
|---|---|---|
| **Đợt 1 — Lõi** | L1–L9 | Một vòng đầy đủ: cư dân → phí → thu tiền thủ công → báo cáo nợ; phản ánh → phân công → đóng; thông báo theo phạm vi; phân quyền được kiểm thử |
| **Đợt 2 — QR** | Q1, Q2, Q3 | Quét đúng QR được giao; QR hết hạn, thu hồi, dùng lại đều bị chặn; kiểm thử đồng thời |
| **Đợt 3 — AI** | A1, A2, A3 | So với baseline; báo cáo macro-F1/recall khẩn cấp (A1), Recall@K và từ chối đúng (A2), precision/recall trên sự cố đã gán nhãn (A3) |
| **Đợt 4 — OCR** | A4 | Chạy đúng trên bộ ảnh đã kiểm kê; có nhập tay dự phòng |
| **Đợt 5 — IoT giả lập** | D | Simulator phát sự kiện lặp, trễ, mất kết nối; cơ chế chống tạo trùng |

**Nếu thời gian không đủ, cắt theo thứ tự ngược:** D → A4 → A3 → A2 → Q3 → A1. **Không cắt L1–L9 và Q1–Q2**, vì đây là phần chứng minh nghiệp vụ và bảo mật truy cập.

---

## 4. Tiêu chuẩn tham chiếu

### 4.1. Kỹ thuật và quy trình (PROPOSAL, để chọn áp dụng)

| Tiêu chuẩn | Dùng để làm gì trong đồ án | Trạng thái |
|---|---|---|
| ISO/IEC/IEEE 29148:2018 | Cấu trúc tài liệu yêu cầu: stakeholder, yêu cầu hệ thống, quản lý yêu cầu | FACT theo ChatGPT §Requirements, còn hiệu lực tại thời điểm nghiên cứu |
| ISO/IEC 25010 | Bộ thuộc tính chất lượng để viết yêu cầu phi chức năng | PROPOSAL, chưa đối chiếu văn bản |
| ISO 41001 (quản lý cơ sở vật chất) | Khung vận hành tài sản, bảo trì, dịch vụ | PROPOSAL, cần xác minh phiên bản |
| OWASP ASVS | Checklist kiểm thử bảo mật: xác thực, phân quyền, nhật ký, mã hóa | PROPOSAL (ChatGPT dẫn). Dùng ở mức phù hợp, không đạt chứng nhận |

### 4.2. Pháp lý — **phải đối chiếu văn bản gốc trước khi viết yêu cầu**

Tất cả dưới đây là **SOURCE CLAIM** từ hai báo cáo AI. Tôi chưa xác minh trên văn bản chính thức.

| Nội dung | Nguồn nói gì | Mâu thuẫn / ghi chú |
|---|---|---|
| Luật Nhà ở 27/2023 (có sửa đổi 43/2024), hiệu lực 01/08/2024 | Cả hai báo cáo | Nhất quán |
| Thông tư 05/2024/TT-BXD và Quy chế kèm theo | Gemini trích từng điều (30, 33–37, 39, 10, 18…). ChatGPT nêu bản hợp nhất 17/VBHN-BXD ngày 24/03/2026 | Cần dùng **bản hợp nhất** để đối chiếu số điều |
| Quỹ bảo trì 2%, tài khoản riêng, 4 chứng từ giải ngân, 03 ngày làm việc | Gemini | ChatGPT chỉ nêu khung chung. Cần đối chiếu |
| Phí quản lý tính theo diện tích **thông thủy** | Gemini (Điều 151, TT05 Điều 4) | Khảo sát B2a ghi "theo diện tích" — chưa rõ là diện tích thông thủy hay tim tường |
| Điện sinh hoạt do cư dân trả EVN | Gemini và ChatGPT đều nói BQL thường không thu | **Khảo sát B1 ghi BQL thu tiền điện "nếu BQL thu"** → mâu thuẫn với thực tế dự án. Giữ OPEN (C03) |
| HNNCC lần đầu: 50% số căn bàn giao | Gemini (Điều 15) | ChatGPT nêu thường niên tối thiểu 30%. Hai ngưỡng khác nhau, cần đối chiếu |
| SLA ban kiểm soát 7 ngày làm việc; khiếu nại cư dân 15 ngày làm việc | Gemini và ChatGPT | Nhất quán giữa hai nguồn, vẫn cần đối chiếu điều khoản |
| Bảo vệ dữ liệu cá nhân | Gemini: **Nghị định 13/2023** | ChatGPT: **Luật 91/2025/QH15, hiệu lực 01/01/2026** và NĐ 356/2025. **Mâu thuẫn cần xử lý trước khi viết yêu cầu về dữ liệu** |
| An ninh mạng | ChatGPT: Luật 116/2025/QH15, hiệu lực 01/07/2026 | Chưa có nguồn đối chiếu khác |
| Đăng ký cư trú | ChatGPT: Luật Cư trú 68/2020 | Ứng dụng **không** thay thế đăng ký cư trú nhà nước. Đây là nguyên tắc thiết kế |
| Hội nghị trực tuyến | Gemini: chỉ khi dịch bệnh/thiên tai | Đưa vào ngoài phạm vi, không cần giải quyết |

### 4.3. Đánh giá AI (PROPOSAL)

| Chức năng | Chỉ số đề xuất | Baseline bắt buộc |
|---|---|---|
| A1 phân loại phản ánh | Macro-F1; recall ca khẩn cấp (quan trọng nhất); tỷ lệ người sửa gợi ý | Quy tắc từ khóa |
| A2 hỏi đáp có nguồn | Recall@K và MRR khi truy xuất; tỷ lệ trả lời đúng nguồn; tỷ lệ từ chối đúng câu không có đáp án; không rò dữ liệu căn khác | Tìm kiếm từ khóa trong tài liệu |
| A3 bất thường nước | Precision/recall trên sự cố đã biết; số cảnh báo giả mỗi căn mỗi kỳ | Ngưỡng cố định (ví dụ tăng >200%) |
| A4 OCR số đồng hồ | Tỷ lệ khớp đúng toàn chuỗi; tỷ lệ phải sửa; không lưu số sai mà không xác nhận | Nhập tay (thời gian và lỗi) |

**Quy tắc chung:** tách bộ thử theo thời gian để tránh câu gần giống nhau xuất hiện ở cả tập học và tập thử; tách dữ liệu thật đã ẩn danh, dữ liệu công khai và dữ liệu tổng hợp; không gộp thành một con số "độ chính xác hệ thống".

---

## 5. Nguyên tắc thiết kế nền (PROPOSAL, chưa phải kiến trúc)

1. **Multi-tòa ngay từ mô hình dữ liệu**, dù demo có thể chỉ có một tòa. Số tòa demo vẫn OPEN (D-003).
2. **Phân quyền** theo vai trò × phạm vi × quan hệ hiệu lực. Ban quản trị (giám sát) và BQL (vận hành) không dùng chung một quyền.
3. **Tài chính không xóa, chỉ đảo.** Điều chỉnh có lý do và người thực hiện.
4. **QR và AI không thay quyền người duyệt.** Mọi thao tác có ảnh hưởng tiền, quyền ra vào hoặc chỉ số phải có xác nhận người. Lưu mô hình và độ tin cậy khi AI gợi ý.
5. **Thông báo:** "đã gửi" khác "đã đọc". Không gửi thông tin nợ qua kênh không kiểm soát.
6. **Ngôn ngữ, múi giờ, tiền tệ:** tiếng Việt, VND, Asia/Ho_Chi_Minh. Không để giá trị phí, SLA, quota ở mã nguồn; đưa vào cấu hình có ngày hiệu lực.

---

## 6. Rủi ro phạm vi

| Rủi ro | Mức | Cách giảm |
|---|---|---|
| Lõi nghiệp vụ không hoàn chỉnh vì phạm vi AI/QR chiếm thời gian | Cao | Đợt 1 là điều kiện tiên quyết; cắt theo thứ tự mục 3.3 |
| Quy tắc phí chưa rõ (diện tích, điện, chỉ số đổi) | Cao | Đây là câu hỏi mở số 1 bên dưới; dùng công thức đơn giản và ghi giả định |
| Không đủ dữ liệu có nhãn cho A1, không có ảnh đồng hồ thật cho A4 | Cao | Dữ liệu tổng hợp được gắn nhãn rõ; A4 để sau |
| Luật bảo vệ dữ liệu mâu thuẫn giữa hai nguồn | Trung bình | Đối chiếu văn bản chính thức trước khi viết yêu cầu về dữ liệu cá nhân |
| QR bị chụp lại và dùng | Trung bình | Thời hạn ngắn, lượt giới hạn, thu hồi, chứng cứ phụ (ảnh, ca làm) |
| AI bị hiểu nhầm là quyết định | Trung bình | Nhãn "gợi ý", người xác nhận, log lý do |

---

## 7. Các câu hỏi cần bạn trả lời (ưu tiên)

1. **Quy mô và thời lượng:** nhóm bao nhiêu người, còn bao nhiêu tháng đến bảo vệ? (Quyết định cắt đợt nào.)
2. **Quy tắc tiền điện:** BQL có thu hộ tiền điện trong mô hình của bạn không, hay chỉ thu tiền nước và phí quản lý? (C03)
3. **Dữ liệu:** có thể lấy bảng biểu phí mẫu, mẫu thông báo phí, ảnh đồng hồ nước (đã ẩn danh) không?

---

## 8. Quyết định cần bạn xác nhận

| Mục | Đề xuất | Bạn chọn |
|---|---|---|
| 8.1 Phạm vi lõi L1–L9 | Làm hoàn chỉnh, là đợt 1 | ☐ Đồng ý ☐ Điều chỉnh |
| 8.2 QR Q1–Q3 trong phạm vi ban đầu | Có, không tính chốt cổng thật | ☐ Đồng ý ☐ Điều chỉnh |
| 8.3 AI A1–A3 trong phạm vi ban đầu, A4 để sau | Có | ☐ Đồng ý ☐ Điều chỉnh |
| 8.4 IoT chỉ giả lập, thiết bị thật là mở rộng | Có | ☐ Đồng ý ☐ Điều chỉnh |
| 8.5 Thứ tự cắt khi thiếu thời gian | Theo mục 3.3 | ☐ Đồng ý ☐ Điều chỉnh |

Khi bạn xác nhận từng mục, tôi sẽ chuyển trạng thái trong [decision-log.md](../decision-log.md) và chỉ khi đó mới ghi là APPROVED.
