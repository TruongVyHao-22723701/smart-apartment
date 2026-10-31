# Architecture Decision — v0.1 (TASK-006, bản nháp theo từng ADR)

**Trạng thái tài liệu:** **APPROVED — Gate 2 (xác nhận rõ ràng của người dùng 19/10/2026, D-053)** cho ADR-P01…P15 như bảng §6; các mục "Giữ chưa duyệt" và mọi phần ghi PROPOSAL/TASK-007/UNKNOWN **chưa được duyệt** · **Ngày:** 19/10/2026 · **Bản:** rev.3
**Phạm vi bản này (rev.2):** ADR-P06/P15 (§1–§2, rev.1) và các ADR còn lại P01…P05, P07…P14 (§5, soạn theo phép của người dùng 19/10/2026). **Từ D-053 (Gate 2) các ADR ở §6 là APPROVED, trừ phần ghi PROPOSAL/TASK-007/UNKNOWN trong từng ADR**; không mở rộng phạm vi ngoài các quyết định đã nêu.
**Căn cứ:** [architecture-options-v0.1](architecture-options-v0.1.md) rev.5 (§6, §11) · USER SELECTION phương án B (D-046) · USER CONFIRMATION ADR (D-048) · xác nhận "Hybrid AI Architecture" (D-049) · [SRS](../requirements/srs-v0.1.md) §4.13–4.14 · [success-criteria](../analysis/success-criteria-v0.1.md) §5 · D-022 (APPROVED).
**Nhãn:** FACT · SOURCE CLAIM · ASSUMPTION · PROPOSAL · **USER CONFIRMED** (người dùng đã xác nhận nội dung, nhưng chưa là APPROVED Architecture Decision cho tới khi Gate 2 hoàn tất) · UNKNOWN · APPROVED DECISION (chỉ D-xxx đã duyệt, ví dụ D-022).

> **Gate 2 đã được phê duyệt (D-053)** cho các ADR ở §6. Các nhãn USER SELECTION/USER CONFIRMED trong từng ADR là lịch sử; từ D-053 chúng có hiệu lực APPROVED, **trừ** phần ghi PROPOSAL, TASK-007, UNKNOWN. **TASK-007 chưa bắt đầu — chờ người dùng ra lệnh.**

---

## 1. ADR-P06 — Vị trí đặt AI và dữ liệu (Hybrid AI Architecture)

### 1.1. Bối cảnh và ràng buộc (FACT từ SRS/quyết định đã duyệt)

| Ràng buộc | Nội dung | Nguồn |
|---|---|---|
| D-022 | Không gửi PII cư dân ra dịch vụ AI bên ngoài; chưa chọn mô hình/hosting; dùng dữ liệu tổng hợp | decision-log (APPROVED/USER DECISION 18/10/2026) |
| Hệ thống chạy khi AI tắt/lỗi | Baseline từ khóa luôn sẵn sàng | FR-AI-02, SC-301 |
| Không PII/ảnh sang ngoài | Nội dung gửi đi không chứa tên/SĐT/căn hộ | FR-AI-04, SC-305 |
| Người quyết định cuối | A1 chỉ gợi ý, ca khẩn không qua AI | FR-AI-01, FR-AI-03 |
| A3 là quy tắc cứng + thống kê | Trung bình trượt/z-score, thiếu lịch sử thì không tính, ngưỡng là cấu hình | FR-AI-12, FR-AI-15 |
| A2 chỉ truy xuất tài liệu đã duyệt, trích dẫn, từ chối khi thiếu căn cứ | | FR-AI-07, FR-AI-08 |
| Lưu gợi ý, độ tin cậy, mô hình/phiên bản | | FR-AI-06, NFR-11 |
| OCR: người xác nhận trước khi lưu; chỉ khi có 100–200 ảnh có quyền sử dụng | | FR-OCR-01…03, SC-404 |

### 1.2. Quyết định (USER CONFIRMED, 19/10/2026)

| # | Nội dung | Nhãn |
|---|---|---|
| 1 | **AI cục bộ mặc định BẬT:** A1 baseline phân loại theo quy tắc; A2 truy xuất có trích dẫn; A3 thuật toán cục bộ theo SRS. **Không phụ thuộc LLM API.** | USER CONFIRMED |
| 2 | **External LLM mặc định TẮT (L0):** không gọi API ngoài khi chưa phê duyệt **Payload Approval Policy**, **nhà cung cấp** và **ngân sách**. D-022 giữ nguyên. | USER CONFIRMED |
| 3 | External LLM lỗi, timeout hoặc hết quota → **chỉ tắt hoặc fallback nhánh External LLM**; **không** tự tắt khả năng AI cục bộ. | USER CONFIRMED |
| 4 | **Global AI Kill Switch:** mặc định không kích hoạt, **ưu tiên cao nhất**, dừng toàn bộ chức năng AI khi cần; quy trình nghiệp vụ thủ công vẫn hoạt động. | USER CONFIRMED |
| 5 | Định nghĩa rõ L1/L2, điều kiện gửi từng lớp dữ liệu, ranh giới tin cậy; **ẩn danh đơn giản không phải căn cứ an toàn mặc định**. | USER CONFIRMED |
| 6 | Phân biệt Rule-based, Extractive Retrieval, Machine Learning, Generative AI; **không đánh đồng thuật toán quy tắc với mô hình ML đã huấn luyện**. | USER CONFIRMED |
| 7 | **Hybrid mở rộng được:** AI Gateway có thể tích hợp Local Rules/Algorithms; **Python ML Worker/Service nếu có yêu cầu thực tế**; External LLM (OpenAI GPT, DeepSeek, Gemini) sau phê duyệt. Python ML **không bắt buộc ở MVP** nhưng **không bị loại khỏi kiến trúc tương lai**; **không** thêm microservices hoặc container Python vào MVP chỉ để dự phòng. | USER CONFIRMED |
| 8 | TASK-007 thiết kế chi tiết feature flag, quyền bật/tắt, audit trạng thái, fallback, interface/contract; **chỉ phần có căn cứ từ SRS hoặc quyết định đã duyệt**, phần mở rộng giữ PROPOSAL. | USER CONFIRMED |
| 9 | Đánh giá riêng khả thi Python ML cho A1, A3, OCR theo dữ liệu thực tế, mục tiêu học thuật, tiêu chí nghiệm thu; **không giả định đã có dataset/mô hình**. | USER CONFIRMED (đánh giá ở §1.5) |

