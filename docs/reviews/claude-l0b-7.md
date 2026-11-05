# Review — L0B-7 PWA và băng ngoại tuyến (Claude, 05/11/2026)

**Scope:** PR #84 — `apps/web/public/manifest.webmanifest`, `apps/web/src/pwa/**` (`worker.js`, `build.ts`, `register.ts`,
`runtime.ts`, README, test), `apps/web/src/app/PwaRoot.tsx`, `main.tsx`, `index.html`, `vite.config.ts`, `apps/api/src/app.setup.ts`
(`no-store`) và test; đối chiếu brief `docs/handoff/codex/slice-01-l0b.md` §6 T08-L0B-7, §4 (gói được duyệt, D-101 Q4),
`docs/design/ui-flows-v0.1.md` §8–§9, `ops/https/Caddyfile` (header `/api`, `/files`, SPA).
**Branch + commit SHA reviewed:** `codex/l0b-7-pwa@fa318895d71cb61baf17a7c00d8bc83f8d0797e8` (đứng trước `main` ở `aff707a`).
**Not reviewed:** không cài PWA trên Android/iPhone (NOT RUN, xem "Needs the user"); không chạy `docker compose --profile demo`.
Đã chạy cục bộ: `vitest` web (12 test `pwa` xanh; 1 test cũ `app.test.tsx` "logs in then loads /auth/me…" chập chờn do timeout
`findBy` 1 s khi máy tải nặng, không thuộc PR này), `tsc`, `prettier`, `eslint`, `vite build` (sinh `sw.js` đúng allowlist: 1 JS, 1 CSS,
`index.html`, manifest, 2 biểu tượng). Thử đăng ký SW trong trình duyệt tích hợp của app Claude thất bại (môi trường không cho đăng ký
SW), nên **chưa có bằng chứng CacheStorage trên Chromium thật**; xem L0B7-06. opus: Không (brief §6).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kết luận:** đạt phạm vi: không thêm gói (SW viết tay, plugin Vite 20 dòng, đúng D-101 Q4), manifest `lang: vi`/`standalone`,
SW chỉ cache allowlist build, bỏ qua mọi `/api|/files`, non-GET, origin khác, URL có query, tài sản ngoài danh sách; HTML ghim
phiên bản cùng chunk; cập nhật chờ người dùng bấm "Tải lại" (khóa khi còn thao tác chưa rõ); `no-store` đặt trước guard/filter
(kể cả 404) và Caddy đã có `Cache-Control no-store` cho `/api`, `/files` trả 404; không dùng `localStorage`/IndexedDB; health được
miễn rate limit nên probe 5 s không tự gây 429. Không có High/Medium; 6 Low.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| L0B7-01 | Low | `apps/web/src/pwa/runtime.ts` `account()` | Lần nhận diện tài khoản đầu tiên (`identity` từ `undefined` sang id/`null`) cũng tăng `epoch`, xóa `unknown`, đặt `inFlight` 0. Request khác đã gửi trước khi `auth/me` đầu tiên trả về sẽ bị ném `AbortError "Session changed"` dù cùng một phiên; ví dụ trang tải song song nhiều truy vấn cùng lúc `me` | FACT (đọc mã: `epoch++` không phụ thuộc `changed`; test "forgets page state" chỉ kiểm chuyển a→b) | Chỉ tăng epoch/xóa trạng thái khi đổi tài khoản thật (`identity` đã biết); thêm test request đang bay khi `me` đầu tiên về |
| L0B7-02 | Low | `runtime.ts` `check()` | Probe `/api/v1/health` chạy mãi mỗi 5 s trên mọi tab, kể cả khi tab ẩn; ui-flows §8 chỉ đòi "thất bại 2 lần cách 5 s", không đòi thăm dò liên tục khi đang khỏe. Tốn pin điện thoại và thêm ~12 dòng log/phút/tab | FACT (đọc mã; `/health` miễn rate limit nên không 429) | Hạ nhịp khi khỏe (ví dụ 30 s) và/hoặc bỏ qua khi `document.hidden`, thăm lại ngay khi `visibilitychange`/`online` |
| L0B7-03 | Low | `PwaRoot.tsx` mục "Cài ứng dụng" | Hướng dẫn cài luôn hiện cho mọi vai ở mọi lần, trong khi ui-flows §9 ghi "hiển thị cho BV/KY lần đầu" | FACT (so sánh với §9, dòng iOS) | Lọc theo vai khi shell vai trò có sẵn (S10-2/S14-4); hiện tại không chặn |
| L0B7-04 | Low | `PwaRoot.tsx` `<fieldset disabled>` | Khi ngoại tuyến fieldset khóa mọi `button/input/select` gốc, kể cả điều khiển chỉ-đọc (lọc, tab, đăng xuất). Brief/§8 chỉ yêu cầu khóa nút ghi; xem dữ liệu đã tải vẫn được phép | FACT (hành vi HTML của `fieldset[disabled]`; README ghi rõ cách này) | Chấp nhận cho khung L0B vì chưa có phân biệt ghi/đọc; lát nghiệp vụ cần cơ chế loại trừ (ví dụ chỉ khóa nhóm `data-write`) trước khi dùng cho biểu mẫu thật |
| L0B7-05 | Low | `apps/web/vite.config.ts:4` | Vite 8 cảnh báo nạp cấu hình native: `import "./src/pwa/build"` không có đuôi tệp | FACT (cảnh báo khi build; đổi thành `build.ts` thì `tsc` báo TS5097 nếu không bật `allowImportingTsExtensions`) | Không chặn; nếu Vite đổi thành lỗi thì bật `allowImportingTsExtensions` cùng lúc |
| L0B7-06 | Low | `worker.test.ts`, `register.test.ts` | Test SW chạy mã nguồn trong VM với cache giả; không có bằng chứng CacheStorage/vòng đời SW trên trình duyệt thật (README cũng thừa nhận). Hồi quy kiểu "SW trả `/api` từ cache" chỉ bị bắt trong VM | FACT (đọc test; thử SW trong trình duyệt tích hợp không khả thi) | Thêm một ca Playwright (Chromium, localhost là secure context) vào `L0B-13` phần 2: sau khi đăng ký, `caches` chỉ chứa allowlist, không có `/api`; nên có trước nghiệm thu PoC-5 |

