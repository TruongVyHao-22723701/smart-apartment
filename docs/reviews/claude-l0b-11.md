# Review — L0B-11 HTTPS demo (Claude, 31/10/2026)

**Scope:** PR #70 — `compose.yaml` (profile `demo`), `.env.example`, `ops/https/{Caddyfile,README.md,smoke.mjs,start.ps1}`,
dòng `docs/plan/STATE.md` / `state-history.md`; đối chiếu brief `docs/handoff/codex/slice-01-l0b.md` §3 (quy ước, tệp nóng),
§4.1 (Caddy 2.11.7 ghim digest), §6 T08-L0B-11, §7; mã API liên quan (`auth.config.ts` APP_ORIGINS, cookie `auth.controller.ts`,
khóa đăng nhập `auth.service.ts`).
**Branch + commit SHA reviewed:** `codex/l0b-11-https-demo@e84fb4cb6d568a5c7e6ec65be4933737ac259661`.
**Not reviewed:** không chạy lại `docker compose --profile demo up` và smoke (dựa vào Validation của PR + CI `checks` xanh trên head);
không kiểm thiết bị thật (NOT RUN, xem "Needs the user"). opus: Không (brief §6).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kết luận:** đạt phạm vi brief §6 (chỉ `ops/https/**`, profile `demo`, `.env.example`, STATE); gói duy nhất là image Caddy
2.11.7-alpine ghim digest (§4.1, D-101); không mở CORS, không tắt CSRF, không đụng khởi động API/`trust proxy`; CA nằm trong volume,
`*.key` đã nằm trong `.gitignore`, `check.ps1` quét `BEGIN … PRIVATE KEY`. Khóa đăng nhập tính theo tài khoản (không theo IP),
nên việc mọi điện thoại cùng mang IP proxy không gây khóa chéo (FACT, `auth.service.ts` login). Không có High/Medium; 4 Low.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| L11-01 | Low | `ops/https/Caddyfile:11` | `@outside not remote_ip private_ranges` có thể không bao giờ khớp: khi Docker publish cổng (Docker Desktop/WSL2 NAT hoặc `docker-proxy`), Caddy thấy địa chỉ gateway Docker (dải riêng) chứ không phải IP điện thoại. Dòng này dễ bị hiểu là lớp chặn Internet, trong khi lớp chặn thật là bind IP + firewall | ASSUMPTION (chưa đo `remote_ip` thực tế qua Docker Desktop trên máy này) | Ghi chú cạnh matcher: "phòng thủ thêm, có thể vô hiệu sau NAT của Docker; kiểm soát chính = bind IP RFC1918 + firewall"; hoặc ghi một dòng log/kiểm thử `{remote_host}` một lần rồi ghi kết quả vào README |
| L11-02 | Low | `ops/https/README.md:25` | Bước firewall chỉ nói tạo rule cổng Private/LocalSubnet. Docker Desktop thường đã có rule cho phép theo chương trình (backend) tạo lúc cài, có thể gồm profile Public; khi đó rule cổng hẹp không còn là giới hạn duy nhất | ASSUMPTION (tùy bản cài Docker Desktop) | Thêm bước kiểm: `Get-NetFirewallRule -Direction Inbound -Enabled True \| ? DisplayName -match 'Docker'` và xem profile; nếu có rule Public/Any thì tắt hoặc thu hẹp trong lúc demo. Bind IP riêng vẫn là chặn chính |
| L11-03 | Low | `compose.yaml:90` | `cp -a apps/web/dist/. /srv/` chép đè vào volume `demo-web` mà không xóa bản build cũ; tệp băm cũ tích lũy qua mỗi lần chạy, và khi có service worker (`L0B-7`) dễ lẫn tài sản cũ khi kiểm | FACT (lệnh không xóa `/srv` trước khi chép) | `find /srv -mindepth 1 -delete && cp -a apps/web/dist/. /srv/` |
| L11-04 | Low | `ops/https/start.ps1:34` | `--force-recreate --always-recreate-deps` dựng lại cả `db`, `deps` (chạy lại `npm ci`), `migrate`, `api` mỗi lần khởi động demo; ngắt mọi phiên/test đang dùng DB dev. README chỉ cảnh báo "không reset DB", chưa nói khởi động demo sẽ khởi động lại DB và đổi `APP_ORIGINS` của API dev (Vite `localhost:5173` sẽ bị 403 CSRF trong lúc demo) | FACT (cờ Compose; `APP_ORIGINS` thay toàn bộ giá trị) | Ghi rõ hai hệ quả trong README §Chạy; tùy chọn: chỉ `--force-recreate` cho `api demo-web-build demo-caddy` (`--no-deps` cho phần còn lại) |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| L11-01 | ACCEPT | Giữ nhận định NAT là ASSUMPTION, không khẳng định đã đo IP điện thoại. Caddy validate đạt sau sửa chú thích. | PR #70, `codex/l0b-11-https-demo@dd79e00`: chú thích cạnh matcher rằng Docker NAT có thể che IP client; kiểm soát chính là bind RFC1918 + firewall. Không bật access log. |
| L11-02 | ACCEPT | Chưa xác minh rule trên mọi bản cài Docker, nên hướng dẫn kiểm rule hiệu lực trước demo; không tự đổi firewall máy. | README thêm lệnh chỉ đọc liệt kê rule Docker Inbound đã bật, profile và action; yêu cầu người vận hành thu hẹp/tắt riêng rule Allow Public/Any hoặc remote quá rộng. Không tắt toàn bộ firewall. |
| L11-03 | ACCEPT | FACT: chép đè giữ tệp cũ. Kiểm thực tế trên volume thử riêng `sa-l0b-https-check_demo-web`: thêm sentinel cũ, chạy lại chính service demo-web-build với --no-deps; assert sentinel mất, index.html và assets mới còn; build đạt. | PR #70 thêm `find /srv -mindepth 1 -delete` sau build thành công và trước cp; /srv là named volume demo-web, không xóa đường dẫn máy chủ. |
| L11-04 | ACCEPT | Đọc cờ script và môi trường API xác nhận restart phụ thuộc và thay toàn bộ APP_ORIGINS. Giữ cách dựng lại để cài lockfile và rebuild nhất quán, ghi rõ tác động thay vì đổi vòng đời ở lượt sửa Low. | README cảnh báo restart DB/API làm ngắt phiên/test, yêu cầu ngừng việc dùng chung hoặc project thử riêng; Vite localhost:5173 bị 403 CSRF khi demo; hướng dẫn đưa APP_ORIGINS dev trở lại sau demo. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L11-01 | YES | Chú thích Caddyfile nêu NAT chỉ là phòng thủ thêm; README ghi kiểm soát chính là bind IP và firewall (`git diff e84fb4c dd79e00`). |
| L11-02 | YES | README thêm lệnh chỉ đọc liệt kê rule Docker Inbound và hướng dẫn thu hẹp rule rộng, không tắt firewall. |
| L11-03 | YES | `find /srv -mindepth 1 -delete` trước `cp -a`, tệp băm cũ không tích lũy; Codex đã thử bằng sentinel trong volume riêng. |
| L11-04 | YES | README nêu rõ tác động (dựng lại DB/deps/API, `APP_ORIGINS` đổi, Vite bị 403 CSRF) và cách khôi phục; giữ cách dựng lại là chấp nhận được. |

