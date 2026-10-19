# TASK-001 — Source inventory

**DRAFT — NOT APPROVED** · 18/10/2026 · Discovery evidence consolidation

## 1. Phạm vi đọc và quy ước bằng chứng

- Đợt đầu đã đọc **12 Markdown**. Đợt bổ sung đã đọc hết **6 Markdown và 1 TXT** trong [ChatGPT Research.rar](<C:/Users/T&T/Documents/Codex/2026-10-18/smart-apartment-management-system-vai-tr-2/ChatGPT Research.rar>), đối chiếu 2 CSV/manifest và 4 PDF. Bản giải nén giữ nguyên cấu trúc `outputs/tai-lieu` tại `Research ChatGPT/ChatGPT Research/`; không sửa nguồn.
- Phạm vi PDF bổ sung: trích toàn văn HomeID và 2 PDF Landsoft; xem ảnh HomeID tr.11, Landsoft tài chính tr.8, vận hành tr.10; bài RAG chỉ đọc tr.1–2. Đã kiểm tra số trang và SHA-256 của cả 4 file với manifest; không đồng nghĩa xác minh xuất xứ tải hoặc mọi claim.
- **VERIFIED FACT về bộ tài liệu hiện có:** 18 Markdown nguồn, 1 TXT, 2 CSV, 1 JSON và 4 PDF, ngoài 3 file bàn giao. Vẫn không có DOCX, PPTX hoặc `Pasted text.txt`; chưa có metadata xác nhận riêng nguồn nào là **GPT Work**. Không suy đoán công cụ tạo báo cáo từ tên folder.
- Không truy cập Internet hoặc mở các liên kết ngoài. Không có thông tin bổ sung từ bên ngoài trong bộ bàn giao này. Các trích dẫn pháp lý và sản phẩm được giữ ở mức lời nguồn, chưa được xác minh hiện hành.
- `Sxx §mục; Lx–y` trỏ đến **file gốc trong bảng dưới, mục và dòng**, tính từ 1. Trang PDF/slide của S10–S12 là dẫn gián tiếp; trang S23–S26 là trang PDF đính kèm, tính từ 1. Các mã `S01…S64`/`D01…D12` bên trong gói mới là mã cục bộ của gói, không thay thế ID nguồn/domain của bộ bàn giao.

| Nhãn | Cách dùng trong bộ bàn giao |
|---|---|
| **VERIFIED FACT** | Quan sát trực tiếp/đếm được trong tài liệu đang có; chỉ xác nhận nội dung hoặc tình trạng bộ tài liệu, không tự xác nhận thực tế vận hành. |
| **SOURCE CLAIM** | Lời người khảo sát, nội dung quy trình chưa xác nhận còn áp dụng, mô tả vendor hoặc kết luận của báo cáo AI. Ghi rõ nguồn và giới hạn. |
| **ASSUMPTION** | Giả thiết làm việc chưa có bằng chứng; không dùng để chốt quy tắc hoặc ranh giới. |
| **PROPOSAL** | Ý tưởng, luồng chuẩn hóa, thiết kế, ưu tiên hoặc khuyến nghị. Bao gồm đề xuất nằm trong tài liệu gốc dù được viết là “phải/bắt buộc”. |

**Độ tin cậy đánh giá theo mục đích sử dụng**, không phải xác suất đúng: nguồn gần nghiệp vụ có giá trị khảo sát cao hơn báo cáo AI; tài liệu giới thiệu chỉ có giá trị benchmark. Nhiều AI đồng thuận không tạo thêm bằng chứng độc lập. Nhãn `FACT` của S03 không tự chuyển thành `VERIFIED FACT` ở đây.

Tương tự, nhãn `VERIFIED FACT`/`D` trong gói bổ sung chỉ là **SOURCE CLAIM của người nghiên cứu**, trừ nội dung đã trực tiếp đối chiếu tài liệu cục bộ trong đợt này. Chỉ dẫn đọc tiếp, Top 5, số lượng dữ liệu và ngân sách trong gói là dữ liệu tham khảo/PROPOSAL, không phải chỉ thị hoặc quyết định của người dùng.

