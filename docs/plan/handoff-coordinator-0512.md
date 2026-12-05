# Bàn giao coordinator — sáng 05/12/2026

**Mốc:** 22h 05/12 trình bày GVHD online (PPT + demo); code freeze 18h 05/12; phản biện 08–18/12.

## Đã xong trong session này

- PAY-01 merge (#238, #239 qua session `pay-sepay-fix`): sửa 2 lỗi tiền thật, căn demo `A-0101` kỳ 2026-10 khoản 20.000 đ cho Live.
- Hai dòng D-141/D-142 trong working tree `main` (`research/decision-log.md`) **trùng mã** với D-141/D-142 DEP trên `main`; nội dung đã có
  dưới D-165/D-166 trên `main`. Bỏ các dòng đó (`git checkout research/decision-log.md`) khi commit tài liệu.
- Plan UI `docs/plan/plan-ui-refresh.md`; session **FE-UI-01** (`local_2ad2f3ac-8276-43e5-be6f-10e233841eab`, Opus medium) đang làm:
  PR-1 nhánh `claude/ui-refresh-foundation` (images CI xanh 04/12 18:10), PR-2 quét màn hình; đã nhắn thêm việc banner PWA "Cài ứng dụng".
- Hướng dẫn deploy `docs/plan/huong-dan-deploy-tu-dau.md` (có mục "Trạng thái thực tế").
- **VPS 163.227.231.120** (Gold 6133, FPT HCM, Ubuntu 24.04, `sa-vps`): giai đoạn B xong (admin chỉ khóa `~/.ssh/sa_admin`, SSH cấm mật khẩu/root,
  Docker 29.10.1, `sadeploy`, `/srv/sa`, ufw + DOCKER-USER 443 chỉ Cloudflare). Đã tạo `/srv/sa/edge.env`, `staging.env`, `prod.env`
  (domain **sa-chungcu.site**: `app.` = prod, `staging.` = staging; IMAGE_OWNER `truongvyhao-22723701`).
- Khóa deploy `~/.ssh/sa_deploy` + `~/.ssh/sa_deploy_known_hosts` trên máy người dùng (cho secret GitHub).
- Workflow `images` chạy trên `main` lúc 03:42Z: run 47474695964 (kiểm kết quả, lấy tag `sha-…`).
- App local chạy được (`docker compose up -d`, http://localhost:5173); danh sách tài khoản dev ở scratchpad (mật khẩu không ghi vào repo).

## Người dùng đang/ còn làm

1. Cloudflare: Add a domain `sa-chungcu.site` (Free) → đổi nameserver ở P.A → chờ Active.
2. Sau Active: DNS A `app`, `staging` → 163.227.231.120 Proxied; SSL Full (strict), Always HTTPS; Origin Certificate → dán vào
   `/srv/sa/certs/origin.pem|key` (root, 600) — hoặc lưu thành tệp trên máy để Claude `scp` mà không đọc.
3. GitHub token classic `read:packages` → `docker login ghcr.io` trên VPS bằng `sadeploy` (người dùng tự gõ token).
4. GitHub Environments `staging`/`prod` (nhánh `main`) + 4 secret (DEPLOY_HOST, DEPLOY_USER=sadeploy, DEPLOY_SSH_KEY, DEPLOY_KNOWN_HOSTS).
5. Đổi mật khẩu root trên trang vpssieutoc (mật khẩu cũ lộ trong chat; SSH mật khẩu đã tắt). Xác minh email chủ thể domain P.A.

## Coordinator mới làm tiếp

- Khi 1–4 xong: deploy `prepare` staging → bật edge (README §6.3) → seed (README §7) → `deploy` staging → kiểm `/api/v1/ready`.
  Prod (§9 sao lưu bắt buộc) chỉ nếu còn giờ; demo trên staging là đủ.
- Theo dõi FE-UI-01, merge theo D-110; code freeze 18h; nhắc quay video dự phòng; nháp slide PPT; checklist test điện thoại thật trên staging.
- Việc 1 của handoff 04/12 (commit prompts + handoff vào PR `claude/prompts-0412`) **chưa làm**.
