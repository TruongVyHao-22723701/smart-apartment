# Review — L0A-2 migration và vai DB (Codex, 30/10/2026)

**Scope:** PR #28 (22 tệp), task `review-l0a-2` do Claude giao ở PR hàng đợi #29.
Đối chiếu brief `docs/handoff/codex/slice-00-l0a.md` §3/§4, T08-L0A-2 ở §6,
§7; data-model §5.4/§7; DBML `project`, `building`, `audit_log`; plan §5.3 PoC-1.
Đọc source, chạy kiểm tra và PostgreSQL thật bằng dữ liệu tổng hợp.

**Branch + commit SHA reviewed:**
`claude/l0a-2-db-roles@70ff95b6abc3247fc382c1c28b31e962cd71715d`.
PR nguồn: [#28](https://github.com/TruongVyHao-22723701/smart-apartment/pull/28).
Nhánh review: `codex/review-l0a-2`, từ `origin/main` lúc bắt đầu.

**Not reviewed:** nghiệp vụ ở lát sau, retention/backup vận hành L0B, seed và
Policy thật. Không kiểm chứng toàn bộ chi tiết của backup/restore. Phần smoke
HTTP của stack Compose và dọn stack bị giới hạn bởi Docker không phản hồi,
nêu cụ thể bên dưới. Không gọi Advisor theo yêu cầu người dùng.

**Rule:** không sửa code tác giả hoặc tài liệu APPROVED; tác giả trả lời từng
finding trong cùng tệp. **Kết luận lượt đầu:** ba Medium và một Low.
**Re-check 30/10/2026:** DB-RV-01/02/03 đã kiểm chứng sửa xong; DB-RV-04 sửa một
phần nhưng còn mất biến hợp lệ có chữ số trong tên. Không còn Medium mở trong
bốn finding này; Low vẫn mở. Không merge hoặc tự phê duyệt thay đổi thiết kế.

## Findings

| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| DB-RV-01 | Medium | `db/roles/apply-roles.mjs:37–40`; data-model §7 | `sa_backup` chỉ được SELECT bảng, thiếu SELECT sequence, nên chưa làm được chức năng `pg_dump` đã giao cho vai này. NOLOGIN không giải quyết thiếu quyền khi vai được sử dụng qua SET ROLE. | FACT: trên PG 17.10 mới reset, cả bốn identity sequence đều trả false với `has_sequence_privilege('sa_backup', oid, 'SELECT')`; `pg_dump -U sa_dev --role=sa_backup smart_apartment` exit 1, lỗi `permission denied for sequence audit_log_id_seq`. Không phải lỗi đăng nhập. | Cấp SELECT cho sequence hiện có và default SELECT cho sequence do `sa_owner` tạo sau này; không cấp UPDATE/USAGE thừa cho vai backup. Thêm smoke test `pg_dump` dưới `sa_backup`, giữ vai này NOLOGIN nếu chưa cần tài khoản vận hành. |
| DB-RV-02 | Medium | `db/tools/types.mjs:7–18`; `apps/api/src/platform/db/schema.ts` | `db:types:check` thất bại trên checkout Windows sạch có CRLF dù lược đồ và kiểu không đổi. Loại tệp sinh khỏi Prettier không xử lý được phép so sánh byte của codegen. | FACT: `git ls-files --eol` cho `i/lf w/crlf`; lệnh gốc exit 1 và báo toàn bộ 66 dòng lệch EOL. Sinh kiểu cùng DB ra tệp tạm: rawEqual=false, normalizedEqual=true sau chuẩn hóa CRLF→LF. Không có thay đổi tracked. | Giữ quy ước EOL ổn định riêng cho tệp sinh, hoặc kiểm qua tệp tạm với so sánh đã chuẩn hóa EOL nhưng vẫn bắt được thay đổi kiểu thật. Nếu cần thêm `.gitattributes`, nêu rõ phạm vi trong PR. Test checkout Windows mới và một thay đổi lược đồ thật phải làm check đỏ. |
| DB-RV-03 | Medium | `apps/api/test/db/poc1-exclude.test.ts:19–39`; plan §5.3/brief PoC-1 | Test EXCLUDE tạo bảng trực tiếp bằng `owner.query`, không đi qua `node-pg-migrate`; vì vậy chưa kiểm chứng điều kiện PoC-1 rằng lựa chọn migration SQL-first tạo được EXCLUDE và GRANT. Một lỗi ở đường đọc/chạy migration sẽ không bị các ca EXCLUDE này bắt. | FACT: beforeAll gọi raw DDL qua Pool; ba migration SQL hiện tại không có EXCLUDE. Test đạt chứng minh PostgreSQL xử lý ràng buộc, chưa chứng minh đường migration đã chọn. Đây là thiếu bằng chứng nghiệm thu, không phải kết luận thư viện không hỗ trợ EXCLUDE. | Đưa DDL PoC vào migration tạm ngoài thư mục migration thật, chạy qua cùng runner bằng `sa_owner`, rồi giữ các assertion `23P01`/`42501` và cleanup schema. Bổ sung bằng chứng chạy này trước khi ghi PoC-1 ĐẠT đầy đủ. |
| DB-RV-04 | Low | `scripts/dev/init-env.mjs:33–40` | Chạy lại `env:init` làm mất biến đang có nhưng không nằm trong `.env.example`, trái với mô tả giữ cấu hình cũ/chỉ thêm khóa thiếu. Ví dụ `PORT` được main.ts hỗ trợ sẽ mất sau lần chạy tiếp theo. | FACT: bản sao script và template trong thư mục tạm, `.env` tổng hợp có `DB_PORT`, `PORT=53123`, `REVIEW_EXTRA=synthetic-only`; chạy script xong chỉ DB_PORT được giữ, hai khóa còn lại biến mất. Không đọc/sửa `.env` của người dùng hoặc tác giả. | Giữ nguyên các dòng/khóa hiện có ngoài template, chỉ thêm hoặc cập nhật khóa được quản lý theo đúng quy tắc nâng cấp URL; thêm ca kiểm bảo toàn PORT và khóa ngoài template qua hai lần chạy. |

### Bằng chứng và cách tái lập

**Môi trường:** Windows, Node **22.18.0**, npm **10.9.3**; Docker **27.1.1**,
PostgreSQL **17.10** từ image trong Compose. Host Node thấp hơn mức brief;
`npm ci` cảnh báo engine, không tự nâng runtime hoặc đổi gói. Ba dependency
được thêm đều đúng brief: Kysely 0.29.6, node-pg-migrate 9.0.0,
kysely-codegen 0.20.0.

**Cô lập:** test checkout ở `E:/SmartApartment-review-l0a-2`, detached đúng SHA;
Compose project riêng `smart-apartment-review-l0a-2`, DB host **55434**, API
**53001**, web **55174**. Tạo `.env` tổng hợp riêng và override cổng ngoài repo;
không dùng URL/mật khẩu/volume của stack tác giả. Hai lần `db:reset` đều chạy
trên DB review riêng này. Worktree viết báo cáo riêng
`E:/SmartApartment-review-l0a-2-report` để giữ nguyên bind mount của test checkout
khi Docker không phản hồi; không viết code nguồn PR #28.

DB-RV-01 tái lập sau migration trên DB review:

```powershell
docker exec smart-apartment-review-l0a-2-db-1 sh -c 'pg_dump -U sa_dev --role=sa_backup smart_apartment > /tmp/review-sa-backup.sql'
```

Exit **1**, stderr thực tế:

```text
pg_dump: error: query failed: ERROR: permission denied for sequence audit_log_id_seq
pg_dump: detail: Query was: SELECT last_value, is_called FROM public.audit_log_id_seq
```

Truy vấn catalog cũng cho SELECT=false ở `audit_log_id_seq`,
`building_id_seq`, `pgmigrations_id_seq`, `project_id_seq`; chủ sở hữu cả bốn
là `sa_owner`. Vai `sa_backup` đang NOLOGIN; `--role` kiểm quyền bằng SET ROLE,
không yêu cầu đổi thuộc tính LOGIN để tái lập.

**Nguồn sơ cấp, xác minh 30/10/2026:** PostgreSQL 17 phân biệt quyền bảng và
[quyền sequence trong GRANT](https://www.postgresql.org/docs/17/sql-grant.html).
[ALTER DEFAULT PRIVILEGES](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html)
cũng phân biệt TABLES/SEQUENCES và chỉ áp dụng cho đối tượng được tạo sau đó;
vì vậy sửa default privilege cần xử lý cả sequence đã có. Không cần đổi thiết
kế vai DB để thực hiện quyền đọc đã mô tả ở data-model §7.

DB-RV-02 tái lập trên checkout Windows mới của source được ghim:

```powershell
git ls-files --eol apps/api/src/platform/db/schema.ts
npm run db:types:check
```

Kết quả: `i/lf w/crlf`, exit **1**, `Generated types are not up-to-date!`.
Reviewer gọi CLI đã cài bằng Node, giữ cùng dialect/URL/exclude-pattern nhưng
đặt out-file trong thư mục tạm; so sánh kết quả với tệp tracked cho:

```json
{"rawEqual":false,"normalizedEqual":true}
```

Không chạy `db:types` ghi đè tệp tracked để biến phép kiểm thất bại thành đạt.

### Các kiểm tra đã chạy ở lượt đầu

| Trạng thái | Lệnh/kiểm tra | Kết quả thực tế và giới hạn |
|---|---|---|
| PASS | `npm ci` | 458 gói cài theo lockfile; cảnh báo engine và hai high advisory Multer đã biết, không tự sửa dependency. |
| PASS | `npm run lint` | Bao gồm apps, scripts/dev, db; tệp kiểu sinh bị ignore theo cấu hình tác giả. |
| PASS | `npm run typecheck` | Cả hai workspace. |
| PASS | `npm run format:check` | Lệnh nguyên bản trên checkout CRLF; không bao gồm tệp kiểu sinh theo `.prettierignore`. |
| PASS | `npm run build` | Nest và Vite production build trên host. |
| PASS | `npm test` | API **19/19**, web **1/1**; các test có DB không skip. Bao gồm 11 test vai/chỉ-thêm và 3 test EXCLUDE/GRANT trên PG thật. Giới hạn đường migration PoC nêu ở DB-RV-03. |
| PASS | `npm run db:reset` hai lần | Cả hai áp dụng 3 migration thành công trên cụm review riêng. |
| PASS | So schema dump trước/sau hai reset | Dùng pg_dump 17 trong chính container PG, gồm owner/GRANT/index/trigger/constraint; sau khi loại dòng khóa ngẫu nhiên `\restrict`/`\unrestrict`, hai dump schema giống nhau, 0 lệch. Không dùng dump dữ liệu có timestamp để kết luận tất định dữ liệu. |
| PASS | `npm run db:migrate` sau reset | Báo “Không có migration mới”, exit 0. |
| FAIL | `npm run db:types:check` | Chỉ lệch EOL trên Windows; DB-RV-02. |
| PASS | Kiểm thuộc tính các vai | Đủ 5 vai NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS; owner/app LOGIN, ba vai còn lại NOLOGIN. App CREATE TABLE bị chặn, NT-E1/NT-E3 đạt bằng test DB thật. |
| FAIL | `pg_dump --role=sa_backup` | Thiếu SELECT sequence; DB-RV-01. |
| PASS | Đối chiếu DBML bảng nền | Cột/kiểu/nullability/unique/index của project, building, audit_log khớp phần đã triển khai; FK actor_user_id chờ bảng user_account ở L0A-5, đã ghi ở PR nguồn. |
| PASS | `npm run env:init` trên cấu hình review mới | Sinh cấu hình riêng, không in giá trị mật khẩu. Ca bảo toàn biến ngoài template thất bại ở DB-RV-04. |
| PASS | `scripts/check.ps1` trên snapshot nguồn | Lint 0 ERROR, 2 WARN; decision-log 0 lỗi; scanner không báo lỗi trong 562 tệp tracked. Không coi scanner cơ bản là kiểm toán bí mật đầy đủ. |
| PASS | CI source trên GitHub | Check `checks` của đúng head review thành công: [run 41071035809](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41071035809). CI Linux xanh không phủ nhận lỗi CRLF hoặc thiếu ca backup/runner nêu trên. |
| NOT RUN | Nghiệm thu readiness/runtime của full Compose | `docker compose ... up -d` exit 0, deps/migrate hoàn tất và api/web Started; phần xác minh API ready 200 và runtime container dưới sa_app chưa hoàn thành do giới hạn Docker bên dưới. Không báo nghiệm thu Compose đầy đủ. |
| NOT RUN | Restore, retention, kiểm tải/đồng thời và khai thác advisory | Ngoài lượt review này. |

### Giới hạn Docker và dọn tài nguyên

Sau các test DB thành công và khi khởi chạy đủ stack, Docker bắt đầu không trả
lời cả thao tác `docker ps`. Probe có giới hạn 10 giây bị `ETIMEDOUT`; HTTP
readiness với `curl --max-time 5` trả status **000**. Không đủ bằng chứng quy
nguyên nhân cho mã PR; không coi đây là finding implementation.

Lệnh dọn **chỉ project review** `docker compose -p smart-apartment-review-l0a-2
... down -v` ban đầu cũng timeout 15 giây. Khi kiểm lại cuối lượt, Docker đã
phản hồi: không còn container của project review, chạy lại `down -v` exit **0**
và xóa các volume review. **Đã xác nhận cleanup**, không restart Docker
Desktop/WSL hoặc dừng stack tác giả. Không chạy lại smoke readiness sau cleanup;
phần nghiệm thu runtime Compose ở trên vẫn chưa hoàn thành.

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| DB-RV-01 | ACCEPT | Tái lập đúng: thiếu SELECT sequence. Sau sửa, `pg_dump --role=sa_backup` trên PG 17.10 local exit 0; test mới kiểm `has_table_privilege('sa_backup', …, 'SELECT')` cho mọi bảng và sequence ở `public`. | `apply-roles.mjs`: default privilege SELECT ON SEQUENCES và `GRANT SELECT ON ALL TABLES/SEQUENCES` cho DB đã migrate. CI thêm smoke `pg_dump --role=sa_backup`. Không cấp quyền ghi, giữ NOLOGIN (claude/l0a-2-db-roles@72989204). |
| DB-RV-02 | ACCEPT | Tái lập đúng (`i/lf w/crlf`). Sau sửa, `git ls-files --eol` báo `w/lf attr/text eol=lf`; `db:types:check` up-to-date trên checkout Windows này. Thay đổi kiểu thật vẫn làm `--verify` đỏ vì phép so sánh byte giữ nguyên. | Thêm `.gitattributes` một dòng: `apps/api/src/platform/db/schema.ts text eol=lf`. Ngoài danh sách tệp của brief nhưng thuộc phạm vi công cụ L0A-2; ghi ở PR #28 (claude/l0a-2-db-roles@72989204). |
| DB-RV-03 | ACCEPT | Đúng: test cũ chạy DDL trực tiếp. Nay DDL PoC nằm ở `apps/api/test/db/poc1-migrations/20261030160000_poc1_exclude.sql`, chạy bằng `runner()` của node-pg-migrate dưới `sa_owner` vào schema `poc1`. Test assert runner áp dụng đúng tệp đó, rồi giữ các assertion `23P01` và `42501`; test DB 16/16 PASS. | Sửa `poc1-exclude.test.ts`; dọn schema `poc1` trước và sau (claude/l0a-2-db-roles@72989204). |
| DB-RV-04 | ACCEPT | Tái lập theo đúng ca của reviewer trên bản sao tạm: `.env` có `DB_PORT`, `PORT=53123`, `REVIEW_EXTRA`; sau hai lần chạy cả ba khóa còn nguyên, lần 2 báo "đã đủ, không đổi". | `init-env.mjs` giữ khóa ngoài template ở cuối tệp (commit `fix(platform): tighten DB grants…` trên PR #28). |

Ngoài ra PR #28 đã xử lý review của opus-architect (F1–F10, xem bình luận trong PR), gồm diff dump schema sau hai lần reset trong CI.

## Re-check (reviewer, after fixes)

**Branch + commit SHA re-checked:**
`claude/l0a-2-db-roles@72989204fec19b49e1f33a268ba5725fc704c40b`
(30/10/2026). Đã đọc bốn phản hồi ACCEPT, giữ nguyên phần Author response và
đối chiếu diff của hai commit sửa với snapshot lượt đầu.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| DB-RV-01 | YES | `pg_dump --role=sa_backup` exit 0 trên PG 17.10 thật. Kiểm thêm đường nâng cấp: thu hồi SELECT trên sequence của DB review để tái lập lỗi cũ, chạy lại migration rồi dump đạt. Cả bốn sequence có SELECT=true, USAGE/UPDATE=false; không cần đổi NOLOGIN hoặc cấp quyền ghi. |
| DB-RV-02 | YES | Checkout Windows mới có core.autocrlf=true, schema.ts `i/lf w/lf attr/text eol=lf`; `db:types:check` nguyên bản exit 0. Thêm cột thử vào DB riêng làm check exit 1, diff có tên cột; xóa cột trong finally thì check lại exit 0. Không dùng chuẩn hóa để che thay đổi kiểu thật. |
| DB-RV-03 | YES | Test PoC nay gọi node-pg-migrate runner bằng sa_owner, áp dụng đúng SQL fixture `20261030160000_poc1_exclude`, rồi kiểm EXCLUDE/GRANT với các mã 23P01/42501. Chạy test DB thật đạt, schema `poc1` không còn sau cleanup. Hai reset có schema dump 0 lệch, migration lần sau không có thay đổi. |
| DB-RV-04 | NO | Đã giữ PORT/REVIEW_EXTRA qua hai lần chạy và lần hai không đổi file. Tuy nhiên ca `REVIEW_EXTRA2=synthetic-only` vẫn bị xóa: Node đọc tên biến này hợp lệ, nhưng parser của env:init chỉ nhận `[A-Z_]+`, nên không đưa nó vào danh sách extra để giữ lại. Còn mở mức Low; xem ca tái lập dưới. |

**Tác giả, sau re-check (DB-RV-04):** ACCEPT phần còn lại. Commit `b176710` trên `claude/l0a-2-db-roles` đổi parser sang `^([A-Za-z_][A-Za-z0-9_]*)=`. Kiểm trên bản sao tạm: `.env` có `PORT`, `REVIEW_EXTRA2`, `lower_key`; sau hai lần chạy cả ba còn nguyên, lần hai báo "đã đủ, không đổi". Mục này mức Low nên không chặn merge theo D-092.

### Bằng chứng của lượt re-check

Checkout Windows mới `E:/SmartApartment-recheck-l0a-2`, detached đúng SHA;
Node host **22.18.0**, npm **10.9.3**. Không nâng runtime/gói hoặc sửa code nguồn.
Stack riêng `smart-apartment-recheck-l0a-2`, PostgreSQL **17.10**, cổng host DB
**55435**, API **53002**, web **55175**; biến môi trường tổng hợp riêng, không
dùng DB/volume/cấu hình tác giả. Container API chạy Node **22.23.2**.

| Trạng thái | Lệnh/kiểm tra | Kết quả thực tế và giới hạn |
|---|---|---|
| PASS | `npm ci` | 458 gói từ lockfile; cảnh báo engine host và hai advisory đã biết vẫn còn, không tự nâng gói. |
| PASS | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build` | Cả hai workspace trên checkout mới; không chạy formatter ghi tệp. |
| PASS | `npm run db:reset` hai lần + so schema dump | Cùng cụm PG review; pg_dump cùng bản server, bao gồm owner/quyền; bỏ khóa ngẫu nhiên restrict/unrestrict, 0 lệch. |
| PASS | `npm run db:migrate` sau reset | Không có migration mới. |
| PASS | `pg_dump --role=sa_backup` và ca quyền cũ | Dump exit 0; sau khi thu hồi quyền sequence ở DB review, dump bị chặn đúng lỗi cũ; chạy lại migration khôi phục quyền và dump đạt. |
| PASS | `npm run db:types:check` trên Windows mới | Tệp sinh LF nhờ .gitattributes; exit 0. Ca thêm cột `review_recheck_probe` bị phát hiện (exit 1, diff có tên cột), khôi phục thì exit 0. |
| PASS | `npm test` | API **21/21**, web **1/1**, không skip test DB; gồm **16** test vai/PoC trên PG thật. Runner assertion và các mã lỗi ràng buộc đạt; kiểm catalog sau test cho schema poc1 còn 0. |
| PASS | Scratch env:init hai lần với PORT/REVIEW_EXTRA | Hai khóa ngoài template và DB_PORT còn nguyên; lần hai nội dung file giống hệt và báo “đã đủ, không đổi”. |
| FAIL | Scratch env:init với tên khóa chứa chữ số | Node --env-file nhận REVIEW_EXTRA2, nhưng chạy init-env.mjs thì biến này biến mất; DB-RV-04 còn mở. |
| PASS | Full Compose, readiness và vai runtime | Sau khi deps/migrate/API khởi chạy xong, API `/api/v1/ready` trả 200; proxy qua web cũng 200. Truy vấn bằng DATABASE_URL bên trong container API trả current_user=sa_app, quyền CREATE trên public=false. |
| PASS | Cleanup stack re-check | `down -v` exit 0, xóa đúng container/volume review; giữ stack tác giả. Tracked diff source sạch sau kiểm. |
| PASS | `scripts/check.ps1` trên source | 0 ERROR, 2 WARN; decision-log 0 lỗi; scanner không báo lỗi trong 564 tệp tracked. |
| PASS | CI source của đúng SHA | [Run 41073200434](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41073200434) thành công; không thay cho ca scratch thất bại. |

Probe HTTP đầu tiên bắt đầu khi Compose còn cài deps nên hết thời gian chờ;
đã đợi `up -d` hoàn thành và chạy lại đạt. Không coi lần chờ trước khi API khởi
động là finding. Smoke Compose thiếu ở lượt đầu nay đã có bằng chứng đạt.

**Phần còn lại của DB-RV-04:** `scripts/dev/init-env.mjs:11` dùng biểu thức
`^([A-Z_]+)=(.*)$` để đọc tệp cũ. Bản sửa chỉ giữ các khóa parser đã đọc được,
nên tên hợp lệ có chữ số vẫn bị bỏ. Ca tái lập trên bản sao script/template trong
thư mục tạm, không trên `.env` tác giả:

```dotenv
DB_PORT=55435
PORT=53123
REVIEW_EXTRA2=synthetic-only
```

Kết quả kiểm độc lập:

```json
{"nodeRecognizesKey":true,"portPreserved":true,"extraKeyPreserved":false}
```

Đề nghị parser nhận tên biến hợp lệ có chữ số sau ký tự đầu và bổ sung ca này;
không tăng severity, không tự sửa source hoặc đổi phản hồi ACCEPT của tác giả.

## Needs the user

- Ba Medium đã đóng về kỹ thuật; bằng chứng qua runner đã được bổ sung, không
  cần đề nghị đổi lựa chọn ORM/migration. Không tự gắn APPROVED cho baseline.
- `.gitattributes` là tệp ngoài danh sách gốc, tác giả đã ghi rõ ở PR #28; review
  xác nhận hiệu quả kỹ thuật, không tự thay quyền quyết định ngoại lệ phạm vi.
- DB-RV-04 còn Low: mặc định đề xuất tác giả hoàn thiện parser và ca kiểm; nếu
  DEFER, ghi rõ giới hạn và lý do trong cùng tệp theo quy trình D-092.
- Mọi gate yêu cầu quyết định người dùng vẫn giữ nguyên; không suy ra quyền duyệt
  thay đổi thiết kế từ việc hai agent đồng ý hay từ CI xanh.
- Smoke readiness/runtime Compose và cleanup nay đều đã được kiểm trong re-check,
  không còn mục Docker chưa kiểm của lượt đầu.

## Checkpoint

- **Đã xong:** review và re-check các SHA được ghim; DB-RV-01/02/03 YES,
  DB-RV-04 NO do ca tên biến có chữ số; đã kiểm full Compose và cleanup.
  Chỉ cập nhật tệp review này, giữ nguyên Author response.
- **Quyết định:** không sửa source/APPROVED/queue, không dùng Advisor, không
  merge. Không sửa STATE vì đầu ra review chỉ cho phép tệp này.
- **Còn mở:** phần còn lại mức Low của DB-RV-04 và xử lý theo quy trình; không
  tự suy ra quyền merge hoặc thay quyết định đã duyệt từ kết quả kỹ thuật.
- **Bước tiếp:** push cập nhật PR #30; tác giả xử lý hoặc DEFER rõ DB-RV-04,
  Codex kiểm lại bản sửa tiếp theo nếu có. Không merge trong lượt re-check này.
