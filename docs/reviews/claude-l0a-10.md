# Review — khung FE: đăng nhập, shell theo vai trò, ánh xạ lỗi / L0A-10 (Claude, 31/10/2026)

**Scope:** PR #51 (T08-L0A-10), toàn bộ delta so với `origin/main`: `apps/web/src/App.tsx`,
`apps/web/src/app/**`, `apps/web/src/features/auth/**`, `apps/web/vite.config.ts`,
`apps/web/package.json`, `package-lock.json` (chỉ kiểm dependency trực tiếp).
Đối chiếu brief `docs/handoff/codex/slice-00-l0a.md` mục T08-L0A-10; plan hàng T08-L0A-10;
ui-flows §1–§3, §5; api-contract §3, §7, §8.1; security §6; D-093; backend đã merge
(`apps/api/src/auth/auth.controller.ts`, `auth.guard.ts`, `auth.service.ts`,
`platform/errors/problem.filter.ts`, `auth/policy/roles.ts`).
**Branch + commit SHA reviewed:** `codex/l0a-10-web-shell@642342c995cbdb8ca9d3d836732a158e1f6fa461`.
**Reviewer:** Claude (opus-architect), thay Codex theo D-094.
**Not reviewed:** chạy thật trên trình duyệt với API + PostgreSQL (không có DB trong lượt này);
ảnh chụp giao diện; hợp đồng `apps/web/src/api/schema.ts` (mã sinh, chỉ chạy `api:client:check`).
**Rule:** không sửa tài liệu APPROVED hay code của tác giả. Tác giả trả lời; người dùng quyết định.

**Kết quả chạy (worktree tách rời tại `642342c`, Node 22.23.2, `npm ci` sạch):**
`npm run -w apps/web test` 23/23 đạt (2 tệp) · `typecheck` đạt · `eslint apps/web` 0 lỗi ·
`prettier --check apps/web` đạt · `vite build` đạt (CSS 10,47 kB, có lớp Tailwind như
`bg-teal-950`, `min-h-12`, `grid-cols-2`, `outline-teal-700` ⇒ PoC-5 phần build đạt) ·
`api:client:check` đạt · bản build không có `localStorage`/`sessionStorage`/`indexedDB`.
Lockfile: dependency trực tiếp mới đúng 4 gói của brief §4.2 (D-089); phụ thuộc runtime bắc cầu
của `react-router`: `cookie-es` 3.1.1, `@remix-run/route-pattern` 0.22.1 (MIT); còn lại là dev
(jsdom, testing-library).

