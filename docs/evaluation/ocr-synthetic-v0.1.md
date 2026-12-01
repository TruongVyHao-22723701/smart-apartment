# Đánh giá OCR đọc chỉ số đồng hồ (A4) — bộ ảnh tổng hợp, v0.1

**Đánh giá trên ảnh tổng hợp, chưa đánh giá trên ảnh thực địa.** Số liệu dưới đây không nói gì về độ chính xác với
ảnh chụp đồng hồ thật.

Ngày đo: 01/12/2026 · Task: S19 (D-139) · Yêu cầu: FR-OCR-01…03 · Tiêu chí: SC-401…404, success-criteria §5.4.

## 1. Cách làm

- Ảnh do `scripts/ocr/generate.mjs` vẽ bằng Playwright canvas theo seed: JPEG 960×720, đồng hồ nước và điện, nhãn
  đúng (`labels.json`) sinh cùng ảnh. Không có ảnh thật, không có dữ liệu cư dân (D-022).
- Biến thiên mỗi ảnh: xoay ±12°, shear ±0,08, tỉ lệ 0,75–1,15, mờ 0–2,4 px, nhiễu σ 0–18, độ sáng 0,55–1,3,
  tương phản 0,7–1,15, lóa (xác suất 30%), nén JPEG 0,55–0,92; 5 phông chữ hệ thống.
- Bộ chấm `scripts/ocr/evaluate.mjs` chạy đúng mã của web (`apps/web/src/features/meter/ocr`) trong Chromium
  headless dưới CSP của `ops/deploy/Caddyfile.app`. Yêu cầu nào đi ra ngoài origin cục bộ thì bị chặn và lượt chấm
  thất bại.
- Chỉ đọc phần nguyên; các bánh số thập phân (đỏ) bị loại.

## 2. Bộ ảnh

| Bộ | Seed | Số ảnh | Dùng để |
|---|---|---|---|
| Chỉnh | 1 | 100 | Sửa luật chọn dòng chữ số |
| Chấm (giữ riêng) | 20261202 | 100 (50 nước, 50 điện) | Số liệu báo cáo |

Trên bộ chỉnh, lượt đầu khớp đúng 50/100 (nước 1/50, do chọn nhầm ô bánh số). Sau khi sửa một luật (ưu tiên dòng
nằm trong) còn đạt 97/100. Sau đó không chỉnh thuật toán nữa; `segment.ts` chỉ được định dạng lại sau khi chấm.

## 3. Kết quả trên bộ chấm

"Khớp đúng" = trùng toàn chuỗi, kể cả số 0 đứng đầu. Dữ liệu từng ảnh:
[ocr-synthetic-results.json](ocr-synthetic-results.json).

| Nhóm ảnh | Số ảnh | Khớp đúng | Tỷ lệ | Gợi ý sai | Không gợi ý |
|---|---:|---:|---:|---:|---:|
| Tất cả | 100 | 97 | 97,0% | 2 | 1 |
| Nước | 50 | 47 | 94,0% | 2 | 1 |
| Điện | 50 | 50 | 100% | 0 | 0 |
| Xoay ≤ 5° | 48 | 46 | 95,8% | 1 | 1 |
| Xoay > 5° | 52 | 51 | 98,1% | 1 | 0 |
| Mờ ≤ 1,2 px | 58 | 57 | 98,3% | 1 | 0 |
| Mờ > 1,2 px | 42 | 40 | 95,2% | 1 | 1 |
| Tối (độ sáng < 0,8) | 30 | 28 | 93,3% | 2 | 0 |
| Có lóa | 34 | 33 | 97,1% | 0 | 1 |

Các nhóm theo điều kiện chồng lên nhau và cỡ mẫu nhỏ, nên chênh lệch vài điểm phần trăm không có ý nghĩa so sánh.

- **Tỷ lệ phải sửa hoặc nhập tay:** 3/100.
- **Thời gian mỗi ảnh** (gồm nạp engine): trung vị 1370 ms, p95 1929 ms; đo trên máy phát triển, Chromium headless.
  Không đại diện cho điện thoại.
