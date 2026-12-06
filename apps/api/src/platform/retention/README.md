# Retention — L0B-5

Khung thực thi FR-AUD-06 theo brief `docs/handoff/codex/slice-01-l0b.md` §6 T08-L0B-5.
Quyền DB và trigger đã có ở migration `20261106190000_retention_role` (PR #130).

## Luồng chạy

- `RetentionRegistry` nhận handler từ module sở hữu dữ liệu; `platform` không import FILES/AUTH.
- `retention.sweep` chạy theo slot ngày lúc 02:00 giờ Việt Nam, dùng scheduler L0B-2 để khử trùng.
  Chỉ đăng ký lịch khi có `RETENTION_DATABASE_URL`. Thiếu cấu hình: ứng dụng vẫn khởi động,
  endpoint chạy thủ công trả 503 và không tạo job.
- `POST /api/v1/retention/run` cần phiên hợp lệ, CSRF, action `config.system` và
  `Idempotency-Key`; trả 202 `{job_id}`. Phát lại cùng khóa trả cùng job, không dọn đồng bộ.
  Theo dõi bằng `GET /api/v1/jobs/{id}` theo quyền đọc job hiện có.
- Pool riêng bắt buộc đăng nhập `sa_retention`; không `SET ROLE` từ `sa_app`, không tăng GRANT.
  Handler FILES chỉ đọc các cột được cấp, đánh dấu `deleted_at` và xóa nội dung trong volume.
  Không xóa bản ghi `file_object`; không đọc/sửa audit hay sổ cái bằng vai retention.

## Mốc thời gian và phục hồi

- **RV-07:** mã dùng `retention_until <= Clock.today()` như trigger đã merge (D-127 giữ nguyên trigger); ngày này là
  ngày đầu mã hiện tại cho phép dọn. `NULL` không đủ điều kiện dọn. Đây là mô tả hành vi hiện có,
  không đổi thiết kế đã duyệt hay đặt thời hạn mới theo loại tệp. Nếu yêu cầu giữ _hết_ ngày đó,
  cần đồng bộ lại trigger và hợp đồng ngày qua làn giữ migration trước khi đổi mã job.
- **RV-08:** ngày chọn dữ liệu và `deleted_at` lấy từ `Clock`; DB time chỉ kiểm tra an toàn
  đối chiếu trigger. Nếu ngày Việt Nam của ứng dụng đi trước DB, handler dừng trước khi đánh dấu.
  Đồng hồ đi lùi chỉ làm việc dọn muộn hơn. Test dựng ngày theo DB thật rồi dịch `FixedClock`.
- Đánh dấu theo lô 100 dòng, khóa `FOR UPDATE SKIP LOCKED`; mỗi lô commit riêng.
  Sau đó quét cả dấu xóa đã commit để thử lại thao tác xóa nội dung nếu tiến trình từng bị ngắt.
  Phân trang theo ID luôn tiến qua tệp đã thiếu; lỗi I/O khác `ENOENT` làm job retry.
  Dấu xóa ở tương lai và deadline chưa tới không được dùng để xóa nội dung.
- Trước khi dùng kết nối retention, ghi bền audit `retention.run` với `phase=started`
  bằng kết nối ứng dụng. Audit `phase=completed` và trạng thái job `done` cùng transaction worker.
  Không thể gộp transaction DB và filesystem: lỗi audit hoàn tất vẫn giữ audit bắt đầu;
  lần retry tiếp tục từ dấu xóa và có thể trả số đếm 0 nếu lần trước đã xóa nội dung.
  Số đếm là của lần chạy, không phải tổng lịch sử. Audit/result chỉ chứa ID, pha và số đếm,
  không chứa storage key, đường dẫn, tên tệp hay PII.

## Phần tích hợp tiếp theo

- **D-127, tệp chưa gắn:** upload/claim trên main chưa đặt/gỡ `retention_until` và `sa_app`
  chưa có quyền UPDATE cột này. Job không suy đoán tệp chưa gắn từ tuổi tệp hay purpose;
  vì vậy tệp có deadline `NULL` vẫn giữ nguyên. Đây là phần chưa hoàn tất của L0B-5,
  không được dùng PR khung job để đóng toàn bộ task/lát.
  Claude giữ chuỗi migration: bổ sung GRANT đã được D-127 duyệt, đặt hạn lúc upload và
  xóa/đổi hạn trong cùng transaction claim theo loại dữ liệu; kiểm race với row lock của sweep.
  Không tự áp hạn 12 tháng cho chứng từ/tệp nghiệp vụ phải giữ toàn bộ.
- QT-06 là phần tùy chọn được phép tách theo brief; PR này cung cấp API/job, chưa có màn chạy thủ công.

## Hạn 12 tháng (FR-AUD-06, FR-QR-11)

Thời hạn cố định 12 tháng lịch theo giờ Việt Nam, **chưa cấu hình được** (SRS ghi «retention cấu hình»,
data-model §5.4 nêu `retention_gate_scan`). Migration `20261201190255_retention_gate_scan_meter_photo`.

- **Nhật ký chốt:** module QR đăng ký handler `gate_scan_log`. `sa_retention` chỉ có `DELETE` và
  `SELECT (id, occurred_at)`; trigger chỉ cho xóa dòng cũ **hơn hẳn** 12 tháng (đúng 12 tháng thì giữ),
  chặn `UPDATE` và mọi vai khác. Xóa theo lô, không `FOR UPDATE`; chọn theo `Clock`, thêm điều kiện theo
  `now()` của DB để đồng hồ ứng dụng đi trước một chút không làm job lỗi.
- **Ảnh đồng hồ:** ghi chỉ số claim với `retainMonths: 12`, đặt `retention_until` tính từ lúc claim;
  migration bổ sung hạn (tính từ `created_at`) cho ảnh đã gắn. Handler FILES xóa nội dung khi tới hạn;
  bản ghi `file_object` và chỉ số vẫn giữ. Claim khác giữ `NULL` (kể cả `evidence` của đính chính).
- **Còn thiếu:** `access_pass`/`guest_label` chưa được dọn (cần quyền ngoài thiết kế đã duyệt).
- Không đụng `audit_log`, sổ cái và chứng từ tài chính.

## Kiểm thử

`npm run test -w apps/api -- test/retention/retention.test.ts test/db/retention-role.test.ts`
nằm trong `npm test` mặc định. CI yêu cầu đủ app/owner/admin/retention URL; local thiếu DB được
đánh dấu skip theo quy ước repo. Suite sweep tạo database tên ngẫu nhiên, migrate từ nguồn repo
và dùng thư mục tạm riêng, không quét các fixture của suite khác. Advisory lock dùng chung với
ca test đổi `sa_retention NOLOGIN` để tránh đua trạng thái role trên cùng cluster.

Checkpoint: xong khung registry, lịch, endpoint, handler FILES và test tích hợp; không quyết định mới,
không thêm gói/migration/quyền DB. Còn upload/claim D-127 và review độc lập. Tiếp: Claude review PR,
re-check, bổ sung phần deadline qua chuỗi migration trước khi nghiệm thu toàn L0B-5.

## Ảnh CCCD của hồ sơ hộ bị từ chối: 30 ngày (D-173)

Quyết định người dùng 06/12/2026 cho `household_request` (D-171). Không thêm handler, quyền DB hay
`sa_retention` mới: RES chỉ đặt hạn, handler FILES ở trên xóa nội dung.

- Khi CSKH/BQL **từ chối** hồ sơ, `HouseholdService.reject` gọi `FileAttachPort.scheduleExpiry` trong cùng
  transaction: `retention_until` của ảnh trước/sau = ngày Việt Nam đầu tiên sau 30 × 24 giờ kể từ lúc từ chối
  (giờ từ `Clock`, cùng công thức `claim` với `retainMonths`). Chỉ đặt cho tệp chưa xóa và chưa có hạn.
  Hồ sơ **được duyệt** giữ ảnh (`retention_until` NULL), không đổi.
- Sweep 02:00 đánh dấu `deleted_at` và xóa nội dung như mọi tệp tới hạn. Không cấu hình `RETENTION_DATABASE_URL` thì
  ảnh vẫn nằm đó (và không bị đánh dấu), giống các tệp khác.
- Job `household.image_expiry` của RES chạy mỗi ngày lúc 03:00, sau sweep: với mỗi thành viên của hồ sơ bị từ chối
  mà **cả hai** tệp đã có `deleted_at`, ghi `household_request_member.id_images_deleted_at` và một audit
  `household_request.identity_images_expired` (chỉ id và số tệp). Job không tự xóa gì, chạy lại không ghi trùng.
- Migration đặt cùng hạn (30 ngày từ `decided_at`) cho ảnh của hồ sơ đã bị từ chối trước thay đổi này.
- Rủi ro còn lại: `user_account.person_id` là UNIQUE, nhân viên có thêm tài khoản cư dân riêng là hai `person`; chỉ chặn được khi
  cả hai có cùng số CCCD. Muốn chặn triệt để cần bắt buộc CCCD cho person của nhân viên (quyết định người dùng, chưa làm).
- Giữa sweep 02:00 và job 03:00 API còn trả id tệp đã xóa (tải về trả 404); không lộ dữ liệu.
- Bản ghi hồ sơ, lý do từ chối và audit giữ nguyên; API trả `id_images_deleted_at`, `has_id_images=false`, id tệp null.