### 1.3. Phân loại năng lực AI (quyết định 6)

| Loại | Định nghĩa | Có huấn luyện? | Ví dụ trong dự án | Trạng thái MVP |
|---|---|---|---|---|
| **Rule-based** | Luật tường minh do con người viết (từ khóa, ngưỡng cố định) | Không | A1 baseline từ khóa (FR-AI-02); A3 quy tắc cứng: số giảm, 0 kéo dài, nhảy vượt ngưỡng (FR-AI-12); bộ phát hiện câu hỏi pháp lý/căn khác (FR-AI-09, FR-AI-11) | **BẬT mặc định** |
| **Extractive Retrieval** | Tìm đoạn trong tài liệu đã duyệt (từ khóa/FTS), trả nguyên đoạn kèm trích dẫn, từ chối khi dưới ngưỡng; không sinh văn bản mới | Không (chỉ lập chỉ mục) | A2 chế độ trích đoạn (FR-AI-07/08) | **BẬT mặc định** |
| **Thuật toán thống kê** | Tính toán xác định trên chuỗi số (trung bình trượt, z-score); không có tham số học từ dữ liệu có nhãn | Không (tham số là cấu hình, FR-AI-15) | A3 phần thống kê (FR-AI-12) | **BẬT mặc định** |
| **Machine Learning** | Mô hình có tham số **học từ dữ liệu** (có nhãn: học có giám sát; không nhãn: học không giám sát, ví dụ gom cụm); gồm bộ phân loại, mô hình thị giác/OCR, mô hình nhúng vector. Phân biệt **huấn luyện/tinh chỉnh bởi nhóm** với **suy luận bằng mô hình có sẵn** | **Có** (nhóm hoặc nhà cung cấp huấn luyện) | Hiện **không có mô hình nào** (ASSUMPTION: chưa có dataset/mô hình huấn luyện). Ứng viên: bộ phân loại A1, OCR A4, truy xuất bằng nhúng vector | **Chưa triển khai**; chỉ khi đạt điều kiện §1.6 |
| **Generative AI (LLM)** | Mô hình sinh văn bản, thường qua API ngoài | Đã huấn luyện bởi nhà cung cấp | Sinh câu trả lời A2, phân loại văn bản A1 qua LLM | **TẮT (L0)** cho tới khi được duyệt |

Ghi chú: **A3 không phải ML** theo SRS (D-020, FR-AI-12); gọi nó là "AI" chỉ theo tên module P-13. Nhúng vector cho A2 (nếu dùng) là suy luận của một mô hình ML ⇒ **không thuộc nhánh mặc định**; chạy cục bộ thì thuộc nhóm ML, chạy qua API ngoài thì thuộc L1 (§1.4).

### 1.4. Trạng thái AI, thứ tự ưu tiên và hành vi khi lỗi (quyết định 1–4)

| Trạng thái | Ý nghĩa | Mặc định |
|---|---|---|
| **AI cục bộ BẬT** | Rule-based, Extractive, Thống kê chạy trong ranh giới tin cậy của hệ thống; không gửi gì ra ngoài | **Có** |
| **External LLM TẮT (L0)** | Không có nhà cung cấp ngoài được bật; PayloadGuard chặn mọi lời gọi ra ngoài | **Có** |
| External LLM BẬT (L1/L2) | Chỉ sau khi Payload Approval Policy, nhà cung cấp, ngân sách được duyệt riêng | Không |
| **Global AI Kill Switch kích hoạt** | Dừng cả AI cục bộ và External LLM; nghiệp vụ thủ công tiếp tục (phân loại tay, tìm kiếm tài liệu thủ công, kiểm tra chỉ số tay) | **Không kích hoạt** |

**Thứ tự đánh giá (PROPOSAL, nhất quán với "ưu tiên cao nhất" của Kill Switch):**
1. Kill Switch kích hoạt → từ chối mọi yêu cầu AI, ghi nhận, nghiệp vụ thủ công.
2. Cờ theo tính năng (A1/A2/A3/OCR) → tắt thì bỏ qua tính năng đó.
3. Định tuyến theo nhánh: AI cục bộ (mặc định) · External LLM (chỉ khi L1/L2 được bật) · ML Worker (chỉ khi đã triển khai).
4. Ở nhánh ngoài: kiểm payload theo lược đồ đã duyệt → ngân sách/rate limit → gọi nhà cung cấp → xác thực đầu ra.

| Sự kiện | Hành vi bắt buộc |
|---|---|
| External LLM lỗi / timeout / hết quota / bị PayloadGuard chặn | **Chỉ nhánh ngoài** rơi về AI cục bộ hoặc từ chối có hướng dẫn; AI cục bộ **không** bị tắt; ghi nhật ký sự kiện |
| AI cục bộ gặp lỗi | A1 → phân loại tay (FR-AI-02); A2 → từ chối chuyển BQL (FR-AI-08); A3 → không sinh cờ; không chặn nghiệp vụ |
| Kill Switch kích hoạt | Dừng toàn bộ AI; thao tác kích hoạt/hủy phải được audit (người, thời điểm, lý do) |

### 1.5. Mức gửi L0/L1/L2, lớp dữ liệu và ranh giới tin cậy (quyết định 5)

