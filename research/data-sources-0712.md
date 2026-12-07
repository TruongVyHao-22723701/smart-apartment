# Nguồn dữ liệu và tham khảo cho đổi hướng GVHD (07/12/2026)

Khảo sát mở rộng ngoài Kaggle, Claude thực hiện ngày 07/12/2026. Link Kaggle GVHD gửi chỉ là kết quả Google cho "apartment dataset", nên không bắt buộc chỉ dùng nguồn đó.
Kaggle chi tiết: `research/kaggle/kaggle-survey-0712.md`, `research/kaggle/notebook-analysis-monthly-rental-prediction.md`.

## Kết luận nhanh
- Kaggle "apartment" ≈ **giá thuê/bán**. Dữ liệu **vận hành thật** nằm ở cổng dữ liệu mở của chính quyền: NYC Open Data cho khu nhà ở công NYCHA, và data.go.kr / K-apt của Hàn Quốc.
- Chiến lược: dùng **dữ liệu thật** để hiệu chỉnh phân phối và mùa vụ, rồi **sinh dữ liệu giả lập** theo căn hộ VN để demo. Dữ liệu thật không có cấp căn hộ VN, còn dữ liệu giả lập thuần thì thầy sẽ hỏi "dựa vào đâu".

## Mức 1: tải hôm nay (CSV tải thẳng, không cần đăng nhập)
| Nguồn | Nội dung | Dùng cho |
|---|---|---|
| **NYCHA Electric Consumption And Cost (2010 – Sep 2025)**, https://data.cityofnewyork.us/d/jr24-e7cr, CSV: `https://data.cityofnewyork.us/api/v3/views/jr24-e7cr/export.csv?accessType=DOWNLOAD` | Điện **theo tháng**, từng khu nhà ở công (development) ở NYC, kèm chi phí, nhà cung cấp, thông tin đồng hồ. Khoảng 15 năm | **So sánh tháng này với kỳ trước/cùng kỳ**, mùa vụ, bất thường, dashboard. Hiệu chỉnh dữ liệu giả lập |
| **NYCHA Water Consumption And Cost (2013 – May 2025)**, https://data.cityofnewyork.us/d/66be-66yr, CSV: `https://data.cityofnewyork.us/api/views/66be-66yr/rows.csv?accessType=DOWNLOAD` | Nước theo tháng, từng khu, kèm chi phí và đồng hồ | Như trên, cho nước |
| Apartment Rent Data (Kaggle, link GVHD) | 99K căn, 22 thuộc tính | Bộ thuộc tính căn hộ, ước lượng giá thuê |
| Property Service Dataset (Kaggle ziya07, CC0) | Lược đồ **mô phỏng** vận hành tòa nhà (điện, nước, số người, sự cố, thời gian xử lý, hài lòng, khiếu nại) | Mẫu lược đồ dữ liệu giả lập |

Ghi chú NYCHA: các file liên kết với đặc điểm từng khu qua mã TDS (theo tài liệu NYCHA Energy Open Data). Đơn vị dữ liệu là **khu**, không phải căn hộ, nên hợp với dashboard tổng quan BQL và mức tòa. Mức căn thì phải giả lập.

## Mức 2: nên dẫn trong báo cáo, dùng nếu còn giờ
| Nguồn | Nội dung | Dùng cho |
|---|---|---|
| **K-apt, Hệ thống thông tin quản lý nhà chung cư Hàn Quốc** (http://www.k-apt.go.kr), Open API trên data.go.kr: *공동주택 기본 정보* (15058453), *공동주택 에너지 사용 정보* (15012964), file *서울특별시_공동주택 관리비* (15071222). Miễn phí, không giới hạn sử dụng, cần đăng ký API key, tiếng Hàn | Phí quản lý **hàng tháng** từng khu, chia theo hạng mục (phí chung, điện, nước, sưởi, quỹ bảo trì), năng lượng, thông tin cơ bản khu. Khoảng 18.000 khu. Có chức năng so sánh với khu tương tự | **Hệ thống liên quan (related work)** mạnh nhất: một nhà nước đã làm đúng việc "công khai và so sánh phí, điện nước theo kỳ và với khu tương tự". Mô hình chung cư Hàn Quốc gần với VN. Lấy cấu trúc hạng mục phí làm mẫu |
| NYC HPD Housing Maintenance Code Complaints and Problems, https://data.cityofnewyork.us/d/ygpa-z7cr | Phản ánh **thật** về điều kiện nhà ở trong các tòa chung cư cho thuê NYC (loại sự cố, trạng thái, ngày) | Phân tích phản ánh: xu hướng theo loại và tháng, thời gian xử lý. Hiệu chỉnh phản ánh giả lập |
| NYC Local Law 84 Monthly Data, https://data.cityofnewyork.us/d/fvp3-gcb2 | Điện, gas theo tháng của tòa nhà lớn, có chung cư | Bổ sung mức tòa |
| propertypilot/tickets (Hugging Face) | Phiếu yêu cầu bảo trì của người thuê **tổng hợp**: building, unit, raw_text, category, urgency… | Khớp với AI phân loại phản ánh đã có (A1). Dùng để đánh giá thêm nếu giữ chức năng này |
| SGCC daily electricity & water (IEEE DataPort) | Điện **và** nước theo ngày, cấp hộ gia đình, Trung Quốc | Hiệu chỉnh tương quan điện–nước trong một hộ (cần tài khoản IEEE) |
| Smart meters in London (Kaggle, 60 notebook) | Điện 5.567 hộ, nhóm nhân khẩu ACORN, thời tiết | Code tham khảo phân cụm hộ, ảnh hưởng thời tiết |

## Mức 3: bài báo (cho chương nghiên cứu liên quan)
- Ensafi, Thabet, Gao (2024). *Work order prioritization using neural networks to improve building operation*. ITcon 29. ML ưu tiên phiếu bảo trì từ dữ liệu work order thật.
- D'Orazio, Bernardini, Di Giuseppe (2024). *Influence of pre-processing methods on the automatic priority prediction of native-language end-users' maintenance requests through ML*. ITcon 29, DOI 10.36680/j.itcon.2024.006. NLP phân loại yêu cầu bảo trì viết bằng tiếng mẹ đẻ, gần với A1 của nhóm.
- Assaf (AUB). *An Application of Neural Networks to Forecast Building Occupant Complaints*. Dự báo số khiếu nại theo tuần.

## Tài liệu thô cho trợ lý (nếu sau này muốn chuyển từ rule-based sang RAG thật)
- Thông tư 05/2024/TT-BXD kèm **Quy chế quản lý, sử dụng nhà chung cư**, sửa đổi bởi 09/2025/TT-BXD và 32/2025/TT-BXD.
- Quy định quản lý nhà chung cư cấp tỉnh: QĐ 26/2025/QĐ-UBND TP.HCM, QĐ 48/2024/QĐ-UBND Đà Nẵng, QĐ 39/2024/QĐ-UBND Hưng Yên.
- Đây là "tài liệu thô" GVHD nói là còn thiếu. Hôm nay **không làm** (GVHD chấp nhận rule-based), nhưng nên ghi vào hướng phát triển.
