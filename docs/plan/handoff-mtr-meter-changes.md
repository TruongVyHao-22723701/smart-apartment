# Bàn giao FR-MTR-05 — đề nghị thay đổi đồng hồ

## What and why
Yêu cầu người dùng 10/11/2026; api-contract §8.4, S05 §1/§6 (AF-021), D-077,
FR-MTR-05 và FR-AUTH-04. Phạm vi: `modules/mtr/change.*`, wiring `mtr.module.ts`,
migration quyền đồng hồ, test MTR/fixture NT-A, OpenAPI/client/schema sinh tự động.
Không sửa PAY/QR/AI, không thêm package. Điều kiện S05/platform master-data đã trên main.

Người dùng xác nhận “cư dân” là nhầm: giữ ACCOUNTANT/TREASURER/TECH đề nghị,
BQL_HEAD (Trưởng/phó BQL) duyệt. Không đổi Policy/matrix; cư dân vẫn bị từ chối.
Maker khác approver luôn bắt buộc, kể cả cờ tách quyền chung tắt. Dùng
`MasterDataChangeService` (bảng hiện tại `master_data_change`, không phải bảng mới
`asset_change`) và ApprovalPort với subject `meter_change`; BQL duyệt một bước.

POST/GET `/meter-changes`, POST `/meter-changes/{id}/approve`. Request `create`
cần building/kind, unit bắt buộc với đồng hồ căn và cùng tòa; mặc định digits=6
theo DBML. `update` sửa serial_no/digits; tòa/căn/kind bất biến để giữ ý nghĩa chỉ số
lịch sử. `end` đặt active=false, ended_on từ Clock (ngày Việt Nam), không xóa lịch sử.
GET trả hồ sơ mình trong phạm vi được cấp và hồ sơ pending trong phạm vi được BQL
duyệt; lọc trước phân trang, không trộn quyền TECH tòa B thành quyền BQL tòa B.

## Tried and dropped
Không mở quyền cư dân (người dùng sửa yêu cầu). Không SQL chéo bảng danh mục hoặc
RES: dùng cổng platform/RES đã có. Không đổi GRANT thành UPDATE toàn bảng; chỉ thêm
INSERT và UPDATE(serial_no,digits). Không cấp quyền đổi building/unit/kind.
Không dùng DB fixture chung cho test danh mục mới vì luồng kỳ toàn dự án giả định
một project; test mới tự tạo/migrate/drop DB riêng, không bypass trigger.

## Constraint delta
none — quyền giữ D-077; không thay Active constraints.

## Validation
Nghiệm thu: pending chưa đổi catalogue; duyệt/audit/idempotency nguyên tử; không tự
duyệt; 403 vai không có quyền, 404 ngoài tòa; list của mình/BQL pending; create,
metadata update, end giữ lịch sử; hai duyệt đồng thời; lỗi audit rollback.
Lệnh: vitest test/mtr/meter-changes.test.ts test/mtr/metering.test.ts
--no-file-parallelism; test:authz; deps:check; typecheck; lint; format:check; build;
db:types/openapi/api:client và scripts/check.ps1. Kết quả thực tế cuối ghi ở PR.

## Next / open questions
Cần opus review luồng auth/Policy theo AGENTS; coordinator merge khi CI xanh và
review không còn High/Medium. Codex không merge. Không bổ sung endpoint từ chối
ngoài ba endpoint được giao.

## Checkpoint
Done: triển khai API/Policy gates và fixture trên `codex/mtr-meter-changes`.
Decisions: người dùng giữ D-077, không mở cư dân. Open: kết quả cuối/CI ở PR.
Next: coordinator review/merge; Codex tiếp S84-05 platform lock timeout.