**Lớp dữ liệu (PROPOSAL, từ options §6.1):** C0 tài liệu chung cư được phép, đã duyệt, không dữ liệu cá nhân · C1 dữ liệu nội bộ chưa được cho phép (kể cả đã tổng hợp/bỏ định danh) · C2 PII hoặc dữ liệu gắn người/căn hộ · C3 bí mật hệ thống, tài chính theo căn, xác thực.

| Mức | Cho phép gửi ra External LLM | Điều kiện kích hoạt | Trạng thái |
|---|---|---|---|
| **L0** | Không gửi gì | — | **Mặc định** |
| **L1** | **Chỉ C0** đã duyệt và còn hiệu lực (ví dụ nhúng vector hoặc tóm tắt nội quy, sinh bộ câu hỏi kiểm thử **tổng hợp**); **không có văn bản của cư dân**, không PII | Payload Approval Policy được duyệt (ND-1) **và** nhà cung cấp + ngân sách được duyệt (ND-4) **và** kiểm điều khoản dữ liệu nhà cung cấp | Chưa duyệt |
| **L2** | C0 + **văn bản tự do của cư dân** (ví dụ câu hỏi A2) thuộc payload **đã được phê duyệt từng lược đồ** | Tất cả điều kiện của L1 **và** chính sách dữ liệu riêng xác nhận văn bản tự do có thể kiểm soát được; hiện **chưa đủ bằng chứng** khả thi | Chưa duyệt; không đề xuất ở MVP |

| Lớp | L0 | L1 | L2 |
|---|---|---|---|
| C0 | Không | Có, nếu thuộc lược đồ đã duyệt | Có, nếu thuộc lược đồ đã duyệt |
| C1 | Không | Không | Không, trừ phê duyệt riêng theo chính sách dữ liệu |
| C2 (PII, ảnh cư dân) | Không | Không | **Không** (D-022, FR-AI-04) |
| C3 | Không | Không | Không |

**Không coi ẩn danh/redaction đơn giản là an toàn mặc định (USER CONFIRMED).** PayloadGuard dùng ẩn danh/phát hiện PII chỉ như **lớp phát hiện và chặn** (phòng thủ nhiều lớp), **không** là căn cứ cho phép gửi. Quyền gửi chỉ có khi dữ liệu thuộc lớp được phép **và** tồn tại lược đồ payload được duyệt.

**Ranh giới tin cậy (khớp AR-07 và AR-08):**

| Ranh giới | Giữa | Dữ liệu qua ranh giới | Kiểm soát |
|---|---|---|---|
| TB-A | Trình duyệt/PWA ↔ API | Yêu cầu AI của người dùng; không khóa API | Xác thực, Policy kiểm quyền **trước** khi dựng ngữ cảnh (FR-AI-09) |
| TB-B | Nghiệp vụ ↔ AI Gateway (cùng tiến trình) | Ngữ cảnh đã lọc theo quyền | Chỉ truyền dữ liệu tối thiểu; AI không có quyền ghi dữ liệu nghiệp vụ |
| TB-C | AI Gateway ↔ External LLM (egress) | **Chỉ** payload thuộc lược đồ đã duyệt (L1/L2) | Kill Switch, cờ, PayloadGuard, ngân sách, timeout/retry, ghi log siêu dữ liệu |
| TB-D | AI Gateway ↔ Python ML Worker (**tương lai**) | Dữ liệu huấn luyện/suy luận nội bộ | Mạng nội bộ; không ra Internet; chỉ triển khai khi thỏa §1.6 |

### 1.6. Khả năng mở rộng Hybrid, Python ML Worker (quyết định 7)

AI Gateway giữ ba cổng trung lập: **Local Engine** (quy tắc/trích đoạn/thống kê), **ML Worker Port** (chưa có triển khai), **External Provider Port**. Mỗi cổng có thể bật/tắt độc lập; thêm cổng ML Worker **không đổi** nghiệp vụ hay mô hình quyền.

**Python ML Worker không bị loại khỏi kiến trúc; chỉ triển khai khi có yêu cầu thực tế.** Điều kiện kích hoạt (PROPOSAL, cần bạn duyệt khi đến lúc):
1. Có yêu cầu hoặc mục tiêu học thuật được xác nhận cần ML (ví dụ A1 học máy, OCR A4).
2. Có **dữ liệu thật hoặc tổng hợp có nhãn** đủ cỡ do nhóm/giảng viên đặt (T-01, SC-404) và giấy phép sử dụng.
3. Baseline quy tắc không đạt tiêu chí nghiệm thu, hoặc việc so sánh với baseline là chính mục tiêu học thuật.
4. Có tiêu chí nghiệm thu (SC-302, SC-403) và chỗ lưu phiên bản mô hình (FR-AI-06, NFR-11).
5. Quyết định triển khai riêng (vị trí, container, tài nguyên); MVP **không** thêm microservices hay container Python dự phòng.

Tác động kiến trúc khi bổ sung (không làm bây giờ): thêm một tiến trình/container Python sau ML Worker Port trong cùng mạng Docker; hợp đồng gọi nội bộ có phiên bản; thêm bước build/test/CI cho Python; ghi phiên bản mô hình vào UsageLogger. Hiện không đổi sơ đồ triển khai AR-05.

### 1.7. Đánh giá khả thi Python ML cho A1, A3 và OCR (quyết định 9)

Nguyên tắc: **không giả định đã có dataset hoặc mô hình huấn luyện** (FACT: SRS C-2 chỉ có dữ liệu tổng hợp; success-criteria §5.1 nói không có tập phản ánh chung cư công khai).

