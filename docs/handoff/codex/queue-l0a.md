# Hàng việc của Codex — slice `L0A`

**Trạng thái:** đang dùng, cập nhật 30/10/2026. Brief của lát: `docs/handoff/codex/slice-00-l0a.md` (APPROVED, D-089).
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
| B | Nguyễn Nhật Minh Quang | Codex | `L0A-14`, `9`, `11`, `10`, `15`, và review PR của làn A |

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

| Thứ tự | Id | Loại | Bắt đầu khi | Nhánh |
|---|---|---|---|---|
| 0 | `recheck-<task>` | Re-check | Tệp `docs/reviews/codex-<task>.md` của Codex đã có "Author response" nhưng bảng "Re-check" chưa điền | nhánh review cũ của Codex (`codex/review-<task>`) |
| 2 | `l0a-14` | Implement | ngay | `codex/l0a-14-authz-fixture` |
| 3 | `l0a-9` | Implement | `T08-L0A-6` đã merge | `codex/l0a-9-files` |
| 4 | `l0a-11` | Implement | `T08-L0A-6` đã merge | `codex/l0a-11-seed` |
| 5 | `l0a-10` | Implement | `T08-L0A-5` và `T08-L0A-8` đã merge; Node trên máy ≥ 22.22.2 | `codex/l0a-10-web-shell` |
| 6 | `l0a-15` | Implement | `T08-L0A-10` đã merge | `codex/l0a-15-ui-kit` |
| 1 | `review-l0a-2` | Review | PR #28 đang mở (xem §3.1, dòng `l0a-2`) | `codex/review-l0a-2` |
| 1 | `review-l0a-3` | Review | PR #31 đang mở (xem §3.1, dòng `l0a-3`) | `codex/review-l0a-3` |
| 1 | `review-l0a-5` | Review | PR #34 đang mở (xem §3.1, dòng `l0a-5`) | `codex/review-l0a-5` |
| — | `review-<task>` | Review | mỗi PR mới của làn A (Claude sẽ thêm dòng) | `codex/review-<task>` |

Nếu không việc nào đủ điều kiện, Codex báo "chưa có việc" và dừng, không tự chọn việc khác.

### 3.1. Mẫu cho mọi `review-<task>` (đã dùng ở `review-l0a-1` → PR #25, xong)

Với PR làn A khác: thay số PR, nhánh và mục brief tương ứng; tệp đầu ra `docs/reviews/codex-<task>.md`.


| | |
|---|---|
| Worktree | `git worktree add ../SmartApartment-review-l0a-1 -b codex/review-l0a-1 origin/main`, rồi `git fetch origin claude/l0a-1-skeleton` để đọc diff. Không sửa mã của PR #22 |
| Đối chiếu | Brief §3, §4, mục `T08-L0A-1` ở §6, §7. Kiểm: phạm vi tệp; gói đúng bản ghim (D-089); log không có PII; `/api/v1/health` và `/api/v1/ready`; `compose.yaml` không cần Dockerfile; `.env` thật không bị commit; các lệnh ở §3.2 |
| Chạy | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; `npm run env:init` + `docker compose up -d` nếu chạy được Docker (ghi NOT RUN nếu không) |
| Đầu ra | `docs/reviews/codex-l0a-1.md` theo `docs/reviews/_template.md`, ghi nhánh và SHA đã review; mở PR riêng chỉ chứa tệp này |

