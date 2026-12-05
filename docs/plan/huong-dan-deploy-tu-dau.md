# Hướng dẫn đưa Smart Apartment lên mạng, từ lúc mua VPS — 05/12/2026

Tệp này viết cho người làm lần đầu, theo thứ tự thao tác. Chi tiết kỹ thuật gốc nằm ở `ops/deploy/README.md` (trên `main`);
mỗi bước ghi số mục README tương ứng. **Không gửi mật khẩu, khóa, token vào chat, repo hay ảnh chụp.** Chỉ gửi Claude: IP VPS,
tên domain, và nội dung lỗi (đã che bí mật).

Ký hiệu dưới đây: `example.vn` = domain của bạn, `203.0.113.10` = IP VPS. Thời gian ước tính tổng: 3–4 giờ (DNS có thể chậm).

## Trạng thái thực tế (05/12/2026, Claude làm qua SSH bằng khóa)

- **Giai đoạn B XONG** trên VPS Gold 6133, FPT HCM, Ubuntu 24.04, hostname `sa-vps`: cập nhật + reboot, tự cập nhật bảo mật,
  user `admin` (chỉ khóa `~/.ssh/sa_admin`, sudo không mật khẩu vì không có mật khẩu), SSH chỉ nhận khóa và cấm root,
  Docker 29.10.1 + Compose v5.8.1, `sadeploy` + `/srv/sa/*`, khóa deploy `~/.ssh/sa_deploy` (tiền tố `restrict`), host key ghim
  ở `~/.ssh/sa_deploy_known_hosts` (vân tay ED25519 `SHA256:xriX00u3rOU6OSTNvLs0AbhdKhwwNmYpC9KM/FKQ/+w`, khớp giá trị đọc trong VPS).
- **Tường lửa khác B6:** `ufw` (chỉ mở 22) + quy tắc `DOCKER-USER` (443 chỉ nhận 15 dải IPv4 Cloudflare) ghi trong
  `/etc/ufw/after.rules` (khối `SA-DOCKER-USER`, bản gốc `after.rules.orig`); `iptables-persistent` bị gỡ vì xung đột với `ufw`.
  Đã reboot thử, quy tắc còn. Khi Cloudflare đổi dải IP: sửa khối đó rồi `sudo ufw reload`.
- **Người dùng còn làm:** đổi mật khẩu root trên trang vpssieutoc (mật khẩu cũ lộ trong chat; SSH mật khẩu đã tắt), A2/A3/A4, C, E.

---

## Giai đoạn A — Mua và chuẩn bị (≈ 30–60 phút, làm song song được)

### A1. Mua VPS (vpssieutoc.vn)

1. Chọn gói **AMD 2 vCPU / 4 GB RAM** trở lên, ổ ≥ 40 GB, hệ điều hành **Ubuntu 24.04 LTS (64-bit)**, vị trí Việt Nam.
2. Thanh toán. Nhà cung cấp gửi email: **IP**, user `root`, **mật khẩu root**. Cất mật khẩu vào trình quản lý mật khẩu.
3. Đăng nhập trang quản trị VPS, tìm mục **Console/VNC** (mở terminal trên web): cần ở bước B2 để đối chiếu vân tay
   và cứu khi lỡ khóa SSH. Ghi lại xem có mục **Firewall** (tường lửa của nhà cung cấp) không.

### A2. Mua domain

- Domain quốc tế (`.com`, `.net`, `.site`…) mua ở Namecheap, Porkbun hoặc nhà đăng ký VN (P.A Việt Nam, Mắt Bão, iNET, Tenten).
  Domain `.vn` phải nộp thông tin CCCD và chờ duyệt, **không nên** dùng khi gấp.
- Không cần mua SSL, hosting, email kèm theo. Tắt "tự gia hạn dịch vụ thêm" nếu không cần.

### A3. Cloudflare (miễn phí)

1. Đăng ký tài khoản tại dash.cloudflare.com, bật xác thực 2 bước.
2. **Add a domain** → nhập domain → chọn gói **Free** → Cloudflare quét DNS cũ (xóa các bản ghi rác nhà đăng ký tạo sẵn nếu có).
3. Cloudflare cho **2 nameserver** (dạng `xxx.ns.cloudflare.com`). Vào trang quản lý domain ở nhà đăng ký → mục **Nameserver/DNS**
   → chọn "nameserver tùy chỉnh" → dán 2 nameserver đó → lưu. Tắt **DNSSEC** ở nhà đăng ký nếu đang bật.
4. Chờ Cloudflare báo domain **Active** (thường 5–60 phút, có khi vài giờ). Trong lúc chờ làm tiếp B, C.

### A4. GitHub

1. Kiểm tài khoản có gói **Pro** (đã chốt D-142): Settings → Billing.
2. Tạo token đọc image: Settings → Developer settings → Personal access tokens → **Tokens (classic)** → Generate new token (classic),
   chỉ tick **`read:packages`**, hạn 30–90 ngày. Chép token vào trình quản lý mật khẩu (chỉ hiện một lần). Dùng ở bước D1.