| Hạng mục | Dữ liệu thực tế hiện có | Mục tiêu học thuật | Tiêu chí nghiệm thu (SC) | Kết luận |
|---|---|---|---|---|
| **A1** phân loại phản ánh | **Chưa có.** Bộ phản ánh tiếng Việt **tự soạn và gán nhãn**, cỡ **UNKNOWN**; ca khẩn riêng | Không có rubric (D-029); **UNKNOWN** | Macro-F1 và **recall ca khẩn** không thấp hơn baseline từ khóa; ngưỡng tuyệt đối chưa đặt (T-01) | **CHƯA ĐỦ BẰNG CHỨNG cho ML.** Baseline quy tắc là bắt buộc và đủ cho MVP. ML chỉ là **thí nghiệm so sánh** nếu có bộ nhãn đủ cỡ; **không cần Python**: bộ phân loại truyền thống có thể chạy trong Node (**ASSUMPTION**, chưa thử) |
| **A3** bất thường chỉ số nước | Chuỗi tiêu thụ **tổng hợp có nhãn** (do ta sinh); số kỳ lịch sử tối thiểu là giữ chỗ (SR-05) | **UNKNOWN** | Precision/recall trên sự cố có nhãn, cảnh báo giả/căn/kỳ; thiếu lịch sử thì không tính | **KHÔNG CẦN ML/Python.** SRS yêu cầu quy tắc + thống kê (FR-AI-12); dữ liệu tổng hợp tự sinh làm ML dễ "học lại" cách sinh dữ liệu ⇒ kết quả khó đáng tin. Giữ thuật toán xác định, kiểm toán được |
| **OCR** đồng hồ (A4, Đợt 4) | **Chưa có ảnh có quyền sử dụng** (cần 100–200 ảnh, SC-404); nếu không đủ thì **không đánh giá** | **UNKNOWN** | Khớp đúng toàn chuỗi, tỷ lệ phải sửa; **số chưa xác nhận không bao giờ được lưu** | **CONDITIONAL, hoãn đến Đợt 4.** OCR về bản chất là ML thị giác; Python ML Worker là một ứng viên hợp lý **nếu** có bộ ảnh hợp lệ. Gửi ảnh ra ngoài bị cấm (ND-3, FR-AI-04). Không đủ ảnh ⇒ ghi "không đánh giá" thay vì dùng ảnh chưa rõ quyền (FR-OCR-03). Phương án khác (OCR chạy phía trình duyệt, thư viện Node) **chưa đánh giá** |

Nhãn: các kết luận là **PROPOSAL/ASSUMPTION** của người soạn; chưa chạy thử thư viện nào, chưa đo gì. Việc đánh giá thực nghiệm thuộc Đợt 3/4, không thuộc TASK-006.

---

## 2. ADR-P15 — Kiểm soát AI Gateway

### 2.1. Điều kiện bắt buộc trước khi bật **bất kỳ** lời gọi External LLM (USER CONFIRMED về nguyên tắc; chi tiết PROPOSAL)

| # | Kiểm soát | Ghi chú | Căn cứ |
|---|---|---|---|
| 1 | Payload Approval Policy được định nghĩa và duyệt | **Chưa có, chưa duyệt** (ND-1) | Q-A4 |
| 2 | Nhà cung cấp được chọn và kiểm điều khoản dữ liệu (lưu giữ, huấn luyện, vùng, quyền tài phán) | **Chưa chọn** (ND-4, §6.9 options) | Q-A10 |
| 3 | Ngân sách và hạn mức tháng do người dùng đặt | **Chưa có**; không tự đặt | Q-A5 |
| 4 | PayloadGuard: kiểm lược đồ đã duyệt + phát hiện/chặn PII; test FR-AI-04 | Phát hiện ≠ căn cứ cho phép | FR-AI-04, SC-305 |
| 5 | Khóa API chỉ ở máy chủ, không log/DB/kho mã/trình duyệt | Xoay vòng khi nghi lộ | §6.5 options |
| 6 | Rate limit theo người dùng/tính năng/hệ thống; đếm trong DB | MVP một instance (ADR-P13) | §6.5 |
| 7 | Timeout, retry giới hạn có jitter, cầu dao đơn giản; **fallback chỉ nhánh ngoài** | Quyết định 3 | §6.5 |
| 8 | Ngân sách token: cảnh báo 80%, vượt hạn mức → tắt **chỉ External LLM** | Không tắt AI cục bộ | §6.5 |
| 9 | Xác thực đầu ra có cấu trúc, trích dẫn thuộc đoạn đã truy xuất, một lần sửa tối đa | FR-AI-08 | §6.5 |
| 10 | Chống prompt injection: dữ liệu có dấu phân cách, LLM không có công cụ/quyền ghi, kiểm quyền trước dựng ngữ cảnh | FR-AI-09 | §6.5 |
| 11 | UsageLogger: siêu dữ liệu (tính năng, mô hình + phiên bản, token, chi phí, độ trễ, trạng thái); không ghi nội dung mặc định | FR-AI-06, NFR-11 | §6.4 |

### 2.2. Kill Switch và audit trạng thái (quyết định 4; chi tiết thiết kế thuộc TASK-007)

| Yêu cầu | Nhãn |
|---|---|
| Kill Switch mặc định không kích hoạt, ưu tiên cao nhất, dừng toàn bộ AI | USER CONFIRMED |
| Quy trình thủ công tiếp tục chạy khi Kill Switch kích hoạt | USER CONFIRMED; phù hợp FR-AI-02, FR-OCR-02, SC-301 |
| Thao tác bật/tắt Kill Switch, cờ AI cục bộ, cờ External LLM, thay đổi nhà cung cấp/hạn mức được **audit** (người, thời điểm, giá trị cũ/mới) | PROPOSAL — phù hợp nguyên tắc nhật ký bất biến (ADR-P10) nhưng SRS chưa có FR riêng |
| Quyền kích hoạt Kill Switch (dừng AI) | **USER CONFIRMED (19/10/2026, D-050):** Quản trị hệ thống hoặc Trưởng/phó BQL |
| Quyền hủy kích hoạt (bật lại AI) | **USER CONFIRMED:** chỉ Quản trị hệ thống, bắt buộc nhập lý do |
| Quyền đổi cờ AI cục bộ và cờ External LLM | **USER CONFIRMED:** chỉ Quản trị hệ thống; bật External LLM còn cần duyệt riêng (Payload Approval Policy, nhà cung cấp, ngân sách) |
| Ghi chú | Vai trò theo ma trận SRS §3 (Quản trị HT, Trưởng/phó BQL). SRS **chưa có FR** về quyền này ⇒ cần **change request SRS** hoặc ghi vào đặc tả TASK-007; chưa sửa SRS |
| Trạng thái đang áp dụng (cục bộ/ngoài/Kill Switch) hiển thị cho người vận hành và ghi trong usage log | PROPOSAL |

