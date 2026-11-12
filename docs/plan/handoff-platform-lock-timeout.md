# Bàn giao S84-05 — giới hạn chờ khóa

## What and why
Yêu cầu người dùng 10/11/2026, review `docs/reviews/opus-s08-4.md` S84-05. Mã sản
phẩm chỉ trong `platform/db/**` và `platform/errors/problem.filter.ts`; không đổi
TxRunner, PAY/QR/AI, không thêm gói, không migration/schema mới.

DbModule dùng dialect kế thừa public `PostgresDriver.beginTransaction` của Kysely
0.29.6. Sau BEGIN chạy `SET LOCAL lock_timeout = '1500ms'` trước callback, kể cả khi
caller chọn isolation level khác. COMMIT/ROLLBACK trả cấu hình session về trước đó.
Nếu setup thất bại, driver tự rollback vì Kysely chưa đánh dấu transaction begun.
Giữ `query_timeout: 2000` hiện có; server dừng chờ khóa trước timer client.

Problem filter ánh xạ 55P03/40P01/40001 thành `409 DB_BUSY`; 57014 và lỗi thật
node-pg `Query read timeout` thành `503 DB_TIMEOUT`; đều có `Retry-After: 1`.
Không trả message/SQL/giá trị/bảng từ driver; log chỉ mã lỗi. Lỗi khác giữ cách xử
lý cũ (ví dụ 23505 không tự thành BUSY). Không đổi mã lỗi AppError có chủ ý.

## Tried and dropped
Không sửa TxRunner vì người dùng giới hạn phạm vi. Không đặt timeout toàn server
hay giữ SET session trong pool; SET LOCAL gắn với đúng transaction. Không ánh xạ
mọi lỗi driver thành lỗi thử lại. Không tự thêm vòng lặp retry ở luồng tiền.

## Constraint delta
none

## Validation
Nghiệm thu: hai transaction thật tranh khóa nhận 55P03 → 409, ghi trước đó rollback
và kết nối dùng lại được; deadlock thật có một commit và một rollback → 409;
57014 và query_timeout thật → 503; HTTP Retry-After và nội dung không rò dữ liệu;
SET LOCAL không rò sang pool sau commit/rollback; setup lỗi vẫn rollback.
Lệnh: vitest test/db/lock-timeout.test.ts test/platform/problem.test.ts
test/platform/poc7-tx.test.ts test/platform/approval/approval.test.ts
test/platform/idempotency.test.ts --no-file-parallelism --hookTimeout=60000;
typecheck; lint; deps:check; format:check; build; scripts/check.ps1;
db:types/openapi/api:client. Kết quả cuối ghi ở PR.

Nguồn sơ cấp kiểm ngày 10/11/2026:
[PostgreSQL 17 lock_timeout](https://www.postgresql.org/docs/17/runtime-config-client.html#GUC-LOCK-TIMEOUT)
(hủy câu lệnh khi đợi khóa quá hạn),
[SQLSTATE](https://www.postgresql.org/docs/17/errcodes-appendix.html)
và [node-pg Client](https://node-postgres.com/apis/client) (query_timeout là timer
của lời gọi query). Đối chiếu API công khai và xử lý timeout trong package đang
ghim; không thay package theo tài liệu phiên bản mới.

## Next / open questions
Coordinator review/merge khi CI xanh. Consumer thử lại thao tác ghi với cùng
Idempotency-Key để giữ bảo vệ replay; PR này chỉ cung cấp lỗi và gợi ý chờ.
Timeout khóa tính cho mỗi lần xin khóa, không phải giới hạn tổng transaction;
không thay thứ tự khóa hay kích thước chunk nghiệp vụ của S08.

## Checkpoint
Done: triển khai S84-05 trên `codex/platform-lock-timeout`. Decisions: không mới.
Open: kết quả cuối/CI ở PR. Next: coordinator review và merge; Codex không merge.
