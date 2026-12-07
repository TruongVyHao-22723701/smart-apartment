# ml/sim — dữ liệu giả lập vận hành, notebook phân tích (07/12/2026)

Kế hoạch: `docs/plan/pivot-data-analytics-0712.md` §C (dữ liệu), §D (phân tích), CR-012, D-186…D-188. Đặc tả cột: `docs/plan/kpi-dashboard-spec-0712.md` §1.
**Mọi số liệu là giả lập (D-022)**, không họ tên, không PII. Hằng số không có nguồn là ASSUMPTION (bảng tham số ở đầu notebook).

## Cách chạy (từ gốc repo)
```powershell
pip install -r ml/sim/requirements.txt
python ml/sim/gen_ops.py              # sinh ml/sim/out/*.csv + SHA256SUMS + demo_targets.json, in SHA-256 từng CSV; assert cờ 2026-11
python ml/sim/check_rules_parity.py   # bản Python của rules.ts so với rules.ts thật (cần Node >= 22.18), 4.000 chuỗi
python ml/sim/build_notebook.py       # chạy analysis.ipynb và xuất analysis.html (~1 phút; ô D4 cần CSV Kaggle, nếu thiếu thì tự bỏ qua)
python ml/sim/gen_next_month.py       # kỳ thứ 25 (2026-12) cho demo "sang tháng mới": ml/sim/out/next/*.csv; không đổi tệp nào trong out/ (kiểm bằng SHA256SUMS)
```
Notebook có thêm mục 1b (EDA, K2): boxplot m³/người theo loại căn, scatter theo diện tích và số người, mùa vụ theo tháng, heatmap tương quan thuộc tính và (sau D2) ma trận nhầm lẫn nhãn chèn sẵn và cờ; chỉ matplotlib. Các ô này chỉ đọc dữ liệu, `analysis_summary.json` và `analytics-metrics.json` không đổi.

CSV Kaggle (không commit): `research/kaggle/apartments_for_rent_classified_100K/apartments_for_rent_classified_100K.csv`, hoặc đặt biến `SIM_KAGGLE_CSV`.
Tất định: chạy lại cho cùng SHA-256 (đã kiểm hai lần liên tiếp). Mỗi căn một luồng con `SeedSequence([20261207, tag, crc32(mã căn)])`.
`.gitattributes` trong thư mục này ép LF để SHA-256 không đổi giữa Windows và Linux.

## Tệp
| Tệp | Nội dung |
|---|---|
| `gen_ops.py` | bộ sinh (chỉ numpy) |
| `gen_next_month.py` → `out/next/` | kỳ 2026-12 cho demo "sang tháng mới" (DEMO-2), không đụng `out/*.csv` |
| `rules_port.py`, `check_rules_parity.py`, `parity_rules.mjs` | bản Python của `evaluatePoint`/`lossPct`/`baselineFlag` và kiểm đối chiếu với TypeScript |
| `build_notebook.py` → `analysis.ipynb`, `analysis.html` | notebook D1–D5 (đã chạy, mở HTML để thuyết trình) |
| `out/analysis_summary.json` | số liệu D2/D3 do ô cuối của notebook ghi ra; bản sao `apps/web/src/features/model-eval/analytics-metrics.json` là nguồn của khối "Kết quả phân tích dữ liệu vận hành" trên trang Đánh giá mô hình (không gõ số trong mã giao diện; test đối chiếu hai bản).
| `out/` | CSV hợp đồng với seed Postgres (S2) và CSV chỉ cho notebook; `SHA256SUMS`; `flags_2026-11.csv`; `demo_targets.json` |

## Kỳ thứ 25 cho demo "sang tháng mới" (DEMO-2)
`gen_next_month.py` chỉ **đọc** `gen_ops.py` (cùng seed, cùng luồng của từng căn) và chỉ số cuối của `out/water_reading.csv`, rồi ghi vào `out/next/` (thư mục con, nên `gen_ops.py` và `SHA256SUMS` không thấy): `water_reading_2026-12.csv` (122 dòng, `value = chỉ số 2026-11 + consumption`), `elec_reading_2026-12.csv` (120), `anomaly_label_2026-12.csv` (2), `flags_2026-12.csv`, `SHA256SUMS`. Script tự kiểm các tệp cũ còn khớp `SHA256SUMS` (nếu không thì dừng), nên mọi số trong slide và bảng "Số mục tiêu" bên dưới giữ nguyên.
- Luồng ngẫu nhiên mới (tag 21…23), độc lập với mọi luồng cũ. Mức nền từng căn `E_u` lấy lại từ luồng cũ của chính căn đó.
- Câu chuyện 2026-12 (ASSUMPTION): A-0101 đã sửa rò (về mức thường), B-0703 nhập đúng, B-0805 trống về mức nền, **A-0902 vẫn kẹt** (kỳ 0 m³ thứ ba), **B-0302 rò mới +10 m³**; thất thoát tòa về mức nền (không có `master_loss`). Cờ A3 kỳ 2026-12 (`rules_port.py`): đúng 2 = A-0902 `zero_streak`, B-0302 `zscore`; script dừng nếu thiếu cờ nào, hoặc nếu một căn demo cũ bị bắn.
- Nạp vào Postgres: `db/seed/sim-next.mjs` (chỉ local/staging, chặn prod), hướng dẫn lệnh staging ở `ops/deploy/README.md` §7.3. Kỳ được tạo **mở**; người demo đề nghị khóa, duyệt khóa trên giao diện, rồi A3 tự chạy (DATA-2).

