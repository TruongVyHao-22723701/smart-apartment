# Bộ chỉ số, dữ liệu giả lập và dashboard vận hành (PROPOSAL, bản chi tiết 07/12/2026)

Trạng thái: **PROPOSAL**. Bản đầu do Claude (claude.ai) soạn; Claude Code rà soát và làm chi tiết ngày 07/12 (`docs/plan/review-spec-0712.md`). Schema đối chiếu trên `origin/main` #321. Ngưỡng là `config_key` (`ai.a3.*`), không viết cứng. Ký hiệu: *k* = kỳ (tháng), *u* = căn, *b* = tòa, *c(u,k)* = tiêu thụ.

## 0. Nguyên tắc
1. **Một câu chuyện:** dữ liệu → chỉ số → phát hiện → hành động (phiếu, nhắc nợ) → kết quả (đóng cờ có kết luận). Mỗi biểu đồ trả lời được câu "BQL làm gì tiếp theo?".
2. **So sánh luôn có mốc:** kỳ trước, cùng kỳ năm trước, trung bình gần, nhóm căn tương tự.
3. **Kỳ hợp lệ:** điện nước chỉ tính trên kỳ đã khóa chỉ số (`billing_period.reading_locked_at IS NOT NULL`), cùng quy tắc với `v_report_water_loss`. Tài chính chỉ tính trên kỳ đã chốt (`financial_closed_at`). Kỳ đang mở hiện chữ "tạm tính".
4. **Không lộ cá nhân** ở màn tổng quan: chỉ có mã căn, không có tên (quy tắc `v_report_*`, NFR-04).
5. **Dữ liệu giả lập luôn có nhãn** "Dữ liệu giả lập" trên giao diện; cột `data_origin='synthetic'` (D-022).
6. **Bài học từ Kaggle** (review §C): so trong nhóm tương tự, chuẩn hóa theo kích thước, đánh giá mô hình chia theo thời gian và có baseline.

