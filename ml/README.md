# ml/ — phân loại, ưu tiên và phát hiện trùng phản ánh (I1, P1-1)

Python chỉ dùng để **huấn luyện và đánh giá**; phục vụ chạy trong Node qua AI Gateway (không thêm container Python). Dữ liệu 100% tổng
hợp, không PII (D-022). Số liệu: `ml/out/metrics.json`; trọng số cho Node: `ml/out/e5_lr_weights.json` (~80 KB).

## Cách chạy
```powershell
python -m venv .venv; .venv\Scripts\pip install -r ml/requirements.txt
node scripts/ml/fetch-e5.mjs                                   # tải mô hình e5 ghim SHA-256 vào models/e5-small (git-ignore)
python ml/gen_synthetic.py                                     # train.jsonl, val.jsonl, pairs.jsonl (seed cố định)
node --experimental-strip-types --no-warnings ml/export_ds6.mts   # DS-6 cũ (A1) -> ml/dataset/ds6_*.jsonl
python ml/train.py                                             # ~2 phút lần đầu (embedding có cache ml/data/cache)
python ml/eda.py                                               # chỉ khi đã có CSV NYC trong ml/data/raw/
```
`ml/embed.py` là phép tính embedding mà Node lặp lại đúng (prefix `query: `, từng câu một, mean pooling, L2).

## Dữ liệu
| Tệp | Nội dung | Nguồn |
|---|---|---|
| `dataset/train.jsonl` (1.242), `val.jsonl` (216) | Câu tổng hợp theo mẫu: 9 nhóm × (vấn đề × vị trí × khung câu × thời gian), biến thể có/không dấu, viết tắt (ko, dc, chx, BQL…), lỗi chính tả, viết thường. Tách **theo sự cố** nên val không trùng sự cố với train | `gen_synthetic.py`, `SEED=20261206` |
| `dataset/ds6_train.jsonl` (216) / `ds6_test.jsonl` (90) | DS-6 cũ của A1 (tự soạn, success-criteria §9) | `export_ds6.mts` từ `modules/ai/a1/ds6.ts` |
| `dataset/test_agent_written.tsv` (183) | **Tập thử viết tách riêng, phong cách khác** (kể lể, ngôn ngữ nói, câu gián tiếp, không dấu, nhiều ca "gần nhầm" như đèn cháy vs chập điện) | **Do agent (Claude) soạn thay nhóm — CẦN NHÓM RÀ LẠI nhãn, thay/bổ sung câu viết tay thật nếu có** |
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

## Kết quả (tập thử 273 câu, `ml/out/metrics.json`)
| Mô hình | Accuracy | Macro-F1 | Macro-F1 val tổng hợp |
|---|---|---|---|
| TF-IDF (từ + ký tự) + LR (baseline) | 0,806 | **0,801** | 1,000 |
| e5-small + LR | 0,766 | 0,765 | 0,931 |
| Trung bình xác suất hai mô hình (tham chiếu, không xuất) | 0,813 | 0,813 | — |

Ca khẩn (24 câu khẩn / 53 câu ưu tiên cao trong tập thử, LR nhị phân cân bằng lớp): recall khẩn e5 0,58 (precision 0,38), TF-IDF 0,54 (0,68);
ưu tiên cao recall e5 0,72 vs 0,47. **Cả hai còn yếu ở "khẩn"** — dùng làm gợi ý cho CSKH, không tự động nâng mức.

Phát hiện trùng (ngưỡng chọn trên 200 cặp val, báo trên 200 cặp test):
| Cách | Ngưỡng | Precision | Recall | F1 | AUC |
|---|---|---|---|---|---|
| cosine TF-IDF | 0,064 | 0,625 | 0,95 | 0,754 | 0,845 |
| cosine e5 | 0,824 | 0,561 | 0,97 | 0,711 | 0,817 |
| **lai: LR trên [cosine e5, cosine 3-gram ký tự bỏ dấu]** | 0,194 (logit) | 0,931 | 0,94 | **0,935** | 0,979 |

Nhận định trung thực: (1) trên tập thử khó, e5 đóng băng + LR **không hơn** TF-IDF ở phân loại nhóm; lợi thế của embedding nằm ở tìm kiếm ngữ nghĩa (I2) và
ở việc kết hợp để phát hiện trùng; (2) e5 một mình kém ở trùng vì cosine bị nén (không dấu/lỗi chính tả hạ cosine, cùng vị trí lại nâng) nên cần đặc trưng
chuỗi ký tự; (3) hai nhóm khó nhất: `security` (0,68) và `facility` (0,71); (4) lỗi trùng còn lại chủ yếu ở "cùng vấn đề, khác vị trí" (FPR 0,24) vì
hai căn khác nhau báo cùng loại hỏng nhìn rất giống nhau — đúng bản chất cần CSKH xác nhận khi gộp.

## Học từ CSKH sửa nhãn (thí nghiệm, `metrics.json › feedback_knn`)
Bộ phân loại = LR trộn kNN (k=3) trên embedding e5 của các ví dụ CSKH đã sửa: `a = clip((cos_max − 0,88)/0,08, 0, 1)`, xác suất = `(1−a)·LR + a·phiếu kNN`
(không có láng giềng gần → giữ nguyên LR). Mô phỏng: sửa N câu LR đoán sai trong nửa tập thử.
- Macro-F1 trên nửa **còn lại** của tập thử: 0,767 (N=0) → 0,769 (N=10…40): **gần như không đổi**, vì mỗi câu thử là một sự cố khác nhau; sửa một câu không giúp câu khác diễn đạt khác.
- Khi **cùng khiếu nại quay lại** (gõ lại không dấu/viết tắt/lỗi chính tả): câu đã sửa được đoán đúng 100% (N=5), 75–80% (N=10…40; so với 0% trước khi sửa). Đây là lợi ích thật nhưng hẹp; đừng quảng cáo thành "mô hình tự học tổng quát".

## Hạn chế
- Dữ liệu tổng hợp: val tổng hợp (1,0 / 0,93) **dễ quá**, không phản ánh thực tế; chỉ số trên tập thử viết khác phong cách mới có ý nghĩa tương đối, và tập đó do agent soạn (chưa có người dùng thật). Không có dữ liệu phản ánh tiếng Việt thật để kiểm.
- Nhãn "khẩn/cao" là quy ước của tác giả (cháy, giật, kẹt người, ngập, đột nhập…), chưa được BQL duyệt; danh sách 9 nhóm vẫn là đề xuất (xem `a1/ds6.ts`).
- Ngưỡng trùng chọn trên cặp tổng hợp; cần chỉnh lại khi có dữ liệu thật.
- Tập thử ~273 câu: khoảng tin cậy rộng (±5 điểm), đừng đọc chênh lệch 0,03 giữa hai mô hình là chắc chắn.

## License
- `intfloat/multilingual-e5-small`: MIT (revision ghim trong `model-manifest.json`, kiểm 06/12/2026).
- NYC HPD / 311: NYC.gov Terms of Use (công khai, ghi nguồn) — **SOURCE CLAIM**, chưa đọc điều khoản gốc qua kênh này vì bị chặn 403; dữ liệu thô không đưa vào repo.
- Dữ liệu tổng hợp trong `ml/dataset/`: do dự án tạo, không PII.
