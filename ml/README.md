# ml/ — phân loại, ưu tiên và phát hiện trùng phản ánh (I1, P1-1)

Python chỉ dùng để **huấn luyện và đánh giá**; phục vụ chạy trong Node qua AI Gateway (không thêm container Python). Dữ liệu 100% tổng
hợp, không PII (D-022). Số liệu: `ml/out/metrics.json`; trọng số cho Node: `ml/out/e5_lr_weights.json` (~80 KB).

## Cách chạy
```powershell
python -m venv .venv; .venv\Scripts\pip install -r ml/requirements.txt
node scripts/ml/fetch-e5.mjs                                   # tải mô hình e5 ghim SHA-256 vào models/e5-small (git-ignore)
python ml/gen_synthetic.py                                     # train.jsonl, val.jsonl, pairs.jsonl (seed cố định)
python ml/gen_hard.py                                          # val_hard.jsonl, pairs_v2.jsonl, held_out_problems.json (val khó, cặp trùng có metadata)
node --experimental-strip-types --no-warnings ml/export_ds6.mts   # DS-6 cũ (A1) -> ml/dataset/ds6_*.jsonl
python ml/train.py [--human ml/dataset/test_human.csv]         # ~15 phút lần đầu (embedding có cache ml/data/cache); sinh metrics.json, e5_lr_weights.json, golden.json
node scripts/ml/weights-to-ts.mjs                              # trọng số -> apps/api/src/modules/ai/triage/e5-lr-weights.ts (rồi chép metrics.json sang apps/web/src/features/model-eval/)
python ml/eda.py                                               # chỉ khi đã có CSV NYC trong ml/data/raw/
```
`ml/embed.py` là phép tính embedding mà Node lặp lại đúng (prefix `query: `, từng câu một, mean pooling, L2).

## Dữ liệu
| Tệp | Nội dung | Nguồn |
|---|---|---|
| `dataset/train.jsonl` (1.242), `val.jsonl` (216) | Câu tổng hợp theo mẫu: 9 nhóm × (vấn đề × vị trí × khung câu × thời gian), biến thể có/không dấu, viết tắt (ko, dc, chx, BQL…), lỗi chính tả, viết thường. Tách **theo sự cố** nên val không trùng sự cố với train | `gen_synthetic.py`, `SEED=20261206` |
| `dataset/ds6_train.jsonl` (216) / `ds6_test.jsonl` (90) | DS-6 cũ của A1 (tự soạn, success-criteria §9) | `export_ds6.mts` từ `modules/ai/a1/ds6.ts` |
| `dataset/test_agent_written.tsv` (183) | **Tập thử viết tách riêng, phong cách khác** (kể lể, ngôn ngữ nói, câu gián tiếp, không dấu, nhiều ca "gần nhầm" như đèn cháy vs chập điện) | **Do agent (Claude) soạn thay nhóm — CẦN NHÓM RÀ LẠI nhãn, thay/bổ sung câu viết tay thật nếu có** |
| `dataset/val_hard.jsonl` (270) | **Tập kiểm định khó (dùng để CHỌN mô hình)**: giữ riêng ~25% mệnh đề sự cố khỏi train (`held_out_problems.json`), khung câu lạ, thay từ đồng nghĩa, nhiễu trộn 40% nặng (không dấu, viết tắt, sai chính tả, kéo dài chữ, rớt từ) / 60% nhẹ | `gen_hard.py`, `SEED_HARD=20261207` |
| `dataset/pairs_v2.jsonl` (1.600 train / 400 val / 400 test) | Cặp trùng có metadata (`cat_a/b`, `inc_a/b`, `gap_h` giờ giữa hai báo); val chỉ từ mệnh đề giữ riêng, test từ sự cố rời train | `gen_hard.py` |
| `dataset/test_human.csv` | **Tập thử do người viết (nhóm tự điền)**; hiện chỉ có tiêu đề + 3 dòng "VÍ DỤ" (bị bỏ qua khi chấm) | nhóm |
| `dataset/pairs.jsonl` (400) | 200 cặp val + 200 cặp test, nửa trùng (hai cách viết của cùng một sự cố: cùng vị trí) nửa không (cùng nhóm cùng vị trí khác vấn đề; cùng vấn đề khác vị trí; khác nhóm). Val/test lấy từ các sự cố rời nhau | `gen_synthetic.py` |

