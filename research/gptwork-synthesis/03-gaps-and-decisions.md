# TASK-001 — Gaps and decisions

**DRAFT — NOT APPROVED** · 18/10/2026 · Tất cả quyết định bên dưới: **OPEN**

Quy ước nguồn/nhãn theo [01-source-inventory.md](01-source-inventory.md); domain và rule candidates theo [02-discovery-synthesis.md](02-discovery-synthesis.md). Các cách làm khác nhau có thể thuộc nhiều dự án hoặc điều kiện khác nhau; không ép thành một quy tắc chung.

## 1. Mâu thuẫn, khác biệt và nguy cơ diễn giải sai

Các phát biểu nguồn trong bảng là **SOURCE CLAIM**; hướng xác minh là **PROPOSAL**, chưa phải kết luận pháp lý hoặc lựa chọn thiết kế.

| ID | Hai phía bằng chứng / vấn đề | Kết luận hiện tại và việc cần xác minh |
|---|---|---|
| C01 — Nhịp cập nhật cư dân | [S02] L52 nêu rà soát 3 tháng/lần; [S01] A6 nêu cập nhật khi có bất kỳ thay đổi. | Có thể là rà soát định kỳ cộng cập nhật phát sinh, không nhất thiết loại trừ nhau. Xác minh sự kiện kích hoạt, chủ trách nhiệm và lần rà soát gần nhất. |
| C02 — Hiệu lực và quyền hồ sơ | [S01] A3b chọn kết thúc hiệu lực/giữ lịch sử/liên kết hồ sơ mới; A4d chỉ nói “hồ sơ … xuyên suốt”, không nêu ai được ngừng hiệu lực. | Chưa kết luận được quyền kết thúc quan hệ cư trú, quyền tài khoản hoặc xóa hồ sơ. Tách ba khái niệm và xác nhận từng quyền; không suy ra cư dân cũ luôn còn quyền xem. |
| C03 — Thu tiền điện | [S07] L15 khẳng định cư dân trả EVN, BQL không thu; [S04] §4.1, L156 có ngoại lệ; [S01] B1/B2c vẫn chọn điện thuộc hạng mục BQL quản lý. | Bản tóm tắt làm mất điều kiện. Cần phân biệt điện căn hộ, điện chung, khối thương mại và thu hộ theo dự án/thời kỳ/hợp đồng. Chưa chọn loại điện để tính phí. |
| C04 — Đóng thiếu/đóng dư | [S01] B8a chọn cả ghi thực thu–giữ nợ, chờ đủ mới ghi, bù dư; B8b có nhiều cách xử lý dư. [S07] L18 đề xuất gạch nợ từng phần. | Không dùng lựa chọn nhiều đáp án làm một chính sách tự động. Hỏi điều kiện áp dụng, thứ tự phân bổ và người được duyệt từng ca. |
| C05 — Sửa sau phát hành | [S01] B9a: thu hồi/hủy và phát hành lại; [S03] L146/L256 đề xuất giữ giao dịch đã ghi sổ, sửa bằng điều chỉnh/đảo. | Chưa chắc mâu thuẫn: hủy thông báo và điều chỉnh bút toán là hai đối tượng khác nhau. Làm rõ trước/sau thu tiền, trước/sau khóa kỳ, liên kết chứng từ cũ–mới và xử lý tiền đã thu. |
| C06 — Quá hạn phí và khóa nước | [S02] L50–51 nêu khóa nước sau hạn; [S04] L180 cảnh báo tranh chấp khi không tách tiền nước/phí quản lý; [S03] L695–696 ghi policy chưa xác minh. | Đây là điểm có ảnh hưởng lớn, **chưa có căn cứ chấp nhận thành yêu cầu**. Cần kiểm tra quy trình còn áp dụng, hợp đồng/nội quy, thẩm quyền và căn cứ pháp lý hiện hành. Không biến nhắc nợ thành tự động cắt dịch vụ. |
| C07 — Quỹ và chứng từ giải ngân | [S04] L225 đề xuất “2 thực thể/sổ cái”; [S06] L48 đề xuất 3 luồng gồm thù lao BQT. [S07] L11 yêu cầu 4 chứng từ, nhưng [S06] L25/L54 nêu ngoại lệ bảo trì đột xuất. | Tách mục đích nguồn tiền, thẩm quyền và điều kiện giải ngân khỏi số bảng/sổ cái. Không áp cổng 4 chứng từ vô điều kiện hoặc mặc định quỹ bảo trì nằm trong sản phẩm. |
| C08 — Khảo sát và biểu quyết | [S04] L229 đề xuất Hội nghị trực tuyến; [S06] L31/L60 nêu điều kiện hạn chế trực tuyến; [S10] L120 phân biệt khảo sát và biểu quyết. | Chưa xác nhận căn cứ/hiệu lực pháp lý hoặc nhu cầu của dự án. Không gán phiếu app thành nghị quyết hợp lệ; xác minh loại hội nghị, tư cách/ủy quyền, mẫu số, trọng số và hình thức. |
| C09 — Pháp luật và “bắt buộc phần mềm” | [S02] L25 viện dẫn 08/2005/NĐ-CP; [S06] L101/111 nêu NĐ13/2023 về dữ liệu cá nhân; [S03] L489–513 nêu các văn bản/sửa đổi mới hơn. S04/S06 chuyển nhiều nghĩa vụ thành schema/chữ ký/phần mềm “bắt buộc”. | Tất cả thông tin hiệu lực và diễn giải luật vẫn là lời nguồn. Cần văn bản gốc đang áp dụng, đúng điều/khoản/đối tượng/ngoại lệ; không coi một thiết kế kỹ thuật là yêu cầu do luật quy định. SLA 7/15 ngày trong nghiên cứu không tự áp cho mọi ticket kỹ thuật. |
| C10 — Tự động hóa và phạm vi công nghệ | [S03] L244–245/L267 giữ AI gợi ý, người duyệt; [S05] L82 nói tự động hóa hoàn toàn điều phối. [S06] L110–112 ưu tiên AIoT/PdM; [S07] L58–76 lại software-first/hardware-optional; S07 L61 gọi Modular Monolith “bắt buộc”. | Các báo cáo có định hướng khác nhau, chưa có quyết định dự án. Không kế thừa MVP, 3 mũi nhọn, kiến trúc, mô hình AI hoặc stack. Xác nhận mục tiêu, dữ liệu, nguồn lực và quyền AI trước. |
| C11 — Claim tuyệt đối và ngoại lệ dữ liệu | [S05] L73 coi chỉ số mới nhỏ hơn cũ chắc chắn sai; [S11] L194 nêu thay/quay vòng đồng hồ. [S05] L87–99 và [S12] §1–2 có claim chống gian lận/cảnh báo/tương thích tuyệt đối. | Cần kịch bản ngoại lệ và kiểm thử thực tế. Không sao chép accuracy, False Acceptance Rate = 0%, ngưỡng Z-score/200%, SLA 5 phút hoặc chi phí prototype thành cam kết. QR/checkpoint chưa tự chứng minh hiện diện; anomaly score không đồng nghĩa accuracy. |
| C12 — Gói nguồn chưa đủ như mô tả | [S16] L3/[S18] L3 và [S22] ghi đã tải 11 PDF. **VERIFIED FACT về gói nhận:** chỉ có 4 PDF; 7 file `downloaded` vắng mặt (file 01 §3). | Chưa thể xác minh lại ảnh Mygate, case BrainBox, PDF ONVIF/MQTT/MIMII/FDD từ gói này. Giữ các nhận định tương ứng là SOURCE CLAIM; nếu cần dùng sâu, lấy đúng bản gốc và đối chiếu hash/trang. Không sửa manifest nguồn hoặc tải bù để che chênh lệch. |
| C13 — Mốc tài chính trong brochure cũ | [S24] tr.8 (tài liệu ghi 31/07/2023) nêu lưu biên lai ít nhất 6 năm, công khai 3 tháng/lần và kiểm toán nếu trên 50 căn; [S04] L214 nói không có điều kiện kiểm toán cứng cho mọi chung cư nếu HNNCC không yêu cầu. | Chỉ xác nhận brochure **có viết** các mốc trên; chưa xác minh đúng pháp luật/địa bàn/loại nhà/thời kỳ. Không đặt retention, lịch công khai hoặc ngưỡng kiểm toán từ brochure. Cần căn cứ gốc và xác nhận của người có chuyên môn. |

