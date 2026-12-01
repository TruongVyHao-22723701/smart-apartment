# Business Domain & System Boundary — v0.1 (TASK-002)

**Trạng thái:** DRAFT — NOT APPROVED · **TASK-002 chốt ở v0.1 (18/10/2026)** · **Ngày:** 18/10/2026 · **Đề tài:** Hệ thống thông tin quản lý chung cư thông minh
**Rev.2 (18/10/2026):** theo 3 trả lời đầu — (1) **thêm đăng ký xe/thẻ** (V1); (2) A3 theo đề xuất của tôi; (3) **BQT có luồng duyệt** (luồng cụ thể OPEN).
**Rev.8 (18/10/2026):** người dùng **chấp nhận §14** làm mặc định làm việc và nêu bối cảnh: BQL **chỉ trả lời khảo sát** (không phỏng vấn thêm được), hiện làm việc bằng công cụ văn phòng; mục tiêu đề tài là tối ưu bằng phần mềm và tối ưu quy trình. Thêm BA-16, §15.
**Rev.6 (18/10/2026):** H1 = **2 tòa**; các câu khác giữ mặc định; thêm danh mục tiện ích mẫu (§5.6, PROPOSAL); ghi chú SOURCE CLAIM mới về tiền điện ở BA-02.
**Rev.5 (18/10/2026):** người dùng **đính chính H3**: đặt tiện ích **có** trong phạm vi cho tiện ích thuộc chung cư và do chung cư quản lý (U1); tiện ích bên ngoài vẫn ngoài. Đã sửa BA-10, §5.5, §6, §7 (P-16), §9, §10.2, §11. Proposal §3.2 đã thêm U1 và V1 (xem decision-log D-017, D-025).
**Rev.4 (18/10/2026):** người dùng chấp nhận mặc định cho H1–H9 (§11.1) và chọn kiểm tra Mermaid bằng trình duyệt tích hợp, không cài plugin. Các thay đổi nằm ở §1 (BA-10…BA-15), §9, §10.2, §11.1, §12, §13.3.
**Rev.3 (18/10/2026):** người dùng chấp nhận cả 3 mặc định ở §11.1 cũ (thẻ = thẻ xe + thẻ cư dân ở mức bản ghi; BQT duyệt L3/L5/L7 nối tiếp; A3 theo mặc định, có thể tham khảo dữ liệu công khai → §13) và **bỏ giới hạn ≤ 3 câu hỏi**. Các thay đổi nằm ở §1, §2.4, §3, §5.3, §5.5, §11, §12, §13.
**Phạm vi tài liệu:** phân tích nghiệp vụ và ranh giới. **Không phải** BRD/SRS/ERD/API, không chọn stack, kiến trúc hay module chốt, không có backlog triển khai.

**Nhãn:** `VERIFIED FACT` (tôi đã đọc trực tiếp và nội dung đúng như nêu) · `SOURCE CLAIM` (lời khảo sát, quy trình, báo cáo AI, tài liệu vendor — chưa xác minh) · `ASSUMPTION` · `PROPOSAL` · `APPROVED` (chỉ các D-xxx trong [decision-log](../../research/decision-log.md) có nhãn APPROVED).

> **Lưu ý về nhãn "FACT" trong handoff:** handoff dùng "FACT (có trong khảo sát/quy trình)". Theo [CLAUDE.md](../../CLAUDE.md) và [02 §1](../../research/gptwork-synthesis/02-discovery-synthesis.md), khảo sát S01 và quy trình S02 chưa được xác nhận là quy trình hiện hành, nên tài liệu này gọi chúng là **SOURCE CLAIM**; `VERIFIED FACT` chỉ dùng cho việc "nguồn có ghi X".

---

## 0. Kiểm tra blocker trước khi làm

| Kiểm tra | Kết quả |
|---|---|
| Discovery (TASK-001) hoàn tất, có synthesis + gaps | VERIFIED FACT: đã có [02](../../research/gptwork-synthesis/02-discovery-synthesis.md), [03](../../research/gptwork-synthesis/03-gaps-and-decisions.md), proposal v1, decision-log D-001…D-014 |
| Phạm vi đã duyệt đủ để vẽ boundary | Có: D-009 (L1–L9), D-010 (Q1–Q3), D-011 (A1–A3; A4 sau), D-012 (IoT mô phỏng), D-013 |
| Blocker nghiêm trọng | **Không có.** Các mục còn mở (D-003 số tòa, DEC04, Q05, Q08–Q10, C03) xử lý bằng ASSUMPTION có nhãn ở §9–§10, không chặn việc vẽ boundary |
| Ghi chú Scribd (handoff §7) | Chỉ đọc một phần; dùng làm ngữ cảnh SOURCE CLAIM yếu. Thông tin cá nhân trong tài liệu đó **không** được chép vào repo |

---

## 1. Giả định nền của tài liệu (ASSUMPTION — chưa phải quyết định)

| ID | Giả định | Căn cứ / ràng buộc |
|---|---|---|
| BA-01 | Một dự án, một BQL dùng chung, vẽ theo mô hình **multi-tòa**; **demo 2 tòa** (người dùng xác nhận H1, rev.6) | USER DECISION (D-023); prototype vẫn là mặc định; D-003/DEC01 coi như đã trả lời về số tòa |
| BA-02 | Tiền điện sinh hoạt do cư dân trả EVN; BQL không thu. Điện công cộng vẫn là chi phí BQL | D-014 (giả định làm việc, cần xác nhận với B1). **Rev.6, SOURCE CLAIM (tóm tắt web do người dùng dán, trích từ các trang bất động sản thương mại, chưa xác minh):** điện căn hộ trả EVN **hoặc** qua đơn vị vận hành nếu chung cư ký hợp đồng tổng và thu lại theo giá bậc thang; điện thang máy/hành lang/bơm nằm trong phí quản lý tính theo diện tích thông thủy. Củng cố C03: không loại trừ trường hợp BQL thu hộ — vẫn dùng BA-02 làm giả định, thêm điều kiện "hợp đồng tổng" vào câu hỏi C03 |
| BA-03 | Dữ liệu cư dân là **PII**; chưa chọn luật áp dụng | A09: Gemini nêu NĐ 13/2023, ChatGPT nêu Luật 91/2025 — chưa đối chiếu |
| BA-04 | Hệ thống **không** thay thế đăng ký cư trú nhà nước và không giả định có API cơ quan nhà nước | Handoff §5; proposal §4.2 (Luật Cư trú — SOURCE CLAIM) |
| BA-05 | Thanh toán là dịch vụ bên ngoài; hệ thống không xử lý thẻ, không làm trung gian thanh toán; demo dùng ghi nhận thu thủ công + adapter mô phỏng | Handoff §5; proposal §3.2E |
| BA-06 | IoT chỉ giả lập; thiết bị thật nằm ngoài boundary | D-012 |
| BA-07 | Không hệ thống ngoài nào (CCTV, access control, BMS, ngân hàng, kênh nhắn tin) được giả định có sẵn API/thiết bị/hợp đồng | [02 §4](../../research/gptwork-synthesis/02-discovery-synthesis.md), A03 |
| BA-08 | Đăng ký xe/thẻ (V1) là **bản ghi nghiệp vụ**: "thẻ" = thẻ xe + thẻ cư dân, trạng thái cấp/khóa/mất; **không** đọc/ghi thẻ vật lý, **không** ANPR/camera, **không** barrier. Biển số là PII | USER DECISION 18/10/2026 (thêm vào phạm vi; chấp nhận mặc định ở rev.3) |
| BA-09 | BQT là actor có tài khoản với **bước duyệt cấu hình được (bật/tắt từng luồng)** ở L3 (biểu phí/phát hành phí), L5 (điều chỉnh sau phát hành), L7 (kế hoạch bảo trì), **nối tiếp sau BQL**; tách quyền với BQL. Quỹ bảo trì/biểu quyết/HNNCC ngoài hệ thống cho đến khi người dùng nói khác | USER DECISION 18/10/2026 (chấp nhận mặc định ở rev.3). Thẩm quyền thật của BQT vẫn cần đối chiếu Q10 |
| BA-10 | **Đặt tiện ích (U1) có trong phạm vi** cho tiện ích **thuộc chung cư và do chung cư quản lý**; tiện ích/dịch vụ của **bên ngoài** (nhà cung cấp, marketplace, OTA…) **ngoài** phạm vi (H3, đính chính rev.5) | USER DECISION 18/10/2026 — **thay** mặc định "ngoài" ở rev.4 |
| BA-11 | Bảo vệ có tài khoản và dùng hệ thống ở chốt trong demo (H4) | USER DECISION (mặc định); thực tế vận hành còn chờ Q08 |
| BA-12 | QR khách (Q2) kiểm soát chiều **vào** có số lượt; chiều **ra** chỉ ghi nhận, không khóa (H5) | USER DECISION (mặc định); thực tế còn chờ Q08 |
| BA-13 | Nhà thầu/đội thi công CĐT **không có tài khoản**; BQL cập nhật hộ (H6) | USER DECISION (mặc định) |
| BA-14 | Không gửi PII cư dân ra dịch vụ AI bên ngoài; ẩn danh nếu cần. Chưa chọn mô hình/hosting (H7) | USER DECISION (mặc định) — ràng buộc an toàn; luật áp dụng vẫn OPEN (A09) |
| BA-15 | Chưa có dữ liệu thật (biểu phí mẫu, thông báo phí mẫu, ảnh đồng hồ): dùng dữ liệu tổng hợp gắn nhãn; A4 để sau (H8). Nhóm/thời gian chưa biết → không cắt phạm vi (H2). Số tòa: 2 trong cấu hình, demo 1–2, prototype (H1) | USER DECISION (mặc định); H1 vẫn chờ chốt cuối ở DEC01 |
| BA-16 | BQL chỉ trả lời khảo sát, không còn kênh xác minh; BQL hiện dùng công cụ văn phòng (Excel/Sheets, giấy, điện thoại/tin nhắn). Mọi mục "cần BQL xác nhận" (Q05, Q08, Q10, C03) **không thể kiểm chứng thêm** → giữ ASSUMPTION và ghi vào phần hạn chế của luận văn | USER STATEMENT 18/10/2026; công cụ văn phòng khớp [S01] A5/B3/B10a, [S02] (SOURCE CLAIM) |

---

## 2. Glossary

Định nghĩa là **định nghĩa làm việc** cho tài liệu này. Thuật ngữ pháp lý chưa đối chiếu văn bản gốc (nhãn SOURCE CLAIM/ASSUMPTION).

### 2.1. Không gian và con người

| Thuật ngữ (VI) | English | Định nghĩa làm việc | Nhãn · Nguồn |
|---|---|---|---|
| Dự án / khu chung cư | Project / Complex | Đơn vị vận hành của một BQL; có thể gồm nhiều tòa | PROPOSAL · proposal §3.1 |
| Tòa → Tầng → Căn hộ | Building → Floor → Unit | Phân cấp không gian; căn hộ là đối tượng gắn phí, chỉ số, cư dân | PROPOSAL · proposal L1 |
| Cá nhân | Person | Con người thật, tồn tại độc lập với căn hộ và tài khoản | PROPOSAL · [S03] L55–61 |
| Quan hệ cư trú | Residency relationship | Liên kết có thời hạn giữa cá nhân và căn hộ (chủ / thuê / ở cùng), có ngày bắt đầu–kết thúc, giữ lịch sử | SOURCE CLAIM · [S01] A3b; [S08] §2.3 |
| Tài khoản ứng dụng | App account | Danh tính đăng nhập; **tách** khỏi cá nhân và khỏi quan hệ cư trú. Quyền theo quan hệ đang hiệu lực | PROPOSAL · [S03] L55–61; C02 |
| Chủ sở hữu | Owner | Người có quyền sở hữu căn hộ theo hồ sơ; chưa rõ cách xác minh, đồng sở hữu | SOURCE CLAIM · [S01] A1–A3 |
| Người thuê | Tenant | Người ở theo thỏa thuận thuê; quyền chấm dứt khi nào là OPEN (Q05) | SOURCE CLAIM · [S01] A2 |
| Thành viên / người ở cùng | Household member | Người ở cùng, do chủ hộ đăng ký, BQL/BQT xét duyệt | SOURCE CLAIM · [S08] §2.3–2.4 |
| Khách, shipper, đội chuyển đồ, đội thi công | Visitor / Courier / Mover / Contractor crew | Người không cư trú, vào theo QR có thời hạn do cư dân hoặc BQL đăng ký | PROPOSAL · proposal Q2; [S10] UC-03 |