Tập thử cuối = `test_agent_written` + `ds6_test` = **273 câu**, sau khử trùng gần với train/val: ngưỡng cosine 0,9 như đề xuất **không dùng được**
với e5 (e5 nén cosine: trung vị cosine gần nhất test→train là 0,913, ngưỡng 0,9 sẽ loại 80% tập thử). Dùng cosine e5 > 0,96 **hoặc** cosine
3-gram ký tự (bỏ dấu) > 0,8; kết quả loại 0 câu (số trong `metrics.json › meta.dedup`).

### Dữ liệu NYC (EDA) — CHƯA tải được
`data.cityofnewyork.us` trả **HTTP 403** (nginx, chặn cả trang chủ, từ máy này, 06/12/2026) cho mọi lệnh sau, User-Agent chung, không gửi thông tin cá nhân:
`curl -A "Mozilla/5.0 (compatible; thesis-research/1.0)" "https://data.cityofnewyork.us/resource/ygpa-z7cr.csv?$limit=50000"`,
cùng đường dẫn `…/api/views/ygpa-z7cr/rows.csv?accessType=DOWNLOAD`, `…/ygpa-z7cr.json?$limit=5` và 311
`…/resource/erm2-nwe9.csv?$select=complaint_type,descriptor,location_type,status,created_date&$where=location_type='RESIDENTIAL BUILDING'`.
Vì vậy `taxonomy_nyc.json` (ánh xạ loại sự cố HPD/311 → 9 nhóm) viết **từ bảng phân loại công khai của HPD theo hiểu biết của tác giả, SOURCE CLAIM, chưa đối chiếu dữ liệu thật**.
Để làm EDA thật: tải CSV bằng trình duyệt (HPD `ygpa-z7cr`: Export → CSV; hoặc 311 lọc `location_type = RESIDENTIAL BUILDING`) vào `ml/data/raw/`
(git-ignore, không commit), chạy `python ml/eda.py` → `ml/out/eda_nyc.json` (phân phối nhóm, giá trị chưa ánh xạ, trung vị ngày đóng). Mô hình **không** huấn luyện trên dữ liệu NYC.

## Quy trình đánh giá (v2)
Mọi lựa chọn (C, trọng số trộn TF-IDF/e5, ngưỡng báo trùng, ngưỡng khẩn) chỉ dựa trên **val** (`val_hard`, cặp val); tập thử chỉ được chấm. Chọn xong, mô hình được huấn luyện lại trên
train + `val_hard` rồi chấm tập thử; số của mô hình triển khai tính từ **chính trọng số đã xuất** (TF-IDF làm tròn, cắt từ vựng 3.500 từ + 6.000 ký tự), và test `apps/api/test/ai/ml-parity.test.ts`
đối chiếu Node với Python qua `ml/out/golden.json`.
Lưu ý trung thực: bản nháp đầu của val khó dùng nhiễu nặng 100% (e5 chỉ 0,60 macro-F1), lần chạy thăm dò đó cũng in số tập thử; sau đó giảm còn 40% nặng cho sát thực tế. Tập thử không đi vào bất kỳ
phép fit hay chọn ngưỡng nào, nhưng người đọc nên biết thiết kế val đã chỉnh sau một lần thăm dò.

