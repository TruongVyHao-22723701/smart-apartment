# Audit độc lập TASK-007 — 00. Tóm tắt và mức sẵn sàng

**Ngày:** 19/10/2026 · **Phạm vi:** các DRAFT TASK-007 (data-model, DBML, security-design, api-contract — PRELIMINARY, permission-matrix.json) đối chiếu SRS, UML, ADR §6, process-catalog · **Nhánh:** `claude/design-data-model` @ `cb70589`.
Chi tiết: [01-findings](01-findings.md) · [02-traceability](02-traceability.md) · [03-open-questions-and-remediation](03-open-questions-and-remediation.md).

## Kết luận

| Quyết định | Kết luận | Lý do ngắn |
|---|---|---|
| Hoàn thiện TASK-007 (sửa DRAFT, đi tiếp sequence #4, chuẩn bị Gate 3) | **CONDITIONAL GO** | Khung thiết kế vững; 4 finding P1 sửa được trong tài liệu mà không đổi kiến trúc, nhưng 3/4 cần câu trả lời của người dùng (AQ-01…AQ-03) |
| Bắt đầu implement | **NO-GO** | Còn P1 mở; Gate 3 chưa duyệt; phạm vi MVP chưa duyệt; chưa chạy PoC nào (migration SQL-first + EXCLUDE + GRANT, Policy tự lắp) |

## Mục chặn (phải xong trước khi gọi TASK-007 là hoàn thiện)
1. **AF-001** — sửa chỉ số sau phát hành và khoản nước bổ sung không có đường xử lý; chuỗi đồng hồ không đính chính được.
2. **AF-002** — biểu phí/bậc nước có hiệu lực trước khi được duyệt.
3. **AF-003** — thay thế thông báo phí do một người BQL thực hiện, bỏ qua lập ≠ duyệt và bước BQT; xung đột chỉ mục duy nhất; race với ghi thu.
4. **AF-004** — Bảo vệ, Kỹ thuật, BQL không mở được sự cố khẩn (FR-EMG-01, P-07).
5. Câu trả lời AQ-01…AQ-05 (03 §1) và change request gộp cho SRS §3.

## Đã kiểm là vững (không làm lại)
- Sổ cái chỉ-thêm + bút toán đảo, quy ước dấu và bất biến đối chiếu cho thu/phân bổ/Dư có hai bước (data-model §5.2–5.4) — đúng với ví dụ số, trừ ca AF-009.
- Tách phát lại kỹ thuật (`Idempotency-Key`) khỏi trùng nghiệp vụ (cảnh báo + xác nhận) — khớp FR-PAY-06, không lặp lỗi RV-01 cũ.
- QR hai bước kiểm tra → quyết định, trừ lượt bằng UPDATE có điều kiện; chống chồng slot bằng EXCLUDE theo `slot_exclusive` và chế độ sức chứa bằng `amenity_slot_load`.
- Kill Switch chỉ chặn `ai.run.*`, không chặn `ai.control.*`; External LLM mặc định L0; không đưa Redis/Kafka/K8s/MQTT; mục chưa duyệt (MFA, Web Push, LLM, RPO/RTO) chỉ là điểm mở rộng.
- Truy vết mã: 141/141 FR có mặt ở ma trận data-model, 139/141 ở endpoint (2 còn lại là quy tắc Policy); 66 bảng/116 quan hệ/165 endpoint/109 action khớp tự khai.

## Số lượng finding
P0: 0 · **P1: 4** · P2: 15 · P3: 10 — tổng 29 (DEFECT 20, RISK 9; AF-029 thêm sau phản hồi AQ-05). PRELIMINARY (chỉ dựa api-contract, toàn phần hoặc một phần): AF-003, AF-004, AF-008, AF-014, AF-021, AF-022, AF-023, AF-026, AF-027.

## Rủi ro hàng đầu
1. **Luồng tiền khi dữ liệu đo thay đổi sau phát hành** (AF-001, AF-005): đây là kịch bản demo tự nhiên (DEMO-06) và dễ bị hội đồng hỏi; thiết kế hiện tại tính trùng hoặc chặn kỳ sau.
2. **Kiểm soát nội bộ trên tiền bị đi vòng** (AF-002, AF-003, AF-015): giá chưa duyệt, thay thông báo một người, cư trú tự tạo tự duyệt — mâu thuẫn trực tiếp nguyên tắc "lập ≠ duyệt" mà luận văn dùng làm điểm mạnh.
3. **Quyền theo thực tế vận hành ca trực** (AF-004, AF-012, AF-011): người có mặt lúc sự cố/ca đêm không có quyền; "đúng ca" và cảnh báo nhân viên chưa có dữ liệu.
4. **Ranh giới module so với giao dịch xuyên module** (AF-017): nếu không chốt mẫu trước khi code, sẽ phải sửa cấu trúc lúc implement.
5. **Quy tắc nghiệp vụ chưa kiểm chứng** (AF-018): nợ gắn căn + phân bổ nợ cũ nhất trước — chỉ có mặc định làm việc D-026, không có nguồn tầng 1/2.

## Bước tiếp quan trọng nhất
Người dùng trả lời **AQ-01…AQ-05** (03 §1), rồi tác giả DRAFT sửa AF-001…AF-004 trong data-model/DBML/security/api trước khi Codex re-check và trước sequence #4.
