# Đổi hướng theo GVHD: dữ liệu giả lập, phân tích và dashboard vận hành (07/12/2026)

Trạng thái: **ĐÃ DUYỆT 07/12/2026**: D-186 (migration chỉ thêm bảng mới, biểu đồ SVG tự viết, giữ ngưỡng `ai.a3.*`), D-187 (8 mặc định ở §K), D-188 (chế độ làm gấp §J). CR-012: `docs/requirements/change-request-cr-012-v0.1.md`.
Người soạn: Claude Code (bước 2, `docs/plan/prompt-pivot-gvhd-0712.md`). Chuẩn đối chiếu: `docs/plan/gvhd-feedback-0612.md`.
Đầu vào: `docs/plan/review-spec-0712.md`, `docs/plan/kpi-dashboard-spec-0712.md` (gọi tắt **spec**), `research/kaggle/*`, `research/data-sources-0712.md`.
Schema và code đọc trên `origin/main` tại #326 (`e9daf7d9`). Lần này `main` cục bộ trùng `origin/main`.

Tệp này **không lặp lại spec**. Spec vẫn là đặc tả chi tiết (từ điển dữ liệu, công thức, wireframe, API, AC). Tệp này chốt hướng đi, sửa những chỗ spec lệch với code thật (§C.1, §E.1), cắt phạm vi và lập kế hoạch cho hôm nay.

---

## A. Kết luận từ Kaggle

Nguồn: `research/kaggle/notebook-analysis-monthly-rental-prediction.md`, `research/kaggle/kaggle-survey-0712.md`, review-spec §C (kiểm code gốc 7 notebook, ưu tiên khi mâu thuẫn).

**Người ta phân tích gì.** Tìm "Apartment" trên Kaggle gần như chỉ ra dữ liệu **giá thuê/bán**. Dataset GVHD đưa (99.492 tin rao ở Mỹ × 22 cột, một thời điểm, 98% tin rơi vào 4 đợt cào dữ liệu) và 7 notebook trên nó đều làm **định giá thuê**: khảo sát hồ sơ dữ liệu → làm sạch, lọc ngoại lai → tách tiện ích thành cột 0/1 → chuẩn hóa theo diện tích → so theo vị trí → hồi quy giá (CatBoost R² 0,81 ở notebook GVHD đưa) → giải thích đặc trưng. **6/7 notebook đánh giá sai**: rò rỉ đáp án (`price_display`, `price_per_sqft`, mean-encoding trước khi chia), chọn mô hình trên tập test, hoặc chấm trên dữ liệu đã huấn luyện. Không notebook nào đụng tới vận hành chung cư. Dataset gần vận hành nhất là Property Service Dataset (mô phỏng), nhưng số liệu của nó sinh ngẫu nhiên đều và độc lập, nên nhóm chỉ mượn tên cột.

