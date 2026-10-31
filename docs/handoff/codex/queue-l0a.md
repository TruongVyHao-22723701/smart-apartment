# Hàng việc của Codex — slice `L0A`

**Trạng thái:** LƯU TRỮ — `L0A` đã đóng (D-106, 31/10/2026); hàng việc hiện hành là `docs/handoff/codex/queue-l0b.md`. Cập nhật cuối 31/10/2026. Brief của lát: `docs/handoff/codex/slice-00-l0a.md` (APPROVED, D-089).
Tệp này là nơi giao việc cho Codex. Người dùng chỉ cần gửi Codex một prompt cố định (mục 4).
Tiến độ theo dõi bằng PR, không ghi vào tệp này.

## 1. Cách làm

| Bước | Ai | Làm gì |
|---|---|---|
| 1 | Claude | Thêm hoặc sửa việc trong tệp này qua PR, tự merge (D-092) |
| 2 | Codex | Tự chạy prompt cố định ở mục 4 (người dùng cấu hình); không cần người dùng gửi tay |
| 3 | Codex | Chọn việc theo mục 3, làm trong worktree riêng, chạy kiểm tra, mở PR. Không merge |
| 4 | Claude | Tự theo dõi PR mới của Codex (không cần người dùng báo) |
| 5 | Claude | Review trong worktree riêng, ghi `docs/reviews/claude-<task>.md` (nhánh + SHA) theo `docs/reviews/_template.md` |
| 6 | Codex | Trả lời từng finding (ACCEPT / REJECT / DEFER), sửa trên cùng nhánh |
| 7 | Claude | Re-check, đánh dấu từng finding đã kiểm |
| 8 | Claude | Merge khi CI xanh và không còn finding High/Medium mở (D-092); Codex lấy việc kế tiếp |

Trong lúc Codex làm làn B, Claude làm làn A, tức các task cắt ngang trên critical path.
Ngược lại, PR của Claude do Codex review: việc loại "Review" trong mục 3.

| Làn | Người chủ (D-090) | Agent | Task |
|---|---|---|---|
| A | Trương Vỹ Hào | Claude | `L0A-1` → `12` → `2` → (`3`, `5`) → `4` → `6` → `7` → `8` → `13` |
| B | Nguyễn Nhật Minh Quang | Codex + Claude | Codex: `L0A-14`, `10`, `15`; Claude: `9`, `11` (chia lại 31/10/2026, xem mục 3); mỗi bên review PR của bên kia |

Đảo vai (Claude implement / Codex review) là cho phép theo plan AS-03 ("đảo vai được theo task").

## 2. Quy tắc cho Codex

- Đọc theo thứ tự: `AGENTS.md`, `docs/plan/STATE.md`, tệp này, rồi mục tương ứng của brief.
  Ngoài ra chỉ đọc các tài liệu mà brief nêu.
- Mỗi việc dùng một worktree và một nhánh, tạo từ `origin/main` mới nhất:
  `git fetch && git worktree add ../SmartApartment-<id> -b codex/<id>-<chủ-đề> origin/main`
- Chỉ sửa tệp nằm trong ô "Được sửa" của việc. Không sửa tệp mà làn A đang sửa: kiểm `git branch -r` và các PR đang mở.
- Chỉ cài gói có trong brief §4. Không cài gói npm hay pip ngoài danh sách. Dừng và hỏi ở các tình huống trong brief §7.
- PR điền đủ `.github/pull_request_template.md`. Commit theo `type(scope): ...`.
- Không merge, không sửa mục APPROVED, không sửa tệp này.

## 3. Hàng việc (làm từ trên xuống; bỏ qua việc đã có nhánh `codex/<id>-*` hoặc PR đang mở)

**Chia lại làn B (31/10/2026).** Làn A đã merge hết (`L0A-1…8`, `12`, `13`), nên Claude rảnh và nhận một phần làn B.
Chia theo ranh giới module để hai bên không đụng cùng tệp (tối đa 2 worktree implement cùng lúc, plan §8.4):

