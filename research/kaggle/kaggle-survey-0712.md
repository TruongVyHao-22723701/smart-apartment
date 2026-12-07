# Khảo sát Kaggle cho đổi hướng theo GVHD (07/12/2026)

Claude duyệt Kaggle qua trình duyệt ngày 07/12/2026. Bản phân tích chi tiết notebook GVHD đưa nằm ở `notebook-analysis-monthly-rental-prediction.md`.

## 1. Kết quả tìm "Apartment" (link GVHD đưa)
20 kết quả đầu **đều là dữ liệu giá bán hoặc giá thuê**: Poland, Germany, Korea, Dubai, Toronto, NYC, Moscow, Bangalore, Tehran, São Paulo…, cùng dataset GVHD chỉ định (shashanks1202, bản sao của UCI). Không có dataset nào về **vận hành** chung cư (điện nước theo kỳ, phí, phản ánh, bảo trì).
→ Kết luận để trình bày với GVHD: trên Kaggle, "apartment" gần như đồng nghĩa với bài toán định giá. Dữ liệu vận hành phải **giả lập**, dựa trên các dataset gần nhất ở mục 2.

## 2. Các dataset gần với vận hành (tìm thêm bằng "apartment energy consumption", "water consumption household", "smart meter")
| Dataset | Có gì | Dùng để |
|---|---|---|
| **Property Service Dataset** (ziya07), CC0, 146 kB, https://www.kaggle.com/datasets/ziya07/property-service-dataset | **Dữ liệu mô phỏng** quản lý tòa nhà: timestamp, building_id, room_id, nhiệt độ, độ ẩm, `energy_usage_kwh`, `water_usage_liters`, `occupancy_count`, trạng thái thiết bị, loại sự cố bảo trì (Electrical/Plumbing/HVAC), số sự cố/tháng, thời gian xử lý, điểm hài lòng cư dân 1–5, số khiếu nại. Có các cột mục tiêu: dự báo năng lượng, nhu cầu bảo trì, mức hài lòng, hành động khuyến nghị | **Mẫu lược đồ gần nhất** cho bộ dữ liệu giả lập vận hành. Chứng minh với GVHD rằng giả lập là cách làm phổ biến. Chưa có notebook nào, nên nhóm có thể là người đầu tiên phân tích |
| **Smart meters in London** (jeanmidev), 76K lượt tải, 60 notebook, https://www.kaggle.com/datasets/jeanmidev/smart-meters-in-london | Điện thật của 5.567 hộ London, 11/2011–02/2014, theo nửa giờ và theo ngày, kèm nhóm nhân khẩu ACORN, biểu giá và thời tiết | **Code tham khảo** cho so sánh theo kỳ, mùa vụ, ảnh hưởng thời tiết, phân cụm hộ và dự báo. Hiệu chỉnh phân phối tiêu thụ khi giả lập |
| Household Electric Power Consumption (UCI), Household Power Consumption (nhiều bản) | Điện một hộ theo phút trong ~4 năm | Ví dụ chuỗi thời gian, dự báo |
| Household Water Consumption Dataset (prince7489), 2 kB | Rất nhỏ | Chỉ để tham khảo cột |
| Smart Energy Meters in Bangalore, Smart meter data Mathura & Bareilly | Điện đồng hồ thông minh ở Ấn Độ, khí hậu nóng gần với VN | Hiệu chỉnh mùa nóng nếu cần |
| Water Meters Dataset (ảnh và mask) | Ảnh đồng hồ nước | Liên quan OCR chỉ số (S19) đã có, hôm nay không ưu tiên |

Repo đã có dữ liệu đồng hồ thật BDG2/LEAD trong #288 (`ai/forecast`, `ml/`). Nhóm nên dùng lại, chỉ thêm phần giả lập cho từng căn.

## 3. Ánh xạ sang yêu cầu GVHD
| Yêu cầu GVHD | Nguồn tham khảo | Nhóm cần xây |
|---|---|---|
| Bộ thuộc tính căn đầy đủ (cơ bản, vị trí, địa chỉ) | Apartment Rent Data (22 cột) | Bảng/CSV căn hộ theo thực tế VN |
| Dữ liệu giả lập để phân tích bài toán | Property Service Dataset | Script sinh 24 tháng dữ liệu vận hành, tất định, có nhãn bất thường |
| Điện nước tháng này so với các kỳ trước | Notebook trên Smart meters in London | So sánh MoM, YoY, trung bình 3/6 tháng và nhóm căn tương tự; cờ bất thường |
| BQL xem dashboard tổng quan | EDA theo vị trí của notebook giá thuê | Dashboard KPI, xu hướng, heatmap tầng × căn, top bất thường |
| Học máy | Hồi quy CatBoost/XGB của notebook giá thuê | Dự báo tiêu thụ, phát hiện bất thường; ước lượng giá thuê tham chiếu (phụ) |