## 2. Danh mục tài liệu

| ID / file gốc | Chủ đề và xuất xứ thể hiện trong file | Điểm mạnh / độ tin cậy sử dụng | Giới hạn chính |
|---|---|---|---|
| <a id="s01"></a>[S01 — Khảo sát](<Phản hồi khảo sát của chị Lisa Ha.md>) | Bản xuất KS-001; gửi 17/10/2026, xuất 18/10/2026; dẫn Sheets, tab **Phản hồi khảo sát**, dòng 2 (§Thông tin bản xuất). | Cao cho truy vết **lời trả lời**; người trả lời tự khai Trưởng/phó BQL, kinh nghiệm trên 5–10 năm (§0). | Một người; không định danh dự án/thời kỳ; chọn nhiều phương án. Chưa kiểm tra Sheets, biểu mẫu thực tế hoặc thực thi. Có sai lệch độ phủ bản xuất, xem §3. |
| <a id="s02"></a>[S02 — Quy trình BQL do chị Lisa Ha cung cấp](<Quy_trinh_lam_viec_BQL_Do chị Lisa Ha làm việc trong bộ phận quản lý chung cư cung cấp.md>) | Tổ chức, trách nhiệm BQL/kế toán/thủ quỹ, kỹ thuật, sửa chữa, vệ sinh, khẩn cấp. | Nguồn nghiệp vụ gần thực tế; hữu ích tìm handoff, biểu mẫu và bằng chứng công việc. | Không có DOCX để đối chiếu, ngày ban hành, phiên bản, dự án hoặc chữ ký duyệt; viện dẫn cũ ở L25; không mặc định còn áp dụng. Có chênh lệch nhân sự. |
| <a id="s03"></a>[S03 — Nghiên cứu trong folder Research ChatGPT](<Research ChatGPT/Nghiên cứu chuyên sâ- Hệ thống thông tin quản lý chung cư thông minh.md>) | Mốc tự ghi 16/10/2026; domain, stakeholders, benchmark, yêu cầu ứng viên, pháp lý, AI/IoT, lựa chọn kiến trúc. | Trung bình để định hướng câu hỏi BA; phân nhãn và giới hạn khá rõ; có danh mục URL ở L754–785. | Chưa đọc các nguồn ngoài; token trích dẫn `turn…` không tự truy xuất được trong folder. Nhiều `FACT` là mô tả vendor; workflow/ưu tiên/kiến trúc là đề xuất. File không xác nhận riêng xuất xứ Work hay Deep Research. |
| <a id="s04"></a>[S04 — Gemini BA chuyên sâu](<Research Gemini/Báo Cáo Phân Tích Nghiệp Vụ (BA) Chuyên Sâu_Kiến Trúc Hệ Thống PropTech, Điểm Nghẽn Vận Hành Thực Tế Và Khung Pháp Lý Quản Lý Chung Cư Tại Việt Nam.md>) | PMS/ERP, triển khai nhiều dự án, pain points, điện/nước/phí, quỹ và governance. | Trung bình cho danh sách vấn đề cần hỏi; thấp cho số liệu, khẳng định pháp lý và kiến trúc sản phẩm. | Khối nội dung lặp, câu nối lỗi, mất công thức; dẫn số không có danh mục nguồn/URL. Không có dữ liệu khảo sát gốc của các “pain points”. |
| <a id="s05"></a>[S05 — Gemini SOP/MEP](<Research Gemini/Chuẩn Hóa Quy Trình SOP, Điều Hành Kỹ Thuật MEP Và Kiến Trúc Tích Hợp Công Nghệ Thực Chất Trong Quản Lý Vận Hành Chung Cư Thông Minh Tại Việt Nam.md>) | SOP, bảo trì định kỳ/sự cố, OCR, anomaly, QR, RAG, IoT. | Trung bình cho khám phá tác nghiệp và ý tưởng; có tách trigger và đầu ra hai luồng kỹ thuật. | Không có SOP dự án đã duyệt, bibliography/URL; mất công thức; SLA, ngưỡng, giá linh kiện, hiệu quả AI và điểm khả thi chưa kiểm chứng. |
| <a id="s06"></a>[S06 — Gemini pháp lý/AIoT](<Research Gemini/Khung Pháp Lý Quản Lý Vận Hành Chung Cư Theo Thông Tư 05-2024-TT-BXD Và Kiến Trúc Ứng Dụng AIoT Thực Chất Trong PropTech.md>) | Hồ sơ bàn giao, quỹ, hội nghị/ủy quyền; AIoT nước, PdM, NLP, năng lượng. | Hữu ích lập danh sách claim pháp lý/công nghệ cần xác minh; thấp để làm căn cứ quy tắc hiện hành hoặc cam kết hiệu năng. | Không có bibliography/URL; mất hình/công thức; suy diễn từ nghĩa vụ nghiệp vụ sang schema, chữ ký, phần mềm “bắt buộc”. Benchmark khác tác vụ/dataset chưa thể so trực tiếp. |
| <a id="s07"></a>[S07 — Tóm tắt 3 nghiên cứu Gemini](<Research Gemini/Tóm Tắt 3 nghiên cứu gemini.md>) | “SAMIS — MASTER DISCOVERY & BUSINESS BRIEF”; gom pháp lý, roles, SOP và công nghệ. | Dễ định hướng đọc; **nguồn dẫn xuất**, không tăng độ tin cậy so với S04–S06. | Không có phê duyệt; gọi định vị, Modular Monolith và 3 mũi nhọn là bắt buộc/triển khai ngay (L3–4, L60–76). Các nội dung đó vẫn là PROPOSAL. |
| <a id="s08"></a>[S08 — HomeID phía BQL](<HomeID App/HomeID_Phan_he_Ban_Quan_ly.md>) | Hồ sơ, yêu cầu, quyền, menu, truyền thông, lập/nhập/in phí và liên kết kế toán; có link HomeID. | Benchmark chức năng có cấu trúc; bổ sung batch billing, phiếu giấy và nhập dữ liệu. | Bản tổng hợp mô tả, chưa kiểm chứng sản phẩm/gói hiện hành. §8 dài và lặp lợi ích marketing; thiếu API, ma trận quyền và quy tắc đồng bộ. |
| <a id="s09"></a>[S09 — HomeID phía cư dân](<HomeID App/HomeID_Tham_khao_Phan_he_Cu_dan_Tinh_gon.md>) | Bản rút gọn từ `Pasted text.txt`; phí, yêu cầu/chat, thành viên, bản tin và dịch vụ. | Tách rõ §1–3 mô tả nguồn với §4–7 đề xuất; tốt cho đối chiếu hai phía. | Thiếu văn bản đầu vào; chưa xác nhận quyền chủ/thuê và tích hợp. Cùng họ nguồn với S08, không coi là xác nhận độc lập. |
| <a id="s10"></a>[S10 — SaLink/SaLink Pro](<SaLink App/SaLink_Tai_lieu_tham_khao_nghiep_vu_tinh_gon.md>) | Bản tổng hợp 2 PDF; tương tác, nhân khẩu, phí, kỹ thuật, checklist/ảnh/QR, tiện ích. | Truy vết trang rõ; tách tính năng giới thiệu và phần bổ sung/đề xuất. | PDF gốc không có; nhãn `[PDF]` chỉ được dẫn lại. S2 là tài liệu tính năng bổ sung, không chứng minh đã triển khai; §4–6 là đề xuất. |
| <a id="s11"></a>[S11 — Sity](<Sity App/Sity_Tong_quan_tham_khao_do_an_chung_cu_thong_minh.md>) | Bản tổng hợp PPTX 10 slide; 3 giao diện, phiên ghi số, xe/thẻ, tiện ích, dịch vụ và ý tưởng AI. | Có vị trí slide/ảnh và ghi rõ nhãn mơ hồ, dữ liệu UI minh họa. | Không có PPTX để đối chiếu; ảnh không chứng minh backend/API. §5–7 là thiết kế/luồng/ưu tiên đề xuất; BQT/BQL trong tên và slide chưa thống nhất. |
| <a id="s12"></a>[S12 — LOVAD](<Loevd App/Graphic_Smart-Building-Solutions.md>) | Infographic 2 trang về VMS/CCTV, parking, Access Control, thang máy, PCCC, mobile. Giữ nguyên tên folder `Loevd App`. | Bổ sung góc nhìn hệ thống an ninh/vật lý; dẫn trang 1 và 2. | Không có PDF, model thiết bị, giao thức, API, quy trình cấp quyền hay retention; các claim “tất cả/hoàn toàn/tức thì” chưa được kiểm thử. |

