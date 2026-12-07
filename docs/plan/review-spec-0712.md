# Rà soát spec chỉ số/dashboard và tài liệu Kaggle (07/12/2026)

Người rà soát: Claude Code (phiên bước 1, `prompt-review-spec-0712.md`). Đối chiếu với: `docs/plan/gvhd-feedback-0612.md` (chuẩn), dữ liệu thô (`research/kaggle/eda-quick-0712.md`), **code gốc 7 notebook** đọc trực tiếp trên Kaggle bằng trình duyệt trong app (bản `__results__.html`, 07/12), và schema/code trên **`origin/main` tại #321** (`c247ec17`). Lưu ý: `main` cục bộ của máy nhóm đang ở #272, cũ hơn 49 PR. Đọc schema từ bản cục bộ sẽ sai.

Chưa đọc trong phiên này: `qa-prod-0612.md`, `audit-gvhd-0612.md` (39 KB), `flagship-ai-0612.md`. Bước 2 vẫn phải đọc chúng (mục H của prompt bước 2).

## Tóm tắt 5 lỗi quan trọng nhất (đã sửa trong spec)
1. **Thiếu thuộc tính căn trong schema:** bảng `unit` chỉ có `floor, code, area_m2_x100, area_type, occupancy_status`. Không có loại căn, số PN, số người, hướng. U5 "căn tương tự" và U6 "/người" **không tính được** nếu không thêm bảng. Spec cũ viết như thể đã có.
2. **Ngưỡng sai so với cấu hình đang chạy:** spec ghi `jump` 2,0 · `loss_pct` 10% · "mean 6 kỳ". Seed thật (`db/seed/cfg-data.mjs`): `jump_factor` **3,0**, `loss_pct` **20**, `window_periods` **12**, `min_periods` 6, `zscore` 3,0, `zero_periods` 2. Ví dụ tính tay của căn A-1204 (spec §4) cho thấy với cả hai bộ ngưỡng, `jump` đều không bắn; chỉ `zscore` bắn.
3. **Luật mới không ghi được vào DB:** `anomaly_flag.rule_code` có CHECK chỉ cho 4 giá trị (`zero_streak, jump, zscore, master_loss`). `vacant_usage`, `peer_outlier` cần migration. `zero_streak` trong code **không** kiểm "căn đang có người" như spec viết.
4. **U8 dự báo đã có mà spec bỏ qua:** `GET /ai/water-forecast` (#288) đã trả `history` 12 kỳ, `forecast_m3`, khoảng `low/high`, `z`, `status`, `a3_rules`, `next_forecast_m3`, đánh giá MAE/sMAPE/MASE trên BDG2 (`ml/water_forecast/out/monthly_metrics.json`). Spec phải tái dùng, không viết lại.
5. **Không có thư viện biểu đồ:** `apps/web/package.json` không có recharts, chart.js, d3… Spec giả định "dùng thư viện biểu đồ đã có", nhưng thư viện đó không tồn tại.

## A. Đối chiếu ý GVHD
| Ý GVHD (nguyên văn tóm tắt) | Spec cũ đáp ứng ở đâu | Đánh giá | Đề xuất (đã đưa vào spec) |
|---|---|---|---|
| Giả lập dữ liệu để phân tích bài toán | Q4, Q5 (quy mô, kỳ demo) | **Thiếu**: không có từ điển dữ liệu, phân phối, tham số | §1 Từ điển dữ liệu giả lập: 8 bảng, mỗi cột có kiểu, đơn vị, phân phối, nguồn, 5 dòng mẫu |
| Tập hợp toàn diện thuộc tính, khía cạnh căn bản, vị trí, địa chỉ | Chỉ nhắc "bộ đầy đủ" ở §2.2 | **Thiếu**: không có danh sách thuộc tính có kiểu | §1.1–1.2: dự án/tòa/căn với địa chỉ **2 cấp** (tỉnh/thành + phường/xã); ánh xạ từng cột Kaggle → cột VN |
| Từ link (Kaggle) + tham khảo code để áp dụng | §2.4 nhắc "phần áp dụng notebook Kaggle" | **Chung chung**: không chỉ đoạn code nào dùng ở đâu | §1.4 bảng "đoạn code Kaggle → dùng ở đâu" (ô số notebook, hàm, màn) |
| Điện nước tháng này so với các chu kì khác | U1–U5 | **Gần đủ** nhưng U5/U6 không tính được trên schema thật; điện không có chỗ lưu | §1.3 thêm `unit_profile`, `elec_reading_sim`; §4 ví dụ tính tay có số |
| BQL xem dashboard tổng quan | §2.1 liệt kê 6 khối | **Chưa đủ để code**: không có wireframe, API, tiêu chí chấp nhận | §5 wireframe, §7 API, §8 acceptance criteria |
| Học máy / vận hành chung cư | U8, P/R/F1 | **Đúng hướng**, nhưng bỏ qua phần đã có ở #288 | U8 = tái dùng `ai/water-forecast`; P/R/F1 chấm trên nhãn giả lập |
| Phân tích code người ta → kết luận mình cần xây gì | Không có câu trả lời trong spec | **Thiếu** | Mục C dưới đây, câu trả lời viết sẵn để nói với GVHD |
| (Làm rõ 07/12) mỗi vai trò thấy phần của mình | §2.5 | **Đủ ý**, nhưng tên quyền và phạm vi chưa gắn API | §7 cột "vai trò được gọi" theo `role_assignment.scope` |

## B. Đối chiếu dữ liệu và schema thật (`origin/main` #321)
| # | Chỗ trong spec cũ | Sai/thiếu | Bằng chứng | Sửa |
|---|---|---|---|---|
| B1 | §0.3 "kỳ đã chốt sổ (`locked`)" | Mơ hồ: có 2 khái niệm khóa | `billing_period.reading_locked_at` (khóa chỉ số) khác `financial_closed_at` (chốt tài chính); `meter_reading.status='locked'` | Chỉ số điện nước dùng `reading_locked_at IS NOT NULL` (như `v_report_water_loss`); tài chính dùng `financial_closed_at` |
| B2 | U5, U6, Q2 "loại căn, nhóm số người" | Cột không tồn tại | `db/migrations/20261031130000_res_unit.sql` | Bảng mới `unit_profile` (add-only, PROPOSAL) |
| B3 | Điện (U1 điện, "Điện tòa") | Không có chỗ lưu | `mtr_metering.sql`: `meter_reading.value_m3_x1000`, chỉ nước; trigger khóa kỳ | `elec_reading_sim` riêng, chỉ phân tích, không đi vào phí (Q1) |
| B4 | §1.2 ngưỡng 2,0 / 10% / 6 kỳ | Khác cấu hình đang chạy | `db/seed/cfg-data.mjs` dòng 20–27 | Dùng cấu hình hiện có; đổi ngưỡng = sửa `config_key`, ghi lý do |
| B5 | `zero_streak` "nhưng căn đang có người" | Code không kiểm | `apps/api/src/modules/ai/anomaly/rules.ts` `evaluatePoint` | Ghi đúng; kiểm "có người" đặt ở luật mới `vacant_usage` (đọc `unit.occupancy_status`) |
| B6 | `vacant_usage`, `peer_outlier` | CHECK chặn | `20261113150000_ai_anomaly_flag.sql` CHECK `rule_code` | Hôm nay: tính trong API phân tích, hiện là "gợi ý", không ghi `anomaly_flag`. Nếu cần ghi: migration mở rộng CHECK |
| B7 | "Mỗi cờ → Tạo phiếu → ticket" | Không có liên kết cờ–phiếu | `anomaly_flag` không có `ticket_id`; `ticket` không có cột nguồn | PROPOSAL bảng `anomaly_flag_ticket(flag_id, ticket_id)` hoặc ghi `flag_id` vào `ticket.location_text`. Đề xuất bảng nối (add-only) |
| B8 | F3 "`v_report_debt_aging` chia nhóm tuổi" | View không có nhóm tuổi | View chỉ có `building_id, period_id, period_code, due_date, balance_vnd` | Nhóm 0–30/31–60/61–90/>90 tính trong API từ `due_date` và `Clock` |
| B9 | F4 "top căn nợ" từ `v_report_*` | View cố ý không có căn | Comment view: "không có căn hộ, cư dân" | Query `v_receivable_balance` theo `unit_id` → `unit.code`, chỉ cho BQL_HEAD/ACCOUNTANT, không có tên người |
| B10 | F2 "trước due_date" | Cần ghép phiếu thu–khoản phải thu | `payment_txn.received_date`; phân bổ ở `pay_*` | Định nghĩa: căn có tổng thu (ngày nhận ≤ `due_date`) ≥ phải thu kỳ. Nếu phân bổ phức tạp → để "nên có" |
| B11 | S1 "theo nhóm", S2 `closed_at` | `category` là chữ tự do, bị loại khỏi view; không có `closed_at` | `tkt_ticket.sql`; `v_report_ticket_open` | S2 lấy thời điểm `ticket_status_history.to_status='closed'`; nhóm = `ticket.scope` (enum) thay cho `category` |
| B12 | §2.3, §2.5 "thư viện biểu đồ đã có" | Không có | `apps/web/package.json` dependencies | Mặc định: tự viết 4 component SVG (sparkline, đường, heatmap, cột chồng). Phương án khác: thêm `recharts` theo D-133 |
| B13 | U8 viết lại | Đã có | `apps/api/src/modules/ai/forecast/*`, `GET /ai/water-forecast` | Tái dùng; dashboard gọi endpoint này |
| B14 | Q4 "12/2024 → 11/2026" | Có thể đụng kỳ seed demo hiện có | #321 "lock demo periods" | Bước 2 kiểm `db/seed` trước khi chốt khoảng kỳ |
| B15 | Prompt bước 2: dữ liệu ở `research/kaggle/data/` | Sai đường dẫn | CSV thật ở `research/kaggle/apartments_for_rent_classified_*/` | Đã sửa prompt; thêm `.gitignore` cho CSV (tệp 100K nặng 102 MB, vượt giới hạn GitHub) |

## C. Kiểm chứng phân tích Kaggle (dữ liệu thô + code gốc)
Đọc code gốc cả 7 notebook (`.input_area` của `__results__.html`) ngày 07/12. Đối chiếu từng khẳng định của `notebooks-review-0712.md` và `notebook-analysis-monthly-rental-prediction.md`:

| Notebook | Khẳng định của bản tổng hợp | Kết quả kiểm | Bổ sung (bản tổng hợp bỏ sót) |
|---|---|---|---|
| abhashrai (GVHD) | KFold chấm trên cùng `X_test`; R² CatBoost 0,809 | **Đúng** (ô 39, 51: `model.predict(X_test)` trong vòng fold) | CatBoost **chọn `best_cb_model` theo điểm trên `X_test`** (ô 51) → 0,81 bị chọn trên tập test, lạc quan. Phân cụm chạy trên `preprocessor.fit_transform(df)` có cả `price` (ô 61). `input_info` tạo ra nhưng hàm `housing_prediction` không dùng để kiểm đầu vào (ô 56) |
| harleenkaurvt1930 | IQR bỏ 7.206 dòng; RF R² 0,879, MAE ≈ 117; OLS 0,89; rò rỉ mean-encoding | **Đúng** (output ô 26: 7206; RF MAE 117,24, R² 0,8787; encode ô 42–45 trước split ô 48) | IQR áp **đồng thời 4 cột** (`bathrooms, bedrooms, price, square_feet`, `.any(axis=1)`). "OLS R² 0,89" là **R² uncentered** (không hệ số chặn), không so được với R² khác. Dữ liệu geocode tải từ GitHub riêng của tác giả nên không tái lập được |
| godoistvan | Giữ `price_display`; `dropna` còn 2.932 | **Đúng** (importance `price_display` 0,18 cao nhất; EDA: 2.932) | Optuna **tối ưu trực tiếp trên `y_test`** (ô 19–20) |
| josephdemey | Doorman 2.214; MAE 132 trên 10K, "có thể trùng" | **Đúng** số Doorman 2.213,78 (sau lọc giá < 4.000) | Không "có thể": mô hình `fit(X, y)` trên **toàn bộ 100K** (ô 23) rồi chấm trên 10K mà **99,8% id đã nằm trong 100K** → MAE là sai số huấn luyện |
| wizbik | Điền ngẫu nhiên; scale lệch; "không trích được số" | **Đúng** lỗi | Có số: RF **R² −1.962, MAE 38.294** (do lệch scale); ANN train trên **`np.random.rand(1000, n)`** (ô 83), R² −1,44 |
| lucastadeusalomao | `price_per_sqft` rò rỉ | **Đúng** (ô 28–29) | Output không lưu, không có số. Điền thiếu phòng = 0 |
| kjohnwright | KMeans 3 cụm sau PCA, quá ngắn | **Đúng** | Tên "KNN" nhưng không có KNN; đường dẫn tệp là `'enter file path'`, không chạy được |

**Insight dữ liệu bị bỏ sót** (từ EDA): 84 dòng trùng; 98% tin tập trung vào 4 tháng (dataset không phải chuỗi thời gian); tương quan giá–diện tích chỉ 0,37 trong khi USD/sqft giữa các bang chênh 2,3 lần, tức vị trí chi phối giá; "giá theo tiện ích" bị nhiễu (Pool, Playground có chênh lệch âm).

**Kỹ thuật nên áp dụng hôm nay** (bảng §4 của bản tổng hợp, đã lọc):
| Kỹ thuật | Quyết định | Lý do |
|---|---|---|
| Chuẩn hóa theo kích thước (USD/sqft) → m³/người, kWh/m² | **Làm** (U6) | Rẻ, dễ giải thích |
| So sánh trong nhóm, không so tuyệt đối (rút từ insight tiện ích/vị trí) | **Làm** (U5) | Chính insight dữ liệu ở trên |
| Xếp hạng thấp/trung/cao bằng `qcut(3)` (harleen ô 21, 48) | **Làm**: huy hiệu cho cư dân | Chỉ là hiển thị, không cần migration |
| IQR (harleen ô 26) | **Làm trong notebook + API gợi ý**; không thêm `rule_code` hôm nay | CHECK `rule_code` chặn ghi DB |
| So nhiều mô hình + baseline + MAE, chia theo thời gian | **Đã có** ở #288 (naive, seasonal naive, Huber; MASE) | Trình bày lại, không làm mới |
| Bộ thuộc tính 22 cột → thuộc tính căn VN | **Làm** (§1.2) | Trực tiếp ý GVHD |
| SHAP | **Bỏ** hôm nay | Đã có giải thích theo luật (`insight.ts`, D-182); SHAP cần thư viện Python mới |
| Hồi quy giá thuê | **Chỉ trong notebook** (chạy lại quy trình, sửa lỗi đánh giá) | Dữ liệu Mỹ/USD, không chuyển sang VN được; đưa vào sản phẩm sẽ bị hỏi "dựa vào đâu" |
| KMeans/DBSCAN/t-SNE, geocoding | **Bỏ** | Không ra kết luận nghiệp vụ (chính notebook gốc cũng không) |

**Câu trả lời cho GVHD** ("người ta phân tích gì → mình cần xây gì"):
> 7 notebook trên dataset này đều làm bài toán **định giá thuê**: hồ sơ dữ liệu → làm sạch, lọc ngoại lai → tách tiện ích thành cột 0/1 → chuẩn hóa theo diện tích → so sánh theo vị trí → hồi quy/phân loại giá → giải thích đặc trưng. **6/7 notebook đánh giá sai**: rò rỉ đáp án (`price_display`, `price_per_sqft`, mean-encoding trước khi chia), chấm hoặc chọn mô hình trên tập test, hay chấm trên dữ liệu đã huấn luyện. Không notebook nào đụng tới vận hành chung cư. Từ đó nhóm xây: (1) **bộ thuộc tính căn/dự án có kiểu dữ liệu**, theo khung 22 cột nhưng dùng địa chỉ VN; (2) **dữ liệu vận hành giả lập có cấu trúc** (điện nước phụ thuộc số người, diện tích, mùa; có nhãn bất thường) vì Kaggle không có; (3) **chỉ số so theo kỳ và theo nhóm căn tương tự**, áp dụng cùng ý "chuẩn hóa theo kích thước, so trong nhóm" của họ; (4) **luật bất thường và dự báo được đánh giá đúng cách** (chia theo thời gian, có baseline, đo MAE và precision/recall), tức sửa đúng các lỗi họ mắc.

**Nguồn web** (`research/data-sources-0712.md`):
| Nguồn | Kết quả kiểm 07/12 |
|---|---|
| Property Service Dataset (ziya07) | **Đúng mô tả**: CC0, 145,91 kB, 18 cột, Code (0), timestamp 01–08/2024, B1–B3, R1–R10. **Bổ sung quan trọng:** các cột số phân bố **gần đều và độc lập** (năng lượng 5,1–49,9 kWh, nước 50–499 L, số người 0–5, mỗi khoảng ~100 dòng), tức sinh ngẫu nhiên đều. Chỉ dùng **tên cột**, không dùng phân phối. Đây cũng là ví dụ "giả lập kém" để nhóm nói vì sao bộ giả lập của mình có cấu trúc |
| K-apt / data.go.kr 15058453, 15012964 | **Đúng tên**: "국토교통부_공동주택 기본 정보제공 서비스" và "공동주택 에너지 사용 정보". 15071222 chưa kiểm |
| NYC HPD (ygpa-z7cr), NYCHA (jr24-e7cr, 66be-66yr) | **Chưa kiểm chứng**: cả trình duyệt và API Socrata trả **403** từ máy nhóm (khớp việc NYCHA không tải được) |

## D. Chỗ còn mơ hồ và đề xuất thay thế
| # | Chỗ mơ hồ | Thay bằng |
|---|---|---|
| D1 | "nhóm căn tương tự" | `unit_type` × nhóm `household_size` {1, 2, 3–4, ≥5}, cùng **dự án**; nhóm < 5 căn thì gộp bỏ điều kiện số người |
| D2 | "trung bình gần" (U4) 6 kỳ, còn luật dùng 12 | U4 = trung bình 6 kỳ có giá trị hợp lệ (hiển thị); luật dùng `window_periods` của cấu hình. Ghi rõ hai con số khác mục đích |
| D3 | U2 khi kỳ trước thiếu chỉ số | Lấy kỳ hợp lệ gần nhất trong 3 kỳ, ghi "so với T{m}"; không có thì "không so được" |
| D4 | "Điện tòa (MoM/YoY)" | Tổng `elec_reading_sim` các căn, nhãn "giả lập, không tính phí" |
| D5 | "sparkline 12 kỳ" ở mọi thẻ | Chỉ thẻ có chuỗi kỳ (R1, F1, U7, điện, cờ mở); thẻ nợ dùng cột chồng tuổi nợ |
| D6 | "câu giải thích sinh theo luật" | Mẫu câu cố định có biến (§4.3), không dùng LLM |
| D7 | "đo precision" | Precision vận hành = `confirmed/(confirmed+false_alarm)` trên cờ đã đóng; P/R/F1 offline = so cờ với `sim_anomaly_label` |
| D8 | Kỳ demo "3–5 bất thường dễ thấy" | Danh sách cố định 6 nhãn (§1.8 mẫu): rò rỉ A-1204, căn trống tiêu thụ, đồng hồ kẹt, nhập sai chỉ số, thất thoát tòa A, căn 5 người dùng cao (không phải bất thường, để thử báo nhầm) |

## Câu hỏi cho nhóm (mỗi câu có mặc định)
**Ưu tiên cao**
1. Thêm bảng `unit_profile` + `elec_reading_sim` + `anomaly_flag_ticket` (add-only, 1 migration)? *Mặc định: có.* Không thêm thì U5/U6/điện chỉ có trong notebook.
2. Biểu đồ: tự viết SVG hay thêm `recharts`? *Mặc định: tự viết SVG* (4 component, không thêm phụ thuộc, khỏi kiểm bundle/audit).
3. Ngưỡng demo: giữ cấu hình hiện có (jump 3,0; loss 20%) hay hạ (2,0; 10%)? *Mặc định: giữ*. Dữ liệu giả lập được hiệu chỉnh sao cho kịch bản demo bắn đúng luật với ngưỡng hiện có (§4).

**Ưu tiên vừa**
4. Kỳ giả lập 12/2024 → 11/2026 có đụng kỳ seed demo (#321) không? *Mặc định: bước 2 kiểm `db/seed`; nếu đụng, giả lập trên một dự án riêng "Dự án giả lập phân tích".*
5. `vacant_usage`/`peer_outlier` có cần ghi thành cờ thật không? *Mặc định: không, chỉ hiện "gợi ý kiểm tra" trong bảng bất thường.*

## Đã sửa prompt bước 2 (`prompt-pivot-gvhd-0712.md`)
- Đường dẫn dữ liệu: `research/kaggle/data/` → `research/kaggle/apartments_for_rent_classified_*/`; đã thêm `.gitignore` cho CSV.
- §1 thêm `research/kaggle/eda-quick-0712.md` và tệp này vào danh sách "đã có".
- §2: đọc schema từ `origin/main` (máy nhóm đang cũ hơn 49 PR); thêm `ai/forecast` là U8 đã có.
- §3.C: điện lưu ở `elec_reading_sim` riêng thay cho "cột `utility` cho `meter`" (cột `value_m3_x1000` và trigger khóa kỳ gắn với nước và phí).
- §3.E: không có thư viện biểu đồ; mặc định SVG tự viết.
- §3.C địa chỉ: 2 cấp tỉnh/thành – phường/xã (bỏ quận).

## Checkpoint
- **Xong:** EDA + script; kiểm code gốc 7 notebook; đối chiếu schema `origin/main`; rà soát A–D; cập nhật spec; sửa prompt bước 2.
- **Quyết định:** không có D-xxx mới (mọi đề xuất là PROPOSAL, chờ nhóm trả lời 5 câu trên).
- **Còn mở:** 5 câu hỏi; chưa đọc `qa-prod-0612.md`, `audit-gvhd-0612.md`; NYC chưa kiểm chứng (403).
- **Tiếp:** nhóm trả lời câu 1–3, rồi chạy bước 2 `docs/plan/prompt-pivot-gvhd-0712.md`.
