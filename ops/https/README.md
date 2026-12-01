# HTTPS demo trong LAN — T08-L0B-11

D-101, D-106; chỉ dữ liệu seed tổng hợp. Không dùng tên miền thật, ACME công khai,
đường hầm, chuyển tiếp cổng router hay mở Internet. Không thêm Dockerfile/pipeline (`L0B-10`).

## Chạy trên Windows

1. `npm run env:init` tạo cấu hình bí mật cục bộ, không commit `.env`.
2. Chọn IPv4 riêng của card Wi-Fi/Ethernet bằng `Get-NetIPAddress -AddressFamily IPv4`.
   Máy và điện thoại cùng LAN. Không chọn IP của Docker/VPN. Ví dụ bên dưới dùng IP minh họa.
3. Chạy từ repo:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File ops/https/start.ps1 -BindIP 192.168.1.20
   ```

   Script chỉ chấp nhận loopback hoặc IPv4 RFC1918 đang gán cho máy. Mặc định
   `127.0.0.1:8443` chỉ thử trên máy. Script truyền cùng origin
   `https://<BindIP>:<Port>` vào `APP_ORIGINS` của API, giữ kiểm CSRF.
   Compose cài đúng lockfile, migrate, build web rồi chạy Caddy; dùng một API hiện có.
   Script đợi API `/ready` đạt qua healthcheck của proxy (tối đa 240 giây); API dev cần biên dịch lần đầu.
   Mỗi lần chạy dựng lại cả DB dev, deps, migrate và API; phiên/kết nối hoặc test
   đang dùng DB/API sẽ bị ngắt. Dừng công việc dùng chung trước khi chạy, hoặc dùng
   project/cổng/DB thử riêng. `APP_ORIGINS` của API được đổi toàn bộ sang origin demo:
   Vite ở `http://localhost:5173` sẽ bị 403 CSRF trong lúc này. Sau demo, dừng proxy và
   khởi động lại API dev với `APP_ORIGINS` dev để dùng Vite trở lại.
   **Seed trước lần khởi động đầu** trên DB demo tổng hợp còn trống: `docker compose run --rm migrate`, rồi
   `docker compose run --rm migrate npm run seed`, rồi mới chạy `start.ps1`. API vừa chạy là đã ghi `audit_log`
   (job hằng ngày), nên `seed` sau đó bị từ chối ("Bảng audit_log đã có dữ liệu"). Khi ấy: dừng `demo-caddy` và `api`,
   chạy `docker compose run --rm migrate npm run db:reset` (**xóa toàn bộ DB đó**), rồi `start.ps1` lại.
   Không reset DB đang được người khác dùng. Tài khoản seed in mật khẩu một lần ở dev;
   không đưa đầu ra đó vào PR, ảnh hay log chia sẻ.

   Nếu Docker báo `all predefined address pools have been fully subnetted` (nhiều network cũ), thêm
   `-Subnet 10.231.57.0/24` (dải riêng không trùng card mạng nào) vào lệnh `start.ps1`; script chồng
   `ops/https/compose.subnet.yaml`. Với lệnh seed chạy **trước** `start.ps1`, đặt `DEMO_SUBNET` rồi dùng
   `docker compose -f compose.yaml -f ops/https/compose.subnet.yaml run --rm migrate …`.
   Thời gian khởi động đo trên máy dev ngày 01/12/2026: 252 giây (volume trống), 410 giây (chạy lại).
4. Windows Firewall chỉ cho TCP 8443 trên profile Private, remote scope LocalSubnet,
   local address đúng IP đã chọn; không tạo rule Public/Any. Script không sửa firewall.
   Kiểm cả các rule Docker Desktop đã có (rule cho phép theo chương trình có thể rộng hơn rule cổng):

   ```powershell
   Get-NetFirewallRule -Direction Inbound -Enabled True |
     Where-Object DisplayName -match 'Docker' |
     Format-Table DisplayName, Profile, Action
   ```

   Nếu có rule Allow với profile Public/Any hoặc phạm vi remote rộng, người vận hành
   cần thu hẹp hoặc tắt riêng rule đó trong lúc demo, rồi kiểm lại từ LAN.
   Không tắt toàn bộ firewall. Matcher `remote_ip` trong Caddy chỉ là phòng thủ thêm:
   Docker NAT có thể làm mọi client xuất hiện bằng IP gateway riêng; kiểm soát chính
   là bind IP của máy và các rule firewall hiệu lực.
   Không bật port forwarding/UPnP trên router. DB/API/Vite vẫn chỉ publish loopback như cấu hình dev.
5. Mở `https://192.168.1.20:8443` sau khi cài CA theo mục dưới. Nếu đổi IP/cổng,
   chạy lại script để origin và chứng chỉ đồng bộ. Không chạy `docker compose up` trần
   trong lúc demo vì có thể đưa `APP_ORIGINS` về cấu hình dev.

Chạy Compose trực tiếp chỉ khi đã đặt `DEMO_BIND_IP` là IP riêng của máy,
`DEMO_HTTPS_PORT` và `APP_ORIGINS=https://<IP>:<port>` khớp nhau:
`docker compose --profile demo up -d demo-caddy`. Không dùng `0.0.0.0`.
Kết thúc: `docker compose --profile demo stop demo-caddy api`.
Không dùng `down -v`: thao tác đó xóa cả DB và CA; CA mới phải được cài lại trên thiết bị.

## Cài CA trên thiết bị thử

CA sinh trong volume Docker `demo-caddy-data`, không ở repo. Chỉ xuất **chứng chỉ công khai**
ra thư mục ngoài repo, chẳng hạn thư mục tạm của người dùng:

