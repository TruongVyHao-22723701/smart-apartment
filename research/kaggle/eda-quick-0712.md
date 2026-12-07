# Khảo sát nhanh dữ liệu thô Apartment Rent Data (07/12/2026)

Script: `research/kaggle/eda_quick.py` (chạy: `python research/kaggle/eda_quick.py`). Dữ liệu: `research/kaggle/apartments_for_rent_classified_{10K,100K}/*.csv` (nhóm tải, không commit). Đọc `sep=";"`, `encoding="cp1252"`, `na_values=["null"]`.

## 1. Hồ sơ dữ liệu (FACT, đo bằng script)
| Chỉ tiêu | 10K | 100K |
|---|---|---|
| Dòng × cột | 10.000 × 22 | 99.492 × 22 (tệp có 100.000 dòng dữ liệu; 508 dòng hỏng định dạng bị bỏ khi đọc) |
| Trùng hoàn toàn | 0 | **84 dòng** (không notebook nào khử trùng) |
| Thiếu `address` | 33,3% | **92,0%** |
| Thiếu `pets_allowed` | 41,6% | 60,7% |
| Thiếu `amenities` | 35,5% | 16,1% |
| `dropna()` toàn bảng còn | 2.570 (25,7%) | **2.932 (2,9%)** |
| id 10K có trong 100K | | **9.983 / 10.000 (99,8%)** |

- Giá: trung vị 1.350 USD, p99 4.250, max 52.500; diện tích trung vị 900 sqft; tương quan giá–diện tích chỉ **0,37**.
- 99,9% `housing/rent/apartment`, 100% USD, 99,99% `Monthly`; 91% từ RentDigs.com.
- **Thời gian không phải chuỗi:** 12/2018 → 12/2019, nhưng **98% tin rơi vào 4 tháng** (12/2018: 16.055; 02/2019: 31.328; 09/2019: 43.207; 12/2019: 7.337). Đây là các đợt cào dữ liệu, không học được mùa vụ.
- USD/sqft trung vị 1,47; theo bang: NC 1,13 · TX 1,34 · FL 1,40 · VA 1,53 · MD 1,68 · CO 1,72 · MA 2,12 · CA 2,60. Vị trí chi phối giá mạnh hơn diện tích.
- Ngoại lai IQR: chỉ theo giá 4.698 dòng (4,7%), ngưỡng [−160; 2.968]; theo giá hoặc diện tích 6.792.
- `price_display` trùng `price` ở 100% dòng (rò rỉ nếu dùng làm đặc trưng).

## 2. Amenities (100K, 83,9% tin có)
27 tiện ích. Phổ biến: Parking 52,5% · Pool 52,1% · Gym 44,7% · Patio/Deck 31,8% · Washer Dryer 31,1% · Storage 25,9% · Clubhouse 22,8% · Dishwasher 19,9% · AC 18,9% · Refrigerator 17,9% · Fireplace 17,8%. Hiếm: Elevator 5,2% · View 2,5% · Doorman 0,3% · Luxury 0,3% · Golf 0,03%.

Giá TB khi có tiện ích (không lọc giá): Doorman 2.986 (không có: 1.524) · Elevator 1.943 · View 1.829 · Wood Floors 1.763. **Âm:** Playground −311, Garbage Disposal −321, Clubhouse −152, Pool −52 USD so với tin không có.
→ "Giá theo tiện ích" là **tương quan có nhiễu**: Pool/Playground đi cùng căn ngoại ô rẻ hơn. Không được đọc là "có hồ bơi làm giá giảm". Bài học cho dự án: so sánh phải **trong nhóm tương tự** (cùng tòa, cùng loại căn), không so tuyệt đối.

## 3. Hệ quả cho Smart Apartment
1. Dataset là **tin rao thuê ở Mỹ, một thời điểm**: dùng để học **bộ thuộc tính căn** và **quy trình phân tích**, không dùng để hiệu chỉnh số liệu VN (USD, sqft, không có vận hành).
2. "Vị trí, địa chỉ" trong dataset thực chất là lat/long + city/state (address thiếu 92%). Bộ thuộc tính VN phải mô hình địa chỉ hành chính rõ ràng.
3. Không có chuỗi thời gian → điện nước theo kỳ phải **giả lập**, hiệu chỉnh bằng BDG2/LEAD đã có trong repo (#288).
