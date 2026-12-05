<!--
Dàn ý Chương 7 (W3, THESIS-01). Mục tiêu 12–18 trang.
Nguồn: docs/reports/fr-test-matrix-v0.1.md (§1–§3), docs/reports/online-test-0512.md, docs/plan/qa-findings-0312.md,
docs/reports/restore-drill-0112.md, docs/reports/a1-evaluation-v0.1.md, apps/api/src/modules/ai/kb/evaluation.md (A2),
docs/analysis/a3-evaluation-v0.1.md, docs/evaluation/ocr-synthetic-v0.1.md, docs/poc/poc-results-v0.1.md, D-137, D-156.
- Mở đầu: nối từ chương 6.
- Chiến lược và cổng kiểm thử: các tầng (fig:cong-kiem-thu); độ phủ FR (fig:phu-fr, bảng)
- Kết quả kiểm thử hệ thống: DEMO và kiểm thử online (bảng); QA (fig:qa-muc-do); phi chức năng
- Đánh giá AI và OCR: A1 (fig:a1), A2 (bảng), A3 (fig:a3), OCR (fig:ocr)
- Thảo luận: điểm mạnh; điểm yếu và mối đe dọa đối với kết luận
- Tiểu kết dẫn sang chương 8.
-->

# Đánh giá và thảo luận

Chương 6 đã mô tả hệ thống được hiện thực và đưa lên mạng như thế nào. Chương này đánh giá hệ thống đó theo bốn hướng: chiến lược kiểm thử và mức phủ yêu cầu chức năng, kết quả kiểm thử hệ thống và QA, các phép đo cho phần AI và OCR, và cuối cùng là thảo luận về điểm mạnh, điểm yếu. Toàn bộ số liệu đo trên dữ liệu tổng hợp (D-022, D-116); chưa có cư dân hay ban quản lý thật dùng hệ thống, nên chương này không đánh giá mức hài lòng hay hiệu quả vận hành thực tế.

## Chiến lược và cổng kiểm thử

### Các tầng kiểm thử

Chiến lược kiểm thử gồm bốn tầng xếp từ nền lên, kèm các cổng chặn hoặc ghi nhận kết quả, như [@fig:cong-kiem-thu] minh họa. Tầng một là test đơn vị và tích hợp: phía API có 77 tệp với khoảng 899 ca chạy trên PostgreSQL 17 thật, phía web có 46 tệp với khoảng 319 ca chạy trên jsdom với API giả. Tầng hai là bộ kiểm quyền NT-A gồm 5 tệp và 58 ca, dùng fixture kỳ vọng độc lập với mã Policy.