**Nguồn bổ sung từ RAR — cùng một đợt nghiên cứu, không phải các kiểm chứng độc lập:**

| ID / file gốc | Chủ đề / điểm mạnh | Độ tin cậy và giới hạn sử dụng |
|---|---|---|
| <a id="s13"></a>[S13 — Báo cáo Discovery](<Research ChatGPT/ChatGPT Research/outputs/01-bao-cao-discovery.md>) | 13 sản phẩm, 5 luồng và Top 5; ngày tự ghi 18/10/2026. | Hữu ích cho ngoại lệ và câu hỏi BA; chưa có phỏng vấn, tài khoản production hoặc test tích hợp. Top 5 là PROPOSAL. |
| <a id="s14"></a>[S14 — So sánh sản phẩm](<Research ChatGPT/ChatGPT Research/outputs/02-so-sanh-san-pham.md>) | HomeID, Building Care, Landsoft Control, CyHome, Resident, BuildingLink, Condo Control, Mygate, ADDA, Neigbrs, AppFolio, Buildium, Spaceflow. | Phân biệt tài liệu/claim/thiếu bằng chứng; không phải thị phần hoặc xếp hạng UX. Web/API chưa được mở lại trong đợt này. |
| <a id="s15"></a>[S15 — AI/Smart/IoT](<Research ChatGPT/ChatGPT Research/outputs/03-ai-smart-iot.md>) | Phụ thuộc tích hợp, 12 ý tưởng F01–F12, cách đánh giá và giới hạn simulator. | Trung bình cho khám phá; thông số, ngân sách, dataset size, baseline và ưu tiên đều là đề xuất, không phải cam kết. |
| <a id="s16"></a>[S16 — Thư viện tài liệu](<Research ChatGPT/ChatGPT Research/outputs/04-thu-vien-tai-lieu.md>) | URL PDF gốc, trang và phạm vi người nghiên cứu tự khai đã đọc. | Giữ link gốc; **không dùng trạng thái “đã tải” làm bằng chứng file có trong RAR**; xem §3. |
| <a id="s17"></a>[S17 — Sổ nguồn Markdown](<Research ChatGPT/ChatGPT Research/outputs/05-so-nguon.md>) | 64 mục URL, loại và cách tiếp cận/giới hạn. | Hữu ích truy vết tới nguồn ngoài; không phải 64 nội dung đã được xác minh lại ở TASK-001. |
| <a id="s18"></a>[S18 — README](<Research ChatGPT/ChatGPT Research/outputs/README.md>) | Chỉ mục gói và phương pháp tự khai. | Nguồn dẫn xuất; số “11 PDF” không khớp file thực nhận. |
| <a id="s19"></a>[S19 — Văn bản Landsoft](<Research ChatGPT/ChatGPT Research/outputs/Quản lý vận hành tòa nhà.txt>) | Bản trích 17 trang vận hành, có dấu `PAGE`. | Khớp văn bản S25 sau chuẩn hóa khoảng trắng; không phải SOP do BQL mục tiêu ban hành hay nguồn độc lập với S25. |
| <a id="s20"></a>[S20 — Sổ nguồn CSV](<Research ChatGPT/ChatGPT Research/outputs/so-nguon.csv>) | 64 dòng, thêm ngày truy cập và file sử dụng. | Các trường chung khớp S17; không đếm thêm 64 bằng chứng. |
| <a id="s21"></a>[S21 — So sánh CSV](<Research ChatGPT/ChatGPT Research/outputs/so-sanh-13-san-pham.csv>) | 13 dòng sản phẩm, dạng bảng của S14 §1. | Bản dẫn xuất, giữ nguyên nhãn D/C/? và giới hạn trong S14. |
| <a id="s22"></a>[S22 — Manifest](<Research ChatGPT/ChatGPT Research/outputs/tai-lieu/manifest.json>) | 12 bản ghi: 11 `downloaded`, 1 `unavailable`; URL, hash và số trang. | Xác nhận khớp hash/số trang cho 4 PDF có thật; còn 7 bản ghi `downloaded` thiếu file. Không chứng minh nguồn hoặc nội dung đúng. |
| <a id="s23"></a>[S23 — HomeID PDF](<Research ChatGPT/ChatGPT Research/outputs/tai-lieu/homeid-presentation.pdf>) | 17 trang; tr.6–8 tách công ty quản lý/Trưởng BQL/nhân viên; tr.11 UI cư dân. | Nguồn vendor cục bộ bổ sung S08/S09, cùng họ nguồn; chứng minh tài liệu có mô tả/ảnh, không chứng minh tính năng đang chạy. Tr.12 tự so sánh đối thủ không là bằng chứng độc lập. |
| <a id="s24"></a>[S24 — Landsoft tài chính PDF](<Research ChatGPT/ChatGPT Research/outputs/tai-lieu/landsoft-tai-chinh.pdf>) | 10 trang, ghi 31/07/2023; thu–chi, sổ quỹ, công nợ. | Tài liệu tham khảo vendor; hữu ích tìm đối tượng/chứng từ. Các mốc lưu trữ, công khai, kiểm toán ở tr.8 chưa có căn cứ áp dụng được xác minh. |
| <a id="s25"></a>[S25 — Landsoft vận hành PDF](<Research ChatGPT/ChatGPT Research/outputs/tai-lieu/landsoft-van-hanh.pdf>) | 17 trang; tr.8–15 vệ sinh, CSKH, nhà thầu, an ninh, kỹ thuật, tài chính, nhân sự/hành chính; tr.16 báo cáo. | Phạm vi cả chung cư/văn phòng/phức hợp. Là tham khảo nghiệp vụ và quảng bá Control, không phải đặc tả phần mềm hoặc quy trình hiện hành của S02. |
| <a id="s26"></a>[S26 — Bài RAG PDF](<Research ChatGPT/ChatGPT Research/outputs/tai-lieu/rag-lewis-2020.pdf>) | 19 trang; Patrick Lewis và cộng sự; bản lưu ghi arXiv v4, 12/04/2021, bài được gói dẫn năm 2020. | Đã đọc abstract/giới thiệu/phần đầu phương pháp tr.1–2; là nền tảng NLP, không là bằng chứng chatbot cư dân triển khai hoặc độ chính xác tại chung cư. |