### 2.2. Tổ chức

| Thuật ngữ | English | Định nghĩa làm việc | Nhãn · Nguồn |
|---|---|---|---|
| BQT — Ban quản trị | Residents' board / Owners' committee | Đại diện chủ sở hữu, **giám sát** và phê duyệt (kế hoạch, quỹ). Không phải người vận hành | SOURCE CLAIM · [S04] §6.1; [S06]. Cần đối chiếu Luật Nhà ở |
| BQL — Ban quản lý | Building / Property management unit | Bộ phận **vận hành** hằng ngày (thu phí, kỹ thuật, bảo vệ, CSKH). Có thể thuộc đơn vị vận hành | SOURCE CLAIM · [S02] L9–18 |
| Đơn vị vận hành | Operating company | Công ty dịch vụ do BQT ký hợp đồng quản lý tài chính, cư dân, bảo vệ; BQT phê duyệt kế hoạch | SOURCE CLAIM yếu · handoff §7 (Scribd, đọc 1/71 trang; chưa đối chiếu) |
| CĐT — Chủ đầu tư | Developer | Bên bàn giao, bảo hành phần chung; thẩm quyền so với BQT chưa phân định | SOURCE CLAIM · [S01] gộp "BQT/CĐT"; [S02] L93–113 |
| Hội nghị nhà chung cư | Residents' assembly | Cơ quan quyết định của chủ sở hữu (bầu BQT…); biểu quyết trực tuyến **ngoài phạm vi** | SOURCE CLAIM · [S06] §Hội nghị; C08 |
| Ban kiểm soát | Supervisory board | Bên kiểm tra tài chính/quản trị nêu trong pháp lý | SOURCE CLAIM · [S04] §6.1 |

### 2.3. Tài sản, phí, tài chính

| Thuật ngữ | English | Định nghĩa làm việc | Nhãn · Nguồn |
|---|---|---|---|
| Phần sở hữu chung / riêng | Common / private parts | Phần chung (thang máy, bơm, hành lang…) do BQL bảo trì; phần riêng do chủ căn hộ. Ranh giới chi phí theo ca là OPEN | SOURCE CLAIM · [S05] §2.2; R09 |
| Diện tích thông thủy | Net internal area | Diện tích sử dụng bên trong tường; ≠ diện tích tim tường. Khảo sát chỉ ghi "theo diện tích" | ASSUMPTION (định nghĩa chung); SOURCE CLAIM Gemini · proposal §4.2; [S01] B2a |
| Phí quản lý | Management fee | Khoản thu vận hành theo diện tích | SOURCE CLAIM · [S01] B1–B2 |
| Quỹ bảo trì 2% | Maintenance fund | Quỹ riêng theo pháp lý; có nằm trong hệ thống hay không là OPEN (Q10) | SOURCE CLAIM · proposal §4.2; C07 |
| Kỳ phí | Billing period | Chu kỳ lập thông báo phí; ngày chốt chưa rõ | SOURCE CLAIM · [S01] B1–B5 |
| Chỉ số / đồng hồ tổng, nhánh | Meter reading / master & sub meter | Số đọc đồng hồ; tiêu thụ = kỳ này − kỳ trước; phân biệt đồng hồ tổng và căn hộ | SOURCE CLAIM · [S10]; [S11] |
| Thông báo phí | Fee notice | Văn bản thông báo khoản phải đóng. **≠** hóa đơn thuế, **≠** biên lai, **≠** giao dịch tiền, **≠** công nợ | SOURCE CLAIM · [S03] L146/L256; [S10] §2.2 |
| Giao dịch thu / phiếu thu | Payment / receipt | Ghi nhận tiền đã nhận (thủ công, có chứng từ) | PROPOSAL · L5 |
| Công nợ / gạch nợ | Receivable / allocation | Số còn phải thu; gạch nợ từng phần theo khoản | SOURCE CLAIM · [S07] L18; C04 |
| Điều chỉnh / đảo | Adjustment / reversal | Sửa giao dịch đã ghi bằng bút toán mới có lý do, **không xóa** | PROPOSAL · proposal L5, §5.3 |
| Hóa đơn thuế | Tax invoice | Chứng từ thuế; **ngoài phạm vi** | proposal §3.2E |

### 2.4. Vận hành, QR, AI

| Thuật ngữ | English | Định nghĩa làm việc | Nhãn · Nguồn |
|---|---|---|---|
| Phản ánh / ticket | Ticket / service request | Yêu cầu hoặc sự cố cư dân báo; tiếp nhận → phân loại → phân công → cập nhật → đóng → mở lại | PROPOSAL · proposal L6; [S02] L315–337 |
| Phiếu Yêu Cầu Sửa Chữa | Repair request form | Biểu mẫu giấy trong quy trình BQL | SOURCE CLAIM · [S02] L315–337 |
| Work order | Work order (lệnh công việc) | Việc giao cho một người/đội thực hiện (từ ticket hoặc từ lịch bảo trì), có ảnh nghiệm thu | PROPOSAL · proposal L6–L7 |
| Điều phối viên | Dispatcher | Người quyết định cuối về phân loại/phân công; AI chỉ gợi ý | PROPOSAL · proposal A1 (chức danh thực tế chưa rõ) |
| Thẻ xe / thẻ cư dân (V1) | Vehicle card / resident card | Bản ghi thẻ gắn xe hoặc cư dân với trạng thái cấp/khóa/mất. **Không** là thiết bị hay quyền mở barrier/thang máy | USER DECISION · rev.3 |
| Tài sản / thiết bị chung | Common asset | Thiết bị phần chung có danh mục và lịch bảo trì | PROPOSAL · L7 |
| Bảo trì định kỳ / checklist | Preventive maintenance / checklist | Công việc theo lịch có danh mục kiểm tra | SOURCE CLAIM · [S02] L141–175 |
| Checkpoint QR | Equipment QR checkpoint | QR dán tại thiết bị, quét để mở **đúng checklist đúng thiết bị** đang được giao. Không chứng minh có mặt | PROPOSAL · proposal Q1 |
| QR khách (ra/vào) | Visitor/access QR pass | Mã ngẫu nhiên, có thời hạn, số lượt, phạm vi cổng, thu hồi được; tra cứu phía máy chủ. "Ra" và "vào" có tính riêng từng chiều hay không là OPEN | PROPOSAL · proposal Q2 |
| Chốt bảo vệ | Security post | Điểm bảo vệ quét và xác nhận; trong đồ án là giả lập bằng trình duyệt/điện thoại | PROPOSAL · proposal Q3 |
| PII | Personally identifiable information | Dữ liệu cá nhân của cư dân/khách (tên, căn hộ, SĐT, ảnh, biển số…) | BA-03 |
| Bên giữ bản chính | System of record (SoR) | Hệ thống nào là nguồn đúng cho một loại dữ liệu | [03] DEC04 |
| Giao diện chuẩn (adapter) | Integration adapter | Lớp tách hệ thống ngoài khỏi nghiệp vụ; **ý định thiết kế**, không phải quyết định kiến trúc | PROPOSAL · proposal §3.2D |
| Nguồn dữ liệu chỉ số | Reading source | `nhập tay` · `OCR` · `giả lập` · `thiết bị` | PROPOSAL · proposal §3.2D |
| Giả lập / mô phỏng | Simulation | Dữ liệu hoặc thiết bị do chương trình sinh, không chứng minh mạng/cảm biến thật | [S15] §2 |
| Human-in-the-loop | — | AI/QR chỉ gợi ý hoặc mở điều kiện; người xác nhận mọi thao tác ảnh hưởng tiền, quyền vào ra, chỉ số | proposal §5.4 |
| RAG / OCR / bất thường thống kê | RAG / OCR / statistical anomaly | Hỏi đáp có trích dẫn từ tài liệu đã duyệt / đọc số đồng hồ từ ảnh / cảnh báo "cần kiểm tra" | proposal A2/A4/A3 |

---

## 3. Actor catalogue

Mọi actor: **không mặc định có quyền**. Quyền cụ thể chỉ được xác định ở L2 (vai trò × phạm vi tòa/căn × quan hệ hiệu lực) sau khi có ma trận được duyệt (DEC03). Bảng này **không phải** ma trận RBAC.

Cột "Nhãn": `SC` = SOURCE CLAIM (có trong khảo sát/quy trình/báo cáo, chưa xác minh hiện hành) · `PR` = PROPOSAL.

### 3.1. Người dùng của hệ thống (có thể có tài khoản)

| # | Actor | Trách nhiệm theo nguồn | Tương tác với hệ thống (đề xuất) | Điểm chưa rõ | Nhãn · Nguồn |
|---|---|---|---|---|---|
| A-01 | Chủ sở hữu | Khai báo, thanh toán phí, gửi phản ánh, đăng ký thành viên/QR khách | Xem phí–công nợ của căn mình, gửi/theo dõi phản ánh, nhận thông báo, tạo QR khách, hỏi đáp FAQ | Cách xác minh; đồng sở hữu; nhiều căn | SC · [S01] A1–A3; PR · [S03] |
| A-02 | Người thuê | Như trên trong thời hạn thuê | Tương tự A-01 theo quan hệ đang hiệu lực; quyền xem phí/lịch sử khi mới/cũ chuyển đi: OPEN | Quyền kết thúc khi nào (Q05, C02) | SC · [S01] A2–A4d |
| A-03 | Thành viên / người ở cùng | Được chủ hộ đăng ký | Phạm vi hẹp hơn chủ/thuê (chưa xác định) | Quyền cụ thể | SC · [S08] §2.3–2.4 |
| A-04 | Trưởng/phó BQL | Điều hành, giám sát, kiểm tra/duyệt phí | Duyệt phát hành, xem báo cáo, duyệt điều chỉnh | Người duyệt cuối, duyệt nối tiếp hay thay thế | SC · [S02] L24–63; [S01] B5b–c |
| A-05 | Hành chính / CSKH / lễ tân | Tạo/xác nhận/cập nhật hồ sơ cư dân; tiếp nhận–phân luồng yêu cầu | Quản lý hồ sơ L1, tiếp nhận ticket L6, phát thông báo L8 | Có cùng chức danh/quyền không | SC · [S01] A4a–c; [S04] §1.2 |
| A-06 | Kế toán | Lập phí, thu–chi | Cấu hình phí, lập thông báo phí, ghi thu, công nợ | Không mặc định kế toán = thủ quỹ | SC · [S02] L65–78; [S01] B4a, B5 |
| A-07 | Thủ quỹ | Thu tiền | Ghi nhận thu | Quyền duyệt tách khỏi kế toán | SC · [S02] L65–78 |
| A-08 | Kỹ thuật / bảo trì | Ghi/kiểm tra chỉ số, bảo trì, xử lý sự cố, giám sát nhà thầu | Ghi chỉ số + ảnh, nhận work order, quét QR checkpoint, nghiệm thu | | SC · [S01] B4a–b; [S02] L129–199 |
| A-09 | Bảo vệ | Trực chốt, ra–vào, khẩn cấp | Quét QR khách và xác nhận tại chốt (giả lập Q3) | Nguồn nói **chưa xác nhận ai cần tài khoản trực tiếp** (Q08) | SC · [S02] L9–18; [02 §2]; PR · proposal Q3 |
| A-10 | Điều phối viên phản ánh | Quyết định phân loại/ưu tiên/phân công khi AI gợi ý | Xác nhận hoặc sửa gợi ý A1 | Là chức danh nào trong BQL | PR · proposal A1 |
| A-11 | Nhân viên vệ sinh/cảnh quan | Công việc theo phân công, tần suất | Chưa rõ có tài khoản không | Có cần tài khoản (có thể chỉ BQL ghi hộ) | SC · [S02] L155–157, L315–393 |
| A-12 | Quản trị hệ thống | Cấu hình, tài khoản, danh mục | Quản trị cấu hình phí/danh mục/nội dung FAQ | Vị trí vận hành trong BQL | PR · [S03] L100–112; [S07] L27–41 |
| A-13 | BQT (giám sát) | Giám sát, phê duyệt kế hoạch/quỹ | **Có tài khoản; xem báo cáo + thực hiện bước duyệt** ở các luồng được chọn (đã chấp nhận mặc định rev.3: biểu phí/phát hành phí L3, điều chỉnh sau phát hành L5, kế hoạch bảo trì L7; nối tiếp sau BQL; bật/tắt từng luồng). Quyền tách khỏi BQL; không tự động có quyền sửa dữ liệu vận hành | Thẩm quyền thật của BQT với từng luồng (Q10); BQT có quyền xem PII đến mức nào | USER DECISION (hướng); SC · [S01] B5b–c gộp BQT/CĐT; handoff §7 |