**Lỗi nguồn cần sửa trước khi nâng độ tin cậy:** khảo sát không khớp độ phủ bản xuất; nhân sự vệ sinh 7/6; S04 lặp; S04–S06 mất công thức và thiếu danh mục dẫn nguồn. Chi tiết/vị trí ở **file 01 §3**; không sửa bản gốc trong TASK-001.

## 2. Câu hỏi khảo sát tiếp theo và bằng chứng cần lấy

Đây là đề xuất kế hoạch thu thập, không phải yêu cầu người dùng phải trả lời ngay. Người cung cấp/ra quyết định trong bảng là **vai trò đề nghị**, chưa xác nhận nhân sự phụ trách.

| ID | Câu hỏi có thể đưa thẳng vào buổi BA | Người/bằng chứng đề nghị | Liên quan |
|---|---|---|---|
| Q01 — Nguồn và bối cảnh | KS-001 phản ánh một hay nhiều dự án/thời kỳ? Bản xuất có thiếu phần C trở đi/câu chọn nhánh không? S02 tên dự án, phiên bản, ngày áp dụng, người duyệt và các phần đã bỏ là gì? | Chị Lisa Ha/người giữ nguồn; đối chiếu Forms/Sheets và DOCX nếu có; xin biểu mẫu hiện dùng đã ẩn danh. | [S01] metadata/L179–183; [S02] L1–25; lỗi nguồn file 01 §3. |
| Q02 — Bài toán và tổ chức | Ai là bên cần hệ thống, ai có quyền chấp thuận nghiệp vụ? Loại chung cư, địa bàn, số tòa/căn, đơn vị vận hành và quan hệ BQL–BQT–CĐT hiện tại? Ba kết quả cần cải thiện và cách đo? | Chủ nhiệm đề tài/giảng viên/người đại diện nghiệp vụ; bối cảnh dự án, hợp đồng vận hành, mục tiêu đo được. | [S03] L634–655; [S07] L3–4 chỉ là định vị đề xuất. |
| Q03 — Phí và chỉ số | Diện tích nào, đơn giá/hiệu lực/thuế/làm tròn nào? Điện/nước do ai thu? Xử lý đổi giá, thiếu/thay/quay vòng đồng hồ, căn trống, chuyển nhà giữa kỳ, phí chung và tranh chấp chỉ số ra sao? | Kế toán + kỹ thuật + người duyệt; thông báo phí, biểu giá có hiệu lực, bảng chỉ số tổng/nhánh và ví dụ tính lại được. | D02/R03–R04; C03/C11; [S01] B1–B5, B9. |
| Q04 — Tiền và công nợ | Khi nào ghi thực thu, khi nào phân bổ giảm nợ? Thứ tự phân bổ/hoàn/bù dư do ai quyết? Diễn đạt lại B8d: **tiền của căn A đã ghi vào căn B, trước/sau khóa kỳ sửa và duyệt thế nào?** Hủy thông báo đã có thanh toán xử lý ra sao? | Kế toán/thủ quỹ + người duyệt; giao dịch/sao kê ẩn danh, phiếu thu, công nợ trước–sau và chứng từ điều chỉnh. | D03/R05–R08; C04–C06; [S01] B6–B10, đặc biệt B8d chưa trả lời được. |
| Q05 — Quan hệ và quyền dữ liệu | Ai xác minh chủ/thuê/ở cùng, đồng sở hữu hoặc nhiều căn? Khi chuyển đi, ngừng quan hệ/tài khoản/thẻ vào lúc nào? Cư dân mới/cũ được xem phí và lịch sử nào? Vai trò BQT/CĐT trong các lựa chọn khảo sát khác nhau ra sao? | Hành chính/CSKH + BQL + đại diện chủ/thuê; hồ sơ biến động và ma trận thao tác tạo–duyệt–sửa–kết thúc–xem/xuất. | D01; C01–C02; [S01] A1–A8. |
| Q06 — Yêu cầu và khẩn cấp | Ai tiếp nhận/phân công/đóng/mở lại? Khi cư dân không xác nhận, nhà thầu chờ vật tư hoặc nhiều căn báo cùng sự cố thì làm gì? SLA phản hồi khác xử lý thế nào, tính giờ/ca/ngày nghỉ ra sao? Ca khẩn đi qua kênh nào? | CSKH, kỹ thuật, bảo vệ, BQL và cư dân; Phiếu Yêu Cầu Sửa Chữa, ca xử lý thực tế, ảnh/biên bản nghiệm thu và nhật ký bàn giao. | D04; C09–C10; [S02] L181–199/L315–337; S01 chưa có câu trả lời phần C. |
| Q07 — Tài sản và dịch vụ hiện trường | Danh mục phần chung/riêng, bảo hành, chu kỳ/checklist còn hiệu lực? Ai giám sát và nghiệm thu nhân viên/nhà thầu? Chi phí thuộc vận hành, bảo trì hay cư dân trong từng ca? Vệ sinh/cảnh quan dùng biểu mẫu và định mức nào? | Kỹ thuật/BQL/nhà thầu; danh mục thiết bị, tài liệu nhà cung cấp, kế hoạch và checklist đã duyệt, sổ giao ca, hợp đồng dịch vụ. | D05; C07; [S02] L129–175/L203–393; [S05] §2.2. |
| Q08 — Cổng, xe, thi công, tiện ích | Quy trình nào đang có thật: khách, shipper, chuyển đồ, thi công, cấp/thu hồi thẻ, chỗ xe, booking? Ai quyết tại chốt khi mất mạng? Khi đổi/hủy booking sau cấp quyền, ai thu hồi và làm sao biết controller đã nhận? Slot/quota, sức chứa, thời gian đệm, phí/cọc/hủy và trách nhiệm nhà cung cấp là gì? | Bảo vệ/BQL/cư dân; biểu mẫu, nội quy, nhật ký, danh mục thiết bị/tiện ích và thỏa thuận nhà cung cấp; thử ca đổi/hủy/offline nếu có tích hợp. | D07–D08; [S10] §2–3; [S11] §6.4–6.6; [S13] §4.3/[S15] F04; chưa có khảo sát xác nhận. |
| Q09 — Truyền thông và dữ liệu cá nhân | Ai phát thông báo, tới ai, qua kênh nào; khi không có app/không nhận được thì xử lý thế nào? Dữ liệu nào thật sự cần thu, ai xem/xuất, giữ bao lâu và bàn giao khi đổi đơn vị vận hành? Ai được xem/trích camera hoặc dùng sinh trắc học? | BQL + người chịu trách nhiệm dữ liệu; mẫu thông báo, quy chế truy cập/lưu trữ/bàn giao, căn cứ xử lý dữ liệu và xác minh pháp lý. | D06; [S01] B10b; [S08] §7; [S12] §2.10; [S03] L523–544. |
| Q10 — Governance và pháp lý | Có nhu cầu quản lý quỹ bảo trì, chi phí BQT, hồ sơ bàn giao/hội nghị không, hay chỉ theo dõi hoạt động? Quyền và ngoại lệ duyệt nào thực sự áp dụng? Thời hạn 7/15/20 ngày, chứng từ, biểu quyết, retention, công khai và điều kiện kiểm toán có đúng văn bản hiện hành/loại nhà này không? | BQT/BQL/CĐT và người có chuyên môn pháp lý; văn bản gốc đúng phiên bản, nghị quyết, hợp đồng, quy chế, hồ sơ ngân hàng. | D06; C06–C09/C13; [S04] §5–6; [S06] L11–61; [S24] tr.8; chưa xác minh Internet. |
| Q11 — Tích hợp và “smart” | Hệ thống nào giữ dữ liệu gốc? API cho đọc hay ghi, đúng phiên bản/license và được cấp quyền chưa? Thiết bị/sự kiện có thời gian, đơn vị, chất lượng, tần suất đo nào; xử lý trùng, đến muộn, im lặng và xác nhận phục hồi ra sao? Có dữ liệu AI hợp lệ; người duyệt, fallback và giới hạn tự động hóa là gì? | Đầu mối hệ thống + chủ dữ liệu + nhóm đề tài; đặc tả/file mẫu, quyền kết nối, dữ liệu ẩn danh, danh mục thiết bị và thử ca lỗi. | File 02 §4–5/§7; C10–C12; [S03] L361–374/L691–709; [S15] §2/F05. |
| Q12 — Nguồn lực và chất lượng | Nhóm, lịch, ngân sách, rubric, giao diện và môi trường demo/pilot? Quy mô đồng thời, vùng mất sóng, thời gian phản hồi/khôi phục và KPI nào? Với “smart”, baseline, bộ kiểm thử độc lập và lỗi nghiệp vụ quan trọng là gì; dữ liệu thật/công khai/synthetic và phần chưa chứng minh bằng simulator được ghi riêng thế nào? | Nhóm đề tài/giảng viên/BQL; ràng buộc thực tế, đo hiện trường và tiêu chí thành công. Số mẫu, chi phí và NFR trong báo cáo vẫn là đề xuất. | [S03] L247–267/L634–655; [S04] L144–148; [S11] §8; [S15] §4. |