| Agent | Việc | Vùng tệp riêng |
|---|---|---|
| Codex | `l0a-14` → `l0a-10` → `l0a-15`, cùng review PR của Claude | `tests/authz/fixtures/**`, `tests/authz/compare_fixture.py`, `apps/web/**` |
| Claude | `L0A-9` (module FILE) → `L0A-11` (seed), cùng review PR của Codex | `apps/api/src/files/**`, `db/**`, `compose.yaml`, `package.json` gốc, `.github/**` |

`l0a-14` phải do Codex làm: Claude viết Policy và harness (`L0A-6`), nên fixture kỳ vọng cần người viết độc lập (NT-A2).
Codex **không** làm `l0a-9` và `l0a-11` nữa, trừ khi tệp này giao lại.

| Thứ tự | Id | Loại | Bắt đầu khi | Nhánh |
|---|---|---|---|---|
| 0 | `recheck-<task>` | Re-check | Tệp `docs/reviews/codex-<task>.md` của Codex đã có "Author response" nhưng bảng "Re-check" chưa điền | nhánh review cũ của Codex (`codex/review-<task>`) |
| 1 | `review-<task>` | Review | Claude thêm dòng ở đây khi mở PR `L0A-9` / `L0A-11` | `codex/review-<task>` |
| 2 | `l0a-14` | Implement | ngay (`L0A-6` đã merge, #39) | `codex/l0a-14-authz-fixture` |
| 3 | `l0a-10` | Implement | ngay (`L0A-5` #34 và `L0A-8` #40 đã merge; Node máy 22.23.2) | `codex/l0a-10-web-shell` |
| 4 | `l0a-15` | Implement | PR `l0a-10` đã merge | `codex/l0a-15-ui-kit` |
| 5 | `l0a-14-lows` | Trả lời review | ngay (#48, #57 đã merge) | `codex/l0a-14-lows` |
| 6 | `l0a-13` | Implement (giao lại từ Claude, 31/10/2026) | PR `l0a-15` đã merge | `codex/l0a-13-poc-summary` |

`l0a-14` và `l0a-10` không đụng tệp của nhau. Codex làm lần lượt, mỗi việc một PR; làm xong `l0a-14` thì làm tiếp `l0a-10`, không chờ review.
Nếu không việc nào đủ điều kiện, Codex báo "chưa có việc" và dừng, không tự chọn việc khác.

### 3.1. Mẫu cho mọi `review-<task>`

Đã dùng cho `review-l0a-1` (#25), `review-l0a-2` (#30), `review-l0a-3` (#33), `review-l0a-5` (#36); các bản đó đã xong.

| | |
|---|---|
| Worktree | `git worktree add ../SmartApartment-review-<task> -b codex/review-<task> origin/main`, rồi `git fetch origin <nhánh của PR>` để đọc diff. Không sửa mã của PR được review |
| Đối chiếu | Mục `T08-<task>` ở brief §6, §3, §4, §7, và tài liệu thiết kế mà mục đó nêu. Kiểm: phạm vi tệp; gói đúng bản ghim (D-089); log không có PII; không commit `.env` thật |
| Chạy | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, cùng lệnh riêng mà dòng review nêu; ghi NOT RUN nếu không chạy được Docker/PG |
| Đầu ra | `docs/reviews/codex-<task>.md` theo `docs/reviews/_template.md`, ghi nhánh và SHA đã review; mở PR riêng chỉ chứa tệp này |

### 3.2. `l0a-14` — fixture kỳ vọng NT-A (T08-L0A-14)

| | |
|---|---|
| Mục tiêu | Brief §6, mục `T08-L0A-14`; security-design §14.1 (NT-A1/A2). Kỳ vọng cho phép/chặn cho **mọi cặp** (vai trò, action): 145 action × 9 vai trò = 1305 cặp (dòng "Quy mô" ở security §5.2; số "1.260" ở §14.1 là của rev.1, đã cũ) |
| Nguồn kỳ vọng | Viết **từ SRS §3** (`docs/requirements/srs-v0.1.md`) và security-design §5 (phạm vi tòa/căn). `docs/design/permission-matrix.json` chỉ dùng để lấy danh sách action và để đối chiếu, **không** sinh kỳ vọng từ nó. Không đọc `apps/api/src/auth/policy/**` khi viết kỳ vọng |
| Định dạng (bắt buộc) | Harness đã có, đọc mọi `tests/authz/fixtures/**/*.json`. Định dạng ở chú thích đầu `tests/authz/harness/fixture.ts`; mẫu ở `tests/authz/harness/smoke/mechanism-smoke.json`. Mỗi tệp là mảng JSON các dòng `{ "role", "action", "scope", "expected", "status"?, "note"? }`: `role` là một trong `RESIDENT, ADMIN_CSKH, BQL_HEAD, ACCOUNTANT, TREASURER, TECH, GUARD, SYSADMIN, BQT_REP`; `scope` là `project`, `building`, `other-building`, `unit` hoặc `other-unit` (nghĩa từng giá trị ở `fixture.ts`); `expected` là `allow`/`deny`; `status` (403/404) chỉ ghi khi api-contract §3 hoặc security §5 nói rõ; `note` ghi id nguồn (vd. `FR-TKT-03`, `security §5.2`) |
| Phủ | Mỗi cặp (vai trò, action) có ít nhất một dòng: test "covers every (role, action) pair" trong `tests/authz/harness/nt-a.test.ts` đỏ nếu thiếu. Với cặp được phép mà SRS giới hạn theo tòa hoặc theo căn, thêm một dòng `other-building` hoặc `other-unit` với `deny` (ca phủ định) |
| Được sửa | `tests/authz/fixtures/**` (gợi ý một tệp mỗi module, vd. `fixtures/ticket.json`) và `tests/authz/compare_fixture.py`. **Không** sửa `tests/authz/harness/**`, `.github/workflows/ci.yml` hay mã Policy (của Claude) |
| Script đối chiếu | `tests/authz/compare_fixture.py`: Python thư viện chuẩn, chỉ đọc; in số cặp, số dòng; liệt kê mọi cặp mà fixture khác `permission-matrix.json` (cách đọc ma trận: xem `tests/authz/harness/gen-grants.mjs`, chỉ đọc dữ liệu); exit 1 nếu thiếu cặp hoặc có action lạ. Mở tệp bằng `encoding='utf-8'` |
| Nghiệm thu | `npm run test:authz` xanh **không** đặt `AUTHZ_ALLOW_MISSING_FIXTURE`. Nếu một cặp đỏ vì Policy khác kỳ vọng: không sửa kỳ vọng cho khớp mã; ghi cặp đó vào PR mục "Khác nhau cần người rà" kèm nguồn SRS, để PR ở trạng thái draft và báo Claude |
| PR | Bảng mọi hàng khác `permission-matrix.json` (cặp, kỳ vọng, nguồn SRS, ý kiến) để người rà từng hàng (NT-A2) |
| Kiểm tra | `python tests/authz/compare_fixture.py`; `npm run test:authz`; `npm run lint`; `npm run format:check`; `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1` |
| Dừng và hỏi | SRS §3 và `permission-matrix.json` mâu thuẫn ⇒ ghi danh sách trong PR, không tự chọn bên nào |
| Sau merge | Claude gỡ cờ `AUTHZ_ALLOW_MISSING_FIXTURE` khỏi `.github/workflows/ci.yml` ở PR riêng |
| Commit | `test(authz): add independent NT-A expectation fixture` |

### 3.3. `l0a-10` — khung FE (T08-L0A-10, phần build của PoC-5)

| | |
|---|---|
| Mục tiêu | Brief §6, mục `T08-L0A-10`: trang đăng nhập; shell theo vai trò (ui-flows §2); ánh xạ lỗi (ui-flows §5, api-contract §3); gửi CSRF; 401 ⇒ về trang đăng nhập |
| Gói | Chỉ các gói đã duyệt ở brief §4.2, ghim đúng bản: `npm i -E -w apps/web react-router@8.4.0` và `npm i -E -D -w apps/web jsdom@30.1.3 @testing-library/react@16.3.3 @testing-library/dom@10.4.2`. Commit cả `package-lock.json`. Không thêm gói khác (state, form, UI kit…) |
| API đã có (L0A-5, L0A-8) | Client sinh sẵn: `apps/web/src/api/client.ts` (`openapi-fetch`, base `/api/v1`) và `schema.ts`; **không** sửa tay `schema.ts` (sinh bằng `npm run api:client`). `POST /auth/login` nhận `{ login_id, password }`, trả `{ user, csrf_token }`; `POST /auth/logout`; `GET /auth/me` trả `{ id, login_id, roles: [{ role_code, scope, building_id, unit_id }] }`. Lỗi đăng nhập luôn 401 chung (D-093): giao diện chỉ hiện một câu chung, không phân biệt sai tên hay sai mật khẩu |
| CSRF và phiên | Phiên ở cookie HttpOnly `__Host-sa_sid` (FE không đụng tới). Mọi request đổi trạng thái (POST/PUT/PATCH/DELETE) gửi header `X-CSRF-Token`; giá trị lấy từ `csrf_token` lúc đăng nhập, sau khi tải lại trang thì đọc cookie `__Host-sa_csrf` (không HttpOnly). Gắn header bằng middleware của `openapi-fetch`. Không lưu token vào `localStorage`/`sessionStorage`. Gửi `credentials: 'same-origin'` |
| Shell | Chọn shell theo `role_code` từ `/auth/me`, theo bảng ui-flows §2 (mobile-first cho Cư dân/KY/BV, desktop cho vai còn lại). Người có nhiều vai trò: chọn vai đầu theo thứ tự ở ui-flows §2 và có chỗ đổi vai. Ở `L0A` mỗi shell chỉ cần khung (tiêu đề, menu trống, đăng xuất); màn hình nghiệp vụ thuộc lát sau |
| Được sửa | `apps/web/src/app/**`, `apps/web/src/features/auth/**`, `apps/web/src/main.tsx`, `apps/web/src/App.tsx` (thay trang khung), `apps/web/vite.config.ts` (môi trường test `jsdom`), `apps/web/package.json`, `package-lock.json`. Không sửa `apps/api/**` |
| Nghiệm thu | Test component (vitest + jsdom): đăng nhập đúng/sai; shell đúng theo vai trò; 401 ⇒ về đăng nhập; 403/404/422 hiện đúng thông điệp ui-flows §5; request đổi trạng thái có `X-CSRF-Token`. `npm run build -w apps/web` đạt và CSS Tailwind có trong bản build (PoC-5) |
| Kiểm tra | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run api:client:check`, `npm run format:check`, `scripts/check.ps1`. Nếu chạy được Docker: `docker compose up -d`, `npm run db:reset`, thử đăng nhập trên trình duyệt; tài khoản thử lấy từ seed `L0A-11` khi đã có, chưa có thì ghi NOT RUN |
| Dừng và hỏi | API thiếu thứ màn hình cần ⇒ ghi trong PR, không sửa `apps/api`; vai trò không có trong ui-flows §2 |
| Commit | `feat(web): add login, role shells and api error mapping` |

### 3.4. `l0a-15` — nền giao diện dùng chung (T08-L0A-15)

| | |
|---|---|
| Mục tiêu | Brief §6, mục `T08-L0A-15`, và quy ước màn hình dùng chung ở ui-flows §3 |
| Được sửa | `apps/web/src/ui/**`, một trang mẫu trong `apps/web/src/app/**` (chỉ hiện ở chế độ dev, không có trong menu thật) |
| Ghi chú | Không gói mới: dùng React + Tailwind + `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })` và `Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })`. Ô "tải ảnh" chỉ làm phần giao diện (chọn tệp, xem trước, báo lỗi loại/cỡ); API tải lên là `L0A-9` của Claude, nối khi cả hai đã merge |
| Nghiệm thu | Test định dạng VND và ngày giờ (kể cả mốc qua nửa đêm giờ Việt Nam); test component cơ bản (nhãn, focus, bàn phím); ảnh chụp trang mẫu ở 375 px và 1280 px trong PR |
| Commit | `feat(web): add shared ui kit and sample page` |

### 3.4a. `l0a-14-lows` — trả lời review L0A-14

| | |
|---|---|
| Mục tiêu | Trả lời L14-01…04 trong `docs/reviews/claude-l0a-14.md` (ACCEPT / REJECT / DEFER kèm lý do) và sửa phần ACCEPT |
| Gợi ý | L14-01: sửa ghi chú 10 hàng 403 (nguồn = api-contract §3 + phạm vi `project` của ma trận + L6-10, nhãn PROPOSAL), sửa `tests/authz/fixtures/README.md:24`. L14-02: thêm `status: 403` cho hàng bị chặn hoặc DEFER. L14-03: README ghi rõ NT-A không bắt được lỗi ánh xạ SRS→ma trận, chỉ người rà (NT-A2). L14-04: ngoài phạm vi, DEFER sang L0A-13 |
| Được sửa | `tests/authz/fixtures/**`, `tests/authz/compare_fixture.py`, `docs/reviews/claude-l0a-14.md` (chỉ cột/mục Author response) |
| Kiểm tra | `python tests/authz/compare_fixture.py`; `npm run test:authz`; `npm run format:check`; `scripts/check.ps1` |
| Commit | `test(authz): answer l0a-14 review findings` |

### 3.4b. `l0a-13` — tổng hợp PoC (T08-L0A-13, giao lại từ Claude)

| | |
|---|---|
| Mục tiêu | Brief §6, mục `T08-L0A-13`. Cập nhật `docs/poc/poc-results-v0.1.md` (đã có, D-097): kết quả PoC-3 (fixture #48 merged, cờ CI đã gỡ ở #58), PoC-5 phần build (#51), sau `l0a-15`; đề xuất lệnh build/test cho TASK-009; dẫn CR-003 (D-102/D-103) cho các lệch thiết kế |
| Phải sửa | Dòng 21, 46, 47, 127 của `poc-results` còn nêu "gỡ cờ `AUTHZ_ALLOW_MISSING_FIXTURE`" là điều kiện mở hoặc bảo đặt cờ: cờ đã gỡ (#58), sửa lại. L14-04 (ví dụ `ticket.close` ở security §14.1 không có trong ma trận): ghi là lệch cần CR, không sửa security-design (APPROVED) |
| Được sửa | `docs/poc/**`, `docs/plan/STATE.md` (một dòng). Không sửa `docs/design/**`, không ghi decision-log (đề xuất trong PR) |
| Dừng và hỏi | Đóng L0A là quyền người dùng (Q7): PR chỉ đề xuất, không ghi "L0A đã đóng" |
| Commit | `docs(poc): summarize l0a poc results` |

### 3.4c. Khi Claude vắng (31/10/2026)

Claude hết hạn mức. Trong lúc vắng: Codex vẫn **không merge**. PR của Codex chờ Claude review khi quay lại, hoặc người dùng tự review và merge khi CI xanh.
Việc đang mở: PR #56 (áp CR-003, chờ người dùng merge), #54 (draft CR-003, đóng sau #56). Quyết định còn chờ người dùng: NT-A2 (người rà hàng fixture), phạm vi trưởng/phó BQL khi seed (mặc định `global`, xem PR #57).

### 3.5. Ghi chú cho việc Claude làm (để Codex review)

- `L0A-11` (seed): test DB của L0A-2/L0A-3 ghi vào DB dev các dòng chỉ-thêm không xóa được (`audit_log`). Vì vậy seed tất định phải chạy ngay sau `db:reset`: `db:reset` = drop → migrate → seed. Không seed chồng lên DB đã chạy test (finding F4 của opus ở PR #28).

## 4. Prompt cố định gửi Codex

```text
Đọc AGENTS.md, docs/plan/STATE.md và docs/handoff/codex/queue-l0a.md.
Lặp cho tới khi hết việc:
1. git fetch; xem git branch -r và gh pr list.
2. Chọn việc đầu tiên ở mục 3 có điều kiện "Bắt đầu khi" đã thỏa và chưa làm
   (việc implement: chưa có nhánh codex/<id>-* hay PR; re-check/review: bảng Re-check hoặc tệp review còn trống).
3. Làm theo đúng mục 2 và mô tả của việc đó, trong worktree mới từ origin/main; mở PR. Không merge.
4. Báo một dòng: số PR và tóm tắt. KHÔNG dừng ở đây, KHÔNG chờ review: quay lại bước 1.
Chỉ dừng khi: không còn việc đủ điều kiện (báo "chưa có việc"), hoặc gặp điều kiện "Dừng và hỏi"
(báo câu hỏi kèm mặc định đề xuất). Lúc dừng, liệt kê mọi PR đã mở trong lượt này.
```
