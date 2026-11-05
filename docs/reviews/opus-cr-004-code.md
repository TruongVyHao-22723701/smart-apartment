# Review — CR-004 code: buộc đổi mật khẩu (Claude/opus-architect, 05/11/2026)

**Scope:** code CR-004 (D-107) đối chiếu `docs/design/cr-004-forced-password-change.md` rev.1 (C1–C9, NT-F8…F11, Q1–Q8),
`docs/reviews/opus-cr-004.md` (C4-01…12), `docs/design/security-design-v0.1.md` §6/§8/§14.2. Tệp:
`apps/api/src/auth/{auth.guard,auth.service,session.service,auth.controller,auth.dto,auth.config,auth.module,password-policy,password-change-flag}.ts`,
`apps/api/src/auth/admin/admin.service.ts`, `db/migrations/20261105100000_auth_must_change_password.sql`, `db/seed/{data,seed}.mjs`,
`apps/api/test/auth/{password-change,password-policy}.test.ts`, `apps/web/src/features/auth/{ChangePasswordPage.tsx,session.tsx,session-api.ts}`, `apps/web/src/App.tsx`;
đọc thêm `platform/ratelimit/*`, `app.setup.ts`, `platform/errors/validation.ts`.
**Branch + commit SHA reviewed:** `claude/cr-004-code-f61eed@341af4b` (một commit trên `origin/main`).
**Đã chạy:** `npx vitest run test/auth/password-change.test.ts test/auth/password-policy.test.ts` (DB sa-cr004) ⇒ 2 file, 11 test PASS.
**Not reviewed:** test web (`change-password.test.tsx`) chỉ lướt; e2e/thiết bị thật; tệp sinh (schema.ts, openapi.json) không đọc từng dòng.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| C4C-01 | Medium | `apps/api/src/auth/auth.service.ts` ~201–213 (`currentOk`, `newHash`, rồi mới kiểm `locked_until` trong tx); `auth.service.ts:116-138` (khóa do đăng nhập không thu hồi phiên); `auth.controller.ts:78-81` (không `@RateLimit`) | Dò mật khẩu hiện tại không bị đếm khi tài khoản đang khóa tạm. Khi `locked_until > now`, `POST /auth/password` trả 422 nhưng **không** tăng `failed_count`, trong khi argon2 verify vẫn chạy ngoài tx và, nếu đoán **đúng**, còn chạy thêm `hashPassword(new)` ⇒ thời gian phản hồi dài hơn rõ (thêm một lần argon2). Kẻ có phiên bị cướp (không biết mật khẩu) có thể: 5 lần đăng nhập sai để tự khóa tài khoản (khóa qua login không thu hồi phiên), rồi đoán qua `/auth/password` với giới hạn `write` 120/phút ≈ 1 800 lần/15 phút, lặp lại khóa vô hạn, nhận biết đáp án đúng qua thời gian. Ngân sách Q4 (5 lần/15 phút) bị vô hiệu | FACT: thứ tự trong code (verify + hash trước, `if (user.locked_until > now) return invalid` sau, nhánh này không ghi gì); FACT: `rate-limit.config.ts:52` write = 120/60 s, route không có lớp riêng. ASSUMPTION: chênh lệch một lần argon2 (19 MiB, t=2, cỡ chục ms) đo được qua mạng sau vài lần lặp | Kiểm khóa **trước** argon2: nếu `found.locked_until > clock.now()` ⇒ 422 `PASSWORD_INVALID` ngay, không verify, không hash; chỉ băm mật khẩu mới khi `found` không khóa (giữ kiểm lại trong tx như hiện tại). Cân nhắc gắn lớp giới hạn chặt hơn (ví dụ dùng quy tắc `loginAccount` theo user). Thêm test: phiên còn sống + tài khoản khóa do login + mật khẩu hiện tại đúng ⇒ 422, `failed_count`/hash không đổi |
| C4C-02 | Low | `auth.service.ts` ~208–213 (tx của `changePassword`); `admin.service.ts:402,451` (`revoke(…,'role_change')`) | Trong tx không kiểm lại phiên gọi còn sống. Nếu giữa guard và tx có thu hồi phiên không đổi hash/trạng thái (đổi vai trò, đăng xuất ở tab khác), yêu cầu vẫn cấp **phiên mới**. Ít hại (Actor nạp lại vai trò mới), nhưng trái tinh thần "thu hồi = hết" | FACT: tx chỉ khóa `user_account`, so hash/khóa/trạng thái; không đọc `auth_session` theo `session.idHash` | Trong tx, `SELECT 1 FROM auth_session WHERE id_hash = $1 AND revoked_at IS NULL FOR UPDATE`; không có ⇒ 401, không ghi gì |
| C4C-03 | Low | `apps/api/test/auth/password-change.test.ts:346-379` (NT-F10b), :163-181 (NT-F8), :317-344 (NT-F10) | Khoảng trống test: (a) NT-F10b mô phỏng đặt lại bằng SQL thô, không qua `PATCH /accounts/{id}` (không chạy `revoke`+`flag.require` thật), chỉ thử một thứ tự (đặt lại trước); vòng chờ đọc `pg_locks WHERE NOT granted` toàn cục, hết 5 s vẫn đi tiếp ⇒ có thể flaky (ra 422 thay vì 409) khi file test khác chạy song song; (b) NT-F8 không kiểm thứ tự CSRF trước cờ (POST thiếu CSRF khi cờ bật ⇒ phải là `CSRF_INVALID`); (c) không có test cho nhánh khóa với phiên còn sống (C4C-01) | FACT: đọc test; 11 test PASS ở lần chạy này | (a) gọi PATCH thật bằng phiên SYSADMIN khi dòng đang bị giữ, lọc `pg_locks` theo `relation = 'user_account'::regclass`, thất bại rõ nếu hết thời gian chờ; thêm thứ tự "đổi commit trước ⇒ đặt lại thắng, phiên mới 401"; (b) thêm một assert CSRF; (c) như C4C-01 |
| C4C-04 | Low | `apps/web/src/features/auth/session.tsx:77-82`; `ChangePasswordPage.tsx` khối `catch` | Đổi thành công nhưng `api.me()` sau đó lỗi (mạng) ⇒ màn hình hiện lỗi, xóa ô "Mật khẩu hiện tại", `user` vẫn mang cờ. Người dùng nhập lại mật khẩu tạm (đã hết hiệu lực) ⇒ 422 và **bị tính vào khóa tạm** | FACT: luồng code; ASSUMPTION: lỗi mạng sau khi đổi là hiếm | Sau `api.changePassword` thành công, nếu `me()` lỗi thì gọi `reload()`/đặt `must_change_password=false` cục bộ và báo "Đã đổi mật khẩu, đang tải lại", không quay về form |
| C4C-05 | Low | `ChangePasswordPage.tsx:7` (`MIN_LENGTH = 12`); `auth.config.ts:48` (`AUTH_MIN_PASSWORD_LENGTH`) | Web cứng 12 trong khi máy chủ cấu hình được: hạ khóa env thì UI chặn mật khẩu hợp lệ, nâng thì gợi ý sai (máy chủ vẫn chặn đúng) | FACT | Ghi trong `.env.example` "không đặt dưới 12" hoặc để client chỉ kiểm rỗng và hiển thị thông báo 422 của máy chủ |
| C4C-06 | Low | `admin.service.ts:269-270`; `App.tsx` (route `/change-password` chỉ có khi cờ bật); ui-flows dòng 87 (RS-01 "+ đổi mật khẩu") | Không có lối vào "Đổi mật khẩu" tự nguyện cho tài khoản không bị cờ. Thông báo 403 khi Quản trị HT tự đặt lại bảo "Dùng chức năng đổi mật khẩu" nhưng chức năng đó chỉ có qua API. Q7 vì vậy để SYSADMIN không có đường giao diện để thay mật khẩu | FACT: route chỉ đăng ký trong nhánh `user?.must_change_password`; ASSUMPTION: RS-01 có ý gồm cả đổi tự nguyện (văn bản không rõ) | Hỏi người dùng (phạm vi). Mặc định: thêm mục "Đổi mật khẩu" trong shell dùng lại `ChangePasswordPage` (không thêm FR, `POST /auth/password` đã là `session`) |
| C4C-07 | Low | `password-policy.ts:577-579,606-608`; `auth.dto.ts` `MaxLength(1024)` | Nit: nhánh `too_long` không bao giờ tới qua HTTP (DTO đếm đơn vị UTF-16 ≥ code point, trả 400 trước); mục danh sách `vietnam2026` (11 ký tự) không bao giờ khớp vì luật độ dài chạy trước | FACT | Ghi chú hoặc bỏ mục chết; không ảnh hưởng an toàn |