## 1. Từ điển dữ liệu giả lập
Script: `ml/sim/gen_ops.py` (bước 2 tạo), `seed=20261207`, tất định. Xuất CSV `ml/sim/out/*.csv` cho notebook, rồi seed Postgres. Quy mô: **1 dự án, 2 tòa (A, B), 20 tầng × 10 căn = 400 căn, 24 kỳ 2024-12 → 2026-11** (Q4; bước 2 kiểm trùng kỳ với seed demo #321).
Cột "Nguồn": **K** = Kaggle Apartment Rent Data · **R** = repo đã có · **P** = Property Service Dataset (chỉ tên cột) · **B** = BDG2/LEAD ở #288 · **G** = giả định (ASSUMPTION, ghi rõ).

### 1.1 `project` / `building` (dự án, tòa)
Địa chỉ **2 cấp tỉnh/thành – phường/xã**: chính quyền địa phương 2 cấp từ 01/07/2025 (Luật Tổ chức chính quyền địa phương 2025). Đây là SOURCE CLAIM, nhóm kiểm lại trên vbpl.vn trước khi đưa vào báo cáo. Bỏ cấp quận.
| Cột | Kiểu | Đơn vị / miền | Sinh | Nguồn |
|---|---|---|---|---|
| `project_code` | varchar(20) | `SA-SIM` | hằng | R (`project`) |
| `name` | varchar(200) | "Khu căn hộ giả lập Sông Xanh" | hằng | G |
| `province` | varchar(100) | Thành phố Hồ Chí Minh | hằng | G |
| `ward` | varchar(100) | tên phường giả | hằng | G |
| `street_address` | varchar(200) | "12 đường Số 9" (giả) | hằng | K (`address`) |
| `latitude`, `longitude` | numeric(9,6) | 10,7–10,9 / 106,6–106,8 | hằng | K |
| `handover_year` | smallint | 2018–2022 | hằng | G |
| `building_code` | varchar(20) | A, B | liệt kê | R (`building.code`) |
| `floors` | smallint | 20 | hằng | G |
| `common_amenities` | text[] | Hồ bơi, Gym, Sân chơi, Hầm xe, Thang máy | hằng | K (`amenities`, 27 giá trị) |

Mẫu (`building`): `A, Tòa A, 20 tầng, 2019` · `B, Tòa B, 20 tầng, 2021`. Chỉ có 2 dòng; 3 dòng còn lại không áp dụng.

### 1.2 `unit` + `unit_profile` (căn hộ: bộ thuộc tính đầy đủ)
`unit` đã có: `building_id, floor, code, area_m2_x100, area_type, occupancy_status`. Thêm **`unit_profile`** (1–1, add-only, PROPOSAL) cho phần còn thiếu:
| Cột | Kiểu | Miền | Phân phối sinh | Nguồn (cột Kaggle tương ứng) |
|---|---|---|---|---|
| `unit_id` | bigint FK | | | R |
| `code` | varchar(20) | `A-1204` = tòa-tầng-số | tất định | R |
| `unit_type` | varchar(12) | studio, 1PN, 2PN, 3PN | số căn 01–02 studio, 03–05 1PN, 06–09 2PN, 10 3PN (10/30/40/20%) | K (`bedrooms`) |
| `bedrooms` | smallint | 0–3 | theo `unit_type` | K |
| `bathrooms` | smallint | 1–2 | studio/1PN: 1; 2PN: 2 (80%); 3PN: 2 | K (`bathrooms`) |
| `area_m2` | numeric(6,2) | 32–110 | studio N(35, 2), 1PN N(52, 4), 2PN N(72, 5), 3PN N(98, 6) | K (`square_feet` ÷ 10,764) |
| `orientation` | varchar(4) | Đ, T, N, B, ĐN, ĐB, TN, TB | theo số căn (cố định mỗi trục) | G |
| `position` | varchar(8) | goc, giua | số căn 01, 10 = góc | G |
| `view` | varchar(20) | song, ho_boi, noi_khu, pho | theo hướng | K (amenity `View`) |
| `furnished` | varchar(10) | none, basic, full | 30/50/20% | G |
| `parking_slots` | smallint | 0–2 | 0: 35%, 1: 55%, 2: 10% | K (amenity `Parking`) |
| `pets_allowed` | boolean | | 60% true | K (`pets_allowed`) |
| `household_size` | smallint | 0–6 | trống: 0; còn lại theo `unit_type`: studio {1: 70%, 2: 30%}, 1PN {1: 30%, 2: 50%, 3: 20%}, 2PN {2: 25%, 3: 40%, 4: 30%, 5: 5%}, 3PN {3: 30%, 4: 40%, 5: 25%, 6: 5%} | P (`occupancy_count`) |
| `tenure` | varchar(10) | owner, tenant, vacant | 62/26/12% | R (`residency_type`) + G |
| `ref_rent_vnd` | bigint | VND/tháng | `area_m2` × 220.000 × (1 + 0,08 nếu view sông) × (1 + 0,1 nếu full nội thất), làm tròn 100.000 | K (học quy trình, không học số USD) |

`unit.occupancy_status` = `vacant` khi `tenure=vacant`, ngược lại `occupied`; 4 căn `renovating`.

Mẫu (5 dòng):
| code | type | PN | WC | m² | hướng | vị trí | view | nội thất | xe | người | tenure | giá thuê tham chiếu |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A-1201 | studio | 0 | 1 | 34,8 | ĐN | goc | song | full | 0 | 1 | tenant | 8.400.000 |
| A-1204 | 2PN | 2 | 2 | 71,6 | Đ | giua | noi_khu | basic | 1 | 3 | owner | 15.800.000 |
| A-1207 | 2PN | 2 | 2 | 73,2 | T | giua | ho_boi | none | 1 | 4 | owner | 16.100.000 |
| A-1210 | 3PN | 3 | 2 | 99,1 | TB | goc | pho | full | 2 | 5 | tenant | 24.000.000 |
| B-0805 | 1PN | 1 | 1 | 51,9 | N | giua | noi_khu | basic | 1 | 0 | vacant | 11.400.000 |

### 1.3 `resident_sim` (cư dân rút gọn, chỉ để có số người và tài khoản demo)
Không sinh họ tên thật; tên dạng "Cư dân A-1204-1". Seed thành `person` + `residency` (đã có) chỉ cho 3 căn demo; 397 căn còn lại chỉ có `household_size`.
| Cột | Kiểu | Miền | Sinh | Nguồn |
|---|---|---|---|---|
| `unit_code` | varchar | | | R |
| `ordinal` | smallint | 1..household_size | | G |
| `residency_type` | enum | owner, tenant, cohabitant | người 1 theo `tenure`, còn lại cohabitant | R |
| `age_band` | varchar | 0-17, 18-59, 60+ | 20/65/15% | G |
| `valid_from` | date | | kỳ đầu hoặc ngày chuyển đến | G |

Mẫu: `A-1204,1,owner,18-59,2024-12-01` · `A-1204,2,cohabitant,18-59,2024-12-01` · `A-1204,3,cohabitant,0-17,2024-12-01` · `A-1201,1,tenant,18-59,2025-06-01` · `A-1210,1,tenant,18-59,2024-12-01`.

### 1.4 `water_reading` → `meter_reading` (nước, đã có bảng)
Mỗi căn một đồng hồ `kind='unit'`, mỗi tòa một `kind='master'`. `source='simulated'`, `data_origin='synthetic'`, `status='locked'` sau khi khóa kỳ.
**Mô hình sinh** (m³/tháng): `c = household_size × 4,5 × S_w(tháng) × E_u × ε`, với
- `4,5 m³/người/tháng` ≈ 150 L/người/ngày (G, ASSUMPTION, gần mức sinh hoạt đô thị VN);
- `S_w`: tháng 4–8 = 1,08; tháng Tết (01/2025, 02/2026) = 0,80; còn lại 1,00 (G);
- `E_u ~ LogNormal(0; 0,15)` cố định theo căn (thói quen hộ);
- `ε ~ N(1; 0,08)`, cắt ≥ 0;
- căn trống: `c ~ U(0; 0,3)`; đang sửa: `U(0,5; 2)`.
Hiệu chỉnh: số người bình quân ≈ 2,77/căn có người → trung bình ≈ 12,5 m³/căn; căn 2PN 3–4 người ≈ 14–15 m³, gần thang đã rescale của mô hình #288 (`ml/water_forecast/out/model.json`, "rescaled to median 15.0"), nên dự báo dùng được mà không phải huấn luyện lại (B).
Chỉ số đồng hồ: `value(k) = value(k−1) + c(k)`, làm tròn 0,001 m³; giá trị đầu `U(100; 900)`.
Đồng hồ tổng: `master(b,k) = Σ c(u,k) × (1 + L)`, `L ~ N(0,08; 0,02)` (thất thoát nền 6–10%, G).

Mẫu (`meter_reading`, căn A-1204):
| period_code | value_m3 | consumption_m3 | source | status |
|---|---|---|---|---|
| 2026-07 | 612,400 | 16,000 | simulated | locked |
| 2026-08 | 627,900 | 15,500 | simulated | locked |
| 2026-09 | 642,700 | 14,800 | simulated | locked |
| 2026-10 | 656,900 | 14,200 | simulated | locked |
| 2026-11 | 682,500 | 25,600 | simulated | locked |

### 1.5 `elec_reading_sim` (điện, bảng mới, chỉ phân tích)
Điện căn hộ ở VN thường do EVN thu trực tiếp (Q1). Vì vậy điện **không tính phí, không đi qua `meter_reading`**: cột `value_m3_x1000`, trigger khóa kỳ và hóa đơn đều gắn với nước. Bảng mới add-only (PROPOSAL): `elec_reading_sim(id, unit_id, building_id, period_id, kwh_x1000, source='simulated', data_origin='synthetic')`, giả định "đồng hồ thông minh hoặc cư dân tự nhập".
**Mô hình:** `e = (60 + 85 × household_size + 1,2 × area_m2) × S_e(tháng) × E_u' × ε`, `S_e`: tháng 4–8 = 1,30 (điều hòa); tháng 12–2 = 0,90; còn lại 1,00; `E_u' ~ LogNormal(0; 0,20)`; căn trống `U(5; 15)` kWh.
Mẫu: `A-1204,2026-07,438,2` · `A-1204,2026-11,331,5` · `A-1201,2026-11,148,0` · `A-1210,2026-11,566,9` · `B-0805,2026-11,9,4` (mã căn, kỳ, kWh).

### 1.6 `fee_payment_sim` (phí và thanh toán → `receivable`, `payment_txn` đã có)
Phí quản lý `area_m2 × 12.000 đ` (G) + nước `c × 18.000 đ/m³` (G, nếu cấu hình phí nước hiện có khác thì dùng cấu hình) + phí xe. Hạn nộp ngày 15 tháng sau. Hành vi trả (G): đúng hạn 80%, trễ 1–30 ngày 12%, trễ 31–90 ngày 5%, nợ dài (> 90 ngày, lặp lại mỗi kỳ) 3% số căn, cố định theo căn. Căn trống vẫn có phí quản lý.
Mẫu: `A-1204,2026-11,phải thu 1.320.000,hạn 2026-12-15,đã thu 0` · `A-1204,2026-10,1.111.000,2026-11-15,thu 2026-11-09` · `A-1210,2026-10,1.645.000,2026-11-15,thu 2026-12-02` · `B-0805,2026-11,623.000,2026-12-15,0` · `A-0306,2026-07,980.000,2026-08-15,chưa thu (nợ > 90 ngày)`.

### 1.7 `ticket_sim` (phản ánh → `ticket` đã có)
Tần suất `Poisson(λ = 3 phiếu/100 căn/tháng)`, mùa mưa (tháng 6–10) ×1,3. `scope` (enum có sẵn, thay `category` tự do): internal 70%, common 20%, warranty 7%, outside 3%. Thời gian xử lý `LogNormal`, trung vị 26 giờ, p90 ≈ 96 giờ; `due_at = created_at + 72h`. Trạng thái đóng ghi vào `ticket_status_history` (S2 đọc từ đây). Điểm hài lòng 1–5 (P `resident_feedback_score`): 5: 40%, 4: 35%, 3: 15%, ≤ 2: 10%.
Mẫu: `A-1204,2026-11-18 09:12,internal,"Kiểm tra nước tăng bất thường",closed 2026-11-19 15:40` · `A-0710,2026-10-03,common,"Đèn hành lang tầng 7",closed sau 20h` · `B-1502,2026-11-25,warranty,"Thấm trần WC",in_progress` · `A-1801,2026-09-14,internal,"Ổ cắm bếp",closed sau 30h` · `B-0303,2026-11-02,outside,"Internet",closed sau 120h (trễ SLA)`.

### 1.8 `sim_anomaly_label` (nhãn bất thường chèn, để chấm luật)
CSV + bảng (PROPOSAL): `unit_code | building_code | period_from | period_to | kind | magnitude | expected_rule`. Chỉ notebook và màn đánh giá đọc; người dùng vận hành không thấy nhãn.
| unit/tòa | từ → đến | kind | cách chèn | luật kỳ vọng (cấu hình hiện có) |
|---|---|---|---|---|
| A-1204 | 2026-11 → | leak | +11,4 m³ từ kỳ chèn, kéo dài | `zscore` |
| B-0805 (trống) | 2026-10 → | vacant_usage | 6–8 m³ dù `vacant` | gợi ý `vacant_usage` (+ `zscore`) |
| A-0912 | 2026-10 → 2026-11 | meter_stuck | 0 m³ trong 2 kỳ, căn có người | `zero_streak` |
| B-1407 | 2026-11 | typo | chỉ số nhập thừa 1 chữ số (c ≈ ×10) | `jump` |
| Tòa A | 2026-11 | master_loss | đồng hồ tổng +14% so với nền | `master_loss` |
| A-1210 (5 người) | 2026-11 | none (đối chứng) | dùng cao nhưng đúng số người | không bắn (thử báo nhầm của `peer_outlier`) |
Ngoài 6 nhãn demo, script chèn ngẫu nhiên thêm 2% căn-kỳ (leak 60%, stuck 20%, typo 20%) để có đủ mẫu tính P/R/F1.

### 1.9 Đoạn code Kaggle → dùng ở đâu (trả lời "tham khảo code để áp dụng")
| Code Kaggle (ô) | Làm gì | Dùng trong dự án |
|---|---|---|
| abhashrai ô 7–9: `% thiếu`, `nunique`, `value_counts` | Hồ sơ dữ liệu | Notebook §1 "hồ sơ dữ liệu giả lập"; màn SYSADMIN "chất lượng dữ liệu" (căn thiếu chỉ số) |
| abhashrai ô 24: `str.get_dummies(sep=',')` | Tách tiện ích đa nhãn | Tách `common_amenities`, đếm tiện ích theo dự án |
| harleen ô 26: lọc IQR | Ngoại lai | Notebook: IQR theo lịch sử căn, so với `zscore` (P/R); API gợi ý |
| harleen ô 21/48: `pd.qcut(…, 3, labels=[…])` | Thấp/trung/cao | Huy hiệu cư dân "nhà bạn thuộc nhóm dùng nước **cao**" trong nhóm tương tự |
| josephdemey ô 11: USD/sqft theo bang | Chuẩn hóa kích thước | U6 m³/người, kWh/m² |
| josephdemey ô 19: giá TB theo tiện ích | Đo giá trị thuộc tính | Tiêu thụ TB theo `unit_type`, `household_size`; minh họa vì sao phải so trong nhóm (tương quan nhiễu) |
| harleen ô 52: bảng RMSE/MAE/R² nhiều mô hình | So mô hình | Đã có: `ml/water_forecast/train_monthly.py` (naive, seasonal naive, Huber; MAE/MASE) |
| abhashrai ô 56: `housing_prediction()` | Hàm suy luận | Chỉ trong notebook: hàm giá thuê tham chiếu **có kiểm đầu vào** (sửa lỗi gốc) |

## 2. Danh mục chỉ số
### 2.1 Điện nước (trọng tâm GVHD)
| Mã | Chỉ số | Công thức | Nguồn dữ liệu | Ghi chú |
|---|---|---|---|---|
| U1 | Tiêu thụ căn | `c(u,k)` = tiêu thụ đã lưu + δ hiệu chỉnh đã duyệt (như `ConsumptionReader`, FR-MTR-07) | `meter_reading`; điện: `elec_reading_sim` | |
| U2 | So kỳ trước | `(c(u,k) − c(u,k′)) / c(u,k′)`, *k′* = kỳ hợp lệ gần nhất trong 3 kỳ | U1 | Mẫu = 0 hoặc không có *k′* → "không so được" |
| U3 | So cùng kỳ | `(c(u,k) − c(u,k−12)) / c(u,k−12)` | U1 | Cần ≥ 13 kỳ |
| U4 | So trung bình gần | `c(u,k) / mean(6 kỳ hợp lệ gần nhất)` | U1 | Chỉ để hiển thị; luật dùng `window_periods` = 12 |
| U5 | So căn tương tự | `c(u,k) / median{c(v,k)}`, *v* cùng dự án, cùng `unit_type`, cùng nhóm `household_size` {1, 2, 3–4, ≥5}; nhóm < 5 căn thì bỏ điều kiện số người | `unit_profile` | Trả lời "nhà tôi dùng nhiều hay ít?" |
| U5b | Hạng trong nhóm | `qcut(3)` của nhóm U5 → thấp / trung bình / cao | U5 | Áp dụng harleen |
| U6 | Cường độ | `c / household_size` (m³/người), `e / area_m2` (kWh/m²) | `unit_profile` | `household_size = 0` → không tính |
| U7 | Thất thoát tòa | `loss_pct` của `v_report_water_loss` | view có sẵn | NULL khi thiếu chỉ số căn |
| U8 | Dự báo kỳ tới | `next_forecast_m3` của `GET /ai/water-forecast` | #288 có sẵn | Không viết lại |

### 2.2 Bất thường
| Luật | Điều kiện (code thật, `rules.ts`) | Cấu hình hiện có | Ghi DB? |
|---|---|---|---|
| `jump` | `c ≥ jump_factor × mean(tối đa window_periods kỳ hợp lệ)`, cần ≥ `min_periods` kỳ | 3,0 · 12 · 6 | Có |
| `zscore` | `(c − mean)/sd ≥ zscore` (chỉ chiều tăng); `jump` bắn thì `zscore` bỏ qua | 3,0 | Có |
| `zero_streak` | `c = 0` trong `zero_periods` kỳ liên tiếp (**không** kiểm có người ở) | 2 | Có |
| `master_loss` | `loss_pct > loss_pct` cấu hình | 20 | Có |
| `vacant_usage` *(mới)* | `unit.occupancy_status='vacant'` và `c > 1 m³` | `ai.a3.vacant_m3` (đề xuất) | **Không**: gợi ý trong API (CHECK `rule_code` chặn) |
| `peer_outlier` *(mới)* | U5 > 2,5 trong 2 kỳ liên tiếp | `ai.a3.peer_ratio` (đề xuất) | **Không**: gợi ý |
| dự báo | `abs(z) ≥ ai.forecast.z_threshold` (3,327) | có | Trong `GET /ai/water-forecast` |
Đóng cờ bắt buộc có kết luận `confirmed / false_alarm / unknown` (BR-773, trigger có sẵn).

### 2.3 Tài chính · 2.4 Dịch vụ · 2.5 Cư trú
| Mã | Chỉ số | Công thức trên schema thật |
|---|---|---|
| F1 | Tỷ lệ thu kỳ | `Σ thu phân bổ vào receivable kỳ k / Σ amount_vnd kỳ k` |
| F2 | Thu đúng hạn | % căn có tổng thu với `received_date ≤ due_date` ≥ phải thu kỳ (nên có) |
| F3 | Nợ theo tuổi | `v_report_debt_aging`, nhóm 0–30/31–60/61–90/>90 ngày tính trong API: `Clock.today − due_date` |
| F4 | Top căn nợ | `v_receivable_balance` theo `unit_id` → `unit.code`, số kỳ nợ liên tiếp; không có tên người |
| S1 | Phiếu mở / quá hạn | `v_report_ticket_open`, `due_at < now` theo `Clock`; nhóm theo `scope` |
| S2 | Thời gian xử lý | trung vị, p90 của `(thời điểm to_status='closed' trong ticket_status_history) − created_at` |
| S3 | Đúng SLA | % phiếu đóng trước `due_at` |
| S4 | Phiếu / 100 căn / tháng | S1 tổng ÷ số căn × 100 |
| S5 | Bảo trì đúng lịch | `v_report_maintenance_open` (nên có) |
| R1 | Lấp đầy | căn `occupied` / tổng căn |
| R2 | Cơ cấu | owner / tenant / vacant theo `unit_profile.tenure` |
| R3 | Người / căn có người | `mean(household_size)` trên căn có người |

## 3. Luồng dữ liệu
```mermaid
flowchart LR
  G["gen_ops.py<br/>seed 20261207"] --> C["CSV ml/sim/out<br/>(notebook)"]
  G --> S["seed Postgres<br/>data_origin=synthetic"]
  S --> T1[("unit, unit_profile")]
  S --> T2[("meter_reading (nước)")]
  S --> T3[("elec_reading_sim")]
  S --> T4[("receivable, payment_txn, ticket")]
  T2 --> L["Khóa kỳ<br/>reading_locked_at"]
  L --> A3["POST /ai/a3/run<br/>anomaly_flag"]
  L --> V["v_report_water_loss"]
  T1 & T2 & T3 & T4 & V --> API["/analytics/* API chỉ số"]
  A3 --> API
  F["GET /ai/water-forecast (#288)"] --> D
  API --> D["Dashboard theo vai trò"]
  C --> N["Notebook: EDA, P/R/F1, MAE"]
```
```mermaid
flowchart LR
  F1["Cờ open<br/>(A3 hoặc dự báo)"] --> B["BQL bấm 'Tạo phiếu kiểm tra'"]
  B --> T["ticket (internal)<br/>+ anomaly_flag_ticket"]
  T --> K["Kỹ thuật kiểm tra tại căn"]
  K --> C{"Kết luận"}
  C -->|đúng| Cf["đóng cờ confirmed"]
  C -->|báo nhầm| Fa["đóng cờ false_alarm"]
  C -->|chưa rõ| U["đóng cờ unknown"]
  Cf & Fa --> P["Precision vận hành = confirmed / (confirmed + false_alarm)"]
  L["sim_anomaly_label"] --> E["Notebook: P/R/F1 theo luật"]
  F1 --> E
```

## 4. Ví dụ tính tay
### 4.1 Căn A-1204 (2PN, 3 người), nước 13 kỳ
| Kỳ | 25-11 | 25-12 | 26-01 | 26-02 (Tết) | 26-03 | 26-04 | 26-05 | 26-06 | 26-07 | 26-08 | 26-09 | 26-10 | **26-11** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| m³ | 14,0 | 13,5 | 12,8 | 11,0 | 13,2 | 14,6 | 15,8 | 16,4 | 16,0 | 15,5 | 14,8 | 14,2 | **25,6** |
- **U2** = (25,6 − 14,2) / 14,2 = **+80,3%**
- **U3** = (25,6 − 14,0) / 14,0 = **+82,9%**
- **U4** = 25,6 / mean(15,8; 16,4; 16,0; 15,5; 14,8; 14,2 = 15,45) = **1,66 lần**
- **U5**: nhóm 2PN, 3–4 người, trung vị kỳ 26-11 = 15,0 m³ → 25,6 / 15,0 = **1,71 lần**; U5b = **cao**
- **U6** = 25,6 / 3 = **8,5 m³/người** (nhóm: 15,0 / 3,5 ≈ 4,3)
- **Luật (cấu hình hiện có):** 12 kỳ trước: mean = 171,8 / 12 = **14,32**; sd (n−1) = √(26,42 / 11) = **1,55**.
  - `jump`: 25,6 ≥ 3,0 × 14,32 = 42,95? **Không** (với 2,0 cũng không: 28,63).
  - `zscore`: (25,6 − 14,32) / 1,55 = **7,28 ≥ 3,0 → bắn**.
  - `peer_outlier`: 1,71 < 2,5 → không.
- **Cư dân thấy:** *"Nước tháng 11/2026 của căn bạn là 25,6 m³, cao hơn 80% so với tháng 10 (14,2 m³) và 83% so với tháng 11/2025, gấp 1,7 lần căn 2 phòng ngủ 3–4 người cùng dự án. Nếu không có thêm người ở, hãy kiểm tra rò rỉ (bồn cầu, vòi, đường ống)."*

### 4.2 Tòa A, kỳ 2026-11, thất thoát U7
Tòa A: 176 căn có người × ≈ 12,5 m³ + căn trống ≈ 2.190 m³. Đồng hồ tổng 2.800 m³; không thiếu chỉ số căn → `loss = (2.800 − 2.190) / 2.800 = 610 / 2.800 = 21,79%` > 20 → **`master_loss` bắn**. Kỳ 2026-10: tổng 2.240, căn 2.062 → 178 / 2.240 = 7,95%, không bắn. MoM tổng căn = 2.190 / 2.062 − 1 = +6,2%.

### 4.3 Mẫu câu giải thích (theo luật, không dùng LLM)
`"{Tiện ích} tháng {m}/{y} của căn bạn là {c} {đv}, {cao/thấp} hơn {U2}% so với tháng {m′}{, và {U3}% so với cùng kỳ năm trước}{, gấp {U5} lần căn {loại} {nhóm người} cùng dự án}. {Gợi ý theo luật}"`. Gợi ý: `zscore`/`jump` → "kiểm tra rò rỉ"; `zero_streak` → "đồng hồ có thể kẹt, BQL sẽ kiểm tra"; U5b thấp → "nhà bạn dùng tiết kiệm hơn nhóm tương tự".

## 5. Wireframe
Biểu đồ: 4 component SVG tự viết trong `apps/web/src/ui/charts/` (`Sparkline`, `LineChart` nhiều đường, `HeatmapGrid`, `StackedBar`), mặc định không thêm phụ thuộc (review câu 2). Màu theo token `apps/web/src/ui`: bình thường = trung tính, **cao = cam**, **cờ = đỏ**, thấp = xanh lá; luôn kèm chữ/biểu tượng (không chỉ dựa vào màu).

### 5.1 BQL: Tổng quan vận hành (`/bql/analytics`)
```
┌ Tổng quan vận hành ─ [Dự án SA-SIM ▼] [Tòa A ▼] [Kỳ 2026-11 ▼]   [Dữ liệu giả lập]┐
│┌Lấp đầy──┐┌Tỷ lệ thu─┐┌Tổng nợ───┐┌Phiếu quá hạn┐┌Nước tòa─┐┌Điện tòa─┐┌Cờ mở──┐│
││ 88,0%   ││ 91,4%    ││186,4 tr  ││ 4           ││2.190 m³ ││65.700kWh││ 5  ●  ││
││▲0,5 ⌒⌒  ││▼1,2 ⌒⌒   ││▮▮▮▯ tuổi ││▲2           ││▲6,2% MoM││▼1,8% MoM││→bảng  ││
│└─────────┘└──────────┘└──────────┘└─────────────┘└YoY+3,9%┘└─────────┘└───────┘│
│┌ Nước tòa A, 24 kỳ (LineChart) ─────────────────┐┌ Thất thoát tổng–nhánh ─────┐│
││ ── kỳ này  ┄┄ cùng kỳ năm trước  ░ dải TB±1sd   ││ cột: tổng (xám) vs nhánh   ││
││ ◆ dự báo kỳ tới (#288)  trục X: kỳ, Y: m³       ││ đường: loss% ; vạch 20%    ││
│└─────────────────────────────────────────────────┘└ 26-11: 21,8% ● đỏ ─────────┘│
│┌ Heatmap tầng × căn (HeatmapGrid) [chỉ số: U4 ▼ | U5] ┐┌ Bảng bất thường ──────┐│
││ tầng 20 ▢▢▢▢▢▢▢▢▢▢   màu: <0,8 xanh, 0,8–1,25 xám,  ││ Căn  Luật   Mức  Kỳ   ││
││ ...                    1,25–2 cam, >2 đỏ, ✕ thiếu    ││A-1204 zscore z7,3 [Tạo││
││ tầng 12 ▢▢▢■▢▢▢▢▢▢   bấm ô → Chi tiết căn           ││ phiếu] [Xem căn]      ││
││ tầng 01 ▢▢▢▢▢▢▢▢▢▢                                   ││B-0805 gợi ý: căn trống││
│└──────────────────────────────────────────────────────┘└ dùng nước ───────────┘│
│┌ Công nợ theo tuổi (StackedBar 12 kỳ) ┐┌ Dịch vụ: phiếu theo scope/tháng, S2, S3 ┐│
│└──────────────────────────────────────┘└────────────────────────────────────────┘│
└───────────────────────────────────────────────────────────────────────────────────┘
```
Tương tác: thẻ "Cờ mở" → cuộn tới bảng bất thường; ô heatmap/dòng bảng → §5.2; "Tạo phiếu" → hộp xác nhận (mô tả điền sẵn số liệu) → tạo ticket + liên kết cờ; thẻ "Tổng nợ" → trang công nợ (nếu có).

### 5.2 BQL: Chi tiết căn (`/bql/analytics/units/:id`)
```
┌ Căn A-1204 · Tòa A · tầng 12 · 2PN · 71,6 m² · Đ · giữa · 3 người · chủ ở  [giả lập]┐
│ Thuộc tính: WC 2 · view nội khu · nội thất cơ bản · 1 chỗ xe · thú cưng: có          │
│┌ Nước 24 kỳ (LineChart): ── căn ┄┄ cùng kỳ ··· trung vị nhóm 2PN 3–4 người ─────────┐│
││ ● kỳ bị cờ (đỏ), ◆ dự báo, dải low–high (#288)                                     ││
│└────────────────────────────────────────────────────────────────────────────────────┘│
│ [Nước | Điện]  U2 +80,3% · U3 +82,9% · U4 1,66× · U5 1,71× (cao) · 8,5 m³/người      │
│ Lịch sử cờ: 2026-11 zscore (open) [Tạo phiếu]   Phiếu: #— · Công nợ: 1.320.000 (chưa)│
└──────────────────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Kỹ thuật: Việc kiểm tra (`/tech/anomalies`)
```
┌ Cờ cần kiểm tra · phạm vi: tòa được giao                        [Mở 5 | Đã đóng] ┐
│ Căn/Tòa  Luật         Số liệu              Phiếu     Hành động                    │
│ A-1204   zscore       25,6 m³ (TB 14,3)    #T-0412   [Đóng cờ ▼ đúng/báo nhầm/?]  │
│ Tòa A    master_loss  21,8% (ngưỡng 20%)   —         [Đóng cờ ▼]                  │
│ A-0912   zero_streak  0 m³ × 2 kỳ          —         [Đóng cờ ▼]                  │
│ ─ Thất thoát tổng–nhánh 12 kỳ (cột + đường)  ─ Phiếu của tôi: mở 3, quá hạn 1     │
└───────────────────────────────────────────────────────────────────────────────────┘
```
Đóng cờ: chọn kết luận + ghi chú → `POST /anomaly-flags/:id/close` (có sẵn). Dòng chuyển sang tab "Đã đóng".

### 5.4 Cư dân: Điện nước của tôi (`/resident/usage`)
```
┌ Điện nước của tôi · A-1204                                  [Dữ liệu giả lập] ┐
│ [Nước] [Điện]                                                                 │
│ ┌ Tháng 11/2026 ─────────────────────┐  Nhóm: 2PN, 3–4 người ● CAO            │
│ │ 25,6 m³   ▲ 80% so với T10          │  ▢▢▢▢▢▢ thấp | trung bình | [cao]      │
│ │           ▲ 83% so với T11/2025     │                                        │
│ └─────────────────────────────────────┘                                        │
│ ⚠ "Nước tháng 11/2026 … hãy kiểm tra rò rỉ."   [Báo rò rỉ (tạo phản ánh)]      │
│ 13 kỳ gần nhất (cột): căn mình vs ┄ trung vị nhóm                              │
│ Phí kỳ này: 1.320.000 đ · hạn 15/12/2026   [Thanh toán]                        │
└───────────────────────────────────────────────────────────────────────────────┘
```
"Báo rò rỉ" tạo phản ánh có sẵn mô tả + số liệu (luồng ticket hiện có).

### 5.5 Vai trò "nên có" (cùng component, cấu hình khác)
- **ACCOUNTANT:** thẻ F1, F3; StackedBar tuổi nợ; bảng F4 top căn nợ; nút nhắc nợ theo nhóm tuổi (luồng có sẵn).
- **ADMIN_CSKH:** thẻ S1, S3, S4; cột phiếu theo `scope`/tháng; danh sách phiếu quá hạn.
- **BQT_REP:** một trang chỉ đọc: R1, F1, F3, S3, U7, đường 12 kỳ; nút xuất CSV.
- **TREASURER, GUARD, SYSADMIN:** để sau. SYSADMIN có thể xem `v_report_meter_anomaly` và cấu hình `ai.a3.*` (đã có).

## 6. Phân theo vai trò (9 vai trò trong `role`)
| Vai trò | Câu hỏi | Màn | Phạm vi (`role_assignment.scope`) | Ưu tiên |
|---|---|---|---|---|
| BQL_HEAD | Tòa vận hành tốt không, xử lý gì trước? | §5.1, §5.2 | global hoặc building | **Phải có** |
| TECH | Căn nào cần kiểm tra? | §5.3 | building | **Phải có** |
| RESIDENT | Nhà tôi dùng nhiều hay ít, còn nợ bao nhiêu? | §5.4 | unit | **Phải có** |
| ACCOUNTANT | Thu bao nhiêu, ai nợ? | §5.5 | global/building | Nên có |
| ADMIN_CSKH | Phiếu nào trễ? | §5.5 | global/building | Nên có |
| BQT_REP | BQL có hiệu quả, tiền có minh bạch? | §5.5 chỉ đọc | global | Nên có |
| TREASURER, GUARD, SYSADMIN | | | | Để sau |

## 7. Đặc tả API (mới, trừ dòng ghi "có sẵn")
Mọi endpoint lọc theo phạm vi của `role_assignment` qua Policy hiện có; tên quyền cụ thể đối chiếu khi code (theo mẫu `anomaly.controller.ts`, `forecast.controller.ts`). Tham số kỳ `period_code=YYYY-MM`, mặc định = kỳ khóa mới nhất.
| Endpoint | Tham số | Trả về (cột chính) | Vai trò |
|---|---|---|---|
| `GET /analytics/overview` | `building_id`, `period_code` | `occupancy_pct, collection_pct, debt_total_vnd, debt_aging[{bucket, vnd}], tickets_overdue, water_m3, water_mom_pct, water_yoy_pct, elec_kwh, elec_mom_pct, loss_pct, flags_open, sparkline{metric:[12]}, is_provisional` | BQL_HEAD, BQT_REP (chỉ đọc) |
| `GET /analytics/building-series` | `building_id`, `utility` = water hoặc elec, `periods=24` | `[{period_code, total, same_period_last_year, mean6, sd6}]` + `forecast_next` | BQL_HEAD, TECH |
| `GET /analytics/heatmap` | `building_id`, `period_code`, `metric` = u4 hoặc u5, `utility` | `[{unit_id, unit_code, floor, stack, value, band: low/normal/high/flag/missing}]` | BQL_HEAD, TECH |
| `GET /analytics/units/:unit_id` | `utility`, `periods=24` | `profile{…§1.2}`, `series[{period_code, c, same_period_last_year, peer_median, flagged}]`, `u2,u3,u4,u5,u5b,u6`, `flags[]`, `open_ticket_id` | BQL_HEAD, TECH (tòa mình) |
| `GET /analytics/anomalies` | `building_id`, `period_code`, `status` | cờ thật (`anomaly_flag`) + gợi ý (`vacant_usage`, `peer_outlier`, dự báo `check=true`), mỗi dòng `{unit_code, rule, value, reference, ticket_id}` | BQL_HEAD, TECH |
| `POST /analytics/anomalies/:flag_id/ticket` | — | `{ticket_id}`; tạo ticket `scope=internal`, mô tả có số liệu, ghi `anomaly_flag_ticket` | BQL_HEAD |
| `GET /me/usage` | `utility`, `periods=13` | `unit_code, series, u2, u3, u5, u5b, explanation, fee_due{amount_vnd, due_date}` | RESIDENT (căn trong phạm vi `unit`) |
| `GET /analytics/finance` | `building_id`, `period_code` | F1–F4 | ACCOUNTANT, BQL_HEAD |
| `GET /analytics/service` | `building_id`, `from`, `to` | S1–S4 theo `scope`, tháng | ADMIN_CSKH, BQL_HEAD |
| `GET /ai/water-forecast` (có sẵn) | `building_id`, `period_code` | `units[{actual_m3, forecast_m3, low_m3, high_m3, z, status, a3_rules, next_forecast_m3, history[12]}]` | theo controller hiện có |
| `GET /anomaly-flags`, `POST /anomaly-flags/:id/close`, `POST /ai/a3/run` (có sẵn) | | | theo controller hiện có |
Schema thêm (một migration add-only, PROPOSAL): `unit_profile`, `elec_reading_sim`, `anomaly_flag_ticket`, `sim_anomaly_label`; `config_key` `ai.a3.vacant_m3`, `ai.a3.peer_ratio`. Không sửa bảng cũ.

## 8. Tiêu chí chấp nhận (viết được thành test e2e)
Dữ liệu là dữ liệu giả lập seed `20261207`; số mục tiêu ở §4 phải đúng sau khi sinh (bước 2 chạy script rồi cập nhật số thật nếu lệch).
**BQL tổng quan**
- AC-01 Đăng nhập BQL_HEAD, mở `/bql/analytics`, chọn tòa A, kỳ 2026-11: thấy 7 thẻ KPI, mỗi thẻ có số và mũi tên so kỳ trước; nhãn "Dữ liệu giả lập" hiển thị.
- AC-02 Thẻ "Nước tòa" = tổng U1 các căn tòa A kỳ 2026-11 (so khớp với `GET /analytics/overview`), MoM và YoY khớp công thức U2/U3 trên tổng tòa.
- AC-03 Biểu đồ 24 kỳ có 3 lớp: kỳ này, cùng kỳ năm trước, điểm dự báo; số điểm = 24.
- AC-04 Heatmap có 200 ô; ô A-1204 có `band=flag` (đỏ); bấm ô mở `/bql/analytics/units/{id}` của A-1204.
- AC-05 Bảng bất thường có A-1204 `zscore`, Tòa A `master_loss`, A-0912 `zero_streak`, B-1407 `jump`; B-0805 hiện dạng "gợi ý"; A-1210 **không** có trong bảng.
- AC-06 Bấm "Tạo phiếu" ở A-1204 → ticket mới `scope=internal` có mô tả chứa "25,6 m³"; dòng bảng hiện mã phiếu; bấm lần hai không tạo phiếu thứ hai.
- AC-07 Không có tên người ở bất kỳ phản hồi nào của `/analytics/overview`, `/heatmap`, `/anomalies`.
- AC-08 Chọn kỳ chưa khóa → các thẻ ghi "tạm tính".
**Chi tiết căn**
- AC-09 Trang A-1204 hiện đủ thuộc tính §1.2 và U2 = +80,3%, U3 = +82,9%, U5 = 1,71 (làm tròn 0,01).
**Kỹ thuật**
- AC-10 TECH được giao tòa A thấy cờ tòa A, không thấy cờ tòa B.
- AC-11 Đóng cờ A-1204 với kết luận "đúng" → cờ sang "Đã đóng"; mở lại không sửa được (trigger); thẻ "Cờ mở" của BQL giảm 1.
- AC-12 Đóng cờ không chọn kết luận → bị chặn (BR-773).
**Cư dân**
- AC-13 RESIDENT của A-1204 mở `/resident/usage`: thấy 25,6 m³, "▲ 80%", "▲ 83%", huy hiệu "cao", câu giải thích đúng mẫu §4.3.
- AC-14 RESIDENT của A-1204 gọi `/me/usage` không thể lấy dữ liệu căn khác (thử `unit_id` khác → 403).
- AC-15 "Báo rò rỉ" tạo phản ánh có mô tả chứa số liệu kỳ.
**Chỉ số và mô hình (notebook)**
- AC-16 Notebook in bảng P/R/F1 theo luật trên `sim_anomaly_label` và MAE dự báo chia theo thời gian (train ≤ 2026-05, test 2026-06…11), có baseline naive và seasonal naive.

## 9. Kịch bản demo 5–7 phút (số liệu mục tiêu của dữ liệu giả lập)
| Phút | Bấm | Thấy | Nói |
|---|---|---|---|
| 0:00 | Mở notebook, bảng §1.9 | Kaggle: 7 notebook, lỗi đánh giá | "Người ta làm định giá thuê; 6/7 đánh giá sai. Bọn em lấy bộ thuộc tính và cách so trong nhóm, sửa cách đánh giá, áp vào vận hành." |
| 0:45 | Đăng nhập BQL, `/bql/analytics`, tòa A, 11/2026 | Nước tòa 2.190 m³ ▲6,2%; cờ mở 5; thất thoát 21,8% | "Đây là tổng quan một trang. Nước tháng này tăng so với tháng trước, thất thoát vượt ngưỡng 20%." |
| 1:45 | Biểu đồ 24 kỳ | Đường cùng kỳ, mùa khô cao, Tết thấp, điểm dự báo | "So với cùng kỳ và dự báo của mô hình huấn luyện trên dữ liệu đồng hồ thật BDG2." |
| 2:30 | Heatmap U5 → ô đỏ tầng 12 | A-1204 | "Khoanh ra căn: gấp 1,7 lần căn 2PN 3–4 người." |
| 3:00 | Chi tiết căn A-1204 | +80% MoM, +83% YoY, z = 7,3 | "Luật thống kê bắn, luật nhảy vọt thì không, vì 25,6 chưa tới 3 lần trung bình. Ngưỡng là cấu hình." |
| 3:40 | "Tạo phiếu kiểm tra" | Phiếu #… | "Từ số liệu sang hành động." |
| 4:10 | Đăng nhập Kỹ thuật, `/tech/anomalies` | Cờ A-1204 có phiếu | Đóng cờ "đúng" → "Mỗi kết luận được ghi để đo độ chính xác luật." |
| 5:00 | Đăng nhập Cư dân A-1204, `/resident/usage` | 25,6 m³, huy hiệu cao, câu giải thích | "Cư dân thấy so sánh với chính mình và với hàng xóm tương tự, không lộ tên ai." |
| 5:50 | Notebook: P/R/F1, MAE | Bảng số | "Luật được chấm trên nhãn chèn sẵn; dự báo chia theo thời gian, có baseline." |
| 6:30 | (nếu hỏi) Kế toán/BQT | cùng component | "Cùng lớp số liệu, mỗi vai trò thấy phần của mình." |

## 10. Logic cần nhóm chốt (mặc định in đậm)
| # | Câu hỏi | Mặc định |
|---|---|---|
| Q1 | Điện có tính phí? | **Không**, chỉ phân tích; bảng `elec_reading_sim` |
| Q2 | Căn tương tự | **Cùng dự án + `unit_type` + nhóm số người**; nhóm < 5 căn bỏ điều kiện số người |
| Q3 | Ngưỡng | **Giữ cấu hình hiện có** (jump 3,0; zscore 3,0; loss 20%); dữ liệu demo hiệu chỉnh theo |
| Q4 | Quy mô, kỳ | **400 căn, 24 kỳ 2024-12 → 2026-11**; kiểm trùng seed demo trước |
| Q5 | Bất thường demo | **6 nhãn ở §1.8** |
| Q6 | Biểu đồ | **SVG tự viết** (phương án: `recharts` theo D-133) |
| Q7 | Vai trò hôm nay | **BQL_HEAD, TECH, RESIDENT**; còn lại nếu còn giờ |
| Q8 | Schema mới | **Một migration add-only** (§7 cuối) |
