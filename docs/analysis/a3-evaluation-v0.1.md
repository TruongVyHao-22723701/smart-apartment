# Báo cáo đánh giá A3 — bất thường chỉ số nước (v0.1)

**Phạm vi:** `T08-S18-1`, success-criteria §5.3, BR-776, SC-304. **Dữ liệu:** chuỗi tổng hợp có nhãn (D-116, không dữ liệu thật). **Ngày:** 13/11/2026.
**Tái lập:** `apps/api/test/ai/anomaly-rules.test.ts` (test "evaluation on labelled synthetic series"); sinh dữ liệu và chấm điểm ở `apps/api/src/modules/ai/anomaly/evaluation.ts`, hạt giống cố định (`seed = 18`).

## 1. Cách đo (FACT về mã, không phải kết luận về tòa nhà thật)

- 200 căn × 24 kỳ. Mỗi căn có mức dùng nền 8–25 m³ ± 15 % nhiễu; 60 % căn bị chèn đúng một sự kiện sau 8 kỳ lịch sử.
- Nhãn dương (người nên kiểm tra): **nhảy đột ngột** (×3–5), **0 kéo dài** (3 kỳ), **rò rỉ rả** (tăng +45 %/kỳ trong 4 kỳ). Nhãn bình thường (không được tính là sự cố): **thay đồng hồ** (kỳ ngoại lệ) và **căn trống** (4 kỳ bằng 0).
- Điểm chấm: từ kỳ thứ 7 trở đi (A3 không tính khi thiếu lịch sử). *Precision* = điểm bị cờ đúng sự cố / điểm bị cờ. *Recall* = số sự cố có ít nhất một cờ / số sự cố. *Cảnh báo giả mỗi căn mỗi kỳ* = cờ trên điểm không thuộc sự cố / số căn-kỳ được xét.
- **Baseline** (§5.3): tăng > 200 % so với kỳ liền trước. **A3:** quy tắc cứng (0 kéo dài ≥ 2 kỳ, nhảy ≥ 3× trung bình trượt) + z-score ≥ 3, cửa sổ 12 kỳ, tối thiểu 6 kỳ lịch sử (mặc định PROPOSAL, SR-05).

## 2. Kết quả (z-score = 3; 3 600 căn-kỳ được xét, 83 sự cố)

| Bộ phát hiện | Cờ | Cờ đúng | Precision | Recall | Cảnh báo giả / căn / kỳ |
|---|---|---|---|---|---|
| Baseline tăng > 200 % | 31 | 31 | 1,00 | 0,37 (31/83) | 0,000 |
| **A3 (quy tắc + thống kê)** | 238 | 179 | 0,75 | **1,00** (83/83) | 0,016 |

Độ nhạy theo z-score (cùng dữ liệu): z = 4 → precision 0,73, recall 1,00, giả 0,015; z = 5 → precision 0,67, recall 0,98, giả 0,015.

## 3. Đọc kết quả và hạn chế (không nâng thành kết luận)

- A3 bắt hết sự cố có nhãn (recall 1,00 so với 0,37) nhưng **precision thấp hơn baseline** (0,75 so với 1,00): baseline chỉ bắt vụ nhảy lớn nên không bao giờ báo giả trên dữ liệu này. Tiêu chí §5.3 "cải thiện precision *hoặc* recall mà không tăng cảnh báo giả đáng kể": recall cải thiện rõ; cảnh báo giả tăng từ 0 lên ~1,6 cờ/100 căn-kỳ. **"Đáng kể" chưa có ngưỡng định lượng** → xem ASK.
- Nguồn cảnh báo giả chính là **căn trống** (0 kéo dài là bình thường nhưng A3 không biết tình trạng cư trú) và các điểm ngay sau rò rỉ rả. Cách giảm: đọc `unit.occupancy_status` qua cổng RES (cần quyết định), hoặc nâng `ai.a3.zero_periods`.
- Chuỗi tổng hợp do chính nhóm viết, nhiễu đơn giản (đều, không mùa vụ): kết quả **chỉ chứng minh mã hoạt động đúng thiết kế**, không dự báo hiệu quả trên tòa thật. Dữ liệu công khai chỉ để kiểm chéo (boundary §13.1), chưa dùng.
- Quy tắc "số giảm" của FR-AI-12 **không lặp lại ở A3**: MTR đã chặn chỉ số nhỏ hơn kỳ trước (trạng thái `rejected`), số đó nằm ở báo cáo `meter-anomalies` (AS-08).
- Chỉ phát hiện lên (tăng bất thường); một đoạn dùng nước giảm mạnh không bị cờ.
- Không có nhãn thật từ kỹ thuật: precision/recall trên cờ thật sẽ đo được từ `anomaly_flag.conclusion` (đúng / sai / không rõ) khi có vận hành.