### 3.2. Bên liên quan không (mặc định) có tài khoản

| # | Actor | Vai trò nghiệp vụ | Tương tác | Nhãn · Nguồn |
|---|---|---|---|---|
| X-01 | Khách, shipper, đội chuyển đồ/thi công | Vào khu theo QR có thời hạn | Chỉ **cầm QR** do cư dân/BQL tạo; không đăng nhập | PR · proposal Q2 |
| X-02 | Chủ đầu tư (CĐT) | Bàn giao, bảo hành phần chung; được BQL báo cáo/xin duyệt | Ngoài hệ thống; trao đổi thủ công. Phần bảo hành chuyển đội thi công CĐT | SC · [S02] L93–113, L315–337 |
| X-03 | Đơn vị vận hành (công ty dịch vụ) | Được BQT ký hợp đồng quản lý | Có thể chính là chủ thể của BQL; quan hệ công ty–BQL là OPEN | SC yếu · handoff §7; [S23] tr.6–8 |
| X-04 | Nhà thầu bảo trì / thi công | Thực hiện và bàn giao kết quả | Nhận việc qua BQL; có tài khoản hay không: OPEN | SC · [S02] L155–157; [S10] §2.3 |
| X-05 | Hội nghị nhà chung cư / Ban kiểm soát | Quyết định, kiểm soát | Ngoài hệ thống; chỉ nhận báo cáo qua BQT/BQL | SC · [S04] §6.1; [S06] |
| X-06 | Cơ quan nhà nước (cư trú, PCCC…) | Đăng ký cư trú, kiểm tra | Hoàn toàn ngoài; không giả định API | SC · [S06] L11–40; BA-04 |
| X-07 | EVN, cấp nước | Cung cấp điện/nước; chỉ số tổng | Ngoài; chỉ số nước tổng có thể nhập tay | SC · [S02]; [S01] B3 |

### 3.3. Phân biệt BQT và BQL (đặt cạnh nhau)

| | BQT | BQL |
|---|---|---|
| Bản chất | Đại diện chủ sở hữu | Bộ máy vận hành |
| Việc chính | Giám sát, phê duyệt, quỹ | Thu phí, kỹ thuật, bảo vệ, CSKH |
| Với hệ thống | USER DECISION: có luồng duyệt; PROPOSAL: xem báo cáo + bước duyệt cấu hình được, tách quyền | PROPOSAL: người dùng chính |
| Nguyên tắc | Không dùng chung quyền với BQL | proposal §5.2 |
| Rủi ro nguồn | S01 gộp "BQT/CĐT"; chưa phân định thẩm quyền | Mô hình đơn vị vận hành (X-03) chưa xác nhận |

---

## 4. Context diagram (Mermaid)

Nét đứt / nền xám = **TBD hoặc chỉ giả lập**; chưa có bằng chứng API/hợp đồng/thiết bị (BA-07).

```mermaid
flowchart LR
  subgraph RES["Cư dân"]
    OWN["Chủ sở hữu"]
    TEN["Người thuê"]
    MEM["Thành viên"]
  end
  subgraph BQL["BQL — vận hành"]
    MGR["Trưởng/phó BQL"]
    ADM["Hành chính/CSKH"]
    ACC["Kế toán / Thủ quỹ"]
    TECH["Kỹ thuật"]
    SEC["Bảo vệ"]
    DSP["Điều phối viên"]
    SYSADM["Quản trị hệ thống"]
  end
  BQT["BQT — giám sát + duyệt<br/>(luồng duyệt: OPEN)"]
  VIS["Khách / shipper /<br/>chuyển đồ / thi công<br/>(cầm QR)"]

  SYS["HỆ THỐNG ĐỀ TÀI<br/>Quản lý chung cư thông minh<br/>L1–L9 · Q1–Q3 · V1 xe/thẻ · U1 tiện ích<br/>A1–A3 · A4 sau · IoT chỉ giả lập"]

  PAY["Ngân hàng / cổng thanh toán<br/>(TBD, adapter mô phỏng)"]
  MSG["Email · SMS · Zalo · push<br/>(TBD)"]
  ACCSW["Kế toán/Excel hiện có<br/>(TBD, bên giữ bản chính?)"]
  UTIL["EVN · cấp nước<br/>(ngoài, thủ công)"]
  DEV["Thiết bị IoT thật<br/>(NGOÀI phạm vi)"]
  SIM["Bộ mô phỏng IoT<br/>(trong đồ án)"]
  CCTV["CCTV/VMS · Barrier · Access Control · BMS<br/>(NGOÀI phạm vi)"]
  CDT["CĐT · nhà thầu<br/>(ngoài, thủ công)"]
  GOV["Cơ quan nhà nước<br/>(ngoài, không API)"]
  AIS["Dịch vụ/mô hình AI, OCR<br/>(TBD — thuộc quyết định kiến trúc)"]

  OWN & TEN & MEM -->|"phản ánh, tạo QR, xem phí, hỏi đáp"| SYS
  SYS -->|"thông báo phí, thông báo, trạng thái"| OWN & TEN & MEM
  MGR & ADM & ACC & TECH & SEC & DSP & SYSADM <-->|"nghiệp vụ theo quyền"| SYS
  SYS <-->|"báo cáo · yêu cầu duyệt / kết quả duyệt"| BQT
  VIS -. "xuất trình QR tại chốt" .-> SEC
  SEC -->|"quét + xác nhận (giả lập)"| SYS

  SYS <-. "TBD: thu / sao kê" .-> PAY
  SYS -. "TBD: gửi thông báo" .-> MSG
  SYS <-. "TBD: xuất/nhập file?" .-> ACCSW
  UTIL -. "chỉ số nước tổng, hóa đơn: nhập tay" .-> TECH
  SIM -->|"sự kiện giả lập (nguồn=giả lập)"| SYS
  DEV -. "ngoài boundary" .-> SIM
  SYS <-. "TBD: gợi ý/đọc ảnh" .-> AIS
  CDT -. "trao đổi ngoài hệ thống" .- MGR
  GOV -. "không tích hợp" .- ADM
  CCTV -. "ngoài; Q3 chỉ giả lập" .- SEC

  classDef tbd stroke-dasharray: 5 5,fill:#f3f3f3,color:#333;
  classDef out stroke-dasharray: 2 4,fill:#fff0f0,color:#333;
  classDef sys fill:#e8f1ff,stroke:#1a56db,stroke-width:2px;
  class PAY,MSG,ACCSW,AIS tbd;
  class DEV,CCTV,GOV out;
  class SYS sys;
```

Ghi chú sơ đồ: (1) BQT tách khỏi BQL vì quyền khác nhau (proposal §5.2); (2) khách không đăng nhập, chỉ cầm QR; (3) số tòa không xuất hiện trong sơ đồ — phạm vi tòa/căn nằm trong dữ liệu (BA-01).

---

## 5. Bảng ranh giới trong/ngoài

Phân loại: **Trong** = hệ thống đề tài tự xây · **Tích hợp** = trao đổi dữ liệu với bên ngoài (qua file/thủ công/adapter mô phỏng, không giả định API) · **Ngoài** = ngoài phạm vi.
Cột "Cơ sở" = quyết định/đề xuất đã phê duyệt hoặc PROPOSAL.

### 5.1. Lõi nghiệp vụ L1–L9 (D-009 APPROVED — không cắt)

| ID | Khả năng | Trong hệ thống | Tích hợp (TBD) | Ngoài | Mục mở |
|---|---|---|---|---|---|
| L1 | Dự án–tòa–tầng–căn hộ; cư dân; quan hệ chủ/thuê/thành viên có thời hạn | Hồ sơ, quan hệ cư trú, lịch sử, ghi nhận kết thúc hiệu lực | Nhập dữ liệu bàn giao/Excel (E-03) | Đăng ký cư trú nhà nước; xác minh pháp lý chủ/thuê (BQL làm ngoài) | Q05, C01–C02, DEC04 |
| L2 | Phân quyền vai trò × tòa/căn × quan hệ hiệu lực | Toàn bộ | — | — | DEC03 (ma trận chưa duyệt) |
| L3 | Cấu hình loại phí/công thức; phát hành thông báo phí theo kỳ | Cấu hình, tính, duyệt, phát hành | Kênh gửi (E-02); biểu phí nhập từ Excel | Hóa đơn thuế; **tiền điện sinh hoạt** (BA-02) | C03, V1 (nguồn dữ liệu xe), Q03 |
| L4 | Ghi chỉ số nước (tay + ảnh); chặn số giảm | Ghi, lưu ảnh, tính tiêu thụ, ngoại lệ có người duyệt | Chỉ số tổng từ cấp nước: nhập tay | Đồng hồ vật lý, IoT thật | C11 (thay/quay vòng đồng hồ) |
| L5 | Ghi nhận thu thủ công có chứng từ; công nợ; gạch nợ; điều chỉnh có lưu vết | Ghi thu, công nợ, gạch nợ, điều chỉnh/đảo | Ngân hàng/cổng thanh toán: adapter **mô phỏng**; sao kê: nhập file thủ công | Xử lý thẻ, trung gian thanh toán, kế toán thuế, thanh toán thật | C04–C06, Q04, DEC02 |
| L6 | Phản ánh/sửa chữa: tiếp nhận → đóng/mở lại | Toàn bộ vòng đời ticket + work order | Nhà thầu/CĐT nhận việc ngoài hệ thống (X-02, X-04) | Thi công sửa chữa; xử lý chi phí/bảo hành | Q06, R09, N-05 |
| L7 | Bảo trì tài sản chung: danh mục, lịch, work order, ảnh nghiệm thu | Danh mục, lịch, công việc | Hồ sơ nhà cung cấp thiết bị: nhập tay | BMS/SCADA, dự báo bảo trì | Q07 |
| L8 | Thông báo theo phạm vi; bảng tin; ghi nhận người nhận | Soạn, nhắm phạm vi (tòa/căn), lưu trạng thái gửi/đọc | Kênh email/SMS/Zalo/push (E-02) | Công khai tài chính/biểu quyết có giá trị pháp lý | Q09 |
| L9 | Nhật ký thao tác bất biến; báo cáo cơ bản | Toàn bộ | Xuất file báo cáo (nếu cần) | Báo cáo thuế, kế toán thống kê | Q09 (retention) |

### 5.2. Lớp QR

