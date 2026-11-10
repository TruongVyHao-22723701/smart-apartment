# Bàn giao D-127 — hạn lưu tệp

## What and why
Theo yêu cầu người dùng 10/11/2026, D-127, brief L0B §8 Q7 và review
`docs/reviews/opus-l0b-5-retention.md` R2/R3/R5. Upload qua `sa_app` ghi hạn tệp
chưa gắn; claim reset NULL ngay trong transaction giữ khóa hàng và ghi chứng từ.
Chỉ thêm quyền cột `UPDATE(retention_until)`, không đổi `sa_retention` hay trigger.
DBML/data-model §7 ghi ngày đầu tiên được dọn: upload + 24 giờ làm tròn lên đầu
ngày Việt Nam, không rút ngắn thời gian lưu tối thiểu. Không backfill hạn cho tệp cũ.

Phạm vi: FILES, test FILES/retention/quyền DB, một migration cột quyền, schema sinh
tự động và tài liệu trên. Không sửa PAY/QR/AI, không thêm package.

## Tried and dropped
Không làm tròn xuống ngày của upload + 24 giờ vì có thể dọn trước đủ 24 giờ.
Không dọn fixture PAY bằng DELETE/TRUNCATE vì chứng từ append-only; giữ fixture
đã claim với hạn NULL. Không suy ra hạn từ purpose trong retention job.

## Constraint delta
none — thực thi D-127 và mặc định Q7 đã có; không thay Active constraints.

## Validation
Kết quả cuối ghi tại PR. Kiểm PostgreSQL thật gồm upload gần nửa đêm Việt Nam,
quyền cột sa_app/sa_retention, claim trước sweep (chứng từ PAY đã gắn còn nội dung
và hạn NULL), sweep trước claim (claim 404), rollback và hai sweep chồng (SKIP LOCKED).
Lệnh: vitest test/files/files.test.ts test/db/retention-role.test.ts
test/retention/retention.test.ts --no-file-parallelism; test:authz; typecheck;
deps:check; lint; format:check; build; scripts/check.ps1; db:types/openapi/api:client.

## Next / open questions
Coordinator review và merge khi CI xanh; Codex không merge. Chính sách ảnh đồng hồ
đã gắn 12 tháng cấu hình vẫn cần writer riêng của module; claim mặc định NULL để
không xóa chứng từ phải giữ. Không đổi ngưỡng hay tự bật chính sách hữu hạn mới.

## Checkpoint
Done: upload/claim và kiểm đồng thời R2/R3/R5 đã triển khai trên
`codex/d127-retention-until`. Decisions: không có mới. Open: xem kết quả cuối và CI
ở PR. Next: coordinator kiểm review, merge; Codex chuyển việc meter-changes.
