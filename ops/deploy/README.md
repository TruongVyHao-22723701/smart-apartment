# Triển khai online (DEP-01, D-116)

Kiến trúc: Cloudflare (DNS proxy, SSL "Full (strict)") → **edge** Caddy (cổng 443 duy nhất trên VPS) →
hai stack ứng dụng `sa-staging` và `sa-prod` (mỗi stack: `db`, `migrate`, `api`, `web`; DB riêng), mỗi stack một mạng edge riêng
(`sa-edge-staging`, `sa-edge-prod`) để staging không gọi thẳng được prod.
Trong mỗi stack, `web` (Caddy) phục vụ SPA và chuyển `/api` sang `api`, nên **cùng origin**: cookie `__Host-`, SameSite=Lax
và CSRF giữ nguyên như đã duyệt, không cần CORS.

| Tệp | Vai trò |
|---|---|
| `Dockerfile` (gốc repo) | 3 target: `api` (non-root, chỉ deps production), `migrate` (vai DB + migration, không chứa seed/reset), `web` (Caddy + SPA) |
| `.github/workflows/images.yml` | PR: chỉ build; tag `v*` hoặc chạy tay: push `ghcr.io/<owner>/smart-apartment-{api,migrate,web}:sha-<12>` (+ tag phiên bản) |
| `compose.app.yaml` | Một stack ứng dụng, image theo `IMAGE_TAG` |
| `Caddyfile.app` | Caddy trong stack: HTTP nội bộ :8080, header bảo mật, cache asset |
| `edge/compose.yaml`, `edge/Caddyfile` | Edge: TLS bằng Cloudflare Origin Certificate, chỉ nhận IP Cloudflare, `CF-Connecting-IP` → IP thật |

## Người dùng chuẩn bị (một lần, không gửi secret qua chat)
1. Mua VPS Ubuntu LTS 2 vCPU/4 GB; mua domain, chuyển DNS về Cloudflare; bản ghi **A** (không tạo AAAA) `app` và `staging`, proxied, trỏ IP VPS.
2. Cloudflare: SSL/TLS = Full (strict); bật **Always Use HTTPS**; tạo Origin Certificate, lưu `origin.pem`/`origin.key` vào `/srv/sa/certs/` (quyền 600).
   DEP-02 bật thêm Authenticated Origin Pulls (edge chỉ nhận kết nối có chứng chỉ client của Cloudflare).
3. VPS: cài Docker Engine + Compose plugin; SSH chỉ bằng khóa; bật unattended-upgrades. **Lọc cổng 443 chỉ cho dải IP Cloudflare bằng
   firewall của nhà cung cấp VPS (cloud firewall) hoặc quy tắc chuỗi `DOCKER-USER`**: cổng do Docker publish đi vòng qua `ufw`, nên `ufw` không đủ.
   Lệnh `@direct 403` trong edge Caddy chỉ là lớp phụ.
4. Tạo GitHub token chỉ quyền `read:packages` để VPS kéo image: `docker login ghcr.io` trên VPS.
5. Tạo `/srv/sa/edge.env` (`PROD_HOST`, `STAGING_HOST`), `/srv/sa/staging.env`, `/srv/sa/prod.env` (quyền 600) với các biến
   bắt buộc của `compose.app.yaml`: `IMAGE_OWNER`, `IMAGE_TAG`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `SA_OWNER_PASSWORD`,
   `SA_APP_PASSWORD`, `AUTH_HASH_KEY` (64 hex), `APP_ORIGINS` (**chỉ đúng origin của môi trường đó**, ví dụ prod chỉ `https://app.<domain>`),
   `EDGE_ALIAS` (`sa-staging-web` / `sa-prod-web`), `EDGE_NETWORK` (`sa-edge-staging` / `sa-edge-prod`).
   Mật khẩu sinh ngẫu nhiên (ví dụ `openssl rand -hex 32`), khác nhau giữa staging và prod.
   Tùy chọn (T08-L0B-5): `SA_RETENTION_PASSWORD` bật LOGIN cho vai `sa_retention` (chỉ job retention dùng); để trống thì vai vẫn NOLOGIN.
   Vòng đời thông tin đăng nhập `sa_retention`: `migrate` chạy `ALTER ROLE ... PASSWORD '<rõ>'`, nên **không bật `log_statement=ddl|all`**
   trên PostgreSQL của VPS khi chạy migrate (mật khẩu sẽ nằm trong log server). Bỏ biến không thu hồi LOGIN (mật khẩu cũ vẫn dùng được);
   khi xoay vòng hoặc bỏ job, thu hồi thủ công: `docker compose -p sa-<env> exec db psql -U $POSTGRES_USER -c "ALTER ROLE sa_retention NOLOGIN"`.
   Tùy chọn (D-135, Web Push; mặc định tắt): `WEB_PUSH_ENABLED=true`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` (`mailto:` hoặc `https://`). Tạo khóa bằng `npx web-push generate-vapid-keys`, mỗi môi trường một cặp
   khóa riêng, chỉ lưu trên VPS (không đưa vào repo hay chat). Thiếu hoặc sai một giá trị thì push tắt.

## Triển khai và rollback (thủ công, D-116)
```bash
docker network create sa-edge-staging && docker network create sa-edge-prod   # một lần
docker compose -p sa-edge --env-file /srv/sa/edge.env -f ops/deploy/edge/compose.yaml up -d
# đổi IMAGE_TAG trong staging.env rồi:
docker compose -p sa-staging --env-file /srv/sa/staging.env -f ops/deploy/compose.app.yaml pull
docker compose -p sa-staging --env-file /srv/sa/staging.env -f ops/deploy/compose.app.yaml up -d --wait
```
`migrate` luôn chạy trước `api` (forward only). Rollback = đặt lại `IMAGE_TAG` cũ rồi `up -d --wait`; migration không lùi,
nên migration mới phải tương thích ngược một phiên bản (plan §8.4).

**Cổng chặn prod (D-098, opus RV-04):** không deploy `sa-prod` khi chưa có (1) backup hằng ngày `pg_dump -Fc` + tar volume `file-data`
(script L0B-4 `ops/backup/`), (2) một lần khôi phục thử vào DB tạm có biên bản, (3) backup ngay trước mỗi lần deploy prod.
Cách chạy, lịch systemd và biên bản mẫu: `ops/backup/README.md` (`backup.sh`, `restore-check.sh`, `backup.sh --label pre-deploy`).

## Kiểm đã làm (05/11/2026, máy dev, Docker 27.1.1)
Build 3 image; stack `compose.app.yaml` lên `healthy` (kể cả sau khi thêm `cap_drop`, `read_only`, CSP); 10 migration chạy, chạy lại báo "Không có migration mới";
`/api/v1/ready` = ready; `/` 200 `no-cache`; `/files/x` 404; route SPA 200; `api` chạy uid 1000; `caddy validate`/`adapt` hai Caddyfile đạt.
Chưa kiểm: trên VPS thật, Cloudflare, chứng chỉ origin (DEP-02).

## Còn mở
- **Dữ liệu demo trên staging/prod:** `db/seed` bị chặn ngoài dev/CI (`guard.mjs`) và không nằm trong image. Cần quyết cách nạp dữ liệu
  tổng hợp lên môi trường online (đề xuất DEP-03: lệnh seed riêng có cờ xác nhận, chỉ chạy một lần, không in mật khẩu ra log).
- Workflow deploy qua SSH (`workflow_dispatch`) làm ở DEP-02, khi đã có VPS.