| ID | Khả năng | Trong | Tích hợp | Ngoài | Mục mở |
|---|---|---|---|---|---|
| Q1 | QR checkpoint thiết bị | Sinh/quản lý mã, kiểm tra người quét–giao việc–thiết bị–ca (phía máy chủ), mở checklist | — | In/dán nhãn QR vật lý; camera; chứng minh có mặt | Q07 |
| Q2 | QR khách/shipper/thi công/chuyển đồ | Sinh mã có thời hạn–lượt–cổng, thu hồi, nhật ký | — | Quy trình phê duyệt chuyển đồ/thi công tại tòa (BQL) | Q08, N-03 |
| Q3 | Bảo vệ quét & xác nhận tại chốt | Màn hình bảo vệ (giả lập trên trình duyệt/điện thoại), ghi lượt | — | Barrier, khóa, thang máy, thẻ thật; Access Control (E-07) | Q08, N-04 |

### 5.3. Lớp AI

| ID | Khả năng | Trong | Tích hợp | Ngoài | Mục mở |
|---|---|---|---|---|---|
| A1 | Gợi ý phân loại/ưu tiên phản ánh | Quy tắc baseline + gợi ý; luồng khẩn cấp riêng, không chờ mô hình | Dịch vụ/mô hình (E-09, TBD) | Tự động hóa điều phối hoàn toàn | N-06 |
| A2 | Hỏi đáp nội quy/FAQ có trích dẫn (RAG) | Kho tài liệu **đã duyệt, có hiệu lực**, kiểm tra quyền, từ chối khi thiếu căn cứ | E-09 (TBD) | Tư vấn pháp lý; tài liệu chưa duyệt | Chủ sở hữu nội dung (Q06/Q07), N-06 |
| A3 | Phát hiện bất thường (thống kê) — **mặc định đã được người dùng chấp nhận (rev.3)** | Dữ liệu: **chỉ số nước** (đã có ở L4). Hai lớp: (a) quy tắc cứng — số giảm, bằng 0 kéo dài, nhảy vượt ngưỡng cấu hình; (b) thống kê trên chuỗi theo căn (trung bình trượt/z-score, bỏ qua khi thiếu lịch sử). Nếu cả đồng hồ tổng và nhánh đều được ghi: đối chiếu tổng nhánh với đồng hồ tổng. Kết quả chỉ là cờ "cần kiểm tra" | — | Điện sinh hoạt (D-014); khẳng định rò rỉ; bất thường tính phí; điện công cộng cho đến khi có bảng đồng hồ và nguồn số liệu | **N-02** (đã đề xuất, chờ xác nhận) |
| A4 | OCR số đồng hồ nước (**đợt sau**) | Đọc ảnh, người xác nhận; nhập tay dự phòng (L4) | E-09 (TBD) | Lưu số OCR chưa xác nhận | A05 (ảnh thật), N-06 |

### 5.4. IoT (D-012: chỉ giả lập)

| Khả năng | Trong | Tích hợp | Ngoài |
|---|---|---|---|
| Bộ mô phỏng sự kiện (lặp, trễ, mất kết nối) và chống tạo trùng | Có (đợt 5) | Giao diện chuẩn; `nguồn=giả lập` | — |
| Cảm biến, ESP32, MQTT, đồng hồ tổng tự động, cảnh báo thời gian thực | — | — | **Ngoài** (mở rộng sau) |
| Camera nhận diện khuôn mặt, barrier thật, điều khiển van/thang máy | — | — | **Ngoài** (proposal §3.2D) |

### 5.5. Mục người dùng bổ sung (18/10/2026) — chưa có trong proposal §3.2

| ID | Khả năng | Trong | Tích hợp | Ngoài | Mục mở |
|---|---|---|---|---|---|
| V1 | **Đăng ký xe/thẻ** (USER DECISION). Ghi chú: ID "V1" do tài liệu này đặt tạm, chưa phải ID của proposal | PROPOSAL (ranh giới tối thiểu): hồ sơ xe (loại, biển số, căn hộ, chủ xe, hiệu lực); đăng ký–duyệt–ngừng; **số xe theo loại là đầu vào của L3**; ghi nhận trạng thái thẻ ở mức bản ghi (cấp/khóa/mất) | Nhập danh sách xe hiện có từ Excel (E-03) | ANPR/nhận diện biển số; barrier, thẻ từ/RFID vật lý và đọc/ghi thẻ (E-06, E-07); điều khiển thang máy; thu tiền gửi xe qua thiết bị | Quy trình đăng ký thực tế và ai duyệt; bãi xe có giới hạn chỗ/số xe mỗi căn không; vị trí trong thứ tự ưu tiên; PII biển số (A09). Đã chốt rev.3: thẻ = thẻ xe + thẻ cư dân ở mức bản ghi |
| U1 | **Đặt tiện ích chung** (USER DECISION, rev.5; ID "U1" do tài liệu đặt tạm). Chỉ tiện ích thuộc chung cư và do chung cư quản lý | PROPOSAL (ranh giới tối thiểu): danh mục tiện ích (do BQL cấu hình), khung giờ/slot, sức chứa, đặt–đổi–hủy–xác nhận, quota theo căn (cấu hình), thời gian đệm, lịch sử đặt; xung đột lịch bị chặn phía máy chủ; thông báo kết quả qua L8 | Thông báo (E-02, TBD) | Tiện ích/dịch vụ của bên ngoài (nhà cung cấp, marketplace, OTA, bảo hiểm); giao dịch thương mại; **cấp quyền mở cửa/thiết bị** tại tiện ích (E-07); thanh toán thật | Danh mục thực tế (**người dùng sẽ cung cấp sau**; tạm cấu hình được); ai duyệt; quota; khách đi cùng; có chặn đặt khi nợ phí không (**không** tự chặn dịch vụ — C06); đợt ưu tiên. **Đã chốt:** bản đầu **không** tính phí/cọc/phạt hủy trong hệ thống; nếu cần ghi như khoản thủ công qua L3/L5 |

### 5.6. Danh mục tiện ích chung đề xuất cho U1 (PROPOSAL — rev.6)

Người dùng yêu cầu đề xuất theo các app khác/research; danh mục thật sẽ do người dùng cung cấp sau, nên đây chỉ là **mẫu để cấu hình**. Mô hình dữ liệu nghiệp vụ gợi ý từ [SaLink]: tiện ích – tài nguyên – khung giờ – quy tắc đặt – lượt đặt – xác nhận/hủy.

| Tiện ích (mẫu) | Chế độ đặt đề xuất | Nguồn |
|---|---|---|
| Sân tennis / pickleball / cầu lông | Theo slot, sức chứa 1 nhóm/slot | SOURCE CLAIM · SaLink tài liệu tham khảo L125 |
| Phòng sinh hoạt chung / phòng họp | Theo slot, có thời gian đệm | SOURCE CLAIM · Sity L36; Gemini BA báo cáo L136 |
| Khu BBQ / sân vườn | Theo slot | SOURCE CLAIM · Sity L36; HomeID L30 |
| Hồ bơi, phòng gym | **Có thể không phù hợp slot**: nếu hoạt động theo hội viên/vé ra vào thì chỉ ghi nhận hoặc đặt theo sức chứa (check-in) | SOURCE CLAIM · SaLink L126 cảnh báo; HomeID L47/L99 |
| Khu vui chơi trẻ em | Thường mở tự do; chỉ đặt khi tổ chức sự kiện | ASSUMPTION của tôi, không có nguồn |

Chế độ đặt (PROPOSAL): `theo slot` · `theo sức chứa` · `không cần đặt` — cấu hình theo từng tiện ích. Ngoài U1: đặt thợ, ki-ốt, mua sắm (đối tác ngoài — [HomeID L89] phân biệt hai nhóm).

Nguồn: [Sity](../../research/orginal/Sity%20App/Sity_Tong_quan_tham_khao_do_an_chung_cu_thong_minh.md), [SaLink](../../research/orginal/SaLink%20App/SaLink_Tai_lieu_tham_khao_nghiep_vu_tinh_gon.md), [HomeID](../../research/orginal/HomeID%20App/HomeID_Tham_khao_Phan_he_Cu_dan_Tinh_gon.md).

---

## 6. Domain map D01–D08

Gắn domain với khả năng đã duyệt. Cột "Module đề xuất" chỉ để nhóm — **không phải** danh sách module hay kiến trúc đã duyệt.

| Domain | Nội dung domain ([02 §3](../../research/gptwork-synthesis/02-discovery-synthesis.md)) | Khả năng đề tài | Module đề xuất (PROPOSAL, tên gợi nhớ) | Phụ thuộc | Phần domain **không** nằm trong proposal |
|---|---|---|---|---|---|
| D01 | Căn hộ, con người, biến động cư trú | L1, L2 | Cư dân & căn hộ · Danh tính & quyền | Cấp dữ liệu cho mọi domain | Đăng ký tạm trú; thu hồi quyền thẻ (nếu có) |
| D02 | Chỉ số, biểu phí, phát hành phí | L3, L4, (A3, A4) | Biểu phí · Chỉ số · Thông báo phí | D01, D07* (xe) | Tiền điện sinh hoạt (BA-02); đồng hồ điện |
| D03 | Thu tiền, đối soát, công nợ, điều chỉnh | L5 | Thu & công nợ | D02, D06 | Đối soát tự động sao kê; thanh toán thật; hóa đơn thuế |
| D04 | Phản ánh, sửa chữa, sự cố | L6, (A1) | Phản ánh & work order | D01, D05, D06 | Quản lý chi phí/bảo hành theo ca; gom sự cố gốc (PROPOSAL cần xác nhận) |
| D05 | Tài sản, bảo trì, hiện trường, nhà thầu | L7, Q1, (IoT giả lập) | Tài sản & bảo trì · Checkpoint QR | D01 (nhân sự), D04 | BMS; giám sát nhà thầu quy mô lớn |
| D06 | Truyền thông, hồ sơ, giám sát tài chính/quản trị | L8, L9, (A2) | Thông báo · Nhật ký & báo cáo · Tri thức/FAQ | Mọi domain | Quỹ bảo trì, hội nghị, biểu quyết, công khai tài chính (Q10); **BQT** nay có bước duyệt trong các luồng L3/L5/L7 (OPEN) |
| D07 | Xe, thẻ, khách, chuyển đồ, thi công | Q2, Q3, **V1** | Khách & ra/vào · Xe & thẻ (V1) | D01, D05 | ANPR/nhận diện biển số; sinh trắc; thẻ vật lý/barrier thật |
| D08 | Tiện ích, cộng đồng, dịch vụ gia tăng | **U1** | Tiện ích chung (đặt chỗ) | D01 (căn/cư dân), D06 (thông báo), D03 (nếu có phí/cọc — OPEN) | Tiện ích/dịch vụ của bên ngoài, cộng đồng/mạng xã hội, dịch vụ gia tăng thương mại. **U1 (đặt tiện ích chung) đã thêm vào phạm vi — rev.5** |

\* D02 lấy số lượng/loại xe từ V1 để tính phí (L3). V1 là phần **người dùng bổ sung**, được thêm vào [proposal §3.2](../../research/proposal/de-xuat-pham-vi-v1.md) theo decision-log D-017 (rev.5).

---

## 7. Business Process Inventory (cấp BA — không phải SRS)

Nhãn nguồn: `SC` = SOURCE CLAIM (khảo sát/quy trình) · `PR` = PROPOSAL (luồng tái dựng, chưa xác nhận). Quy trình chưa có xác nhận hiện hành cho cả chuỗi (A01, A02).