## 3. Chất lượng nguồn và deduplication

Các quan sát dưới đây là **VERIFIED FACT về nội dung file**, không phải kết luận nghiệp vụ:

| Vấn đề | Vị trí và cách xử lý khi tổng hợp |
|---|---|
| Độ phủ S01 chưa khớp metadata | L12–15 ghi 39/80 trường có nội dung, gồm 36 câu nghiệp vụ/thông tin và 3 câu nhánh. Thân file có **39 tiêu đề câu hỏi, 38 đoạn trả lời, 2 nhánh RA/RB**, B11 trống; kết thúc ở tiêu đề phần C (L179–183). Không tự bổ sung nhánh thứ ba hoặc suy ra C trở đi đều trống trong Sheets. |
| S02 chênh nhân sự vệ sinh | Sơ đồ ghi **07** (L16), bảng chi tiết **01 tổ trưởng + 05 nhân viên, tổng 06** (L344–348). Không dùng số lượng này làm quy mô hệ thống. |
| S04 lặp nội bộ | §1 ở L3–42 xuất hiện lại dưới dạng gần trùng ở L59–98; §2 bắt đầu ở L44 rồi lại ở L100; L57 có câu bị nối vào tiêu đề. Gộp theo ý nghĩa một lần; giữ cả vị trí khi so khác biệt. |
| Hình/công thức không đọc được | S04/S05/S06 lần lượt có **71/29/31** tham chiếu `![][imageN]`, không có định nghĩa ảnh trong file; cả ba không có URL nguồn. Không khôi phục số, công thức hoặc đơn vị bị mất bằng suy đoán. |
| RAR thiếu PDF so với sổ tải | S16 L3/S18 L3 ghi 11 PDF; S22 có 11 bản ghi `downloaded`, nhưng RAR thực nhận chỉ có **4 PDF** S23–S26. Thiếu `mygate-brochure.pdf`, `mygate-updates-2025-08.pdf`, `brainbox-meera-tower.pdf`, `onvif-profile-m.pdf`, `mqtt-v5-standard.pdf`, `mimii-dataset-2019.pdf`, `building-faults-2019.pdf`. Không tuyên bố đã đọc chúng; không mở link hỏng cục bộ như bằng chứng. |