---

## Giai đoạn B — Dựng VPS (≈ 45 phút) — README §1, §2

Trên **máy Windows của bạn**, mở PowerShell.

### B1. Đăng nhập lần đầu và tạo tài khoản quản trị

```powershell
ssh root@203.0.113.10
```

Gõ `yes`, nhập mật khẩu root. Sau đó **trên VPS**:

```bash
passwd                                   # đổi mật khẩu root mới, mạnh
apt update && apt -y full-upgrade && apt -y install unattended-upgrades
dpkg-reconfigure -plow unattended-upgrades   # chọn Yes
adduser admin                            # tài khoản quản trị của bạn, đặt mật khẩu
usermod -aG sudo admin
```

Trên **máy bạn** (PowerShell mới), tạo khóa SSH cá nhân để đăng nhập (khác khóa deploy ở B3):

```powershell
ssh-keygen -t ed25519 -C admin-laptop -f "$HOME\.ssh\sa_admin"
```

```powershell
type "$HOME\.ssh\sa_admin.pub" | ssh root@203.0.113.10 "install -d -m 700 -o admin -g admin /home/admin/.ssh && cat >> /home/admin/.ssh/authorized_keys && chown admin:admin /home/admin/.ssh/authorized_keys && chmod 600 /home/admin/.ssh/authorized_keys"
```

Thử đăng nhập bằng khóa (phải vào được **không hỏi mật khẩu VPS**):

```powershell
ssh -i "$HOME\.ssh\sa_admin" admin@203.0.113.10
```

### B2. Khóa đăng nhập bằng mật khẩu (giữ phiên root cũ đang mở cho tới khi thử xong)

Trên VPS bằng `admin`:

```bash
sudo tee /etc/ssh/sshd_config.d/90-hardening.conf <<'EOF'
PasswordAuthentication no
PermitRootLogin no
KbdInteractiveAuthentication no
EOF
sudo sshd -t && sudo systemctl restart ssh
```

Mở PowerShell mới, đăng nhập lại bằng `admin` + khóa: được thì mới đóng phiên root. Lỡ khóa mình ra ngoài thì vào Console/VNC (A1) sửa.

### B3. Cài Docker

```bash
sudo apt -y install ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt update && sudo apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world
```

(Nguồn: docs.docker.com/engine/install/ubuntu — đối chiếu nếu lệnh báo lỗi.)

### B4. Người dùng triển khai và thư mục

Chạy nguyên khối lệnh ở **README §1 bước 3** (tạo `sadeploy`, `/srv/sa/...`, `/srv/sa/certs`).

### B5. Khóa SSH deploy (cho GitHub Actions)

Làm đúng **README §2**: tạo `sa_deploy` trên máy bạn, thêm `restrict ssh-ed25519 ...` vào `/home/sadeploy/.ssh/authorized_keys`,
lấy `ssh-keyscan` và **đối chiếu vân tay** qua Console/VNC. Giữ lại 2 thứ cho bước E: nội dung tệp `sa_deploy` (khóa riêng) và dòng
`ssh-keyscan`.

### B6. Tường lửa

- **Nếu nhà cung cấp có Firewall:** mở 22 (TCP) cho mọi nơi; 443 (TCP) chỉ cho các dải IPv4 trong <https://www.cloudflare.com/ips-v4>;
  chặn mọi cổng còn lại.
- **Nếu không có:** dùng chuỗi `DOCKER-USER` (ufw không chặn được cổng Docker). Trên VPS bằng `admin`:
  ```bash
  sudo apt -y install iptables-persistent        # chọn Yes để lưu
  sudo iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 443 --ctdir ORIGINAL -j DROP
  for ip in $(curl -fsS https://www.cloudflare.com/ips-v4); do
    sudo iptables -I DOCKER-USER -p tcp -s "$ip" -m conntrack --ctorigdstport 443 --ctdir ORIGINAL -j ACCEPT
  done
  sudo netfilter-persistent save
  sudo ufw allow 22/tcp && sudo ufw --force enable
  ```
  Edge Caddy còn một lớp chặn phụ (`@direct 403`), nên nếu bước này lỗi vẫn deploy được, rồi nhờ Claude xem lại.

---

## Giai đoạn C — Cloudflare cho domain (≈ 15 phút) — README §3

Khi domain **Active**:

1. **DNS → Add record:** loại `A`, tên `app`, IPv4 = IP VPS, **Proxied** (đám mây cam). Thêm bản ghi thứ hai tên `staging` giống hệt.
   Không tạo AAAA.
2. **SSL/TLS → Overview:** chọn **Full (strict)**. **SSL/TLS → Edge Certificates:** bật **Always Use HTTPS**.
3. **Speed/Optimization:** để **Rocket Loader tắt**.
4. **SSL/TLS → Origin Server → Create Certificate:** khóa RSA, hostname `app.example.vn`, `staging.example.vn`, hạn 15 năm →
   Create. Dán 2 khối PEM vào VPS đúng như **README §3 bước 3** (`origin.pem`, `origin.key`, chủ root, quyền 600).
   Trang này chỉ hiện khóa riêng **một lần**.