## Hợp đồng cột (S2 đọc, không đổi tên)
`project_profile` · `building_profile` · `unit_profile` · `water_reading` · `elec_reading` · `anomaly_label`: đúng cột trong brief S1. Ghi chú diễn giải:
- `unit_profile.position` = vị trí 1..6 trên tầng (hai số cuối mã căn); `corner` true/false (vị trí 1 và 6); boolean viết `true`/`false`; `household_size` = 0 khi `tenure = vacant`. Không có cột diện tích (dùng `unit.area_m2_x100`; B-1006 trong seed NULL, mô phỏng coi như vị trí 6). Chỉ có `2PN` (vị trí 1, 2, 5, 6) và `3PN` (vị trí 3, 4). Không sinh trạng thái `renovating`.
- `water_reading`: 25 dòng mỗi đồng hồ (120 căn + 2 tổng), `value` và `consumption` là số nguyên m³ × 1000, `value(k) = value(k−1) + consumption(k)`; kỳ 2024-11 chỉ có chỉ số đầu (consumption rỗng); `unit_code` rỗng với đồng hồ tổng.
- `elec_reading`: 24 dòng mỗi căn (2024-12 → 2026-11), `kwh_x1000` là tiêu thụ kỳ, không phải chỉ số tích lũy.
- `anomaly_label`: `period_to` = 2026-11 cho nhãn còn mở; nhãn `master_loss` có `unit_code` rỗng; `A-0703` là đối chứng (`kind=none`, `expected_rule=none`); `magnitude`: leak/vacant_usage = m³, typo/burst = hệ số nhân, master_loss = điểm thất thoát thêm (0,14), meter_stuck = 0. Nhãn ngẫu nhiên (leak, meter_stuck, burst) chỉ ở kỳ ≤ 2026-08.
- `project_profile.project_code` = `SA-DEMO` (dự án demo hiện có, plan C1).
- Chỉ cho notebook: `fee_payment`, `ticket`, `booking`, `qr_scan`.

## Khác với spec (đã có trong plan C.1; ghi lại để khỏi tranh cãi)
- Typo ngẫu nhiên giữa chuỗi bị bỏ (plan C9: consumption không âm); thay bằng `burst` (×3–5 một kỳ, kỳ vọng `jump`). Typo chỉ có ở 2026-11 (B-0703).
- Một `meter_stuck` ngẫu nhiên kéo dài 2–3 kỳ (một kỳ 0 m³ không thành chuỗi theo luật).
- Số người bình quân 3,46/căn có người (spec 2,77 dựa trên mix studio/1PN; dự án demo chỉ có 2PN và 3PN), nên nước trung bình 14,4 m³/căn, trung vị căn 14,5 — gần thang rescale 15 của mô hình #288.
- Đồng hồ tổng = Σ tiêu thụ **thật** × (1 + L); căn kẹt đồng hồ, nhập ×10 chỉ làm lệch số **ghi nhận** của căn, nên thất thoát tòa phản ánh đúng lệch. `master_loss` tòa A kỳ 2026-11 = thất thoát nền + 14 điểm (14% của đồng hồ tổng, không phải ×1,14 vì ×1,14 chỉ đạt 18,8% < 20%).

## Số mục tiêu cho kịch bản demo (plan §I), đọc từ output thật
Cờ A3 kỳ 2026-11 (luật `rules.ts` mặc định): **đúng 5 cờ** = A-0101 `zscore`, B-0805 `jump`, A-0902 `zero_streak`, B-0703 `jump`, tòa A `master_loss`. **Không có cờ ngoài dự kiến**; A-0703 (đối chứng) không bắn. (Báo nhầm tự nhiên chỉ xảy ra ở các kỳ trước: 11 cờ trên 2.160 căn-kỳ.)