**Điểm đạt (FACT, đã đọc code và chạy test):** header CSRF `X-CSRF-Token` khớp `CSRF_HEADER`
của backend; token lấy từ bộ nhớ sau đăng nhập hoặc từ cookie đọc được `__Host-sa_csrf` sau khi
tải lại trang (có test); không ghi Storage (có test spy `Storage.prototype.setItem`); 401 ngoài
`/auth/login` ⇒ xóa phiên trong bộ nhớ và về `/login`, chống 401 muộn của phiên cũ bằng
`generation` (openapi-fetch 0.17.0 truyền đúng đối tượng `Request` từ `onRequest` sang
`onResponse`, nên WeakMap tra đúng); 9 mã vai trò khớp `ROLE_CODES`, thứ tự và mobile/desktop
khớp ui-flows §2 (test `it.each` cho cả 9); vai trò lạ bị bỏ, tài khoản không vai trò không bị
gán shell mặc định; 5xx không lộ `detail`; `request_id` hiện "Mã hỗ trợ"; nhãn/`role="alert"`/
`role="status"`, `lang="vi"`, vùng chạm 48 px; giao diện tiếng Việt có dấu; dữ liệu test tổng hợp.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| L10-01 | Medium | `apps/web/src/features/auth/LoginPage.tsx:21-23` | Mọi 401 khi đăng nhập bị thay bằng câu "Thông tin đăng nhập không hợp lệ. Vui lòng thử lại.", bỏ mất ý "có thể đang tạm khóa" mà D-093 (USER DECISION) yêu cầu thông điệp phải nhắc. Người bị khóa tạm được khuyên "thử lại" ngay, dễ đăng nhập sai tiếp. | FACT: D-093(a) "thông điệp nhắc khả năng đang tạm khóa"; backend `auth.service.ts:34-39` trả title "…hoặc tài khoản đang tạm khóa. Hãy thử lại sau."; test `app.test.tsx` khẳng định câu chung không nhắc khóa. | Đổi câu thành dạng không phân biệt nhưng có nhắc khóa, ví dụ "Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đang tạm khóa. Vui lòng thử lại sau hoặc liên hệ ban quản lý." (hoặc dùng `title` của máy chủ); sửa test tương ứng. Giữ việc không hiện `detail`. |
| L10-02 | Low | `apps/web/src/features/auth/session-api.ts:36`, `:80-87` | Nhánh `CSRF_INVALID` gọi `GET /auth/me` nhưng bỏ qua kết quả, không so id người dùng với phiên đang hiển thị; token trong bộ nhớ được ưu tiên hơn cookie. Khi tab khác đăng nhập tài khoản B, tab này vẫn hiện shell của A, lệnh thử lại chạy dưới phiên B. Với đăng xuất hiện nay thì vô hại, nhưng đây là đúng mối nguy mà ui-flows §3.8 cấm cho lệnh ghi nghiệp vụ. Thử lại cũng chỉ có ở `logout`, chưa thành cơ chế chung. | FACT: code đọc được; ui-flows §3.8 và §5 (403 `CSRF_INVALID`). ASSUMPTION: các lát sau sẽ chép mẫu này cho lệnh ghi. | Trong nhánh thử lại: so `me.id` với user hiện tại; khác thì `reset()` + `onExpired()` và **không** thử lại. Cân nhắc đọc cookie trước (nguồn đúng cho phiên hiện tại) khi đã có kiểm id. Ghi chú bàn giao cho lát đầu tiên có lệnh ghi. |
| L10-03 | Low | `apps/web/src/app/problems.tsx:47-63` | Client tự chọn câu cho mọi mã đã biết và chỉ dùng `title`/`detail` của máy chủ cho 400/422 không có trong bảng; ui-flows §5 quy định hiển thị `title`/`detail` tiếng Việt của máy chủ, client dùng `code` để chọn hành vi. Hệ quả: 409 mã chưa có trong bảng (`CREDIT_ALREADY_APPLIED`, `REFUND_EXCEEDS_CREDIT` rev.4) chỉ còn câu chung; `fields` được phân tích nhưng không hiển thị cạnh trường (400 `BAD_REQUEST` §5). | FACT: ui-flows §5 "Quy tắc chung"; api §3 bảng mã; `problem.filter.ts` chỉ trả `title` soạn sẵn tiếng Việt cho 4xx, bỏ hết chi tiết 5xx, nên dùng văn bản máy chủ cho 4xx là an toàn. | Với 4xx: ưu tiên `detail` ⇒ `title` của máy chủ, bảng `MESSAGES` làm dự phòng; 5xx giữ câu cố định. Hiển thị `fields` có thể để `L0A-15` (component form), ghi rõ trong PR. |
| L10-04 | Low | `apps/web/src/features/auth/session.tsx` (`expired`), `apps/web/src/App.tsx` | 401 đưa về trang `/login` và hủy shell, chưa phải hộp thoại đăng nhập lại tại chỗ khóa theo tài khoản ban đầu (ui-flows §3.8, §5). Đúng với brief L0A-10 ("401 ⇒ về đăng nhập") vì chưa có nháp/thao tác chờ, nhưng là khoảng trống thiết kế cần bàn giao. | FACT: brief T08-L0A-10 "Mục tiêu"; ui-flows §3.8. | Không chặn merge. Ghi trong PR "Tried and dropped"/handoff: hộp thoại tái xác thực + so id làm ở lát đầu tiên có biểu mẫu ghi. |
| L10-05 | Low | `apps/web/src/app/problems.tsx:48`; `apps/web/src/features/auth/LoginPage.tsx:108-110` | Câu 5xx "chưa rõ thao tác đã được ghi hay chưa" cũng hiện cho lỗi đọc (`GET /auth/me` khi mở trang), gây hiểu nhầm. Nút "Kiểm tra lại kết nối" hiện cả khi `session.problem` là "Phiên đăng nhập đã hết" (không phải lỗi kết nối). | FACT: `mapProblem` không phân biệt phương thức; `expired()` đặt `session.problem`. | Truyền phương thức/loại thao tác vào `mapProblem` (đọc: "Hệ thống gặp sự cố, vui lòng thử lại"); chỉ hiện nút kiểm tra kết nối khi lỗi không phải 401. |
| L10-06 | Low | `apps/web/src/app/app.test.tsx:75`, `:213`; `apps/web/src/App.test.tsx` | Một số khẳng định yếu: `credentials === 'same-origin'` luôn đúng vì là mặc định của `Request`; test thử lại CSRF không kiểm lần thử lại có gửi token từ cookie; chưa có test qua UI cho `CSRF_INVALID`, 429, 5xx khi đăng nhập, và test "mở trang khi chưa có phiên thì không hiện 'Phiên đã hết'". `App.test.tsx` cũ vẫn mô tả "pending API status" và chỉ đạt nhờ trùng chuỗi con. | FACT: đọc test; jsdom/Fetch mặc định `credentials: 'same-origin'`. | Bổ sung các ca trên (ít nhất: header thử lại = token cookie; khởi động 401 không hiện thông báo hết phiên); sửa hoặc bỏ `App.test.tsx` cũ. |
| L10-07 | Info | `apps/web/src/App.tsx`, `apps/web/package.json`, `package-lock.json` | `App.tsx` nằm ngoài danh sách "Được sửa" của brief (`src/app/**`, `features/auth/**`, cấu hình Vite) nhưng là điểm nối gốc bắt buộc; `package.json`/lockfile đổi đúng 4 gói D-089. | FACT: brief T08-L0A-10; diff lockfile. | Ghi một dòng trong PR "Constraint delta" (không đổi ràng buộc). |
| L10-08 | Info | `apps/web/src/app/RoleShell.tsx:1-25` | Lọc shell theo vai trò chỉ là tiện lợi giao diện (ui-flows U1), code không tự nhận là kiểm quyền, đúng. Tài khoản nhiều vai trò mặc định vào shell đầu theo thứ tự §2 (nhân viên kiêm cư dân vào Cư dân trước); vai trò phạm vi tòa bị gộp theo mã, chưa chọn tòa/căn (§3.1). | FACT: code; ui-flows §2, §3.1. ASSUMPTION: mặc định Cư dân trước là PROPOSAL chưa ai duyệt. | Thêm chú thích một dòng dẫn U1. Ghi mặc định "vai trò đầu theo §2" là PROPOSAL trong PR; chọn tòa/căn để lát RES/sau. |
| L10-09 | Info | `apps/web/src/app/RoleShell.tsx:42`; `LoginPage.tsx` | Truy cập: không chuyển focus tới tiêu đề khi đổi trang hay tới thông báo lỗi (dựa vào `role="alert"`); thanh bên dùng `<header>` thay cho `<aside>`/`<nav>`; chưa áp cỡ chữ 18 px cho Bảo vệ/Kỹ thuật. | FACT: code; ui-flows §1 (cỡ chữ). | Để `L0A-15` (nền giao diện, truy cập cơ bản); không chặn merge. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| L10-01 | ACCEPT | Đối chiếu D-093(a) và LOGIN_FAILED của backend: đúng, câu client cũ thiếu khả năng khóa tạm. | Sửa câu chung cho mọi login401 thành “Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đang tạm khóa. Vui lòng thử lại sau hoặc liên hệ ban quản lý.” Không hiện detail gợi ý riêng từng tài khoản. Hai ca UNAUTHENTICATED/ACCOUNT_LOCKED cùng câu, không lộ marker, đạt. |
| L10-02 | ACCEPT | Refresh trước đây bỏ qua me.id, không đủ ràng buộc người gọi theo ui-flows §3.8. | Logout nhận expectedUserId từ phiên đang hiển thị; sau CSRF_INVALID so refreshed.id trước lần thử lại. Khác id → reset/onExpired/401 và chỉ 1 POST. Cùng id → lần POST thứ hai mang token cookie mới (test qua UI). Giữ RAM ưu tiên để không tự ghép token cookie phiên B với nội dung phiên A. Retry chỉ dành cho logout hiện tại; không dùng làm mẫu tự replay nghiệp vụ. |
| L10-03 | ACCEPT | Đối chiếu ui-flows §5/api §3: mã chưa có trong bảng không nên mất giải thích nghiệp vụ. | 4xx ưu tiên detail rồi title, bảng câu làm dự phòng; giữ 401/404 chung theo D-093/FR-AUTH-03, 5xx không lộ chi tiết. Login400 hiển thị cạnh field được chỉ rõ, nối aria-invalid/aria-describedby. Regression mã CREDIT_ALREADY_APPLIED và field login_id đạt. Component form nghiệp vụ khác vẫn ở L0A-15/consumer. |
| L10-04 | DEFER | Brief/queue L0A-10 yêu cầu 401 về đăng nhập, hiện chưa có nháp nghiệp vụ; không đưa thêm cơ chế quản lý thao tác chờ vào lát này. | Bàn giao cho T08-L0B-1 hoặc lát đầu tiên có biểu mẫu ghi nếu đến sớm hơn: modal tại chỗ khóa login_id gốc, nháp chỉ ở RAM gắn user/unit/residency/endpoint/body/key; đổi user phải xóa nháp trước khi hiện giao diện mới; cùng user mất scope thì bỏ thao tác; không tự gửi lại. Giữ ca kiểm UI-RV-02 của ui-flows §3.8 trong nghiệm thu consumer. Đã ghi trong PR #51. |
| L10-05 | ACCEPT | GET lỗi không có thao tác ghi để gọi là chưa rõ kết quả; nút kết nối không phù hợp thông báo hết phiên. | Middleware truyền request.method; GET/HEAD5xx và lỗi mạng đọc có câu riêng + cờ retryConnection, POST5xx vẫn chưa rõ kết quả. LoginPage chỉ hiện nút kiểm kết nối khi có cờ; startup401 không hiện hết phiên/nút retry. Regression GET503, POST503 và startup401 đạt. |
| L10-06 | ACCEPT | Assertion credentials cũ chỉ kiểm kết quả mặc định; thiếu các nhánh mà reviewer nêu. | Thêm spy constructor Request chứng minh init gán credentials, test UI retry CSRF kiểm chính token cookie mới, cross-user không retry, startup401, login429/5xx, validation/focus. FE32/32 đạt. Chưa đổi tên mô tả App.test.tsx cũ vì queue §3.3 chỉ cho App.tsx và vùng app/features; đây là cosmetic handoff khi phạm vi tệp được mở, smoke cũ vẫn chạy. |
| L10-07 | REJECT | Queue-l0a §3.3 (nguồn giao việc cụ thể mới hơn brief) liệt kê rõ App.tsx, package.json web và package-lock.json trong “Được sửa”. Gói/version đều đúng D-089. | Không có mở rộng scope/constraint. PR #51 ghi rõ căn cứ queue và Constraint delta = none; không cần sửa brief APPROVED. |
| L10-08 | ACCEPT | D-100 đã ghi trong nhánh review này; code đang chọn đúng thứ tự, không có quyết định vai trò mới ở lượt sửa. | Thêm comment U1/D-100: shell chỉ là tiện lợi UI, quyền luôn kiểm ở server. Chọn tòa/căn thật để lát RES/sau. Test thứ tự và đổi vai vẫn đạt; không coi giao diện là kiểm quyền. |
| L10-09 | ACCEPT | Các điểm focus/landmark/cỡ chữ nền nằm trong vùng tệp đang sửa, xử lý trực tiếp được. | Heading nhận focus khi vào login/đổi shell; alert nhận focus khi lỗi; sidebar dùng aside có nhãn, nav giữ riêng; KY/BV có cỡ chữ nền18px. Test focus tiêu đề khi đổi vai và alert validation đạt. Không tuyên bố đã nghiệm thu screen reader hoặc mọi kích thước thiết bị; nền component chung vẫn ở L0A-15. |

