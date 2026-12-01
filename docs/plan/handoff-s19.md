# Bàn giao S19 OCR (01/12/2026, ngữ cảnh ≥ 250k)

Nhánh: `claude/laughing-shannon-9550bd` (đã push; chưa có PR). Hạn: tối 02/12 (D-139). Coordinator merge, session không merge.

## Phạm vi đã giao
Bản tối thiểu theo D-139, FR-OCR-01…03: ảnh tổng hợp + OCR cục bộ + màn nhập chỉ số + nguồn `ocr` + cờ mặc định tắt +
báo cáo `docs/evaluation/` có câu "đánh giá trên ảnh tổng hợp, chưa đánh giá trên ảnh thực địa". D-137, D-138.
Báo cáo cuối ≤ 400 ký tự, mở đầu bằng link PR. Ghi chú chung: thư mục side-session-notes của coordinator.

## Đã xong (2 commit)
- `scripts/ocr/generate.mjs` (Playwright canvas, seed), `scripts/ocr/evaluate.mjs` (chạy đúng mã web trong Chromium,
  CSP production, lỗi nếu có request ra ngoài).
- `apps/web/src/features/meter/ocr/` (`segment.ts`, `engine.ts`, `build.ts` phục vụ `/ocr/*` tự host), `MeterPage.tsx` + 4 test.
- API: `source: manual|ocr` trên `POST /meter-readings`, `GET /meter-readings/ocr-status`, cổng `OcrGate` (`apps/api/src/ocr-gate.ts`
  → `AiRunGate('ocr')`; cờ `feature_ocr` đã có sẵn, mặc định off); 1 ca test trong `apps/api/test/mtr/metering.test.ts`; openapi + client đã regenerate.
- `docs/evaluation/ocr-synthetic-results.json` (bộ chấm) và `ocr-samples/` (4 ảnh, gồm 2 ảnh đọc sai 047, 061).
- Kiểm cục bộ PASS: vitest `src/features/meter` 8/8, `typecheck`, `format:check`, `deps:check`, build web, `check.ps1` (hook).
  Lint: sửa 1 lỗi import thừa rồi eslint `modules/mtr` sạch. Test API **chưa chạy cục bộ** (D-137, đọc CI).
- Kiểm tay bản build (API giả) dưới CSP Caddy: đọc `meter-001` ra 7256 (đáp án 07256), 0 request ngoài, 0 lỗi console.

## Số liệu cho báo cáo (viết `docs/evaluation/ocr-synthetic-v0.1.md`)
- Bộ chấm giữ riêng: seed 20261202, 100 ảnh JPEG 960×720 (50 nước, 50 điện). Khớp đúng toàn chuỗi 97/100 (nước 47/50, điện 50/50);
  2 gợi ý sai, 1 không gợi ý ⇒ phải sửa/nhập tay 3/100. Trung vị 1370 ms, p95 1929 ms (gồm nạp engine), máy dev, Chromium headless 1248.
- Bộ chỉnh: seed 1, 100 ảnh: lượt đầu 50/100 (nước 1/50, chọn nhầm ô bánh số) → sửa một luật (ưu tiên dòng nằm trong) → 97/100.
  Sau đó không chỉnh gì thêm; `prettier` chỉ định dạng lại `segment.ts` sau khi chấm.
- Biến thiên: xoay ±12°, shear ±0,08, tỉ lệ 0,75–1,15, mờ 0–2,4 px, nhiễu σ 0–18, sáng 0,55–1,3, tương phản 0,7–1,15, lóa 30%, JPEG 0,55–0,92.
- Hạn chế: cùng một bộ sinh cho chỉnh và chấm (chỉ khác seed) nên lạc quan; font hệ thống Windows; không có bụi bẩn, phối cảnh 3D,
  bánh số đang lật, LCD 7 đoạn, ảnh dọc; chỉ đọc phần nguyên (bỏ số đỏ); chưa thử thiết bị thật; chưa đo baseline nhập tay (SC §5.4);
  "số chưa xác nhận không được lưu" được kiểm bằng test UI (checkbox bắt buộc), server không biết người đã tick.
- Giấy phép (kiểm 01/12/2026): ảnh tự sinh; `tesseract.js` 7.0.0 và `tesseract.js-core` 7.0.0 Apache-2.0 (package.json);
  `@tesseract.js-data/eng` 1.0.0 MIT, dữ liệu gốc `tesseract-ocr/tessdata_best` Apache-2.0 (GitHub license API). Không dùng bộ ảnh công khai.
- Lệnh tái lập: `node scripts/ocr/generate.mjs` rồi `node scripts/ocr/evaluate.mjs --out docs/evaluation/ocr-synthetic-results.json`.
- Doc lint: ô đầu dòng bảng không được bắt đầu bằng id FR/SC.

## Còn lại
1. Viết báo cáo trên.
2. `docs/plan/state-history.md` §1 một dòng; sửa Next trong `STATE.md` (bỏ dòng "S19 đang bàn giao").
3. Skill `code-review` medium (không opus: không đụng auth/tiền); sửa High.
4. `npm run sync:main -- --push`; kiểm lại `openapi:check` nếu main đổi API (#192 đang mở).
5. Mở PR theo template (brief ngắn trong mô tả), `bind_pr`, đọc CI `checks`. Rồi `session-retro`
   (bài học đáng ghi: heredoc Python dài trong Bash lại lỗi → dùng Write ngay).

## Ghi vào PR
- Constraint delta (D-133): thêm `tesseract.js` 7.0.0, `tesseract.js-core` 7.0.0, `@tesseract.js-data/eng` 1.0.0 (web, ghim): OCR chạy
  trên thiết bị, tự host worker/wasm/dữ liệu ở `/ocr/` (~15 MB trong dist, ngoài precache PWA), không CDN. `npm audit`: 0 High/Critical,
  11 moderate đều ở công cụ lint/Nest CLI, không phải gói mới.
- Lệch thiết kế (đề nghị CR, chưa sửa tài liệu đã duyệt): không làm `POST /ocr/attempts`, `…/{id}/confirm`, bảng `ocr_attempt`
  của api §8.4/§8.13 và data-model; thay bằng OCR phía trình duyệt + `source` + audit; thêm `GET /meter-readings/ocr-status`.
  Không có `ai_usage_log` cho lượt OCR (chạy trên thiết bị). Server tin `source=ocr` của client sau khi qua cổng cờ/kill switch.
- Tried and dropped: kênh đỏ làm ảnh xám để xóa số đỏ (chuyển sang lọc theo hình dạng đỏ, không đo riêng); đặt tệp OCR trong `/assets` (sẽ bị PWA precache).
- Không migration (enum `reading_source` đã có `ocr`). Bật cờ: màn Điều khiển AI → "OCR · Đọc chỉ số".

## Câu hỏi mở
Không có câu hỏi chặn. Coordinator quyết CR cho lệch thiết kế ở trên.