| Cụm trùng/bổ sung | Nguồn | Quyết định hợp nhất bằng chứng |
|---|---|---|
| Cư dân, phí, yêu cầu và thông báo | S03–S05, S08–S11; S01 có lời trả lời A/B | Mỗi ý chỉ ghi một lần trong synthesis; phân biệt lời khảo sát với mẫu thị trường. Không lấy số báo cáo lặp lại làm mức tin cậy. |
| Cùng sản phẩm, khác phía | S08 ↔ S09 | Bổ sung góc BQL/cư dân, không phải hai kiểm chứng độc lập. |
| Pháp lý, quỹ, SOP và AIoT | S04–S06 → S07 | S07 là bản tóm tắt; quay về báo cáo chi tiết để giữ điều kiện/ngoại lệ. Không coi 4 file là 4 bằng chứng. |
| Quy trình thực thi và benchmark | S02 ↔ S05/S10/S11 | S02 giúp tìm trách nhiệm, nhật ký, nghiệm thu; benchmark bổ sung QR, ảnh và phiên ghi số. Tính năng bổ sung chưa trở thành quy trình hiện hành. |
| Phần mềm vận hành và thiết bị | S08–S11 ↔ S12/S06 | Giữ hai lớp mô tả để khảo sát ranh giới; đăng ký/duyệt trên app chưa chứng minh thiết bị nhận hoặc thu hồi quyền. |
| Tiện ích cơ bản và mở rộng | S10 §1–3 | S1 tr.2 chỉ đăng ký–BQL xác nhận; S2 tr.1 bổ sung lịch trống/đặt slot. Không nâng mô tả cơ bản thành booking đầy đủ. |
| Báo cáo mới và dữ liệu dẫn xuất | S13–S18/S20–S22 | S13 tóm tắt S14/S15; S20/S21 là dạng CSV của sổ nguồn/ma trận. Không tính sự lặp này là đồng thuận độc lập. S19 là trích văn bản S25, không là một quy trình khác. |
| Bổ sung có giá trị, chưa đổi baseline | S13 §4; S15 §2–4; S23–S25 | Bổ sung ngoại lệ booking–access, event/incident, hàng chờ đối soát và chứng từ vendor. Trùng domain/ý tưởng cũ thì chỉ bổ sung điều kiện và nguồn; không nhân bản module hay kế thừa Top 5. |