## 3. Decision register — chưa chọn phương án

Tất cả **OPEN**. Người quyết định là vai trò đề nghị; quyền phê duyệt thực tế cần xác nhận ở Q02. Không dùng sự im lặng hoặc nội dung “MASTER BRIEF” để thay quyết định.

| ID | Quyết định còn thiếu | Cần làm rõ từ | Vai trò đề nghị quyết định | Ảnh hưởng tới BA/boundary |
|---|---|---|---|---|
| DEC01 | Đơn vị/chung cư tham chiếu, mục tiêu, prototype học thuật hay pilot; một tòa/cụm hay nhiều dự án. | Q01–Q02/Q12 | Nhóm đề tài + giảng viên + đại diện nghiệp vụ | Context, stakeholders, phạm vi dữ liệu và mức xác thực cần có. |
| DEC02 | Phạm vi tài chính, quỹ, governance và trách nhiệm với ERP/kế toán bên ngoài. | Q03–Q04/Q10 | Đại diện nghiệp vụ + người phụ trách tài chính/BQT theo thẩm quyền | Phân biệt tính phí/công nợ với kế toán, quỹ bảo trì, thanh toán và quyết định pháp lý. |
| DEC03 | Luồng và quyền áp dụng: cư trú, tài chính, ticket, nhà thầu, chốt bảo vệ, tiện ích; các ngoại lệ và nghiệm thu. | Q03–Q10 | Chủ quy trình tương ứng | Business rules, handoffs, ranh giới trách nhiệm; chưa phải RBAC/SRS đã duyệt. |
| DEC04 | Bên giữ bản chính dữ liệu; tích hợp nào cần, chiều trao đổi, thủ công/file/mô phỏng/sandbox/thật và quyền truy cập. | Q05/Q09/Q11 | Chủ dữ liệu + đầu mối hệ thống + nhóm đề tài | System of record, external actors/interfaces, giới hạn đồng bộ và điều khiển thiết bị. |
| DEC05 | Mục tiêu “smart”, dữ liệu/hardware đủ dùng, cơ chế con người và tiêu chí đánh giá; chưa chọn công nghệ. | Q06/Q11–Q12 | Nhóm đề tài + giảng viên + chủ quy trình | Chứng minh giá trị, phân biệt giả lập và vận hành thật, mức tự động hóa được phép. |
| DEC06 | Tiêu chí thành công, nguồn lực, kênh tác nghiệp, chất lượng/riêng tư/lưu trữ và yêu cầu làm việc khi mất kết nối. | Q02/Q09/Q12 | Nhóm đề tài + giảng viên + đại diện nghiệp vụ | Điều kiện để đánh giá phạm vi và yêu cầu; chưa quyết architecture/stack. |

