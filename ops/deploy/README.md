# Triển khai online (DEP-01, D-116)

Kiến trúc: Cloudflare (DNS proxy, SSL "Full (strict)") → **edge** Caddy (cổng 443 duy nhất trên VPS) →
hai stack ứng dụng `sa-staging` và `sa-prod` (mỗi stack: `db`, `migrate`, `api`, `web`; DB riêng) trên mạng Docker `sa-edge`.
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
1. Mua VPS Ubuntu LTS 2 vCPU/4 GB; mua domain, chuyển DNS về Cloudflare; bản ghi `app` và `staging` (proxied) trỏ IP VPS.
2. Cloudflare: SSL/TLS = Full (strict); tạo Origin Certificate, lưu `origin.pem`/`origin.key` vào `/srv/sa/certs/` (quyền 600).
3. VPS: cài Docker Engine + Compose plugin; tường lửa chỉ mở 22 (SSH bằng khóa) và 443 **chỉ từ dải IP Cloudflare**; bật unattended-upgrades.
4. Tạo GitHub token chỉ quyền `read:packages` để VPS kéo image: `docker login ghcr.io` trên VPS.
5. Tạo `/srv/sa/edge.env` (`PROD_HOST`, `STAGING_HOST`), `/srv/sa/staging.env`, `/srv/sa/prod.env` (quyền 600) với các biến
   bắt buộc của `compose.app.yaml`: `IMAGE_OWNER`, `IMAGE_TAG`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `SA_OWNER_PASSWORD`,
   `SA_APP_PASSWORD`, `AUTH_HASH_KEY` (64 hex), `APP_ORIGINS=https://<host>`, `EDGE_ALIAS` (`sa-staging-web` / `sa-prod-web`).
   Mật khẩu sinh ngẫu nhiên (ví dụ `openssl rand -hex 32`), khác nhau giữa staging và prod.

## Triển khai và rollback (thủ công, D-116)
```bash
docker network create sa-edge                       # một lần
docker compose -p sa-edge --env-file /srv/sa/edge.env -f ops/deploy/edge/compose.yaml up -d
# đổi IMAGE_TAG trong staging.env rồi:
docker compose -p sa-staging --env-file /srv/sa/staging.env -f ops/deploy/compose.app.yaml pull
docker compose -p sa-staging --env-file /srv/sa/staging.env -f ops/deploy/compose.app.yaml up -d --wait
```
`migrate` luôn chạy trước `api` (forward only). Rollback = đặt lại `IMAGE_TAG` cũ rồi `up -d --wait`; migration không lùi,
nên migration mới phải tương thích ngược một phiên bản (plan §8.4). Sao lưu trước khi deploy prod: L0B-4.

## Kiểm đã làm (05/11/2026, máy dev, Docker 27.1.1)
Build 3 image; stack `compose.app.yaml` lên `healthy`; 10 migration chạy, chạy lại báo "Không có migration mới";
`/api/v1/ready` = ready; `/` 200 `no-cache`; `/files/x` 404; route SPA 200; `api` chạy uid 1000; `caddy validate`/`adapt` hai Caddyfile đạt.
Chưa kiểm: trên VPS thật, Cloudflare, chứng chỉ origin (DEP-02).

## Còn mở
- **Dữ liệu demo trên staging/prod:** `db/seed` bị chặn ngoài dev/CI (`guard.mjs`) và không nằm trong image. Cần quyết cách nạp dữ liệu
  tổng hợp lên môi trường online (đề xuất DEP-03: lệnh seed riêng có cờ xác nhận, chỉ chạy một lần, không in mật khẩu ra log).
- Workflow deploy qua SSH (`workflow_dispatch`) làm ở DEP-02, khi đã có VPS.
