# Handoff PAY-01: VietQR + SePay (04/12/2026)

Nhánh `claude/pay-sepay` (đã push, commit `feat(pay): add VietQR intents…`). Đề bài gốc: `E:\SmartApartment\docs\plan\prompt-pay-sepay.md`
(chưa lên `main`, đọc bằng đường dẫn tuyệt đối). Hạn: PR xanh + opus review không còn High **trước 16h 05/12**.

## 1. Đã xong (mã, chưa có test)
- Migration `db/migrations/20261204111345_pay_qr_gateway.sql`: `payment_intent`, `provider_event` (UNIQUE provider +
  provider_txn_id; trigger chỉ cho đổi cột khớp/xử lý từ `received`/`exception`), `payment_gateway_setting` (1 dòng:
  `live_enabled`, `system_user_id`). Migration tự tạo person + `user_account` `system.payment_gateway` (disabled,
  hash không hợp lệ) làm actor `PAYMENT_GATEWAY`.
- `apps/api/src/platform/db/schema.ts`: **viết tay** 3 interface mới (máy không có Docker/DB). CI `db:types:check` sẽ báo
  nếu lệch: sửa theo diff của CI.
- `apps/api/src/modules/pay/gateway.config.ts`: env (`PAYMENT_PROVIDER` mock|sepay_sandbox|sepay_live, bank BIN/số TK,
  `SEPAY_WEBHOOK_API_KEY`, `SEPAY_WEBHOOK_SECRET`, prefix mã `SA`, TTL 72h, trần Live 50.000), mã CK `SA`+8 ký tự,
  `findPaymentCode`, `vietQr` (EMVCo, CRC16-CCITT-FALSE), `verifySepay` (Apikey hoặc HMAC `X-SePay-Signature:
  sha256=hex` trên `timestamp.rawBody`, ±300 s, so constant-time). `.env.example` đã thêm biến.
- `gateway.service.ts` + `gateway.controller.ts` + `gateway.dto.ts`, đăng ký trong `pay.module.ts`; `main.ts` bật `rawBody`.
  Route: `POST /units/:id/payment-intents {period_id}` (cư dân, `receivable.read_own`), `GET /payment-intents/:id`,
  `POST /payment-intents/:id/mark-sent`, `POST /payments/webhooks/sepay` (@Public, 401 khi sai xác thực, bỏ qua
  `transferType≠in` và số TK khác, ghi event rồi enqueue job `pay.gateway_match`), `GET /payment-gateway`,
  `PUT /payment-gateway/live`, `POST /payment-gateway/simulate {code?, content?, amount_vnd}` (đều `config.system`;
  simulate cấm khi provider = sepay_live), `GET /payment-exceptions` (`payment.record`), `POST
  /payment-exceptions/:id/resolve {action: record|dismiss, unit_id?, reason}` (`payment.assign`).
- Khớp (job): không mã → NO_CODE; mã lạ → UNKNOWN_CODE; intent đã trả → DUPLICATE; superseded/hết hạn; thiếu/thừa;
  công nợ hiện tại < số tiền → BALANCE_CHANGED; không có kỳ → NO_PERIOD. Đúng → `payment_txn` (method `bank_qr`,
  reference `SEPAY-<id>`, idempotency_key `gw:<provider>:<id>`), `postPayment` (FR-PAY-02), audit
  `payment.gateway_record`, intent `paid`, thông báo căn. Số tiền intent = nợ mở của căn có hạn ≤ hạn muộn nhất của kỳ.
- Nội dung CK chỉ lưu khi có mã thanh toán (tránh lưu tên người chuyển của giao dịch không liên quan, D-022).
- `typecheck` API và `deps:check` sạch tại commit này.

## 2. Việc còn lại (cập nhật 04/12 tối, PR nháp #238)
Đã xong ở session 2: (1) tài khoản hệ thống chuyển sang seed (`db/seed/insert.mjs` `seedPaymentGateway`, migration chỉ
chèn dòng setting `system_user_id` NULL; service: NULL → ngoại lệ `NO_SYSTEM_ACCOUNT`), seed-online test lọc login;
(2) D-165/D-166/D-167 đã ghi; (3) `apps/api/test/pay/gateway.test.ts` (job lấy khỏi `job_queue` rồi gọi `match`); (4) web:
`features/debt/QrPayment.tsx` (+ MyDebtPage), `features/pay/GatewayPages.tsx` (ngoại lệ Kế toán, cổng Quản trị HT), route
cuối `pay/routes.tsx`; QR mức L (`qrcode.ts`, OpenCV kiểm 38 mẫu, golden mới trong test); (5) openapi + api:client đã sinh.
Còn:
1. Xem CI #238 (run đầu đang chạy lúc bàn giao); sửa theo log (đặc biệt `db:types:check` vì `schema.ts` viết tay, và gateway.test).
2. Test web cho QrPayment/GatewayPages (mẫu `features/pay/PayPages.test.tsx`, `debt/DebtPages.test.tsx`).
3. E2E: luồng cư dân thấy QR → Quản trị giả lập → công nợ về 0 → biên nhận (mẫu `e2e/demo/demo-0x.spec.ts`).
4. DBML: thêm 3 bảng vào TableGroup payment (`docs/design/dbml/`).
5. ĐÃ VIẾT (session 2): CR-006 + SRS (§1, câu chữ FR-PAY-07, thêm năm dòng FR mới, nhật ký). Còn: rà lại, trace_lint; CR-006 `docs/requirements/change-request-cr-006-v0.1.md` + SRS (mục ngoài phạm vi, các FR mới của PAY (số 19 đến 23) có AC);
   `trace_lint` 0 ERROR. **Dừng hỏi người dùng xem CR-006 trước merge.**
6. `ops/deploy/README.md` mục SePay (prompt §5). Cập nhật mô tả PR #238 (bỏ "đang làm dở").
7. `npm run sync:main -- --push`; `declog.py next` kiểm trùng D-165..167 với main; opus-architect review phần tiền (D-137),
   sửa hết High; chuyển PR khỏi nháp; merge theo D-110 sau khi người dùng xem CR-006. STATE + state-history + session-retro.
Lưu ý: rủi ro thứ tự khóa nhỏ: `match` khóa event → intent → kỳ (shared) → căn; `resolve` khóa kỳ → event → căn → intent.

## 3. Câu hỏi mở / lưu ý
- Kế toán theo tòa thấy cả event chưa có tòa (không mã); chỉ vai global được "bỏ qua" event chưa có tòa.
- Webhook khi `PAYMENT_PROVIDER=mock`: xác thực đúng thì trả success, không lưu.
- Máy: không có Docker; không đọc `.env` của worktree khác (bị chặn). Test chỉ chạy trên CI (D-137).
- Tệp rác ngoài repo `E:\pay-sepay-npmci.log` (log `npm ci`), người dùng tự xóa.