**`review-l0a-2` (PR #28, nhánh `claude/l0a-2-db-roles`):** đối chiếu brief mục `T08-L0A-2` ở §6, data-model §5.4 và §7, plan §5.3 (PoC-1).
Kiểm thêm: thuộc tính và quyền của 5 vai DB; không có default privilege nào cho `sa_app`; trigger chỉ-thêm (NT-E1, NT-E3); `db:reset` chỉ chạy trên host local/CI; mật khẩu không lọt vào log hay repo.
Chạy thêm `npm run db:reset`, `npm run db:migrate` (lần hai không có migration mới) và `npm run db:types:check`. Đầu ra: `docs/reviews/codex-l0a-2.md`.

**`review-l0a-3` (PR #31, nhánh `claude/l0a-3-platform`, xếp chồng trên PR #28; chỉ review commit `e6da3ca`):** đối chiếu brief mục `T08-L0A-3` ở §6, data-model §5.5, §6A, §9, api-contract §3, §5, security NT-J1…J6.
Kiểm thêm: binding Idempotency theo AF-023 (khác user, khác id, khác action đều → 422, không lộ phản hồi cũ); hành vi đồng thời NT-J5; rollback toàn luồng ở PoC-7; luật lớp trong `scripts/deps/modules.cjs` khớp §6A; khung lỗi không lộ nguyên nhân của 5xx.
Chạy thêm `npm run deps:check`; thử thêm một import ngược vào `apps/api/src` (không commit) để xác nhận lệnh đỏ. Đầu ra: `docs/reviews/codex-l0a-3.md`.

**`review-l0a-5` (PR #34, nhánh `claude/l0a-5-auth`, xếp chồng trên PR #31; chỉ review commit `747fa24`, phần gộp #31 đã review ở `review-l0a-3`):** đối chiếu brief mục `T08-L0A-5` ở §6, api-contract §8.1, security §6 và NT-F1…F7, data-model (bảng AUTH/IAM).
Kiểm thêm: mã phiên ≥ 128 bit, DB chỉ lưu SHA-256; thuộc tính cookie `__Host-`; guard từ chối mặc định, chỉ `@Public` mở; CSRF + `Origin`/`Sec-Fetch-Site` cho mọi thao tác đổi trạng thái; khóa tạm và phiên thu hồi còn sau khởi động lại; sai tên và sai mật khẩu cùng câu trả lời, thời gian gần nhau; không mật khẩu/login_id rõ trong log hay DB; hạn phiên/ngưỡng khóa đọc từ cấu hình. Ghi nhận xét riêng cho 7 mục PROPOSAL trong mô tả PR #34.
Chạy thêm `npm run db:migrate`, `npm run db:types:check`, `npm exec -w apps/api -- vitest run test/auth`. Đầu ra: `docs/reviews/codex-l0a-5.md`.

### 3.2. `l0a-14` — fixture kỳ vọng NT-A (T08-L0A-14)

| | |
|---|---|
| Mục tiêu | Brief §6, mục `T08-L0A-14`. Fixture kỳ vọng cho mọi cặp (vai trò, action) theo security-design §14.1 (NT-A1/A2). Số cặp lấy từ dòng "Quy mô" ở security-design §5.2: 145 action × 9 vai trò = 1305 cặp (216 cho phép, 1089 chặn). Con số "1.260" ở §14.1 là số của rev.1, đã cũ |
| Nguồn kỳ vọng | Viết **từ SRS §3** (`docs/requirements/srs-v0.1.md`). `docs/design/permission-matrix.json` chỉ dùng để lấy danh sách action và để đối chiếu, không dùng để sinh kỳ vọng |
| Được sửa | `tests/authz/**`, và chỉ thư mục này |
| Tệp | `tests/authz/fixtures/expected-permissions.json` (hoặc `.csv`); `tests/authz/fixtures/README.md` (định dạng, cách người rà); `tests/authz/compare_fixture.py` (Python thư viện chuẩn, chỉ đọc: in số cặp và mọi cặp khác với `permission-matrix.json`, exit 1 nếu số cặp sai) |
| Nghiệm thu | Script chạy được, số cặp khớp; PR liệt kê mọi hàng khác nhau để người rà từng hàng (NT-A2); fixture không phụ thuộc mã Policy |
| Kiểm tra | `python tests/authz/compare_fixture.py`; `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1` |
| Dừng và hỏi | SRS §3 và `permission-matrix.json` mâu thuẫn ⇒ ghi danh sách trong PR, không tự chọn bên nào |
| Commit | `test(authz): add independent NT-A expectation fixture` |

### 3.3. Các việc implement còn lại (`l0a-9`, `l0a-11`, `l0a-10`, `l0a-15`)

Theo đúng mục tương ứng ở brief §6. Claude sẽ bổ sung ghi chú riêng ở đây khi việc gần tới lượt, ví dụ tên tệp hoặc lệnh làn A đã chốt.
Nếu ghi chú chưa có thì làm theo brief.

- `l0a-11` (seed): test DB của L0A-2/L0A-3 ghi vào DB dev các dòng chỉ-thêm không xóa được (`audit_log`). Vì vậy seed tất định phải chạy ngay sau `db:reset`: `db:reset` = drop → migrate → seed. Không seed chồng lên DB đã chạy test (finding F4 của opus ở PR #28).

## 4. Prompt cố định gửi Codex

```text
Đọc AGENTS.md, docs/plan/STATE.md và docs/handoff/codex/queue-l0a.md.
Làm việc đầu tiên ở mục 3 có điều kiện "Bắt đầu khi" đã thỏa và chưa có nhánh codex/<id>-* hoặc PR đang mở
(kiểm bằng: git fetch && git branch -r; gh pr list nếu có). Theo đúng mục 2 và mô tả của việc đó.
Xong thì mở PR, báo số PR và tóm tắt. Không merge. Nếu không có việc đủ điều kiện, báo "chưa có việc" và dừng.
```
