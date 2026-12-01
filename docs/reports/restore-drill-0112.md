# Biên bản diễn tập khôi phục và chạy thử demo LAN — 01/12/2026

Theo `ops/backup/README.md` §5–§6 (T08-L0B-4, D-098, NFR-12). **Thực hiện trên máy dev, không phải VPS hay
staging**: kết quả chứng minh script và quy trình, không chứng minh RTO trên môi trường triển khai. Dữ liệu tổng hợp
(D-022). Mọi số dưới đây đo trong lần chạy này.

## 1. Biên bản (mẫu §5)

| Mục | Giá trị |
|---|---|
| Ngày, người thực hiện | 01/12/2026, Claude Code (phiên side session), người dùng chưa chứng kiến |
| Môi trường / project | Máy dev. Nguồn `sa-drill` (`compose.yaml`), đích §6 `sa-drillapp` (`compose.app.yaml`). **Không phải** `sa-staging`/`sa-prod` |
| Bản sao lưu dùng (tên thư mục, tuổi) | `20261201T091433Z`, vài phút tuổi (tạo trong buổi diễn tập, 10 giây; db.dump 525,9 KB, tệp 17,7 KB) |
| Máy, phiên bản PostgreSQL | Dev Windows 10, RAM 15,9 GB, Docker 27.1.1 (WSL2, đĩa ở ổ E); PostgreSQL 17.10. Không phải VPS 2 vCPU/4 GB |
| sha256 `SHA256SUMS` | đạt, 5 tệp (băm của chính tệp `SHA256SUMS`: `56e8f62ebdfb187d22111d2738f5e83ffd93a7e8090e5c8e63aa34eb0c2358a8`) |
| Số bảng, tổng số dòng khớp | 76 bảng, 478 dòng, sai 0, ghi thêm 0 |
| Migration khớp (số, mới nhất) | 51, `20261201095032_report_qr_scans` |
| Tệp: khớp / thiếu / sai sha256 / mồ côi | 1 / 0 / 0 / 0 (một ảnh PNG tổng hợp đính kèm phản ánh) |
| Thời gian: tổng, riêng `pg_restore` | `restore-check` lần đầu 50 s / `pg_restore` 37 s (RTO 14400 s). Khôi phục §6 (lần chạy lại): **82 s** từ dừng `web`/`api` đến mở được ảnh; `pg_restore` trong `restore.sh` 24 s |
| Bước thủ công và ước tính khôi phục thật | Xem §3. Chưa đo trên VPS; ước tính bên dưới là giả định |
| Kết quả, vấn đề, việc sửa | **ĐẠT sau khi sửa** `restore.sh` (lần chạy §6 đầu **KHÔNG ĐẠT**: tải ảnh trả 502) |

## 2. Từng bước §5

| Bước | Kết quả | Ghi chú |
|---|---|---|
| 1. Giờ bắt đầu, bản < 24 giờ | Đạt | Bắt đầu 16:14:26 (+07); `status.sh`: 0 giờ, sha256 khớp (chạy được trên Git Bash) |
| 2. `restore-check.sh` bản mới nhất | Đạt | Mục 1–6 đạt, `KẾT QUẢ: ĐẠT`, mã thoát 0 |
| 3. Bản cũ hơn một tuần | **Chưa làm** | Máy này không có bản sao lưu nào trước hôm nay |
| 4. Cố ý làm hỏng bản sao | Đạt | Sao thư mục ra ngoài, đổi 1 byte `db.dump` (vị trí 269277/538555, 102 → 153). `restore-check.sh`: `KHÔNG ĐẠT` ngay mục 1, mã thoát 1, không khôi phục. Bản gốc vẫn khớp sha256; đã xóa bản hỏng |
| 5. DB tạm đã xóa | Đạt | Chỉ còn `postgres`, `smart_apartment`, `template0`, `template1` |
| 6. Khôi phục thật, mở ứng dụng, đăng nhập, mở ảnh | Đạt ở lần 2, **qua API** | Xem §3. Mở bằng trình duyệt: **chưa làm** |
| 7. Biên bản, so RTO | Đạt | Cả buổi 16:14:26 → 16:25:20 (khoảng 11 phút, gồm build image 183 s và sửa lỗi), dưới RTO 4 giờ |

## 3. Khôi phục thật theo §6

Đích là stack `compose.app.yaml` mới tinh (0 tài khoản, 0 phản ánh), image `api`/`migrate`/`web` build từ commit
`534d109`, mật khẩu DB và tên superuser khác nguồn. Khác VPS: cổng loopback 8480 HTTP thay cho edge Caddy, mạng con
chỉ định tay.

| Mốc tính từ lúc dừng `web`/`api` | Lần 1 (script cũ) | Lần 2 (đã sửa) |
|---|---|---|
| 6.1 dừng | 4 s | 3 s |
| 6.2 `restore-check.sh` đạt | 42 s | 39 s |
| 6.3 `restore.sh --replace-live` xong | 79 s | 70 s |
| 6.4 `up --wait` xong ("Không có migration mới") | 109 s | 81 s |
| 6.5 `/api/v1/ready` = ready | 112 s | 81 s |
| Đăng nhập seed, đọc phản ánh, tải ảnh | đăng nhập 200, **ảnh 502** | 200/200, ảnh 200, sha256 khớp, ẩn danh 401 (82 s) |