### 2.3. Phạm vi TASK-007 cho AI (quyết định 8)

| Thiết kế | Căn cứ | Nhãn |
|---|---|---|
| Fallback baseline khi AI lỗi/tắt | FR-AI-02, SC-301 | Có căn cứ SRS |
| Không gửi PII/ảnh ra ngoài; kiểm tra nội dung gọi ra | FR-AI-04, SC-305, D-022 | Có căn cứ SRS/quyết định đã duyệt |
| Lưu gợi ý, độ tin cậy, mô hình/phiên bản | FR-AI-06 | Có căn cứ SRS |
| Ngưỡng/thông số A3 là cấu hình | FR-AI-15, FR-CFG-01 | Có căn cứ SRS |
| Feature flag AI cục bộ / External LLM, Kill Switch, quyền bật/tắt, audit trạng thái | Quyết định 1–4, 8 | USER CONFIRMED; chi tiết = PROPOSAL cho tới khi thiết kế |
| ML Worker Port, hợp đồng Python | Quyết định 7 | **PROPOSAL** (chưa có yêu cầu thực tế) |
| Giao diện/hợp đồng ProviderAdapter | §6.4 options | PROPOSAL |

---

## 3. Kiểm tra nhất quán (19/10/2026)

| Đối chiếu | Kết quả | Ghi chú |
|---|---|---|
| D-022 (không PII ra ngoài) | **Nhất quán** | C2 không bao giờ ra ngoài ở mọi mức L0–L2; ẩn danh chỉ là lớp chặn |
| Đối chiếu: FR-AI-02 (chạy khi AI tắt/lỗi) | **Nhất quán** | Nhánh cục bộ độc lập với External LLM; Kill Switch vẫn cho nghiệp vụ thủ công |
| Đối chiếu: FR-AI-04 / SC-305 | **Nhất quán** | L0 mặc định; PayloadGuard + test nội dung gọi ra |
| Đối chiếu: FR-AI-12 (A3 quy tắc + thống kê) | **Nhất quán** | A3 xếp là Rule-based + Thống kê, không ML |
| Đối chiếu: FR-AI-08 / A2 | **Nhất quán** | A2 mặc định trích đoạn; LLM sinh chỉ khi L1/L2 duyệt |
| Đối chiếu: FR-OCR-03 / SC-404 | **Nhất quán** | OCR hoãn; không giả định có ảnh |
| AR-08 (cũ rev.4) | **Lệch** — chỉ vẽ nhánh nhà cung cấp, "Fallback" là baseline chung, không có Kill Switch/AI cục bộ/ML | **Đã vẽ lại** AR-08 (rev.5): Kill Switch → Định tuyến → AI cục bộ (mặc định) / Kiểm payload → External LLM (mặc định tắt) → Xác thực → Đề xuất → Usage log; Python ML Worker nét đứt "tương lai" |
| AR-07 (ranh giới tin cậy) | Nhất quán về egress C0; TB-D (ML Worker) **chưa vẽ** vì chưa triển khai | Không cần vẽ lại ở MVP |
| AR-05 (triển khai) | **Không đổi**: không thêm container Python | Nhất quán quyết định 7 |

---

## 4. Rủi ro và câu hỏi mở của riêng ADR-P06/P15

| ID | Mục | Nhãn |
|---|---|---|
| Rủi ro | Hai cờ độc lập + Kill Switch tăng độ phức tạp cấu hình/kiểm thử (ma trận trạng thái) | Giảm thiểu: bảng trạng thái §1.4 làm bộ test ở TASK-007 |
| Rủi ro | Phân loại "ML" vs "quy tắc" bị nhầm khi báo cáo học thuật | Giảm thiểu: §1.3 làm thuật ngữ chuẩn trong báo cáo |
| Mở | Quyền bật/tắt Kill Switch và cờ AI đã chốt (§2.2) nhưng SRS chưa có FR tương ứng | Cần change request SRS hoặc đặc tả TASK-007 |
| Mở | Payload Approval Policy, nhà cung cấp, ngân sách | UNKNOWN / chưa duyệt (ND-1, ND-4) |
| Mở | Mục tiêu học thuật cho A1/OCR (cần ML hay chỉ so sánh baseline) | UNKNOWN (D-029 chưa có rubric) |
| Mở | Cỡ bộ dữ liệu A1 và ngưỡng tuyệt đối | UNKNOWN (T-01) |

---

## 5. Các ADR còn lại (soạn theo phép của người dùng 19/10/2026; APPROVED tại Gate 2, D-053)

Quy ước nhãn từng ADR: **USER SELECTION (B)** = bao hàm trong lựa chọn phương án B (D-046) · **USER CONFIRMED** = bạn đã đồng ý (D-048/D-051) · **PROPOSAL** = đề xuất chưa duyệt · **TASK-007** = chi tiết thiết kế/triển khai. **Gate 2 đã APPROVED (D-053)** cho các ADR ở §6; phần PROPOSAL/TASK-007/UNKNOWN trong từng ADR **chưa** được duyệt.
Cột "Đảo ngược": mức dễ đổi lại nếu sai (Dễ / Vừa / Khó).