| ID | Quy trình | Mục tiêu | Actor chính | Input → Output | Business rules / ngoại lệ trọng yếu | Nhãn · Nguồn |
|---|---|---|---|---|---|---|
| P-01 | Khai báo & biến động cư trú | Cập nhật đúng ai ở căn nào, khi nào | A-01…A-03, A-05, A-04 | Khai báo/bàn giao → quan hệ cư trú hiệu lực / kết thúc | R01–R02; rà soát 3 tháng vs cập nhật tức thời (C01); ai kết thúc hiệu lực (C02) | SC · [S01] A1–A8; PR · [S08] |
| P-02 | Ghi chỉ số nước | Có số tiêu thụ đúng kỳ | A-08, A-06/07, A-04 | Số đọc + ảnh → tiêu thụ; cờ ngoại lệ | Chặn số giảm; ngoại lệ thay/quay vòng đồng hồ (C11); căn trống; đổi chủ giữa kỳ | SC · [S01] B3; PR · proposal L4 |
| P-03 | Lập & phát hành thông báo phí | Thông báo đúng khoản, đúng căn, đúng hạn | A-06, A-07, A-04, A-13 (bước duyệt — OPEN) | Biểu phí + diện tích + chỉ số + xe (từ V1) → thông báo phí | R03–R04; ai duyệt cuối chưa rõ; làm tròn/thuế/miễn giảm chưa rõ | SC · [S01] B1–B5; [02 D02] |
| P-04 | Thu tiền & công nợ | Biết ai còn nợ bao nhiêu | A-06, A-07, A-01…A-02 | Chứng từ thu → công nợ, biên nhận | Đóng thiếu/dư (C04); giao dịch chưa định danh; B8d chưa trả lời | SC · [S01] B6–B8; PR · proposal L5 |
| P-05 | Điều chỉnh sau phát hành | Sửa sai đơn giá/chỉ số mà vẫn truy vết | A-06, A-04, A-13 (bước duyệt — OPEN) | Yêu cầu sửa → bút toán điều chỉnh/đảo | Hủy thông báo ≠ đảo giao dịch (C05); sau khi đã thu: OPEN | SC · [S01] B9; PR · [S03] L146 |
| P-06 | Phản ánh–sửa chữa | Phản ánh được xử lý và đóng | A-01…A-03, A-05, A-10, A-08 | Phản ánh → ticket → work order → nghiệm thu | R09 (nội bộ / bảo hành CĐT / phần chung vs riêng); mở lại; chữ ký/ảnh trước–sau | SC · [S02] L315–337 (S01 phần C trống → **không** có xác nhận khảo sát) |
| P-07 | Sự cố khẩn cấp | Xử lý ca khẩn không chờ AI | A-05, A-08, A-09, A-04 | Báo khẩn → xử lý + nhật ký | Kẹt thang/mất điện phối hợp kỹ thuật–bảo vệ–nhà cung cấp; luồng riêng | SC · [S02] L181–199 |
| P-08 | Bảo trì định kỳ & checklist | Thiết bị chung được kiểm tra đúng lịch | A-08, A-04, X-04 | Lịch + QR checkpoint → checklist + ảnh → báo cáo | R10; chu kỳ chỉ áp dụng sau đối chiếu hướng dẫn nhà cung cấp; QR ≠ chứng minh có mặt | SC · [S02] L129–175; PR · proposal Q1 |
| P-09 | Thông báo theo phạm vi | Đúng người nhận đúng nội dung | A-05, A-04 | Soạn → nhắm phạm vi → gửi → trạng thái | "Đã gửi" ≠ "đã đọc"; không gửi nợ qua kênh không kiểm soát; khẩn cấp qua kênh riêng | SC · [S02] L46–57; PR · [S08] §7 |
| P-10 | Khách/shipper/chuyển đồ/thi công | Cho vào đúng người, đúng hạn, thu hồi được | A-01…A-03, A-09, X-01 | Đăng ký → QR → quét tại chốt → nhật ký | Hết hạn, hết lượt, thu hồi, dùng lại bị chặn; mất mạng tại chốt; ảnh chụp QR (rủi ro) | PR · proposal Q2–Q3, [S10] UC-03; chưa xác nhận quy trình thật (Q08) |
| P-11 | Phân loại phản ánh bằng AI | Gợi ý nhanh, giảm sai sót | A-10 | Văn bản phản ánh → nhóm/mức khẩn/đội gợi ý | Điều phối viên quyết định; baseline từ khóa; khẩn cấp không chờ mô hình | PR · proposal A1 |
| P-12 | Hỏi đáp FAQ có trích dẫn | Trả lời đúng nội quy hiện hành | A-01…A-03 | Câu hỏi → trả lời + nguồn / từ chối | Chỉ tài liệu đã duyệt, còn hiệu lực; kiểm tra quyền; chuyển người | PR · proposal A2 |
| P-13 | Cảnh báo bất thường chỉ số nước | Phát hiện sớm số bất thường | A-08, A-06 | Chuỗi chỉ số nước (+ tổng/nhánh nếu có) → cờ "cần kiểm tra" | Thiếu lịch sử thì không tính; không gọi là rò rỉ đã xác nhận | PR · proposal A3 |
| P-14 | Nhật ký & báo cáo | Truy vết và giám sát | A-04, A-12, A-13 | Sự kiện → nhật ký bất biến; báo cáo công nợ/ticket quá hạn/chỉ số bất thường | Tài chính không xóa, chỉ đảo; retention chưa rõ (Q09) | PR · proposal L9, §5.3 |
| P-16 | Đặt tiện ích chung (U1) | Cư dân dùng tiện ích công bằng, không chồng lịch | A-01…A-03, A-05, A-04 | Chọn tiện ích/slot → kiểm tra sức chứa, quota → xác nhận / từ chối → hủy / đổi → ghi nhận sử dụng | Quota, thời gian đệm, hủy muộn, no-show; đổi/hủy sau khi đã xác nhận; xung đột đặt đồng thời; **không** tự chặn đặt vì nợ phí (C06) | PR · USER DECISION; chưa có quy trình thật (SC chỉ ở [S10] §2.4/§3, [S11], [S13] §4.3) |
| P-15 | Đăng ký & ngừng xe/thẻ (V1) | Biết căn nào có xe/thẻ gì để tính phí và cấp quyền | A-01…A-03, A-05, A-04, A-09 (tra cứu) | Đăng ký xe/thẻ → duyệt → hiệu lực; thôi/mất/khóa → ngừng | Xe/thẻ gắn quan hệ cư trú: chuyển nhà thì ngừng? (Q05); thẻ chưa định nghĩa; biển số là PII | PR · USER DECISION; chưa có quy trình thật (SC chỉ ở [S10] §2.1, [S11]) |

> OCR (A4) và IoT giả lập không liệt kê quy trình riêng — làm sau theo D-011/D-012.

---

## 8. External systems & Integration matrix

Nguyên tắc: **không giả định có API/thiết bị/hợp đồng** (BA-07). "Loại": **CD** = hệ thống chuyên dụng (thiết bị/hệ thống riêng, có nhà cung cấp) · **PM** = chức năng phần mềm (có thể làm trong hệ thống). "Xử lý đề xuất" là PROPOSAL cho đồ án, không phải thiết kế tích hợp.

| ID | Hệ thống ngoài | Loại | Dữ liệu/handoff nguồn nêu | Bằng chứng | Khả năng tích hợp | Xử lý đề xuất trong đồ án | Trạng thái · Câu hỏi |
|---|---|---|---|---|---|---|---|
| E-01 | Ngân hàng / cổng thanh toán / ví | CD (dịch vụ ngoài) | Thanh toán, sao kê, đối soát | SC · [S01] B6–B7; [S10] §2.2 (VNPay, MoMo…) | Chưa có tài khoản/API/sandbox | Ghi thu **thủ công**; adapter **mô phỏng**; nhập file sao kê tay | **TBD** · DEC02, Q04 |
| E-02 | Email / SMS / Zalo / push | CD (dịch vụ ngoài) | Thông báo, nhắc nợ, kết quả gửi | SC · [S01] B10b; [S08] §7 | Chưa xác minh kết nối/độ phủ | Trong hệ thống: thông báo trong ứng dụng + trạng thái; kênh ngoài mô phỏng | **TBD** · Q09 |
| E-03 | Excel/Sheets, phần mềm kế toán/quản lý hiện có | CD | Hồ sơ cư dân, chỉ số, thu, công nợ | SC · [S01] A5/B3/B10a | Chiều đồng bộ và bên giữ bản chính chưa rõ | Nhập/xuất file thủ công; không đồng bộ hai chiều | **TBD** · DEC04 |
| E-04 | Đồng hồ nước/điện, EVN, cấp nước | CD | Chỉ số tổng; hóa đơn nhà cung cấp | SC · [S02]; [S01] B3 | Không có giao thức; đồng hồ thường đọc tay | Nhập tay + ảnh (L4); EVN: ngoài (BA-02) | **TBD** · C03 |
| E-05 | Thiết bị IoT (cảm biến, ESP32, MQTT) | CD | Lưu lượng, cảnh báo | SC/PR · [S05] L78; [S07] §4.3 | Không có thiết bị mục tiêu | **Ngoài**; bộ mô phỏng trong đồ án | Ngoài · D-012 |
| E-06 | CCTV / VMS, ANPR, nhận diện | CD | Camera, biển số, khuôn mặt | SC vendor · [S12] §1–2 | Không có quyền kết nối/đặc tả; PII nặng | **Ngoài** | Ngoài · Q09 |
| E-07 | Access Control, barrier, thang máy, thẻ | CD | Quyền thẻ/cổng, sự kiện ra–vào | SC · [S12] §2.4; [S13] §4.3 | Duyệt trên phần mềm ≠ thiết bị đã nhận quyền | Q3 giả lập bằng trình duyệt; thiết bị thật **Ngoài** | Ngoài · Q08 |
| E-08 | BMS / BAS / SCADA / PCCC | CD | Thông số/cảnh báo thiết bị | SC · [S06] L66; "BMS" dùng khác nghĩa giữa S08 và S06 | Không có giao thức/thiết bị | **Ngoài** | Ngoài · Q11 |
| E-09 | Dịch vụ/mô hình AI, OCR, vector store | PM hoặc dịch vụ ngoài | Phân loại, RAG, OCR | PR · proposal A1–A4 | Chưa chọn; **thuộc quyết định kiến trúc**, chưa quyết định | Không chốt ở TASK-002 | **TBD** · N-06 |
| E-10 | CĐT, nhà thầu | Tổ chức | Bàn giao, sửa chữa, nghiệm thu | SC · [S02]; [S01] A7 | Trao đổi ngoài phần mềm | Ngoài; ghi nhận kết quả bởi BQL | Ngoài |
| E-11 | Cơ quan nhà nước | Tổ chức | Đăng ký cư trú, hồ sơ | SC · [S06] L11–40 | Không giả định API | **Ngoài**; hệ thống không thay thế (BA-04) | Ngoài |
| E-12 | Đối tác dịch vụ, bảo hiểm, OTA, marketplace | Tổ chức | Giao dịch thương mại | SC · [S09] §3; [S10] §3.3–3.7 | Chưa có nhu cầu xác nhận | **Ngoài** (proposal §3.2E) | Ngoài |

---

## 9. Preliminary scope grouping

Phân nhóm dựa trên D-009…D-013 (APPROVED) và proposal §3.3. **PROPOSAL**: nhóm chỉ mô tả thứ tự ưu tiên, *không* tự cắt phạm vi (D-013: chỉ cắt khi người dùng yêu cầu).

| Nhóm | Gồm | Lý do |
|---|---|---|
| **Candidate Core** | L1–L9; Q1, Q2; **U1** (đặt tiện ích chung — USER DECISION; tạm xếp sau V1, đợt chưa xác định); **V1** (đăng ký xe/thẻ — USER DECISION, tạm xếp cùng đợt 1 vì là đầu vào của L3) | D-009: lõi không cắt. Proposal §3.3: Q1–Q2 là phần chứng minh bảo mật truy cập, không cắt. V1: PROPOSAL xếp hạng; người dùng chưa nói đợt/ưu tiên |
| **Optional (trong phạm vi ban đầu, thứ tự cắt khi người dùng yêu cầu)** | Q3, A1, A2, A3, A4 (sau), IoT giả lập | D-010/D-011/D-012 duyệt nhưng thứ tự cắt theo proposal §3.3: IoT → A4 → A3 → A2 → Q3 → A1 |
| **Integration (không giả định có sẵn; mô phỏng hoặc thủ công)** | E-01 thanh toán, E-02 kênh nhắn, E-03 Excel/kế toán, E-09 dịch vụ AI | Ngoài tầm kiểm soát đồ án; cần adapter hoặc nhập file; trạng thái TBD |
| **Out-of-Scope** | E-05…E-08, E-10…E-12; kế toán thuế; ERP; thanh toán thật; HNNCC trực tuyến; marketplace/OTA/bảo hiểm; dự báo bảo trì, BIM; camera nhận diện, barrier/van/thang máy thật; tiền điện sinh hoạt; tiện ích/dịch vụ của bên ngoài (BA-10) | Proposal §3.2D–E; D-012; BA-02 |
| **Chưa xếp được (mục mở)** | Quỹ bảo trì, biểu quyết (Q10); thẩm quyền thật của BQT với từng luồng (Q10) | Chưa rõ phạm vi — không tự thêm; chờ BQT/BQL. Đợt ưu tiên của V1 và U1 chưa xác định |

