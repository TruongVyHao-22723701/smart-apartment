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

## Còn lại
1. Web: nút bật/tắt trong `features/ntf/ResidentInboxPage.tsx` (route ở `App.tsx` dòng ~76); client `features/auth/session-api.ts`
   (`createSessionApi`); tắt đăng ký thiết bị khi đăng xuất (`features/auth/session.tsx` `logout`); `pwa/worker.js` thêm `push` +
   `notificationclick` (focus cửa sổ cùng path, không thì `openWindow`; không `navigate` tab đang mở); test `pwa/worker.test.ts`;
   `pwa/register.ts` chỉ đăng ký SW ở bản build; sửa câu "Web Push chưa được duyệt" trong `pwa/README.md`.
2. `ops/deploy/README.md` mục 5: biến `WEB_PUSH_ENABLED`, `VAPID_*` (tạo `npx web-push generate-vapid-keys`).
3. Test `apps/api/test/ntf/push.test.ts` (`vi.mock('web-push')`; mẫu dựng app `test/ntf/ntf.test.ts` dòng 1-260):
   gửi, lỗi → failed + thử lại, 410 xóa đăng ký, cờ tắt, `ResidencyEnded` thu hồi, endpoint lạ 400, không PII/số tiền.
4. `db:migrate`, `db:types`, `openapi`, `api:client`, `typecheck`, `lint`, `format:check`, `deps:check`, `scripts/check.ps1`.
5. Một dòng đầu `state-history.md` §1, STATE; PR đủ template; đọc CI `checks`.

## Quyết định / ghi chú cho PR
- "Cờ thông báo" = `WEB_PUSH_ENABLED` (mặc định tắt) + khóa VAPID; cộng với opt-in từng thiết bị.
- Phí = kind `fee`; nhắc nợ = `push_topic='debt'`; khẩn = kind `urgent`. Không đẩy `adjustment`/`correction`.
- Không đổi policy/grants (route `@SessionOnly`, service kiểm quan hệ cư trú), nên không cần review opus theo D-137.
- 4 route mới chưa có trong api-contract §8 (drift chỉ báo cáo). AGENTS.md: Web Push không còn trong "Still NOT approved".
- Follow-up: tài khoản bị khóa/vô hiệu vẫn nhận câu chung chung nếu còn cư trú; hết phiên không tự hủy đăng ký.
- `AGENTS.md`/compose: đã chuyển biến; khóa thật chỉ trên VPS/GitHub Environments.
