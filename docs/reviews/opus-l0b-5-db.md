# Review — L0B-5 phần DB: quyền tối thiểu của `sa_retention` (Claude, 06/11/2026)

**Scope:** `db/migrations/20261106190000_retention_role.sql`, `db/roles/apply-roles.mjs`, `db/tools/db-env.mjs`,
`db/tools/migrate.mjs`, `scripts/dev/init-env.mjs`, `.env.example`, `.github/workflows/ci.yml` (chỉ dòng
`RETENTION_DATABASE_URL`), `apps/api/test/db/retention-role.test.ts`. Đối chiếu data-model §7 (dòng `sa_retention`),
§ trigger chỉ-thêm (RV-07), brief `slice-01-l0b.md` §T08-L0B-5. **Branch + commit SHA reviewed:** `claude/l0b-5-db@ecb5661`
(PR #129).
**Not reviewed:** mã job `retention.sweep`/`POST /retention/run` (chưa có trong commit này); phần còn lại của `ci.yml`;
compose/deploy chỉ tra xem có nối biến hay không.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kiểm chứng thực nghiệm (FACT, probe chỉ đọc bằng superuser trên DB `sa-l0b5db`, PG 17, migration đã chạy):**
- `sa_retention`: `rolcanlogin=true`, không SUPERUSER/BYPASSRLS, mật khẩu lưu dạng `SCRAM-SHA-256`, không là thành viên
  và không có thành viên vai nào (`pg_auth_members` rỗng).
- `has_table_privilege` trên mọi quan hệ ngoài catalog: chỉ `file_object`, không quyền mức bảng (không SELECT/INSERT/UPDATE/
  DELETE/TRUNCATE/REFERENCES/TRIGGER); mức cột đúng SELECT(`id, storage_key, purpose, retention_until, deleted_at`) và
  UPDATE(`deleted_at`). `audit_log`, `ledger_entry`, `payment_txn`, `payment_assignment`, view, sequence: không quyền.
- Không có hàm SECURITY DEFINER ngoài catalog; hàm `public` gọi được chỉ là hàm của extension `btree_gist` (không definer).
  Không TEMP/CREATE trên DB, không CREATE trên schema; `lo_import`, `pg_read_file` bị từ chối. `file_object` không có
  trigger, không RLS.
- `escapeLiteral("a'b\c")` → `E'a''b\\c'`: đặt mật khẩu không bị SQL injection; tên vai là hằng. Thông báo lỗi của
  `migrate.mjs` không chứa mật khẩu. `log_statement=none` trên DB thử.
- CI dùng mật khẩu giả `ci_retention_not_secret`; test ném lỗi ở mức module khi `CI` có mà thiếu `RETENTION_DATABASE_URL`
  (không skip). `.env.example` để trống; `init-env` sinh 18 byte ngẫu nhiên hex.

Kết luận: không có đường nào để `sa_retention` chạm `audit_log`, sổ cái hay `payment_*`; GRANT khớp data-model §7.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `20261106190000_retention_role.sql:10`; `retention-role.test.ts:38-45` | Quyền UPDATE(`deleted_at`) không có chặn theo dòng: `sa_retention` đặt được `deleted_at` cho **mọi** dòng, bất kỳ lúc nào, kể cả đặt lại `NULL` hay giá trị tương lai. `file_object` chứa cả chứng từ thanh toán (`payment_assignment.evidence_file_id`, tệp sao kê), bằng chứng sự cố, biên bản ticket; `deleted_at` là tín hiệu xóa tệp thật khỏi volume. Tiêu chí nghiệm thu brief "xóa trước hạn bị chặn" chưa được DB bảo đảm; test dương tính chỉ chứng minh UPDATE được phép. | FACT: không trigger/RLS trên `file_object` (probe); brief §T08-L0B-5 dòng Nghiệm thu. FACT: `sa_app` cũng có UPDATE(`deleted_at`) (`20261031120000_files_file_object.sql:32-33`), nên đây là thiếu lớp phòng thủ, không phải leo thang quyền. | Thêm trigger `BEFORE UPDATE ON file_object` (lớp hai, như RV-07 cho `gate_scan_log`): khi `current_user='sa_retention'` thì bắt buộc `OLD.deleted_at IS NULL`, `NEW.deleted_at IS NOT NULL`, `OLD.retention_until IS NOT NULL AND OLD.retention_until < <ngày VN hôm nay>`; test âm: đặt trước hạn, đặt `NULL`, đặt lại dòng đã xóa đều bị từ chối. Có thể DEFER sang PR job L0B-5 nếu ghi rõ, nhưng phải có trước khi đóng L0B-5. Xem "Needs the user" về tệp chưa gắn. |
| RV-02 | Low | `db/tools/migrate.mjs:15,34` | Mật khẩu từ `RETENTION_DATABASE_URL` luôn gán cho khóa `sa_retention`, không kiểm tên người dùng trong URL (owner/app lấy khóa theo username nên sai tên sẽ lỗi "no password"). URL trỏ nhầm vai (vd `sa_app`) sẽ đặt mật khẩu vai đó cho `sa_retention` và job sẽ chạy bằng vai khác mà không ai biết. | FACT: đọc mã. | `if (decodeURIComponent(retention.username) !== 'sa_retention') throw new Error('RETENTION_DATABASE_URL must use sa_retention')`; job retention kiểm `current_user = 'sa_retention'` khi khởi động. |
| RV-03 | Low | `retention-role.test.ts:59-62, 77-88` | (a) Bảng cấm không tồn tại thì ca test `return` im lặng: đổi tên/gõ sai `ledger_entry`, `payment_*` làm test xanh giả. (b) Kiểm "không quyền ngoài `file_object`" dựa `information_schema` với `grantee='sa_retention'`: bỏ sót GRANT cho `PUBLIC`, quyền thừa kế qua vai, sequence, EXECUTE hàm. (c) Không có test cho nhánh mới của `applyRoles` (giữ LOGIN khi thiếu mật khẩu, tạo mới thì NOLOGIN). | FACT: đọc mã; probe trên cho thấy cách kiểm hiệu lực bằng `has_table_privilege`/`has_any_column_privilege` + `pg_auth_members` chạy được. | (a) chỉ bỏ qua `gate_scan_log`, các bảng khác phải tồn tại. (b) thay bằng truy vấn `pg_class` với `has_table_privilege`/`has_any_column_privilege` (bao gồm `PUBLIC`), thêm `pg_auth_members` rỗng và không có hàm `public` ngoài extension được EXECUTE. (c) thêm ca gọi `applyRoles` hai lần không mật khẩu trên DB test và kiểm `rolcanlogin`. |
| RV-04 | Low | `20261106190000_retention_role.sql:2` | Chú thích "sa_retention is the only role that may mark expired data" sai: `sa_app` cũng có UPDATE(`deleted_at`). | FACT: `20261031120000_files_file_object.sql:32-33`. | Sửa chú thích: "the role the retention job uses; sa_app also holds UPDATE(deleted_at) for FileAttachPort.claim". |
| RV-05 | Low | `compose.yaml`, `ops/deploy/compose.app.yaml` | Chưa nối `RETENTION_DATABASE_URL`/`SA_RETENTION_PASSWORD`: trên staging/prod `sa_retention` vẫn NOLOGIN nên job sẽ không kết nối được. Không phải lỗ hổng; là việc còn lại. | FACT: grep không thấy biến trong hai tệp compose. | Khi nối (PR job hoặc L0B-10): mật khẩu chỉ ở GitHub Environments/VPS (D-116), chỉ tiến trình chạy `retention.sweep` nhận URL này. |
| RV-06 | Low | `db/roles/apply-roles.mjs:28-29` | Vòng đời thông tin đăng nhập: `ALTER ROLE … PASSWORD '<rõ>'` sẽ lộ trong log server nếu ai bật `log_statement=ddl/all` (mẫu có sẵn từ owner/app); bỏ URL không thu hồi LOGIN, mật khẩu cũ vẫn dùng được (đúng chủ ý "never reset"). | FACT: `log_statement=none` hiện tại; chú thích dòng 7. ASSUMPTION: VPS dùng cấu hình log mặc định. | Ghi vào runbook: không bật `log_statement=ddl/all` khi chạy migrate; thu hồi bằng `ALTER ROLE sa_retention NOLOGIN` thủ công khi xoay vòng/bỏ job. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Trigger chạy được: db:reset + migrate, 50/50 test `test/db` xanh | Migration thêm `file_object_retention_guard` BEFORE UPDATE OF deleted_at (sa_retention: chỉ OLD.deleted_at NULL, NEW NOT NULL, retention_until NOT NULL và <= ngày VN); test âm (trước hạn, NULL, đặt lại NULL, dòng đã xóa, retention_until NULL), dương (hôm qua, hôm nay), sa_app không đổi. Phương án tệp chưa gắn (Needs the user) vẫn chờ người dùng; trigger không phụ thuộc nó. |
| RV-02 | ACCEPT | Đọc mã | `migrate.mjs` ném lỗi nếu user trong RETENTION_DATABASE_URL khác `sa_retention`. Việc job kiểm `current_user` khi khởi động để lại cho PR job. |
| RV-03 | ACCEPT | Test chạy xanh | (a) chỉ `gate_scan_log` được vắng, bảng khác phải tồn tại; (b) kiểm hiệu lực bằng `has_table_privilege`/`has_any_column_privilege`/`has_sequence_privilege` trên `pg_class`, `has_column_privilege` cho `file_object`, `pg_auth_members` rỗng, không hàm public ngoài extension; (c) test `applyRoles` giữ LOGIN khi thiếu mật khẩu (cả trạng thái LOGIN và NOLOGIN, rồi khôi phục); nhánh tạo vai mới không test được mà không DROP ROLE. |
| RV-04 | ACCEPT | Đối chiếu `20261031120000_files_file_object.sql:32-33` | Sửa chú thích migration. |
| RV-05 | ACCEPT | `docker compose config` với/không có mật khẩu | `compose.yaml` và `ops/deploy/compose.app.yaml`: `migrate` nhận `RETENTION_DATABASE_URL` + `SA_RETENTION_PASSWORD`, `api` nhận `RETENTION_DATABASE_URL`; URL chỉ được tạo khi `SA_RETENTION_PASSWORD` có giá trị (trống thì rỗng, vai vẫn NOLOGIN). Compose hiện chưa có service worker riêng; khi PR job tách worker thì chuyển biến sang đó và bỏ khỏi `api`. |
| RV-06 | ACCEPT | - | `ops/deploy/README.md` bước 5: không bật `log_statement=ddl/all` khi migrate, thu hồi bằng `ALTER ROLE sa_retention NOLOGIN`. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | FACT (DB Postgres 17.10 tạm, riêng, migrate 26 migration, `retention-role.test.ts` 34/34 xanh): hàm `file_object_retention_guard` do `sa_owner` sở hữu, `prosecdef=f` (chạy với `current_user` của người gọi), ACL chỉ `sa_owner=X` (default privileges đã thu EXECUTE của PUBLIC); trigger `BEFORE UPDATE OF deleted_at`, `tgenabled=O`. Thử phá bằng psql đăng nhập `sa_retention`: MERGE và UPDATE trong CTE trên dòng chưa hạn → 42501; `ALTER TABLE … DISABLE TRIGGER` → must be owner; `SET session_replication_role` → denied; `SET ROLE sa_owner/sa_app` → denied; bóng hàm `now()` qua `pg_temp`/`public` → không có TEMP/CREATE; đổi `TimeZone` (+14/−12) không đổi ngày VN (biểu thức `AT TIME ZONE 'Asia/Ho_Chi_Minh'` tường minh); đặt `NULL`, `deleted_at = deleted_at` trên dòng đã xóa → 42501; UPDATE `retention_until` → permission denied; dòng quá hạn → UPDATE 1. Không có hàm SECURITY DEFINER ngoài catalog nên không có đường vòng qua vai chủ. `sa_app` không bị chặn: đúng chủ ý (lớp phòng thủ cho vai retention, không đổi hành vi `FileAttachPort.claim`). Ghi chú Low mới RV-07 dưới bảng. |
| RV-02 | YES | FACT: `migrate.mjs:18-20` ném lỗi khi `decodeURIComponent(username) !== 'sa_retention'`, chạy trước khi kết nối admin, thông báo không chứa mật khẩu. Phần job kiểm `current_user` khi khởi động: hợp lý để cho PR job (theo dõi ở đó). |
| RV-03 | YES | FACT: (a) bảng vắng chỉ được nếu thuộc `NOT_YET=['gate_scan_log']`; (b) kiểm hiệu lực qua `pg_class` + `has_table_privilege`/`has_any_column_privilege`/`has_sequence_privilege` (gồm PUBLIC và thừa kế), mức cột `file_object` qua `has_column_privilege` (kiểm quyền mức bảng trước), `pg_auth_members` hai chiều, hàm `public` ngoài extension; (c) `applyRoles` hai lần không mật khẩu giữ cả LOGIN và NOLOGIN, khôi phục trong `finally`. CI có `ADMIN_DATABASE_URL` nên khối (c) chạy trong CI. Nhánh "tạo vai mới thì NOLOGIN" vẫn không test: chấp nhận được (cần DROP ROLE). |
| RV-04 | YES | FACT: chú thích migration dòng 2-4 đã nêu `sa_app` cũng giữ UPDATE(`deleted_at`). |
| RV-05 | YES | FACT: `docker compose config` cho `compose.yaml` dựng URL `sa_retention` cho `migrate` và `api`; `${SA_RETENTION_PASSWORD:+…}` để trống khi không có mật khẩu (theo tác giả, đã thử). Tồn tại chấp nhận được: `api` giữ thông tin đăng nhập retention cho tới khi PR job tách worker (tác giả đã ghi). |
| RV-06 | YES | FACT: `ops/deploy/README.md` bước 5 ghi cấm `log_statement=ddl/all` khi migrate và lệnh thu hồi `ALTER ROLE sa_retention NOLOGIN`. |

**Phát hiện mới khi re-check (không chặn merge):**
- RV-07 (Low): trigger cho phép `retention_until <= ngày VN hôm nay` (test "expiring today" khẳng định điều đó), trong khi brief §T08-L0B-5 nói "khi **quá** `retention_until`" và đề xuất ban đầu là `<`. Nếu `retention_until` nghĩa là "giữ đến hết ngày này" thì tệp có thể bị đánh dấu sớm một ngày. Đề xuất: PR job chốt nghĩa (ngày cuối còn giữ → `<`; ngày bắt đầu được xóa → `<=`) và ghi vào chú thích cột/DBML; mã job và trigger dùng cùng một ngưỡng.
- RV-08 (Low, ghi chú): trigger dùng `now()` của DB, mã job dùng `Clock` (AGENTS.md). Hai nguồn thời gian khớp trên prod, nhưng test job với `Clock` giả đặt ở tương lai sẽ bị trigger từ chối; PR job nên dựng dữ liệu theo ngày thật hoặc ghi rõ điều này. Giá trị `deleted_at` do `sa_retention` đặt cũng không bị ràng buộc (có thể là thời điểm bất kỳ); chấp nhận được vì vai này chính là job.
- Trước merge: nhánh cắt từ `db8dbfa`; `main` đã có `20261106180000_ai_control.sql`. Migration `20261106190000_retention_role.sql` vẫn sau mốc mới nhất, nhưng cần rebase và chạy lại `db:types`/test theo AGENTS.md § S02…S19.

**Kết luận re-check (tại `claude/l0b-5-db-fix@8507216`, PR #130):** RV-01…RV-06 đã sửa đúng. Không còn High/Medium; còn 2 Low mới (RV-07, RV-08) để PR job L0B-5 xử lý. Mục "Needs the user" (hạn cho tệp chưa gắn) vẫn mở, không chặn PR này.

## Needs the user
- Tệp chưa gắn quá hạn (brief: "tệp chưa gắn quá hạn"): `sa_retention` không đọc được các bảng gắn tệp (đúng quyền tối thiểu),
  nên "chưa gắn" phải do module tiêu thụ quyết định (AF-014). Nếu RV-01 dùng trigger theo `retention_until`, tệp chưa gắn cần có
  `retention_until` được đặt lúc tải lên và được gỡ/nới khi gắn. **Mặc định đề xuất (PROPOSAL):** đặt `retention_until` lúc tải
  lên cho tệp chưa gắn, `FileAttachPort.claim` (sa_app) đặt lại theo loại khi gắn; cần thêm UPDATE(`retention_until`) cho `sa_app`
  — là thay đổi GRANT của data-model §7 nên cần người dùng đồng ý. Phương án dự phòng: trigger chỉ chặn đặt `NULL`/đặt lại dòng
  đã xóa, còn hạn do mã job kiểm (yếu hơn).

## Checkpoint
- Done: review bảo mật phần DB của L0B-5 tại `claude/l0b-5-db@ecb5661`, kèm probe quyền thực tế.
- Decisions: không có High; 1 Medium (RV-01), 5 Low.
- Open questions: cơ chế hạn cho tệp chưa gắn (mục trên).
- Next step: tác giả trả lời bảng Author response; RV-01 ACCEPT hoặc DEFER có ghi rõ vào PR job L0B-5; reviewer re-check.
- Re-check (06/11/2026): RV-01…06 YES; không còn High/Medium; RV-07, RV-08 (Low) chuyển PR job L0B-5. Next: rebase lên `main`, CI xanh, merge PR #130.
