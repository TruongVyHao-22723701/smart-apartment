# Đề xuất tính năng nổi bật: dự báo và phát hiện bất thường nước bằng học máy (STANDOUT-01)

**Trạng thái:** PROPOSAL, chờ người dùng duyệt phạm vi (ASK). Có bản thử chạy được trên nhánh `claude/standout-feature`
(PR draft). **Ngày:** 06/12/2026. **Người soạn:** Claude, có tham vấn `opus-architect` một lần (§4).

## 1. Vì sao cần

GVHD chê phần "thông minh" mỏng: khớp từ khóa và luật cứng thì chưa phải AI. Hai hướng AI đang làm là phân loại/báo trùng
phản ánh (I1) và trợ lý hỏi đáp RAG + Gemini (I2), không tính ở đây. Tính năng nước A3 hiện **chỉ dùng luật**
(bằng 0 nhiều kỳ, tăng gấp k lần trung bình, z-score, chênh đồng hồ tổng). Đây là chỗ GVHD dễ bắt bẻ nhất, và cũng là chỗ có
dữ liệu thật công khai để chứng minh mô hình học tốt hơn luật.

## 2. Khảo sát (kiểm 06/12/2026)

| Nguồn                                                                                                                                                                                                                                                                                     | Điều rút ra                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [EliseAI Maintenance](https://eliseai.com/maintenance), [Yardi Maintenance IQ](https://www.yardi.com/blog/ai-for-maintenance-iq/), [RealPage: AI use cases](https://www.realpage.com/blog/ai-in-property-management-use-cases/)                                                           | Sản phẩm thương mại tập trung vào AI tiếp nhận yêu cầu, phân loại, điều phối kỹ thuật, tóm tắt. Số liệu do hãng tự công bố (SOURCE CLAIM)                             |
| DemePro, CyHome ([Hanoi Times](https://m.hanoitimes.vn/cyhome-application-smart-apartment-ecosystem-42748.html))                                                                                                                                                                          | App cư dân VN: thanh toán, thông báo, chatbot, "AI agent" tóm tắt báo cáo. Không thấy phát hiện bất thường tiêu thụ                                                   |
| GitHub: [Propertize](https://github.com/andrew-geeks/Propertize), [ReadyProjects AMS](https://github.com/ReadyProjects/Apartment-Management-System), [homeland_apartment_management_be](https://awesome.ecosyste.ms/projects/github.com%2Fphuochungus%2Fhomeland_apartment_management_be) | Đồ án/repo quản lý chung cư phổ biến là CRUD; phần ML (nếu có) là dự đoán giá thuê, xa nghiệp vụ BQL. Chỉ đọc README, không tải mã                                    |
| Bài báo nước: [Kulikovas & Packevičius (CEUR 3575)](https://ceur-ws.org/Vol-3575/Paper3.pdf), [Nofal et al., Water Supply 2022](https://doaj.org/article/3b4639ca60bb4309b2bb74b9a652e6c4)                                                                                                | Phát hiện bất thường nước hộ gia đình thường không giám sát vì thiếu nhãn; so z-score, LOF, Isolation Forest, one-class SVM                                           |
| [LEAD1.0 (arXiv 2203.17256)](https://arxiv.org/pdf/2203.17256), [repo dữ liệu](https://github.com/samy101/lead-dataset)                                                                                                                                                                   | 200 tòa (bản nhỏ), điện theo giờ, **nhãn bất thường do chuyên gia gán**. Giấy phép CC BY-NC-ND 4.0 theo bản ghi e-Energy'22 (SOURCE CLAIM, repo không có tệp LICENSE) |
| [Building Data Genome 2](https://github.com/buds-lab/building-data-genome-project-2)                                                                                                                                                                                                      | 146 đồng hồ **nước** thật theo giờ 2016–2017, CC BY-SA                                                                                                                |
| [MuST²-Learn (arXiv 2508.16503)](https://arxiv.org/pdf/2508.16503)                                                                                                                                                                                                                        | Dự báo thời gian xử lý yêu cầu 311: hay, nhưng dữ liệu NYC/Chicago/Boston trả HTTP 403 từ máy này                                                                     |

## 3. Chấm điểm ứng viên (1–5)

| Ứng viên                                                        | AI thật (học, không luật) | Gắn nghiệp vụ | Khả thi 10 h, VPS 4 GB | Demo 2 phút | Có số liệu đánh giá                   | Tổng         |
| --------------------------------------------------------------- | ------------------------- | ------------- | ---------------------- | ----------- | ------------------------------------- | ------------ |
| **W. Dự báo + bất thường nước bằng học máy (nâng A3)**          | 5                         | 4             | 4                      | 4           | 5 (nhãn chuyên gia LEAD)              | **22**       |
| R. Bản tin tuần cho BQL do Gemini viết từ KPI tổng hợp          | 3 (gọi LLM, không học)    | 5             | 5                      | 5           | 3                                     | 21           |
| E. Gom phản ánh thành sự cố diện rộng (e5 + vị trí + thời gian) | 4                         | 5             | 3                      | 5           | 3                                     | 20, trùng I1 |
| S. Dự báo thời gian xử lý / trễ hạn phiếu                       | 4                         | 4             | 3                      | 3           | 2 (NYC bị chặn, chỉ còn nhãn tự sinh) | 16           |
| D. Nguy cơ trễ hạn phí                                          | 3                         | 3             | 4                      | 2           | 2 (nhãn tự sinh, vấn đề đạo đức)      | 14           |

**Chọn W.** Lý do: trả lời đúng lời chê (thay luật bằng mô hình học, có so sánh trực tiếp với luật), có dữ liệu thật để đánh giá,
chạy cục bộ trong Node (D-022, không thêm container), giữ A3 làm mốc so sánh và đường lùi khi bật kill switch (FR-AI-12).

## 4. Lời khuyên của opus-architect (tóm tắt) và quyết định

- Chọn W nhưng thu hẹp: hồi quy robust trên đặc trưng log trước, GBM chỉ khi thắng; Isolation Forest chỉ làm đối chứng.
  **Làm theo:** dùng Huber, có Isolation Forest trong benchmark.
- Không huấn luyện trên dữ liệu tổng hợp, để tránh mô hình học lại bộ sinh. **Làm theo:** mô hình tháng học trên BDG2 thật; dữ liệu
  demo không dùng để học.
- Trình bày chuyển giao điện → nước là _kiểm chứng phương pháp_, không phải hiệu năng trên nước căn hộ. **Làm theo** (§7).
- SRS không cho cư dân xem cờ A3: màn cho cư dân là ngoài SRS. **Làm theo:** chỉ BQL, Kế toán, Kỹ thuật, dùng lại quyền
  `anomaly_flag.read`, không đổi grants.
- Chia tập theo tòa/đồng hồ, chốt chỉ số trước, báo cả kết quả âm. **Làm theo.**

## 5. Luồng nghiệp vụ

1. Kế toán khóa chỉ số kỳ (đã có). 2. A3 chạy luật như cũ. 3. Trưởng BQL/Kỹ thuật mở **"Dự báo nước (AI)"**, chọn tòa.
2. Với mỗi căn, hệ thống trả: tiêu thụ kỳ này, **dự báo + khoảng thường**, mức lệch z, các luật A3 đã bắn, lý do bằng câu
   (ví dụ "dùng 31 m³; dự báo 13 m³ (9–18 m³), gấp 2,4 lần"; "các căn khác cùng tòa kỳ này tăng 12%, mô hình đã tính"),
   dự báo kỳ tới. Căn cần kiểm tra xếp đầu. 5. Kỹ thuật kiểm tra và đóng cờ A3 với kết luận đúng/sai/không rõ (FR-AI-13).
   Kết luận này là nhãn để huấn luyện lại khi có dữ liệu thật (việc tương lai).
   Căn chưa đủ 3 kỳ có chỉ số, hoặc kỳ không thường lệ, thì không đánh giá (SR-05, BR-772). Kill switch hoặc tắt A3 thì trang
   báo trạng thái và không chạy mô hình.

## 6. Dữ liệu và mô hình

- **Đặc trưng (không phụ thuộc thang đo):** mỗi kỳ t của một căn: `base` = trung vị log1p của 3 kỳ có chỉ số gần nhất; độ lệch
  3 kỳ trước so với base; cùng kỳ năm trước (nếu có); **độ lệch cùng kỳ của các căn khác cùng tòa** (trung vị bỏ chính căn đó,
  cần ≥ 2 căn). Đặc trưng cuối giúp mô hình tự học mùa vụ của chính tòa nhà, không mang mùa vụ nước Mỹ sang Việt Nam
  (vì vậy không dùng đặc trưng tháng trong năm).
- **Mô hình:** hồi quy Huber toàn cục (một mô hình cho mọi căn), 7 hệ số; điểm lệch z = phần dư / σ, σ = MAD phần dư quá khứ của
  căn co về σ chung. |z| ≥ 3,33 (chọn trên tập huấn luyện) → "cần kiểm tra". Trọng số sinh ra tệp TS, chạy trong Node, < 1 ms/căn.
- **Học từ:** 120 đồng hồ nước BDG2 (bỏ 22 đồng hồ hỏng có > 20% tháng bằng 0), 2.417 điểm tháng được dự báo.

## 7. Kết quả (`ml/water_forecast/out/*.json`, GroupKFold 5, trung bình ± độ lệch chuẩn theo fold)

**(a) Kiểm chứng phương pháp trên nhãn chuyên gia thật — LEAD1.0, 200 tòa, gộp theo ngày, 6,9% ngày có bất thường:**

| Phương pháp                               | PR-AUC            | ROC-AUC  | Precision | Recall | F1       |
| ----------------------------------------- | ----------------- | -------- | --------- | ------ | -------- |
| Luật A3 như đang chạy (chỉ tăng + bằng 0) | 0,057 ± 0,009     | 0,35     | 0,14      | 0,01   | 0,03     |
| Luật A3 hai chiều (mốc mạnh hơn)          | 0,254 ± 0,014     | 0,62     | 0,44      | 0,21   | 0,28     |
| Isolation Forest (học không giám sát)     | 0,108 ± 0,006     | 0,61     | 0,13      | 0,28   | 0,18     |
| **Dự báo + phần dư (đề xuất)**            | **0,270 ± 0,009** | **0,72** | 0,33      | 0,30   | **0,31** |

**(b) Chất lượng dự báo tháng trên BDG2 nước thật (đồng hồ kiểm tra không có trong tập học):**

| Cách dự báo                    | MAE (log) | sMAPE     | MASE so với "lấy kỳ trước" |
| ------------------------------ | --------- | --------- | -------------------------- |
| Lấy kỳ trước                   | 0,359     | 36,4%     | 1,000                      |
| Trung bình 3 kỳ (giống A3)     | 0,394     | 39,4%     | 1,103                      |
| Cùng kỳ năm trước              | 0,350     | 34,9%     | 0,980                      |
| **Huber + đặc trưng cùng tòa** | **0,286** | **30,1%** | **0,800 ± 0,036**          |

**(c) Kiểm tra hợp lý (bán tổng hợp):** cài lỗi (tăng vọt ×2,5–4, rò rỉ chậm ×1,3–1,7 trong 3 tháng, 2 tháng bằng 0) vào chuỗi
**thật** của đồng hồ kiểm tra. Luật A3: PR-AUC 0,445, recall 0,45, precision 0,65. Mô hình đơn lẻ: 0,363. **A3 + mô hình:
PR-AUC 0,490, recall 0,62, precision 0,44.** Kết quả âm cần nói rõ: với lỗi do chính mình cài, luật A3 đơn lẻ có precision
cao hơn. Lợi ích của mô hình là bắt thêm ca và đưa dự báo, khoảng thường kèm lý do. Vì vậy thiết kế là lớp bổ sung cạnh A3,
không thay A3.

## 8. Rủi ro

| Rủi ro                                                              | Giảm thiểu                                                                                                     |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Chuyển giao điện thương mại/giờ → nước căn hộ/tháng chưa kiểm chứng | Ghi rõ trong báo cáo và trên trang; mô hình tháng học trên nước thật (BDG2); thu nhãn từ kết luận của Kỹ thuật |
| Giấy phép LEAD NC-ND                                                | Chỉ tải về máy để đánh giá, không commit dữ liệu hay sản phẩm dẫn xuất; trích nguồn                            |
| BDG2 CC BY-SA: trọng số là sản phẩm phỏng theo                      | Ghi nguồn trong `water-model.ts`/`model.json`; giấy phép tương thích việc công bố đồ án                        |
| Ngưỡng 3,33 sinh nhiều cờ khi dữ liệu nhiễu                         | Ngưỡng là PROPOSAL; khi duyệt chuyển thành khóa cấu hình (FR-AI-15), bản thử đang để trong tệp mô hình         |
| Dữ liệu demo tổng hợp quá "sạch"                                    | Không dùng để học hay để báo số liệu; số liệu chỉ lấy từ LEAD/BDG2                                             |

## 9. Câu trả lời mẫu khi GVHD hỏi

- _"Cái này có phải luật đổi tên không?"_ — Không. Hệ số do máy học từ 120 đồng hồ nước thật; luật cũ giữ lại để so sánh. Trên
  200 tòa có nhãn chuyên gia, cách mới đạt PR-AUC 0,27 so với 0,06 của luật đang chạy.
- _"Sao không dùng deep learning?"_ — Dữ liệu tháng chỉ 12–24 điểm mỗi căn; mô hình 7 hệ số giải thích được từng cờ và chạy trên
  VPS 4 GB. Isolation Forest đã thử và kém hơn (0,11).
- _"Dữ liệu điện thì liên quan gì đến nước?"_ — LEAD dùng để kiểm chứng _phương pháp_ trên nhãn thật, vì không có bộ nước căn hộ
  nào có nhãn công khai. Mô hình tháng học trên nước thật. Hiệu năng trên chung cư thật là việc tương lai, đo bằng kết luận của
  Kỹ thuật khi đóng cờ.
- _"Nó học thêm thế nào?"_ — Mỗi lần Kỹ thuật đóng cờ với kết luận đúng/sai là một nhãn; chạy lại `train_monthly.py` sinh trọng
  số mới, có số phiên bản.

## 10. Quyết định về phạm vi (06/12/2026)

Gộp vào "Trung tâm điều phối sự cố thông minh" (`docs/plan/flagship-ai-0612.md`) làm nguồn cảnh báo thứ hai; không demo riêng.

1. Phạm vi: đưa vào, như lớp bổ sung cạnh luật A3 (A3 vẫn là đường lùi khi tắt AI).
2. LEAD (NC-ND) chỉ dùng cục bộ để đánh giá, không commit, có trích nguồn.
3. Màn cho cư dân (dự báo hóa đơn nước): bỏ, ngoài SRS.
4. Ngưỡng z là khóa cấu hình `ai.forecast.z_threshold` (kỹ thuật, FR-AI-15; migration + seed, mặc định 3,327).

**Checkpoint:** xong: khảo sát, chấm điểm, benchmark, mô hình, module `ai/forecast`, trang `/water-forecast`, test parity.
Chưa: duyệt phạm vi; chưa chạy trên dữ liệu seed online; benchmark LEAD chạy với bản 5 đặc trưng (2 đặc trưng cùng tòa luôn
bằng 0 với LEAD nên kết quả tương đương). Tiếp: người dùng trả lời §10.
