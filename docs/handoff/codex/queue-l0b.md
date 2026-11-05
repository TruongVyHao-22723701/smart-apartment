# Hàng việc của Codex — slice `L0B`

**Trạng thái:** đang dùng, tạo 31/10/2026 sau khi đóng `L0A` (D-106). Brief của lát: `docs/handoff/codex/slice-01-l0b.md` (APPROVED, D-101).
Tệp này là nơi giao việc cho Codex. Người dùng chỉ cần gửi Codex một prompt cố định (mục 4).
Tiến độ theo dõi bằng PR, không ghi vào tệp này. Mẫu: `docs/handoff/codex/queue-l0a.md` (lưu trữ, `L0A` đã đóng).

## 1. Cách làm

| Bước | Ai | Làm gì |
|---|---|---|
| 1 | Claude | Thêm hoặc sửa việc trong tệp này qua PR; **người dùng merge** (D-092 chỉ áp cho `L0A`, D-101) |
| 2 | Codex | Chạy prompt cố định ở mục 4 |
| 3 | Codex | Chọn việc theo mục 3, làm trong worktree riêng, chạy kiểm tra, mở PR. Không merge |
| 4 | Claude | Review trong worktree riêng, ghi `docs/reviews/claude-l0b-<n>.md` (nhánh + SHA) theo `docs/reviews/_template.md`; task có cột "opus" thì opus-architect review thêm |
| 5 | Codex | Trả lời từng finding (ACCEPT / REJECT / DEFER), sửa trên cùng nhánh |
| 6 | Claude | Re-check, đánh dấu từng finding đã kiểm |
| 7 | Người dùng | Merge khi CI xanh và không còn finding High/Medium mở (cổng plan §10.1) |

| Làn | Người chủ (D-090) | Agent | Task theo chặng (brief §5.2) |
|---|---|---|---|
| A | Trương Vỹ Hào | Claude | E1: `L0B-2` → lát `S01` (cần brief riêng, người dùng gỡ D-002); E6: `L0B-3`, `L0B-5`, `L0B-12`; E8: `L0B-6`; `L0B-10` chỉ khi người dùng đồng ý riêng |
| B | Nguyễn Nhật Minh Quang | Codex | E1: `L0B-11` → `L0B-1`; E2: `L0B-13` phần 1; E3: `L0B-7`; E4–E5: `L0B-8`, `L0B-13` phần 2; E6: `L0B-4`, `L0B-9` |

Giới hạn WIP (plan §8.4; cập nhật 05/11/2026): Codex làm `s01-4` trước, `l0b-8` sau khi mở PR `s01-4`. Mỗi người ≤ 1 task đang làm, toàn dự án ≤ 2 worktree implement.

## 2. Quy tắc cho Codex

- Đọc theo thứ tự: `AGENTS.md`, `docs/plan/STATE.md`, tệp này, rồi mục `T08-L0B-<n>` của brief.
  Ngoài ra chỉ đọc tài liệu mà brief §2 nêu cho task đó.
- Mỗi việc dùng một worktree và một nhánh, tạo từ `origin/main` mới nhất:
  `git fetch && git worktree add ../SmartApartment-<id> -b codex/<id>-<chủ-đề> origin/main`
- Chỉ sửa tệp trong ô "Được sửa" của task ở brief §6. Tệp nóng (brief §3): `compose.yaml` một PR tại một thời điểm;
  chuỗi migration do làn A giữ (cần migration thì dừng và hỏi Claude); không sửa khởi động `apps/api` khi PR khác đang sửa.
  Tệp đăng ký dùng chung (`auth.module.ts`, `App.tsx`, `RoleShell.tsx`, `main.tsx`, `index.html`): chỉ thêm dòng đăng ký, một PR tại một thời điểm.
- Chỉ cài gói có trong brief §4.1, đúng bản ghim, khi tới task tương ứng. Không cài gói ở brief §4.2 cột "Phương án gói".
- Không làm mục chưa duyệt (MFA/TOTP, Web Push, LLM ngoài, Payload Approval Policy, FR mới cho Kill Switch). Không bắt đầu `L0B-10`.
- PR điền đủ `.github/pull_request_template.md`; một dòng `docs/plan/STATE.md`. Commit theo `type(scope): ...`.
- Không merge, không sửa mục APPROVED, không sửa tệp này.