## Author response (filled by the other agent, one row per finding)
Codex không dùng được trong phiên này; Claude trả lời và sửa thay Codex (tác giả) theo yêu cầu của phiên điều phối, theo `review-cycle` bước 4.
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| L0B7-01 | ACCEPT | Đọc lại `account()`: bump vô điều kiện. Test mới tái hiện request bay trước `me` đầu tiên. | `runtime.ts`: lần nhận diện đầu tiên chỉ ghi `identity`, không đổi epoch/trạng thái; `runtime.test.ts` thêm ca "does not abort… first identity". 12 test `src/pwa` xanh. Commit `3e8b843` |
| L0B7-02 | DEFER | Hành vi hợp lệ theo ui-flows §8 (cần probe để phát hiện mất mạng thầm lặng); nhịp 5 s là lựa chọn của tác giả, `/health` miễn rate limit. Với 2 tòa nhà, tải không đáng kể. | Ghi vào backlog; tinh chỉnh (ẩn tab / nhịp khi khỏe) khi `L0B-8` đo trên điện thoại thật; không chặn merge |
| L0B7-03 | DEFER | Cần biết vai của người dùng; shell theo vai trò thuộc S10-2/S14-4 (brief §5, `L0B-7` là phụ thuộc của chúng). | Lát S10-2/S14-4 lọc hiển thị theo vai |
| L0B7-04 | DEFER | Đúng thiết kế khung; chưa có biểu mẫu ghi thật để phân biệt. | Lát nghiệp vụ đầu tiên có nút ghi (S05/S06) quyết định cơ chế loại trừ; ghi chú ở README PWA hiện có |
| L0B7-05 | REJECT | Thử đổi sang `build.ts`: `tsc --noEmit` lỗi TS5097; chỉ là cảnh báo, build xanh. Giữ nguyên, tránh đổi `tsconfig`. | Không đổi |
| L0B7-06 | DEFER | Cần Playwright Chromium, nằm ở PR #85 (`L0B-13`). | Xem checkpoint #85 (`claude-l0b-13.md`): kiểm khả thi thêm ca SW thật; nếu không thì giữ làm việc của `L0B-13` phần 2 |

## Re-check (reviewer, after fixes)
Re-checked at `codex/l0b-7-pwa@49aa4cf` (mã cuối: sửa `3e8b843` + merge `origin/main`); head `32cc9df` chỉ thêm tệp review và một dòng state-history. CI `checks` xanh trên `32cc9df`.
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L0B7-01 | YES | `git diff fa31889 3e8b843` chỉ đổi `account()` và thêm 1 test; `vitest run src/pwa` 12/12 xanh; test cũ về đổi a→b, logout, 401 vẫn xanh. |
| L0B7-02 | n/a | DEFER (Low), không chặn merge. |
| L0B7-03 | n/a | DEFER (Low). |
| L0B7-04 | n/a | DEFER (Low). |
| L0B7-05 | n/a | REJECT có bằng chứng (TS5097), đồng ý. |
| L0B7-06 | n/a | DEFER (Low), theo dõi ở `L0B-13`. |

## Needs the user
- **PoC-5 phần PWA (thiết bị thật):** cài trên ≥ 1 Android Chrome + 1 iPhone Safari qua HTTPS của `L0B-11`, ảnh chụp standalone, kiểm
  `CacheStorage` chỉ có vỏ (README PR mục "Kiểm trên điện thoại thật" 1–6). **Mặc định:** merge phần mã (CI xanh, không High/Medium);
  PoC-5 giữ "chưa đóng" trong `STATE.md` mục "Chờ người dùng" (đã có dòng "cài PWA"). Đóng slice và nghiệm thu thiết bị thuộc người dùng (D-110).
- Không có mục APPROVED/bảo mật/chi phí/gói mới.

## Checkpoint
Done: review PR #84, 6 Low, sửa L0B7-01, merge `origin/main` vào nhánh PR (xung đột chỉ ở `STATE.md`/`state-history.md`, giữ ý của cả hai bên).
Decisions: DEFER L0B7-02…04 và 06; REJECT 05. Open questions: nghiệm thu thiết bị thật (người dùng). Next: CI xanh trên head mới → merge (D-110) → `L0B-13` (#85).
