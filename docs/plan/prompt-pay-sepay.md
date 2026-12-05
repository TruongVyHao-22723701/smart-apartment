# PROMPT PAY-01 — Thanh toán VietQR qua SePay (sandbox) + tự gạch nợ

Cách dùng: mở session Claude Code mới, **model Opus 5.5, effort high** (đụng tiền), worktree riêng, nhánh
`claude/pay-sepay` tách từ `main`. Gõ: "Đọc E:\SmartApartment\docs\plan\prompt-pay-sepay.md và thực hiện." (đường dẫn tuyệt đối vì tệp prompt chưa lên `main`).
**Hạn cứng:** PR xanh CI + opus review không còn High **trước 16h 05/12/2026**; code freeze 18h; trình bày GVHD 22h.
Quyết định: **D-141** (làm ngay, đảo hoãn D-136 Q4), **D-123** (phạm vi, Live), D-081 (đảo bút toán), D-137, D-138.

---

## 0. Mục tiêu và giới hạn

Cư dân mở công nợ trên app → chọn thông báo phí → thấy **mã VietQR** (ngân hàng, số TK, số tiền, nội dung = mã chuyển
khoản duy nhất) → chuyển khoản → **SePay gửi webhook** → hệ thống **tự ghi thu và gạch nợ** khi khớp đúng, lệch thì vào
**hàng ngoại lệ** cho Kế toán → cư dân nhận thông báo + biên nhận. Ghi thu tay (FR-PAY-01) và nhập sao kê (FR-PAY-07)
giữ nguyên.

- Thiết kế gốc: `docs/plan/kickoff-review-v0.1.md` §C.5 (sơ đồ, adapter, webhook, idempotency, ngoại lệ, đối soát).
  Làm đúng thiết kế đó; lệch thì ghi lý do trong PR.
- **Sandbox + Live có kiểm soát (D-142).** `PAYMENT_PROVIDER = mock | sepay_sandbox | sepay_live`, mặc định `mock`.
  `sepay_live` dùng **tiền thật** qua tài khoản cá nhân của thành viên nhóm: chỉ Quản trị HT bật (cờ + audit, tắt được
  ngay); **trần số tiền mỗi intent Live** cấu hình, mặc định 50.000 đ, vượt trần thì không tạo intent Live; giao diện hiện
  rõ "Chế độ thanh toán thật (demo)". Code giống sandbox, chỉ khác cấu hình. Không thu phí của người thật; vận hành thật
  cần tài khoản tổ chức của đơn vị quản lý vận hành: ghi vào CR-006 là hạn chế/hướng triển khai.
- Dữ liệu cư dân tổng hợp (D-022). Không secret trong repo/chat: API key/secret webhook, số TK nhận chỉ qua biến môi
  trường (`.env.example` ghi tên biến, giá trị rỗng), GitHub Environments và VPS do người dùng nhập.
- Chỉ sửa module `pay` (+ migration mới, màn hình công nợ cư dân `apps/web/src/features/debt`, màn hình hàng ngoại lệ
  của Kế toán). Đăng ký module/route/menu: thêm dòng cuối, không sắp xếp lại (D-138). Không đụng `ai/*`, `ntf` ngoài việc
  gọi port thông báo có sẵn. Session khác đang làm RAG (`ai/kb`, `ai/gateway`) và audit/test case (chỉ đọc).

## 1. Việc 0 — CR-006 (làm trước, ngắn)

Tạo `docs/requirements/change-request-cr-006-v0.1.md` theo mẫu CR-001/CR-002: sửa mục "ngoài phạm vi thanh toán thật"
của SRS, thêm FR mới (gợi ý mã `FR-PAY-19…`: hiển thị VietQR theo thông báo phí; nhận webhook nhà cung cấp; tự ghi
thu khi khớp; hàng ngoại lệ; cờ provider) với Acceptance Criteria Given/When/Then, truy vết BR/EX liên quan, rủi ro,
ảnh hưởng. Cập nhật SRS theo CR trong cùng PR. Người dùng xem nhanh CR trước khi merge.

## 2. Kiểm tra SePay trước khi code (nguồn chính, ghi URL + ngày)

Đọc `docs.sepay.vn` / `developer.sepay.vn`: định dạng payload webhook (id, gateway, transactionDate, accountNumber, code,
content, transferType, transferAmount, referenceCode…), **cách xác thực hiện hành** (header `Authorization: Apikey …`
hay chữ ký HMAC `X-SePay-Signature` + timestamp; tài liệu đang có hai phiên bản, chọn đúng cái dashboard hiện dùng,
hỗ trợ cả hai nếu rẻ), yêu cầu phản hồi (200 + `success: true` trong 30 giây), cơ chế retry, chế độ test/mô phỏng giao
dịch (giới hạn số tiền), chuẩn nội dung VietQR (NAPAS/EMVCo) hoặc cấu hình "mã thanh toán" của SePay. Ghi tóm tắt vào
brief, đánh dấu chỗ chưa kiểm được.

