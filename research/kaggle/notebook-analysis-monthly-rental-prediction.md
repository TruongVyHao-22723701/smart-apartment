# Phân tích notebook Kaggle "Monthly Rental Prediction" (abhashrai)

Nguồn: https://www.kaggle.com/code/abhashrai/monthly-rental-prediction/notebook. Claude đọc bản đã chạy (`__results__.html`) qua trình duyệt ngày 07/12/2026.
Dataset: https://www.kaggle.com/datasets/shashanks1202/apartment-rent-data (zip 29 MB), là bản sao của UCI "Apartment for Rent Classified" (DOI 10.24432/C5X623).

## 1. Dữ liệu
- Tệp dùng: `apartments_for_rent_classified_100K/apartments_for_rent_classified_100K.csv`. Đọc bằng `sep=";"`, `encoding="cp1252"`.
- Gồm 99.492 dòng × 22 cột. Đây là tin rao cho thuê ở Mỹ, đăng khoảng 12/2018–12/2019. 91% tin lấy từ RentDigs.com.
- Các cột: `id, category, title, body, amenities, bathrooms, bedrooms, currency, fee, has_photo, pets_allowed, price, price_display, price_type, square_feet, address, cityname, state, latitude, longitude, source, time`.
- Thống kê chính:
  - Giá trung vị 1.350 USD/tháng.
  - Diện tích trung vị 900 sqft (khoảng 84 m²).
  - Phòng ngủ trung vị 2.
  - 2.979 thành phố, 51 bang.
- Tỷ lệ thiếu: `address` 92%, `pets_allowed` 61%, `amenities` 16%. Các cột còn lại thiếu dưới 0,3%.

## 2. Các bước notebook làm
| Bước | Nội dung |
|---|---|
| Khảo sát | `info`, `describe`, đếm và tính % giá trị thiếu, số giá trị khác nhau từng cột, `value_counts` các cột phân loại, biểu đồ phân bố phòng ngủ và phòng tắm |
| Loại cột | Bỏ `id, title, body, price_display, currency, address, source`, vì chúng gần như duy nhất, hằng số, quá thiếu hoặc không liên quan |
| Xử lý thiếu | `amenities`/`pets_allowed` điền "missing"; phòng ngủ/tắm điền trung vị; dòng còn thiếu thì xóa |
| Làm sạch | Giữ phòng ngủ ≤ 6, phòng tắm ≤ 5 và ép về số nguyên; `fee` đổi thành 0/1; thành phố/bang có dưới 100 tin gộp vào "Other"; bỏ giá trị hiếm; giữ giá ≤ 8.000 USD. Còn 98.983 dòng |
| Tách đa nhãn | `amenities` và `pets_allowed` tách theo dấu phẩy thành cột 0/1 (`str.get_dummies`). Ra 42 cột |
| EDA | Histogram giá; top 10 thành phố và bang đắt/rẻ nhất (trung vị/trung bình); bản đồ điểm tin rao tô màu theo giá (plotly mapbox) |
| Đặc trưng mới | `squarefeet_per_room` = diện tích / (phòng ngủ + phòng tắm). Thêm `is_northern`/`is_western`, nhưng hai cột này vô nghĩa vì toàn bộ dữ liệu ở Mỹ |
| Pipeline | `Pipeline(FeatureEngineer → ColumnTransformer(OneHot cột chữ, StandardScaler cột số))`, ra 299 cột |
| Chia dữ liệu | train 85% / test ≈ 9,7% / valid ≈ 5,2%, cộng KFold 5 |
| Hồi quy giá | RandomForest, SVR, LinearRegression, XGBoost, LightGBM, CatBoost. Chỉ đo R² |
| Giải thích | Độ quan trọng đặc trưng của CatBoost và SHAP summary plot |
| Suy luận | Lưu mô hình `.cbm`; viết hàm `housing_prediction(...)` nhận thuộc tính căn, trả về giá/tháng |
| Không giám sát | KMeans (elbow và silhouette, chọn k = 2), DBSCAN (khoảng 1.400 cụm), PCA 2 chiều (giải thích 18% phương sai), t-SNE. Vẽ cụm trên bản đồ và scatter 3D (lat, long, giá) |

