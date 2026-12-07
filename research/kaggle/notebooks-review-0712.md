# Tổng hợp 7 notebook trên dataset "Apartment Rent Data" (07/12/2026)

Claude đọc bản đã chạy (`__results__.html`: code, kết quả, số hình) của **toàn bộ tab Code** của https://www.kaggle.com/datasets/shashanks1202/apartment-rent-data/code qua trình duyệt ngày 07/12/2026. Notebook GVHD chỉ định có phân tích riêng tại `notebook-analysis-monthly-rental-prediction.md`.

Nếu nhóm có Kaggle API token, Claude Code tải được `.ipynb` gốc bằng `kaggle kernels pull <ref> -p research/kaggle/notebooks/`. Danh sách `<ref>` ở cột đầu bảng 1.

## 1. Từng notebook
| `<ref>` | Làm gì | Kết quả chính | Lỗi / điểm yếu |
|---|---|---|---|
| `abhashrai/monthly-rental-prediction` (**GVHD chỉ định**) | Làm sạch, tách amenities thành cột 0/1, EDA giá theo thành phố/bang và bản đồ, pipeline, 6 mô hình hồi quy, SHAP, KMeans/DBSCAN/PCA/t-SNE, hàm dự đoán | CatBoost R² 0,81, XGB 0,805 | KFold chấm trên cùng tập test; chỉ đo R²; hàm dự đoán nhận dữ liệu vô lý |
| `harleenkaurvt1930/apartment-rent-data-regression-classification` (**đầy đủ nhất**) | 3 pha. (1) EDA: histogram/KDE, scatter, 3D, ma trận tương quan, đếm amenities top 15, **lọc ngoại lai IQR** (bỏ 7.206 dòng), kiểm định phân phối K-S, **KMeans 5 cụm theo lat/long**; bổ sung đặc trưng vị trí bằng reverse geocoding (postcode, place rank); mã hóa mean-price có làm trơn cho city/state/postcode; VIF, PCA, SVD để bỏ đặc trưng đa cộng tuyến; backward elimination theo p-value. (2) Hồi quy: LR, DT, RF, SVR, MLP, đo **RMSE, MAE, R²**. (3) Phân loại: chia giá thành **thấp/trung/cao** (qcut 3 mức), cây quyết định trước/sau cắt tỉa, confusion matrix, AUC | RF R² 0,879, **MAE ≈ 117 USD**; OLS R² 0,89; cây sau cắt tỉa accuracy 0,816 | Mã hóa mean-price tính trên **toàn bộ dữ liệu trước khi chia** nên rò rỉ thông tin giá |
| `godoistvan/eda-and-9-models-optimized` | EDA đếm (pets, has_photo, top city/state, pie), LabelEncoder mọi cột chữ, 9 mô hình, tối ưu siêu tham số **Optuna** | R² ≈ 0,777 | **Rò rỉ nặng:** giữ `price_display` (chính là giá) làm đặc trưng, đây là đặc trưng quan trọng nhất; `dropna` toàn bảng làm mất 97% dữ liệu (còn 2.932 dòng); mã hóa title/body thành số |
| `josephdemey/apartment-rental-data-analysis` | Lọc giá < 4.000 theo boxplot/KDE; giá TB theo bang, đặt cạnh số tin; tỷ lệ phòng ngủ/phòng tắm theo bang; **USD/sqft theo bang**; wordcloud amenities; **giá TB theo từng tiện ích** (Doorman 2.214, Elevator 1.779, View 1.683…); RF với max_leaf_nodes | MAE 132 USD trên bộ 10K | Bộ 10K kiểm tra có thể **trùng** với 100K đã train nên MAE lạc quan |
| `wizbik/ann-random-forest-regressor-apartment` | Điền thiếu bằng RF (phòng tắm/ngủ từ giá, diện tích), 10 biểu đồ EDA, RF và ANN | (không trích được số cuối) | Điền thành phố thiếu bằng **chọn ngẫu nhiên** trong top 10; dùng giá để điền phòng (rò rỉ); **train trên dữ liệu đã scale nhưng predict trên dữ liệu chưa scale** |
| `lucastadeusalomao/predicao-de-aluguel` | 4 mô hình LR/RF tăng dần đặc trưng, scatter thực tế vs dự đoán | (không trích được số) | Mô hình 4 dùng `price_per_sqft = price / square_feet` làm đặc trưng nên **rò rỉ đáp án** |
| `kjohnwright/knn-apartment-prices` | KMeans 3 cụm sau PCA (3 ô code) | | Quá ngắn, không có kết luận |

