# Bàn giao: gap-apps (06/12/2026)

## Trạng thái (06/12, bàn giao sang account khác)
- Đã merge: #292 (G1–G3), #293 (G4), #297 (G5/G6), #298 (G11), #299 (G12) (theo coordinator).
- PR mở:
  - #302 G10 (nhánh `claude/gap-contacts`): CI xanh nhưng conflict với main (#301, #303). Chạy `npm run sync:main -- --push` ở nhánh này; conflict hand-written ở `apps/web/src/App.tsx` và `apps/web/src/app/AppShell.tsx` là dòng chỉ-thêm: giữ cả hai bên (import + route + menu), `git add`, rồi `--continue`.
  - #305 G8 bưu phẩm (nhánh `claude/gap-parcel`): mở, CI chưa kiểm. Có grants + PII (tên người nhận): cần `opus-architect` review.
- Chưa làm: G9 sổ trực ca (`claude/gap-oplog`), G7 khảo sát ý kiến (`claude/gap-survey`). P2 G13–G15 chưa làm.
- BỎ (D-175): G16, G17, G19.
- Phiên `gap-apps-d` (G9/G7) đã bị dừng, chưa có mã.
- Công thức và script: `side-session-notes/.../gap-apps-c-handoff.md` + `addgrants.py` (thư mục ghi chú chung của coordinator). Mẫu: #305 (`qr/parcel.*`, `test/qr/parcel.test.ts`, `tests/authz/fixtures/parcel.json`).
- Lưu ý merge: `tests/authz/harness/grants.drift.test.ts` đếm cứng action/cặp (G8: 161/241/1449); PR có quyền mới đụng cùng dòng, cộng lại sau merge.
- DB: worktree `gap-apps-c-8448ff` có .env cổng 5771 (container `gapc-db-1`, đang chạy); sau khi đổi nhánh có migration khác dùng `npm run db:reset`.

## Cách làm (bài học phiên này)
- Hook chặn `git switch` trong worktree: mỗi PR dùng `git worktree add -b claude/<tên> ../<tên> origin/main`, rồi `cp -r` `node_modules` (gốc, apps/api, apps/web) từ worktree khác (nhanh hơn `npm ci`; `npm ci` chạy hai lần song song gây EBUSY).
- DB riêng cổng 5751: `COMPOSE_PROJECT_NAME=gapapps docker compose up -d db` ở worktree gap-apps (đã chạy), `.env` copy sang worktree mới. `sync:main` cần DB này (nó chạy `db:reset`).
- Test API cục lộ: `npx vitest run <file> --hookTimeout=120000`, chạy từng tệp (hai tệp song song dễ DB_TIMEOUT). CI `checks` có lúc DB_TIMEOUT: chạy lại `gh run rerun --failed`.
- Thông báo cư dân: RES phát `EventBus`, các module khác gọi `NotificationPort.notifyUser({residencyId})`; PAY thông báo căn dùng `announce(noticeScope.unit)` sau SAVEPOINT.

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
