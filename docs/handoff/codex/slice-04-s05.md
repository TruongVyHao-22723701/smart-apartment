# Slice 04 — `S05`: chỉ số nước, thay đồng hồ, kiểm lần hai, khóa kỳ

**Trạng thái:** DRAFT 05/11/2026, Claude tự viết theo D-118 (không cần duyệt từng lát). D-002 đã gỡ cho `T08-S05-1…2` (D-118).
Mặc định ở mục 8 là PROPOSAL; mục nào chạm ASK (SRS chưa rõ, PII, gói, chi phí) vẫn dừng chờ người dùng.
**Căn cứ:** `implementation-plan-v0.1.md` §6 khối `S05`, §7 `T08-S05-1…2`; SRS FR-MTR-01…08; api-contract §8.4, §9.5;
DBML nhóm `metering`; mẫu `slice-03-s02.md`. Người đọc: agent implement và người review.

## 1. Mục tiêu lát

Kỹ thuật nhập chỉ số nước kèm ảnh trên mobile; chặn số giảm; thay đồng hồ có duyệt; kiểm lần hai; đồng hồ tổng; căn không có
chỉ số thành "Thiếu chỉ số" (không bằng 0); khóa chỉ số kỳ; chỉ số giữa kỳ khi chuyển nhà. FEE (S06) chỉ đọc tiêu thụ qua
**cổng đọc** `ConsumptionReader`, không đọc bảng MTR. SC-103; DEMO-01 bước 2–3.

| Có trong `S05` | Không có (lát khác) |
|---|---|
| Yêu cầu FR-MTR-01…08; 4 bảng `billing_period`, `meter`, `meter_reading`, `meter_replacement`; `ConsumptionReader` | `meter_reading_correction` và FR-MTR-09 (S08-4); `reconciliation`/`close` của kỳ (S08); OCR (S19); `POST /meter-changes` (đề nghị tạo/sửa đồng hồ qua `asset_change`, AF-021: chờ chủ bảng `asset_change`, đồng hồ nền nạp bằng seed) |

Endpoint (api §8.4, 13): `GET|POST /billing-periods`, `POST /billing-periods/{id}/lock-readings`, `…/lock-readings/approve`,
`GET /meters`, `GET|POST /meter-readings`, `POST /meter-readings/{id}/verify`, `GET|POST /meter-replacements`,
`POST /meter-replacements/{id}/approve`. Màn hình: UF-Y3 (KY-05 nhập chỉ số, mobile), UF-B4 (duyệt khóa kỳ), UF-B8 (duyệt thay đồng hồ), UF-Q2 (QT-03 mở kỳ).

## 2. Tài liệu đã đọc

SRS FR-MTR-01…09, FR-FEE-09; DBML nhóm `metering` + enum; api-contract §8.4, §9.5; `permission-matrix.json` (action `meter_*`,
`billing_period.*`); mã mẫu `modules/cfg/**`, `modules/res/people/residency.service.ts` (mẫu duyệt), `platform/approval`, `files/file.service.ts` (`FileAttachPort`).

## 3. Quy ước

| Đường dẫn | Nội dung |
|---|---|
| `apps/api/src/modules/mtr/**` | module MTR (L3): service, controller, DTO, `ConsumptionReader` công khai qua `index.ts` |
| `db/migrations/*_mtr_*.sql` | enum + 4 bảng + trigger khóa kỳ |
| `db/seed/**` | đồng hồ nền (1 đồng hồ căn/căn, 1 đồng hồ tổng/tòa) |
| `apps/web/src/features/meter/**` | màn hình |
| `tests/authz/fixtures/**` | đã đủ cặp action (không đổi nếu không thiếu) |

MTR chỉ phụ thuộc `platform`, `auth`, `files`, `cfg` (qua `index.ts`). Thời gian từ `Clock`. Không SQL chéo bảng ngoài MTR.

## 4. Gói mới

Không có.

## 5. Ranh giới PR

Một PR cho cả hai task (API + màn hình): lát nhỏ, nằm trên đường găng S05→S06→S07→S08.

## 6. Từng task

### T08-S05-1 — đồng hồ, kỳ, nhập chỉ số, kiểm lần hai
Migration; mở kỳ theo `billing.cutoff_day` (kỳ liên tiếp, không hở); `POST /meter-readings` (ảnh qua `FileAttachPort`, purpose `meter_photo`,
`PHOTO_REQUIRED`, `READING_DECREASE`, `PERIOD_LOCKED`, ngoài khoảng kỳ ⇒ 422, trùng điểm chốt ⇒ 409); phạm vi tòa theo đối tượng đồng hồ (NT-B3);
`verify` người ghi ≠ người kiểm khi tách quyền bật (`ApprovalSettingsPort`).
### T08-S05-2 — thay đồng hồ, khóa kỳ, cổng đọc
`meter_replacement` qua `ApprovalPort` (`meter_replacement`, `BQL_HEAD`); số giảm hợp lệ chỉ khi có thay đồng hồ đã duyệt; khóa kỳ qua `reading_lock`;
khi duyệt khóa: các căn thiếu điểm chốt nhận bản ghi `missing`, mọi bản ghi sang `locked` (trigger chặn sửa sau đó); `ConsumptionReader`.

## 7. Nghiệm thu và lệnh

Số giảm bị chặn trừ khi thay đồng hồ đã duyệt; UNIQUE điểm chốt và `(meter, measured_on)`; ảnh bắt buộc; người ghi ≠ người kiểm;
thiếu chỉ số ≠ 0; kỳ khóa không sửa/ghi; chỉ số giữa kỳ chia kỳ làm hai đoạn; NT-A cho action `meter_*`, `billing_period.lock_*`; NT-B3.
Lệnh: `npm run typecheck lint format:check build test test:authz deps:check`, `db:types`, `openapi`, `api:client`, `scripts/check.ps1`.

## 8. Mặc định an toàn (PROPOSAL)

| # | Câu hỏi | Mặc định |
|---|---|---|
| Q1 | Số giảm "có lý do" (SRS EX-201) | Chỉ thay đồng hồ đã duyệt mở ngoại lệ; không có lối "lý do tự do" (ngặt hơn SRS, an toàn) |
| Q2 | Số đọc | `value_m3_x1000` số nguyên (m³ × 1000) |
| Q3 | Yêu cầu khóa khi còn bản ghi chưa kiểm | Cho phép; BQL thấy số bản ghi chưa kiểm khi duyệt (không có BR bắt buộc kiểm trước khóa) |
| Q4 | Chuyển nhà giữa kỳ cần quan hệ cư trú kết thúc | Không ràng buộc ở S05 (S01 không có cổng đọc ngược); ghi nhận tại ngày chuyển |
| Q5 | Từ chối yêu cầu khóa | Không có endpoint riêng trong api §8.4; yêu cầu mới sau khi BQL không duyệt dùng `cancelPending` khi nộp lại |
| Q7 | Khóa chỉ số theo kỳ hay kỳ × tòa | Theo kỳ toàn dự án (cột khóa nằm trên `billing_period`); đề nghị/duyệt chỉ cần vai có action, không gắn tòa (PROPOSAL, nêu trong PR) |
| Q6 | Kỳ đầu tiên | `kind=first`, `period_start` = ngày chốt − 1 tháng + 1 ngày |

## 9. Checkpoint

- **Xong:** brief DRAFT S05. **Quyết định:** không ghi decision-log (nằm trong D-063/D-064/D-118). **Mở:** Q1, Q3. **Tiếp:** triển khai.