## 3. Hàng việc (làm từ trên xuống; bỏ qua việc đã có nhánh `codex/<id>-*` hoặc PR đang mở)

Chỉ giao các task đã đủ phụ thuộc theo brief §5.1. `L0B-4`, `L0B-9` (E6) và `L0B-8` sẽ được thêm khi tới chặng.

| Thứ tự | Id | Loại | Bắt đầu khi | Nhánh |
|---|---|---|---|---|
| 0 | `recheck-<task>` | Re-check | Tệp `docs/reviews/codex-<task>.md` của Codex có "Author response" nhưng bảng "Re-check" chưa điền | nhánh review cũ của Codex |
| 1 | `review-<task>` | Review | Claude thêm dòng ở đây khi mở PR làn A (`L0B-2`…) | `codex/review-<task>` |
| 2 | `l0b-11` | Implement | ngay (`L0A` đã đóng, D-106; Caddy duyệt D-101) | `codex/l0b-11-https-demo` |
| 3 | `l0b-1` | Implement | ngay sau khi mở PR `l0b-11` (không đụng tệp của nhau) | `codex/l0b-1-account-admin` |
| 4 | `l0b-13-p1` | Implement | PR `l0b-1` đã merge | `codex/l0b-13-e2e-base` |
| 5 | `l0b-7` | Implement | PR `l0b-11` đã merge | `codex/l0b-7-pwa` |
| 6 | `s01-4` | Implement | ngay (S01-3 đã merge). Đọc `slice-02-s01.md` mục T08-S01-4; màn hình RES, chế độ lịch sử chỉ đọc FR-RES-16; đạt checklist `docs/design/ui-motion-direction-v0.1.md` §8; làm đủ brief S01-4: API đọc `GET /me/history` (module RES, chỉ đọc), OpenAPI + client, `apps/web/src/features/res`, đăng ký route/menu tối thiểu, test; không thêm gói/migration, không đổi lõi Policy (cần quyền mới thì dừng và hỏi) | `codex/s01-4-res-web` |
| 7 | `l0b-8` | Implement | ngay (`L0B-7` đã merge). Brief `slice-01-l0b.md` §6 T08-L0B-8: trang thử PoC-6 giải mã QR + báo cáo; `zxing-wasm` 3.1.5 chỉ nếu thiếu `BarcodeDetector`; người dùng chạy trên iPhone + Android | `codex/l0b-8-qr-poc` |
| 8 | `l0b-6` | Implement | ngay (`L0A` đã đóng). Brief `slice-01-l0b.md` §6 T08-L0B-6: Kill Switch + cờ AI, QT-09; NT-G2, G6, G7, G8; vai theo D-050. Cần migration thì dừng và hỏi Claude. opus review | `codex/l0b-6-killswitch` |
| 9 | `l0b-5` | Implement | ngay (`L0B-2` đã merge). Brief §6 T08-L0B-5: job retention bằng vai `sa_retention`; chỉ sửa `platform` (retention) | `codex/l0b-5-retention` |

Nếu không việc nào đủ điều kiện, Codex báo "chưa có việc" và dừng, không tự chọn việc khác.

### 3.1. Mẫu cho mọi `review-<task>`

| | |
|---|---|
| Worktree | `git worktree add ../SmartApartment-review-<task> -b codex/review-<task> origin/main`, rồi `git fetch origin <nhánh của PR>` để đọc diff. Không sửa mã của PR được review |
| Đối chiếu | Mục `T08-<task>` ở brief §6, §3, §4, §7 và tài liệu thiết kế mà mục đó nêu. Kiểm: phạm vi tệp; gói đúng bản ghim (D-101); log không có PII; không commit `.env` thật |
| Chạy | Lệnh kiểm tra chung ở brief §6 cùng lệnh riêng của task; ghi NOT RUN nếu không chạy được Docker/PG |
| Đầu ra | `docs/reviews/codex-<task>.md` theo `docs/reviews/_template.md`, ghi nhánh và SHA đã review; mở PR riêng chỉ chứa tệp này |

### 3.2. `l0b-11` — môi trường demo HTTPS (T08-L0B-11)

