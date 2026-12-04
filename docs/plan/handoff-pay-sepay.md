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

## 2. Việc còn lại (theo thứ tự)
1. **Sửa test seed:** `apps/api/test/seed/seed-online.test.ts` dòng ~210–231 đếm `user_account` = 0 / = ACCOUNTS và so
   danh sách login: loại `system.payment_gateway` (`WHERE login_id <> 'system.payment_gateway'`). Soát `seed.test.ts` §140–215.
2. **Decision log:** D-141/D-142 trong đề bài trùng số với `main` (đã dùng cho DEP-02). Ghi lại bằng `declog.py add-decision`
   thành **D-165** (= D-141 cũ: làm SePay/RAG/AI nháp trước 22h 05/12) và **D-166** (= D-142 cũ: Live có kiểm soát, trần
   50.000 đ); nội dung lấy từ diff chưa commit của `E:\SmartApartment\research\decision-log.md`. Session RAG có thể cũng
   đánh số lại: `declog.py next` sau `sync:main`. Thêm D-167: QR vẽ bằng bộ mã QR tự viết (`apps/web/src/features/qr/qrcode.ts`)
   thêm mức L, không thêm gói (đóng DR-09).
3. **Test API** `apps/api/test/pay/gateway.test.ts` (mẫu dựng app: `apps/api/test/pay/queue.test.ts` §1–330; dùng
   `createNestApplication({ bufferLogs: true, rawBody: true })`, `overrideProvider(GATEWAY_CONFIG)` với provider
   `sepay_sandbox`, bank giả, apikey + secret test). Ca: sai xác thực → 401, không có dòng; HMAC đúng/sai/quá giờ; payload
   lặp → 1 payment; hai event đồng thời cùng intent → 1 payment + 1 DUPLICATE; thiếu/thừa/sai mã/hết hạn → exception;
   `transferType=out` và số TK khác bị bỏ qua; cư dân căn khác lấy intent → 404/403; resolve record/dismiss, resolve lần 2
   → 409; Live: tắt → 409 PAYMENT_QR_DISABLED, vượt trần → 422. Gọi job trực tiếp: `app.get(GatewayService).match(tx, id)`
   trong `tx.run`. Unit test `vietQr`/`crc16` ("123456789" → `29B1`). Thêm ca vào `tests/authz` (đọc README fixture).
4. **Web** (`ui-ux-pro-max`, `docs/design/ui-motion-direction-v0.1.md`): (a) `apps/web/src/features/debt/MyDebtPage.tsx`:
   nút "Thanh toán bằng QR" theo kỳ còn nợ → hiện QR (`QrImage` ở `features/qr`), ngân hàng, số TK, số tiền, mã CK có
   nút chép, hạn, nhãn "Chế độ thanh toán thật (demo)" khi `live`, nút "Tôi đã chuyển", thăm dò trạng thái → biên nhận.
   (b) Bộ mã QR: thêm mức sửa lỗi L (VietQR ≈ 125 byte > 106 của mức M v6); kiểm bằng OpenCV (`python` có `cv2` 4.13)
   như ghi chú trong `qrcode.test.ts`, cập nhật golden hash. (c) Màn Kế toán "Ngoại lệ chuyển khoản QR" (danh sách +
   ghi thu vào căn/bỏ qua có lý do). (d) Màn Quản trị HT: trạng thái cổng, bật/tắt Live có lý do, form "Giả lập ngân hàng
   báo tiền vào" (mã + số tiền). Route/menu: thêm dòng cuối (D-138).
5. **Regenerate** `npm run openapi`, `npm run api:client` (không cần DB? kiểm). Thêm 3 bảng vào DBML TableGroup payment.
6. **E2E**: luồng cư dân thấy QR → Quản trị giả lập → công nợ về 0 → biên nhận (mẫu spec DEMO-0x trong `apps/web/e2e`).
7. **CR-006** `docs/requirements/change-request-cr-006-v0.1.md` (mẫu CR-001/002) + sửa SRS mục ngoài phạm vi + các FR mới (dự kiến mã PAY 19 đến 23)
   có AC; `trace_lint` 0 ERROR. **Người dùng xem CR trước merge.**
8. `ops/deploy/README.md` mục SePay (prompt §5). PR đủ template (Constraint delta: bảng mới, không gói mới; Tried and
   dropped: tạo tài khoản hệ thống lúc chạy, vì `deps:check` cấm PAY chạm `user_account`/`person`).
9. `npm run sync:main -- --push`; opus-architect review phần tiền (D-137), sửa hết High; merge theo D-110; STATE + retro.

## 3. Câu hỏi mở / lưu ý
- Kế toán theo tòa thấy cả event chưa có tòa (không mã); chỉ vai global được "bỏ qua" event chưa có tòa.
- Webhook khi `PAYMENT_PROVIDER=mock`: xác thực đúng thì trả success, không lưu.
- Máy: không có Docker; không đọc `.env` của worktree khác (bị chặn). Test chỉ chạy trên CI (D-137).
- Tệp rác ngoài repo `E:\pay-sepay-npmci.log` (log `npm ci`), người dùng tự xóa.