---

## 10. Gap Analysis

### 10.1. Mâu thuẫn / chưa kiểm chứng ảnh hưởng ranh giới

| ID | Vấn đề | Tác động | Xử lý tạm | Liên kết |
|---|---|---|---|---|
| G-01 | Tiền điện: khảo sát B1 ghi "nếu BQL thu"; người dùng nói cư dân trả EVN | Ranh giới L3, L4, A3 | BA-02 (D-014) | C03, D-014 |
| G-02 | Luật bảo vệ dữ liệu cá nhân: NĐ 13/2023 vs Luật 91/2025 | Mọi chức năng lưu PII, ảnh, QR log | Gắn nhãn PII, không chọn luật | A09, Q09 |
| G-03 | S01 gộp "BQT/CĐT"; thẩm quyền duyệt chưa tách | Actor A-13, X-02; quyền duyệt L3/L5 | Giữ BQT, BQL, CĐT tách | Q05, Q10, C02 |
| G-04 | Khảo sát phần C trống; luồng D04 chỉ từ S02 (chưa hiện hành) | L6 không có xác nhận khảo sát | Luồng nhãn PR | Q06, A02 |
| G-05 | Số tòa demo (D-003) mâu thuẫn tài liệu kiến trúc (1 tòa) | Số đơn vị trong boundary | BA-01 | DEC01 |
| G-06 | Bên giữ bản chính dữ liệu cư dân và phí chưa rõ | Biên với E-03 | File thủ công, không đồng bộ | DEC04 |
| G-07 | Khóa nước sau quá hạn (S02) | Rủi ro tranh chấp; có thể bị hiểu là tính năng | **Không** đưa vào hệ thống; chỉ nhắc nợ | C06 |
| G-08 | Mô hình đơn vị vận hành (Scribd, 1/71 trang) | Thêm actor X-03; có thể ảnh hưởng multi-tenant | SOURCE CLAIM yếu; **không** suy ra multi-tenant | handoff §7, [S23] |
| G-09 | Quy trình bảo vệ chưa xác nhận ai có tài khoản | Q3 giả định bảo vệ dùng hệ thống | Giả lập demo, ghi ASSUMPTION | Q08 |
| G-10 | AI/RAG: tài liệu duyệt do ai sở hữu | A2 cần kho tài liệu hiệu lực | ASSUMPTION: BQL cung cấp, A-12 quản trị | Q06/Q07 |

### 10.2. Điểm mới phát hiện — **ghi vào mục mở, không tự thêm chức năng**

| ID | Phát hiện | Vì sao đáng chú ý |
|---|---|---|
| N-01 | ~~L3 tính phí theo xe nhưng proposal 3.2 không có quản lý xe-thẻ~~ → **ĐÃ XỬ LÝ rev.2:** người dùng thêm V1 (§5.5). Còn mở: định nghĩa "thẻ", quy trình thật, đợt ưu tiên | Proposal §3.2 đã thêm V1 (rev.5); xem decision-log D-017 |
| N-02 | A3 nêu "bất thường điện/nước" nhưng L4 chỉ ghi **nước**; D-014 loại điện sinh hoạt | ~~Đề xuất rev.2~~ → **ĐÃ CHẤP NHẬN rev.3:** A3 chỉ trên chỉ số nước + đối chiếu tổng/nhánh nếu có; điện ngoài đến khi có nguồn số liệu. Lý do: dữ liệu duy nhất đã có trong L4, không thêm chức năng. Dữ liệu đánh giá: xem §13 |
| N-03 | D08 (đặt tiện ích theo slot, quota, cọc) có ở benchmark nhưng **không** nằm trong 3.2 | **ĐÃ CHỐT rev.5 (BA-10):** tiện ích chung do chung cư quản lý **trong** phạm vi (U1); tiện ích bên ngoài **ngoài**. Rev.4 từng ghi "ngoài" do hiểu mặc định — đã sửa theo đính chính của người dùng |
| N-04 | Q3 yêu cầu bảo vệ là người dùng có tài khoản nhưng nguồn chưa xác nhận | **Mặc định rev.4 (BA-11):** bảo vệ có tài khoản trong demo; Q08 còn chờ thực tế |
| N-05 | L6 cần quan hệ với nhà thầu/đội thi công CĐT; chưa rõ họ có tài khoản hay BQL cập nhật hộ | **Mặc định rev.4 (BA-13):** không tài khoản, BQL cập nhật hộ |
| N-06 | A1–A4 cần dịch vụ/mô hình; **tự lưu trữ hay dịch vụ ngoài** là quyết định kiến trúc/chi phí/PII (gửi dữ liệu cư dân ra ngoài) | **Mặc định rev.4 (BA-14):** không gửi PII ra ngoài; chọn mô hình/hosting vẫn là quyết định kiến trúc sau |
| N-07 | "QR ra/vào": nguồn không nói QR có tính hai chiều (ra và vào) hay chỉ vào | **Mặc định rev.4 (BA-12):** QR kiểm soát chiều vào; chiều ra chỉ ghi nhận |

---

## 11. Mục mở — liên kết với câu hỏi trong handoff §6

| ID mở | Câu hỏi | Ảnh hưởng ranh giới | Giả định tạm (an toàn) | Trả lời bởi |
|---|---|---|---|---|
| DEC01 / D-003 | Số tòa demo; prototype hay pilot | Số đơn vị; mức xác thực cần có | BA-01: multi-tòa, demo 1–2 tòa, prototype (A07) | Người dùng |
| DEC04 | Bên giữ bản chính dữ liệu cư dân và phí | Biên E-03; có nhập/xuất file không | Không đồng bộ hai chiều; nhập/xuất file thủ công | Người dùng + BQL |
| Q05 | Ai xác minh chủ/thuê; quyền kết thúc khi nào | L1, L2 | Quan hệ có ngày kết thúc, giữ lịch sử, không xóa | BQL |
| Q09 | Kênh thông báo; ai xem camera/PII; giữ bao lâu | E-02, PII, L9 | Thông báo trong ứng dụng; camera ngoài; retention chưa định | BQL + người phụ trách dữ liệu |
| Q08 | Quy trình khách/shipper/chuyển đồ/thi công thực tế | Q2, Q3, A-09 | Luồng đề xuất proposal; bảo vệ dùng hệ thống trong demo | Bảo vệ/BQL |
| C03 | Tiền điện (D-014 là giả định) | Phí điện; L3/L4/A3 | BA-02 | Người dùng (xác nhận khảo sát B1) |
| Q10 | Thẩm quyền thật của BQT với từng luồng duyệt; quỹ bảo trì 2% có trong hệ thống không | D06; actor A-13; L3/L5/L7 | Đã chấp nhận: BQT duyệt L3/L5/L7 nối tiếp, bật/tắt từng luồng (BA-09); quỹ bảo trì/biểu quyết **ngoài** | BQT/BQL |
| V1 | Quy trình đăng ký xe/thẻ thực tế; giới hạn chỗ/số xe mỗi căn; đợt ưu tiên | V1, L3, Q2 | Thẻ = thẻ xe + thẻ cư dân ở mức bản ghi (BA-08); V1 ở đợt 1; không giới hạn cứng, cấu hình sau | Bảo vệ/BQL + người dùng |
| U1 | Danh mục tiện ích thực tế (người dùng cung cấp sau); ai duyệt; quota theo căn; khách đi cùng; slot cố định hay tự do; đợt ưu tiên. ~~Phí/cọc/phạt hủy~~ → **đã chốt: không tính trong hệ thống ở bản đầu** | U1, D08, L3/L5 (nếu ghi thủ công) | Danh mục cấu hình được; xác nhận tự động theo sức chứa; quota cấu hình; không chặn đặt vì nợ phí | BQL + người dùng |
| N-04…N-07 | Xem §10.2 | Xem BA-11…BA-14 | Mặc định đã chấp nhận | Người dùng |

### 11.1. Câu hỏi cho người dùng (≤ 3, có mặc định an toàn)

Đã chốt (USER DECISION, rev.3): V1 thêm vào phạm vi, thẻ = thẻ xe + thẻ cư dân ở mức bản ghi; BQT duyệt L3/L5/L7; A3 theo mặc định. **Không còn giới hạn số câu hỏi.**
**Rev.4: người dùng chấp nhận mặc định cho H1–H9** (H9: không cài plugin; dùng trình duyệt tích hợp). Bảng dưới giữ để truy vết; các mặc định đã chuyển thành BA-10…BA-15. Khi có dữ liệu thật từ BQL, các mặc định này có thể được thay.

| # | Câu hỏi | Mặc định tạm | Liên kết |
|---|---|---|---|
| H1 | Số tòa demo: 1 hay 2? Prototype hay pilot? | 2 tòa trong cấu hình, demo trên 1–2 tòa; prototype | DEC01 / D-003 |
| H2 | Quy mô nhóm và thời gian còn lại đến bảo vệ? (quyết định cắt đợt nào) | Chưa biết → không cắt gì, giữ thứ tự §9 | proposal §7.1, D-013 |
| H3 | Đặt tiện ích theo slot có đưa vào không? | ~~Ngoài phạm vi~~ → **Đính chính rev.5: có, với tiện ích chung do chung cư quản lý; tiện ích bên ngoài ngoài phạm vi (BA-10, U1)** | N-03 / D08 |
| H4 | Bảo vệ có tài khoản dùng hệ thống ở chốt (Q3)? | Có, trong demo | N-04 / Q08 |
| H5 | QR khách kiểm soát chiều **vào** có số lượt; chiều **ra** chỉ ghi nhận, không khóa? | Đúng như vậy | N-07 / Q2 |
| H6 | Nhà thầu/đội thi công CĐT có tài khoản, hay BQL cập nhật hộ? | BQL cập nhật hộ, không tài khoản | N-05 |
| H7 | Dữ liệu cư dân (PII) có được gửi ra dịch vụ AI bên ngoài không? | Không gửi PII ra ngoài; ẩn danh nếu cần; chưa chọn mô hình/hosting | N-06 / A09 |
| H8 | Có thể lấy bảng biểu phí mẫu, mẫu thông báo phí, ảnh đồng hồ nước đã ẩn danh? Nội dung "Bảng mô tả quy trình quản lý thu phí" (Scribd) bạn có bản dán được không? | Dùng dữ liệu tổng hợp được gắn nhãn; A4 để sau | proposal §7.3, handoff §7 |
| H9 | Có cho phép tôi **đề xuất** (không tự cài) plugin/skill hỗ trợ? Đề xuất hiện tại: ở cuối §13 | Chưa cài gì | — |

---

## 12. Nguồn và checkpoint

**Nguồn đã đọc:** [handoff-task-002](../../research/handoff/handoff-task-002.md) · [de-xuat-pham-vi-v1](../../research/proposal/de-xuat-pham-vi-v1.md) · [decision-log](../../research/decision-log.md) · [02-discovery-synthesis](../../research/gptwork-synthesis/02-discovery-synthesis.md) · [03-gaps-and-decisions](../../research/gptwork-synthesis/03-gaps-and-decisions.md). Không đọc lại file gốc Gemini/ChatGPT/Scribd; các trích Sxx dẫn theo synthesis, chưa truy nguồn.