### Kiểm chứng của tác giả — 31/10/2026

**Branch + commit SHA gửi re-check:**
`codex/l0a-10-web-shell@68375ebd54113594dff3e103c913130a2449a86a`.
Giữ nguyên Findings và bảng Re-check của reviewer; các phản hồi trên là kết quả
tác giả đối chiếu nguồn và sửa code, chưa phải reviewer đã xác nhận đóng finding.

- **PASS:** `npm run test -w apps/web` 32/32; `typecheck -w apps/web`, lint repo,
  format:check, build web, api:client:check. CSS production10.71kB, JS276.24kB;
  schema sinh không đổi.
- **PASS:** `scripts/check.ps1 -Staged` và hook trên6tệp: doc0 ERROR/2 WARN
  process-catalog có sẵn, decision-log0 lỗi, secret scan sạch;
  `declog.py check`0 lỗi; `git diff --cached --check` sạch.
- **NOT RUN trong lượt sửa review:** DB/full API test và trình duyệt thật;
  không sửa backend/dependency. Kết quả API116/116 ở lượt mở PR là lịch sử,
  không tính thành lần chạy mới. D-096: Codex trực tiếp kiểm, không gọi Advisor/model khác.

**Bàn giao:** L10-04 chờ consumer có biểu mẫu ghi; đổi tên smoke cũ khi scope
cho phép. Claude re-check các phản hồi/bản sửa; Codex không tự điền Re-check,
không merge #51 hoặc #53.