## 4. Handoff cho Claude Code

- **Có thể bắt đầu BA ở mức khám phá:** chuẩn hóa glossary, phân biệt actors, vẽ context/boundary **ứng viên có nhãn TBD**, mô tả quy trình nguồn và tìm handoff/ngoại lệ. D01–D08 không phải danh sách module được duyệt.
- Truy vết theo `Sxx + mục/dòng → Dxx/Rxx hoặc ý tưởng → Qxx/Cxx → DECxx`. Giữ nhãn SOURCE CLAIM/ASSUMPTION/PROPOSAL cho đến khi có bằng chứng/xác nhận tương ứng; lưu người xác nhận, ngày, phạm vi và phiên bản nguồn.
- Tách **as-documented** (S02), **as-reported** (S01), **benchmark** (mô tả sản phẩm) và **to-be proposal**. Chưa đủ căn cứ gọi bất kỳ phần nào là as-is đã xác thực của dự án mục tiêu.
- Khi mở một claim pháp lý hoặc số liệu công nghệ có ảnh hưởng lớn, kiểm tra nguồn gốc trước khi dùng để quyết định. Ghi kết quả xác minh mới thành mục bổ sung riêng với URL/tài liệu, điều/trang, ngày đọc và điều kiện áp dụng; không sửa nghĩa nguồn cũ hoặc xem đồng thuận AI là xác minh.
- Chỉ chốt phần phụ thuộc sau khi quyết định liên quan được người có thẩm quyền xác nhận. Các câu hỏi còn mở không ngăn khảo sát/BA tiếp tục, nhưng bộ này **chưa là baseline để chốt MVP, SRS, module, architecture, stack hoặc triển khai**.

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
[S15]: 01-source-inventory.md#s15
[S16]: 01-source-inventory.md#s16
[S18]: 01-source-inventory.md#s18
[S22]: 01-source-inventory.md#s22
[S24]: 01-source-inventory.md#s24