```powershell
$certPath = Join-Path $env:TEMP 'smart-apartment-demo-root.crt'
docker compose --profile demo cp demo-caddy:/data/caddy/pki/authorities/local/root.crt $certPath
Get-FileHash -Algorithm SHA256 $certPath
```

Chuyển trực tiếp tệp này đến thiết bị thử qua USB/AirDrop; so SHA-256 trước khi cài.
Không sao chép `root.key`, `intermediate.key` hoặc toàn bộ `/data`. Không phục vụ CA qua web.

- **Android:** Cài đặt → Bảo mật/Quyền riêng tư → Cài chứng chỉ → Chứng chỉ CA
  (tên menu tùy hãng/phiên bản); chọn tệp root. Mở lại Chrome và địa chỉ IP HTTPS.
- **iPhone/iPad:** mở tệp root → Cài đặt → Hồ sơ đã tải về → Cài đặt;
  sau đó Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng chỉ → bật
  tin cậy đầy đủ cho CA thử. Mở lại Safari. Thiết bị quản lý có thể chặn cài CA.
- **Máy Windows thử:** dùng script Node dưới đây với `DEMO_CA_FILE` để kiểm CA và IP
  mà không cài CA toàn máy. Không dùng bỏ kiểm TLS làm bằng chứng nghiệm thu.
  `curl.exe` bản Schannel trên máy thử không xác minh được chứng chỉ IP này;
  không dùng kết quả curl để kết luận nghiệm thu TLS.

Sau demo, xóa CA/hồ sơ thử khỏi thiết bị và xóa bản sao chứng chỉ ngoài repo khi không cần nữa.

## Kiểm nghiệm và giới hạn

- Web build và `/api/*` cùng origin. Caddy giữ đường dẫn API, chuyển tiếp `Origin`,
  cookie và header CSRF; API vẫn cấp cookie `Secure; HttpOnly; SameSite=Lax; Path=/`
  với tiền tố `__Host-`. Không mở CORS hay tắt CSRF.
- Không bật access log của proxy; thư mục tệp tải lên không gắn vào web root.
  `/files/*` không trở thành đường dẫn tĩnh; tải tệp qua `/api/v1/files/*` có kiểm quyền.
- `trust proxy` để `L0B-3` xử lý: hiện IP audit/khóa đăng nhập phía API là IP proxy.
  Không dùng bằng chứng ở đây để nghiệm thu rate limit/IP thật. Cookie và Origin không cần đổi lõi này.
- Trên **mỗi Android Chrome và iPhone Safari thật**: ghi thiết bị/OS/browser, mở HTTPS
  không cảnh báo, đăng nhập, kiểm `/auth/me`, ghi có CSRF đúng và sai, đăng xuất;
  dùng DevTools kiểm `window.isSecureContext` và thử
  `navigator.mediaDevices.getUserMedia({ video: true })`, rồi dừng mọi track camera.
  Chụp bằng chứng chỉ với seed, không có mật khẩu/token. PWA/QR thuộc `L0B-7/8`.
- Phần thiết bị thật chưa chạy bởi Codex: **NOT RUN**, người dùng bổ sung vào PR.

Kiểm tự động trên máy: đặt `DEMO_ORIGIN`, `DEMO_CA_FILE`, `DEMO_LOGIN`, `DEMO_PASSWORD`
trong biến môi trường cục bộ (tài khoản seed), rồi `node ops/https/smoke.mjs`.
Script xác minh TLS với CA thật, web/SPA, định tuyến, cookie, Origin, CSRF đúng/sai
và thu hồi phiên sau đăng xuất; không in mật khẩu/token. Xóa các biến mật khẩu sau khi chạy.

Nguồn chính thức kiểm ngày 31/10/2026:
[TLS internal](https://caddyserver.com/docs/caddyfile/directives/tls),
[reverse proxy và forwarded headers](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy),
[CA cục bộ](https://caddyserver.com/docs/automatic-https),
[SNI mặc định khi truy cập IP](https://caddyserver.com/docs/caddyfile/options#default-sni),
[tin cậy CA trên iOS](https://support.apple.com/en-gb/102390),
[cài chứng chỉ Android](https://support.google.com/pixelphone/answer/2844832).
Digest image lấy bằng `docker buildx imagetools inspect caddy:2.11.7-alpine`;
giữ đúng bản duyệt, không đổi bản theo ngày phát hành trong bảng brief.

Kết quả kiểm trên máy ngày 31/10/2026: Caddy validate đạt; profile đã build web và
khởi động trên project thử riêng, DB/cổng riêng. Smoke TLS/SPA/API/cookie/Origin/CSRF/
đăng xuất đạt với tài khoản tổng hợp và CA xuất từ volume. Lượt cuối chạy toàn bộ
`start.ps1` với cấu hình Compose mặc định, đợi proxy healthy rồi smoke đạt;
không dùng override. Suite API đạt 141/141, web 40/40 (một worker); NT-A 58/58.
Sau sửa review #72: Caddy validate và web build đạt; thử cài tệp cũ vào volume demo
riêng rồi chạy lại `demo-web-build` xác nhận tệp cũ mất, `index.html` và assets mới còn.
Đây là kiểm HTTP bằng Node, không thay cho kiểm trình duyệt/thiết bị thật.

## Checkpoint

- Đã làm: profile demo, Caddy ghim digest, web build, script kiểm IP/origin, hướng dẫn CA.
- Sửa review #72: ghi giới hạn NAT/firewall và tác động restart/origin; dọn volume web trước khi chép build mới.
- Quyết định mới: không có; giữ D-101. Không đổi `trust proxy`.
- Còn mở: kiểm Android/iPhone và camera thật, review/re-check trước merge.
- Bước tiếp: người dùng chạy ma trận thiết bị; làn A tiếp `trust proxy` ở `L0B-3`.