## Re-check (reviewer, after fixes)
**Re-checked at:** `codex/l0a-10-web-shell@68375ebd54113594dff3e103c913130a2449a86a` (commit sửa
"fix(web): address login and session review findings"), đối chiếu `git diff 642342c..68375eb` (6 tệp).
Phản hồi tác giả ở trên do Codex viết (commit `d7c92cb` trên nhánh này); Codex sửa code ở `68375eb`.
**Kết quả chạy của reviewer (FACT):** CI của PR #51 tại `68375eb` đạt (job `checks`, 1m44s).
Chạy cục bộ trên thư mục tạm có sẵn `node_modules` (không `npm ci` mới vì thiếu đĩa):
`tsc --noEmit -p apps/web` đạt (exit 0); `prettier --check apps/web` đạt.
**NOT RUN:** `vitest` và `eslint` cục bộ (thư mục tạm thiếu gói bắc cầu, ví dụ
`@jridgewell/sourcemap-codec`); dựa vào CI xanh và báo cáo 32/32 của tác giả (SOURCE CLAIM, CI xác nhận).
Đã đọc tên và khẳng định của các test mới trong diff.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L10-01 | YES | `LoginPage.tsx`: mọi 401 khi đăng nhập dùng một câu có nhắc "tài khoản đang tạm khóa", "thử lại sau hoặc liên hệ ban quản lý"; vẫn không phân biệt sai mật khẩu và bị khóa, không hiện `detail`. Đúng D-093(a). Medium đã đóng. |
| L10-02 | YES | `session-api.ts`: `logout(expectedUserId)` so `refreshed.id` sau `CSRF_INVALID`; khác id thì `reset()` + `onExpired()` + ném 401, chỉ 1 POST (có test). Nếu `GET /auth/me` trả 401 thì middleware đã xóa phiên trước khi ném, cũng không thử lại. Giữ token RAM ưu tiên là chấp nhận được khi đã có kiểm id. Ghi chú bàn giao "không dùng làm mẫu tự gửi lại nghiệp vụ" có trong phản hồi. |
| L10-03 | YES | `problems.tsx`: 4xx ưu tiên `detail` ⇒ `title` của máy chủ (bỏ chuỗi rỗng), bảng `MESSAGES` làm dự phòng; 401/404 giữ câu chung; 5xx không lộ chi tiết (test "internal marker"). `fields` hiển thị cạnh ô đăng nhập với `aria-invalid`/`aria-describedby`. An toàn vì `problem.filter.ts` chỉ trả văn bản soạn sẵn cho 4xx. |
| L10-04 | DEFER chấp nhận | Đúng brief L0A-10 (401 ⇒ về đăng nhập). Bàn giao rõ cho T08-L0B-1 hoặc lát đầu tiên có biểu mẫu ghi (hộp thoại tại chỗ, khóa `login_id` gốc, nháp chỉ trong RAM, đổi người dùng thì xóa nháp, không tự gửi lại, giữ ca UI-RV-02); đã ghi trong PR #51. |
| L10-05 | YES | `mapProblem(status, raw, method)` nhận `request.method`: GET/HEAD 5xx và lỗi mạng khi đọc có câu riêng + cờ `retryConnection`; POST 5xx vẫn "chưa rõ thao tác đã được ghi hay chưa". Nút "Kiểm tra lại kết nối" chỉ hiện khi có cờ; 401 lúc khởi động không hiện thông báo hết phiên (có test). |
| L10-06 | YES | Đã thêm: spy `Request` chứng minh `credentials` được gán tường minh; test UI thử lại CSRF kiểm đúng token cookie mới; khác người dùng không thử lại; khởi động 401; 429/5xx khi đăng nhập; validation/focus. Còn lại: mô tả cũ trong `App.test.tsx` chưa đổi vì tệp ngoài "Được sửa" của queue §3.3; chỉ là thẩm mỹ, chấp nhận bàn giao. |
| L10-07 | REJECT chấp nhận | Đã kiểm `docs/handoff/codex/queue-l0a.md` dòng "Được sửa" của L0A-10: liệt kê rõ `App.tsx`, `apps/web/package.json`, `package-lock.json`. Reviewer rút finding; "Constraint delta: none" của PR #51 là đúng. |
| L10-08 | YES | Có chú thích một dòng dẫn U1/D-100 trong `RoleShell.tsx`; mặc định vai trò đầu theo ui-flows §2 nay là USER DECISION D-100. Chọn tòa/căn để lát RES/sau. |
| L10-09 | YES | Tiêu đề nhận focus khi vào trang đăng nhập và khi đổi shell; thông báo lỗi (`role="alert"`, `tabIndex=-1`) nhận focus; thanh bên đổi sang `<aside aria-label>`; Bảo vệ/Kỹ thuật dùng `text-lg` (18 px). Chưa nghiệm thu trình đọc màn hình (tác giả đã nói rõ); nền component chung vẫn ở L0A-15. |