### ADR-P01 — Phong cách kiến trúc: Modular Monolith

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)** — bạn nêu "Modular Monolith"; Microservices DEFERRED |
| Quyết định | Một ứng dụng NestJS (web process) + worker **cùng image, lệnh khởi động khác**; mỗi module nghiệp vụ là một NestJS module, chỉ `exports` service công khai. Không microservices, không CQRS. Cổng/adapter **chỉ ở biên ngoài** (Payment, Message, IoT ingest, AI, Files). Nguyên tắc Clean Architecture áp dụng chọn lọc, **không** nhiều tầng đầy đủ |
| Ràng buộc | Quy tắc phụ thuộc kiểm tự động trong CI (không vòng, không truy cập bảng module khác); quan hệ cư trú là trung tâm phụ thuộc (F-07) |
| Điều kiện kích hoạt hướng khác | Microservices chỉ khi có điều kiện ở options §2.4 (độc lập triển khai/quy mô thật) |
| Đảo ngược | Vừa (tách module thành dịch vụ dễ hơn nếu ranh giới đúng) |
| Giao TASK-007 | Công cụ kiểm phụ thuộc, cấu trúc thư mục |

### ADR-P02 — Ngôn ngữ, khung, giao diện

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)**; chi tiết **TASK-007** |
| Quyết định | Frontend **React + TypeScript + Tailwind CSS** (Responsive Web/PWA). Backend **Node.js + NestJS** (dòng 12; Node ≥ 22.12, **ghim phiên bản trong image**). Một ngôn ngữ end-to-end (TypeScript). Một PostgreSQL |
| Rủi ro đã chấp nhận | Đường cong học NestJS và công lắp ráp (R-11); gói xác thực/phân quyền chính thức còn pre-1.0 (R-15) |
| Giao TASK-007 (tiêu chí ở options §11.2) | ORM/truy vấn; thư viện kiểm tra đầu vào; công cụ build frontend; chọn gói phiên/xác thực |
| Ràng buộc cho mọi lựa chọn ORM | Migration có phiên bản trên PostgreSQL 17; thoát được sang SQL thô (ràng buộc loại trừ chống chồng slot, unique một phần, check, quyền DB); giao dịch tường minh, **ghi audit cùng giao dịch**; không để ORM quyết định quyền; test trên PostgreSQL thật. **Cổng chấp nhận:** migration tạo được ràng buộc chống chồng slot và có test vi phạm |
| Đảo ngược | Khó (ngôn ngữ/khung); ORM: Vừa |

### ADR-P03 — Lưu trữ dữ liệu (gộp với P10 ở phần bất biến)

| Mục | Nội dung |
|---|---|
| Trạng thái | "Một cơ sở dữ liệu chính": **USER SELECTION (B)**. Phần còn lại: **USER CONFIRMED (D-048)** |
| Quyết định | **PostgreSQL một DB**; schema logic theo module; cột phạm vi tòa (building) trên dữ liệu có phạm vi; **tiền là số nguyên đồng (VND)**; tệp ở volume; DB per building/per module không dùng (options §2.4) |
| **Phân quyền DB (USER CONFIRMED)** | Dùng **DB roles** phân quyền rõ; ứng dụng chỉ có quyền **INSERT** (không UPDATE/DELETE) trên nhật ký và sổ cái |
| **Bất biến (USER CONFIRMED)** | **Bút toán sai phải đảo (bút toán đối ứng), không sửa bản cũ.** Nhật ký nghiệp vụ tách khỏi log ứng dụng; ghi **đồng bộ trong cùng giao dịch** với nghiệp vụ |
| Không làm bây giờ | Chuỗi băm chống sửa (F-05); ERD/schema vật lý (thuộc bước thiết kế sau) |
| Đảo ngược | Khó với bất biến sổ cái (nên chốt sớm); Vừa với cách chia schema |
| Giao TASK-007 | Tạo DB roles/GRANT bằng migration, test quyền (ứng dụng không UPDATE được sổ cái) |

### ADR-P04 — Xác thực và phân quyền

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER CONFIRMED (D-048)**; MFA **chưa duyệt** |
| Quyết định | **Phiên phía máy chủ qua cookie** `HttpOnly`, `Secure`, `SameSite`, **kèm bảo vệ CSRF**. **Policy trung tâm** ở tầng service kiểm quyền theo **vai trò × tòa/căn × quan hệ cư trú hiệu lực theo ngày**, **từ chối mặc định** (không để quyết định quyền chỉ ở cookie hay frontend) |
| Ràng buộc | Phiên thu hồi được, lưu PostgreSQL; băm mật khẩu bằng thuật toán chậm hiện hành; **khóa tài khoản khi sai liên tiếp phải lưu DB, sống sót qua khởi động lại**; ma trận quyền kiểm thử (SC-109) là cổng CI; API không phụ thuộc cookie để quyết định quyền, có phiên bản |
| Nếu có app đóng gói/gốc sau này | Bổ sung token truy cập + làm mới thu hồi được; Policy không đổi |
| **Chưa duyệt** | **MFA/TOTP** cho Quản trị/Kế toán (PREFERENCE; cần change request SRS; nếu chưa làm phải ghi rủi ro R-13 và biện pháp thay thế) |
| Giao TASK-007 | Dùng `@nestjs/authentication`/`@nestjs/authorization` (0.1.x, pre-1.0) hay tự lắp (options §4.6, §11.2); ghim phiên bản |
| Đảo ngược | Vừa |

### ADR-P05 — Tích hợp và mô phỏng IoT

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER CONFIRMED (D-048)** |
| Quyết định | **IoT Ingest Port trung lập giao vận**; adapter **HTTP simulator mặc định** với `event_id` chống xử lý trùng; **MQTT là tùy chọn, không triển khai mặc định** (CONDITIONAL, options §2.4.3). IoT chỉ giả lập (D-012); không điều khiển thiết bị vật lý |
| Hệ quả | Không broker ở MVP; thay mô phỏng bằng thiết bị thật hoặc thêm MQTT chỉ thêm/đổi adapter; khử trùng ở phía nhận (MQTT QoS 1 là at-least-once) |
| Đảo ngược | Dễ |