Sau khôi phục có 11 tài khoản, 1 phản ánh, 1 tệp. API (uid 1000) ghi được vào volume.

**Lỗi tìm thấy và đã sửa.** `restore.sh` giải nén tệp bằng root và giữ chủ sở hữu trong bản sao lưu. Bản lấy từ stack
dev (API chạy root, tệp quyền 600) khôi phục sang image phát hành (API uid 1000) làm API không đọc được tệp (502) và
volume thành của root. Sửa: giữ chủ sở hữu của volume đích khi đích không phải root. Nhánh đích root (dev) đã thử riêng
trên volume tạm: kết quả như cũ (`root:root`, 600). Khôi phục giữa hai stack cùng image phát hành không gặp lỗi này
(suy luận từ mã, chưa thử).

Với lần 2, trước khi chạy lại tôi đặt chủ thư mục gốc volume thử về `1000:1000` (trạng thái của volume mới tạo), vì
lần 1 đã đổi nó thành root. Chưa chạy lại từ volume mới tinh.

**Ước tính khôi phục khi mất hẳn VPS (giả định, chưa đo):** dựng VPS và Docker, đăng nhập GHCR, đặt lại env và chứng
chỉ, đổi DNS, chép bản sao lưu: vài giờ công thủ công, vẫn có thể trong 4 giờ nếu secret và bản sao ngoài VPS có sẵn.
Số 82 giây chỉ là phần script trên dữ liệu rất nhỏ.

## 4. Chạy thử demo LAN (`ops/https`) và stack triển khai (`ops/deploy`)

| Kiểm | Kết quả |
|---|---|
| `start.ps1` nguyên bản (project `sa-drill`) | **Lỗi**: Docker hết dải địa chỉ (`all predefined address pools have been fully subnetted`) |
| `start.ps1 -Subnet 10.231.57.0/24` (mới thêm), loopback | Đạt: 252 s với volume trống; 410 s khi chạy lại |
| Seed sau khi API đã chạy (thứ tự README cũ) | **Lỗi**: "Bảng audit_log đã có dữ liệu". Đã dùng `db:reset` khi API dừng; README đã sửa thứ tự |
| Thứ tự mới: migrate rồi `seed` trên project trống `sa-demo-check` (`SEED_QUIET=1`) | Đạt: migrate 269 s (gồm `npm ci`), seed thêm 75 s |
| `ops/https/smoke.mjs`, `https://127.0.0.1:8443`, CA xuất từ volume | PASS (TLS tin cậy, web/SPA, định tuyến, cookie, Origin, CSRF, đăng xuất) |
| Chặn địa chỉ sai của `start.ps1` | `8.8.8.8`, `0.0.0.0`, IP không thuộc máy, `-Subnet` công cộng: đều bị từ chối |
| Tải ảnh và tạo phản ánh bằng cư dân seed | 201 / 201 |
| `caddy validate` `Caddyfile.app` và `ops/https/Caddyfile` | Hợp lệ |
| Build 3 target `Dockerfile` | Đạt, 183 s tổng; `api` 321 MB, `migrate` 317 MB, `web` 81,8 MB |
| `compose.app.yaml` lên từ DB trống | `healthy` sau 22 s, 51 migration; `/api/v1/ready` 200; `/` `no-cache`; `/files/x` 404; route SPA 200; `api` uid 1000 |
| **Bind IP LAN, truy cập từ máy khác** | **Chưa làm**: Windows Firewall đang tắt ở profile Private và Public, Wi-Fi là Public; điều kiện bước 4 của README chưa đạt và tôi không đổi cấu hình hệ thống |
| Rule firewall của Docker | **Chưa làm**: đọc rule bị từ chối quyền (cần admin) |
| Cài CA, điện thoại thật, camera, PWA | **Chưa làm** (nghiệm thu của người dùng, xem `docs/plan/demo-checklist.md` §5) |
| Edge Caddy, Cloudflare, VPS, systemd timer, sao chép ngoài máy | **Chưa làm**: chưa có VPS/domain |

## 5. Dung lượng và tài nguyên để lại

Ổ C 1,4 GB trống trước và sau (Docker nằm ở ổ E; ổ E còn 47 GB, trước đó 49 GB). Không `prune`, không xóa
volume/network/DB có sẵn, không đụng project `smart-apartment`. Để lại (đã dừng), người dùng xóa khi muốn: container,
volume, network của `sa-drill`, `sa-drillapp` và `sa-demo-check`; network `sa-drillapp-edge`; image `:drill-0112`; bản sao lưu
`E:\sa-backups\sa-drill`; `.env` dev và thư mục build trong worktree này.

## Checkpoint

- Đã làm: §5 bước 1, 2, 4, 5, 6 (qua API), 7; chạy thử demo loopback và stack phát hành; sửa `restore.sh`,
  `start.ps1`, README.
- Còn mở: bước 3; diễn tập trên VPS/staging; LAN và điện thoại thật; quyết firewall (checklist §0).
- Bước tiếp: RC 04/12 tổng duyệt theo `docs/plan/demo-checklist.md`; diễn tập lại trên staging khi có VPS.
