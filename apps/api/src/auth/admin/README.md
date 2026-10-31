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
- Bước tiếp: chạy các gate của brief, mở PR; không tự merge.