## Kết quả (tập thử 273 câu, `ml/out/metrics.json`)
| Mô hình | Accuracy | Macro-F1 | Macro-F1 `val_hard` | Macro-F1 val cũ |
|---|---|---|---|---|
| Trước (e5 + LR, #280) | 0,766 | 0,765 | – | 0,931 |
| TF-IDF (từ + ký tự) + LR | 0,821 | 0,819 | 0,872 | 0,991 |
| e5-small + LR | 0,784 | 0,784 | 0,706 | 0,894 |
| **Triển khai: trộn xác suất, trọng số TF-IDF 0,9 (chọn trên val)** | **0,828** | **0,825** | 0,875 | 0,991 |

Nhận định: (1) val cũ đạt 0,99 vì cùng mẫu với train, nên không còn dùng để chọn; val khó cho TF-IDF 0,87 và e5 0,71. (2) e5 đóng băng **thua** TF-IDF trên cả val lẫn tập thử, vì chữ không dấu/sai chính tả làm vector e5 lệch;
trộn xác suất chỉ hơn TF-IDF 0,006 (trong sai số: tập thử 273 câu, ±5 điểm). Phần lớn "cải thiện" so với số cũ (0,765 → 0,825) đến từ việc đưa TF-IDF vào mô hình triển khai, không phải từ e5.
(3) Nhóm yếu nhất: `cleaning` 0,69, `security` 0,73, `facility` 0,75. (4) Thử ghép đặc trưng (nối TF-IDF và e5 trong một LR) cho kết quả tương đương trộn xác suất nên không chọn.

Khẩn (24 câu khẩn trong tập thử). **Luật từ khóa đang chạy** (`URGENT_PHRASES`, chỉ cảnh báo): precision 0,667, recall 0,50. Mô hình trộn (ngưỡng 0,27 chọn theo F2 trên val): recall 0,958, precision 0,333.
**Luật HOẶC mô hình**: recall 0,958, precision 0,315. Trước: e5 recall 0,583, precision 0,378. Mô hình khẩn **không** được phục vụ trong Node (chỉ báo cáo); không tự nâng mức ưu tiên (BR-753).

Phát hiện trùng. Cặp thử mới (400 cặp, 200 trùng; ngưỡng = thấp nhất đạt precision ≥ 0,95 trên 400 cặp val):
| Cách | Precision | Recall | F1 | AUC | Báo nhầm cùng loại cùng vị trí |
|---|---|---|---|---|---|
| cosine TF-IDF | 1,000 | 0,045 | 0,086 | 0,756 | 0,0% |
| cosine e5 | 0,929 | 0,460 | 0,615 | 0,721 | 6,0% |
| cosine 3-gram ký tự | 0,975 | 0,580 | 0,727 | 0,951 | 0,0% |
| thiết kế cũ: LR [e5, 3-gram], fit lại trên train | 0,973 | 0,540 | 0,695 | 0,950 | 0,0% |
| LR cặp, bỏ khoảng thời gian | 0,982 | 0,820 | 0,894 | 0,978 | 1,2% |
| LR cặp, bỏ đặc trưng vị trí | 0,978 | 0,900 | 0,938 | 0,991 | 0,0% |
| **LR cặp 13 đặc trưng (triển khai)** | **0,979** | **0,945** | **0,962** | **0,994** | 2,4% |
Đặc trưng: cosine e5, cosine TF-IDF, cosine 3-gram, độ đồng thuận nhóm (tích xác suất), cùng nhóm top-1, trùng số căn/tầng/tòa/thang (+1 trùng, −1 khác, 0 không biết), log(giờ giữa hai báo), Jaccard từ nội dung, số từ khóa sự cố chung / khác nhau (từ điển viết tay).
Trung thực: số **cũ** "báo nhầm 71–82% ở cặp cùng loại cùng vị trí" là của cosine đơn tại ngưỡng chọn theo F1 trên cặp cũ (TF-IDF 71%, e5 82%); thiết kế lai cũ đã 0% trên cặp cũ. Bộ cặp mới khó hơn, nên so sánh công bằng là ở **cùng bộ cặp và cùng ràng buộc precision**:
recall tăng từ 0,46–0,54 lên 0,945 ở precision ~0,98. Cặp tổng hợp cùng họ mẫu với train nên số cao hơn thực tế; từ điển sự cố viết tay (không chép từ tập thử) nhưng cùng miền với mẫu; khoảng thời gian là **GIẢ ĐỊNH tổng hợp** (báo trùng thường cách nhau vài giờ, trung vị 8 giờ, đuôi vài tuần; báo không liên quan rải đều 45 ngày) nên đóng góp của nó (recall 0,82 → 0,945) không chứng minh gì về thực tế.

## Học từ CSKH sửa nhãn (thí nghiệm, `metrics.json › feedback_knn`)
Bộ phân loại = xác suất nhóm trộn kNN (k=3) trên embedding e5 của các ví dụ CSKH đã sửa: `a = clip((cos_max − 0,88)/0,08, 0, 1)`, xác suất = `(1−a)·P + a·phiếu kNN`
(không có láng giềng gần → giữ nguyên). Mô phỏng: sửa N câu mô hình đoán sai trong nửa tập thử.
- Macro-F1 trên nửa **còn lại**: 0,829 (N=0) → 0,823 (N=40): **không đổi** (mỗi câu thử là một sự cố khác nhau).
- Khi **cùng khiếu nại quay lại** (gõ lại không dấu/viết tắt/lỗi chính tả): câu đã sửa được đoán đúng 60% (N=5), 80% (N=10), 90% (N=20), 78% (N=40), so với 0% trước khi sửa. Lợi ích thật nhưng hẹp; đừng quảng cáo thành "mô hình tự học tổng quát".

## Tập thử do người viết (nhóm điền, chưa có dữ liệu)
Số trên tập thử 273 câu do agent soạn và DS-6 tự soạn, chưa phải khiếu nại thật. Để có con số bảo vệ được, **nhóm tự viết khoảng 100 câu** vào `ml/dataset/test_human.csv`:
- Cột: `text` (câu phản ánh, tự viết, đa dạng: có dấu/không dấu, kể lể, viết tắt), `category` (một trong `electric, water, elevator, security, cleaning, noise, parking, facility, other`), `urgent` (`1` nếu cần xử lý ngay, ngược lại `0`), `ghi chú`.
- Xóa 3 dòng "VÍ DỤ"; không dùng AI để điền; không PII (D-022); viết trước khi xem dự đoán của mô hình; mỗi sự cố một câu (đừng viết lại cùng sự cố).
- Chạy `python ml/train.py` (tùy chọn `--human đường_dẫn`): `metrics.json › human_test` có accuracy, macro-F1, ma trận nhầm lẫn và recall/precision của luật khẩn trên riêng tập này; khi `n = 0` mục ghi "empty". Tập này **không** vào huấn luyện hay chọn ngưỡng.

## Hạn chế
- Dữ liệu tổng hợp: val cũ (0,99) **dễ quá** nên đã thay bằng `val_hard`, nhưng `val_hard` vẫn là văn bản sinh từ mẫu; chỉ số trên tập thử viết khác phong cách mới có ý nghĩa tương đối, và tập đó do agent soạn (chưa có người dùng thật). Không có dữ liệu phản ánh tiếng Việt thật để kiểm.
- Nhãn "khẩn/cao" là quy ước của tác giả (cháy, giật, kẹt người, ngập, đột nhập…), chưa được BQL duyệt; danh sách 9 nhóm vẫn là đề xuất (xem `a1/ds6.ts`).
- Ngưỡng trùng chọn trên cặp tổng hợp (precision ≥ 0,95); cần chỉnh lại khi có dữ liệu thật. Ở triển khai, đặc trưng vị trí lấy từ chính nội dung mô tả (số căn, tầng, tòa), chưa dùng trường `location_text`/`unit_id` của phiếu.
- Tập thử ~273 câu: khoảng tin cậy rộng (±5 điểm), đừng đọc chênh lệch 0,03 giữa hai mô hình là chắc chắn.

## License
- `intfloat/multilingual-e5-small`: MIT (revision ghim trong `model-manifest.json`, kiểm 06/12/2026).
- NYC HPD / 311: NYC.gov Terms of Use (công khai, ghi nguồn) — **SOURCE CLAIM**, chưa đọc điều khoản gốc qua kênh này vì bị chặn 403; dữ liệu thô không đưa vào repo.
- Dữ liệu tổng hợp trong `ml/dataset/`: do dự án tạo, không PII.
