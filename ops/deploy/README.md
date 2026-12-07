# Triển khai online (DEP-01, DEP-02, DEP-03; D-116)

Kiến trúc: Cloudflare (DNS proxy, SSL "Full (strict)") → **edge** Caddy (cổng 443 duy nhất trên VPS) →
hai stack ứng dụng `sa-staging` và `sa-prod` (mỗi stack: `db`, `migrate`, `api`, `web`; DB riêng), mỗi stack một mạng edge riêng
(`sa-edge-staging`, `sa-edge-prod`) để staging không gọi thẳng được prod.
Trong mỗi stack, `web` (Caddy) phục vụ SPA và chuyển `/api` sang `api`, nên **cùng origin**: cookie `__Host-`, SameSite=Lax
và CSRF giữ nguyên như đã duyệt, không cần CORS.

| Tệp                                   | Vai trò                                                                                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dockerfile` (gốc repo)               | 4 target: `api` (non-root, chỉ deps production), `migrate` (vai DB + migration), `web` (Caddy + SPA), `seed` (chỉ seed online); không image nào chứa seed dev hay reset |
| `.github/workflows/images.yml`        | PR: build + `ci-smoke.sh`; tag `v*` hoặc chạy tay trên `main`: push `ghcr.io/<owner>/smart-apartment-{api,migrate,web,seed}:sha-<12>` (+ tag phiên bản)                 |
| `.github/workflows/deploy.yml`        | Deploy **chạy bằng tay** qua SSH: `prepare` / `deploy` / `rollback`                                                                                                     |
| `deploy.sh`                           | Phần chạy trên VPS: kiểm tệp env, cổng D-098 (prod), migrate trước up, lịch sử tag                                                                                      |
| `seed-online.sh`, `compose.seed.yaml` | Seed dữ liệu tổng hợp một lần (DEP-03), chạy tay trên VPS                                                                                                               |
| `compose.app.yaml`, `Caddyfile.app`   | Một stack ứng dụng; Caddy trong stack (HTTP nội bộ :8080, header bảo mật, cache asset)                                                                                  |
| `edge/`                               | Edge: TLS bằng Cloudflare Origin Certificate, chỉ nhận IP Cloudflare; `tls-on.caddy` = Authenticated Origin Pulls                                                       |
| `ci-smoke.sh`                         | Chỉ chạy trong CI, không chạy trên VPS                                                                                                                                  |

## 0. Đã chạy thử gì, chưa chạy thử gì

Cập nhật 05/12/2026. Tag đang chạy trên từng môi trường: `docs/plan/STATE.md`; lịch sử trên VPS: `/srv/sa/state/<env>.history`.

| Đã chạy thử                                                                                                                                                                               | Ở đâu                                              | Bằng chứng                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------- |
| Build image `api`, `migrate`, `web`; stack lên `healthy`; `caddy validate` (05/11/2026)                                                                                                   | máy dev, Docker 27.1.1                             | §0 bản trước                                                              |
| `ci-smoke.sh`: build 4 image; `deploy.sh` prepare / deploy / rollback; seed online và các ca từ chối; cổng D-098 với sao lưu và khôi phục thử thật; edge AOP tắt/bật bằng chứng chỉ tự ký | job `images` trên PR (runner GitHub, dùng một lần) | workflow `images`                                                         |
| VPS thật (Ubuntu 24.04): SSH chỉ bằng khóa, `sadeploy`, `/srv/sa/*`; tường lửa `ufw` + quy tắc `DOCKER-USER` cho cổng 443, còn sau khi khởi động lại                                      | VPS, 05/12/2026                                    | `docs/plan/huong-dan-deploy-tu-dau.md` «Trạng thái thực tế»               |
| GitHub Environments + secret; workflow `deploy` qua SSH; kéo image từ GHCR về VPS; `prepare` và `deploy` cho staging và prod                                                              | VPS, 05/12/2026                                    | các lượt chạy workflow `deploy` ngày 05/12; `docs/plan/STATE.md`          |
| Trình tự lần đầu `prepare` → edge → seed online (DEP-03) → `deploy`, cả staging và prod                                                                                                   | VPS, 05/12/2026                                    | `docs/plan/state-history.md` §1, `docs/plan/handoff-coordinator-0512b.md` |
| Cổng D-098 trên prod: sao lưu trước deploy; timer `sa-backup@prod` và `sa-backup@staging` đã bật; khôi phục thử prod đạt 2 lần                                                            | VPS, 05/12/2026                                    | `docs/plan/handoff-coordinator-0512b.md`, log workflow `deploy`           |
| Qua Cloudflare: HTTPS, `http://` → 301, header bảo mật, `/api/v1/ready` 200 ở cả hai; 15 luồng trên staging, prod chỉ kiểm khói không đăng nhập (image `sha-ec2e4fa1114d`)                | online, 05/12/2026                                 | `docs/reports/online-test-0512.md`                                        |

**CHƯA chạy thử, hoặc chưa có ghi nhận trong repo** (đừng coi là đạt):

- workflow `deploy` với `rollback` trên VPS (mới thử trong `ci-smoke.sh`);
- đường thủ công §8;
- lượt sao lưu do timer tự chạy theo lịch, drop-in `User=` và việc chép bản sao lưu ra ngoài VPS (mới ghi nhận timer đã bật);
- chế độ SSL "Full (strict)" trên bảng điều khiển Cloudflare (chưa có ghi nhận kiểm) và Authenticated Origin Pulls (§10);
- chặn truy cập 443 từ IP ngoài Cloudflare (đã ghi quy tắc, chưa có ghi nhận thử từ ngoài);
- khóa VAPID và Web Push trên môi trường online;
- thiết bị thật: cài PWA, camera/QR trên Android và iPhone;
- webhook SePay sandbox và Live (§11); cả hai môi trường đang `PAYMENT_PROVIDER=mock`.

Khi thử thêm mục nào, chuyển nó lên bảng kèm bằng chứng. Thay đổi mới vẫn thử trên **staging** trước.

Mọi giá trị bí mật (khóa SSH, mật khẩu, token, khóa chứng chỉ, VAPID) chỉ nằm trên VPS, trong GitHub Environment hoặc trình quản lý
mật khẩu của bạn. **Không gửi qua chat, không đưa vào repo, issue, PR hay ảnh chụp.**

Ký hiệu: `example.vn` = domain của bạn, `203.0.113.10` = IP VPS, `sadeploy` = người dùng triển khai.

## 1. VPS (một lần)

1. Mua VPS Ubuntu LTS 2 vCPU / 4 GB; mua domain và chuyển DNS về Cloudflare.
2. Bằng tài khoản quản trị: cập nhật hệ thống, bật `unattended-upgrades`, cài Docker Engine + Compose plugin theo
   <https://docs.docker.com/engine/install/ubuntu/>. SSH chỉ bằng khóa: `PasswordAuthentication no`, `PermitRootLogin no`
   (giữ một phiên đang mở khi sửa `sshd`).
3. Tạo người dùng triển khai và thư mục. Nhóm `docker` tương đương quyền root: chỉ dùng tài khoản này để triển khai.
   ```bash
   sudo adduser --disabled-password --gecos "" sadeploy
   sudo usermod -aG docker sadeploy
   sudo install -d -o sadeploy -g sadeploy -m 750 /srv/sa
   sudo install -d -o sadeploy -g sadeploy -m 755 /srv/sa/repo
   sudo install -d -o sadeploy -g sadeploy -m 700 /srv/sa/state /srv/sa/backups /srv/sa/backups/prod /srv/sa/backups/staging
   sudo install -d -o root -g root -m 700 /srv/sa/certs
   ```
   Các lệnh "trên VPS bằng `sadeploy`" ở dưới: vào bằng `sudo -iu sadeploy`.
4. Tường lửa **của nhà cung cấp VPS** (cloud firewall) hoặc quy tắc chuỗi `DOCKER-USER`: cổng 443 chỉ cho dải IP Cloudflare
   (<https://www.cloudflare.com/ips/>), cổng 22 mở (IP của runner GitHub thay đổi, nên dựa vào khóa SSH), đóng mọi cổng khác.
   Cổng do Docker publish đi vòng qua `ufw`, nên `ufw` không đủ. Lệnh `@direct 403` trong edge Caddy chỉ là lớp phụ.

## 2. Khóa SSH triển khai

Trên **máy của bạn** (không phải VPS), tạo khóa riêng cho việc deploy. Để trống passphrase (Enter hai lần): workflow không nhập được.

```powershell
ssh-keygen -t ed25519 -C sa-deploy -f "$HOME\.ssh\sa_deploy"
```

Trên VPS, thêm **khóa công khai** (`sa_deploy.pub`) với tiền tố `restrict` (tắt chuyển tiếp cổng, agent và terminal):

```bash
sudo install -d -o sadeploy -g sadeploy -m 700 /home/sadeploy/.ssh
echo 'restrict ssh-ed25519 AAAA...(nội dung sa_deploy.pub) sa-deploy' | sudo tee -a /home/sadeploy/.ssh/authorized_keys
sudo chown sadeploy:sadeploy /home/sadeploy/.ssh/authorized_keys
sudo chmod 600 /home/sadeploy/.ssh/authorized_keys
```

Lấy khóa của máy chủ (để workflow ghim, `StrictHostKeyChecking` luôn bật). Dùng **IP VPS**, không dùng domain đi qua proxy Cloudflare
(proxy không chuyển SSH). Chuỗi host ở đây phải giống hệt `DEPLOY_HOST`; nếu SSH không ở cổng 22 thì thêm `-p <cổng>`.

```powershell
ssh-keyscan -t ed25519 203.0.113.10
```

**Đối chiếu vân tay trước khi tin:** mở console web của nhà cung cấp VPS (không qua SSH) và chạy
`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Trên máy bạn, chạy lệnh dưới; hai chuỗi `SHA256:...` phải trùng.

```powershell
ssh-keyscan -t ed25519 203.0.113.10 | ssh-keygen -lf -
```

## 3. Cloudflare

1. DNS: bản ghi **A** (không tạo AAAA) `app` và `staging`, trạng thái **Proxied**, trỏ IP VPS.
2. SSL/TLS → chế độ **Full (strict)**; Edge Certificates → bật **Always Use HTTPS**. Để tắt Rocket Loader (CSP của ứng dụng chặn script chèn thêm).
3. SSL/TLS → Origin Server → **Create Certificate** cho `app.example.vn`, `staging.example.vn`. Chép hai khối PEM vào VPS:
   ```bash
   sudo install -m 600 -o root -g root /dev/null /srv/sa/certs/origin.pem
   sudo install -m 600 -o root -g root /dev/null /srv/sa/certs/origin.key
   sudo nano /srv/sa/certs/origin.pem     # dán chứng chỉ
   sudo nano /srv/sa/certs/origin.key     # dán khóa riêng
   ```
   Tệp trong `/srv/sa/certs/` phải **thuộc root, quyền 600**: edge chạy `cap_drop: ALL` nên chỉ đọc được tệp của chính nó (root).

## 4. Tệp cấu hình trên VPS

Chạy trên VPS bằng `sadeploy`. Đăng nhập GHCR bằng token **classic** chỉ có quyền `read:packages` (dán token khi được hỏi mật khẩu;
ghi nhớ ngày hết hạn):

```bash
docker login ghcr.io -u TEN_GITHUB
```

`/srv/sa/edge.env`:

```bash
(umask 077; cat > /srv/sa/edge.env <<'EOF'
PROD_HOST=app.example.vn
STAGING_HOST=staging.example.vn
AOP_MODE=off
EOF
)
```

`/srv/sa/staging.env` và `/srv/sa/prod.env` (mật khẩu hex ngẫu nhiên, mỗi môi trường khác nhau; lệnh không ghi đè tệp đã có):

```bash
sa_env() { # $1 = staging|prod, $2 = host
  (umask 077; set -o noclobber; cat > "/srv/sa/$1.env" <<EOF
IMAGE_OWNER=<chủ repo, viết thường>
POSTGRES_USER=sa_admin
POSTGRES_PASSWORD=$(openssl rand -hex 32)
SA_OWNER_PASSWORD=$(openssl rand -hex 32)
SA_APP_PASSWORD=$(openssl rand -hex 32)
AUTH_HASH_KEY=$(openssl rand -hex 32)
APP_ORIGINS=https://$2
EDGE_NETWORK=sa-edge-$1
EDGE_ALIAS=sa-$1-web
EOF
  )
}
sa_env staging staging.example.vn
sa_env prod app.example.vn
nano /srv/sa/staging.env   # sửa IMAGE_OWNER; làm tương tự với prod.env
```

- Chỉ dùng dòng `KHÓA=giá_trị` (không dấu nháy, không `export`, không `$`). Tệp phải có quyền 600.
- Mật khẩu DB chỉ gồm chữ, số và `. _ ~ -`, tối thiểu 24 ký tự. `APP_ORIGINS` đúng **một** origin của môi trường đó.
- **Không đổi `POSTGRES_PASSWORD` sau lần `prepare` đầu** (PostgreSQL chỉ nhận lúc tạo DB). Cất một bản hai tệp env vào trình quản lý mật khẩu.
- `deploy.sh` tự ghi dòng `IMAGE_TAG` sau mỗi lần chạy thành công.
- Tùy chọn (T08-L0B-5): `SA_RETENTION_PASSWORD` bật LOGIN cho vai `sa_retention` (chỉ job retention dùng); để trống thì vai vẫn NOLOGIN.
  `migrate` chạy `ALTER ROLE ... PASSWORD '<rõ>'`, nên **không bật `log_statement=ddl|all`** trên PostgreSQL của VPS.
  Bỏ biến không thu hồi LOGIN; khi bỏ job thì thu hồi tay:
  `docker exec sa-prod-db-1 psql -U sa_admin -d smart_apartment -c "ALTER ROLE sa_retention NOLOGIN"` (staging: `sa-staging-db-1`).
- Tùy chọn (D-135, Web Push; mặc định tắt): `WEB_PUSH_ENABLED=true`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT` (`mailto:` hoặc `https://`). Tạo khóa bằng `npx web-push generate-vapid-keys`, mỗi môi trường một cặp
  khóa riêng, chỉ lưu trên VPS (không đưa vào repo hay chat). Thiếu hoặc sai một giá trị thì push tắt.
  Trên VPS không cài Node thì dùng image `api` đã kéo về:
  `docker run --rm --network none ghcr.io/<owner>/smart-apartment-api:<tag> node -e "console.log(require('web-push').generateVAPIDKeys())"`.
  Sau khi sửa env, chạy lại `deploy` cho môi trường đó.
- Trợ lý trò chuyện dùng Gemini (D-173, bật mặc định theo D-178): `LLM_API_KEY` (khóa Gemini, mỗi môi trường một khóa, chỉ lưu
  trong `/srv/sa/<env>.env` trên VPS, không đưa vào repo, workflow hay chat), `LLM_BASE_URL` và `LLM_MODEL` (để trống thì dùng endpoint
  OpenAI-compatible của Gemini và model mặc định trong code), `LLM_DAILY_CALL_CAP` (mặc định 200 lời gọi/ngày). Có khóa là trợ lý gọi
  Gemini ngay; không có khóa, hết trần, lỗi hoặc quá thời gian thì trả lời cục bộ (e5) và ghi rõ chế độ. Kill Switch luôn chặn; Quản trị HT
  có công tắc tắt khẩn (cờ `external_llm` = L0) trong trang điều khiển AI. Môi trường nào đã từng ghi L0 thì vẫn giữ L0 đến khi QTHT bật lại.
  Chỉ câu hỏi đã che dữ liệu cá nhân mới được gửi (D-022). Sửa env xong chạy lại `deploy`.
  Nhà cung cấp đã chốt (D-179): `LLM_BASE_URL=https://api.vilao.ai/v1`, `LLM_MODEL=acc/gemini-3.8-flash` (bên bán lại, không phải
  Google: dữ liệu qua bên thứ ba, tài khoản `acc/` có thể bị khóa; chỉ dữ liệu tổng hợp đã che). Code ghép `<LLM_BASE_URL>/chat/completions`,
  gửi tên model nguyên văn (được phép có `/`), header `Authorization: Bearer`; không có allowlist theo tên miền Google. Khóa bị khóa hoặc trả
  429 thì trợ lý tự quay về trả lời cục bộ. Kiểm nhanh sau deploy: trang Điều khiển AI → "Trạng thái LLM ngoài" (có khóa, lượt hôm nay).

## 5. GitHub: Environments và secret

**Yêu cầu: gói GitHub Pro trở lên** (repo private cần gói này để có Environment secret và giới hạn nhánh được triển khai). Required reviewers
cho repo private chỉ có ở Enterprise (tài liệu GitHub, đọc ngày 01/12/2026:
<https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments>).

Vì không có required reviewers, **"duyệt tay" prod là: tự chạy workflow bằng tay và gõ đúng `prod <tag>`, chỉ từ nhánh `main`**
(người dùng chốt 01/12/2026). Đây không phải duyệt hai người: ai có quyền ghi repo đều chạy được. Bước kiểm nhánh viết trong workflow
có thể bị sửa trên nhánh khác, nên **quy tắc nhánh của Environment mới là chốt bảo vệ secret** và là bắt buộc. Ai merge được vào `main`
thì quyết định mã chạy trên VPS: chỉ cấp quyền ghi cho người trong nhóm, xem kỹ thay đổi ở `.github/workflows` và `ops/`.

Thao tác (Settings → Environments), làm cho **cả** `staging` và `prod`, **trước** khi chạy workflow:

1. New environment, đặt đúng tên `staging` / `prod`.
2. Deployment branches and tags → **Selected branches and tags** → thêm quy tắc nhánh `main` (chỉ một quy tắc này).
3. Add environment secret:

| Tên                  | Giá trị                                                       | Lấy ở đâu |
| -------------------- | ------------------------------------------------------------- | --------- |
| `DEPLOY_HOST`        | IP VPS                                                        | §1        |
| `DEPLOY_USER`        | `sadeploy`                                                    | §1        |
| `DEPLOY_SSH_KEY`     | toàn bộ tệp khóa **riêng** `sa_deploy`, gồm dòng BEGIN và END | §2        |
| `DEPLOY_KNOWN_HOSTS` | dòng `ssh-keyscan` đã đối chiếu vân tay                       | §2        |

4. Chỉ khi SSH không ở cổng 22: thêm environment **variable** `DEPLOY_PORT`.
5. Không tạo repository secret trùng tên (workflow của mọi nhánh đọc được). Cất xong thì xóa tệp khóa riêng trên máy, hoặc chỉ giữ trong
   trình quản lý mật khẩu.

## 6. Lần đầu (theo đúng thứ tự)

1. Actions → **images** → Run workflow trên `main`. Lấy tag `sha-<12>` trong phần tóm tắt (đủ 4 image, có `seed`).
2. Actions → **deploy**: `environment=staging`, `action=prepare`, `image_tag=sha-…`. Bước này chép `ops/deploy` và `ops/backup` vào
   `/srv/sa/repo`, tạo mạng `sa-edge-staging`, khởi động `db` và chạy `migrate`. Chưa chạy `api`/`web`.
3. Trên VPS (`sadeploy`): tạo đủ hai mạng rồi bật edge (edge cần cả hai mạng):
   ```bash
   docker network inspect sa-edge-staging >/dev/null 2>&1 || docker network create sa-edge-staging
   docker network inspect sa-edge-prod >/dev/null 2>&1 || docker network create sa-edge-prod
   docker compose -p sa-edge --env-file /srv/sa/edge.env -f /srv/sa/repo/ops/deploy/edge/compose.yaml up -d
   ```
4. Seed dữ liệu tổng hợp (§7).
5. Actions → **deploy**: `staging`, `deploy`, cùng tag. Kiểm `https://staging.example.vn/api/v1/ready`, đăng nhập thử.
6. Prod: `prepare` (ô `confirm` = `prod sha-…`) → seed (§7) → sao lưu và khôi phục thử (§9) → `deploy` với `confirm` = `prod sha-…`.

## 7. Seed dữ liệu tổng hợp một lần (DEP-03)

Chạy tay trên VPS, **sau `prepare`, trước lần `deploy` đầu**. Lệnh từ chối khi: thiếu cờ xác nhận hoặc cờ không khớp host của `APP_ORIGINS`;
thiếu, yếu hoặc trùng mật khẩu; DB đã có dữ liệu. Không in và không ghi mật khẩu. Seed dev/CI (`seed.mjs`) vẫn bị chặn như cũ.

Tạo mật khẩu ngẫu nhiên cho 11 tài khoản (staging; prod làm tương tự với `prod`, mật khẩu khác):

```bash
(umask 077; set -o noclobber
 for k in SYSADMIN BQL CSKH KETOAN THUQUY BQT KYTHUAT_TOA_A KYTHUAT_TOA_B CUDAN BAOVE_TOA_A DOIMATKHAU; do
   printf 'SEED_PASSWORD_%s=%s\n' "$k" "$(openssl rand -base64 24 | tr '+/' '-_')"
 done > /srv/sa/seed-staging.env)
sh /srv/sa/repo/ops/deploy/seed-online.sh staging --confirm-synthetic-data=staging.example.vn
```

Tên biến ứng với đăng nhập: `SEED_PASSWORD_BQL` ↔ `bql.demo@example.test`; `KYTHUAT_TOA_A` ↔ `kythuat.toa-a.demo@example.test`.
Seed đạt thì mở tệp, cất mật khẩu vào trình quản lý mật khẩu rồi xóa: `rm /srv/sa/seed-staging.env`.
Tài khoản `doimatkhau` bị buộc đổi mật khẩu ở lần đăng nhập đầu. Nếu đã lỡ deploy và DB đã có dữ liệu, seed sẽ từ chối; đừng xóa DB prod đang dùng.

### 7.1 Thêm dữ liệu demo phong phú (demo-rich, **chưa chạy online**)

Dùng khi môi trường **đã seed nền** (§7) và muốn bổ sung dữ liệu cho GVHD dò 9 vai trò: 48 căn có cư dân (chủ hộ, người thuê, thành viên), 3 kỳ phí
(2026-09/10/11) đủ trạng thái đã trả / trả một phần / quá hạn / chờ xác nhận chuyển khoản, 28 phản ánh đủ 8 trạng thái kèm bình luận và đánh giá,
chỉ số nước 12 tháng có điểm bất thường, mã QR khách và lượt quét, thông báo cá nhân, xe, đặt tiện ích, hồ sơ khai báo cư trú chờ duyệt.
Toàn bộ là dữ liệu tổng hợp (D-022). **Chỉ thêm dòng, không sửa hay xóa dữ liệu cũ** (D-171); chỉ đổi `unit.occupancy_status` từ `vacant` sang `occupied`
ở các căn được thêm cư dân.

Chạy tay trên VPS, sau seed nền, **chỉ khi người dùng đồng ý** (không nằm trong workflow nào). Dùng đúng image `seed` đã deploy (tag có `demo-rich.mjs`):

```bash
sh /srv/sa/repo/ops/deploy/seed-online.sh staging --confirm-synthetic-data=staging.example.vn demo-rich
```

- Từ chối nếu thiếu cờ xác nhận hoặc cờ không khớp host của `APP_ORIGINS` (cùng kiểm tra như §7); không cần mật khẩu mới (không tạo tài khoản).
- Chạy lại là an toàn: người đánh dấu `seed.demo-rich@example.test` có mặt thì lệnh in "đã có (marker)" và không thêm gì; khóa `pg_advisory_xact_lock` chặn hai lần chạy cùng lúc;
  toàn bộ nằm trong một giao dịch nên lỗi giữa chừng không để lại dòng nào.
- Căn `A-0101` của tài khoản cư dân có sẵn khoản Live demo kỳ `2026-10` (D-166): lệnh không tạo thông báo thứ hai cho căn đó ở kỳ này.
- Mốc "hôm nay" của trạng thái quá hạn là **06/12/2026**, cố định trong `db/seed/demo-rich-data.mjs` (không đọc giờ máy). Đổi mốc thì sửa file đó.
- Thử cục bộ: `npm run db:reset` rồi `npm run seed:demo` (chạy lần hai sẽ không thêm gì). Lệnh cục bộ chỉ chạy với DB dev/CI.
- Cuối lệnh, 13 kỳ chỉ số `2025-11…2026-11` được **khóa** như luồng khóa kỳ (chỉ số → `locked`, kỳ có `reading_locked_at` = ngày chốt + 2). Trang **Theo dõi tiêu thụ nước** và cảnh báo rò rỉ chỉ đọc kỳ đã khóa: thiếu bước này thì 12 tháng lịch sử không hiện. Đây là chỗ duy nhất lệnh sửa dòng có sẵn, và chỉ với kỳ còn mở có chỉ số `simulated`. Môi trường đã chạy bản cũ (có marker): chạy lại lệnh, nó in "khóa thêm N kỳ".
- Ảnh minh chứng chuyển khoản (`file_object`) chỉ có dòng trong DB, không có tệp thật; mã QR khách có băm của chuỗi `demo-rich-pass-NN` (NN = 01…16).

### 7.1.1 Kịch bản bảng điều phối sự cố (demo-flagship)

11 phản ánh tổng hợp trạng thái **Mới**: 4 hộ tòa A tầng 2–3 báo mất nước (một câu không dấu, một câu chọn sai nhóm), 3 hộ tòa B tầng 2 báo thang máy, 4 phản ánh lẻ. Trang **Điều phối sự cố (AI)** gộp chúng thành 2 sự cố. Cần chạy **sau demo-rich** (dùng hộ cư trú của A-02xx, A-03xx, B-02xx).

```bash
sh /srv/sa/repo/ops/deploy/seed-online.sh staging --confirm-synthetic-data=staging.example.vn demo-flagship
```

- Bảng chỉ gộp phản ánh gửi trong **48 giờ**, giờ gửi tính theo đồng hồ DB lúc chạy. Chạy lại lệnh trong vòng 24 giờ trước buổi demo: lần hai không thêm dòng, chỉ đưa giờ gửi của các phản ánh kịch bản còn **Mới** về "vài giờ trước" (lịch sử trạng thái giữ ngày đầu vì bảng đó chỉ-thêm). Phản ánh đã xử lý khi tập dượt giữ nguyên.

### 7.2 Thêm gói tri thức chung (kb-general, D-184, **chưa chạy online**)

11 tài liệu nội quy tổng hợp (tiêu đề kết thúc "(tổng hợp)", mã `GEN-NQ-01…11`, phạm vi toàn dự án) để trợ lý có tư liệu đọc: nội quy, giờ yên tĩnh, rác, thú cưng, gửi xe, PCCC, thang máy, tiện ích, thanh toán, thi công, khách. Dữ liệu tổng hợp (D-022), không có mã căn, số điện thoại hay tên thật; nội dung là quy tắc điển hình, không phải quy định của tòa nào.

Chạy tay trên VPS, sau seed nền, **chỉ khi người dùng đồng ý** (không nằm trong workflow nào). Dùng image `seed` đã deploy (tag có `kb-general.mjs`):

```bash
sh /srv/sa/repo/ops/deploy/seed-online.sh staging --confirm-synthetic-data=staging.example.vn kb-general
```

- Cùng kiểm tra cờ xác nhận như §7. Chỉ thêm dòng: tài liệu có mã đã tồn tại thì bỏ qua (chạy lại an toàn); khóa `pg_advisory_xact_lock` chặn hai lần chạy cùng lúc; một giao dịch.
- Mỗi tài liệu có người soạn `ADMIN_CSKH` khác người duyệt `BQL_HEAD`, hiệu lực từ 06/12/2026.

### 7.3 "Sang tháng mới" cho buổi demo (next-month, DEMO-2, **chỉ staging, chưa chạy online**)

Thêm chỉ số nước của **một kỳ nữa, 2026-12**, cho 120 căn và 2 đồng hồ tổng, trên môi trường đã có demo-rich (§7.1). Dữ liệu là bản tiếp nối tất định của bộ giả lập 24 kỳ (`ml/sim/gen_next_month.py`, CSV trong `ml/sim/out/next/`; 24 kỳ cũ không đổi). Kỳ 2026-12 được tạo **mở**: chỉ số ở trạng thái "đã ghi", chưa đề nghị khóa, chưa có cờ A3. Câu chuyện dữ liệu: A-0101 đã sửa rò, B-0703 nhập đúng lại, B-0805 trống trở về mức nền, **A-0902 vẫn kẹt đồng hồ** (kỳ 0 m³ thứ ba) và **B-0302 bắt đầu rò** (+10 m³).

Chạy tay trên VPS, **chỉ staging** và **chỉ khi người dùng đồng ý** (không nằm trong workflow nào). Dùng image `seed` đã deploy (tag có `sim-next.mjs`):

```bash
sh /srv/sa/repo/ops/deploy/seed-online.sh staging --confirm-synthetic-data=staging.example.vn next-month
```

Sau khi lệnh báo "Đã thêm chỉ số kỳ 2026-12" (122 dòng chỉ số, 120 dòng điện, 2 nhãn), người demo làm trên giao diện:

1. Kỹ thuật (hoặc kế toán): trang Chỉ số, kỳ 2026-12, **Đề nghị khóa**.
2. Trưởng BQL: **Duyệt khóa** kỳ 2026-12.
3. Chờ vài giây (worker chạy A3 sau khi khóa, DATA-2), mở **Tổng quan vận hành** chọn kỳ 12/2026: kỳ mới nhất là 12/2026 và "Căn cần kiểm tra" có thêm 2 cờ: A-0902 (`zero_streak`) và B-0302 (`zscore`). Không có cờ cho căn khác.

- Từ chối nếu: thiếu cờ xác nhận hoặc cờ không khớp host (§7); host không bắt đầu bằng `staging.`; chạy với `prod` (cả `seed-online.sh` lẫn `sim-next.mjs` đều chặn); chưa chạy demo-rich; kỳ 2026-11 chưa khóa; CSV không nối được với chỉ số 2026-11 trong DB.
- Chạy lại an toàn: kỳ 2026-12 đã có chỉ số thì lệnh in "Không thêm gì". Không sửa hay xóa dòng nào; một giao dịch, khóa `pg_advisory_xact_lock` chung với demo-rich.
- Không có đường quay lại: chỉ số đã khóa là bất biến (FR-MTR-07). Muốn diễn tập lại, dựng lại DB staging từ bản sao lưu hoặc dùng một môi trường riêng; không chạy trên staging đang dùng cho buổi chấm.
- Thử cục bộ: `npm run db:reset`, `npm run seed:demo`, rồi `node db/seed/sim-next.mjs` (chỉ DB dev/CI).
- Kill switch AI bật hoặc cờ tính năng A3 tắt: lệnh vẫn thêm chỉ số, nhưng khóa kỳ sẽ không sinh cờ (job ghi nhật ký và bỏ qua); chạy tay ở trang A3 sau khi bật lại.

## 8. Triển khai, rollback hằng ngày

| `action`   | Việc làm                                                               | Ghi chú                                  |
| ---------- | ---------------------------------------------------------------------- | ---------------------------------------- |
| `prepare`  | kéo image, bật `db`, `migrate`                                         | chỉ cho môi trường chưa từng deploy      |
| `deploy`   | kéo image, (prod: cổng D-098), **migrate trước**, `up --wait`          | migrate lỗi thì bản đang chạy giữ nguyên |
| `rollback` | đưa `api`/`web` về tag **đã từng chạy** ở môi trường đó, không migrate | migration không lùi (plan §8.4)          |

Prod luôn cần ô `confirm` đúng `prod <tag>`. Workflow chỉ nhận tag của commit nằm trên `main` (`images` cũng không publish tag `v*`
ngoài `main`); đường tay không kiểm điều này, và tag trên GHCR chưa được ghim theo digest. Lịch sử tag: `/srv/sa/state/<env>.history`. Workflow chép script và compose từ `main` hiện tại
(kể cả khi rollback), image theo tag.

**Triển khai tay trên VPS** (khi GitHub Actions không dùng được): trên máy của bạn, đóng gói script từ `main`, chép lên VPS:

```powershell
git fetch origin
```

```powershell
git -c core.autocrlf=false archive --format=tar.gz -o "$HOME\sa-ops.tar.gz" origin/main ops/deploy ops/backup
```

```powershell
scp "$HOME\sa-ops.tar.gz" admin@203.0.113.10:/tmp/
```

Trên VPS bằng `sadeploy` (`umask 022` để edge đọc được tệp cấu hình), rồi chạy cùng script mà workflow gọi:

```bash
(umask 022; tar -xzf /tmp/sa-ops.tar.gz -C /srv/sa/repo)
sh /srv/sa/repo/ops/deploy/deploy.sh staging deploy sha-xxxxxxxxxxxx     # prepare | deploy | rollback
```

Đường tay không có ô `confirm`; cổng D-098 của prod vẫn áp dụng.

**Đổi tệp edge** (Caddyfile, `compose.yaml`, `tls-*.caddy`, `edge.env`, chứng chỉ): workflow không tự khởi động lại edge. Chạy:

```bash
docker compose -p sa-edge --env-file /srv/sa/edge.env -f /srv/sa/repo/ops/deploy/edge/compose.yaml up -d --force-recreate
```

Trước mỗi đợt deploy, đối chiếu `CF_RANGES` trong `edge/compose.yaml` với <https://www.cloudflare.com/ips/>.

## 9. Sao lưu và cổng chặn prod (D-098)

`deploy.sh` từ chối deploy/rollback `sa-prod` khi chưa có đủ: (1) `sa-backup@prod.timer` đang bật, bản sao lưu hằng ngày mới nhất ≤ 26 giờ
và đúng sha256; (2) biên bản khôi phục thử **mới nhất** của `sa-prod` là **ĐẠT**; sau đó nó tự sao lưu ngay trước deploy. Cổng **chỉ nhận systemd timer**
(cron không được tính). Chi tiết script: `ops/backup/README.md`; khác ở đây: không `git pull` (workflow đã chép tệp) và sao lưu chạy bằng
`sadeploy`, không chạy bằng root.

Sau `prepare prod` và seed, bằng tài khoản quản trị (drop-in `User=` để cổng đọc được bản sao lưu và để root không chạy script mà
`sadeploy` sửa được):

```bash
sudo cp /srv/sa/repo/ops/backup/systemd/sa-backup@.service /srv/sa/repo/ops/backup/systemd/sa-backup@.timer /etc/systemd/system/
sudo mkdir -p /etc/systemd/system/sa-backup@.service.d
printf '[Service]\nUser=sadeploy\n' | sudo tee /etc/systemd/system/sa-backup@.service.d/user.conf
sudo systemctl daemon-reload
sudo systemctl enable --now sa-backup@prod.timer sa-backup@staging.timer
sudo systemctl start sa-backup@prod.service      # bản hằng ngày đầu tiên
journalctl -u sa-backup@prod.service -n 30
```

Khôi phục thử, bằng `sadeploy`:

```bash
SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR=/srv/sa/backups/prod sh /srv/sa/repo/ops/backup/restore-check.sh
```

Lặp lại khôi phục thử sau lần deploy đầu (lúc đó đã có volume tệp) và trước buổi demo. Sao chép bản sao lưu ra ngoài VPS: `ops/backup/README.md` §4.

## 10. Authenticated Origin Pulls (bật khi muốn, khuyến nghị)

Edge chỉ nhận kết nối TLS có chứng chỉ client do **CA của bạn** ký, và bạn tải chứng chỉ đó lên đúng zone của mình (zone-level; chứng chỉ
dùng chung "global" của Cloudflare không phân biệt được khách hàng). Nguồn (đọc ngày 01/12/2026):
<https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/zone-level/>.

1. Trong một shell Linux riêng tư (VPS, bằng tài khoản quản trị, hoặc WSL), tạo CA gốc (đặt passphrase) và chứng chỉ lá `CA:FALSE`:
   ```bash
   umask 077 && mkdir -p ~/aop && cd ~/aop
   openssl req -x509 -newkey rsa:4096 -sha256 -days 1095 -subj '/CN=sa-aop-root' -keyout aop-root.key -out aop-ca.pem
   openssl req -newkey rsa:2048 -nodes -subj '/CN=app.example.vn' -keyout aop-leaf.key -out aop-leaf.csr
   printf 'basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth\n' > leaf.ext
   openssl x509 -req -in aop-leaf.csr -CA aop-ca.pem -CAkey aop-root.key -CAcreateserial -sha256 -days 730 -extfile leaf.ext -out aop-leaf.pem
   openssl verify -CAfile aop-ca.pem aop-leaf.pem
   ```
2. Cloudflare → SSL/TLS → Origin Server → **Authenticated Origin Pulls** → Zone-level → **Upload certificate**: dán `aop-leaf.pem` và
   `aop-leaf.key` (chỉ chứng chỉ lá, tải CA sẽ bị từ chối). Bật công tắc Zone-level **trước** khi đổi edge.
3. Trên VPS: chép CA, sửa `AOP_MODE=on` trong `/srv/sa/edge.env`, rồi khởi động lại edge (lệnh `--force-recreate` ở §8).
   ```bash
   sudo install -m 600 -o root -g root ~/aop/aop-ca.pem /srv/sa/certs/aop-ca.pem
   ```
4. Kiểm: `https://staging.example.vn/api/v1/ready` qua Cloudflare vẫn đạt; gọi thẳng edge không có chứng chỉ phải lỗi TLS:
   ```bash
   curl -vk --resolve app.example.vn:443:127.0.0.1 https://app.example.vn/api/v1/ready
   ```
5. Cất `aop-root.key` (khóa CA) vào trình quản lý mật khẩu, **xóa thư mục `~/aop`**. Ghi lịch **ngày hết hạn**: chứng chỉ lá 730 ngày,
   CA 1095 ngày (`openssl x509 -enddate -noout -in <tệp>`). Hết hạn thì Cloudflare không kết nối được tới origin (site ngừng). Bật cảnh báo
   hết hạn trong Cloudflare Notifications.
6. Quay lại khi lỗi: `AOP_MODE=off` rồi `--force-recreate`. Thiếu `aop-ca.pem` khi `on` thì edge không khởi động (fail closed).

## 11. Thanh toán VietQR qua SePay (PAY-01, CR-006, D-165/D-166)

Mặc định `PAYMENT_PROVIDER=mock`: cư dân vẫn tạo được mã QR, Quản trị HT dùng màn **Cổng thanh toán QR → Giả lập** thay ngân hàng.
Không cần SePay để demo. Ba chế độ: `mock` → `sepay_sandbox` (tiền giả, công cụ mô phỏng của SePay) → `sepay_live` (tiền thật, phải
bật thêm công tắc Live trong ứng dụng, mỗi yêu cầu tối đa `PAYMENT_LIVE_CAP_VND`, mặc định 50.000 đ). Luôn thử trên **staging** trước.

**CHƯA chạy thử** trên online: webhook SePay thật, sandbox, Live. Chỉ đã kiểm bằng test API (chữ ký, khớp, ngoại lệ) và e2e DEMO-09 (mock).

1. Tài khoản SePay (người dùng tự tạo, giữ thông tin đăng nhập): liên kết tài khoản ngân hàng nhận tiền. Nên dùng ngân hàng có
   kết nối API với SePay (ACB, MBBank, TPBank, VietinBank, VPBank) để báo tiền vào nhanh, tránh kênh SMS.
2. Trong SePay, cấu hình nhận diện **mã thanh toán** theo tiền tố `SA` (khớp `PAYMENT_CODE_PREFIX`), để SePay tách mã khỏi nội dung.
   Ứng dụng vẫn tự tìm mã trong nội dung khi SePay không gửi trường `code`.
3. Tạo webhook: URL `https://staging.example.vn/api/v1/payments/webhooks/sepay` (prod: `https://app.example.vn/...`), chỉ sự kiện
   **tiền vào**, xác thực bằng **API Key** (header `Authorization: Apikey <khóa>`) hoặc chữ ký HMAC (`X-SePay-Signature`) nếu dashboard
   cho chọn. Sinh khóa ngẫu nhiên (`openssl rand -hex 32`), mỗi môi trường một khóa khác nhau.
4. Thêm vào `/srv/sa/staging.env` (prod: `prod.env`), cùng quy tắc §4 (không nháy, quyền 600, không đưa vào repo/chat/ảnh):
   ```bash
   PAYMENT_PROVIDER=sepay_sandbox
   PAYMENT_BANK_BIN=<6 số BIN NAPAS của ngân hàng>
   PAYMENT_BANK_ACCOUNT=<số tài khoản nhận>
   PAYMENT_ACCOUNT_NAME=<tên chủ tài khoản, IN HOA không dấu>
   PAYMENT_BANK_NAME=<tên ngân hàng hiển thị>
   SEPAY_WEBHOOK_API_KEY=<khóa bước 3>
   # hoặc SEPAY_WEBHOOK_SECRET=<secret HMAC bước 3>
   ```
   Thiếu BIN hoặc số tài khoản khi provider khác `mock` thì `api` không khởi động (dừng an toàn). Chạy lại `deploy` cho môi trường đó.
5. Cloudflare: webhook đi qua proxy như mọi request. Nếu bật Bot Fight Mode / WAF chặn POST không có trình duyệt, thêm quy tắc
   **Skip** cho đúng đường dẫn `/api/v1/payments/webhooks/sepay` (không tắt cho cả site).
6. Thử sandbox (chụp ảnh từng bước làm bằng chứng test case): cư dân `cudan` mở **Công nợ và biên nhận → Thanh toán bằng QR**, ghi mã
   `SA…` và số tiền; trong SePay dùng công cụ mô phỏng giao dịch với đúng số tiền và nội dung chứa mã. Kiểm: công nợ tự gạch, biên
   nhận hiện cho cư dân, thông báo căn, audit `payment.gateway_record`. Thử thêm một giao dịch thiếu tiền: phải vào **Ngoại lệ
   chuyển khoản QR** của Kế toán. Quản trị HT xem trạng thái webhook ở **Cổng thanh toán QR** (dòng "Xác thực webhook").
   **Căn demo cho Live (seed online, D-166):** seed online (§7) tạo sẵn kỳ `2026-10` (26/09–25/10/2026) với **một** thông báo phí đã
   phát hành cho căn `A-0101` của cư dân `cudan.demo@example.test`: khoản thu thủ công **20.000 đ**, hạn 05/11/2026 (dưới trần 50.000 đ).
   FR-PAY-19 lấy toàn bộ nợ đến hạn của kỳ được chọn, nên căn đã có hóa đơn tháng thường vượt trần (422 `LIVE_AMOUNT_OVER_CAP`); khi demo Live,
   cư dân chọn **kỳ 2026-10** trong **Thanh toán bằng QR**, mã chỉ gồm 20.000 đ đó. Kế toán đừng tạo lại kỳ `2026-10` (đã có). Seed dev/CI
   và e2e không có khoản này. Môi trường đã seed trước bản này thì không có căn demo (seed online chỉ chạy một lần): dùng sandbox hoặc
   tạo khoản nhỏ bằng luồng phí thường.

7. Live trên prod (chỉ khi người dùng quyết định, tiền thật): đổi `PAYMENT_PROVIDER=sepay_live`, deploy; Quản trị HT bật **Bật thanh
   toán thật (demo)** kèm lý do (có audit). Quét VietQR bằng app ngân hàng thật, chuyển khoản nhỏ (ví dụ 2.000 đ), kiểm như bước 6,
   chụp ảnh. Xong thì **tắt** công tắc Live; muốn ngắt hẳn thì trả về `sepay_sandbox` hoặc `mock` và deploy lại.
8. Sự cố: webhook trả 401 = sai khóa (đối chiếu bước 3–4); giao dịch không hiện = kiểm SePay đã gửi (lịch sử webhook trên dashboard)
   và log `api` (`docker logs sa-staging-api-1`). Không xóa dòng `provider_event`: ngoại lệ được xử lý trong màn Kế toán, có lý do.
