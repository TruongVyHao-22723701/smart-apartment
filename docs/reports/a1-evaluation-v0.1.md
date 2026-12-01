# Báo cáo đánh giá A1 — phân loại phản ánh (S16-2)

**Ngày:** 2026-11-13 · **Mô hình:** `tfidf-lr-1:dd411ed2` (TF-IDF + hồi quy logistic viết tay, chạy cục bộ, không gói ngoài) · **Baseline:** quy tắc từ khóa (`KeywordBaseline`)
**Dữ liệu:** DS-6 **tổng hợp, tự soạn và tự gán nhãn** (success-criteria §9; không có tập chung cư công khai, không dữ liệu thật). Tách theo thời gian: lô soạn trước = học (216), lô soạn sau = thử (90 sau khi loại 0 câu gần trùng, Jaccard ≥ 0,8).
**Phạm vi kết luận:** chỉ áp dụng cho dữ liệu tự soạn này; không suy ra hiệu quả thực tế (success-criteria §5.1 ghi chú). Cỡ mẫu nhỏ: chênh lệch vài điểm phần trăm không có ý nghĩa thống kê.

## 1. Nhóm sự cố (macro-F1, 9 nhóm)

| Chỉ số | Baseline từ khóa | A1 (cục bộ) |
|---|---|---|
| **Macro-F1** | 0.407 | **0.839** |
| Độ chính xác (argmax, không ngưỡng) | 32.2% | 84.4% |
| Tỷ lệ có gợi ý | 37.8% | 100% (trước ngưỡng) |

F1 theo nhóm (baseline không có nhóm `facility`, `other`: luôn trả "không rõ"):

| Nhóm | Số mẫu thử | F1 baseline | F1 A1 |
|---|---|---|---|
| cleaning | 10 | 0.37 | 0.53 |
| electric | 10 | 0.57 | 0.80 |
| elevator | 10 | 0.91 | 0.95 |
| facility | 10 | 0.00 | 0.84 |
| noise | 10 | 0.33 | 1.00 |
| other | 10 | 0.00 | 0.67 |
| parking | 10 | 0.57 | 0.95 |
| security | 10 | 0.33 | 0.90 |
| water | 10 | 0.57 | 0.91 |

## 2. Ngưỡng tin cậy (FR-AI-05, BR-756) và tỷ lệ người sửa gợi ý

Dưới ngưỡng thì không hiển thị gợi ý (người phân loại); "macro-F1" ở đây coi ca bị ẩn là chưa phân loại. Ngưỡng mặc định là PROPOSAL (cấu hình `ai.a1.confidence_threshold`), **không được chỉnh theo tập thử**.

| Ngưỡng | Có gợi ý | Chính xác khi có gợi ý | Tỷ lệ người sửa | Macro-F1 |
|---|---|---|---|---|
| 0.30 | 94.4% | 88.2% | 11.8% | 0.848 |
| 0.40 | 88.9% | 92.5% | 7.5% | 0.860 |
| 0.50 | 74.4% | 94.0% | 6.0% | 0.779 |
| 0.60 | 64.4% | 96.6% | 3.4% | 0.734 |
| 0.70 | 48.9% | 97.7% | 2.3% | 0.620 |

## 3. Dấu hiệu khẩn (recall — chỉ số quan trọng nhất)

Cảnh báo của A1 = cảnh báo từ khóa **hoặc** bộ dò học máy (xác suất ≥ 0.5); AI chỉ **thêm** cảnh báo, không bao giờ bỏ cảnh báo của baseline (FR-AI-03). Ca khẩn không bị AI chặn hay nâng ưu tiên.

| Chỉ số | Baseline | A1 |
|---|---|---|
| Ca khẩn trong tập thử | 15 | 15 |
| **Recall ca khẩn** | **73.3%** | **80.0%** |
| Precision | 91.7% | 92.3% |
| Cảnh báo nhầm / ca không khẩn (75) | 1 | 1 |

## 4. Mức ưu tiên (cao / thường)

A1 chỉ gợi ý `high` hoặc `normal`, không bao giờ `urgent` (BR-753). Baseline không gợi ý mức ưu tiên nên recall `high` = 0.

| Chỉ số | Giá trị |
|---|---|
| Ca ưu tiên cao trong tập thử | 23 |
| Recall `high` của A1 | 56.5% |
| Precision `high` của A1 | 86.7% |

## 5. Đối chiếu tiêu chí đạt (success-criteria §5.1, PROPOSAL giữ chỗ)

- **Macro-F1 so baseline:** A1 cao hơn (0.839 so với 0.407).
- **Recall khẩn không thấp hơn baseline:** ĐẠT (80.0% so với 73.3%).
- **Không có ca khẩn bị chặn bởi AI:** ĐẠT theo thiết kế (cảnh báo A1 là hợp của cảnh báo baseline và bộ dò; ca khẩn đã chọn mức khẩn không đi qua mô hình) và có test.

## 6. Hạn chế

- Dữ liệu do một người soạn, cả học lẫn thử; kiểu diễn đạt giống nhau hơn dữ liệu thật. Số đo có thể lạc quan.
- Baseline là danh sách từ khóa giữ chỗ (PROPOSAL); danh sách nhóm và từ khẩn do BQL duyệt có thể đổi kết quả.
- Tái lập (trong `apps/api`): `A1_EVAL_OUT=<tệp.md> npx vitest run test/ai/a1-eval.test.ts`; cùng dữ liệu cho cùng số (huấn luyện tất định).