## Needs the user
- **Nghiệm thu thiết bị thật (brief §6 L0B-11):** HTTPS không cảnh báo, đăng nhập, CSRF, `getUserMedia` trên Android Chrome và iPhone
  Safari đều NOT RUN. Mặc định: người dùng chạy theo README §Kiểm nghiệm, dán bằng chứng (không mật khẩu/token) vào PR #70 rồi mới merge (D-106).
- Bốn Low không chặn merge; mặc định để Codex sửa trên nhánh PR trước khi người dùng merge.

## Checkpoint
Done: review PR #70 tại `e84fb4c`, 4 Low, 0 High/Medium. Decisions: không. Open: trả lời của Codex, bằng chứng thiết bị thật.
Next: Codex trả lời + sửa → Claude re-check → người dùng merge.

## Author checkpoint — 31/10/2026

Codex trả lời 4/4 ACCEPT, sửa tại `codex/l0b-11-https-demo@dd79e00` (PR #70).
PASS: Caddy validate, web build và kiểm sentinel trong volume riêng; Prettier YAML,
`git diff --check`, `scripts/check.ps1` (0 ERROR, decision-log 0 lỗi, secret scan đạt).
Không chạy lại suite API vì chỉ đổi chú thích/tài liệu và thao tác dọn volume web;
không ghi kết quả cũ thành lượt test mới. Không sửa bảng Re-check của reviewer.
Còn mở: Claude re-check 4 mục, Android/iPhone/camera thật NOT RUN, người dùng quyết định merge.

## Re-check checkpoint — 31/10/2026

Claude re-check 4/4 YES tại sau `dd79e00` (đã gộp `main`). Không còn High/Medium. Nghiệm thu thiết bị thật (Android/iPhone/camera) vẫn NOT RUN: việc của người dùng, ghi ở STATE "Chờ người dùng"; không chặn merge vì PR chỉ thêm profile `demo` (LAN), không đổi hành vi mặc định.