![Các tầng kiểm thử và cổng chất lượng](../figures/w3/ch7-test-gates.svg){#fig:cong-kiem-thu}

Tầng ba là kịch bản đầu cuối bằng Playwright [@ref:playwright]: 13 tệp spec trong đó có các kịch bản DEMO-01 đến DEMO-09 bám theo tiêu chí thành công của SRS, chạy trên Chromium với cơ sở dữ liệu riêng. Tầng bốn là kiểm thử trên môi trường online ngày 05/12/2026. Hai tầng đầu nằm trong cổng của pull request (job `checks`), tầng ba chỉ chạy khi đẩy vào `main` (D-137), còn tầng bốn chạy tay sau mỗi lần deploy.

Cách tách này có đánh đổi mà nhóm chủ động chọn trong đợt nước rút. Phiên làm việc không chạy test cục bộ, nên mỗi pull request phụ thuộc vào CI để biết kết quả. Đổi lại, nhóm tránh được thời gian chờ kéo dài trên máy cá nhân và có một nguồn bằng chứng duy nhất cho việc hợp nhất. Review chéo bổ sung cho test ở những chỗ rủi ro nhất: mọi thay đổi về xác thực, Policy và tiền (PAY, FEE) do mô hình Opus review.

### Độ phủ yêu cầu chức năng

Để biết yêu cầu nào đã có test, nhóm lập bảng đối chiếu FR sang test (bản nháp ngày 01/12/2026, trên commit `534d109`, chưa được người dùng duyệt). Cách làm là mỗi nhóm module giao cho một lượt đọc, lượt đọc mở thân ca test, so với tiêu chí chấp nhận của SRS rồi ghi 1 đến 3 bằng chứng mạnh nhất dưới dạng tệp và dòng. Sau đó một script kiểm lại mọi trích dẫn: tệp phải tồn tại và dòng phải chứa đoạn được trích.

Kết quả tổng hợp ở [@tab:phu-fr] và [@fig:phu-fr]. Trong 146 yêu cầu, 82 có test đủ các vế chính, 57 chỉ có test một phần, 3 chưa có test và 4 yêu cầu FR-SIM bị cắt cùng lát S20. Nhóm AI có tỷ lệ đủ cao nhất (14 trên 16), còn nhóm cấu hình (CFG), kiểm toán (AUD) và thông báo (NTF) có nhiều yêu cầu chỉ phủ một phần.

Bảng: Trạng thái bằng chứng kiểm thử theo nhóm yêu cầu chức năng {#tab:phu-fr}
| Nhóm | Tổng | Có test | Một phần | Chưa có | Cắt |
|---|---|---|---|---|---|
| RES (cư dân, cư trú) | 16 | 5 | 11 | 0 | 0 |
| AUTH (xác thực, quyền) | 7 | 4 | 3 | 0 | 0 |
| CFG (cấu hình) | 2 | 0 | 2 | 0 | 0 |
| FEE (phí) | 11 | 6 | 4 | 1 | 0 |
| MTR (chỉ số) | 9 | 6 | 3 | 0 | 0 |
| PAY (thanh toán, công nợ) | 18 | 10 | 8 | 0 | 0 |
| TKT (phản ánh) | 10 | 3 | 7 | 0 | 0 |
| EMG (sự cố khẩn) | 5 | 4 | 1 | 0 | 0 |
| MNT (bảo trì) | 9 | 7 | 2 | 0 | 0 |
| QR (ra vào) | 12 | 9 | 2 | 1 | 0 |
| NTF (thông báo) | 8 | 3 | 5 | 0 | 0 |
| AMN (tiện ích) | 9 | 7 | 2 | 0 | 0 |
| AUD (nhật ký) | 7 | 2 | 5 | 0 | 0 |
| AI | 16 | 14 | 2 | 0 | 0 |
| OCR | 3 | 2 | 0 | 1 | 0 |
| SIM (IoT giả lập) | 4 | 0 | 0 | 0 | 4 |
| Cộng | 146 | 82 | 57 | 3 | 4 |

![Trạng thái bằng chứng kiểm thử theo nhóm yêu cầu chức năng](../figures/w3/ch7-fr-coverage.svg){#fig:phu-fr}

Con số này cần đọc kèm giới hạn của phương pháp. Script chỉ chứng minh rằng trích dẫn tồn tại, không chứng minh test bao đủ mọi vế Given, When, Then. Nhóm soát tay 14 dòng có trích dẫn mỏng và hạ một dòng xuống «một phần»; các dòng «có test» còn lại chưa được soát tay, nên trạng thái của chúng là đánh giá sơ bộ. Ba yêu cầu chưa có test là FR-FEE-01 (điện căn hộ tắt mặc định), FR-QR-12 và FR-OCR-03, hai yêu cầu sau có tiêu chí kiểm bằng rà soát chứ không bằng test.

## Kết quả kiểm thử hệ thống

### Kịch bản DEMO và kiểm thử online

Ngày 05/12/2026, trước giờ đóng băng, nhóm chạy kiểm thử trên môi trường online bằng Playwright điều khiển Chromium từ một máy ở Việt Nam, đi qua Cloudflare. Phép kiểm gồm duyệt hết các mục menu của 10 vai, chạy lại các spec DEMO trên staging và gọi API chéo vai. Môi trường lúc đó chạy image `sha-ec2e4fa1114d`; đăng nhập chỉ thực hiện trên staging, còn prod chỉ được kiểm khói không đăng nhập.

Kết quả là 15 luồng, trong đó 9 luồng Đạt, 6 luồng Đạt có lưu ý và không luồng nào Lỗi. [@tab:online] tóm tắt các luồng chính. Các lưu ý đều là lỗi giao diện nhỏ (QA-45 đến QA-48) hoặc hạn chế của phép đo, ví dụ bước đọc dòng `authz.denied` trong cơ sở dữ liệu bị bỏ vì môi trường online không cấp quyền truy cập cơ sở dữ liệu.

Bảng: Kết quả các luồng chính của kiểm thử online ngày 05/12/2026 {#tab:online}
| Luồng | Kết quả | Ghi chú |
|---|---|---|
| Kiểm khói staging và prod | Đạt | `/api/v1/ready` trả 200; header bảo mật có đủ; `http://` chuyển 301; `/api/v1/auth/me` trả 401 |
| Đăng nhập và mở mọi mục menu của 10 vai | Đạt có lưu ý | Không có lỗi 5xx hay lỗi JS; tràn ngang không xảy ra ở 390 px |
| Đổi mật khẩu bắt buộc lần đầu | Đạt | API nghiệp vụ trả 403 cho tới khi đổi xong |
| Kịch bản DEMO-01 (phát hành phí) | Đạt có lưu ý | Dự thảo, trình, kiểm, duyệt, phát hành 59 phiếu trong 7,7 giây |
| Kịch bản DEMO-02 đến DEMO-08 | Đạt hoặc đạt có lưu ý | Mỗi spec chạy 16 đến 66 giây; A3 không chạy vì seed online thiếu lịch sử chỉ số |
| Kịch bản DEMO-09 (VietQR giả lập) | Đạt | Giả lập chuyển thiếu 1.000 đ sinh ngoại lệ `UNDERPAID` |
| Phân quyền chéo qua API | Đạt | 38 lệnh gọi sai vai đều bị từ chối bằng 403 hoặc 404 (một lệnh nhận 400 vì kiểm dữ liệu chạy trước quyền) |
| PWA | Đạt | Service worker kích hoạt, manifest và icon trả 200 |
| Thời gian phản hồi | Đạt | API 100 đến 420 ms, không request nào quá 2 giây |

Phép kiểm này chưa bao phủ camera và điện thoại thật, Safari trên iOS, webhook SePay, nhiều người dùng đồng thời và hiệu năng dưới tải. Những phần đó nằm trong danh sách chưa làm của chương 8. Cũng cần lưu ý phép kiểm đã thay đổi dữ liệu staging, ví dụ phát hành hai lô phí kỳ 2026-10, nên staging không còn nguyên trạng seed ban đầu.

### Kết quả QA

Song song với kiểm thử online, đợt QA bám các kịch bản DEMO (từ 03/12/2026) ghi nhận 50 phát hiện. QA-01 đến QA-44 đến từ chạy spec và bấm thử, QA-45 đến QA-49 từ kiểm thử online ngày 05/12, còn QA-50 từ đọc mã. Theo mức độ, có 4 phát hiện Chặn, 11 Cao, 14 Vừa và 21 Thấp ([@fig:qa-muc-do]).

![Phân bố 50 phát hiện QA theo mức độ nghiêm trọng](../figures/w3/ch7-qa-severity.svg){#fig:qa-muc-do}

Đến ngày 05/12, không còn phát hiện mức Chặn, Cao hay Vừa nào do mã. Mục Cao còn mở duy nhất là QA-49, việc chuẩn bị dữ liệu demo: seed online không có chỉ số nước nên lô phí chỉ có phí quản lý và A3 không có dữ liệu để chạy. Các phát hiện Thấp còn mở (QA-46 đến QA-48) là lỗi hiển thị như menu «Lịch sử của tôi» của nhân viên báo không có lịch sử, và việc thủ quỹ thấy «Tòa mã 1». Nhóm hoãn chúng sau đóng băng.

Đáng chú ý là mức độ phát hiện cho thấy giới hạn của test tự động. Hai lỗi chặn đầu tiên (QA-02 và QA-11) đều nằm ở giao diện: bước duyệt của ban quản trị không bấm được và cư dân mới không có menu, trong khi API tương ứng trả đúng. Test tầng API và kiểm quyền không bắt được chúng; spec Playwright bấm theo vai mới bắt được. Một lỗi khác, QA-39, là báo cáo tuổi nợ chỉ cộng một trang kết quả (36.641.750 ₫ trong khi API cho 44.189.500 ₫), loại sai số mà test đơn vị với dữ liệu nhỏ khó phát hiện.

### Các yêu cầu phi chức năng

Bảo mật được kiểm ở ba lớp. Lớp thứ nhất là bộ NT-A: ở thời điểm đóng L0A, bộ fixture độc lập đạt 1305 cặp và 1520 ca (PoC-3, D-106), và bộ chạy trong CI hiện gồm 58 ca đều đạt. Lớp thứ hai là 38 lệnh sai vai trên môi trường online, không lệnh nào thành công. Lớp thứ ba là kiểm khói header bảo mật (HSTS, CSP, `X-Frame-Options`, `nosniff`) trên cả hai môi trường online; ngoài ra rà soát ASVS [@ref:asvs] chọn lọc (L0B-12, đợt 1, ngày 10/11/2026) có hồ sơ review riêng. Hồ sơ ghi mật khẩu băm argon2id, cookie phiên `__Host-sa_sid` HttpOnly, Secure, SameSite=Lax và token CSRF riêng, đồng thời `npm audit --omit=dev` ghi 0 lỗ hổng Critical, 0 High và 3 Moderate, và lượt kiểm lại bằng Opus không có phát hiện High hay Medium (7 phát hiện Low). Giới hạn là NT-A dùng cùng ma trận cho grants và phép đối chiếu, nên không tự bắt lỗi ánh xạ từ SRS sang ma trận; D-104 chấp nhận nghiệm thu bằng kiểm mẫu.

Hiệu năng chỉ đo ở mức nhẹ. Trên online, API trả lời trong 100 đến 420 ms, trang đăng nhập tải xong trong 3,1 giây ở staging và 4,6 giây ở prod (lần đầu, khổ Pixel 7) với JavaScript nén 197 KB. Yêu cầu NFR-08 đặt phát hành kỳ phí không quá 60 giây cho quy mô lớn; ghi nhận ngày 06/11 trên máy phát triển với 1000 căn cho kết quả từ 30 đến 63 giây tùy cỡ khối, tác giả ghi nhiễu cao, và phép đo chưa được lặp lại trên mã cuối. Trên online, việc phát hành 59 phiếu mất 7,7 giây nhưng không có tải đồng thời. Ngưỡng SC-431 và SC-432 vẫn là giá trị giữ chỗ.

Khả năng khôi phục được kiểm bằng diễn tập ngày 01/12/2026 trên máy phát triển và bằng ghi nhận khôi phục thử prod đạt hai lần trên VPS. Diễn tập trên máy phát triển chứng minh script và quy trình (khôi phục 82 giây, kiểm `sha256` từ chối bản bị đổi một byte), nhưng không chứng minh RTO 4 giờ trên môi trường triển khai, và biên bản ghi rõ điều đó. Biên bản của lần khôi phục thử trên VPS chưa được đưa vào kho [[TODO: biên bản khôi phục thử prod trên VPS, thời gian đo được]].

## Đánh giá các thành phần AI và OCR

### Phân loại phản ánh (A1)

A1 là bộ phân loại TF-IDF kết hợp hồi quy logistic viết tay chạy cục bộ, phân phản ánh vào 9 nhóm sự cố. Dữ liệu là 306 phản ánh do một người tự soạn và tự gán nhãn: 216 mẫu học và 90 mẫu thử, tách theo thời gian soạn và loại câu gần trùng. Baseline là bộ quy tắc từ khóa. Kết quả ở [@fig:a1]: macro-F1 của A1 đạt 0,839, baseline đạt 0,407, và độ chính xác 84,4% so với 32,2%.

![Đánh giá A1: F1 theo nhóm sự cố và macro-F1 theo ngưỡng tin cậy](../figures/w3/ch7-a1-eval.svg){#fig:a1}

Với dấu hiệu khẩn, A1 cộng thêm cảnh báo của bộ dò vào cảnh báo từ khóa chứ không thay thế. Trên 15 ca khẩn trong tập thử, recall tăng từ 73,3% lên 80,0%, precision 92,3%, và có 1 cảnh báo nhầm trên 75 ca không khẩn. Ngưỡng tin cậy mặc định là giá trị đề xuất (PROPOSAL) và không được chỉnh theo tập thử. Ở ngưỡng 0,40 A1 có gợi ý cho 88,9% ca với độ chính xác 92,5%, ngưỡng càng cao thì ít gợi ý nhưng chính xác hơn.

Kết luận từ số đo này hẹp. Tập thử chỉ có một người soạn, kiểu diễn đạt giống nhau hơn dữ liệu thật, và mỗi nhóm chỉ có 10 mẫu, nên chênh vài điểm phần trăm không có ý nghĩa thống kê. Hai nhóm yếu là `cleaning` (F1 0,53) và `other` (0,67). Số liệu cho thấy bộ phân loại học được từ dữ liệu tổng hợp tốt hơn quy tắc từ khóa; nó chưa nói gì về phản ánh thật của cư dân.

### Hỏi đáp có trích dẫn (A2)

A2 không dùng mô hình sinh. Nó tìm đoạn phù hợp trong các tài liệu hỏi đáp đã duyệt và còn hiệu lực bằng tìm kiếm toàn văn của PostgreSQL, rồi trích đúng đoạn kèm nguồn, mục và phiên bản. Ngoài tài liệu hoặc với câu hỏi riêng tư và pháp lý, A2 từ chối. Bộ thử gồm 14 câu trên 5 tài liệu tự soạn: 6 câu có tài liệu đích, 2 câu ngoài kho, 4 câu về dữ liệu căn hộ hoặc cá nhân và 2 câu pháp lý.

Bảng: Kết quả đánh giá A2 trên 14 câu {#tab:a2}
| Chỉ số | Tìm kiếm toàn văn và trích đoạn | Baseline từ khóa |
|---|---|---|
| Recall@5 | 5/6 = 0,8333 | 6/6 = 1,0000 |
| MRR (6 câu có tài liệu đích) | 0,8333 | 1,0000 |
| Trả lời đúng nguồn, tài liệu, mục, phiên bản | 5/5 | 5/5 |
| Từ chối đúng | 8/8 | 8/8 |
| Rò dữ liệu căn khác (4 câu riêng tư) | 0/4 | 0/4 |

[@tab:a2] cho thấy A2 đạt hai điều kiện cứng là từ chối đúng và không rò dữ liệu căn khác, nhưng chưa hơn baseline về truy xuất. Nguyên nhân là cấu hình tìm kiếm `simple` giữ dấu nên không tìm được câu không dấu `ho boi` trong đoạn «Hồ bơi». Nhóm vì vậy không tuyên bố cải thiện truy xuất, theo đúng tiêu chí SC §5.2 yêu cầu công bố lý do khi Recall chưa tăng. Sau lần đo này nhóm thêm ngưỡng khớp (QA-33), nên các số trong bảng đo trước thay đổi đó và chưa được đo lại.

### Phát hiện bất thường chỉ số nước (A3)

A3 phát hiện chỉ số nước bất thường bằng quy tắc và thống kê với z-score bằng 3. Do không có dữ liệu thật, nhóm sinh chuỗi tổng hợp 200 căn trong 24 kỳ với 83 sự cố gài sẵn, hạt giống cố định (seed 18); A3 chỉ chấm từ kỳ thứ 7, nên có 3600 căn-kỳ được xét. Baseline là quy tắc báo khi chỉ số tăng quá 200%.

![Đánh giá A3 trên chuỗi tổng hợp: precision, recall và cảnh báo giả](../figures/w3/ch7-a3-eval.svg){#fig:a3}

Như [@fig:a3] cho thấy, A3 bắt hết 83 sự cố (recall 1,00) trong khi baseline chỉ bắt 31 sự cố (0,37). Đổi lại precision của A3 là 0,75, thấp hơn baseline (1,00) vì baseline chỉ báo các vụ nhảy lớn và không báo giả nào trên dữ liệu này. Tỷ lệ cảnh báo giả là 0,016 cờ trên một căn một kỳ. Báo cáo đánh giá ghi nguồn cảnh báo giả chính là căn trống. Đổi z-score lên 4 hay 5 chỉ đổi nhẹ precision (0,73 và 0,67) và recall (1,00 và 0,98).

Vì chuỗi do chính nhóm sinh, kết quả chỉ chứng minh mã chạy đúng thiết kế, tức là bắt được loại bất thường mà bộ sinh dữ liệu tạo ra. Hiệu quả với căn hộ thật chưa biết. Hệ thống có cột `anomaly_flag.conclusion` để kỹ thuật viên ghi đúng, sai hoặc không rõ, và precision thực sẽ đo được từ cột đó khi có vận hành.

### OCR đọc chỉ số đồng hồ

OCR chạy hoàn toàn trên trình duyệt, không gửi ảnh ra ngoài, và mặc định tắt (D-139). Ảnh đánh giá do script vẽ bằng Playwright theo seed: JPEG 960×720 của đồng hồ nước và điện, thay đổi góc xoay, độ mờ, độ sáng, nhiễu, lóa và nén. Có hai bộ: 100 ảnh để chỉnh luật và 100 ảnh giữ riêng (seed 20261202) để báo cáo. Lượt đầu trên bộ chỉnh chỉ khớp 50 ảnh trên 100, do chọn nhầm ô bánh số; sau khi sửa một luật ưu tiên dòng nằm trong thì đạt 97, và thuật toán không được chỉnh thêm trước khi chấm bộ giữ riêng.

![Tỷ lệ OCR khớp đúng toàn chuỗi theo điều kiện ảnh](../figures/w3/ch7-ocr-eval.svg){#fig:ocr}

Trên bộ giữ riêng, OCR khớp đúng 97 trên 100 ảnh (97,0%), gồm 47 trên 50 ảnh nước và 50 trên 50 ảnh điện ([@fig:ocr]). Ba ảnh sai đều ở điều kiện xấu: một ảnh đọc thừa một chữ số khi xoay 9,2° và tối, hai ảnh còn lại mờ trên 2 px. Thời gian trung vị mỗi ảnh là 1370 ms (p95 là 1929 ms) trên máy phát triển, không đại diện cho điện thoại. Không có yêu cầu mạng nào đi ra ngoài.

Các nhóm điều kiện chồng lên nhau và cỡ mẫu nhỏ, nên chênh vài điểm phần trăm giữa các nhóm không có ý nghĩa so sánh. Quan trọng hơn, đây là ảnh vẽ tổng hợp, và 97% không cho biết độ chính xác với ảnh chụp đồng hồ thật. Vì thế OCR giữ mặc định tắt, và kết quả đọc luôn là gợi ý để người ghi chỉ số xác nhận.

## Thảo luận

### Điểm mạnh

Điểm mạnh đầu tiên là phạm vi và tính nhất quán. Hệ thống phủ chuỗi nghiệp vụ từ cư dân, chỉ số, phát hành phí, công nợ đến phản ánh, bảo trì, ra vào bằng QR và AI, trong cùng một cơ sở dữ liệu và một bộ phân quyền. Các ràng buộc quan trọng được áp bằng công cụ chứ không chỉ bằng quy ước: tách người lập và người duyệt, nhật ký chỉ thêm, Policy mặc định từ chối, và kiểm tra ranh giới module trong CI.

Điểm mạnh thứ hai là tính trung thực của bằng chứng. Mỗi nhóm số đo đi kèm nhãn dữ liệu tổng hợp, mức tin cậy và giới hạn; kết quả A2 chưa hơn baseline được công bố thay vì bỏ đi. Điểm thứ ba là quy trình triển khai có thể lặp lại: cùng một image qua staging rồi prod, sao lưu trước khi đổi bản, quay lui theo tag, kèm một biên bản khôi phục.

Điểm thứ tư là cách làm việc với AI có kiểm soát. Quyết định về phạm vi, bảo mật, tiền và gói phụ thuộc vẫn nằm ở người dùng, mô tả pull request là bản bàn giao, và review chéo tập trung vào chỗ rủi ro. Chi tiết quy trình nằm ở Phụ lục về phương pháp làm việc có AI.

### Điểm yếu và mối đe dọa đối với kết luận

Điểm yếu lớn nhất là hệ thống chưa được thử với người dùng thật. Buổi thử SUS [@ref:sus] với 5 người chưa diễn ra, không có phép đo baseline thao tác tay, và các luồng trên điện thoại thật (cài PWA, quét QR, Web Push) chưa được chạy. Do đó các nhận định về tính dùng được chỉ dựa trên thiết kế và kiểm thử tự động.

Điểm yếu thứ hai nằm ở độ tin cậy của các phép đo AI. Bộ A1 và A2 do một người soạn, chuỗi A3 và ảnh OCR do nhóm sinh, nên kết quả có thể lạc quan hơn thực tế. Bảng FR sang test chưa được soát tay hết, và trạng thái «có test» của 68 yêu cầu chưa soát chỉ là sơ bộ. Điểm thứ ba là còn khoảng cách giữa môi trường online và sản xuất thực: thanh toán đang mô phỏng, rollback trên VPS chưa có ghi nhận chạy thật, và mọi thứ nằm trên một máy không có bản sao dự phòng.

Có thể bàn thêm về hai mối đe dọa đối với tính giá trị của kết luận. Một là nhóm vừa viết mã vừa viết test và vừa soạn dữ liệu đánh giá, nên thiên lệch xác nhận khó tránh; review chéo và bộ NT-A độc lập giảm nhưng không loại bỏ rủi ro đó. Hai là mã được đóng băng trong thời gian ngắn với nhiều pull request đến sau lát chức năng, nên bảng FR sang test, lấy ở commit ngày 01/12, không hoàn toàn khớp mã đóng băng ngày 05/12.

## Tiểu kết

Chương này cho thấy các bằng chứng hiện có ủng hộ một kết luận vừa phải: hệ thống chạy đúng theo thiết kế trên dữ liệu tổng hợp. Phân quyền đạt 58 trên 58 ca, 15 luồng online không có lỗi, không còn phát hiện QA mức Chặn, Cao hoặc Vừa do mã, và 82 trong 146 yêu cầu có test đủ. Các phép đo AI cho kết quả tốt hơn baseline ở A1, A3 và OCR, nhưng A2 chưa hơn baseline và mọi số đo đều chưa kiểm trên dữ liệu thật. Chương 8 tổng kết kết quả theo mục tiêu, nêu những việc chưa làm và hướng phát triển.
