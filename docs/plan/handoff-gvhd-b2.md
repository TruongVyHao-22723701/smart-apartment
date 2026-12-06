# Bàn giao phiên B lần 2 (06/12/2026): backend P0-4/P0-8 xong, còn giao diện, E2E, review, P1-3

Nhánh `origin/claude/gvhd-b`. Đọc: tệp này; `docs/plan/handoff-gvhd-b.md` mục "Chạy local" và "P1-3". Không đọc cả audit.
PR của nhánh CHƯA mở (chờ giao diện + ROLE_TEST). PR #273 (lõi thông báo) nằm sẵn trong nhánh.

## Đã xong (commit `feat(res): let owners declare their household` + test)
- Migration `20261206013705_res_household_request.sql`: cột `person.birth_date/gender/national_id/hometown`, bảng
  `household_request`, `household_request_member`.
- API (`modules/res/household/`): `GET /me/household-units` (rỗng = không phải chủ hộ), `GET /household-requests[?status]`,
  `GET /household-requests/{id}`, `POST /household-requests` (`{unit_id, members[]}`), `POST …/{id}/verify|approve|reject{reason}`.
  Trạng thái `submitted → verified → approved | rejected`. CSKH trả lại ở `submitted`, BQL từ chối ở `verified`.
  Không phải chủ hộ → 403 `NOT_UNIT_OWNER`. Trùng CCCD khác tên/ngày sinh → 409 `NATIONAL_ID_MISMATCH`.
- Ảnh CCCD: `POST /files` `purpose=identity_document` (không gửi `building_id`); đọc `GET /files/{id}` chỉ CSKH/BQL của tòa,
  ghi audit. Người từ 14 tuổi bắt buộc 2 ảnh; tạm trú bắt buộc `valid_to`.
- `PersonDto`/Create/Update có thêm `birth_date, gender, national_id (ghi) / national_id_masked (đọc), hometown`.
- Quyền mới `household_request.*` (6 action) trong `permission-matrix.json`, `grants.ts`, fixture `res.json`.
- Thông báo: `ntf/residency-notices.ts` nghe `ResidencyRequested/ResidencyDecided/HouseholdRequestChanged`.
  Link đã phát: `/household` (cư dân), `/households` (CSKH/BQL), `/res`.
- Đã chạy: typecheck, lint, deps:check, format, `test:authz` 58/58, `test/res/household` + `people` + `files` + `roles` 53/53.
  CHƯA chạy: toàn bộ bộ test, test web, `sync:main`, E2E trên trình duyệt.

## Còn lại (theo thứ tự)
1. Web: trang cư dân `/household` (biểu mẫu cả hộ + tải ảnh; ẩn biểu mẫu khi `/me/household-units` rỗng; danh sách hồ sơ,
   trạng thái, lý do; thành viên chỉ thấy dòng của mình); trang `/households` (hàng chờ, xem ảnh, CSKH kiểm/trả lại, BQL
   duyệt/từ chối); trường hồ sơ mới ở form cá nhân `features/res/ResidencyPage.tsx`. Chỉ THÊM dòng vào `AppShell.tsx`,
   `App.tsx`. Đọc `apps/web/src/ui/README.md`.
2. E2E mọi vai (chủ hộ, thành viên, CSKH, BQL, kế toán, bảo vệ, kỹ thuật, BQT, QTHT) trên DB riêng, bảng ROLE_TEST vào PR.
3. Review `opus-architect` bắt buộc (D-137: đổi Policy/PII/tệp): `grants.ts`, `pii.ts`, `household.service.ts` (`apply`,
   `upsertPerson`, `list/get`), `household.module.ts`.
4. `npm run sync:main -- --push`, mở PR vào `main` (không merge). "Constraint delta": 6 quyền mới, không thêm gói.
5. P1-3 khi phiên C có lõi embedding.

## Khoảng trống đã biết (ghi vào PR hoặc sửa)
- Duyệt hồ sơ tạo/sửa `person` chưa ghi audit `person.create/update` (chỉ audit `residency.create` và `household_request.*`): nên sửa.
- Thành viên mới không được cấp tài khoản (QTHT làm tay). CSKH không sửa hộ hồ sơ, chỉ trả lại kèm lý do.
- DBML/từ điển dữ liệu chưa cập nhật bảng mới. Seed chưa có hồ sơ mẫu.

## Từ phiên C (ghi chú chung, cần B hoặc coordinator)
PR thanh toán còn Medium 2 mở: hộ chuyển đến sau đọc được báo chuyển khoản của hộ cũ. C đề xuất thêm một method vào
`modules/res/space/residency-history.reader.ts` (ngày bắt đầu cư trú hiệu lực của người gọi trên căn). Chưa làm ở đây.

## Chạy local
`.env` đã chép vào worktree `frosty-ramanujan-aba8df` (DB `sa-gvhd-b-db` cổng 5601, đã `db:reset` với migration mới).
Mô hình đề xuất: Sonnet, effort medium.