## 3. Kết quả
| Mô hình | R² trung bình trên test |
|---|---|
| CatBoost (giữ cột chữ dạng native) | **0,809** |
| XGBoost | 0,805 |
| LightGBM | 0,786 |
| LinearRegression | 0,646 |
| RandomForest (cuML, mặc định) | 0,602 |
| SVR | 0,150 |

## 4. Điểm yếu (ghi lại để nhóm không chép theo, và để trả lời nếu GVHD hỏi)
1. **KFold dùng sai:** mỗi fold huấn luyện xong lại chấm trên cùng tập `X_test`, không chấm trên fold validation. Vì vậy con số này không phải điểm cross-validation thật. Tập valid tách ra từ đầu cũng không được dùng.
2. **Chỉ đo R².** Không có MAE/RMSE theo đơn vị tiền, không có baseline, ví dụ dự đoán bằng trung vị giá theo thành phố.
3. Phân cụm chạy `fit_transform` trên toàn bộ dữ liệu, kể cả cột `price`. k = 2 với ~1.400 cụm DBSCAN không cho ra kết luận nghiệp vụ nào.
4. Ví dụ suy luận nhập giá trị vô lý (40.000 sqft, lat −80, Raleigh thuộc bang AL) mà mô hình vẫn trả giá. Hàm không kiểm tra đầu vào.
5. Dùng thư viện GPU (`cuml`, `cupy`). Muốn chạy trên CPU phải đổi sang `sklearn`.
6. Cột `time` (unix) đưa thẳng vào mô hình mà không tách tháng/mùa.

## 5. Điều nhóm lấy được cho Smart Apartment
| Notebook làm | Ý nghĩa với BQL chung cư VN | Áp dụng? |
|---|---|---|
| Bộ thuộc tính căn: diện tích, phòng ngủ, phòng tắm, tiện ích, thú cưng, vị trí lat/long, thành phố/bang | Làm khung cho **bộ thuộc tính căn đầy đủ** GVHD yêu cầu. Thêm thuộc tính đặc thù VN: tòa, tầng, hướng, view, loại căn, diện tích thông thủy, tình trạng ở, số người | **Có**: dùng cho bảng `unit` và bộ dữ liệu giả lập |
| Quy trình khảo sát → làm sạch → tách đa nhãn → EDA → pipeline → so sánh nhiều mô hình → SHAP | Mẫu quy trình cho notebook phân tích của nhóm | **Có**: dùng làm khung, sửa các lỗi ở §4 |
| Hồi quy giá thuê theo thuộc tính | "Giá thuê tham chiếu" cho chủ căn/BQL. Là chức năng phụ, không phải nghiệp vụ vận hành cốt lõi | **Có nhưng phụ**: để trong notebook, có thể thêm một thẻ ở trang căn hộ |
| EDA theo vị trí (top đắt/rẻ, bản đồ) | Đổi thành **heatmap theo tòa × tầng × căn** cho tiêu thụ điện nước, nợ phí, phản ánh | **Có**: chuyển ý tưởng sang dashboard BQL |
| Phân cụm | Phân cụm căn theo **hồ sơ tiêu thụ** (căn ít dùng, gia đình đông người, căn bất thường) | Tùy chọn, nếu còn giờ |
| Dữ liệu là tin rao thị trường, một thời điểm | **Không có** chuỗi thời gian vận hành (điện, nước, phí, phản ánh) | **Phải giả lập**, đây là lý do GVHD yêu cầu dữ liệu giả lập |

**Kết luận:** notebook này dạy cách **mô tả căn hộ bằng thuộc tính** và **quy trình phân tích/hồi quy**. Bài toán vận hành của BQL (điện nước tháng này so với các kỳ trước, bất thường, dự báo, tổng quan cho BQL) không có trong notebook. Nhóm cần tự xây trên dữ liệu giả lập 24 tháng, áp dụng cùng quy trình nhưng sửa cách đánh giá: chia theo thời gian, có baseline, đo MAE và precision/recall cho phát hiện bất thường.
