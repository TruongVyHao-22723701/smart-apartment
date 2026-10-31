# Review — CR-004 buộc đổi mật khẩu sau khi đặt lại (Claude/opus-architect, 31/10/2026)

**Scope:** `docs/design/cr-004-forced-password-change.md` (toàn bộ, C1–C9, NT-F8…F11, Q1–Q6), đối chiếu với
`docs/design/security-design-v0.1.md` §6, §8, §14.2; `docs/design/api-contract-v0.1.md` §3, §5, §8.1;
`docs/design/dbml/smart-apartment.dbml` `user_account`; `docs/design/permission-matrix.json` (`account.manage`);
code `apps/api/src/auth/{auth.guard,auth.service,session.service,auth.controller,auth.module,password,auth.config,auth.dto}.ts`,
`apps/api/src/auth/policy/policy.guard.ts`, `apps/api/src/platform/idempotency/idempotency.service.ts`,
`apps/api/src/platform/logging/logger.params.ts`; `docs/reviews/codex-l0a-5.md` (AUTH-RV-01);
`docs/handoff/codex/queue-l0b.md` §3.3 trên `origin/claude/queue-l0b-1-reset`.
**Branch + commit SHA reviewed:** `claude/cr-004-password-change@3c956dc` (3c956dc5053ff7d2a577fb981bfacd65cca3eeac).
**Not reviewed:** code L0B-1 của Codex (chưa có trên nhánh này); `ui-flows-v0.1.md` ngoài dòng 87; seed; e2e. Không chạy test.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| C4-01 | High | CR-004:29 (C2), :33 (C6), :74 (Q2); api-contract:120; `idempotency.service.ts:95-100` | Q2 bật cờ cho tài khoản mới tạo qua `POST /accounts`, nhưng CR không nói mật khẩu ban đầu từ đâu ra. Nếu làm như C6 (máy chủ sinh, trả trong thân phản hồi) thì `POST /accounts` có Idem = `I`, và `IdempotencyService.complete` lưu nguyên thân phản hồi dạng JSON vào `idempotency_key.response_body` trong 24 giờ: mật khẩu rõ nằm trong DB và trong bản `pg_dump` hằng ngày (D-098). Như vậy vi phạm AC NFR-01 ("mật khẩu không xuất hiện ở … DB dạng rõ") và NT-F7, đồng thời mâu thuẫn với câu "không lưu rõ" của C6. Queue §3.3 cũng chỉ gọi `PasswordChangeFlag.require` ở `PATCH`, không gọi ở `POST /accounts`, nên khi CR-004 có hiệu lực, tài khoản mới vẫn không bị buộc đổi | FACT: `complete()` ghi `response_body: JSON.stringify(body)`; api §8.1 dòng 120 `POST /accounts` = `I`; queue §3.3 dòng 79–80 chỉ nói về `PATCH`. ASSUMPTION: L0B-1 sẽ dùng `IdempotencyService` cho `POST /accounts` như hợp đồng quy định | Ghi rõ trong C2/C6: (a) mật khẩu ban đầu do máy chủ sinh, giống lúc đặt lại; (b) thân phản hồi lưu vào kho idempotency **bỏ trường mật khẩu tạm**; khi phát lại thì trả bản không có mật khẩu kèm hướng dẫn "đặt lại nếu mất"; thêm test quét `idempotency_key` để chắc không có mật khẩu (mở rộng NT-F7); (c) queue §3.3 yêu cầu gọi `require` cả ở `POST /accounts` |
| C4-02 | Medium | CR-004:32 (C5), :45 (NT-F11); queue §3.3:79; `session.service.ts:83`; `codex-l0a-5.md:31,114` | Cả C5 lẫn bước đặt lại trong queue §3.3 đều chỉ dựa vào vị từ `s.created_at >= u.password_changed_at` để vô hiệu phiên cũ. Đây đúng là lỗ AUTH-RV-01: phiên tạo cùng mốc thời gian vẫn sống. Hướng xử lý đã thống nhất ở review L0A-5 là `UPDATE auth_session SET revoked_at` tường minh cho mọi phiên của user trong cùng transaction, không đổi `>=` thành `>`. Viết như CR hiện tại thì test biên NT-F11 dùng `FixedClock` sẽ FAIL | FACT: probe ở `codex-l0a-5.md:31` (cùng mốc T ⇒ `/auth/me` 200); dòng 114 ghi cách sửa đã được chấp nhận | Trong C5 và trong bước đặt lại: thu hồi tường minh mọi phiên của user (`revoked_reason` = `password_change` / `password_reset`) **trước** khi cấp phiên mới, rồi giữ vị từ làm lớp thứ hai; NT-F9 thêm biên cùng mốc |
| C4-03 | Medium | CR-004:32 (C5) | Không nêu cách xử lý tranh chấp giữa người dùng đổi mật khẩu và Quản trị HT đặt lại. Nếu argon2 kiểm `current_password` xong rồi mới ghi đè mà không đọc lại dòng (khóa dòng) và so hash, thì tình huống sau có thể xảy ra: Quản trị HT vừa đặt lại (ví dụ vì nghi lộ mật khẩu), sau đó lệnh đổi của người dùng commit đè lên hash mới và tắt cờ. Lần đặt lại bị mất mà không ai biết | FACT: `auth.service.ts:160-170` cho đăng nhập đã chạy verify ngoài transaction, sau đó `forUpdate()` rồi kiểm `sameHash`; C5 không yêu cầu làm như vậy | Ghi vào C5: verify ngoài transaction; trong transaction `SELECT … FOR UPDATE`, so `password_hash` với hash đã verify, khác thì trả 409 `STATE_CONFLICT` (hoặc 422 `PASSWORD_INVALID`); thêm NT cho đặt lại và đổi chạy đồng thời |
| C4-04 | Medium | CR-004:34 (C7); queue §3.3:79; security §8:242 | Tên audit mâu thuẫn với tài liệu APPROVED. Security §8 đã có `account.password_reset` (nhóm Cư dân/quyền, FR-AUTH-07), trong khi CR và queue dùng `auth.password_reset`. Hai tên cho cùng một sự kiện làm hỏng truy vấn audit và test | FACT: security-design dòng 242 liệt kê `account.create`, `.lock`, `.unlock`, `.password_reset` | Dùng `account.password_reset` đã duyệt; chỉ thêm `auth.password_changed` vào nhóm Bảo mật; sửa queue §3.3 trước khi Codex code L0B-1 |
| C4-05 | Medium | CR-004:29, :33; permission-matrix `account.manage` = QT | CR không chặn Quản trị HT tự đặt lại mật khẩu của chính mình qua `PATCH /accounts/{id}`. Đường này bỏ qua bước kiểm `current_password` của `POST /auth/password`: ai cướp được phiên SYSADMIN (không biết mật khẩu) có thể tự đặt lại, lấy mật khẩu tạm, đổi mật khẩu, và chiếm hẳn tài khoản quản trị, đồng thời khóa chủ thật ra ngoài | FACT: chỉ QT có `account.manage` (permission-matrix dòng 738); CR và queue không có luật `id ≠ caller`. ASSUMPTION: chưa có code L0B-1 nào chặn việc này | Từ chối đặt lại khi `id = người gọi` (422, ví dụ `REASON_REQUIRED`, hoặc mã mới; hướng dẫn dùng "Đổi mật khẩu"); thêm NT. Đây là luật bảo mật mới ⇒ cần người dùng xác nhận |
| C4-06 | Low | CR-004:32 (C5); `password.ts`, `auth.config.ts`, `auth.dto.ts:16-20`; security §6 dòng "Mật khẩu" | C5 viết "chính sách hiện hành (độ dài tối thiểu (12), SR-03)", nhưng code chưa có chính sách độ dài nào (queue §3.3 cũng nhắc "chính sách độ dài của `password.ts`" vốn không tồn tại). C5 bỏ phần "kiểm danh sách mật khẩu phổ biến" mà security §6 có ghi, và không đặt độ dài tối đa cho `new_password` (argon2 trên chuỗi rất dài) | FACT: `password.ts` và `AuthConfig` không có min length; `LoginDto.password` có `MaxLength(1024)` | Ghi là chính sách **mới**: khóa cấu hình (ví dụ `AUTH_MIN_PASSWORD_LENGTH` = 12), đo sau NFC, `MaxLength(1024)`; danh sách phổ biến dùng tệp viết tay nhỏ (không thêm gói) hoặc ghi rõ là hoãn |
| C4-07 | Low | CR-004:61 (§4) | Câu "buộc đổi chặn Quản trị HT đăng nhập thay người dùng" nói quá. Quản trị HT vẫn có thể đăng nhập trước bằng mật khẩu tạm rồi tự đổi; audit khi đó ghi `auth.password_changed` với người thực hiện là chủ tài khoản. Cờ chỉ ngăn việc dùng lâu dài mà người dùng không biết | ASSUMPTION (suy luận từ luồng C2–C5) | Ghi đây là rủi ro còn lại; audit `auth.password_changed` kèm `correlation_id` và `ip_hash` phiên để đối chiếu; người dùng thật sẽ phát hiện vì đăng nhập thất bại |
| C4-08 | Low | CR-004:32 (C5), :76 (Q4) | Q4 hợp lý. Tuy vậy khi chạm ngưỡng khóa qua `/auth/password`, phiên đang dùng vẫn sống (`touch()` không xét `locked_until`), nên kẻ cướp phiên giữ được phiên đó. CR cũng chưa nói có ghi `auth.account_temp_locked` như lúc đăng nhập hay không | FACT: `session.service.ts:63-87` không kiểm `locked_until`; `auth.service.ts:198-205` ghi audit khóa | Khi chạm ngưỡng từ `/auth/password`: thu hồi mọi phiên của user và ghi `auth.account_temp_locked` (người thực hiện = hệ thống) |
| C4-09 | Low | CR-004:31 (C4), :32 (C5) | (a) Đổi mật khẩu trả 204 + Set-Cookie, còn đăng nhập trả `csrf_token` trong thân; SPA phải đọc cookie `__Host-sa_csrf`. (b) Chưa nói kiểm cờ đứng trước hay sau CSRF. (c) Chưa nói `@AllowWhilePasswordChange()` chỉ đọc ở mức handler hay cả class | FACT: `auth.controller.ts:153-165`; `auth.guard.ts:75-77` | Trả 200 `{ csrf_token, must_change_password: false }`; kiểm cờ **sau** CSRF; chỉ đọc metadata ở handler; thêm test liệt kê route để chắc chỉ đúng 3 route mang metadata này |
| C4-10 | Low | CR-004:26-36 (cột "Tài liệu bị sửa") | Còn thiếu tài liệu bị ảnh hưởng: security §16 (SEC-02 đóng/cập nhật); data-model §9 (mật khẩu tạm = SECRET, không vào idempotency/audit/log); api §5 (loại trừ thân phản hồi chứa mật khẩu); `poc-results-v0.1.md:117` (đích AUTH-RV-01); queue §3.3 (C4-01/02/04); `STATE.md`. Phía web: mật khẩu tạm không đưa vào cache React Query hay bộ nhớ lâu dài; DTO dùng `format: 'password'`, không có `example` | FACT: grep trên các tệp nêu trên; `logger.params.ts` không log body (đã an toàn) | Bổ sung các tệp trên vào bảng C1–C9 |
| C4-11 (mới) | Low | queue §3.3 (`origin/claude/queue-l0b-1-reset@a220961`), dòng "Đặt lại mật khẩu"; CR-004:76, :81 (Q2, Q7) | Queue §3.3 đang giao cho Codex (L0B-1) làm luôn hai luật mà người dùng chưa quyết: cấm tự đặt lại (Q7) và `POST /accounts` không trả mật khẩu (Q2/C4-01). Cả hai là mặc định an toàn và có ghi PROPOSAL. Nhưng nếu người dùng bác Q7, code và NT-F9b của L0B-1 phải gỡ, mà queue chưa nói cách gỡ | FACT: queue §3.3 ghi "PROPOSAL CR-004 Q7" ngay trong yêu cầu L0B-1; CR-004 §5 vẫn để Q2, Q7 mở | Hỏi người dùng Q2/Q7 trước khi Codex bắt đầu L0B-1, hoặc ghi vào queue: "nếu Q7 bị bác: bỏ kiểm `id = người gọi` và NT-F9b" |
| C4-12 (mới) | Low | CR-004:33 (C6), :81 (Q7); security §6 dòng "Đặt lại mật khẩu" (không có email) | Không có đường khôi phục khẩn cấp (break-glass) khi chỉ còn một SYSADMIN mà người đó quên mật khẩu hoặc bị khóa. Q7 làm trường hợp này rộng hơn một chút: SYSADMIN còn phiên nhưng quên mật khẩu hiện tại cũng không tự gỡ được. Đây là rủi ro vận hành, không phải lỗ để khai thác | ASSUMPTION: prototype có thể chỉ có một tài khoản SYSADMIN; chưa đọc seed | Ghi vào §4 là rủi ro còn lại, hoặc thêm một quy trình vận hành sau MVP (script chạy trên máy chủ, ghi `account.password_reset` với người thực hiện = hệ thống, in mật khẩu tạm một lần ra terminal). Không cần code trong CR này |

