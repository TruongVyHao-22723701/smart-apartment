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
| L10-01 | | | |
| L10-02 | | | |
| L10-03 | | | |
| L10-04 | | | |
| L10-05 | | | |
| L10-06 | | | |
| L10-07 | | | |
| L10-08 | | | |
| L10-09 | | | |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L10-01 | | |
| L10-02 | | |
| L10-03 | | |
| L10-04 | | |
| L10-05 | | |
| L10-06 | | |
| L10-07 | | |
| L10-08 | | |
| L10-09 | | |

## Needs the user
- Mặc định vai trò khi tài khoản có nhiều vai trò (L10-08): mặc định đề xuất = vai trò đầu theo thứ
  tự ui-flows §2 (Cư dân trước), người dùng đổi bằng "Vào với tư cách…". **Đã chốt: D-100 (USER DECISION 31/10/2026).**
- Không có mục nào chạm nội dung APPROVED. L10-01 chỉ làm đúng D-093 đã duyệt, không cần quyết định mới.

## Checkpoint
- **Done:** review PR #51 tại `642342c`; test/typecheck/lint/format/build/api:client:check đều đạt; PoC-5 phần build đạt.
- **Decisions:** không có.
- **Open questions:** mặc định vai trò nhiều vai trò (PROPOSAL, xem trên).
- **Next step:** tác giả sửa L10-01 (Medium, bắt buộc trước merge theo D-092) và trả lời từng dòng; Low có thể ACCEPT hoặc DEFER kèm bàn giao; reviewer re-check.