**Checkpoint (rev.4, 18/10/2026):** H1–H9 đã trả lời bằng mặc định (BA-10…BA-15). Còn chờ: proposal §3.2 có sửa để thêm V1 không; DEC01 chốt cuối số tòa; DEC04, Q05, Q08–Q10, C03 (cần BQL/khảo sát); dữ liệu thật (H8) khi có. Bước tiếp được phép: nếu bạn đồng ý, chuyển sang bước kế (xem báo cáo).

**Checkpoint (rev.3, 18/10/2026):**
- *Đã xong:* glossary, actor, context, boundary, domain map, process inventory, integration matrix, scope, gap analysis; rev.3 áp dụng chấp nhận 3 mặc định, ghi chú dữ liệu tham khảo (§13).
- *Quyết định (USER DECISION):* V1 đăng ký xe/thẻ (thẻ = thẻ xe + cư dân, mức bản ghi); BQT duyệt L3/L5/L7; A3 theo mặc định.
- *Chờ:* H1–H9 ở §11.1; DEC01/D-003, DEC04, Q05, Q08–Q10, C03.
- *Lưu ý (rev.5):* proposal §3.2 đã thêm V1 theo D-017. Proposal cũng đã cập nhật L3/L5/L7 theo D-018 và A3 theo D-020.
- *Bước tiếp:* sau khi trả lời, cập nhật boundary lên v0.2 trước khi chuyển sang quy trình chi tiết / yêu cầu.

---

## 13. Ghi chú tham khảo — dữ liệu công khai cho A1/A3 và công cụ (PROPOSAL)

Phần này **không** thuộc ranh giới. Nội dung tìm kiếm web ngày 18/10/2026; tôi mới đọc **kết quả tìm kiếm**, chưa mở và chưa tải dataset, chưa kiểm tra giấy phép → nhãn **SOURCE CLAIM**.

### 13.1. Dữ liệu cho A3 (bất thường chỉ số nước)

