# T08-S01-2 — ghi chú tác giả (tệp tạm cho mô tả PR)

## Đã làm
- Migration `db/migrations/20261031140000_res_person_residency.sql`: `person`, `residency` đúng DBML; enum PG `residency_type`/`residency_status`
  (DBML có Enum); CHECK `valid_to >= valid_from`; FK tổng hợp `(unit_id, building_id)` (thêm `UNIQUE (id, building_id)` trên `unit`);
  `EXCLUDE` chủ chồng (23P01); 3 chỉ mục theo DBML; FK `user_account.person_id`; `sa_app` chỉ SELECT/INSERT/UPDATE.
- Module `modules/res/people/**`: `POST/GET /persons`, `GET/PATCH /persons/{id}`, `GET/POST /residencies`, `approve`, `reject`, `PATCH tenancy-note`.
  Duyệt qua `ApprovalPort` (subject `residency`, một bước `BQL_HEAD`). Không làm `end` (S01-3), `/me/history` (S01-4).
- `PgResidencyReader` (cùng module) thay `NoResidencyReader`: `AuthModule.forRoot(config, { residencyReader })`, `AppModule` truyền lớp vào
  (auth không import res). Hợp đồng `ResidencyReader` không đổi.
- Seed: 13 cá nhân tổng hợp (10 tài khoản + 3 DS-2), quan hệ `active` (cư dân chủ A-0101; A-0102 chủ + người thuê; một người chủ A-0103 và B-0103).
- Test mới `apps/api/test/res/people.test.ts` (15 ca), helper `apps/api/test/fixtures/person.ts`; sửa 5 test cũ (random `person_id` vỡ FK) và
  `space.test.ts` dùng reader thật (bỏ override InMemory).

## Quyết định / PROPOSAL (chưa duyệt)
1. Maker-checker quan hệ cư trú luôn bật ở 3 lớp: service (`SeparationOfDutiesError`), `ApprovalService`, `CHECK approved_by <> created_by` trong DB (Q5).
2. Phạm vi người (`person` không có `building_id`): nhân viên theo tòa thấy người **chưa có quan hệ nào** hoặc có quan hệ trong tòa của mình; còn lại 404.
   Hệ quả: HC tòa A không gắn được người chỉ ở tòa B (BQL toàn dự án làm được).
3. Đồng sở hữu: ghi chú phải có ở **cả hai** bên (kiểm ở service theo data-model §4); chủ hiện tại không có ghi chú + chủ mới có ghi chú ⇒ 409.
4. `GET /persons/{id}` dùng `person.read` (api ghi `person.write`; cùng vai trò). Kế toán chỉ `person.read_min` (id + tên); Thủ quỹ/Bảo vệ 403.
5. Idempotency của person/residency chỉ lưu `{id}` (không lưu PII/ghi chú trong `idempotency_key`); replay đọc lại bản ghi.
6. Audit không chứa PII: person dùng tham số `pii` (`{changed:true}`); residency chỉ ghi `has_co_ownership_note`, `has_note`, `noted_on`.
7. Cư dân `GET /residencies` chỉ thấy quan hệ **của chính mình** trên căn đang hiệu lực, và chỉ các trường cơ bản (ghi chú/lý do/người duyệt = null).
8. `tenancy-note` chỉ khi quan hệ `pending`/`active`; ngày + người nằm ở audit (`residency.tenancy_note`, `noted_on`), không thêm cột.
9. Lý do từ chối được kiểm trước (422 `REASON_REQUIRED`), kể cả khi người gọi là người lập.

## Không làm được / để sau
- `retro_end_reason`, `replaces_residency_id` chưa có đường ghi (S01-3). `approval_request` chờ bị hủy khi kết thúc: S01-3.
- Chưa có cách bổ sung ghi chú đồng sở hữu cho chủ hiện hữu (hiện phải kết thúc rồi tạo lại).
- Không giới hạn cột UPDATE của `residency` ở mức DB (chỉ service); không thêm trigger bất biến.
- DB dev dùng chung cổng 5433: trong lúc làm thấy 2 căn `Test.*` trong seed project (do test của PR khác); đã `db:reset` lại trước lần kiểm cuối.

## Câu hỏi mở
- Chấp nhận phạm vi người theo tòa (mục 2) hay coi `person` hoàn toàn cấp dự án cho HC/BQL?
- Có cần endpoint sửa ghi chú đồng sở hữu của quan hệ đã có?
- Opus review (Q6): nên xem `auth.module.ts` và `pg-residency.reader.ts`.