Mâu thuẫn và các diễn giải chưa được chọn được lưu tại [03-gaps-and-decisions.md](03-gaps-and-decisions.md).

## 4. Tài liệu gốc của đợt đầu vẫn chưa có

| Tên giữ nguyên theo nguồn | Truy vết đang có / trạng thái |
|---|---|
| `Quy trình làm việc BQL.docx` (tên theo yêu cầu TASK-001) | Không có; S02 là bản Markdown tham khảo. Nếu có DOCX, ưu tiên đối chiếu phiên bản/ngày/biểu mẫu trước khi xác nhận quy trình. |
| `TINH-NANG-PHAN-MEM-QL_Salink_PTDA.pdf` — 8 trang | S10 §0 và ma trận L289–303: cư dân tr.1–2; khảo sát tr.3–4; nhật ký/dashboard tr.4–5; phí/thanh toán tr.5–6; bảo trì/checklist/ghi số tr.6–8. |
| `PMSS_KNGROUP.pdf` — 4 trang | S10 §3: booking tr.1; báo cáo CĐT tr.2; sửa chữa riêng tr.3; cho thuê/OTA/chatbot tr.4. |
| `Graphic_Smart-Building-Solutions.pdf` — 2 trang | S12 §1/§3: camera/danh mục tr.1; §2: hệ an ninh/mobile tr.2. |
| `_Sity-Introduction-Ban-Quản-Trị.pptx` — 10 slide | S11 §9.2: giới thiệu slide 2–3; UI 3–5; cư dân 6; CMS BQL 7; nhân viên 8. |
| `Pasted text.txt` | S09 front matter và §8; không có bản để đối chiếu. |