| | |
|---|---|
| Mục tiêu | Brief §6 `T08-L0B-11`: profile Compose `demo`, Caddy `caddy:2.11.7-alpine` (ghim digest) làm reverse proxy cùng origin cho web build và api, `tls internal`; hướng dẫn cài chứng chỉ gốc lên Android/iOS; chỉ LAN |
| Được sửa | `ops/https/**`, `compose.yaml` (chỉ profile `demo`), `.env.example` |
| Nghiệm thu | Theo brief; ghi rõ phần chạy trên điện thoại thật là NOT RUN nếu Codex không có thiết bị (người dùng chạy, ảnh chụp bổ sung vào PR) |
| Dừng và hỏi | Cần tên miền thật, chứng chỉ công khai, mở ra Internet; cần sửa `trust proxy` trong khởi động `apps/api` (thuộc `L0B-3` làn A) |
| Commit | `feat(ops): add https demo profile` |

### 3.3. `l0b-1` — quản trị tài khoản, vai trò, phạm vi (T08-L0B-1)

| | |
|---|---|
| Mục tiêu | Brief §6 `T08-L0B-1`: api §8.1 (`/accounts`, `/accounts/{id}/roles`), màn hình QT-01, QT-02; không sửa lõi Policy/Guard. **Trừ cờ buộc đổi mật khẩu** (security §6 dòng "Đặt lại mật khẩu", PROPOSAL, SEC-02): phần đó thuộc CR-004 (DRAFT, chờ người dùng duyệt), không làm ở task này |
| Đặt lại mật khẩu (31/10/2026) | `PATCH /accounts/{id}` đặt lại = trong **một** transaction: khóa dòng `user_account` `FOR UPDATE`, máy chủ sinh mật khẩu tạm ngẫu nhiên (≥ 16 ký tự), băm argon2id như L0A-5, đặt `password_changed_at = clock.now()`, **thu hồi tường minh** mọi phiên còn sống của user (`revoked_reason = 'password_reset'`; vị từ `created_at >= password_changed_at` chỉ là lớp thứ hai, test biên cùng mốc bằng FixedClock theo AUTH-RV-01), xóa `failed_count`/`locked_until`, ghi audit **`account.password_reset`** (tên đã có ở security §8; đối tượng `user_account`, không mật khẩu/tên đăng nhập), rồi gọi `PasswordChangeFlag.require(tx, userId)`. Quản trị HT **không** đặt lại tài khoản của chính mình: `id` = người gọi ⇒ 403 `FORBIDDEN` (PROPOSAL CR-004 Q7; nếu người dùng bác Q7 thì bỏ kiểm này và test của nó). `POST /accounts` **không** trả mật khẩu (thân phản hồi vào kho idempotency 24 giờ): tài khoản mới mang hash của chuỗi ngẫu nhiên không ai biết, gọi `PasswordChangeFlag.require`, Quản trị HT lấy mật khẩu tạm đầu tiên bằng đặt lại (CR-004 C2). Mật khẩu tạm trả **một lần** trong thân phản hồi (`Cache-Control: no-store`), không log, không audit, không lưu rõ, không vào kho idempotency (`PATCH` không có Idempotency-Key); DTO `format: 'password'`, không `example`; QT-02 không giữ mật khẩu tạm trong cache truy vấn (PROPOSAL, chờ người dùng xác nhận cùng CR-004) |
| Điểm nối CR-004 | Tạo `apps/api/src/auth/password-change-flag.ts`: lớp trừu tượng `PasswordChangeFlag` với `require(tx: TxContext, userId: string): Promise<void>` và bản giữ chỗ `NoPasswordChangeFlag` (không làm gì, chú thích "thay bằng CR-004"), đăng ký `{ provide: PasswordChangeFlag, useClass: NoPasswordChangeFlag }` trong `auth.module.ts` theo mẫu `ClosedBqtStepFlag`/`NoResidencyReader`. Không thêm cột, migration, guard hay `POST /auth/password`; khi CR-004 được duyệt, làn A thay bản giữ chỗ |
| Được sửa | `apps/api/src/auth/admin/**`, `apps/web/src/features/admin/**` (QT-01/02); chỉ phần đăng ký trong `apps/api/src/auth/auth.module.ts` (controller/provider), `apps/web/src/App.tsx` và `apps/web/src/app/RoleShell.tsx` (route/menu); hàng fixture NT-A cho action mới nếu thiếu, tệp sinh lại bằng `npm run openapi` / `api:client`; tệp mới `apps/api/src/auth/password-change-flag.ts` (chỉ điểm nối ở trên) |
| Nghiệm thu | FR-AUTH-07; NT-I1, NT-I2; NT-A `account.manage`, `role.assign`; thu hồi phiên khi đổi vai trò/khóa; audit không PII; AUTH-RV-01 (test biên `password_changed_at`); test: sau đặt lại, phiên cũ 401, đăng nhập bằng mật khẩu tạm được, `PasswordChangeFlag.require` được gọi đúng một lần trong cùng transaction ở cả đặt lại và tạo tài khoản; tự đặt lại bị 403; quét `idempotency_key`/`audit_log` không có mật khẩu tạm. PR ghi rõ "buộc đổi lần đầu: chưa có, chờ CR-004" |
| Review | Claude + **opus-architect** (D-101 Q11: điểm leo thang quyền) |
| Dừng và hỏi | Cần email đặt lại mật khẩu (SEC-02); cần đổi lõi Policy; cần migration (chuỗi làn A); cần cột/guard/endpoint của CR-004 |
| Commit | `feat(auth): add account and role admin` |

