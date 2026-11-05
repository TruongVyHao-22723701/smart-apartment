# Review — DEP-01 release images và stack triển khai (Claude opus, 05/11/2026)

**Scope:** `Dockerfile`, `.dockerignore`, `.github/workflows/images.yml`, `ops/deploy/compose.app.yaml`,
`ops/deploy/Caddyfile.app`, `ops/deploy/edge/compose.yaml`, `ops/deploy/edge/Caddyfile`, `ops/deploy/README.md`;
đối chiếu `compose.yaml`, `ops/https/Caddyfile`, `apps/api/src/app.setup.ts`, `rate-limit.config.ts`,
`rate-limit.service.ts` (chuẩn hoá IPv6), `db/seed/guard.mjs`, `db/tools/migrate.mjs`, `.github/workflows/ci.yml`,
`docs/design/security-design-v0.1.md` §10 (một dòng bảng header).
**Branch + commit SHA reviewed:** `claude/dep-01-images@151e5b7758c7932977572f42cd53a2638e974317` (PR #92).
**Not reviewed:** chạy thật trên VPS/Cloudflare (DEP-02); nội dung `db/roles/apply-roles.mjs`; cấu hình log của api.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Đã kiểm, không có lỗi
- Chuỗi IP: edge chỉ tin `CF-Connecting-IP` khi peer thuộc dải Cloudflare và **ghi đè** `X-Forwarded-For` bằng `{client_ip}`;
  app Caddy tin dải private, api `TRUST_PROXY=uniquelocal` lần ngược đến IP công khai đầu tiên. Client gửi XFF giả qua
  Cloudflare bị ghi đè (FACT: Caddyfile edge dòng 21–23). Cloudflare tự đặt `CF-Connecting-IP` (SOURCE CLAIM, tài liệu Cloudflare).
  `remote_ip` trong Caddy ≥ 2.7 là địa chỉ peer, không theo header (SOURCE CLAIM, tài liệu Caddy). Rate limiter gộp IPv6 theo /64 (FACT).
- Dải IP Cloudflare trong `edge/compose.yaml` khớp https://www.cloudflare.com/ips-v4/ và /ips-v6/ (kiểm 05/11/2026).
- DB không publish cổng; api chỉ có `sa_app`; mật khẩu superuser chỉ ở `db` và `migrate` (chạy một lần); image không chứa
  `db/seed`, `reset.mjs`; `.npmrc` chỉ có `save-exact=true`; api và migrate chạy `USER node`.
- `/files/*` 404, `/assets/*` immutable, `index.html`/service worker `no-cache`, `/api` `no-store`; giới hạn body edge 25 MB > trần ứng dụng 10 MB.
- Mô hình cookie/CSRF không đổi: cùng origin, không CORS, kiểm Origin dựa trên `APP_ORIGINS`, không phụ thuộc Host/`X-Forwarded-Proto`.
- Rollback: `checkOrder` của node-pg-migrate chỉ so phần tiền tố chung, nên image migrate cũ gặp DB mới vẫn thoát 0
  (ASSUMPTION theo mã nguồn node-pg-migrate; nên thử một lần ở staging).

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `.github/workflows/images.yml:29-31,35` | Job duy nhất có `packages: write` cả khi chạy `pull_request` (PR từ nhánh cùng repo nhận token ghi; PR từ fork bị GitHub hạ về read). `actions/checkout` mặc định lưu token vào `.git/config`, mọi bước sau (gồm `npm ci` trong build) chạy với token có quyền ghi GHCR trên runner. Trái nguyên tắc "packages: write chỉ khi push". | FACT (file); SOURCE CLAIM (GitHub docs: fork PR token read-only; checkout `persist-credentials` mặc định true) | Tách 2 job: `build` (mọi sự kiện, `permissions: contents: read`) và `publish` (`if: github.event_name != 'pull_request'`, `packages: write`). Thêm `with: persist-credentials: false` cho checkout. |
| RV-02 | Medium | `ops/deploy/README.md:19`; `edge/Caddyfile:15` | README và chú thích coi tường lửa VPS là lớp chính "443 chỉ từ IP Cloudflare". Cổng do Docker publish **bỏ qua ufw** (gói bị chuyển hướng trước chuỗi INPUT), nên với ufw quy tắc này không có tác dụng; lớp lọc thực tế duy nhất là `@direct 403` của Caddy, sau khi đã bắt tay TLS. | SOURCE CLAIM: docs.docker.com/engine/network/packet-filtering-firewalls/ (kiểm 05/11/2026) | README: lọc 443 bằng firewall của nhà cung cấp VPS (cloud firewall) hoặc quy tắc trong chuỗi `DOCKER-USER`; ghi rõ ufw không đủ. Giữ `@direct` làm lớp phụ. |
| RV-03 | Medium | `ops/deploy/Caddyfile.app:16-21,42-47` | Tài liệu SPA (`index.html`) không có CSP và không có `frame-ancestors`/`X-Frame-Options`. `helmet()` chỉ phủ phản hồi `/api`. security-design §10 yêu cầu "CSP chặt". | FACT (Caddyfile, `app.setup.ts:22`, security-design §10 dòng 278) | Thêm vào khối `handle` cuối: `Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; connect-src 'self'; style-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"` (điều chỉnh theo bundle Vite và zxing-wasm; kiểm quét QR, camera, PWA trên staging trước prod). |
| RV-04 | Medium | `ops/deploy/compose.app.yaml`; `README.md:35` | Stack online không có sao lưu định kỳ; README chỉ trỏ L0B-4. D-098 (RPO 24h, RTO 4h: `pg_dump` hằng ngày + thư mục tệp, một lần diễn tập khôi phục) đã duyệt. Đưa prod lên mà không có job này là trái D-098. | FACT (file); D-098 | Tối thiểu cho PR này: README ghi **cổng chặn** "không deploy prod khi chưa có backup hằng ngày (`docker compose -p sa-prod exec -T db pg_dump -Fc` + tar volume `file-data`) và một lần khôi phục thử". Job thực hiện ở DEP-02/L0B-4. Có thể DEFER nếu cổng chặn được ghi. |
| RV-05 | Low | `edge/Caddyfile:5-17` | Lọc theo IP Cloudflare không xác thực **zone**: bất kỳ tài khoản Cloudflare nào cũng có thể trỏ tên miền của họ về IP VPS và đi qua dải Cloudflare (bỏ qua WAF/rate-limit cấu hình trên zone của dự án). | SOURCE CLAIM (khuyến nghị Authenticated Origin Pulls của Cloudflare) | DEP-02: bật Authenticated Origin Pulls; edge Caddy `tls { client_auth { mode require_and_verify; trust_pool file /certs/cf-origin-pull-ca.pem } }`. |
| RV-06 | Low | `compose.app.yaml:64-67`; `Caddyfile.app:9` | Staging và prod chung mạng `sa-edge`. Container `web` của staging gọi thẳng được `sa-prod-web:8080`, và vì thuộc `private_ranges`/`uniquelocal` nên đặt được `X-Forwarded-For` tuỳ ý: staging bị chiếm có thể vượt rate limit/làm giả IP trong log đăng nhập của prod. | FACT (cấu hình) | Mỗi stack một mạng edge riêng (`sa-edge-prod`, `sa-edge-staging`), edge nối cả hai; hoặc `trusted_proxies` của app Caddy chỉ là IP/subnet cố định của edge. |
| RV-07 | Low | `.dockerignore:9-11,18-20` | Mẫu `.env`, `.env.*`, `*.pem`, `*.key`, `*.log` chỉ khớp ở thư mục gốc. `apps/web/.env.local` (nếu có trên máy dev) sẽ vào build context và Vite nhúng `VITE_*` vào bundle. CI checkout sạch nên image đẩy lên hiện không bị ảnh hưởng. | FACT (cú pháp `.dockerignore` khớp từ gốc context); hiện không có tệp lồng nào | Dùng `**/.env`, `**/.env.*`, `!**/.env.example`, `**/*.pem`, `**/*.key`, `**/*.log`. |
| RV-08 | Low | `Caddyfile.app:17`; `app.setup.ts:22` | Phản hồi `/api` có hai header HSTS (Caddy `max-age=31536000` và mặc định của helmet, thường kèm `includeSubDomains`); trình duyệt chỉ xử lý header đầu tiên, nên kết quả không xác định. security-design §10 đặt HSTS ở proxy TLS. Ngoài ra cổng 80 đóng, nên khách gõ `http://` nhận 521 nếu Cloudflare chưa bật "Always Use HTTPS". | FACT (hai nguồn header); ASSUMPTION (giá trị mặc định của helmet) | Đặt HSTS ở một chỗ: `helmet({ hsts: false })` ở bước sau, hoặc dùng `header >Strict-Transport-Security …` (defer) trong Caddy. README: bật Always Use HTTPS trên Cloudflare. |
| RV-09 | Low | `compose.app.yaml`, `edge/compose.yaml`, `Dockerfile:60-63` | Caddy (web, edge) chạy bằng root; không có `cap_drop`, `no-new-privileges`, `read_only`; node là PID 1 không có `init`. | FACT (image caddy mặc định là root) | Thêm cho api/migrate/web/edge: `security_opt: [no-new-privileges:true]`, `cap_drop: [ALL]` (edge `cap_add: [NET_BIND_SERVICE]`); `read_only: true` + `tmpfs` khi khả thi; `init: true` cho api; web nghe 8080 nên có thể chạy non-root. |
| RV-10 | Low | `images.yml:16,57-60`; `Dockerfile:7`; `compose.app.yaml:11` | `workflow_dispatch` đẩy được image từ bất kỳ nhánh nào; tag GHCR có thể ghi đè; image node/postgres chỉ ghim tag, không ghim digest (Caddy có ghim). Rollback theo tag nên phụ thuộc vào việc tag không bị ghi đè. | FACT (file) | Bước push chỉ chạy khi `github.ref == 'refs/heads/main'` hoặc `startsWith(github.ref, 'refs/tags/v')`; ghi digest vào step summary và cho phép `IMAGE_TAG` dạng `@sha256:…`; ghim digest cho node và postgres. |
| RV-11 | Low | `edge/compose.yaml:18-19`; `README.md:17` | Nếu tạo bản ghi AAAA, Cloudflare kết nối origin bằng IPv6; với bridge chỉ IPv4, docker-proxy chuyển tiếp và địa chỉ nguồn thành gateway của bridge → `@direct` trả 403 cho mọi request (fail-closed, lỗi khả dụng, không phải lỗ hổng). | ASSUMPTION (hành vi userland-proxy của Docker; cần kiểm trên VPS) | README: chỉ tạo bản ghi A; hoặc bật IPv6 cho mạng Docker và kiểm lại. |
| RV-12 | Low | `README.md:17,23` | `staging.<domain>` và `app.<domain>` là cùng site, nên SameSite=Lax không chặn request từ staging sang prod. Lớp bảo vệ còn lại là token CSRF + kiểm Origin (vẫn đủ). `__Host-` chặn staging ghi cookie cho prod. | FACT (định nghĩa same-site theo registrable domain) | README: `APP_ORIGINS` của prod chỉ chứa đúng origin prod; tuỳ chọn: đặt staging ở tên miền đăng ký riêng. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Tách job `build` (PR, contents: read) và `publish` (chỉ main/tag `v*`, packages: write); `persist-credentials: false` cả hai. | Đọc lại workflow; CI `images` trên PR chỉ chạy job build |
| RV-02 | ACCEPT | README: lọc 443 bằng cloud firewall hoặc `DOCKER-USER`, ghi rõ ufw không đủ; `@direct` là lớp phụ. | Đọc README |
| RV-03 | ACCEPT | CSP chặt + `X-Frame-Options DENY` + `Permissions-Policy` cho tài liệu SPA trong `Caddyfile.app`. | Smoke: header có mặt; trang /login hiển thị, console không lỗi CSP. QR/zxing/PWA kiểm lại trên staging (DEP-02) |
| RV-04 | DEFER | Cổng chặn prod ghi trong README (backup hằng ngày + khôi phục thử + backup trước deploy prod); script làm ở L0B-4 (session riêng đang chạy). | Đọc README §Cổng chặn prod |
| RV-05 | DEFER | Bật Authenticated Origin Pulls ở DEP-02 (cần tài khoản Cloudflare của người dùng); đã ghi README bước 2. | — |
| RV-06 | ACCEPT | Mạng edge riêng `sa-edge-staging`/`sa-edge-prod` qua `EDGE_NETWORK`; edge nối cả hai. | Smoke stack chạy với `EDGE_NETWORK=sa-edge-staging` |
| RV-07 | ACCEPT | `.dockerignore` dùng `**/`. | Build lại đạt |
| RV-08 | ACCEPT | Caddy dùng `?Strict-Transport-Security` (chỉ đặt khi upstream chưa có); README bật Always Use HTTPS. | Smoke: `/api/v1/ready` có đúng 1 header HSTS |
| RV-09 | ACCEPT | `no-new-privileges`, `cap_drop: ALL` cho migrate/api/web (web + edge giữ `NET_BIND_SERVICE` vì binary caddy có file capability); api `init`, `read_only`, tmpfs `/tmp`. Caddy non-root: DEFER. | Smoke: stack healthy; api uid 1000; ghi `/repo` bị chặn, ghi thư mục tệp được |
| RV-10 | ACCEPT | Push chỉ từ main/tag `v*`; digest ghi vào run summary; ghim digest node và postgres. | Đọc workflow, Dockerfile, compose |
| RV-11 | ACCEPT | README: chỉ tạo bản ghi A. | Đọc README |
| RV-12 | ACCEPT | README: `APP_ORIGINS` chỉ đúng origin của môi trường đó. | Đọc README |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | `images.yml`: job `build` chỉ `pull_request`, `contents: read`; job `publish` chỉ khi không phải PR và ref là `main` hoặc tag `v*`, mới có `packages: write`; cả hai checkout `persist-credentials: false`; `GITHUB_TOKEN` chỉ nằm trong env của bước push. |
| RV-02 | YES | `README.md` bước 3: lọc 443 bằng cloud firewall hoặc `DOCKER-USER`, ghi rõ `ufw` không đủ, `@direct 403` là lớp phụ. Nit (Low, không chặn): chú thích `edge/Caddyfile:2` vẫn ghi "network sa-edge". |
| RV-03 | YES | `Caddyfile.app:46-53`: CSP chặt (`frame-ancestors 'none'`, `object-src 'none'`, `'wasm-unsafe-eval'` cho zxing), `X-Frame-Options DENY`, `Permissions-Policy` trên tài liệu SPA. `apps/web/index.html` không có script/style inline. Hành vi QR/camera/PWA với CSP vẫn phải kiểm trên staging (DEP-02), như tác giả đã ghi. |
| RV-04 | YES (DEFER chấp nhận) | `README.md` § "Cổng chặn prod": cấm deploy `sa-prod` khi chưa có backup hằng ngày `pg_dump -Fc` + tar `file-data`, một lần khôi phục thử có biên bản, và backup trước mỗi lần deploy prod. Đúng điều kiện DEFER đã nêu; job thực hiện ở L0B-4. |

Re-check tại `claude/dep-01-images@bb844cd`, 05/11/2026: `docker compose config -q` đạt cho `compose.app.yaml` (với biến giả) và `edge/compose.yaml`;
mạng edge tách `sa-edge-staging`/`sa-edge-prod` (RV-06) đã thấy trong cả hai tệp compose. Không còn finding High/Medium nào mở:
RV-01…RV-03 đã sửa, RV-04 DEFER có cổng chặn ghi lại; RV-05 (Low) DEFER sang DEP-02; RV-06…RV-12 (Low) ACCEPT.

## Needs the user
- **RV-04 (D-098, chi phí/vận hành):** lưu bản sao lưu ở đâu (chỉ trên VPS, hay thêm một bản ngoài VPS). Mặc định: `pg_dump` + tar hằng ngày trên VPS, giữ 7 bản, tải bản mới nhất về máy nhóm mỗi tuần; không thêm dịch vụ trả phí.
- **RV-05 (bảo mật):** bật Authenticated Origin Pulls ở DEP-02. Mặc định: có (miễn phí, chỉ cấu hình).
- **RV-03 (bảo mật):** CSP chặt theo security-design §10 có thể ảnh hưởng quét QR (zxing-wasm) và PWA. Mặc định: thêm CSP trong PR này, kiểm trên staging trước prod.

## Checkpoint
Done: review PR #92 tại `151e5b7`, 4 Medium (RV-01…RV-04), 8 Low, không có High.
Decisions: không có (reviewer không quyết định). Open questions: ba mục ở "Needs the user".
Next step: tác giả trả lời từng finding; Medium phải đóng (sửa hoặc DEFER có lý do) trước khi merge theo D-110; reviewer re-check.