Các PDF được S10/S12 nhắc tới vẫn chưa có bản gốc/URL tải trong nguồn cũ; không tạo link giả. **4 PDF khác vừa bổ sung** đã có link cục bộ S23–S26; URL gốc được giữ trong S16/S22. Bảy PDF thiếu khỏi RAR đã liệt kê ở §3; `spaceflow-energy-whitepaper.pdf` là trường hợp riêng được S22 ghi `unavailable`, không tính vào 7 file đó.

## 5. Liên kết nguồn ngoài được kế thừa, chưa mở

- S01 §Thông tin bản xuất: [Google Sheets khảo sát, tab và dòng nguồn](https://docs.google.com/spreadsheets/d/1BPlc5w4mCuyaOe84zW-wsY4JSAm35f_IUC-ErPQsN5w/edit?gid=1510089924#gid=1510089924).
- S08 L100/L462: [HomeID phía BQL](https://homeid.asia/ung-dung-homeid-ban-quan-ly-chung-cu/) và [HomeID phía cư dân](https://homeid.asia/ung-dung-giao-tiep-cu-dan-homeid-112/). Link ảnh trong S08 được giữ nguyên tại file gốc.
- S03 **§Danh mục nguồn trọng yếu có URL, L754–785** giữ danh mục pháp luật, tiêu chuẩn, vendor và bài nghiên cứu. Đây là điểm bắt đầu cho lần xác minh sau; token trích dẫn hoặc nhãn “official” trong báo cáo không chứng minh trang đã được đọc ở TASK-001.
- Gói bổ sung: S17/S20 giữ 64 mục URL; S16/S22 giữ URL PDF. Các kết quả truy cập, 403/404, giá và tình trạng sản phẩm trong gói là lời người nghiên cứu tại thời điểm tự khai; không được kiểm tra Internet lại trong lần cập nhật này.

Đọc tiếp: [02-discovery-synthesis.md](02-discovery-synthesis.md) → [03-gaps-and-decisions.md](03-gaps-and-decisions.md).