**Đã kiểm, không thành finding (FACT):** log ứng dụng không ghi body, header hay URL thô (`logger.params.ts`), nên mật khẩu tạm không vào log.
CSRF và Origin của `POST /auth/password` đã do `AuthGuard` lo cho mọi phương thức ghi. Có thể đọc cờ trong `UPDATE … FROM user_account … RETURNING`
của `touch()` (không cần truy vấn thêm). Chỉ QT có `account.manage`, nên vai trò thấp hơn không thể đặt lại mật khẩu SYSADMIN. Khẳng định "không đổi SRS" là đúng
(FR-AUTH-07 và NFR-01 không nhắc đặt lại mật khẩu). `/auth/password` cần phiên nên không có rủi ro dò tên tài khoản.

**Đánh giá Q1–Q6:** Q1 duyệt **sau khi** sửa C4-01…C4-05. Q2 có, với điều kiện xử lý C4-01. Q3 chấp nhận được cho prototype (rủi ro: mật khẩu tạm chưa ai dùng thì
còn hiệu lực mãi; ghi vào rủi ro còn lại). Q4 có, kèm C4-08. Q5 có, kèm thu hồi tường minh (C4-02). Q6 có; nên thêm **một** tài khoản seed có cờ `true` chỉ cho e2e/NT-F8.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| C4-01 | ACCEPT (cách khác) | FACT: `idempotency.service.ts` lưu `response_body`; api §8.1 `POST /accounts` = I. Chọn không trả mật khẩu khi tạo thay vì lọc thân phản hồi: ít mã hơn, không có nhánh phát lại đặc biệt | CR C2: tạo tài khoản = hash chuỗi ngẫu nhiên, lấy mật khẩu tạm qua `PATCH` (không idempotency); `require` gọi cả ở `POST /accounts`; NT-F9 quét `idempotency_key`; queue §3.3 (PR #73) cập nhật; Q2 |
| C4-02 | ACCEPT | FACT: `codex-l0a-5.md:31` probe cùng mốc T | CR C5, C6: thu hồi tường minh (`password_change`/`password_reset`), vị từ giữ làm lớp hai; NT-F9 thêm biên FixedClock; queue §3.3 cập nhật |
| C4-03 | ACCEPT | FACT: login dùng `forUpdate()` + `sameHash` | CR C5: `FOR UPDATE` + so hash, 409 `STATE_CONFLICT`; C6 đặt lại khóa dòng; NT-F10b |
| C4-04 | ACCEPT | FACT: security §8 dòng 242 có `account.password_reset` | CR C7 và queue §3.3 dùng tên đã duyệt; NT-F9 sửa tên |
| C4-05 | ACCEPT (chờ người dùng) | Luật bảo mật mới ⇒ ASK | CR C6 + Q7 (mặc định cấm, 403 `FORBIDDEN` dùng mã đã có thay vì mã mới); queue §3.3 thêm luật này cho L0B-1; NT-F9b |
| C4-06 | ACCEPT | FACT: `password.ts`/`AuthConfig` không có độ dài tối thiểu | CR C5 ghi là chính sách mới: `AUTH_MIN_PASSWORD_LENGTH`=(12) sau NFC, tối đa 1024, danh sách phổ biến viết tay nhỏ; queue §3.3 bỏ câu "chính sách của `password.ts`" |
| C4-07 | ACCEPT | Đồng ý suy luận | CR §4 viết lại thành rủi ro còn lại |
| C4-08 | ACCEPT (chờ người dùng) | FACT: `touch()` không xét `locked_until` | CR C5 + Q8 (mặc định có); NT-F10 |
| C4-09 | ACCEPT | Đồng nhất với login | CR C4 (phiên → CSRF → cờ, metadata mức handler, test liệt kê route), C5 trả 200 `{ csrf_token, must_change_password }` |
| C4-10 | ACCEPT | grep các tệp nêu | CR §3 bước 1 và cột tài liệu bổ sung data-model §9, api §5, security §16, poc-results, STATE; C6 thêm DTO `format: password`, không cache web |
| C4-11 (mới) | ACCEPT | Đúng: Q2/Q7 chưa được người dùng duyệt | Không merge PR #73 trước khi người dùng trả lời Q2/Q7; queue §3.3 ghi cách gỡ nếu Q7 bị bác (bỏ kiểm `id = người gọi` và NT-F9b) |
| C4-12 (mới) | ACCEPT | Suy luận hợp lý; số tài khoản QT trong seed chưa đếm | CR §4 ghi rủi ro còn lại: khôi phục khi QT duy nhất bị khóa/quên mật khẩu = người vận hành (`db:reset` ở dev, hoặc cập nhật DB bằng vai `sa_owner`); quy trình chính thức để sau MVP |

## Re-check (reviewer, after fixes)
Re-checked at claude/cr-004-password-change@4cabb8b (CR-004 rev.1); queue §3.3 at `origin/claude/queue-l0b-1-reset@a220961`.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| C4-01 | YES | Tác giả chọn cách khác, chấp nhận được và đơn giản hơn: `POST /accounts` không trả mật khẩu, mật khẩu tạm đầu tiên lấy qua `PATCH` (không có Idempotency-Key, FACT api §8.1 dòng 121 = `-`), nên không có mật khẩu nào vào `idempotency_key`. CR C2 và queue §3.3 đều gọi `require` ở cả tạo lẫn đặt lại; NT-F9 có quét `idempotency_key`. Khi code cần chắc chuỗi ngẫu nhiên dùng CSPRNG ≥ 128 bit và không bao giờ trả ra |
| C4-02 | YES | C5, C6 và queue §3.3 đều thu hồi tường minh (`password_change`/`password_reset`), giữ vị từ làm lớp hai; NT-F9 và NT-F11 có biên cùng mốc bằng FixedClock. Khớp hướng sửa ở `codex-l0a-5.md:114` |
| C4-03 | YES | C5: verify ngoài transaction, `FOR UPDATE` và so hash, khác ⇒ 409 `STATE_CONFLICT`; C6 và queue khóa dòng khi đặt lại; NT-F10b đúng thứ tự |
| C4-04 | YES | C7, NT-F9 và queue §3.3 đều dùng `account.password_reset`; chỉ thêm `auth.password_changed` |
| C4-05 | YES | C6, Q7, NT-F9b, queue §3.3: chặn khi `id = người gọi` bằng 403 `FORBIDDEN` (mã đã có). Vẫn chờ người dùng quyết Q7; xem C4-11 |
| C4-06 | YES | C5 ghi là chính sách mới (`AUTH_MIN_PASSWORD_LENGTH` = (12) sau NFC, tối đa 1024, danh sách viết tay, không thêm gói); queue §3.3 đã bỏ câu "chính sách của `password.ts`" |
| C4-07 | YES | §4 đã viết lại thành rủi ro còn lại, không còn khẳng định là bảo đảm |
| C4-08 | YES | C5, Q8, NT-F10: chạm ngưỡng thì thu hồi mọi phiên và ghi `auth.account_temp_locked`. Chờ người dùng quyết Q8 |
| C4-09 | YES | C4: thứ tự phiên → Origin/CSRF → cờ, metadata đọc ở mức handler, có test liệt kê route; C5 trả 200 `{ csrf_token, must_change_password }` |
| C4-10 | YES | Đã thêm data-model §9, api §5, security §16, poc-results, STATE (C1, C2, C6, §3 bước 1); C6 có DTO `format: 'password'`, không `example`, không giữ trong cache web |
| C4-11 (mới) | — | Mở; Low; chờ tác giả |
| C4-12 (mới) | — | Mở; Low; chờ tác giả |

## Needs the user
Sau re-check, các mục đã thành câu hỏi trong CR-004 §5:
- Q2 (C4-01): tài khoản mới không có mật khẩu dùng được, Quản trị HT lấy mật khẩu tạm đầu tiên bằng "Đặt lại". **Mặc định: có.**
- Q7 (C4-05): cấm Quản trị HT tự đặt lại mật khẩu của chính mình. **Mặc định: cấm.** Nên trả lời trước khi Codex bắt đầu L0B-1 (C4-11).
- Q8 (C4-08): khóa tạm do sai mật khẩu hiện tại thì thu hồi mọi phiên. **Mặc định: có.**
- C4-12: chấp nhận "không có khôi phục khẩn cấp cho SYSADMIN" là rủi ro còn lại của prototype. **Mặc định: chấp nhận, ghi vào §4.**

## Checkpoint
Done: review ở `@3c956dc` (10 finding); re-check ở `@4cabb8b`: C4-01…C4-10 YES; thêm 2 finding Low (C4-11, C4-12). Decisions: không có (chỉ là PROPOSAL).
Open: Q1–Q8 của CR-004; C4-11, C4-12 chờ tác giả. Next: tác giả trả lời C4-11/12; người dùng duyệt CR-004 (Q7 trước khi L0B-1 bắt đầu).