## 2. Người ta phân tích gì (mẫu số chung)
1. **Hồ sơ dữ liệu:** thiếu, trùng, số giá trị khác nhau, phân phối. Gần như notebook nào cũng có.
2. **Làm sạch:** bỏ cột vô ích, điền thiếu, **lọc ngoại lai** (ngưỡng cứng hoặc IQR), gộp giá trị hiếm.
3. **Tách thuộc tính đa nhãn** (amenities, pets) thành cột 0/1, rồi **đo giá trị của từng thuộc tính** (giá TB khi có/không có tiện ích).
4. **Chuẩn hóa theo kích thước:** USD/sqft, sqft/phòng.
5. **So sánh theo vị trí:** top đắt/rẻ, bản đồ, phân cụm theo tọa độ.
6. **Mô hình:** hồi quy giá, phân loại mức giá (thấp/trung/cao), phân cụm.
7. **Giải thích:** độ quan trọng đặc trưng, SHAP, hệ số OLS.

**Không notebook nào** phân tích vận hành chung cư (điện nước theo kỳ, phí, phản ánh, bảo trì). Toàn bộ là bài toán **định giá thuê**.

## 3. Lỗi lặp lại, nhóm phải tránh và có thể nêu khi bảo vệ
- **Rò rỉ đáp án:** dùng biến suy ra từ giá (`price_display`, `price_per_sqft`, mean-price encoding trước khi chia) làm đặc trưng. Trong dự án mình, tương tự là dùng **tiêu thụ kỳ đang dự báo** để tạo đặc trưng.
- **Đánh giá sai:** chấm trên tập trùng hoặc lặp lại cùng tập test; chỉ đo R²; không có baseline.
- **Điền thiếu tùy tiện** (ngẫu nhiên, bằng chính biến mục tiêu).
- **Không chia theo thời gian** (dữ liệu có cột `time`). Với dự báo điện nước, việc này **bắt buộc**.

## 4. Áp dụng vào Smart Apartment (từ kỹ thuật của họ sang bài toán vận hành của mình)
| Kỹ thuật trên Kaggle | Áp dụng cho dữ liệu vận hành chung cư |
|---|---|
| Lọc ngoại lai IQR (harleen) | **Phát hiện chỉ số điện/nước bất thường** theo căn: ngoài [Q1 − 1,5·IQR, Q3 + 1,5·IQR] của lịch sử căn hoặc của nhóm căn tương tự. Bổ sung cho `zscore`/`jump` |
| Giá TB theo từng tiện ích (josephdemey) | **Tiêu thụ TB theo thuộc tính căn** (loại căn, số người, hướng, tầng) để định nghĩa "căn tương tự" và giải thích chênh lệch |
| USD/sqft (josephdemey, lucas) | **m³/người, kWh/m²** để so căn khác cỡ |
| KMeans theo lat/long (harleen, abhashrai) | **Heatmap / cụm theo tòa × tầng**; phân cụm căn theo hồ sơ tiêu thụ |
| Phân loại thấp/trung/cao bằng qcut (harleen) | **Xếp hạng mức tiêu thụ** thấp / trung bình / cao trong nhóm tương tự, hiện cho cư dân ("nhà bạn thuộc nhóm dùng nước cao") |
| So sánh nhiều mô hình + RMSE/MAE/R² (harleen) | **Dự báo tiêu thụ kỳ tới:** baseline (cùng kỳ năm trước, TB 3 kỳ) so với RF/boosting; **chia theo thời gian**, báo MAE |
| SHAP / độ quan trọng đặc trưng (abhashrai) | **Giải thích vì sao căn bị gắn cờ** hoặc vì sao dự báo cao |
| Bộ thuộc tính 22 cột + bổ sung vị trí bằng geocoding (harleen) | **Bộ thuộc tính căn hộ/dự án đầy đủ** (yêu cầu GVHD): cơ bản + vị trí + địa chỉ hành chính VN (tỉnh/quận/phường), lat/long |
| Hàm `housing_prediction(...)` (abhashrai) | **Ước lượng giá thuê tham chiếu** cho căn (chức năng phụ), nhưng phải kiểm tra đầu vào |