5. **Security → Bots:** để Bot Fight Mode **tắt** (chặn webhook SePay sau này), hoặc thêm quy tắc Skip cho đường webhook (README §11).

---

## Giai đoạn D — Cấu hình trên VPS (≈ 20 phút) — README §4

Vào VPS bằng `admin`, chuyển sang `sadeploy`: `sudo -iu sadeploy`.

1. `docker login ghcr.io -u <tên GitHub>` → dán token A4 khi hỏi mật khẩu.
2. Tạo `edge.env`, `staging.env`, `prod.env` bằng các khối lệnh ở **README §4** (thay `example.vn` bằng domain thật, sửa
   `IMAGE_OWNER` = tên chủ repo viết thường, tức `truongvyhao-22723701`).
3. Cất bản sao 3 tệp env vào trình quản lý mật khẩu. **Không đổi `POSTGRES_PASSWORD` sau lần prepare đầu.**
4. (Tùy chọn, nên làm để test điện thoại) Web Push: thêm khóa VAPID theo README §4 sau khi đã kéo image ở bước F1.

---

## Giai đoạn E — GitHub Environments (≈ 10 phút) — README §5

Repo → **Settings → Environments**, làm cho **cả** `staging` và `prod`:

1. New environment (đúng tên). 2. Deployment branches → Selected → thêm `main`.
2. Add environment secret: `DEPLOY_HOST` (IP VPS), `DEPLOY_USER` (`sadeploy`), `DEPLOY_SSH_KEY` (toàn bộ tệp `sa_deploy`, gồm
   BEGIN/END), `DEPLOY_KNOWN_HOSTS` (dòng ssh-keyscan). Xong xóa tệp `sa_deploy` khỏi máy (đã có trong trình quản lý mật khẩu).

---

## Giai đoạn F — Lần chạy đầu: staging trước (≈ 30–45 phút) — README §6, §7

1. GitHub → **Actions → images → Run workflow** (nhánh `main`). Chờ xanh, lấy tag `sha-xxxxxxxxxxxx` ở phần Summary.
2. **Actions → deploy → Run workflow:** `environment=staging`, `action=prepare`, `image_tag=sha-…`.
3. Trên VPS (`sadeploy`): tạo 2 mạng và bật edge — khối lệnh **README §6 bước 3**.
4. Seed dữ liệu tổng hợp staging — **README §7** (tạo `seed-staging.env`, chạy `seed-online.sh`, cất mật khẩu rồi xóa tệp).
5. **Actions → deploy:** `staging`, `deploy`, cùng tag.
6. Kiểm: mở `https://staging.example.vn/api/v1/ready` (phải trả OK) và `https://staging.example.vn` → đăng nhập
   `cudan.demo@example.test` với mật khẩu ở bước 4.

Lỗi thường gặp: 521/522 = Cloudflare không tới được VPS (edge chưa chạy, tường lửa chặn 443); 526 = chứng chỉ origin sai/thiếu;
deploy SSH lỗi = sai `DEPLOY_KNOWN_HOSTS` hoặc khóa. Gửi Claude dòng lỗi (che bí mật).

---

## Giai đoạn G — Prod (≈ 30 phút) — README §6 bước 6, §9

1. **deploy:** `prod`, `prepare`, ô confirm `prod sha-…`.
2. Seed prod (README §7, mật khẩu **khác** staging).
3. Bật sao lưu systemd và khôi phục thử — **README §9** (bằng `admin`, rồi `sadeploy`). Không có bước này thì deploy prod bị chặn (D-098).
4. **deploy:** `prod`, `deploy`, confirm `prod sha-…`. Kiểm `https://app.example.vn`.

Nếu tối nay thiếu giờ: **demo trên staging là đủ** (cùng mã, HTTPS thật); làm prod sau.

---

## Giai đoạn H — Sau khi chạy (tùy thời gian)

- **SePay:** README §11 (webhook `https://staging.example.vn/api/v1/payments/webhooks/sepay`, thêm biến `PAYMENT_*`/`SEPAY_*` vào
  `staging.env`, deploy lại). Thử sandbox trước; Live chỉ khi bạn quyết.
- **Gemini (AI-01):** biến môi trường sẽ có khi PR AI-01 merge; Claude bổ sung hướng dẫn lúc đó.
- **Test điện thoại thật** (L0B-11/PoC-6): cài PWA, quét QR, Web Push, quét VietQR bằng app ngân hàng; chụp ảnh làm bằng chứng.
- **Video dự phòng** quay luồng demo trên bản online trước 22h.

## Checkpoint

- Done: hướng dẫn tuần tự từ mua VPS đến prod, ánh xạ README §1–§11.
- Open: nhà cung cấp VPS có cloud firewall không (B6); domain đã chọn; AI-01 chưa merge (biến Gemini).
- Next: người dùng làm A → F, gửi Claude IP + domain + lỗi nếu có.