| Nguồn | Nội dung theo kết quả tìm kiếm | Phù hợp với A3? |
|---|---|---|
| [BattLeDIM — Zenodo](https://zenodo.org/record/4017658), repo KIOS-Research/BattLeDIM | Mạng L-Town mô phỏng, SCADA 5 phút, 2018–2019, 14 rò rỉ (2018), 33 điểm đo lưu lượng/áp suất | **Thấp**: mức mạng lưới, không phải chỉ số tháng theo căn hộ đọc tay |
| [Oluyomi et al., ICCPS 2024](https://shameek.cs.wmich.edu/iccps_24.pdf) | 1.099 đồng hồ nước dân cư, ~2,5 năm, **không có nhãn**; khả năng tải dữ liệu chưa rõ | Chỉ tham khảo phương pháp |
| [Nofal et al., Water Supply 2022](https://doaj.org/article/3b4639ca60bb4309b2bb74b9a652e6c4) | 22.877 đồng hồ cơ ở Amman, không nhãn | Chỉ tham khảo phương pháp |
| [Windhoek 72 tháng (TU Dresden)](https://fis.tu-dresden.de/portal/en/publications/anomalies-identification-in-smart-water-metering-networks(26d4bc76-b46f-406e-8b0f-5ffc6d811c3d).html) | Mẫu hình: tiêu thụ bằng 0 kéo dài, dao động bất thường; chưa rõ truy cập | Chỉ tham khảo kịch bản bất thường |

**Kết luận (PROPOSAL):** tôi **không** thấy benchmark công khai có nhãn rò rỉ ở cấp căn hộ, đọc tháng. Quy trình đề xuất: (1) **bộ dữ liệu tổng hợp có nhãn** do chính đồ án sinh (chuỗi tiêu thụ theo căn, chèn các loại bất thường: số giảm, 0 kéo dài, nhảy đột ngột, rò rỉ rỉ rả, thay đồng hồ), gắn nhãn "tổng hợp"; (2) dữ liệu thật đã ẩn danh nếu BQL cho (H8); (3) dữ liệu công khai chỉ để kiểm tra chéo phương pháp; (4) so với baseline ngưỡng cố định, báo precision/recall và số cảnh báo giả mỗi căn mỗi kỳ (proposal §4.3). Không gộp thành một con số "độ chính xác hệ thống".

### 13.2. Dữ liệu cho A1 (phân loại phản ánh tiếng Việt)

| Nguồn | Nội dung | Phù hợp với A1? |
|---|---|---|
| [UIT-ViOCD (arXiv 2104.11969)](https://arxiv.org/pdf/2104.11969), bản sao [Hugging Face](https://hf.co/datasets/tarudesu/ViOCD) | 5.485 đánh giá thương mại điện tử, nhị phân (có/không phàn nàn); bản sao ghi "chỉ dùng cho nghiên cứu" | **Thấp**: khác miền, khác nhãn; chỉ dùng được cho thử mô hình tiếng Việt |

Tôi **chưa tìm thấy** tập phản ánh/yêu cầu dịch vụ chung cư tiếng Việt có nhãn. Đề xuất: bộ phản ánh **tự soạn và gán nhãn** (tách theo thời gian, loại câu gần trùng), có ca khẩn cấp riêng; baseline quy tắc từ khóa (proposal §4.3).

### 13.3. Công cụ hỗ trợ sơ đồ (chỉ đề xuất — **chưa cài gì**)

| Lựa chọn | Nhận xét | Khuyến nghị |
|---|---|---|
| Kiểm tra Mermaid bằng trình duyệt tích hợp, không cài plugin | Không thêm phần mềm | **ĐÃ CHỌN** (USER DECISION, rev.4). Đã chạy mermaid 10.9.1 qua CDN jsDelivr; sơ đồ ở §4 qua parser với nhãn rút gọn |
| Plugin `drillspark-workflow-toolkit` (có `mermaid-validator`, `business-analysis`) | Do cộng đồng, quyền "privileged"; chưa đọc mã | Chỉ cân nhắc nếu bạn muốn; đọc nội dung trước khi cài |
| Plugin `Diagrams` (Kroki.io) | Gửi mã sơ đồ tới dịch vụ ngoài `Kroki.io`; quyền "privileged" | Chưa cần |
| `PUML - PlantUML` | Tự cài Java + PlantUML cục bộ | Chưa cần; Mermaid đủ cho TASK-002 |
| `Agentic SDLC Kit`, `system-design-skills` | Dẫn thẳng tới kiến trúc/stack/SRS | **Không** dùng ở giai đoạn này (CLAUDE.md, D-002) |

---

## 14. Đề xuất mặc định cho các mục mở (rev.7; **người dùng chấp nhận ở rev.8 → USER DECISION làm mặc định làm việc, D-026**)

Người dùng ủy quyền đề xuất lựa chọn tối ưu theo research. Mỗi mục dưới đây là **PROPOSAL**, dựa trên nguồn đã đọc ([02](../../research/gptwork-synthesis/02-discovery-synthesis.md), [03](../../research/gptwork-synthesis/03-gaps-and-decisions.md), [proposal](../../research/proposal/de-xuat-pham-vi-v1.md)); **không** thay cho xác nhận từ BQL/khảo sát. Tiêu chí chọn: đơn giản, không phụ thuộc hệ thống ngoài chưa xác minh, an toàn PII, đảo ngược được, cấu hình thay vì gắn cứng. Số trong ngoặc là giá trị giữ chỗ (placeholder), không phải số liệu nghiệp vụ.

### 14.1. Dữ liệu và quyền

| Mục | Đề xuất (nhãn PROPOSAL) | Cơ sở | Rủi ro / cần BQL xác nhận |
|---|---|---|---|
| DEC04 — bên giữ bản chính | Trong demo, hệ thống đề tài là **bản chính** cho hồ sơ cư dân/căn hộ, chỉ số nước, thông báo phí, ghi thu, công nợ, ticket, đặt tiện ích. Excel chỉ để **nhập khởi tạo một lần** và **xuất báo cáo**; không đồng bộ hai chiều. Ngân hàng/EVN/cấp nước: bản chính ở ngoài, hệ thống chỉ ghi chứng từ | [S01] A5/B3/B10a cho thấy Excel/phần mềm hiện có nhưng không rõ chiều đồng bộ; proposal §5 | Nếu BQL còn dùng Excel song song, cần quy tắc "ai thắng khi lệch" |
| Q05 — xác minh và kết thúc quan hệ cư trú | Chủ sở hữu: BQL (hành chính/CSKH) xác minh theo hồ sơ bàn giao, **ghi nhận đã kiểm** (không lưu bản sao giấy tờ nếu không cần — PII). Người thuê/thành viên: chủ hộ đăng ký, BQL duyệt. Kết thúc: BQL ghi ngày kết thúc (hoặc chủ hộ báo); hệ thống **tự thu hồi quyền app, QR, thẻ (V1)** từ ngày đó; giữ lịch sử, không xóa. Cư dân cũ không xem phí kỳ sau | [S08] §2.3–2.4; [S09] UC-R03; [S01] A3b; C02 | Nợ cũ thuộc căn hay người? Đề xuất tạm: **nợ gắn căn hộ**, xử lý chuyển nhượng ngoài hệ thống — cần BQL xác nhận |
| Q10 — BQT | Giữ BA-09: duyệt L3/L5/L7, bật/tắt từng luồng, mặc định **bật cả ba**. Quỹ bảo trì 2%, hội nghị, biểu quyết, công khai tài chính: **ngoài hệ thống** | D-018; C07/C08/C13 cho thấy pháp lý chưa xác minh | Thẩm quyền thật của BQT với từng luồng phải đối chiếu Luật Nhà ở và hợp đồng vận hành |
| C03 — tiền điện | Giữ D-014/BA-02. Danh mục loại phí cấu hình được có sẵn loại "điện căn hộ" ở trạng thái **tắt** (bật sau nếu BQL thu hộ qua hợp đồng tổng). Hỏi khảo sát 3 câu: có hợp đồng tổng với điện lực không; khối thương mại tách riêng không; điện chung nằm trong phí nào | C03; SOURCE CLAIM web (rev.6) | Chỉ là cấu hình, không thêm chức năng |

### 14.2. Vận hành ra vào và thông báo

| Mục | Đề xuất | Cơ sở | Rủi ro / cần xác nhận |
|---|---|---|---|
| Q08 — khách, shipper, chuyển đồ, thi công | **Khách:** cư dân tự tạo QR, hạn ngắn, số lượt giới hạn. **Shipper:** QR một lượt hoặc bảo vệ ghi nhận. **Chuyển đồ/thi công:** yêu cầu → BQL duyệt → cấp QR theo ngày, thu hồi được. **Mất mạng tại chốt:** bảo vệ ghi sổ giấy, nhập bù sau, bản ghi bù đánh dấu "nhập bù". QR chỉ kiểm soát chiều vào (BA-12) | proposal Q2/Q3 và rủi ro QR chụp lại; [S10] UC-03; LOVAD/Mygate/SaLink (proposal §2); [S13] §4.3 về offline | Quy trình thật chưa có khảo sát (Q08); đặt cọc thi công và lịch thang hàng chưa rõ |
| Q09 — thông báo và PII | **Kênh chính:** thông báo trong ứng dụng, lưu trạng thái gửi/đọc; **một kênh ngoài mô phỏng** (E-02). **Khẩn cấp:** điện thoại trực hiện có, ngoài hệ thống, không chờ app. Không gửi thông tin nợ qua kênh không kiểm soát. **Xem PII:** tối thiểu theo vai trò × phạm vi (L2). Camera ngoài hệ thống. **Retention:** cấu hình; demo đặt giữ chỗ (nhật ký thao tác và chứng từ tài chính: giữ toàn bộ; log QR và ảnh đồng hồ: 12 tháng) — **không** lấy số từ brochure | proposal §5.5; C13 cấm đặt retention từ brochure; A09 chưa chọn luật PII | 12 tháng chỉ là placeholder; phải đối chiếu luật khi A09 được xử lý |

### 14.3. Tiện ích (U1)

| Mục | Đề xuất | Cơ sở |
|---|---|---|
| Ai duyệt | **Xác nhận tự động** theo sức chứa/quota/xung đột lịch. BQL duyệt tay chỉ cho trường hợp đặc biệt (cấu hình theo từng tiện ích, ví dụ phòng họp nhóm lớn hoặc sự kiện) | Condo Control có quy trình duyệt booking ([S01 trong sổ nguồn ChatGPT](../../research/orginal/Research%20ChatGPT/ChatGPT%20Research/outputs/05-so-nguon.md)); giảm tải BQL |
| Quota | Cấu hình theo tiện ích: số lượt tối đa mỗi căn mỗi tuần (giữ chỗ: 2), số lượt đang chờ cùng lúc (giữ chỗ: 1); thời gian đệm giữa slot cấu hình | Proposal §2: "quota và thời gian đệm là phần khó" — tránh gắn cứng; §5.6 |
| Khách đi cùng | Ghi **số khách** mỗi lượt và giới hạn bởi sức chứa; **không** tự tạo QR khách riêng (tránh nhân đôi Q2). Nếu cần vào cổng, cư dân dùng Q2 như thường | Giảm phạm vi; tách U1 khỏi Q2 |
| Đợt ưu tiên | **Đợt 2** cùng QR (U1 độc lập AI và độc lập phần cứng). Thứ tự cắt đề xuất khi người dùng yêu cầu: IoT → A4 → A3 → A2 → **U1** → Q3 → A1; **không cắt** L1–L9, V1, Q1–Q2. ChatGPT xếp amenity booking mức "Should" | D-013; proposal §3.3; ChatGPT báo cáo chuyên sâu (bảng ưu tiên, L581) |
| Chặn đặt khi nợ phí | **Không** tự chặn dịch vụ; chỉ hiển thị cảnh báo cho BQL | C06 |

### 14.4. Dữ liệu thật cho đồ án

| Dữ liệu | Đề xuất | Cơ sở |
|---|---|---|
| Biểu phí mẫu | Soạn bảng phí **giả định** theo cấu trúc khảo sát B1–B5 (phí quản lý theo diện tích, xe theo loại, nước theo bậc), gắn nhãn "tổng hợp"; thay bằng số thật khi BQL cung cấp | [S01] B1–B2; không có đơn giá thật |
| Thông báo phí mẫu | Dùng **cấu trúc** từ mô tả (mã căn hộ, nợ kỳ trước, hạn thanh toán ngày 05, chuyển khoản hoặc tiền mặt) nhưng toàn bộ tên, số liệu là giả. **Không chép dữ liệu cá nhân** từ tài liệu Scribd | handoff §7 |
| Ảnh đồng hồ nước (A4) | Chưa chặn: A4 đã xếp sau. Khi tới A4: nhóm tự chụp đồng hồ có sự đồng ý, hoặc ảnh tổng hợp; kiểm kê giấy phép trước | A05; proposal A4 |
| Dữ liệu cư dân, ticket, chỉ số | Bộ sinh dữ liệu tổng hợp 2 tòa (số tầng/căn là tham số), gắn nhãn tổng hợp | D-023; §13 |

**Cần bạn:** xác nhận hoặc chỉnh §14. Những mục cần BQL (Q05 nợ gắn căn hay người, Q08 quy trình thật, Q10 thẩm quyền BQT, C03 hợp đồng tổng) vẫn phải kiểm chứng khi có người trả lời; đề xuất này cho phép bạn tiếp tục mà không bị chặn.

---

## 15. Mục tiêu "tối ưu phần mềm và quy trình" (PROPOSAL — rev.8)

Bối cảnh (BA-16): đề tài so **quy trình bằng công cụ văn phòng** (as-reported, SOURCE CLAIM từ S01/S02) với **quy trình trên phần mềm** (to-be). Vì không có BQL để quan sát, không thể đo as-is thật; chỉ nêu điểm tối ưu có căn cứ trong nguồn và cách chứng minh trên demo.

| Quy trình | Cách làm hiện tại theo nguồn (SOURCE CLAIM) | Tối ưu đề xuất | Cách chứng minh (PROPOSAL) |
|---|---|---|---|
| P-02/P-03 chỉ số và thông báo phí | Ghi chỉ số, tính và lập thông báo bằng bảng tính, nhiều bước kiểm tra/duyệt ([S01] B3–B5; [S02] L65–70) | Chặn số giảm, tính phí theo cấu hình có hiệu lực, luồng duyệt BQL → BQT, phát hành hàng loạt | So số bước thủ công và số lỗi bắt được trên bộ dữ liệu tổng hợp có lỗi chèn sẵn |
| P-04/P-05 thu và công nợ | Kiểm phiếu thu/sao kê, theo dõi nợ, nhắc bằng điện thoại/tin nhắn ([S01] B6–B10) | Ghi thu có chứng từ, gạch nợ từng phần, điều chỉnh có lưu vết, báo cáo nợ tự động | Thời gian tạo báo cáo nợ; tính đúng sau điều chỉnh |
| P-06 phản ánh–sửa chữa | Phiếu giấy, điện thoại ([S02] L315–337) | Ticket có trạng thái, phân công, nghiệm thu ảnh, quá hạn tự cảnh báo; A1 gợi ý phân loại | Thời gian vòng đời ticket trên kịch bản mô phỏng; recall ca khẩn (A1) |
| P-08 bảo trì | Lịch và nhật ký bằng văn bản ([S02] L129–175) | Lịch tự sinh việc, checklist theo QR, ảnh nghiệm thu | Tỷ lệ việc quá hạn trong mô phỏng |
| P-09 thông báo | Giấy tại sảnh, điện thoại ([S02] L46–57) | Thông báo theo phạm vi tòa/căn, ghi đã gửi/đã đọc | Độ phủ và trạng thái đọc trong mô phỏng |
| P-10 ra vào | Sổ/nhận biết tại chốt (chưa xác nhận) | QR có thời hạn, lượt, thu hồi | Kiểm thử QR hết hạn/dùng lại/đồng thời |

**Hạn chế phải nêu trong luận văn:** (1) số đo là trên dữ liệu mô phỏng, không phải trước/sau tại BQL thật; (2) tiêu chí thành công chính thức (DEC05/DEC06, Q12) vẫn cần giảng viên xác nhận.

---

## 16. Hạn chế cho luận văn (rev.9 — chốt TASK-002)

| # | Hạn chế | Nguồn / lý do | Cách nêu trong luận văn |
|---|---|---|---|
| H-01 | Không có quy trình hiện hành đã xác thực: S01 là khảo sát một phía, S02 chưa rõ hiệu lực; BQL chỉ trả lời khảo sát | BA-16, A01, A02 | Gọi là "quy trình theo khảo sát (as-reported)", không gọi là as-is |
| H-02 | Khảo sát thiếu phần C (phản ánh/sửa chữa) và có câu B8d chưa trả lời; luồng L6 dựa vào S02 và benchmark | [03] C04, G-04 | Nêu L6 là thiết kế đề xuất dựa trên nguồn thứ cấp |
| H-03 | Báo cáo AI (Gemini, ChatGPT) mâu thuẫn và chưa kiểm chứng; pháp lý chưa đối chiếu văn bản gốc (A09, C07–C09, C13) | decision-log E | Không dùng điều luật làm yêu cầu cứng; ghi "cần đối chiếu" |
| H-04 | Khung luật bảo vệ dữ liệu cá nhân đã chọn theo D-136 (Luật 91/2025/QH15, NĐ 356/2025/NĐ-CP) nhưng chưa đối chiếu toàn văn, không tuyên bố tuân thủ; retention 12 tháng và các giá trị số chỉ là placeholder | A09, D-022, §14.2 | Nêu là tham số cấu hình, không là cam kết pháp lý |
| H-05 | Các mặc định Q05, Q08, Q10, C03 chưa kiểm chứng với BQL | D-026, BA-16 | Liệt kê là giả định làm việc |
| H-06 | Không có dữ liệu thật: biểu phí, thông báo phí, ảnh đồng hồ, phản ánh có nhãn; dùng dữ liệu tổng hợp | §13, §14.4 | Tách dữ liệu tổng hợp / công khai / thật; không gộp thành một con số |
| H-07 | Đo tối ưu quy trình trên mô phỏng, không phải trước/sau tại BQL thật | §15 | Nêu là chứng minh khả thi, không phải hiệu quả vận hành |
| H-08 | IoT chỉ giả lập (D-012); QR không chứng minh có mặt; Q3 là giả lập; không tích hợp CCTV/barrier/BMS/thanh toán thật | D-010, D-012, §8 | Nêu là ngoài phạm vi và hướng mở rộng |
| H-09 | Prototype học thuật, 2 tòa dữ liệu mô phỏng; chưa là pilot | D-004, D-023 | Không tuyên bố triển khai thực tế |
| H-10 | Thẩm quyền BQT và quy tắc tiện ích (quota, duyệt) là cấu hình giả định | D-018, §14.3 | Nêu cơ chế cấu hình thay vì quy tắc cố định |
| H-11 | Nguồn Scribd chỉ đọc một phần (1/71 trang hợp đồng; bảng quy trình thu phí không đọc được) | handoff §7 | Dùng làm ngữ cảnh, không làm bằng chứng |
| H-12 | 7/11 PDF nguồn không có trong gói nhận (C12); tiêu chí đánh giá của khoa chưa có | [03] C12; DEC05/DEC06 | Nêu rõ phần chưa truy được |

## 17. Đề xuất TASK-003 — Quy trình chi tiết và tiêu chí thành công (PROPOSAL; chưa bắt đầu)

**Không** gồm SRS, ERD, API, kiến trúc, stack, code. Chỉ làm khi người dùng bảo bắt đầu.

| Giai đoạn | Nội dung | Đầu ra | Phụ thuộc |
|---|---|---|---|
| 003a — Quy trình lõi tài chính và cư dân | Luồng chi tiết P-01…P-05 (L1, L3–L5, V1): bước, vai trò, quy tắc nghiệp vụ, ngoại lệ (đóng thiếu/dư, sửa sau phát hành, căn trống, chuyển nhà giữa kỳ) | Catalog quy trình + catalog quy tắc (mã R-xx) dưới dạng bảng/Mermaid | Đọc đúng mục S01 B1–B10, S02 L65–113 |
| 003b — Quy trình vận hành | P-06…P-10, P-16 (L6–L8, Q1–Q3, U1): phản ánh/work order, bảo trì, thông báo, ra vào, đặt tiện ích; ngoại lệ khẩn cấp, mất mạng, hết hạn, xung đột đặt | Như trên | Q08 giữ giả định |
| 003c — Tiêu chí thành công | Tiêu chí theo từng đợt: nghiệp vụ (vòng khép kín cư dân → phí → thu → báo cáo), chất lượng (phân quyền, nhật ký, đồng thời QR), AI (macro-F1, recall khẩn, Recall@K, precision/recall A3), tối ưu quy trình (§15); thang đo và bộ dữ liệu tổng hợp ở mức mô tả | Bảng tiêu chí + kế hoạch đánh giá | Rubric khoa/giảng viên (DEC05/DEC06) |
| 003d — Thứ tự đợt và cắt phạm vi | Xác nhận thứ tự đợt với nhóm/thời gian thực | Bảng đợt cập nhật | Biết quy mô nhóm và số tháng (H2) |

**Cần từ bạn để bắt đầu TASK-003:** (1) rubric hoặc yêu cầu của khoa/giảng viên cho đồ án; (2) số người trong nhóm và số tháng còn lại; (3) có thể gửi lại các phần S01 bạn muốn ưu tiên làm rõ (nếu có bản gốc tiện hơn so với trích dẫn trong synthesis).

**Checkpoint cuối (rev.9):** TASK-002 chốt ở v0.1. Đã xong: glossary, actor, context (Mermaid đã qua parser), ranh giới, domain map, quy trình, tích hợp, phạm vi, gap, mục mở, §13–§17. Chờ: DEC01 prototype vs pilot (mặc định prototype), DEC05/DEC06, rubric, nhóm/thời gian, danh mục tiện ích thật (người dùng cung cấp sau). Bước tiếp: TASK-003 khi người dùng đồng ý.
