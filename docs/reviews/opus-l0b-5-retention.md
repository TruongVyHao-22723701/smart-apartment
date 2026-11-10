# Review — T08-L0B-5 job retention tệp, PR #142 (Claude opus, 10/11/2026)

**Scope:** `gh pr diff 142` (18 tệp): `apps/api/src/platform/retention/*`, `apps/api/src/files/retention/file-retention.ts`,
`files/file-storage.ts` (`removeExpired`), `files/files.module.ts`, `files/index.ts`, `app.module.ts`, `retention.controller.ts`,
`apps/api/test/retention/retention.test.ts` (tên ca + đoạn 274–332), `docs/plan/STATE.md`. Đối chiếu với migration đã merge
`db/migrations/20261106190000_retention_role.sql` (#130), `files/file.service.ts` (insert, claim), `platform/tx/tx-context.ts`,
`platform/jobs/job-worker.ts`, DBML `file_object.retention_until`, SRS FR-AUD-06, D-127.
**Branch + commit SHA reviewed:** `codex/l0b-5-retention@34d9f49` (merge origin/main).
**Not reviewed:** `openapi.json`, `apps/web/src/api/schema.ts` (sinh tự động; CI drift check); `retention-role.test.ts` chỉ đọc lướt;
không chạy test/`deps:check` cục bộ (kết quả PASS là SOURCE CLAIM từ mô tả PR). CI head `34d9f49` lúc review: `chromium` pass,
`checks` còn pending.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận theo 6 trọng tâm của coordinator

1. **Quyền `UPDATE(retention_until)`** — FACT: PR này không thêm migration hay GRANT. `sa_retention` chỉ có (từ #130)
   `SELECT (id, storage_key, purpose, retention_until, deleted_at)` + `UPDATE (deleted_at)` trên `file_object`, cộng trigger
   giới hạn hàng (`20261106190000_retention_role.sql:10-11, 15-34`). D-127 cấp `UPDATE(retention_until)` cho **sa_app**, không phải
   `sa_retention`; làn đó chưa có. Không vượt least privilege; xem R1, R2.
2. **RV-07** — `retention_until <= today` (`file-retention.ts:32,55`) khớp trigger (`> today` thì từ chối, migration:23) và có test biên
   hôm qua/hôm nay/ngày mai/NULL (`retention.test.ts:274-289`). Đúng; chỉ thiếu ghi ngữ nghĩa ở DBML (R3).
3. **RV-08** — Đạt. Ngày chọn và `deleted_at` lấy từ `Clock` (`retention.database.ts:38-41`, `file-retention.ts:33,38`); thời gian DB chỉ
   dùng để chặn đồng hồ ứng dụng đi trước (`retention.database.ts:49-59`), nên trigger không bao giờ từ chối hàng mà handler đã chọn.
4. **Phạm vi** — Đạt. Thay đổi giới hạn ở `platform/retention/**`, `files/retention/**`, thêm `removeExpired` + cờ `retention` trong FILES,
   wiring app và controller ở tầng app (import AUTH ở đó là hợp lệ). `platform/retention` không import AUTH/FILES. Ngoài code chỉ có
   `STATE.md`/`state-history.md` (R7).
5. **Thứ tự xóa** — Đạt. Đánh dấu `deleted_at` và commit trước, rồi mới `rm`; crash giữa chừng để lại tombstone được thử lại
   (`file-retention.ts:47-63`). Hai job chồng nhau: `FOR UPDATE SKIP LOCKED` + `and deleted_at is null` + trigger kiểm `OLD.deleted_at`
   nên không đánh dấu hai lần; `rm` trùng thì `ENOENT` trả `false`. `claim` khóa `FOR UPDATE ... deleted_at is null`
   (`file.service.ts:279-284`), nên sweep bỏ qua hàng đang được gắn và claim sau sweep nhận 404. Audit `started` ghi ở transaction
   độc lập (`tx-context.ts:19-20`), `completed` cùng transaction hoàn tất job.
6. Không thấy lỗi High/Medium về an toàn dữ liệu. FACT: hiện chưa có mã nào ghi `retention_until` (`file.service.ts:211-222`), nên
   trên production job là no-op cho tới làn D-127.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| R1 | Low | `db/migrations/20261106190000_retention_role.sql:10, 19-26` | Grant `SELECT(purpose)` không được handler dùng. Trigger không giới hạn **giá trị** `NEW.deleted_at`: `sa_retention` có thể đặt mốc tùy ý (tương lai thì pha xóa `deleted_at <= now` bỏ qua tới mốc đó). | FACT: handler chỉ đọc `id, storage_key, deleted_at, retention_until`; trigger chỉ kiểm `NEW.deleted_at IS NULL`. | Khi có migration retention kế tiếp (D-127 hoặc S14): bỏ `purpose` khỏi grant nếu không dùng; trigger thêm điều kiện `NEW.deleted_at <= now() + interval '1 day'`. Không cần sửa trong PR này. |
| R2 | Low (điều kiện chặn cho làn D-127) | `file-retention.ts:32`; migration:19-26 | Handler và trigger chỉ dựa vào `retention_until`, không kiểm tệp đã gắn hay loại tệp. FR-AUD-06 "chỉ xóa loại được phép; chứng từ tài chính giữ toàn bộ" chỉ đúng nếu mọi writer giữ bất biến: tệp đã gắn thuộc loại phải giữ có `retention_until` NULL (hoặc hạn hợp lệ, như ảnh đồng hồ 12 tháng). | FACT: hiện chưa writer nào đặt `retention_until`. ASSUMPTION: D-127 "đặt lại khi gắn" sẽ đặt NULL cho chứng từ PAY. | Làn D-127 phải: đặt lại `retention_until` trong cùng transaction với `claim` khi đang giữ khóa `FOR UPDATE`; thêm test claim song song với sweep; thêm test chứng từ PAY đã gắn có `retention_until` NULL. Ghi điều kiện này vào brief/handoff D-127. |
| R3 | Low | DBML `smart-apartment.dbml:437`; `file-retention.ts:27` | Ngữ nghĩa "`retention_until` = ngày đầu tiên được phép dọn" chỉ nằm trong comment/README; tên cột dễ hiểu thành "giữ đến hết ngày đó", dễ lệch một ngày khi D-127 tính hạn. | FACT: note DBML chỉ ghi "ảnh đồng hồ (12 tháng, cấu hình)". | Ghi ngữ nghĩa và công thức (ví dụ `ngày tải + 12 tháng`) vào note DBML/data-model ở làn D-127. |
| R4 | Low | `file-retention.ts:49-63`; `file-storage.ts:75-78` | Pha xóa quét lại **mọi** tombstone cũ mỗi ngày (gọi `rm` → `ENOENT`), chi phí O(tổng tombstone). Một hàng lỗi (`EACCES` kéo dài hoặc `storage_key` sai định dạng → `invalid storage key`) làm cả pha xóa dừng ở mỗi lần thử, chặn các tệp sau cho tới khi hết số lần thử. | FACT: mã nguồn; không có cột/điều kiện "đã xóa nội dung". | MVP chấp nhận được (2 tòa). Tùy chọn: bắt lỗi theo từng tệp, đếm `failed`, tiếp tục và ném lỗi ở cuối để job vẫn thử lại. |
| R5 | Low | `retention.test.ts` | Chưa có test hai sweep chạy chồng (đường `SKIP LOCKED`) và test sweep song song với `claim`. Lập luận ở mục 5 cho thấy đúng nhưng chưa có test chứng minh. | FACT: danh sách ca test 217-421. | Thêm cùng R2 ở làn D-127. |
| R6 | Low | `retention.service.ts:24-48`; `job-worker.ts:132-134` | Transaction worker (sa_app) mở suốt thời gian sweep, kể cả I/O đĩa. Nếu sau này đặt `idle_in_transaction_session_timeout` thấp, sweep dài sẽ bị cắt rồi thử lại (vẫn idempotent). | ASSUMPTION: DB hiện chưa đặt timeout này. | Ghi vào README vận hành; không sửa. |
| R7 | Low | `docs/plan/STATE.md:6-7` | PR Codex sửa dòng Next của STATE, nơi coordinator đang giữ, nên dễ xung đột khi rebase/merge. | FACT: diff STATE. | Khi merge, coordinator lấy bản STATE của `main` và chỉ giữ dòng `state-history`. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| R1 | | | |
| R2 | | | |
| R3 | | | |
| R4 | | | |
| R5 | | | |
| R6 | | | |
| R7 | | | |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| R1 | | |

## Needs the user
Không có mục ASK mới. R2 là điều kiện an toàn dữ liệu cho làn D-127, đã nằm trong quyết định D-127 của người dùng. Mặc định:
coordinator ghi R2/R3/R5 vào brief D-127; người dùng không cần quyết.

## Checkpoint
Done: review PR #142 tại `34d9f49`, kết quả 0 High / 0 Medium / 7 Low. Decisions: không có. Open: CI `checks` còn pending lúc review.
Next: khi CI xanh thì có thể merge theo D-110 (không còn High/Medium); chuyển R2, R3, R5 sang làn D-127.
