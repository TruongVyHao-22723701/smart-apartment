# Handoff — I1 improve (nhánh `claude/i1-improve`, từ origin/main e902d45)

Việc: cải tiến I1 theo 6 mục của phiên cha (ml/, triage/, a1/, model-eval). Không đụng `modules/ai/assistant/**`.

## Đã xong (commit WIP)
- `ml/gen_hard.py`: `val_hard.jsonl` (270 câu; giữ riêng 25% mệnh đề sự cố khỏi train, khung câu lạ, nhiễu 40% nặng/60% nhẹ),
  `pairs_v2.jsonl` (train 1600 / val 400 / test 400, có `cat_a/b`, `inc_a/b`, `gap_h`), `held_out_problems.json`.
  Lần nháp đầu dùng nhiễu nặng toàn bộ (e5 chỉ 0,60 trên val) rồi giảm còn 40% cho thực tế; lần chạy nháp có in cả số test → phải ghi trung thực vào README.
- `ml/features.py`: TF-IDF mirror (đã sửa `if off == 0: break` của char_wb), đặc trưng cặp, luật khẩn đọc từ `gateway/keyword-baseline.ts`.
- `ml/train.py` viết lại (giao thức v2: chọn trên val_hard, refit train+val_hard, test chỉ chấm; mô hình phục vụ = trộn xác suất LR(e5) và LR(TF-IDF),
  trọng số w_tfidf chọn trên val; số báo cáo tính từ trọng số ĐÃ xuất; cặp trùng = LR trên 13 đặc trưng, ngưỡng = thấp nhất đạt precision 0,95 trên val;
  khẩn = luật + mô hình, báo recall của "luật HOẶC mô hình"; `--human` đọc `ml/dataset/test_human.csv`). Xuất `ml/out/{metrics,e5_lr_weights,golden}.json`.
  `ml/out/metrics_v1.json` = bản chụp số cũ (mục "trước").
- TS: `triage/tfidf.ts`, `triage/pair.ts`, `triage/semantic.ts` (mới), `triage.service.ts` (gọi predictCategory(w,x,text,examples), pairFeatures/duplicateScore),
  `tkt/ticket.service.ts` TriageFacts thêm `createdAt` (cộng thêm).

## Trạng thái (cập nhật sau lần chạy train.py cuối, đã xong)
- `ml/out/{metrics,e5_lr_weights,golden}.json` đã sinh; `e5-lr-weights.ts` đã sinh lại (`node scripts/ml/weights-to-ts.mjs`); bản web `metrics.json` đã sao chép (test web so sánh bằng nhau).
- Đã qua: `apps/api` tsc, `deps:check`, eslint (tệp đổi), web tsc + vitest model-eval (5 test), `apps/api/test/ai/ml-parity.test.ts` (Python↔Node khớp). Test DB `triage.test.ts` bị skip cục bộ (Docker không chạy): CI sẽ chạy; đã sửa chữ ký predictCategory/duplicateScore trong test.
- Số (tập thử 273 câu; val = val_hard 270): nhóm — TF-IDF acc 0,8205/F1 0,8188; e5 0,7839/0,784; **triển khai = trộn w_tfidf 0,9: 0,8278/0,8251** (trước e5+LR 0,766/0,765; val_hard: tfidf 0,8718, e5 0,7064, mix 0,8754; val cũ 0,99). Cải thiện nhóm nhỏ (≈ +0,06 so với e5 cũ, +0,006 so với TF-IDF: trong sai số).
  Trùng (400 cặp thử mới, ngưỡng = thấp nhất đạt precision 0,95 trên val): pair_lr P 0,979 / R 0,945 / F1 0,962 / AUC 0,994, báo nhầm cùng loại cùng vị trí 2,4%; thiết kế cũ (e5+gram, fit lại) P 0,973 / R 0,54; e5 cosine R 0,46; bỏ thời gian R 0,82; bỏ vị trí R 0,90. Số cũ (cặp cũ, ngưỡng theo F1): hybrid P 0,931 R 0,94 FP cùng loại cùng vị trí 0; e5 cosine FP 81,6%, TF-IDF 71%.
  Khẩn (24 câu): luật P 0,667 R 0,50; mô hình trộn (ngưỡng 0,27 theo F2 trên val) R 0,958 P 0,333; luật HOẶC mô hình R 0,958 P 0,315; trước e5 R 0,583 P 0,378. Mô hình khẩn KHÔNG phục vụ trong Node (như trước).
  kNN CSKH: macro-F1 0,829 → 0,823 (không đổi/hơi giảm), câu gõ lại sau khi sửa: 0,6 (N=5) 0,8 (N=10) 0,9 (N=20) so với 0 trước khi sửa.
- Đã commit trên nhánh; xem `git log`.

## Còn lại (theo thứ tự)
1. `ml/README.md`: cập nhật (cách chạy thêm `python ml/gen_hard.py`; bảng dữ liệu thêm val_hard/pairs_v2/test_human/held_out; số mới như trên; nhận định trung thực: cải thiện nhóm nhỏ, e5 yếu khi nhiễu, FP cũ 71–82% là của cosine đơn ở ngưỡng F1, hybrid cũ đã 0 trên cặp cũ nên so sánh công bằng là cặp mới; pair set tổng hợp cùng họ mẫu với train nên số cao; lexicon viết tay; thời gian là GIẢ ĐỊNH tổng hợp; nhiễu val: bản nháp đầu nhiễu nặng 100% rồi giảm 40% vì thực tế, lần nháp có in số test, test không vào fit/ngưỡng); hướng dẫn điền `ml/dataset/test_human.csv` (~100 câu, cột text,category(9 nhóm),urgent(0/1),ghi chú; xóa 3 dòng VÍ DỤ; chạy `python ml/train.py` → `human_test` trong metrics; không để AI điền); mục kết quả cũ thay bằng bảng mới.
2. `docs/plan/state-history.md` §1 một dòng + STATE Phase/Next; `docs/plan/lessons.md` ≤3 gạch (session-retro).
3. `python scripts/check.ps1`/lint tài liệu nếu cần; `npm run format:check`; `npm run lint`.
4. Commit, `npm run sync:main -- --push` (không có migration), mở PR theo `.github/pull_request_template.md`: bảng số trước/sau, "Constraint delta: none (không gói mới; ticket.service.ts TriageFacts thêm createdAt)", "Tried and dropped": concat đặc trưng TF-IDF+e5 (≈ trộn xác suất), val nhiễu nặng 100%, ngưỡng cosine đơn. Gắn `bind_pr`, code-review (`/code-review`) của phiên; KHÔNG merge. Báo cáo về phiên cha `local_29132c87-3200-44cd-afa8-4c1b90d4663c` ngay đầu câu trả lời cuối (PR link).
