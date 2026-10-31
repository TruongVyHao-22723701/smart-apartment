# L0B-1 — quản trị tài khoản

Phạm vi theo `docs/handoff/codex/queue-l0b.md` §3.3, FR-AUTH-07 và api §8.1.
Không sửa Policy/Guard hoặc migration. `PasswordChangeFlag` là điểm nối để làn A
thay bản giữ chỗ theo CR-004; **buộc đổi lần đầu: chưa có, chờ code CR-004**.

- Mọi endpoint cần SYSADMIN toàn dự án; mutation nạp lại vai trò trong giao dịch
  sau khi khóa các tài khoản theo thứ tự id. Nếu quyền đã thay đổi, rollback trước
  khi ghi `authz.denied` bằng giao dịch riêng để không tự chờ khóa của mình.
- POST tạo tài khoản không trả mật khẩu. PATCH reset trả mật khẩu tạm một lần,
  không hỗ trợ kho idempotency; thu hồi tường minh mọi phiên, kể cả phiên tạo cùng
  timestamp với `password_changed_at`. Audit chỉ giữ id/trạng thái/phạm vi, không
  mật khẩu, hash hoặc tên đăng nhập.
- DELETE gán vai trò nhận `valid_to`: đó là ngày **cuối còn hiệu lực**, theo D-093.
  Thu hồi phiên hiện tại không đổi quy tắc hiệu lực ngày của lần đăng nhập tiếp.
  Không xóa vật lý lịch sử gán. Không cho kéo dài lại một gán đã kết thúc bằng DELETE.
- Màn hình QT-01/02 ở `/admin/accounts`; credential tạm chỉ trong state của editor,
  tự xóa sau 60 giây, đóng hộp thoại, chuyển tài khoản hoặc unmount. Không lưu trong
  cache truy vấn, localStorage hay sessionStorage; không tự gửi lại lệnh reset.

## Quy tắc bổ sung (sau review opus)

- Bảo vệ quyền cuối cùng: khóa/vô hiệu tài khoản hoặc kết thúc gán SYSADMIN toàn dự án bị chặn
  (409 `STATE_CONFLICT`) nếu sau đó không còn tài khoản `active` nào giữ SYSADMIN toàn dự án
  (kiểm tại ngày sau `valid_to` mới). Mọi mutation quản trị lấy `pg_advisory_xact_lock` cố định
  để hai yêu cầu song song không cùng vượt qua.
- Không tự gán / tự kết thúc vai trò của chính mình (403 `SEPARATION_OF_DUTIES`).
- Chặn gán `RESIDENT` (quyền cư dân đến từ `residency`); `SYSADMIN`/`BQT_REP` chỉ `global`;
  `scope=unit` chỉ nhận `unit_id` (không `building_id`); tòa/căn không tồn tại ⇒ 422 nhờ FK
  (module auth không đọc bảng của res).
- `valid_to` khi kết thúc gán không lùi quá `max(valid_from, hôm nay − 1)` (422).

## Giới hạn đã biết

- L1-03: theo D-093 một gán bắt đầu hôm nay/tương lai không hủy được ngay. Muốn chặn ngay: khóa tài
  khoản. Xóa hàng gán chưa hiệu lực cần quyết định riêng.

## Kiểm thử

Dùng DB dev/test riêng đã xác định, migrate + seed trước (không reset DB của người khác).
Chạy các lệnh chung của brief và suite tích hợp riêng:

```powershell
npx --no-install vitest run --config apps/api/src/auth/admin/vitest.config.mts
```

Suite yêu cầu PostgreSQL thật và thất bại nếu thiếu `DATABASE_URL`; kiểm NT-I1/I2,
AUTH-RV-01, rollback của port, idempotency không credential và log/audit không PII.
File test/config nằm trong `auth/admin/**` đúng phạm vi queue. Cấu hình test API dùng
chung (`test/**/*.test.ts`) và workflow CI không thuộc phạm vi tệp được sửa, nên
`npm test` mặc định **không tự chạy suite admin này**; người review cần chạy thêm lệnh
trên trước merge. Test giao diện trong `features/admin` được suite web mặc định chạy.

## Checkpoint

- Đã làm: endpoint tài khoản/vai trò, port CR-004, QT-01/02 và test tích hợp/giao diện.
- Quyết định mới: không có; giữ hiệu lực ngày D-093 và phân công CR-004.
- Còn mở: Claude + opus review/re-check; nối cờ buộc đổi ở code CR-004 của làn A;
  tích hợp suite admin vào cấu hình CI dùng chung khi phạm vi được mở.
- Review opus L1-01…05 đã xử lý (xem trên); L1-03 hoãn, L1-06/07 không đổi.
- Bước tiếp: chạy các gate của brief, mở PR; không tự merge.
