# Bàn giao phiên B (06/12/2026): còn P0-4, P0-8, P1-3

Đọc: `docs/plan/handoff-gvhd-0612.md` (phần đầu + mục "Phiên B"), `docs/plan/audit-gvhd-0612.md` §3 dòng 1–4, 27, 29, §6 (4 dòng
đầu + dòng "Trợ lý hỏi đáp"), §7.2 I2. Không đọc cả tệp.

## Đã xong
- P0-3 lõi thông báo: PR TruongVyHao-22723701/smart-apartment#273 (nhánh `claude/gvhd-notify`, đã `sync:main`, chưa merge;
  coordinator merge). ROLE_TEST 9 vai trò Pass (ghi trong PR).
- API dùng: `NotificationPort.notifyUser(tx, {userId | residencyId, kind, title, body, link?, actorUserId?})`,
  `notifyRoles(tx, {roles, buildingId, ...})`; trang `/notifications`, chuông `NotificationBell`.
- Nhánh `claude/gvhd-b` = `claude/gvhd-notify` + tệp này. Sau khi #273 merge: `npm run sync:main`.

## Điều cần biết trước khi làm P0-4
- **`res` (tầng 2) KHÔNG được import `ntf` (tầng 2; `ntf → res` đã có)** (`scripts/deps/modules.cjs`). Thông báo cư trú phải đi
  qua `EventBus` (`platform/events/event-bus.ts`): `res` publish sự kiện (declaration merging `DomainEvents`), `ntf` subscribe
  trong `onModuleInit` như `push.service.ts` với `ResidencyEnded`. `tkt/pay/qr` (tầng 3) gọi thẳng `NotificationPort`.
- `residency.type` = `owner|tenant|cohabitant` (`ResidencyView`). Grants `apps/api/src/auth/policy/grants.ts`
  (`residency.create` CSKH+BQL, `residency.approve` BQL, `person.write` CSKH+BQL, `person.read_min` kế toán, `unit.read_own` cư dân).
  Tệp nguồn: `modules/res/people/{residency.service,person.service,people.dto,people.controller}.ts`,
  web `features/res/ResidencyPage.tsx`. Seed: `cudan.demo` là `owner` của `A-0101` (`db/seed/data.mjs` ~dòng 60–116).
- Mặc định đề xuất (chưa làm): chỉ người có quan hệ cư trú `owner` đang hiệu lực mới khai báo/sửa hộ của căn đó (P0-8, kiểm ở
  service); thành viên chỉ xem phần của mình. Ảnh CCCD dùng module `files` (kho riêng tư, `FileAccessRegistry` như `ntf.module.ts`).
  Chỉ thêm bảng/cột (D-171); số CCCD hiển thị che; dữ liệu tổng hợp (D-022).

## P1-3 trợ lý ngữ nghĩa
Chờ phiên C có lõi embedding trong `modules/ai` (`ai` tầng 5). Thay `ai/kb/retrieval.ts`; bộ thử ≥ 150 câu, so với cách cũ.

## Chạy local
- Cổng 3000 và 5173 đang có tiến trình khác dùng. Phiên B đã dùng DB riêng container `sa-gvhd-b-db` cổng 5601 (`.env` nằm ở
  worktree `gvhd-b-b4f66c`, chép sang rồi `npm ci`, `set -a; . ./.env`, `npm run db:reset`), API `PORT=3612`
  (`APP_ORIGINS=http://127.0.0.1:5183`), web `API_PROXY_TARGET=http://127.0.0.1:3612 node ../../node_modules/vite/bin/vite.js --port 5183`.
- `db:reset` in mật khẩu seed của từng vai trò; không `db:reset` DB chính (cổng 5433).
- `push.test.ts` có thể fail khi chạy chung với bộ `ntf` (dùng chung hàng đợi job); chạy riêng thì qua.
- Test `app.test.tsx` đếm GET: shell giờ có thêm GET `/me/notifications/unread-count`.
- `git switch` bị hook chặn khi còn thay đổi chưa commit: commit trước.