## 3. Thiết kế triển khai (tối thiểu, đúng)

- **Dữ liệu:** `payment_intent` (căn, thông báo phí, số tiền, mã CK duy nhất ngắn dễ gõ, hạn, trạng thái),
  `provider_event` (thô, `UNIQUE(provider, provider_txn_id)`), liên kết tới payment đã ghi. Migration tên theo giờ UTC thật.
- **API:** cư dân `POST` tạo/lấy intent cho thông báo của căn mình (Policy: chỉ quan hệ hiệu lực với căn đó) → trả dữ
  liệu VietQR; webhook `POST /api/payments/webhooks/sepay` công khai, xác thực constant-time, chỉ `transferType = in` và
  đúng số TK cấu hình, **ghi sự kiện thô trước rồi trả 200 ngay**, xử lý khớp qua job queue sẵn có; rate limit; log che số
  TK/tên người chuyển. Kế toán: danh sách ngoại lệ + gán tay (dùng lại đường gán của FR-PAY-04).
- **Khớp:** mã CK + số tiền + số TK. Đúng → ghi thu bởi actor hệ thống (`PAYMENT_GATEWAY`), phân bổ theo FR-PAY-02,
  biên nhận, audit, thông báo cư dân. Thiếu/thừa/không mã/hết hạn/trùng → ngoại lệ, không tự ghi (thừa tiền: theo quy tắc
  Dư có hiện có, nếu chắc chắn đúng nghiệp vụ; không chắc → ngoại lệ). Webhook lặp → không làm gì.
- **Không tin client:** nút "Tôi đã chuyển" chỉ đổi trạng thái hiển thị sang "đang chờ xác nhận".
- **QR:** sinh chuỗi VietQR ở server, vẽ QR ở frontend bằng một gói mã hóa QR nhỏ, phiên bản ghim (D-133: nêu tên + lý do
  trong "Constraint delta"); không dùng dịch vụ ảnh QR bên thứ ba (lộ số TK + số tiền).
- **Mock:** `MockProvider` + nút "Giả lập ngân hàng báo tiền vào" chỉ hiện khi provider ≠ live và người dùng là Quản trị HT,
  để demo khi mất mạng.
- Thời gian lấy từ `Clock`; tiền là số nguyên VND; transaction + khóa dòng khi ghi thu.

## 4. Kiểm chứng

Test: webhook sai xác thực → 401 và không ghi; payload lặp → một payment; hai webhook đồng thời cùng intent → một
payment; thiếu/thừa/sai mã/hết hạn → ngoại lệ; cư dân căn khác không lấy được intent (thêm vào `tests/authz`);
`transferType = out` bị bỏ qua; số TK khác bị bỏ qua. E2E: luồng cư dân thấy QR → mock báo tiền → công nợ về 0 → biên nhận.
Không chạy bộ test cục bộ (D-137): CI `checks` là cổng. Regenerate `db:types`, `openapi`, `api:client`;
`npm run sync:main -- --push` trước khi báo sẵn sàng.

**Review:** gọi `opus-architect` review toàn bộ phần tiền (D-137) và sửa hết High trước merge. Merge theo D-110.

## 5. Sau merge (cùng người dùng)

Hướng dẫn trong `ops/deploy/README.md` (thêm mục SePay): tạo webhook trên dashboard SePay trỏ `https://<domain>/api/payments/webhooks/sepay`,
nhập secret vào GitHub Environment `staging`/`prod`, bật `sepay_sandbox`, dùng công cụ mô phỏng giao dịch của SePay để
chạy thử end-to-end trên bản online, chụp ảnh làm bằng chứng cho bộ test case. Sau đó bật `sepay_live` trên prod, người
dùng quét VietQR bằng app ngân hàng thật chuyển một khoản nhỏ (ví dụ 2.000 đ), kiểm công nợ tự gạch, biên nhận, thông
báo, audit; chụp ảnh. Ngân hàng nên có API với SePay (ACB, MBBank, TPBank, VietinBank, VPBank) để báo nhanh, tránh SMS. Cập nhật `docs/plan/STATE.md`, một dòng
`state-history.md`, chạy `session-retro`.

## 6. Checkpoint trong chat

PR, trạng thái CI, kết quả opus review, việc người dùng phải làm (dashboard SePay, secret), cái gì chưa kiểm được.
