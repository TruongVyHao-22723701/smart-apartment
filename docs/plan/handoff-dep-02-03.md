# Handoff DEP-02/DEP-03 (nhánh `claude/dep-02-03-9b7057`) — 01/12/2026

Session trước dừng vì ngữ cảnh > 250k. **Chưa chạy thử gì** (CI chưa chạy, chưa có PR).

## Nhiệm vụ (nguyên văn yêu cầu, rút gọn)
Chuẩn bị triển khai online để khi người dùng có VPS + domain + Cloudflare chỉ cần làm theo hướng dẫn: (1) DEP-02 workflow
`workflow_dispatch` qua SSH, migrate trước up, rollback theo tag, prod duyệt tay qua GitHub Environment, cổng D-098,
`StrictHostKeyChecking` không tắt, secret chỉ từ Environments, không in secret; Authenticated Origin Pulls bật được khi có
chứng chỉ. (2) DEP-03 (người dùng chốt 01/12): seed tổng hợp riêng, chạy tay một lần, cờ xác nhận, từ chối DB có dữ liệu,
không log mật khẩu, mật khẩu từ biến môi trường VPS (thiếu thì dừng), giữ chốt seed dev/CI, có test từ chối; ghi quyết định
bằng `declog.py` sau khi sync main (xung đột: lấy bản main rồi chạy lại `add-decision`). (3) Hướng dẫn tiếng Việt từng bước
trong `ops/deploy/README.md` (VPS 2 vCPU/4 GB, DNS, Full strict, chứng chỉ origin, tên secret/biến + cách tạo, khóa VAPID,
không gửi giá trị qua chat), ghi rõ phần CHƯA chạy thử. Cấm: đổi cấu hình repo GitHub, tạo Environment/secret, chạy
workflow deploy, merge. D-137: không chạy bộ test cục bộ, CI `checks` là cổng; cần `opus-architect` review. Hạn chế sửa ngoài
`ops/deploy`, `.github/workflows`, phần seed (session khác đang chạy thử `ops/backup`, `ops/https`).

Ghi chú điều phối: notes folder của nhóm session trống lúc bắt đầu; không nhắn báo cáo cho coordinator.

## Đã xong (đã commit)
`ops/deploy/{deploy.sh,seed-online.sh,ci-smoke.sh,compose.seed.yaml,edge/*}`, `.github/workflows/{deploy.yml,images.yml}`,
`Dockerfile` target `seed`, `.dockerignore`, `db/seed/{insert,online,online-guard}.mjs` (`seed.mjs` giữ chốt `guard.mjs`),
test `apps/api/test/seed/seed-online.test.ts`.

## Bước tiếp, theo thứ tự
1. Prettier cho tệp mới trong `db/`, `apps/` (worktree không có `node_modules`: `npx --yes prettier@3.9.10 --write <tệp>`);
   kiểm `format:check` không đụng tệp ngoài phạm vi.
2. Viết lại `ops/deploy/README.md` (tiếng Việt). Phải có:
   - repo private: required reviewers chỉ Enterprise; Free không có environment secrets (cần Pro/Team); Pro/Team giới hạn
     được nhánh triển khai = `main` (bắt buộc đặt). "Duyệt tay" prod khi không có reviewers = chạy tay + gõ `prod <tag>`;
     **báo người dùng đây là điểm cần họ chấp nhận**. Nguồn: docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments
   - secret (mỗi Environment): `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`; biến `DEPLOY_PORT`.
     known_hosts lấy bằng `ssh-keyscan -t ed25519`, đối chiếu vân tay trên console VPS.
   - VPS: user deploy trong nhóm docker sở hữu `/srv/sa`, `*.env` quyền 600, `docker login ghcr.io` (read:packages);
     `/srv/sa/certs/*` **thuộc root** quyền 600 (edge `cap_drop: ALL`); drop-in `User=<user deploy>` cho
     `sa-backup@.service` để cổng D-098 đọc được bản sao lưu; cổng prod chỉ nhận systemd timer (không nhận cron).
   - mật khẩu DB: hex ≥ 24; `APP_ORIGINS` một origin; sinh `seed-<env>.env` bằng `openssl rand -base64 24 | tr '+/' '-_'`
     cho các khóa SYSADMIN BQL CSKH KETOAN THUQUY BQT KYTHUAT_TOA_A KYTHUAT_TOA_B CUDAN BAOVE_TOA_A DOIMATKHAU (`SEED_PASSWORD_<khóa>`), xóa tệp sau khi cất.
   - thứ tự lần đầu: edge → workflow `prepare` → `seed-online.sh <env> --confirm-synthetic-data=<host>` → (prod: timer,
     `backup.sh`, `restore-check.sh`) → workflow `deploy`. Tạo mạng `sa-edge-*` trước khi up edge. Đổi tệp edge cần
     `up -d --force-recreate`. Chạy `images` workflow để có tag `sha-…`.
   - AOP zone-level: root CA tự tạo + leaf `CA:FALSE` (openssl), tải leaf + key lên Cloudflare (SSL/TLS → Origin Server →
     Authenticated Origin Pulls → Zone-level), chép CA thành `aop-ca.pem`, bật Zone-level ở Cloudflare TRƯỚC, rồi
     `AOP_MODE=on` trong `edge.env`; ghi hạn chứng chỉ (hết hạn là mất kết nối). Nguồn:
     developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/zone-level/
   - VAPID: `npx web-push generate-vapid-keys` (đoạn cũ trong README đúng, giữ).
   - CHƯA chạy thử: VPS thật, Cloudflare, GitHub Environments, workflow `deploy`, SSH, lịch systemd trên VPS.
     Đã chạy trên runner CI (sau khi `images` xanh): `ci-smoke.sh`. Mục "Còn mở" cũ của README thì bỏ.
3. `npm run sync:main -- --push --no-db`, rồi `declog.py add-decision` (DEP-03 và cách làm), `PYTHONIOENCODING=utf-8`;
   cập nhật một câu trong `AGENTS.md` chỉ khi đổi § Active constraints (declog cùng PR, ghi "Constraint delta").
4. Mở PR (template, "Constraint delta": image `seed` mới, D-0xx; không gói npm mới). Đọc CI `checks` + `images`
   (smoke). `get_status`/`bind_pr`.
5. `opus-architect` review (seed + deploy, bảo mật) → `docs/reviews/opus-dep-02-03.md`, sửa High/Medium, re-check.
6. STATE/state-history/lessons (session-retro). KHÔNG merge. Báo cáo ≤ 400 ký tự mở đầu bằng link PR.

## Câu hỏi mở cho người dùng
Chấp nhận "gõ xác nhận + nhánh main" thay required reviewers (nếu gói GitHub không có)? Gói GitHub của tài khoản: chưa đọc được.