**Đã kiểm, không có finding (FACT, đọc code + test chạy PASS):**
- Guard: thứ tự Origin → phiên → CSRF → cờ → `PolicyGuard` (`auth.guard.ts:70-101`, `auth.module.ts` APP_GUARD theo thứ tự); metadata chỉ đọc ở handler (`reflector.get(…, getHandler())`); test liệt kê đúng 3 route. Route `@Public` chỉ có `health` và `auth/login`; không có SSE/WebSocket/static ngoài Nest ⇒ không thấy đường vòng. Interceptor giới hạn tốc độ chạy sau guard nên không tính khi bị 403 cờ.
- Cờ đọc cùng câu `UPDATE … FROM user_account RETURNING` trong `touch()` (`session.service.ts:65-96`), không cache (C4-09 đã làm).
- Tranh chấp (C4-03): verify ngoài tx, `FOR UPDATE` + so `password_hash` ⇒ 409, không ghi gì; hai lệnh đổi song song ⇒ lệnh sau 409. Không thấy deadlock (đặt lại: advisory → `user_account` → `auth_session`; đổi: `user_account` → `auth_session`; `touch` không khóa `user_account`).
- AUTH-RV-01 (C4-02): thu hồi tường minh ở cả đổi (`revokeAll(…,'password_change')`) và đặt lại (`'password_reset'`), vị từ `>=` giữ làm lớp hai; test FixedClock cùng mốc PASS.
- Khóa (C4-08/Q8): chạm ngưỡng ⇒ thu hồi mọi phiên + `auth.account_temp_locked` (actor null); sai mật khẩu và đang khóa cùng 422 + cùng thông điệp. Luật độ dài/phổ biến chạy trước verify và không tính vào khóa.
- Mật khẩu tạm (C6/C4-01): `randomBytes(24)` base64url (192 bit, 32 ký tự); `Cache-Control: no-store` toàn cục `/api` + trên route; PATCH không dùng Idempotency-Key; audit `account.password_reset` không có before/after; `POST /accounts` băm chuỗi ngẫu nhiên không trả ra; test quét audit/idempotency/log PASS. Logger không ghi body; validation pipe bỏ thông điệp chứa giá trị.
- Tự đặt lại (C4-05/Q7): `accountId === actor.userId` ⇒ 403 `FORBIDDEN` trước tx (id đã chuẩn hóa bằng regex, so chuỗi an toàn).
- Phiên mới (Q5): cookie `__Host-` + CSRF mới, 200 `{ csrf_token, must_change_password: false }`; web cập nhật CSRF trong bộ nhớ và `generation`.
- Chính sách (C4-06): NFC rồi đếm code point; so "khác mật khẩu hiện tại" sau NFC; tối đa 1024; danh sách viết tay, không thêm gói.
- Migration `NOT NULL DEFAULT false`, timestamp sau migration mới nhất trên `origin/main` (20261101100000); seed đúng một tài khoản cờ `true` có test (Q6). Web: cờ bật ⇒ mọi đường dẫn về `/change-password`, có đăng xuất; 403 `PASSWORD_CHANGE_REQUIRED` ⇒ nạp lại phiên.
- Ghi chú rebase: `origin/main` đã có S04 (ntf); `SessionInfo` thêm trường bắt buộc, hai literal cũ đã sửa; test "đúng 3 route" sẽ tự bao các controller ntf sau rebase.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| C4C-01 | ACCEPT | Đọc code: đúng, nhánh khóa chạy sau argon2 và không đếm. Đã sửa: `changePassword` trả 422 ngay khi `found.locked_until > now`, trước verify và hash (không còn chênh thời gian); giữ kiểm lại trong tx. Test mới `C4C-01` (phiên sống + khóa + mật khẩu đúng/sai ⇒ 422, `failed_count`/hash/cờ không đổi) PASS | Giới hạn tốc độ riêng theo user: DEFER (khóa tạm chặn dò, Q4 giữ nguyên 5 lần/15 phút) |
| C4C-02 | ACCEPT | Đã thêm trong tx `SELECT … FOR UPDATE` trên `auth_session` theo `session.idHash`, `revoked_at IS NULL`; không có ⇒ 401, không ghi gì | `auth.service.ts` |
| C4C-03 | ACCEPT một phần | (b) đã thêm assert CSRF trước cờ vào NT-F8; (c) đã có test C4C-01. (a) DEFER: NT-F10b giữ mô phỏng bằng SQL vì `PATCH` thật đã được test ở NT-F9 (revoke + cờ); vòng chờ `pg_locks` có thể flaky khi chạy song song | Nếu CI flaky: lọc theo `relation = 'user_account'` và đi qua `PATCH` thật |
| C4C-04 | ACCEPT | `session.changePassword`: nếu `me()` lỗi sau khi đổi thành công thì gọi `reload()` thay vì ném lỗi, form không quay lại | `session.tsx` |
| C4C-05 | DEFER | Mặc định 12 trùng máy chủ; máy chủ là nguồn quyết định và thông báo 422 của nó được hiển thị. Chỉ lệch khi đổi env khi triển khai | Ghi nhận; sửa nếu có người đổi `AUTH_MIN_PASSWORD_LENGTH` |
| C4C-06 | DEFER | Ngoài phạm vi CR-004 đã duyệt (D-107, không thêm FR/màn hình mới); thuộc quyết định phạm vi của người dùng. API `POST /auth/password` đã dùng được cho mọi tài khoản | Đưa vào "Needs the user", mặc định: PR nhỏ kế tiếp thêm mục "Đổi mật khẩu" trong shell |
| C4C-07 | ACCEPT | Đã bỏ mục chết `vietnam2026`; nhánh `too_long` giữ làm phòng thủ (DTO chặn trước) | `password-policy.ts` |