- **Yêu cầu ra ngoài:** 0.

Ba ảnh không đọc đúng:

| Ảnh | Đúng | Đọc được | Độ tin cậy engine | Điều kiện đáng chú ý |
|---|---|---|---:|---|
| [meter-047](ocr-samples/meter-047-water.jpg) | 06913 | 106913 (thừa một chữ số) | 87 | xoay 9,2°, tối 0,74 |
| [meter-061](ocr-samples/meter-061-water.jpg) | 08247 | 2472 | 0 | mờ 2,14 px, tối 0,74 |
| meter-069 | 00048 | không gợi ý | — | mờ 2,14 px, lóa |

Ảnh 047 sai với độ tin cậy 87 (trung vị của các ảnh đúng là 95): **độ tin cậy không đủ để bỏ bước người xác nhận**.
Hai ảnh mẫu đọc đúng: [meter-001](ocr-samples/meter-001-water.jpg), [meter-002](ocr-samples/meter-002-electric.jpg).

## 4. Đối chiếu tiêu chí

| Nội dung | Tình trạng |
|---|---|
| Người xác nhận trước khi lưu (SC-401) | Có: màn ghi chỉ số bắt tick xác nhận với số do OCR gợi ý; nhập tay vẫn dùng được. Kiểm bằng test UI. |
| Không lưu số chưa xác nhận (SC-402) | Đạt ở tầng giao diện (test UI). Server **không** kiểm được người dùng đã tick; server chỉ nhận `source=ocr` khi cờ `feature_ocr` bật và kill switch AI không chặn. |
| Chỉ số §5.4, giấy phép (SC-403) | Có khớp đúng toàn chuỗi và tỷ lệ phải sửa trên ảnh tổng hợp; kiểm kê giấy phép ở §5. **Chưa đo baseline nhập tay** (thời gian, lỗi) nên chưa so sánh được. |
| 100–200 ảnh có quyền sử dụng (SC-404) | 100 ảnh chấm tự sinh (dự án giữ quyền). Đây là ảnh tổng hợp theo D-139, không thay cho ảnh thực địa. |

## 5. Kiểm kê giấy phép (kiểm 01/12/2026)

| Thành phần | Phiên bản | Giấy phép | Nguồn kiểm |
|---|---|---|---|
| Ảnh đánh giá | bộ sinh trong repo | tự sinh | `scripts/ocr/generate.mjs` |
| `tesseract.js` | 7.0.0 | Apache-2.0 | `package.json` của gói |
| `tesseract.js-core` | 7.0.0 | Apache-2.0 | `package.json` của gói |
| `@tesseract.js-data/eng` | 1.0.0 | MIT (gói npm) | `package.json` của gói |
| Dữ liệu gốc `tesseract-ocr/tessdata_best` | — | Apache-2.0 | GitHub license API |

Không dùng bộ ảnh công khai nào. Phông chữ là phông hệ thống Windows, chỉ dùng để vẽ ảnh; không đóng gói phông vào
sản phẩm.

## 6. Hạn chế

- Một bộ sinh dùng cho cả chỉnh lẫn chấm (chỉ khác seed), nên kết quả **lạc quan**.
- Không mô phỏng bụi bẩn, hơi nước, phối cảnh 3D, bánh số đang lật, mặt LCD 7 đoạn, ảnh chụp dọc.
- Ảnh phụ thuộc phông của hệ điều hành: cùng seed chỉ cho cùng bộ ảnh trên cùng máy.
- Chưa thử trên thiết bị thật (camera, tốc độ, bộ nhớ).
- Chưa đo baseline nhập tay.

## 7. Tái lập

Chạy từ gốc repo (cần Chromium của Playwright):

```
node scripts/ocr/generate.mjs
node scripts/ocr/evaluate.mjs --out docs/evaluation/ocr-synthetic-results.json
```

---
**Checkpoint (01/12/2026):** đã đo và báo cáo trên ảnh tổng hợp. Còn mở: ảnh thực địa, baseline nhập tay, thử thiết bị
thật. Bước tiếp: review PR S19.