| Số | Giá trị |
|---|---|
| Nước tòa A kỳ 2026-11 (Σ căn) | **839,02 m³** (kỳ 2026-10: 840,33 m³): MoM **−0,16%**, YoY **+0,22%** (2025-11: 837,15 m³) |
| Đồng hồ tổng tòa A | 1.093,49 m³ (2026-10: 940,77 m³): MoM **+16,2%** |
| Thất thoát tòa A | **23,27%** (> 20%, `master_loss`); kỳ 2026-10: 10,68% |
| Nước tòa B kỳ 2026-11 | 986,05 m³ (MoM +16,1% vì B-0703 ghi ×10); đồng hồ tổng 910,77 m³; thất thoát **−8,27%** (âm: tổng căn lớn hơn đồng hồ tổng, dấu hiệu nhập sai). UI và view phải chịu được thất thoát âm |
| A-0101 kỳ 2026-11 | **23,931 m³** (kỳ 2026-10: 13,558; cùng kỳ 2025-11: 13,799) |
| A-0101 U2 / U3 / U4 | **+76,5%** / **+73,4%** / **1,66 lần** trung bình 6 kỳ |
| A-0101 U5, U5b | **1,60 lần** trung vị nhóm (2PN, 3–4 người, n = 57, trung vị 14,916 m³), hạng **cao** |
| A-0101 U6 | **7,98 m³/người** |
| A-0101 luật | trung bình 12 kỳ trước 13,970, sd (n−1) 1,047: **z = 9,52 ≥ 3 → `zscore` bắn**; `jump` cần ≥ 41,91 m³ nên **không** bắn |
| A-0703 (đối chứng) | 27,29 m³, U5 1,16, hạng cao, **không bắn** |
| B-0805 (trống) | 6,875 m³ kỳ 2026-10 và 6,142 m³ kỳ 2026-11 (kỳ 2026-09: 0,181), `jump` |
| B-0703 | 165,46 m³ (≈ ×10 mức thường 16,5), `jump` |
| A-0902 | 0 m³ hai kỳ 2026-10 và 2026-11, `zero_streak` |

Câu chuyện "nước tòa A tăng so với tháng trước" của plan §I **không đúng với số Σ căn** (−0,16%): rò rỉ một căn (+11 m³) nhỏ so với 60 căn. Nên nói: đồng hồ tổng tòa A tăng 16% và thất thoát nhảy từ 10,7% lên 23,3% (BQL thấy ở cấp tòa, rồi khoanh ra căn A-0101 bằng U5).
Lưu ý khác: thất thoát nền kỳ 2026-10 của tòa A là 10,68% (cao hơn nền 7,5%) vì A-0902 đã kẹt đồng hồ từ 2026-10 (nước vẫn chảy qua đồng hồ tổng).

## Kết quả notebook (xem `analysis.html`)
- **D1**: ví dụ tính tay (spec §4.1 đổi sang A-0101) khớp pandas và `demo_targets.json`.
- **D2** (2.160 căn-kỳ từ 2025-06, 40 căn-kỳ dương tính, 23 sự kiện): A3 precision 0,676, recall 0,575, F1 0,622; baseline "> 2× kỳ trước" precision 0,094, recall 0,075, F1 0,083. Recall theo sự kiện: A3 0,87, baseline 0,13. Cỡ mẫu nhỏ nên đọc như minh họa, không phải ước lượng chặt.
- **D3** (train ≤ 2026-05, test 2026-06 → 11): nước theo căn MAE naive 1,904 m³, seasonal naive 1,996, mô hình học (Ridge, chọn trên validation) 1,828, #288 nguyên trạng 1,703 (MASE 0,895); sai số bị nhiễu ε 8% chặn nên mô hình chỉ hơn naive vài phần trăm. Theo tòa, seasonal naive và tổng căn tốt hơn mô hình trực tiếp ở tòa A. Điện: naive 62,4 kWh, seasonal naive 49,3, Ridge 52,1.
- **D4** (Kaggle, chia theo tòa, chấm test một lần): median theo bang MAE 404 USD (R² 0,31); HistGradientBoosting MAE 237 USD, R² 0,74. Thêm `price_display` vào đặc trưng cho R² 0,99: minh họa rò rỉ.
- **D5**: silhouette cực đại ở k = 2 nhưng cụm thứ hai chỉ có 1 căn (căn ngoại lai); hồ sơ tiêu thụ không tách cụm có ý nghĩa, ghi rõ trong notebook thay vì ép k.