## Re-check (reviewer, after fixes)
Re-checked at `claude/cr-004-code-f61eed@38f7320` (rebase trên `main` gồm S04). Chạy lại `password-change.test.ts` + `password-policy.test.ts`: 12/12 PASS.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| C4C-01 | YES | `auth.service.ts:211`: `found.locked_until > clock.now()` ⇒ 422 trước `verifyPassword`/`hashPassword`; kiểm lại trong tx (dòng 224) vẫn giữ. Test `C4C-01` dùng mật khẩu đúng và sai khi đang khóa: 422 cả hai, `failed_count`/hash/cờ không đổi. Không còn đoán miễn phí, không còn chênh thời gian khi đúng. Phần giới hạn tốc độ riêng: DEFER chấp nhận được, vì đã chặn ở khóa |
| C4C-02 | YES | `auth.service.ts:226-233`: trong tx `SELECT … FROM auth_session WHERE id_hash = … AND revoked_at IS NULL FOR UPDATE`, không có ⇒ `gone` (401), không ghi gì. Thứ tự khóa `user_account` → `auth_session` giống đặt lại/`revokeAll`; `touch()` không khóa `user_account` ⇒ không thấy vòng deadlock |
| C4C-03 | YES-DEFER-OK | (b) NT-F8 đã có assert `CSRF_INVALID` khi POST thiếu token lúc cờ bật (test dòng 175-182); (c) có test C4C-01. (a) DEFER chấp nhận được: NT-F9 đã đi qua `PATCH` thật (revoke + cờ); vòng chờ `pg_locks` vẫn có thể flaky, xử lý khi CI báo |
| C4C-04 | YES | `session.tsx:77-87`: `me()` lỗi sau khi đổi thành công ⇒ `reload()`, không ném lỗi về form. Ca biên còn lại (cả lần nạp lại cũng lỗi mạng ⇒ form hiện lại) hiếm, không giữ finding |
| C4C-05 | YES-DEFER-OK | Máy chủ là nơi quyết định và thông báo 422 được hiển thị; chỉ lệch khi đổi env. Chấp nhận |
| C4C-06 | YES-DEFER-OK | Đúng là ngoài phạm vi CR-004 đã duyệt; để người dùng quyết (mục Needs the user) |
| C4C-07 | YES | `vietnam2026` đã bỏ (grep = 0); giữ `too_long` làm lớp phòng thủ là hợp lý |

Kết luận re-check: không còn finding High/Medium mở.

## Needs the user
- C4C-06: có thêm lối "Đổi mật khẩu" tự nguyện trong giao diện cho mọi vai trò (dùng lại màn hình CR-004, API đã có)? **Mặc định: có, trong PR này hoặc PR nhỏ kế tiếp.**

## Checkpoint
Done: review `@341af4b`, 7 finding (1 Medium, 6 Low), test CR-004 chạy 11/11 PASS. Decisions: không. Open: C4C-01 phải sửa trước merge (Medium, D-110);
C4C-06 chờ người dùng. Next: tác giả trả lời từng dòng, sửa C4C-01 (+ test), opus re-check.