### 3.4. `l0b-13-p1` — E2E phần 1 (T08-L0B-13, D-101 Q8)

| | |
|---|---|
| Mục tiêu | Brief §6 `T08-L0B-13` phần 1: cài `@playwright/test` 1.64.1 (gốc repo, dev) và chỉ Chromium trong CI; cấu hình, đăng nhập, shell theo vai, một ca 403; `npm run e2e`; job CI riêng |
| Được sửa | `e2e/**`, `playwright.config.*`, `package.json` gốc (script + devDependency), `package-lock.json`, job CI mới trong `.github/workflows/**` (Claude review) |
| Nghiệm thu | Test không phụ thuộc thứ tự, reset seed trước mỗi lần; không ảnh/video chứa dữ liệu ngoài seed; ghi thời gian chạy CI vào PR |
| Dừng và hỏi | Cần trình duyệt ngoài Chromium; hạn mức phút Actions không đủ (AS-06) |
| Commit | `test(e2e): add playwright base flows` |

### 3.5. `l0b-7` — PWA và khung nhập bù ngoại tuyến (T08-L0B-7)

| | |
|---|---|
| Mục tiêu | Brief §6 `T08-L0B-7`: manifest, service worker viết tay (D-101 Q4) chỉ cache vỏ, không cache `/api/*`, `GET /files/*`; băng "Có bản mới"; phát hiện mất mạng; PoC-5 phần PWA |
| Được sửa | `apps/web/public/manifest.webmanifest`, `apps/web/src/pwa/**`, `apps/web/src/app/**` (băng trạng thái), `vite.config.*`, `apps/web/index.html` (link manifest), `apps/web/src/main.tsx` (đăng ký SW); header `no-store` ở `apps/api` chỉ khi không có PR khác đang sửa khởi động `apps/api` |
| Nghiệm thu | Theo brief; cài trên Android Chrome và iPhone Safari qua HTTPS của `l0b-11` do người dùng chạy, ảnh chụp trong PR |
| Dừng và hỏi | Cần Web Push; đồng bộ ngoại tuyến tự động; PWA không đạt trên iOS (xin `vite-plugin-pwa` 2.0.0, D-101 Q4) |
| Commit | `feat(web): add pwa shell and offline banner` |

## 4. Prompt cố định gửi Codex

Mô hình đề xuất: Codex mặc định của người dùng (không đổi).

```text
Đọc docs/plan/STATE.md và docs/handoff/codex/queue-l0b.md (AGENTS.md đã tự nạp). Brief chỉ đọc mục của task.
Lặp cho tới khi hết việc:
1. git fetch; xem git branch -r và gh pr list.
2. Chọn việc đầu tiên ở mục 3 có điều kiện "Bắt đầu khi" đã thỏa và chưa làm
   (việc implement: chưa có nhánh codex/<id>-* hay PR; re-check/review: bảng Re-check hoặc tệp review còn trống).
3. Làm theo đúng mục 2 và mô tả của việc đó, trong worktree mới từ origin/main; mở PR. Không merge.
4. Báo một dòng: số PR và tóm tắt. KHÔNG dừng ở đây, KHÔNG chờ review: quay lại bước 1.
Chỉ dừng khi: không còn việc đủ điều kiện (báo "chưa có việc"), hoặc gặp điều kiện "Dừng và hỏi"
(báo câu hỏi kèm mặc định đề xuất). Lúc dừng, liệt kê mọi PR đã mở trong lượt này.
```