**Hồi quy (reviewer đọc diff):** không thấy hồi quy. `mapProblem` giữ tham số mặc định `POST` nên lời gọi cũ
không đổi hành vi an toàn (lỗi không rõ ⇒ câu "chưa rõ kết quả"). `logout` thoát sớm khi không có `user`.

## Needs the user
- Mặc định vai trò khi tài khoản có nhiều vai trò (L10-08): mặc định đề xuất = vai trò đầu theo thứ
  tự ui-flows §2 (Cư dân trước), người dùng đổi bằng "Vào với tư cách…". **Đã chốt: D-100 (USER DECISION 31/10/2026).**
- Không có mục nào chạm nội dung APPROVED. L10-01 chỉ làm đúng D-093 đã duyệt, không cần quyết định mới.

## Checkpoint
- **Done:** review PR #51 tại `642342c`; re-check tại `68375eb`: L10-01 (Medium) và L10-02/03/05/06/08/09 đã sửa; L10-04 DEFER và L10-07 REJECT được chấp nhận.
- **Decisions:** D-100 (vai trò mặc định, USER DECISION). Không có quyết định mới trong lượt re-check.
- **Open questions:** không còn High/Medium mở.
- **Next step:** theo D-092/D-094, PR #51 đủ điều kiện merge khi CI xanh (đã xanh tại `68375eb`); merge PR #53 (review) cùng lúc; bàn giao L10-04 cho lát đầu có biểu mẫu ghi.
