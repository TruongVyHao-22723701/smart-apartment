# Change request CR-002 — Work order: trạng thái hủy/tạm hoãn và điều kiện QR thiết bị — v0.1

**Trạng thái:** DRAFT 30/10/2026. **Chưa áp dụng** vào SRS, SD-08 hay ma trận quyền; chờ người dùng nói rõ "APPROVED CR-002". Hướng đã chọn: D-081 (AQ-10). Phần thiết kế (DBML `wo_status` thêm `on_hold`, `cancelled`) đã có ở TASK-007 với nhãn "CHỜ CR-002" (data-model §15B).
**Nguồn:** audit `docs/audit/01-findings.md` AF-016; `docs/models/state-diagrams-v0.1.md` SD-08; `docs/design/gate3-closure-v0.1.md` §2, §5A.
**Nhãn:** USER DECISION = người dùng đã chọn hướng; PROPOSAL = câu chữ đề xuất; OPEN = chưa quyết.

## 1. Vấn đề (FACT từ audit)
1. SD-08 không có trạng thái hủy: khi ticket bị hủy hoặc giao lại lúc work order (WO) đang làm, WO cũ không dừng được và mồ côi.
2. SD-08 và FR-QR-02 bắt quét QR thiết bị để chuyển WO "Đã giao → Đang làm", kể cả WO sửa chữa trong căn hộ nơi không có thiết bị chung để quét.

## 2. Thay đổi đề xuất (USER DECISION hướng, câu chữ PROPOSAL)
| Mục | Hiện tại | Đề xuất |
|---|---|---|
| CR2-01 Trạng thái | SD-08: Đã tạo, Đã giao, Đang làm, Đã nộp, Đã xác nhận, Tạm hoãn (chỉ từ Đã giao) | Thêm **Đã hủy** (kèm lý do bắt buộc) và `on_hold` ở mọi trạng thái chưa nộp (Tạm hoãn không chỉ từ Đã giao); từ Đã tạo, Đã giao, Đang làm, Tạm hoãn có thể → Đã hủy; Đã nộp và Đã xác nhận không hủy được |
| CR2-02 Giao lại/hủy ticket | không quy định | Hủy hoặc giao lại ticket tự động hủy WO đang mở của ticket đó (lý do ghi nhật ký); WO đã nộp thì giữ nguyên, BQL xử lý tay |
| CR2-03 QR thiết bị | QR đúng người, thiết bị, ca bắt buộc cho mọi WO | Chỉ bắt buộc với WO **bảo trì có thiết bị** (có `asset_id`); WO sửa chữa theo ticket trong căn hộ không cần QR (đúng người, đúng ca vẫn kiểm bằng phiên) |
| CR2-04 "Đúng ca" | chưa định nghĩa | Cửa sổ giờ trong cấu hình `shift.<mã>` (D-081, AQ-09); không lịch trực theo người |

## 3. Phần SRS/mô hình bị ảnh hưởng (khi áp dụng)
SRS: FR-TKT-03, FR-MNT-03, FR-QR-02 (câu chữ và Acceptance Criteria). Mô hình: SD-08 (PlantUML + SVG), bảng chuyển trạng thái, process-catalog ST-08, activity/use-case liên quan nếu có. Thiết kế: DBML `wo_status`, data-model §15B, security-design ca kiểm QR thiết bị. Không thêm FR mới; không đổi đợt. Hệ quả cho người dùng cuối: kỹ thuật viên sửa trong căn hộ không phải quét QR nhưng vẫn phải nộp kết quả có ảnh.

## 4. Rủi ro và Open Questions (kèm mặc định)
| # | Câu hỏi | Mặc định |
|---|---|---|
| CR2-Q1 | WO sửa chữa trong căn hộ có thể mở khi chủ hộ vắng không? | Có; BQL giao, quyền vào căn nằm ngoài hệ thống |
| CR2-Q2 | WO đã nộp khi ticket bị hủy | Giữ; BQL quyết định tay |
| CR2-Q3 | Lý do hủy: danh mục hay văn bản tự do | Văn bản tự do bắt buộc (PROPOSAL) |

## 5. Checkpoint
- **Done:** mô tả vấn đề, thay đổi đề xuất, phạm vi ảnh hưởng.
- **Decisions:** hướng AQ-10 theo D-081; chưa APPROVED CR-002.
- **Open:** CR2-Q1…Q3; câu chữ FR/AC và vẽ lại SD-08 chỉ khi được duyệt.
- **Next:** người dùng duyệt hoặc sửa CR-002; sau đó áp dụng vào SRS/SD-08 và ghi `declog.py`.