### ADR-P07 — Việc nền và thông báo

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)** (hệ quả của Redis DEFERRED); thư viện **TASK-007** |
| Quyết định | **Hàng đợi trong PostgreSQL + worker**; **outbox** cho gửi tin; **không Redis** ở MVP (Bull/BullMQ của NestJS cần Redis — FACT docs). Hàng đợi đặt **sau cổng nội bộ** để đổi sang BullMQ/Redis khi đạt điều kiện kích hoạt (options §2.4.2) |
| Ràng buộc | Việc ghi **cùng giao dịch** với dữ liệu nghiệp vụ; consumer **idempotent**, không dựa tuyên bố "exactly-once"; thử lại lùi cấp số nhân, giới hạn lần, trạng thái lỗi nhìn thấy được; **audit không đi qua queue** (ghi đồng bộ, ADR-P03) |
| Giao TASK-007 | Chọn thư viện (ví dụ pg-boss: PG ≥ 13, `SKIP LOCKED`, một người bảo trì) hoặc tự dựng poll outbox; lập lịch cho FR-NTF/MNT |
| Đảo ngược | Dễ (nhờ cổng nội bộ) |

### ADR-P08 — Phân phối phía người dùng

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)**: Responsive Web/PWA; chi tiết kiểm thử còn mở |
| Quyết định | **Responsive Web + PWA dùng chung React/TS**; giao diện theo quyền (cư dân, BQL, BQT, bảo vệ, kỹ thuật); quét QR bằng camera qua **thư viện JS giải mã QR**; thông báo trong ứng dụng; Web Push là **ứng viên cần kiểm thử**; **chưa** React Native/native (CONDITIONAL/DEFERRED) |
| Ràng buộc | **HTTPS bắt buộc** cho camera (secure context — FACT MDN); `BarcodeDetector` không có trên iOS (FACT caniuse); Web Push iOS cần cài PWA lên màn hình chính (SOURCE CLAIM); payload push **không chứa PII**; ngoại tuyến chỉ nhập bù (NFR-13) |
| Chưa kiểm | PoC quét QR trên điện thoại thật qua HTTPS; ma trận Web Push Android/iOS/desktop (F-02, F-25) |
| Đảo ngược | Vừa (app đóng gói thêm sau, API tương thích ngược) |

### ADR-P09 — Triển khai và containerization

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)**: Docker Compose một máy; RPO/RTO là **mục tiêu ứng viên** *(cập nhật 31/10/2026: đã duyệt RPO 24 giờ / RTO 4 giờ, D-098)* |
| Quyết định | **Docker Compose** trên máy của nhóm (baseline); VPS tùy chọn (hosting baseline 0 đồng, Q-A5); image multi-stage; reverse proxy TLS; web không giữ trạng thái; seed dữ liệu tổng hợp; không GPU. **Không** Kubernetes, nhiều VPS, HA |
| **RPO/RTO** | **RPO 24 giờ / RTO 4 giờ là mục tiêu ứng viên, KHÔNG phải cam kết** (giữ theo yêu cầu 19/10/2026) *(cập nhật 31/10/2026: đã duyệt RPO 24 giờ / RTO 4 giờ, D-098)*; phải kiểm bằng **restore test** (sao lưu `pg_dump` hằng ngày + trước mỗi migrate + volume tệp, khôi phục vào DB tạm) |
| Điều kiện kích hoạt hướng khác | Kubernetes/nhiều VPS/HA: options §2.4 |
| Đảo ngược | Dễ |

### ADR-P10 — Nhật ký bất biến và log ứng dụng

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER CONFIRMED (D-048)**, gộp với ADR-P03 |
| Quyết định | **Append-only bằng quyền DB** (ứng dụng chỉ INSERT); sai thì **bút toán đảo**; ghi đồng bộ cùng giao dịch; đọc theo quyền. **Log ứng dụng** (JSON) tách khỏi nhật ký nghiệp vụ và **không chứa PII/mật khẩu** |
| Không làm bây giờ | Chuỗi băm (F-05) |

### ADR-P11 — CI/CD và cổng phát hành

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)**: GitHub Actions, image có phiên bản, duyệt triển khai thủ công, rollback; chi tiết **TASK-007** |
| Quyết định | **GitHub Actions**; kiểm tra tự động mỗi PR (lint, kiểm phụ thuộc module, test tích hợp, ma trận quyền, quét secrets/dependency); **required checks + review chéo** (**cưỡng chế bằng GitHub phụ thuộc gói tài khoản, chưa kiểm — nếu thiếu thì kiểm tra thủ công có ghi nhận hạn chế, chưa mua gói, giữ Private**); build **image có tag cố định**; **triển khai thủ công có phê duyệt**. GitHub **Private** (PREFERENCE Q-A9) |
| Trạng thái thực tế (19/10/2026) | Repo GitHub **Private** `TruongVyHao-22723701/smart-apartment` đã tạo, nhánh `main`; quét secrets/PII trước mỗi lần push là bắt buộc (F-24; `scripts/check.ps1`) |
| Cần kiểm | Hạn mức Actions miễn phí cho kho riêng tư (SOURCE CLAIM, chưa kiểm cách tính) |
| Giao TASK-007 | Thiết kế pipeline; **không** viết pipeline ở TASK-006 |
| Đảo ngược | Dễ |