**Nhóm cần xây gì** (câu trả lời cho GVHD):
1. **Bộ thuộc tính dự án/tòa/căn có kiểu dữ liệu**, theo khung 22 cột Kaggle nhưng có địa chỉ hành chính VN và thuộc tính đặc thù VN (hướng, view, loại căn, số người ở, tình trạng ở). Xem §C.
2. **Dữ liệu vận hành giả lập có cấu trúc** (24 kỳ điện nước theo căn, phụ thuộc số người, diện tích, mùa; có nhãn bất thường), vì Kaggle không có dữ liệu vận hành. Hiệu chỉnh theo dữ liệu đồng hồ thật đã có trong repo (#288 BDG2/LEAD).
3. **Chỉ số so theo kỳ và theo nhóm căn tương tự**, dùng lại hai ý đúng của họ: chuẩn hóa theo kích thước (m³/người, kWh/m²) và chỉ so trong nhóm tương tự (bài học "giá theo tiện ích" bị nhiễu do vị trí).
4. **Luật bất thường và dự báo được đánh giá đúng cách**: chia train/test theo thời gian, có baseline, đo MAE và precision/recall trên nhãn chèn sẵn. Đây đúng là những lỗi họ mắc.
5. **Dashboard theo vai trò** trả lời "BQL làm gì tiếp theo", thay cho bản đồ giá của notebook.

Bảng "đoạn code Kaggle → dùng ở đâu": spec §1.9. Câu nói ngắn khi thuyết trình: spec §9 phút 0:00.

---

## B. Gap analysis: 4 yêu cầu GVHD và hệ thống hiện tại

| Yêu cầu GVHD | Đã có (bằng chứng) | Thiếu | Lỗi/hạn chế |
|---|---|---|---|
| 1. Dữ liệu giả lập để phân tích bài toán | Seed bổ sung `db/seed/demo-rich-data.mjs` (`npm run seed:demo`): 13 kỳ 2025-11 → 2026-11, 4 cờ bất thường cắm sẵn (`ANOMALIES`, dòng 200), 2 cờ thất thoát (`MASTER_LOSS`). Dữ liệu thật đồng hồ BDG2/LEAD cho mô hình (#288, `ml/water_forecast/`) | Thuộc tính căn để giải thích tiêu thụ; 24 kỳ (để có cùng kỳ năm trước); điện; nhãn bất thường để chấm luật; CSV cho notebook; notebook phân tích | Tiêu thụ sinh bằng `6 + (u % 9) + mùa + nhiễu` (dòng 186–197), **không phụ thuộc số người hay diện tích**, nên không phân tích được gì. Online lúc trước thiếu 6 kỳ lịch sử nên màn bất thường trống (`kich-ban-demo-gvhd.md` dòng 57); #321 sửa một phần |
| 2. Bộ thuộc tính căn hộ/dự án đầy đủ (cơ bản, vị trí, địa chỉ) | `project(name)`; `building(project_id, code, name)` (`20261030150100_res_project_building.sql`); `unit(building_id, floor, code, area_m2_x100, area_type, occupancy_status)` (`20261031130000_res_unit.sql`) | Gần như toàn bộ: địa chỉ, tọa độ, số tầng, năm bàn giao, tiện ích chung; loại căn, PN, WC, hướng, vị trí, view, nội thất, chỗ xe, thú cưng, số người, giá thuê tham chiếu | `project` không có mã hay địa chỉ (spec §1.1 ghi nguồn "R" là sai). Bảng `person` cố ý tối thiểu PII (D-022), nên số người ở phải lưu ở thuộc tính căn |
| 3. Điện nước tháng này so với các kỳ trước | Màn "Theo dõi tiêu thụ nước" `/water-forecast` (`WaterForecastPage.tsx`: sparkline SVG 12 kỳ, bảng dự báo, khoảng low/high, nút "Tạo phiếu kiểm tra rò rỉ" #306, D-181); màn "Cảnh báo bất thường nước" `/anomalies` (`AnomalyPage.tsx`, đóng cờ có kết luận); luật `rules.ts`; view `v_report_water_loss` | **Điện**; so **cùng kỳ năm trước**, **trung bình gần**, **nhóm căn tương tự**; biểu đồ 24 kỳ; màn cho **cư dân** (e2e DEMO-08 dòng 163 khẳng định cư dân không có menu bất thường) | Chỉ có nước. Mỗi màn là bảng, so sánh nằm trong con số, không nhìn ra xu hướng. Tên menu chung chung, nằm sâu trong nhóm vận hành |
| 4. BQL xem dashboard tổng quan | Trang chủ theo vai trò `features/dashboard/data.ts` (D-171): các ô đếm, có ô "cờ mở" (dòng 190); `/reports` "Báo cáo vận hành" (bảng thu, công nợ) | KPI có mốc so sánh; biểu đồ xu hướng; heatmap tầng × căn; danh sách bất thường bấm vào xem chi tiết; thất thoát tổng–nhánh theo kỳ | Các ô chỉ đếm, không trả lời "tốt hay xấu so với kỳ trước", không đi sâu được xuống căn |

**Vì sao #288 và `anomaly_flag` đã có mà GVHD không thấy:**
1. **Kịch bản demo chủ động không mở** màn bất thường vì online thiếu lịch sử (`kich-ban-demo-gvhd.md` dòng 57).
2. **Có thể prod chưa có #288 lúc demo.** STATE ghi prod chạy `sha-170cdd6a04b1` (`main` đến #255, 05/12). Dự báo nước và các sửa liên quan vào `main` ngày 06/12 (`state-history.md` dòng đầu). Cần đối chiếu nhật ký deploy trên VPS để biết prod chạy bản nào tối 06/12 (FACT chưa kiểm).
3. **Kế hoạch flagship đặt #288 làm vai phụ**: "không demo riêng", chỉ là nguồn sự cố thứ hai đổ vào trung tâm điều phối (`flagship-ai-0612.md` §1).
4. **Dữ liệu không kể được chuyện**: tiêu thụ không gắn với số người, diện tích hay mùa, nên cờ bật lên mà không giải thích được vì sao.
5. **Không có màn tổng quan**: phát hiện nằm trong bảng ở menu con, không có đường đi "tổng quan → căn → hành động".

---

## C. Đặc tả dữ liệu giả lập

Đặc tả gốc: spec §1 (từ điển dữ liệu 8 bảng, phân phối, 5 dòng mẫu mỗi bảng), §4 (ví dụ tính tay). Script `ml/sim/gen_ops.py`, `seed=20261207`, xuất `ml/sim/out/*.csv`. Mọi bảng mới có `data_origin='synthetic'`, giao diện luôn hiện nhãn "Dữ liệu giả lập" (D-022). Không có họ tên thật: cư dân giả lập là "Cư dân A-0101-1".

### C.1 Sửa spec theo code thật (bắt buộc trước khi code)

| # | Spec ghi | Code thật | Sửa thành |
|---|---|---|---|
| C1 | 1 dự án riêng `SA-SIM`, 2 tòa × 20 tầng × 10 căn = 400 căn | App chỉ hỗ trợ **một dự án**: `project.reader.ts` dòng 11, 29 lấy dự án có id nhỏ nhất. Seed hiện có 2 tòa × 10 tầng × 6 căn = **120 căn** (`db/seed/data.mjs` dòng 12–20), mọi tài khoản demo, QR, phí và phiếu đều gắn với các căn này | Giả lập **trên 120 căn của dự án demo hiện có**. Dự án riêng sẽ không hiện trên giao diện. Thêm căn mới thì phải sửa seed phí, xe và cư trú nên hôm nay không làm. Quy mô vẫn đủ cho bài toán: 120 căn × 24 kỳ = 2.880 căn-kỳ |
| C2 | `project_code`, địa chỉ, tọa độ nằm ở `project` (nguồn R) | `project` chỉ có `name` | Bảng mới `project_profile(project_id, code, province, ward, street_address, latitude, longitude, common_amenities text[])` và `building_profile(building_id, floors, handover_year)` (add-only, D-186) |
| C3 | `unit_profile.area_m2` theo phân phối chuẩn | `unit.area_m2_x100` đã có, theo vị trí trên tầng: 68,50 / 74,20 / 91,60 m² (`data.mjs` dòng 21). e2e DEMO-01 tính phí theo 68,50 m² | **Không lưu lại diện tích** trong `unit_profile`, dùng `unit.area_m2_x100`. Loại căn theo vị trí: 01, 06 → 2PN 1 WC; 02, 05 → 2PN 2 WC; 03, 04 → 3PN. Miền giá trị `unit_type` vẫn đủ studio/1PN/2PN/3PN/duplex/shophouse (CHECK), nhưng dữ liệu demo chỉ sinh 2PN và 3PN. Nhóm tương tự (spec Q2) vì thế = loại căn × nhóm số người, nhóm < 5 căn thì gộp |
| C4 | Phí quản lý 12.000 đ/m², nước 18.000 đ/m³ | `MGMT_PRICE_PER_M2 = 9500`, bậc nước 6.000 / 7.500 / 9.000 (`demo-rich-data.mjs` dòng 52–58) | Dùng cấu hình hiện có (spec cũng tự ghi "nếu cấu hình khác thì dùng cấu hình") |
| C5 | 24 kỳ 2024-12 → 2026-11 | `demo-rich` tạo 13 kỳ 2025-11 → 2026-11 (dòng 33) | 25 kỳ chỉ số: 2024-11 là chỉ số đầu (`period_kind='first'`), 2024-12 → 2026-11 là 24 kỳ tiêu thụ. Mọi kỳ khóa chỉ số (`reading_locked_at`) |
| C6 | Seed giả lập "add-only" bên cạnh dữ liệu cũ | `meter_reading_close_uq` cho mỗi đồng hồ một chỉ số chốt mỗi kỳ; `demo-rich` đã ghi chỉ số nước cho các căn này | Phần nước của `demo-rich` (dòng 184–217: `consumptionSeries`, `ANOMALIES`, `MASTER_LOSS`) **đọc từ CSV giả lập** thay cho công thức cũ. `demo-flagship` không đổi (chỉ thêm phiếu) |
| C7 | B-0805 (căn trống dùng 6–8 m³) → luật kỳ vọng `zscore` | `rules.ts` dòng 59–61: `jump` xét trước và thắng. Căn trống có trung bình ≈ 0,15 m³, nên 6 m³ ≥ 3 × 0,15 → **`jump`** | Luật kỳ vọng của B-0805 là `jump` (cờ thật) cộng gợi ý `vacant_usage`. Sửa AC-05 tương ứng |
| C8 | Chèn thêm ngẫu nhiên 2% căn-kỳ, rò rỉ "kéo dài" | Rò rỉ không kết thúc sẽ kéo tới kỳ demo và làm phình trung bình/độ lệch của cửa sổ 12 kỳ | Bất thường ngẫu nhiên **chỉ ở kỳ ≤ 2026-08**, mỗi cái kéo dài 1–3 kỳ rồi hết. Kỳ 2026-09 → 2026-11 chỉ có 6 nhãn demo, để bảng bất thường kỳ demo đúng như kịch bản |
| C9 | Nhập sai chỉ số: "c ≈ ×10" | `consumption_m3_x1000 >= 0` (`mtr_metering.sql` dòng 58). Chỉ số thừa một chữ số ở giữa chuỗi sẽ làm kỳ sau âm | Chỉ chèn lỗi nhập ở **kỳ cuối** (2026-11), dưới dạng tiêu thụ ×10. Trong notebook ghi rõ đây là cách đơn giản hóa |
| C10 | Địa chỉ 2 cấp: **FACT (đã kiểm vbpl.vn 07/12/2026)** | Luật Tổ chức chính quyền địa phương số 72/2025/QH15, ban hành và có hiệu lực 16/06/2025 (vbpl.vn ghi trạng thái "Hết hiệu lực một phần"; Điều 1 vẫn là bản đang hiển thị). Điều 1 khoản 1: đơn vị hành chính tổ chức thành 02 cấp, a) tỉnh, thành phố trực thuộc trung ương; b) xã, phường, đặc khu trực thuộc cấp tỉnh. Nguồn: https://vbpl.vn/van-ban/chi-tiet/luat-to-chuc-chinh-quyen-dia-phuong-so-72-2025-qh15--178340 | Giữ 2 cấp `province`, `ward`. Báo cáo trích Điều 1 khoản 1 kèm ngày kiểm 07/12/2026 |
| C11 | Mẫu và ví dụ dùng căn A-1204, A-0912, B-1407, A-1210 | Các căn này không có (tối đa tầng 10, số 06) | Đổi mã theo bảng C.3 |

### C.2 Mô hình sinh (giữ nguyên spec, ghi lại phần chốt)
- **Nước** (spec §1.4): `c = household_size × 4,5 × S_w(tháng) × E_u × ε`; mùa khô tháng 4–8 ×1,08, tháng Tết ×0,80; căn trống `U(0; 0,3)`, đang sửa `U(0,5; 2)`. Đồng hồ tổng `Σc × (1 + L)`, `L ~ N(0,08; 0,02)`. Thang trung bình ≈ 12,5 m³/căn có người, gần thang đã rescale của mô hình #288 (median 15), nên dùng được dự báo hiện có mà không huấn luyện lại.
- **Điện** (spec §1.5): `e = (60 + 85 × household_size + 1,2 × area_m2) × S_e × E_u' × ε`; tháng 4–8 ×1,30 (điều hòa), tháng 12–2 ×0,90.
- **Phản biện bắt buộc về điện:** điện căn hộ ở VN thường do EVN ký hợp đồng và thu trực tiếp với từng hộ, BQL không lập hóa đơn điện. Vì vậy điện chỉ để **phân tích và cảnh báo**, không vào phí. Lưu ở bảng riêng `elec_reading_sim(unit_id, building_id, period_id, kwh_x1000, source='simulated', data_origin='synthetic')`. **Không** thêm cột `utility` vào `meter`, vì `meter_reading.value_m3_x1000`, trigger khóa kỳ và hóa đơn đều gắn với nước. Giả định nguồn số liệu: đồng hồ thông minh hoặc cư dân tự nhập (ASSUMPTION, ghi trên giao diện).
- **Vận hành** (spec §1.6–1.7): phí và thanh toán đi qua luồng thật (`receivable`, `payment_txn`) cho các kỳ đã có thông báo phí trong seed; hành vi trả (đúng hạn 80%, trễ 12%, 31–90 ngày 5%, nợ dài 3%, cố định theo căn). Phản ánh `Poisson(3/100 căn/tháng)`, mùa mưa ×1,3, nhóm theo `ticket.scope`, thời gian xử lý LogNormal (trung vị 26 giờ), điểm hài lòng 1–5. **Lịch sử 24 kỳ của phí, phản ánh, đặt tiện ích và lượt QR chỉ xuất CSV cho notebook**; Postgres chỉ nhận phần dashboard cần (§E.1, mục E5).
- **Hiệu chỉnh:** số người bình quân ≈ 2,8/căn có người, tỷ lệ trống 12%, thất thoát nền 6–10%. Mọi hằng số không có nguồn đều ghi ASSUMPTION trong bảng tham số đầu notebook. NYCHA bỏ (không tải được).
- **Tất định:** `numpy.random.default_rng(20261207)`, mỗi căn một luồng con theo mã căn (đổi thứ tự căn không đổi số). Script in SHA-256 của từng CSV, notebook kiểm lại; seed Postgres kiểm theo mẫu `db/seed/verify-deterministic.mjs`.

### C.3 Nhãn bất thường cho kỳ demo (thay spec §1.8)
| Căn/tòa | Kỳ | Loại | Cách chèn | Luật kỳ vọng (ngưỡng hiện có) |
|---|---|---|---|---|
| **A-0101** (2PN, 3 người; tài khoản `cudan.demo`) | 2026-11 → | leak | +≈ 11 m³ | `zscore` (không `jump`, như spec §4.1) |
| B-0805 (trống) | 2026-10 → | vacant_usage | 6–8 m³ | `jump` + gợi ý `vacant_usage` |
| A-0902 | 2026-10 → 2026-11 | meter_stuck | 0 m³ hai kỳ, căn có người | `zero_streak` ở 2026-11 |
| B-0703 | 2026-11 | typo | tiêu thụ ×10 | `jump` |
| Tòa A | 2026-11 | master_loss | đồng hồ tổng +14% so với nền | `master_loss` (> 20%) |
| A-0703 (3PN, 5 người) | 2026-11 | đối chứng | dùng cao nhưng đúng số người | không bắn |

Chọn A-0101 làm căn rò rỉ để cả câu chuyện dùng tài khoản cư dân đã có (BQL thấy → tạo phiếu → chính cư dân đó xem "Điện nước của tôi"). Số mục tiêu trong spec §4 (25,6 m³, +80%, z = 7,3, tòa A 2.190 m³) được **tính lại từ output thật của script**. Script phải `assert` đúng tập cờ trên cho kỳ 2026-11. Nếu có thêm cờ ngoài dự kiến thì giữ (đó là báo nhầm thật) và sửa số trong kịch bản, không chỉnh tay dữ liệu.

---

## D. Phân tích và học máy

Notebook `ml/sim/analysis.ipynb`, chạy trên CPU (pandas, scikit-learn), không dùng cuML. Đọc `ml/sim/out/*.csv`. Phần đầu là hồ sơ dữ liệu theo mẫu Kaggle (`% thiếu`, `nunique`, `value_counts`) và bảng tham số giả lập. Quy tắc chung: chia **theo thời gian** (train ≤ 2026-05, test 2026-06 → 2026-11), luôn có baseline, đo MAE.

| # | Bài toán | Input | Output | Baseline | Mô hình | Chỉ số | Hiển thị |
|---|---|---|---|---|---|---|---|
| D1 | So sánh theo kỳ | `c(u,k)`, `unit_profile` | U2 MoM, U3 YoY, U4 so trung bình 6 kỳ, U5 so trung vị nhóm, U5b hạng `qcut(3)`, U6 m³/người, kWh/m² (spec §2.1) | (là chỉ số, không có mô hình) | Công thức | Kiểm khớp ví dụ tính tay spec §4 | Dashboard, chi tiết căn, "Điện nước của tôi" |
| D2 | Phát hiện bất thường | chuỗi 24 kỳ, nhãn chèn | cờ theo luật (`zscore`, `jump`, `zero_streak`, `master_loss`) + gợi ý (`vacant_usage`, `peer_outlier`, IQR) | ngưỡng cố định "tăng > 2 lần kỳ trước" (`baselineFlag`, `rules.ts` dòng 92) | Tái dùng đúng `evaluatePoint` (viết lại bằng Python, có test đối chiếu với TS trên cùng chuỗi) | Precision, recall, F1 theo luật và theo loại nhãn; precision vận hành = `confirmed/(confirmed+false_alarm)` trên cờ đã đóng | Bảng trong notebook; bảng bất thường trên dashboard |
| D3 | Dự báo tiêu thụ tháng tới, theo căn và theo tòa | 24 kỳ nước (và điện) | `forecast` kỳ tới, khoảng low/high | naive (kỳ trước), seasonal naive (cùng kỳ năm trước) | Nước: mô hình #288 (Huber, đã rescale), qua `GET /ai/water-forecast`, không viết lại. Theo tòa: tổng dự báo căn so với dự báo trực tiếp chuỗi tòa. Điện: chỉ trong notebook, cùng khung | MAE, MASE (như `ml/water_forecast/train_monthly.py`) | Điểm dự báo trên biểu đồ 24 kỳ |
| D4 | Giá thuê tham chiếu theo thuộc tính | Kaggle 100K (đã khử 84 dòng trùng) | giá USD/tháng | trung vị theo bang/thành phố | Chạy lại quy trình notebook GVHD, đổi sang sklearn (HistGradientBoosting), **sửa lỗi**: bỏ `price_display`, encode sau khi chia, chọn mô hình trên validation, chấm test một lần, kiểm đầu vào cho hàm suy luận | MAE (USD), R² | **Chỉ trong notebook.** Không đưa vào sản phẩm: dữ liệu Mỹ, USD, sqft, không chuyển sang VN được. `ref_rent_vnd` trong dữ liệu giả lập là công thức ASSUMPTION, ghi rõ |
| D5 | (Nếu còn giờ) Phân cụm căn theo hồ sơ tiêu thụ | vector 12 tháng chuẩn hóa / người | 3–4 cụm | — | KMeans, chọn k bằng silhouette, **không** đưa cột kết quả vào đặc trưng | silhouette, mô tả cụm bằng thuộc tính | Hình trong notebook |

Notebook in bảng cuối cho AC-16 (spec §8). Kết quả xuất HTML để mở khi thuyết trình mà không cần chạy lại.

---

## E. Dashboard

Đặc tả gốc: spec §5 (wireframe), §6 (vai trò), §7 (API), §8 (AC). Biểu đồ: **4 component SVG tự viết** trong `apps/web/src/ui/charts/` (`Sparkline`, `LineChart`, `HeatmapGrid`, `StackedBar`), không thêm thư viện (D-186). Lấy sparkline có sẵn trong `WaterForecastPage.tsx` (dòng 40–54) làm điểm xuất phát. Theo `docs/design/ui-motion-direction-v0.1.md` và skill `ui-ux-pro-max`; màu luôn kèm chữ hoặc biểu tượng.

### E.1 Sửa spec theo code thật
| # | Spec | Sửa | Lý do |
|---|---|---|---|
| E1 | Route `/bql/analytics`, `/bql/analytics/units/:id`, `/resident/usage` | `/analytics`, `/analytics/units/:id`, `/my-usage` | App không có tiền tố theo vai trò (`/anomalies`, `/water-forecast`, `/reports`); menu lọc theo vai trò ở `AppShell.tsx` |
| E2 | Màn mới `/tech/anomalies` | **Mở rộng `AnomalyPage`** có sẵn (đã có đóng cờ, kết luận, phạm vi tòa); thêm cột "phiếu" và mục gợi ý | Tránh hai màn cùng việc |
| E3 | `POST /analytics/anomalies/:flag_id/ticket` mới | Tái dùng service và quyền hẹp `ticket.create_leak_check` (#306, D-181) cho thao tác tạo phiếu từ cờ; thêm bảng nối `anomaly_flag_ticket` để chống tạo trùng (AC-06) | Không thêm quyền mới thì không phải đổi grants |
| E4 | Heatmap 200 ô, AC-04 | **60 ô mỗi tòa** (10 tầng × 6 căn) | §C.1 C1 |
| E5 | `StackedBar` công nợ 12 kỳ, F1 sparkline 12 kỳ | Khối tài chính chỉ hiện **kỳ hiện tại**: F1, tổng nợ, tuổi nợ (một cột chồng) từ bảng thật. Chuỗi 24 kỳ tài chính chỉ trong notebook | Seed chỉ có thông báo phí cho vài kỳ cuối; sinh 24 kỳ phí qua luồng thật tốn công và dễ lỗi |
| E6 | AC-05: B-0805 chỉ là "gợi ý" | B-0805 có cờ `jump` thật và thêm gợi ý `vacant_usage` | §C.1 C7 |
| E7 | AC-09, AC-13 với A-1204 | A-0101 và số tính lại từ script | §C.3 |
| E8 | Quyền endpoint mới | Đọc tổng quan dùng quyền xem báo cáo/bất thường đã có. `GET /me/usage` của cư dân giới hạn theo `role_assignment.scope='unit'` | Nếu buộc phải thêm hành động vào `grants.ts` thì **opus review** (D-137), không hoãn |

Phần còn lại giữ như spec: 7 thẻ KPI có mốc so sánh; biểu đồ 24 kỳ có đường cùng kỳ năm trước và điểm dự báo #288; heatmap U4/U5 bấm vào chi tiết căn; bảng bất thường; thất thoát tổng–nhánh; xu hướng phản ánh theo `scope`. Cư dân: "Điện nước của tôi" so với kỳ trước, cùng kỳ và nhóm tương tự, huy hiệu thấp/trung bình/cao, một câu giải thích theo mẫu cố định (spec §4.3, không dùng LLM), nút "Báo rò rỉ" tạo phản ánh có sẵn số liệu. Không có tên người ở các phản hồi tổng quan (quy tắc `v_report_*`, AC-07).

### E.2 Schema (một migration, chỉ thêm bảng mới, D-186)
`project_profile`, `building_profile`, `unit_profile`, `elec_reading_sim`, `anomaly_flag_ticket`, `sim_anomaly_label`; `config_key` `ai.a3.vacant_m3`, `ai.a3.peer_ratio` (thêm dòng cấu hình, không sửa bảng). **Không** sửa CHECK `anomaly_flag.rule_code`: `vacant_usage`, `peer_outlier` chỉ là gợi ý do API tính (review-spec câu 5, mặc định). Tên migration theo giờ UTC thật (D-138).

### E.3 Vai trò hôm nay
Phải có: BQL_HEAD (§5.1, §5.2), TECH (`AnomalyPage` mở rộng), RESIDENT (`/my-usage`). Nên có nếu còn giờ: ACCOUNTANT, ADMIN_CSKH, BQT_REP dùng lại cùng component (spec §5.5).

---

## F. Trợ lý hỏi đáp: gọi đúng tên

**Mâu thuẫn phải nói rõ:** GVHD thấy trợ lý trả lời nguyên văn quy định, tức là chạy kiểu rule-based. Nhưng `main` hiện tại có D-184 (#318): khi có khóa API, mỗi câu hỏi gửi Gemini toàn bộ dữ liệu công khai đã duyệt của tòa để Gemini tự trả lời. Còn #319 thì **ẩn tên nhà cung cấp và mô hình** trên giao diện. Như vậy cùng một màn có hai chế độ, và giao diện không cho người xem biết đang ở chế độ nào.

Đề xuất (PROPOSAL, không đầu tư thêm hôm nay):
- Đổi tên menu và mô tả cho đúng chế độ đang chạy trên prod. Tắt LLM: **"Tra cứu nội quy (theo luật, rule-based)"**: tìm theo từ khóa trong bộ nội quy đã duyệt, trả lời nguyên văn kèm trích dẫn. Bật LLM: **"Trợ lý hỏi đáp (Gemini đọc dữ liệu công khai đã duyệt)"**: đây là nhồi ngữ cảnh, không phải RAG trên kho tài liệu thô.
- Hiện một dòng nhỏ cho biết câu trả lời đến từ luật hay từ mô hình ngôn ngữ (bỏ phần ẩn của #319). Nói đúng tên là chính điều GVHD yêu cầu.
- Không đưa trợ lý vào demo. Tài liệu thô cho RAG thật (TT 05/2024/TT-BXD và văn bản sửa đổi, quy định cấp tỉnh; `research/data-sources-0712.md`) ghi vào hướng phát triển.

---

## G. Cắt phạm vi

Nguyên tắc: **không xóa code, không ẩn menu trong app hôm nay** (sửa menu dễ làm vỡ e2e). "Ẩn khỏi demo" nghĩa là kịch bản demo và slide không đi qua; chức năng vẫn chạy nếu bị hỏi. Danh sách UC: `docs/models/use-cases-v0.1.md`.

| Nhóm | Use case | Quyết định | Ghi chú |
|---|---|---|---|
| Dữ liệu căn | UC-04 Quản lý dự án, tòa, tầng, căn | **Giữ, làm chắc** | Thêm thuộc tính (§C) |
| Chỉ số nước | UC-12 Nhập chỉ số, UC-14 Khóa kỳ | **Giữ** | Nguồn số liệu cho phân tích |
| Bất thường | UC-46 Xem và đóng cờ (A3) | **Giữ, làm trọng tâm** | Mở rộng `AnomalyPage` |
| Báo cáo | UC-50 Xem và xuất báo cáo | **Giữ, làm trọng tâm** | Thành dashboard (§E) |
| Phí | UC-15, UC-16, UC-18 Thông báo phí; UC-19 Xem phí và công nợ | **Giữ** | Cần kỳ phí 11/2026 có tiền nước (§H) |
| Thu | UC-20 Ghi nhận thu (VietQR) | **Giữ, điểm phụ** | Dùng `PAYMENT_PROVIDER=mock` |
| Phản ánh | UC-26 Gửi phản ánh, UC-28 Xử lý work order | **Giữ** | Đích của "Tạo phiếu kiểm tra" |
| QR | UC-35 Tạo QR khách, UC-37 Quét tại chốt | **Giữ, điểm phụ** | GVHD công nhận QR |
| Đăng nhập | UC-10 Đăng nhập, xem dữ liệu căn mình | **Giữ** | |
| Mới | "Xem dashboard vận hành", "Xem điện nước của tôi" | **Thêm** (cần CR, §K câu 3) | Ngoài SRS hiện tại |
| Cư trú | UC-01, UC-02, UC-03, UC-05 | Ẩn khỏi demo | |
| Xe, thẻ | UC-06, UC-07, UC-08 | Ẩn khỏi demo | |
| Quản trị | UC-09, UC-11, UC-49 | Ẩn khỏi demo | UC-11 dùng để chỉ ngưỡng `ai.a3.*` nếu bị hỏi |
| Đồng hồ | UC-13 Thay/quay vòng đồng hồ | Ẩn khỏi demo | |
| Phí nâng cao | UC-17, UC-21, UC-22, UC-23, UC-24, UC-25 | Ẩn khỏi demo | |
| Phản ánh nâng cao | UC-27 Gộp trùng, UC-29, UC-30, UC-31 Sự cố khẩn | Ẩn khỏi demo | UC-27/30 là phần của flagship |
| Bảo trì | UC-32, UC-33, UC-34 | Ẩn khỏi demo | UC-33 có QR thiết bị, dự phòng nếu GVHD muốn xem thêm QR |
| Ra vào | UC-36 Chuyển đồ/thi công | Ẩn khỏi demo | |
| Thông báo | UC-38, UC-39 | Ẩn khỏi demo | Sửa lỗi chuông nếu kịp (§H) |
| Tiện ích | UC-40, UC-41, UC-42 | Ẩn khỏi demo | |
| AI khác | UC-43 Gợi ý phân loại (A1), UC-44 Hỏi đáp (A2), UC-45 Tài liệu, UC-47 OCR (A4) | Ẩn khỏi demo | A2 đổi tên (§F); A4 mặc định tắt |
| IoT | UC-48 Mô phỏng IoT | **Bỏ** | Đã cắt (D-117) |

**Tạm dừng `flagship-ai-0612` (trung tâm điều phối sự cố).** Lý do: lệch hướng GVHD (GVHD hỏi về phân tích dữ liệu vận hành, không hỏi về điều phối phiếu), và phần lớn đã xong (F4 #309, F5 #308, F6 #306, giải thích bằng Gemini #310, bảng điều phối #313), chỉ không làm thêm. **Tái dùng được:** F6 "Tạo phiếu kiểm tra rò rỉ" và quyền `ticket.create_leak_check` (§E.1 E3); dự báo #288 (D3); thông báo trong app theo cụm (F5) cho bước báo cư dân; trang "Đánh giá mô hình" làm chỗ đặt bảng P/R/F1 của luật (nếu kịp); hạ tầng `ai_incident_cluster` giữ nguyên.

---

## H. Lỗi demo phải sửa

Nguồn: `docs/plan/qa-prod-0612.md`. Chỉ sửa lỗi nằm trên đường đi của demo mới (§I). Ước lượng là công của một phiên Claude kèm người kiểm.

| # | Lỗi | Nằm trên đường demo? | Cách sửa | Công |
|---|---|---|---|---|
| H1 | Prod có thể chạy bản cũ hơn `main` (§B mục 2) | Có | Deploy bản mới theo `ops/deploy/README.md` sau khi merge | 0,5 giờ (người dùng chạy) |
| H2 | Không có kỳ phí 11/2026 có phí quản lý + nước (không demo được VietQR, "phí kỳ này") | Có (`/my-usage` hiện phí kỳ này) | Seed giả lập lập thông báo phí 2026-11 qua luồng thật từ chỉ số giả lập | 1 giờ |
| H3 | Dữ liệu e2e sót trên prod (hậu tố hex) | Có (lộ khi bấm qua danh sách) | Làm lại DB prod từ seed (§K câu 1); nếu không reset thì viết script xóa có danh sách | 0,5 giờ nếu reset; 1,5 giờ nếu viết script |
| H4 | Liên hệ BQL "Chưa cập nhật" | Có (trang chủ cư dân) | Điền cấu hình liên hệ (#302, `20261206105716_cfg_management_contact.sql`) bằng số giả trong seed online hoặc qua màn quản trị | 0,25 giờ |
| H5 | Chỉ 1 tài khoản cư dân trên prod | Có, một phần (kiểm phạm vi `/me/usage`, AC-14) | Seed online thêm 2 tài khoản cư dân: A-0703 (căn đối chứng) và B-0201. Không dùng B-0805 vì căn này phải giữ trạng thái trống | 0,5 giờ |
| H6 | Thông báo cá nhân (chuông) không hiện | Không bắt buộc | Kiểm lại sau H1 (bảng `user_notification` và F5 có thể chưa có trên prod); còn lỗi thì sửa | 0,5–2 giờ |
| H7 | Kỳ 10/2026 vẫn ghi "Đã phát hành" dù đã thu đủ | Không | Hoãn; ghi vào danh sách lỗi đã biết | — |
| H8 | "Căn mã 1" lúc tải trang công nợ; khung giờ đã qua hiện "Đã kín" | Không | Hoãn | — |
| H9 | A1 câu mơ hồ luôn ra "Khác (85%)" | Không (A1 ẩn khỏi demo) | Hoãn | — |

Tổng phần bắt buộc: khoảng 3–4 giờ, phần lớn rơi vào bước reset + seed + deploy.

---

## I. Kịch bản demo 5–7 phút

Bản chi tiết có lời nói và tên nút đúng giao diện (#336, #339): `docs/plan/kich-ban-demo-gvhd.md` **Bước 6b** (sửa 07/12).
Bảng dưới là tóm tắt; số lấy từ `ml/sim/README.md` (kỳ 11/2026). Không dùng chữ KPI, z-score, U5, 2PN khi nói.

| Phút | Vai | Bấm | Thấy | Nói |
|---|---|---|---|---|
| 0:00 | — | `ml/sim/analysis.html`, phần Kaggle | Bảng notebook, lỗi đánh giá | "Lấy bộ thuộc tính và cách so trong nhóm căn giống nhau, sửa cách đánh giá, áp vào vận hành." |
| 0:40 | BQL_HEAD | **Tổng quan vận hành**, Tòa A, 11/2026 | Nhãn "Dữ liệu giả lập", "Điều đáng chú ý tháng này", "Số liệu chính"; thất thoát 23,3% (tháng trước 10,7%) | "Đồng hồ tổng tòa A lệch 23,3% so với tổng các căn, vượt mức 20% cần kiểm tra." |
| 1:30 | BQL_HEAD | "Nước cả tòa dùng trong 24 tháng", "Nước đồng hồ tổng so với tổng các căn" | Cùng tháng năm ngoái, dải dao động bình thường, điểm dự báo; cột đỏ tháng 11 | "So với cùng kỳ và với dự báo; phần đỏ là nước đồng hồ tổng đo được mà các căn không ghi nhận." |
| 2:15 | BQL_HEAD | "Căn nào dùng nước nhiều hơn bình thường" → ô đỏ | A-0101 · 1,60; A-0902 · 0,00 | "A-0101 dùng gấp 1,6 lần mức ở giữa của các căn giống mình (2 phòng ngủ, 3–4 người)." |
| 2:45 | BQL_HEAD | Chi tiết căn A-0101 | +76,5% so với tháng trước, +73,4% so với cùng tháng năm ngoái, lệch 9,52 lần mức dao động bình thường, thuộc tính căn | "Vượt ngưỡng 3 lần nên bật cảnh báo; cách 'tăng hơn 2 lần tháng trước' không bắt. Ngưỡng là cấu hình." |
| 3:20 | BQL_HEAD | "Tạo phiếu kiểm tra" | Phiếu mới, mô tả có số liệu; bấm lại không tạo trùng | "Từ số liệu sang hành động." |
| 3:50 | TECH | **Cảnh báo bất thường nước** → "Đóng cảnh báo" → "Đúng là bất thường" | Cảnh báo A-0101 có phiếu, đã đóng | "Mỗi kết luận được ghi lại để đo hệ thống phát hiện đúng đến đâu." |
| 4:30 | RESIDENT (`cudan.demo`) | **Điện nước của tôi** | 23,9 m³, mức "Cao", "Báo rò rỉ (tạo phản ánh)", tiền phí tháng này | "Cư dân so với chính mình và các căn giống nhà mình, không thấy căn khác." |
| 5:15 | RESIDENT | Tạo QR khách (điểm phụ) | Mã QR | "QR đã có từ trước, thầy đã xem." |
| 5:40 | — | Notebook hoặc "Đánh giá mô hình" → "Kết quả phân tích dữ liệu vận hành" | 20/23 sự cố, 7/10 cảnh báo đúng, dự báo 1,70 so với 1,90 m³ | "Chấm trên nhãn chèn sẵn; dự báo chia theo thời gian, luôn so với cách làm đơn giản." |
| 6:30 | (nếu hỏi) | Kế toán, CSKH, BQT | "Thu phí và công nợ" lên đầu; "Phản ánh theo tháng"; BQT chỉ đọc; nhãn "Tạm tính" | "Cùng lớp số liệu, mỗi vai trò thấy phần của mình." |

Dự phòng: quay video toàn bộ kịch bản trên staging trước khi demo prod.

---

## J. Kế hoạch trong ngày (07/12)

Giờ tính từ lúc nhóm duyệt §K (giả định 14:00). Tối đa 4 phiên Claude chạy cùng lúc đến hết 07/12 (D-177). Mỗi phiên có worktree và nhánh riêng, sở hữu tệp không chồng nhau (`docs/plan/orchestration-v0.1.md`). Mô hình: Sonnet cho cả 4 phiên. `opus-architect` chỉ review phần quyền (`/me/usage`, grants nếu có).

| Giờ | Phiên / người | Việc | Tệp sở hữu | Xong khi |
|---|---|---|---|---|
| 14:00–14:30 | Nhóm | Trả lời §K; duyệt chế độ gấp; Claude ghi D-xxx và CR ngắn | `research/decision-log.md` (qua `declog.py`) | Có quyết định |
| 14:30–17:00 | **S1 Dữ liệu + notebook** (Sonnet) | `gen_ops.py`, CSV, notebook D1–D4, xuất HTML | `ml/sim/**` | CSV tất định + notebook chạy hết, assert nhãn §C.3 |
| 14:30–17:30 | **S2 Schema + seed + API** (Sonnet) | Migration (§E.2), seed đọc CSV thay phần nước của `demo-rich`, API `/analytics/*`, `/me/usage`, regenerate `db:types`, `openapi`, `api:client` | `db/migrations/<mới>`, `db/seed/sim*.mjs`, `db/seed/demo-rich*.mjs` (phần nước), `apps/api/src/modules/analytics/**` | CI xanh; opus review phần quyền |
| 14:30–17:30 | **S3 Giao diện** (Sonnet) | 4 component SVG, `/analytics`, `/analytics/units/:id`, `/my-usage`, mở rộng `AnomalyPage`; làm trước theo hợp đồng spec §7, nối API thật khi S2 merge | `apps/web/src/ui/charts/**`, `apps/web/src/features/analytics/**`, `features/anomaly/**`; dòng menu thêm cuối danh sách (D-138) | CI xanh, một e2e AC-01/05/13 |
| 14:30–16:00 | **S4 Sửa lỗi demo + đổi tên trợ lý** (Sonnet, effort thấp) | H2 (nếu không đụng S2), H4, H5, §F | `db/seed/online*.mjs`, `features/assistant/**` (chỉ chữ) | CI xanh |
| 17:30–18:30 | Coordinator (phiên này hoặc người) | Merge lần lượt (PR không có migration trước), `sync:main`, kiểm CI | — | `main` đủ 4 PR |
| 18:30–19:30 | Người + Claude | Staging: backup, reset DB, seed, deploy; chạy AC-01…15 bằng tay | — | Staging đạt |
| 19:30–20:30 | Người (giữ VPS) | Prod: backup, reset DB, seed, deploy `prod <tag>` (D-141) | — | Prod đạt, có bản backup |
| 20:30–21:30 | Cả nhóm | Diễn tập 2 lần theo §I, quay video dự phòng, sửa slide | — | Video + slide |
| 21:30– | Thành viên phụ trách báo cáo | Gửi GVHD link prod + notebook HTML | — | |

Phân vai người: **thành viên giữ VPS** (duyệt PR, deploy, kiểm prod); **thành viên còn lại** (đọc notebook để trình bày được từng con số, slide, tập thuyết trình).

**Chế độ làm gấp hôm nay (PROPOSAL, chờ nhóm duyệt rồi ghi D-xxx):**
- Hoãn: review chéo Codex; cập nhật sơ đồ PlantUML/DBML (làm 08/12, sau demo); `session-retro` chỉ ghi 1 dòng; cập nhật luận văn.
- Giữ: CI `checks` là cổng merge (D-137, D-185); opus review cho thay đổi quyền (D-137); doc lint và `declog.py check`; không có secret trong repo; tên migration theo giờ UTC thật (D-138).
- e2e: chỉ thêm một spec phân tích (AC-01, AC-05, AC-13), không viết đủ 16 AC hôm nay.
- Hết hiệu lực 23:59 07/12/2026.

---

## K. Câu hỏi cho nhóm (đã duyệt mặc định cả 8 câu, D-187)

**Ưu tiên cao**
1. **Reset DB prod và seed lại từ đầu** (dữ liệu prod đều là dữ liệu tổng hợp, D-116)? Việc này xóa luôn dữ liệu e2e sót (H3) và tránh xung đột chỉ số nước cũ (§C.1 C6). *Mặc định: có, làm staging trước, prod có backup trước và người dùng tự chạy.* Không reset thì phải viết script xóa và đổi chỉ số trong kỳ đã khóa, nhưng trigger khóa kỳ chặn việc đó.
2. **Quy mô 120 căn hiện có** thay cho 400 căn của spec? *Mặc định: có* (§C.1 C1). Notebook có thể sinh thêm một biến thể 400 căn chỉ để xuất CSV, nếu còn giờ.
3. **CR ngắn (CR-012) bổ sung yêu cầu** "dashboard vận hành", "điện nước của tôi", "điện giả lập chỉ phân tích"? Đây là thay đổi yêu cầu ngoài SRS nên phải có CR (AGENTS.md § Active constraints). *Mặc định: có, Claude viết 1 trang hôm nay, nhóm duyệt.*
4. **Căn rò rỉ là A-0101** (căn của tài khoản `cudan.demo`)? *Mặc định: có.* Phí nước kỳ 11/2026 của căn này sẽ tăng, khớp câu chuyện.

**Ưu tiên vừa**
5. Trợ lý: giữ cấu hình hiện tại, chỉ đổi tên và hiện dòng "trả lời từ luật / từ mô hình ngôn ngữ" (bỏ phần ẩn của #319)? *Mặc định: có, không đưa trợ lý vào demo.*
6. Tạm dừng flagship (§G)? *Mặc định: có, giữ code.*
7. Duyệt chế độ làm gấp (§J)? *Mặc định: duyệt như ghi.*
8. Khối tài chính trên dashboard chỉ hiện kỳ hiện tại (§E.1 E5)? *Mặc định: có.*

(Câu 4–5 của review-spec giữ mặc định: kỳ giả lập nằm trong dự án demo hiện có theo C1; `vacant_usage`/`peer_outlier` chỉ là gợi ý.)

---

## Checkpoint
- **Xong:** gap analysis, sửa 11 điểm spec lệch code thật (§C.1) và 8 điểm dashboard (§E.1), cắt phạm vi, danh sách lỗi demo, kịch bản, kế hoạch trong ngày.
- **Quyết định:** D-186 (3 câu ưu tiên cao của review-spec: migration chỉ thêm bảng mới, SVG tự viết, giữ ngưỡng `ai.a3.*`). Mọi đề xuất khác là PROPOSAL.
- **Còn mở:** 8 câu §K; prod chạy bản nào tối 06/12 (§B mục 2). Luật 72/2025/QH15 đã kiểm trên vbpl.vn 07/12/2026 (§C.1 C10).
- **Tiếp:** nhóm trả lời §K → mở 4 phiên theo §J.
