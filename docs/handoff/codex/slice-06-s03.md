# Slice 06 — `S03`: xe và thẻ (RES / vehicle)

**Trạng thái:** DRAFT 05/11/2026, Claude tự viết theo D-118 (không cần duyệt từng lát). D-002 đã gỡ cho `T08-S03-1…2`.
Mục nào chạm ASK (quy tắc SRS chưa chắc, PII, gói, chi phí) dừng chờ người dùng. Mẫu: `slice-03-s02.md`.
**Căn cứ:** plan §6 `S03`, §7 `T08-S03-1…2`; FR-RES-11…15; BR-601…609; data-model §4.1, §6A; api §8.2 (xe/thẻ);
security §5.2 (`vehicle.*`, `card.*`), FR-AUTH-06; UF-H2, UF-R8, UF-G4.

## 1. Mục tiêu
Đăng ký xe (cư dân) → Chờ duyệt → duyệt/từ chối/ngừng (Hành chính, Trưởng/phó BQL); thẻ Cấp/Khóa/Mất ở mức bản ghi; Bảo vệ
tra cứu chỉ đọc (biển số + căn + trạng thái thẻ, không công nợ); `VehicleCountReader` cho `S06-2`; handler `ResidencyEnded`.

| Có | Không |
|---|---|
| Bảng `vehicle`, `card` (đúng DBML nhóm `vehicle`); 7 endpoint api §8.2 (xe/thẻ) | Tính phí xe (S06), thiết bị cổng (BR-604) |
| Cảnh báo biển trùng, giới hạn xe/căn (cảnh báo, không chặn) | Xe thuê bao ngoài phạm vi (EX-604) |

Endpoint: `GET /vehicles`, `POST /vehicles` (Idem), `POST /vehicles/{id}/approve` (Idem), `POST /vehicles/{id}/end` (Idem),
`GET /units/{id}/vehicle-counts`, `POST /cards` (Idem), `PATCH /cards/{id}`.

## 2. Mặc định (PROPOSAL, đổi nếu người dùng bác)
- Q1 Duyệt xe: một bước, `approval_request` vai `ADMIN_CSKH`; người có `vehicle.approve` (HC hoặc BQL) quyết được. Người lập ≠ người duyệt (cư dân lập nên đương nhiên).
- Q2 Từ chối: `POST /vehicles/{id}/approve` không có từ chối trong api §8.2; dùng `POST /vehicles/{id}/end` trên xe `pending` ⇒ `rejected` (lý do bắt buộc). Không thêm endpoint.
- Q3 Thẻ: DBML không có trạng thái "đã yêu cầu". `POST /cards` do HC/BQL (`card.issue`) cấp thẻ `issued` cho xe `active` hoặc thẻ cư dân của quan hệ `active`. Cư dân (`card.request`) gọi cùng endpoint ⇒ chỉ ghi audit `card.request` và trả 202 (không tạo bản ghi); xem mục 7.
- Q4 Báo mất: `PATCH /cards/{id}` `{action:'lock'|'lost'|'reissue'}`; `lost` ⇒ thẻ Mất; `reissue` tạo bản ghi mới `issued`, `replaces_card_id` = thẻ cũ (chỉ khi cũ `lost`/`locked`).
- Q5 Giới hạn xe/căn: khóa cấu hình mới `res.max_vehicles_per_unit` (`resident_rights`, int, seed 4 là giả định A-synthetic); thiếu giá trị ⇒ không cảnh báo giới hạn.
- Q6 Đếm xe tại ngày chốt: `valid_from <= cutoff AND (valid_to IS NULL OR valid_to >= cutoff) AND status IN (active, ended)` (DBML).
- Q7 `ResidencyEnded`: xe `active` ⇒ `ended` (`valid_to` = ngày kết thúc quan hệ); xe `pending` ⇒ `rejected` + hủy `approval_request`; thẻ `issued` ⇒ `expired`.

## 3. Tệp
| Đường dẫn | Chủ |
|---|---|
| `apps/api/src/modules/res/vehicle/**` (module con của RES, đi qua `index.ts`) | Claude |
| `db/migrations/*_res_vehicle.sql` (bảng, ràng buộc, khóa cấu hình) | Claude |
| `db/seed/**` (xe/thẻ tổng hợp, giá trị `res.max_vehicles_per_unit`) | Claude |
| `apps/web/src/features/vehicle/**` + route | Claude |
| `apps/api/test/res/vehicle.test.ts`, `tests/authz/fixtures/vehicle.json` (đã đủ cặp; chỉ bổ sung nếu thiếu) | Claude |

Không sửa `res/people`, `res/space`, `cfg`, `ntf`, `mtr`, `auth` ngoài việc đăng ký module trong `app.module.ts`.
Không gói mới.

## 4. Test bắt buộc
NT-D2 (đăng ký xe: có quan hệ hiệu lực; người hết quan hệ ⇒ từ chối EX-601; người lập không tự duyệt); NT-I3 (BV chỉ
tra cứu: không công nợ, không sửa, trường tối thiểu); NT-C7 phần xe/thẻ (chỉ thấy xe/thẻ căn mình); biển trùng chỉ cảnh báo;
đếm xe đúng tại ngày chốt (biên ngày: ngừng đúng ngày chốt, ngừng trước, bắt đầu sau); handler `ResidencyEnded`; idempotency;
thẻ mất → bản ghi cấp lại liên kết; `sa_app` không DELETE.

## 5. Lệnh kiểm
`npm run db:migrate && npm run db:types && npm run openapi && npm run api:client`, rồi `typecheck lint format:check build test test:authz deps:check`
và `scripts/check.ps1`.

## 6. PR
Một PR (T08-S03-1 và 2 nhỏ, cùng module); trước merge: rebase `origin/main`, đổi timestamp migration sau migration mới nhất.

## 7. Câu hỏi mở
- Q3: cư dân "yêu cầu thẻ" (UF-R8) chưa có trạng thái trong DBML nên yêu cầu chỉ để lại dấu audit. Nếu cần hàng chờ yêu cầu thẻ ⇒ CR DBML (ASK), không chặn S06.