### ADR-P12 — Phát hành, rollback, migration

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)**: image có phiên bản, rollback; chiến lược migration **TASK-007** |
| Quyết định | Image có tag cố định; **rollback = triển khai lại tag trước**; migration kiểu **mở rộng/co lại** để bản mã cũ chạy được trên DB đã migrate; **sao lưu trước migrate**; khôi phục từ sao lưu là đường cuối |
| Ràng buộc | Migration phá tương thích bị chặn ở review (F-19) |
| Đảo ngược | Dễ |

### ADR-P13 — Giới hạn tốc độ và chống lạm dụng

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER CONFIRMED (D-048)** |
| Quyết định | **MVP chỉ một API instance**; giới hạn API **trong tiến trình**; **khóa tài khoản khi đăng nhập sai phải lưu DB**. Kho đếm trừu tượng hóa; giới hạn ở proxy là SCALE-READY |
| Ràng buộc | Giới hạn trong tiến trình chỉ đúng với **một bản sao** (FACT: throttler mặc định lưu bộ nhớ; phân tán cần kho Redis) — **cấm chạy nhiều bản sao** khi chưa thêm kho dùng chung |
| Điều kiện kích hoạt Redis | Khi cần nhiều bản sao/chia sẻ trạng thái/rate limit phân tán (options §2.4.2) |
| Đảo ngược | Dễ |

### ADR-P14 — Observability

| Mục | Nội dung |
|---|---|
| Trạng thái | **USER SELECTION (B)** ngầm (CI/CD, vận hành); chi tiết **TASK-007**; mức thấp, đảo ngược được |
| Quyết định | **Log JSON** có mã tương quan, không PII; **`/health` và `/ready`**; `/metrics` là SCALE-READY; stack quan sát (Prometheus/Grafana/Loki) **DEFERRED**; nhật ký nghiệp vụ tách khỏi log ứng dụng |
| Đảo ngược | Dễ |

---

## 6. Trạng thái tổng hợp các ADR — **APPROVED tại Gate 2 (D-053)**

Mọi ADR trong bảng: **APPROVED (D-053)** ở phạm vi nêu ở cột Trạng thái (lịch sử xác nhận); chi tiết TASK-007 và phần PROPOSAL **không** nằm trong phê duyệt.

| ADR | Nhóm | Trạng thái (lịch sử) | Nguồn |
|---|---|---|---|
| P01 Modular monolith | HÀM Ý | USER SELECTION (B), DRAFT §5 | D-046, D-051 |
| P02 Stack | HÀM Ý + TASK-007 | USER SELECTION (B), DRAFT §5; ORM/queue/validation → TASK-007 | D-046, D-051 |
| P03 Lưu trữ | HÀM Ý + xác nhận | USER SELECTION + USER CONFIRMED | D-046, D-048 |
| P04 Xác thực & phân quyền | Duyệt riêng | USER CONFIRMED; MFA chưa duyệt | D-048 |
| P05 IoT | Duyệt riêng | USER CONFIRMED | D-048 |
| P06 AI Gateway | Duyệt riêng | USER CONFIRMED (§1) | D-049, D-050 |
| P07 Việc nền | HÀM Ý | USER SELECTION (B), DRAFT §5 | D-046, D-051 |
| P08 PWA | HÀM Ý | USER SELECTION (B), DRAFT §5 | D-046, D-051 |
| P09 Compose | HÀM Ý | USER SELECTION (B); RPO/RTO đã duyệt (D-098) | D-046, D-051 |
| P10 Nhật ký bất biến | Duyệt riêng | USER CONFIRMED | D-048 |
| P11 CI/CD | HÀM Ý + TASK-007 | USER SELECTION (B), DRAFT §5 | D-046, D-051 |
| P12 Phát hành/rollback | HÀM Ý + TASK-007 | USER SELECTION (B), DRAFT §5 | D-046, D-051 |
| P13 Giới hạn tốc độ | Duyệt riêng | USER CONFIRMED | D-048 |
| P14 Observability | TASK-007 | DRAFT §5; mức thấp | D-051 |
| P15 Kiểm soát AI | Duyệt riêng | USER CONFIRMED (§2) | D-049, D-050 |

**Giữ chưa duyệt (KHÔNG nằm trong phê duyệt D-053):** MFA/TOTP (change request SRS) · nhà cung cấp LLM · ngân sách LLM · Payload Approval Policy (ND-1) · mọi thay đổi yêu cầu ngoài SRS (gồm FR cho quyền/audit Kill Switch) · Web Push (chỉ ứng viên cần kiểm thử) · RPO/RTO (chỉ ứng viên).

**Điều kiện kích hoạt cho các mục DEFERRED/CONDITIONAL (Redis, Kafka, Kubernetes, Microservices, MQTT, native app, Python ML Worker):** theo options §2.4 và §1.6 của tài liệu này. **Không** thêm công nghệ nào vào MVP.

---

## 7. Checkpoint

- *Đã xong:* ADR-P06/P15 (§1–§2); các ADR còn lại P01…P05, P07…P14 soạn ở §5; **Gate 2 APPROVED (D-053)**; AR-08 vẽ lại; kiểm tra nhất quán (§3); tổng hợp trạng thái (§6).
- *Quyết định:* D-046 (chọn B), D-048 (xác nhận ADR), D-049 (Hybrid AI), D-050 (quyền Kill Switch), D-051 (xác nhận HÀM Ý), D-052 (cho phép soạn), **D-053 (APPROVED Gate 2)**.
- *Mở:* §4; xác nhận PREFERENCE Q-A2…Q-A10; change request SRS (MFA, Kill Switch); `research/orginal` có đưa vào repo hay không (commit đầu và repo Private đã xong; không chặn Gate 2).
- *Chờ:* lệnh bắt đầu TASK-007 từ người dùng. Việc còn mở không chặn Gate 2: PREFERENCE Q-A2…Q-A10, change request SRS (MFA, Kill Switch), `research/orginal` và commit đầu, Payload Approval Policy, nhà cung cấp/ngân sách LLM. **TASK-007 chưa bắt đầu.**
