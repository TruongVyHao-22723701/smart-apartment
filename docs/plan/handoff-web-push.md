# Bàn giao: Web Push tối thiểu (D-135, kênh ngoài của FR-NTF-05)

Nhánh `claude/agitated-shannon-294cde`. Không merge; mở PR cho coordinator (`local_3663ec27-3738-427e-babd-f39d5caa536c`).
Quy tắc: D-137 (không chạy cả bộ test cục bộ), D-138 (`npm run sync:main -- --push`), tự code-review medium.
Báo cáo cuối ≤ 400 ký tự, mở đầu bằng link PR.

## Đã xong (API)
- Gói `web-push` 3.6.7 + `@types/web-push` 3.6.4 (apps/api), `npm audit`: 0 High/Critical (11 moderate có sẵn, dev).
  Bỏ 4.0.0: mới ra 11/2026, ESM, chưa có type.
- Migration `db/migrations/20261201090517_ntf_web_push.sql`; DBML thêm `push_subscription`, `push_message`, `announcement.push_topic`.
- `modules/ntf/push.{sender,service,channel,controller,dto}.ts`; nối vào module, port (`pushTicketUpdate`, `pushTopic`).
- `ticket.service.ts` (move + đóng theo ticket gốc), `reminder.service.ts` (`pushTopic: 'debt'`), `res/people/audience.ts`.
- `.env.example`, `compose.yaml`, `ops/deploy/compose.app.yaml`.

## Đã kiểm (01/12, sau API)
- Đã regenerate `db:types`, `openapi`, `api:client`; `typecheck`, `lint`, `deps:check`, `format:check` PASS.
- Chưa chạy: test, `test:authz`, `build`. `scripts/check.ps1` chạy qua hook commit (PASS).
- DB dev: container `sa-webpush-db` (cổng 5461). `.env` nằm ở worktree cũ
  `E:/SmartApartment/.claude/worktrees/agitated-shannon-294cde/.env` (chép sang worktree mới; test API: `set -a; . ../../.env` trong `apps/api`).

## Còn lại
1. Web: nút bật/tắt trong `apps/web/src/features/ntf/ResidentInboxPage.tsx` (test mẫu `NtfPages.test.tsx` mock `createSessionApi`,
   nhớ mock thêm `/me/push`); client đã sinh: `GET /me/push`, `POST /me/push-subscriptions` (+ `/check`, `/remove`);
   tắt đăng ký thiết bị trước khi đăng xuất (`features/auth/session.tsx` `logout`, ~dòng 88); `pwa/worker.js` thêm `push`
   (payload JSON `{title, body, url, tag}`, url cùng origin bắt đầu bằng `/`) + `notificationclick` (focus cửa sổ cùng path,
   không thì `openWindow`; không `navigate` tab đang mở); test trong `pwa/worker.test.ts`. SW chỉ đăng ký ở bản build
   (`pwa/register.ts`), nên dùng `getRegistration()` thay vì chờ `ready` khi dev; iPhone cần cài PWA.
   Sửa câu "Web Push chưa được duyệt" trong `pwa/README.md`.
2. `ops/deploy/README.md` mục 5 (~dòng 29-35): biến `WEB_PUSH_ENABLED`, `VAPID_*` (tạo `npx web-push generate-vapid-keys`).
3. Test `apps/api/test/ntf/push.test.ts` (`vi.mock('web-push')`; mẫu dựng app `test/ntf/ntf.test.ts` dòng 1-260, đặt env
   `WEB_PUSH_ENABLED`/`VAPID_*` bằng khóa sinh trong test trước khi compile): gửi, lỗi → failed + thử lại, 410 xóa đăng ký,
   cờ tắt, `ResidencyEnded` thu hồi, endpoint lạ 400, payload không PII/số tiền. Chỉ chạy đúng tệp mới (D-137).
4. Tự `code-review` medium; một dòng đầu `state-history.md` §1, sửa STATE (bỏ dòng bàn giao); `session-retro`;
   `npm run sync:main -- --push`; mở PR đủ template; `bind_pr`; đọc CI `checks`. Xóa tệp handoff này trong PR.

## Quyết định / ghi chú cho PR
- "Cờ thông báo" = `WEB_PUSH_ENABLED` (mặc định tắt) + khóa VAPID; cộng với opt-in từng thiết bị.
- Phí = kind `fee`; nhắc nợ = `push_topic='debt'`; khẩn = kind `urgent`. Không đẩy `adjustment`/`correction`.
- Không đổi policy/grants (route `@SessionOnly`, service kiểm quan hệ cư trú), nên không cần review opus theo D-137.
- 4 route mới chưa có trong api-contract §8 (drift chỉ báo cáo). AGENTS.md: Web Push không còn trong "Still NOT approved".
- Follow-up: tài khoản bị khóa/vô hiệu vẫn nhận câu chung chung nếu còn cư trú; hết phiên không tự hủy đăng ký.
- `AGENTS.md`/compose: đã chuyển biến; khóa thật chỉ trên VPS/GitHub Environments.
