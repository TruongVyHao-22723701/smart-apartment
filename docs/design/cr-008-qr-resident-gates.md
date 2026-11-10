# CR-008 — QR: cư dân đọc danh sách cổng của tòa mình (D-130)

**Trạng thái:** theo D-130 (người dùng, 10/11/2026): cư dân được chọn cổng khi tạo QR khách/shipper và gửi yêu cầu chuyển đồ/thi công. Áp vào permission-matrix, api-contract §8.9, security-design §5.2, fr-design-matrix.
**Đánh số:** CR-006 (PAY), CR-007 (AMN); `grep CR-008` = 0 kết quả trước khi tạo.
**Gốc:** `docs/plan/handoff-s14.md` Q2 (api §8.9 `GET /gates` chỉ cho bảo vệ/BQL).

## 1. Vấn đề
| Nguồn | Nội dung | Nhãn |
|---|---|---|
| api-contract §8.9 | `GET /gates` chỉ cho `gate.scan`, `gate.request_change`, `gate.approve_change` (bảo vệ, BQL) | FACT |
| SRS FR-QR-04 | cư dân tạo QR có "cổng" | APPROVED |
| D-130 | cư dân chọn cổng; không chọn = mọi cổng của tòa | APPROVED (người dùng) |

## 2. Thay đổi
| # | Thay đổi | Chi tiết |
|---|---|---|
| C1 | Action mới `gate.list_own` | Cấp cho **RES** (cư dân), phạm vi **unit**: đọc cổng đang hoạt động của tòa chứa căn mà mình có quan hệ cư trú. Không cấp cho vai khác. Ma trận 148 action, 219 cặp được cấp, 1332 cặp tổng (trước đó 147/218/1323). |
| C2 | `GET /gates?unit_id=` | Bắt buộc `unit_id`; căn không thuộc người gọi ⇒ 404 (không lộ tồn tại); vai không có action ⇒ 403. Chỉ trả `id, building_id, code, name` của cổng `active`. Chỉ đọc, không đổi danh mục cổng. |
| C3 | Không đổi | `gate.scan`, `gate.request_change`, `gate.approve_change`, danh mục cổng (seed, AF-026), quyền bảo vệ/BQL; phần đọc cho bảo vệ/BQL của `GET /gates` vẫn thuộc S14-3. |

## 3. Tác động
- Mã: `modules/qr` (`GateController`, `GateService`), `auth/policy/grants.ts` (sinh lại), FE tạo QR/yêu cầu có ô chọn cổng.
- Test: `tests/authz/fixtures/qr.json` thêm 10 ca `gate.list_own` (NT-A giữ đạt), `grants.drift.test.ts` cập nhật số; `apps/api/test/qr/move-request.test.ts`.
- Rủi ro: lộ danh mục cổng (tên cổng, không phải bí mật) cho cư dân; đã chặn theo tòa của căn.

**Bổ sung S14-2 (không phải CR, ghi để rà):** `move_request` dùng action sẵn có (`move_request.create/approve/read`). Cư dân xem yêu cầu của căn mình bằng phạm vi của `move_request.create` (ma trận không có `move_request.read_own`); bảo vệ (`move_request.read`) chỉ thấy yêu cầu đã duyệt trong ngày. Mã QR chuyển đồ suy từ HMAC(`AUTH_HASH_KEY`, id yêu cầu) để cư dân xem lại khi còn hiệu lực; DB chỉ lưu SHA-256. Đổi khóa ⇒ QR chuyển đồ đang có không quét được (thu hồi và duyệt lại).

**Checkpoint:** done = CR + mã + test; open = nhãn "PROPOSAL" cho ca/giờ ca (7–12–18) và số lượt 20 (cấu hình `qr.*`); next = coordinator duyệt PR.
