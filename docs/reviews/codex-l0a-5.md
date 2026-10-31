# Review — xác thực và phiên / L0A-5 (Codex, 31/10/2026)

**Cập nhật re-check 31/10/2026:** đã kiểm phản hồi DEFER của tác giả cho
AUTH-RV-01. Giới hạn code còn nguyên, được bàn giao cho `T08-L0B-1`; không
ghi nhận là đã sửa. Các kết quả chạy và tham vấn ở lượt review đầu bên dưới
là lịch sử; lượt re-check này không dùng Advisor hay gọi model khác (D-096).

**Scope:** PR [#34](https://github.com/TruongVyHao-22723701/smart-apartment/pull/34),
chỉ delta L0A-5 so với bản L0A-3 đã re-check: `auth/**`, migration AUTH/IAM,
wiring, cookie/CSRF, cấu hình môi trường, dependency trực tiếp và test liên quan.
**Branch + commit SHA reviewed:**
`claude/l0a-5-auth@70f5db2fd991a2f942a2b12d2b91d3ac0109d956`.
**Base reviewed separately:**
`claude/l0a-3-platform@b9dd9eec6e835007e294cb64a4802f4111da9f9c`,
đã re-check YES hai finding ở báo cáo `codex-l0a-3.md` / PR #33.
**Not reviewed:** Policy L0A-6, quản trị/đổi/reset mật khẩu, RES, rate limit,
TLS/proxy triển khai thật và frontend đăng nhập chưa có trong scope PR này.
**Rule:** không sửa code tác giả/APPROVED/queue, không merge. Giữ bước tác giả
trả lời và Codex kiểm lại theo yêu cầu người dùng.

Đối chiếu brief T08-L0A-5; ADR §6; security §6, §8, NT-F1…F7; api-contract §8.1;
DBML IAM và D-093. Đã tham vấn Advisor **GPT-6 Astra** chỉ đọc, sau đó Codex tự
kiểm chứng trên PostgreSQL thật. Không thấy High/Medium trong phạm vi này;
có **1 Low** cần trả lời/handoff. Đây không phải phê duyệt merge hoặc nghiệm
thu toàn bộ nền bảo mật của L0A.

## Findings

| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| AUTH-RV-01 | Low | `apps/api/src/auth/session.service.ts:83`; `apps/api/test/auth/auth.test.ts:315` | Predicate `s.created_at >= u.password_changed_at` không thu hồi phiên đã tồn tại nếu lần đổi mật khẩu có cùng giá trị timestamp. Test hiện tăng Clock một phút nên không bắt biên bằng nhau. Chưa có endpoint đổi/reset mật khẩu trong PR, nên chưa thấy đường khai thác qua login/logout/me; không nâng thành blocker của L0A-5. | **FACT:** probe FixedClock T: login → đổi hash và đặt `password_changed_at=T` → cookie trước đổi mật khẩu gọi `/auth/me` vẫn 200, assertion 401 FAIL. Thao tác đổi mật khẩu trong probe là cập nhật SQL trực tiếp, không phải API đang có. | Tác giả xác nhận giới hạn và handoff cho task chứa đổi/reset mật khẩu (L0B-1): thu hồi phiên hiện hữu trong cùng giao dịch đổi mật khẩu và giữ regression cho timestamp bằng nhau. Ghi rõ cách xử lý phiên mới nếu muốn giữ đăng nhập. Không sửa đơn thuần `>=` thành `>` vì sẽ có thể loại nhầm phiên mới cùng timestamp. DEFER có task đích và tiêu chí kiểm rõ là phương án phù hợp phạm vi hiện tại. |

## Bằng chứng độc lập

### AUTH-RV-01 — cùng timestamp

1. Dựng Nest app thật với `Clock = FixedClock(T)`; tài khoản tổng hợp có hash
   Argon2 và `password_changed_at` trước T.
2. Đăng nhập HTTP thành công, giữ cookie phiên. Không tăng Clock.
3. Test cập nhật `password_hash` mới và `password_changed_at = clock.now()`
   trong DB, mô phỏng hai thao tác có cùng timestamp millisecond.
4. Gọi `GET /api/v1/auth/me` với cookie cũ: **200**, trong khi phép thử thu hồi
   kỳ vọng **401**. Predicate bằng nhau giải thích trực tiếp kết quả này.

Không kết luận có endpoint đổi mật khẩu hở trong PR hiện tại, không tự thêm
endpoint đó vào L0A-5 và không thay quyết định APPROVED. Đây là giới hạn cần
giữ khi ghép nền phiên vào luồng quản trị/đổi mật khẩu sau này.

### NT-F2 — dừng và tạo tiến trình API mới

Test sẵn có đóng/dựng lại Nest app trong cùng process; lời mô tả mới của tác
giả đã nêu đúng giới hạn đó. Codex bổ sung phép kiểm độc lập với mã đã build:

- Tạo ba tài khoản tổng hợp riêng: một có phiên sống, một đã logout, một bị
  khóa bởi năm lần sai; mọi thao tác qua HTTP API.
- Chạy `node apps/api/dist/main.js` trong tiến trình con, dừng bằng SIGTERM,
  chờ process kết thúc rồi spawn tiến trình khác với cùng DB/cấu hình.
- Xác minh PID khác và hành vi sau restart; không dùng Nest testing module
  để thay cho bước restart này.

Kết quả JSON an toàn (không cookie, mã CSRF, mật khẩu hoặc tên đăng nhập):

```json
{"differentPid":true,"afterRestart":{"live":200,"revoked":401,"locked":401},"dbStoresSessionHash":true,"noSensitiveProcessLog":true}
```

Khóa tạm và phiên thu hồi sống qua restart process thật tại bản đã review;
phiên hợp lệ không tự mất. DB chứa SHA-256 của mã phiên, không mã gốc; quét log
hai process không thấy mật khẩu tổng hợp, token phiên/CSRF hoặc login_id thử.
Khuyến nghị tác giả đưa phép kiểm process này vào regression lâu dài. Không
coi thiếu phép thử đó trong test gốc là Medium vì hành vi đã được kiểm chứng.

## Nhận xét riêng cho 7 mục PROPOSAL của PR #34

| Mục | Đối chiếu và nhận xét |
|---|---|
| 1. 401 chung khi login thất bại | D-093 đã chốt, không còn là câu hỏi mở. Code trả cùng code/thông điệp cho tên sai, mật khẩu sai, khóa tạm và tài khoản không active. Test timing chỉ là smoke, không phải chứng minh không có mọi side channel. CR đồng bộ api §3/ui-flows vẫn để L0A-13 như quyết định. |
| 2. CSRF token theo phiên | Cơ chế thực tế là synchronizer token: DB giữ hash, header được băm và so sánh constant-time; cookie đọc được chỉ giúp FE lấy token. Không gọi là double-submit. Guard kiểm Origin/Sec-Fetch-Site trước xử lý unsafe request; login miễn token phiên nhưng vẫn qua kiểm origin. Phù hợp thiết kế session/CSRF hiện có. |
| 3. HMAC login-id và IP | Dùng HMAC-SHA-256 với `AUTH_HASH_KEY`, env:init sinh khóa dev; cấu hình đòi ≥32 byte hex, không có khóa thật commit. `login_attempt` không lưu tên nhập sai/IP thô. `user_account.login_id` chuẩn vẫn lưu rõ theo DBML; không diễn giải yêu cầu che log/attempt thành việc bỏ cột định danh đã thiết kế. Quản lý khóa triển khai/rotation chưa được nghiệm thu ở đây. |
| 4. FK chưa có trong DBML | Kiểm DBML không có Ref cho `idempotency_key.user_id` và `user_account.created_by`; không tự thêm ràng buộc đó. `person`/`unit` chưa có thì FK tương ứng chờ RES; building và actor audit đã có ràng buộc. Đây không phải quyền bỏ FK ở các lát sau. |
| 5. valid_to bao gồm | D-093 đã chốt. CHECK cho `valid_to >= valid_from`; `/me` dùng ngày Việt Nam và `valid_to >= today`; test vai kết thúc hôm nay vẫn được trả, vai đã hết/chưa tới bị loại. Không tự sửa DBML APPROVED trong review. |
| 6. `/auth/me` chưa trả căn | RES chưa triển khai; ghi nhận giới hạn theo S01, không tạo căn giả hoặc suy quyền cư trú từ vai RESIDENT. Policy/phạm vi thật vẫn là L0A-6/S01. |
| 7. Rate limit theo IP để L0B | Đúng phân chia brief; không coi đã có rate limit chỉ vì có khóa tạm tài khoản. Trust proxy/TLS và giới hạn theo IP còn ở L0B-3/L0B-11 như handoff opus; không cho nhiều replica vượt ADR-P13. |

## Validation

Chạy trên image đã ghim **Node 22.23.2**, **PostgreSQL 17.10**, project Compose
riêng `sa-review-l0a-five`, cổng 55437. Không reset DB/đổi `.env` của Claude.
Chỉ cài lockfile đã duyệt; bốn gói trực tiếp thêm là argon2 0.45.1,
cookie-parser 1.4.7, helmet 8.3.0, @types/cookie-parser 1.4.10, khớp D-089.

| Trạng thái | Lệnh / phép kiểm | Kết quả, giới hạn |
|---|---|---|
| PASS | `npm ci --no-audit --no-fund` trong image chuẩn | Cài đúng lockfile, không thêm/sửa gói. |
| PASS | `npm run db:reset` | 5 migration chạy trên DB sạch, gồm AUTH/IAM và FK actor audit. |
| PASS | `npm run db:migrate`, `npm run db:types:check` | Lần kế tiếp không migration mới; Kysely schema khớp DB. |
| PASS | `npm run lint`, `typecheck`, `format:check`, `deps:check`, `build` | Source gốc đạt; deps kiểm 38 module/95 cạnh. |
| PASS | `npm test` | API **64/64**, web **1/1**, DB test không skip. Auth **13/13** bao gồm NT-F1…F7, expiry, relogin, thay password_changed_at ở timestamp khác, NFC và 20 lần sai song song. Có MaxListenersExceededWarning trong test HTTP; không có assertion lỗi, chưa có bằng chứng đó là lỗi production. |
| PASS | Probe restart process thật từ build | Hai PID khác; phiên sống200/thu hồi401/khóa401; DB chỉ hash token; không giá trị nhạy cảm trong log process. |
| FAIL (probe biên) | `vitest run test/auth/review-boundary.test.ts --reporter=verbose` trong worktree kiểm thử | 1/1 assertion FAIL: cùng timestamp thì phiên cũ200, kỳ vọng401; bằng chứng AUTH-RV-01, không nhập vào kết quả baseline. |
| PASS (CI tác giả) | [Run 41106872691](https://github.com/TruongVyHao-22723701/smart-apartment/actions/runs/41106872691) | `checks` SUCCESS tại đúng SHA đã ghim. |
| PASS | `scripts/check.ps1` trên source sau dọn scratch | Doc lint 0 ERROR/2 WARN có sẵn; decision-log 0 lỗi; secret scan 609 tệp sạch. |
| PASS | `scripts/check.ps1`, `declog.py check`, `trace_lint.py docs`, `git diff --check` trên nhánh báo cáo | 0 ERROR, 2 WARN process-catalog có sẵn; decision-log 0 lỗi; secret scan 566 tệp sạch; diff sạch. |
| PASS | Dọn môi trường riêng | Xóa source/test probe; `git status --short` sạch. `docker compose -p sa-review-l0a-five down -v` thành công; không đụng project Compose chính. |

Không chạy E2E trình duyệt/TLS thật, test mọi tình huống proxy hoặc benchmark
an toàn thời gian ở tải production; các kiểm hiện tại không chứng minh các
phạm vi đó. Khung guard ở đây kiểm phiên; không thay Policy phân quyền L0A-6.

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| AUTH-RV-01 | DEFER | **FACT:** đúng, `>=` giữ phiên tạo cùng mốc với `password_changed_at`; L0A-5 chưa có đường đổi/reset mật khẩu nên chưa khai thác được. Đồng ý không đổi sang `>` (sẽ loại nhầm phiên mới cùng mốc). | Task đích `T08-L0B-1` (quản trị tài khoản) và mọi task có đổi/reset mật khẩu: trong cùng giao dịch đổi mật khẩu phải `UPDATE auth_session SET revoked_at` cho mọi phiên hiện có của user (trừ phiên vừa đổi nếu muốn giữ đăng nhập), đặt `password_changed_at` bằng `Clock`; regression: login ở T → đổi mật khẩu ở cùng T → cookie cũ 401. Sẽ ghi vào checkpoint STATE.md và danh sách handoff ở L0A-13. |

## Re-check (reviewer, after fixes)

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| AUTH-RV-01 | NO | Đã kiểm phản hồi DEFER: có task đích `T08-L0B-1`, thao tác thu hồi phiên trong cùng giao dịch và regression login ở T → đổi mật khẩu ở cùng T → cookie cũ 401. Handoff đã có trong `docs/poc/poc-results-v0.1.md`, mục “Bàn giao cho lát sau”. Code chưa sửa; finding Low tiếp tục theo dõi ở task đích, không phải finding đã fixed. |

### Bằng chứng re-check ngày 31/10/2026

**Branch + commit SHA re-checked:**
`origin/main@eff05ae6625d020c7ced8bb3e44f58a85a960369`.
Lượt này chỉ kiểm phản hồi và việc bàn giao AUTH-RV-01; không review lại toàn
bộ L0A-5 hay các module mới trên main. Giữ nguyên Author response của tác giả.

- **FACT:** `git diff --exit-code` giữa bản L0A-5 đã review (ghi ở đầu báo cáo)
  và bản main trên, giới hạn ở `session.service.ts` và `auth.test.ts`, exit 0:
  hai tệp không đổi. Predicate vẫn là `>=`; test mật khẩu vẫn tăng Clock một
  phút. Không có bản sửa biên timestamp để nghiệm thu trong lượt này.
- **FACT:** `auth.controller.ts` chỉ có `POST login`, `POST logout`, `GET me`;
  `auth.service.ts` gọi revoke khi đăng nhập lại/đăng xuất, chưa có endpoint
  đổi/reset mật khẩu. Không suy ra rằng các luồng mật khẩu tương lai đã an toàn.
- **FACT:** Author response nêu rõ task đích và tiêu chí kiểm. Danh sách bàn
  giao L0A-13 đã giữ AUTH-RV-01 → `L0B-1`; plan có `T08-L0B-1` quản trị tài
  khoản/vai trò. `STATE.md` chưa có dòng AUTH-RV-01 riêng như lời hẹn của tác
  giả; không coi dòng đó là đã cập nhật. Báo cáo này và handoff L0A-13 giữ
  việc cần làm; phạm vi re-check không cho sửa STATE.
- **Kết luận của reviewer:** phản hồi DEFER đáp ứng phương án đã đề nghị ở
  finding gốc (Low, chưa có luồng đổi/reset mật khẩu). Vòng phản hồi/re-check
  đã xong; nghĩa vụ sửa và test biên còn ở task đích trước khi nghiệm thu luồng
  mật khẩu. Không nới yêu cầu thu hồi phiên của security §6 hoặc duyệt scope mới.

| Trạng thái | Kiểm tra trong lượt re-check | Kết quả / giới hạn |
|---|---|---|
| PASS | Đối chiếu diff hai tệp liên quan, controller/service, Author response, handoff L0A-13 và plan | Xác nhận giới hạn chưa sửa, có task đích và tiêu chí kiểm; không xác nhận code fixed. |
| PASS | `scripts/check.ps1`, `declog.py check`, `trace_lint.py docs`, `git diff --check` | Doc lint 0 ERROR/2 WARN có sẵn ở process-catalog; decision-log 0 lỗi; secret scan 662 tệp sạch; diff không lỗi khoảng trắng. |
| NOT RUN | Chạy lại probe DB, `npm ci`, lint/typecheck/test/build ứng dụng | Không thay code, dependency hoặc test; không chạy lại các kiểm tra lịch sử. Không đưa kết quả lượt đầu thành kết quả chạy mới. |

## Needs the user

- Không đề nghị đổi quyết định D-093 hoặc phạm vi L0A. AUTH-RV-01 liên quan
  thu hồi phiên: mặc định nhận giới hạn và handoff rõ cho luồng đổi/reset mật
  khẩu trước khi luồng đó được nghiệm thu. Nếu muốn nới quy tắc thu hồi đã có
  trong baseline thì cần quyết định riêng, không suy ra từ severity Low.
- Không có High/Medium mở của review này. Phản hồi DEFER đã được kiểm lại;
  AUTH-RV-01 vẫn là Low cần xử lý ở task đích. GitHub ghi #34 và #36 đã merge
  trước lượt re-check này; lượt này chỉ mở PR cập nhật báo cáo, không merge.
  Không coi phản hồi của hai agent hoặc CI xanh là quyền duyệt mới.

## Checkpoint

- **Đã xong:** review gốc và re-check phản hồi DEFER AUTH-RV-01; xác nhận
  handoff L0A-13 → L0B-1. Lượt re-check trực tiếp đối chiếu source/tài liệu,
  không gọi Advisor/model khác. Một Low được hoãn, không High/Medium mở.
- **Quyết định:** chỉ viết tệp review này; không sửa code/APPROVED/queue/STATE,
  không thêm gói, không merge. Checkpoint thay dòng STATE vì phạm vi queue
  chỉ cho tệp báo cáo review.
- **Còn mở:** AUTH-RV-01 chưa sửa code; phải thu hồi phiên nguyên tử và test
  timestamp bằng nhau khi triển khai đổi/reset mật khẩu ở L0B-1. STATE chưa
  có dòng riêng như lời hẹn; handoff đã có trong báo cáo và L0A-13.
- **Bước tiếp:** người rà xem PR cập nhật re-check; người làm L0B-1 giữ tiêu
  chí cookie cũ 401 ở cùng T và dẫn lại AUTH-RV-01 khi nghiệm thu. Không merge.
