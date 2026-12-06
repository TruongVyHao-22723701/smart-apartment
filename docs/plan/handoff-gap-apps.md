# Bàn giao: gap-apps (06/12/2026)

## Trạng thái
- Bước 1–2 xong: `docs/plan/gap-apps-0612.md` (bảng G1–G20, kế hoạch PR §3). D-175 đã ghi.
- Bước 3 chưa bắt đầu. Nhánh `claude/gap-apps-73f4ec` (worktree `.claude/worktrees/gap-apps-73f4ec`), có `node_modules` riêng (npm ci, không junction).
- Docker chạy lại 06/12 ~06:45Z; DB chính 5433 và 5731 đang dùng, cần DB test thì dựng container riêng cổng khác (vd 5751), không `db:reset` DB chính.

## Đọc gì
- `docs/plan/gap-apps-0612.md` §2, §3 (đủ để làm, không cần đọc lại `research/orginal/`).
- Mẫu thông báo cá nhân: `apps/api/src/modules/ntf/user-notification.service.ts` (`notifyUser` theo `residencyId`),
  `ntf/residency-notices.ts` (RES phát qua `EventBus`, RES không import NTF), `qr/gate-scan.service.ts:225` (QR gọi `NotificationPort.notifyUser`).
- Điểm sửa G1: `res/vehicle/vehicle.service.ts` (`decide` 347, `reject` 399, `end` 266), `card.service.ts`;
  G2: `qr/move-request.service.ts` `approveIn` 226, `rejectIn` 333; G3: `amn/booking.service.ts` 320/363/486.
- Bảng hiện có: `move_request` (kind, planned_date, shift, gate_id, note), `vehicle` (vehicle_type, plate_no).

## Luật
- Văn bản thông báo không chứa PII người khác (D-022); link tới trang cư dân (`/vehicles`, `/access-passes`, `/amenities`).
- Đăng ký chung (router, menu `AppShell.tsx`, `app.module.ts`, `grants.ts`): chỉ thêm dòng cuối.
- Không đụng `ai/assistant`, model-eval (phiên khác). Phiên QA song song sửa trang hiện có.
- PR tiền (G4) và quyền mới (survey/parcel/oplog grants) → `opus-architect` review.

## Chặn commit (06/12)
Đã giải: dùng D-175 (quy tắc coordinator: số trống kế tiếp sau khi merge main).

## Phân vùng (coordinator 06/12)
Phiên flagship sở hữu `ai/triage/**`, `ai/forecast/**`, `ml/`, trang phản ánh/điều phối CSKH/BQL: không sửa. Thiếu gì về
phản ánh/sự cố thì ghi "→ flagship" trong cột Ghi chú của `gap-apps-0612.md`.

## Câu hỏi mở (đã báo coordinator)
G17, G16, G19: coordinator đã chuyển người dùng quyết (06/12); chưa làm cho tới khi có trả lời.
