# Checklist ngày demo (LAN dự phòng)

Dùng khi chưa có VPS/domain. Dữ liệu tổng hợp (D-022). Nguồn: `ops/https/README.md`, `ops/backup/README.md`,
`docs/plan/qa-findings-0312.md`, biên bản `docs/reports/restore-drill-0112.md`. Lập 01/12/2026.
Lệnh chạy từ thư mục repo, PowerShell, trên `main` đã đóng băng. Mật khẩu, CA và tệp sao lưu để ngoài repo.

## 0. Việc phải quyết trước (người dùng)

- [ ] **Tường lửa:** ngày 01/12 máy dev đang **tắt** Windows Firewall ở profile Private và Public, Wi-Fi xếp loại
      **Public**. Trước khi mở demo ra LAN: bật firewall, đặt mạng demo là Private, tạo rule TCP 8443 chỉ Private +
      LocalSubnet + đúng IP máy; kiểm rule Docker Desktop (cần quyền admin). Không port forwarding trên router.
- [ ] **Network Docker:** máy dev đã hết dải địa chỉ mạng. Dùng `-Subnet` (mục 1), hoặc tự xóa network cũ không dùng.
- [ ] **Dung lượng:** ổ C còn khoảng 1,3 GB. Dữ liệu Docker nằm ở ổ E (còn ~48 GB). Dọn thêm ổ C nếu được.
- [ ] Mạng ở phòng bảo vệ: router/hotspot riêng cho điện thoại và máy thấy nhau (nhiều Wi-Fi công cộng chặn).

## 1. Hôm trước (T-1): dựng stack demo riêng, không đụng DB dev

```powershell
$env:COMPOSE_PROJECT_NAME = 'sa-demo'; $env:DEMO_SUBNET = '10.231.58.0/24'
```

Project riêng dùng chung cổng 3000, 5433, 8443: dừng stack khác trước.

- [ ] Lần đầu (DB trống): migrate (khoảng 4–5 phút), rồi seed **trước khi API chạy**. Chép mật khẩu in ra (chỉ hiện một lần) ra chỗ ngoài repo.

```powershell
npm run env:init
```

```powershell
docker compose -f compose.yaml -f ops/https/compose.subnet.yaml run --rm migrate
```

```powershell
docker compose -f compose.yaml -f ops/https/compose.subnet.yaml run --rm migrate npm run seed
```

- [ ] Khởi động (đổi IP đúng card Wi-Fi/Ethernet; bỏ `-BindIP` nếu chỉ chạy trên máy). Mất 4–7 phút.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ops/https/start.ps1 -BindIP 192.168.1.20 -Subnet 10.231.58.0/24
```

- [ ] Xuất CA công khai, so SHA-256, cài lên điện thoại (`ops/https/README.md` § Cài CA). CA gắn với volume của
      `sa-demo`: đổi project hoặc `down -v` là phải cài lại. Đổi IP thì chạy lại `start.ps1`.
- [ ] Chạy `node ops/https/smoke.mjs` (đặt `DEMO_ORIGIN`, `DEMO_CA_FILE`, `DEMO_LOGIN`, `DEMO_PASSWORD`; xóa biến sau đó).

## 2. "Chuẩn bị trước buổi demo" (qa-findings)

- [ ] **QA-17, bắt buộc làm hôm trước** (duyệt sau lần sinh việc của ngày diễn thì hôm đó không có việc):
      1. `kythuat.toa-a`: "Việc bảo trì của tôi" → "Đề nghị thay đổi thiết bị" (mã, tên, khu vực).
      2. `bql`: "Bảo trì định kỳ" → duyệt đề nghị.
      3. `kythuat.toa-a`: "Lập kế hoạch bảo trì": chu kỳ 30, **Ngày hiệu lực = ngày diễn**, 2 mục checklist, một mục bắt
         buộc ảnh. Không chọn ca, hoặc chọn đúng giờ diễn (sáng 06–14, chiều 14–22; giờ mặc định trong mã).
      4. `bql` duyệt kế hoạch; nếu bật bước BQT thì `bqt` duyệt tiếp; trạng thái phải là đã duyệt.
      5. Ngày diễn, sau khi khởi động: `kythuat.toa-a` thấy việc hạn hôm nay. Job `mnt.generate` chạy 00:05, máy tắt thì
         chạy bù khi API khởi động (theo mã; ngày 01/12 chỉ thấy job chạy lúc khởi động, **chưa thử trọn chuỗi**).
      6. `bql` (không phải người được giao): "QR thiết bị" → "Tạo hoặc thay QR", in/lưu ảnh (chỉ hiện một lần).
         Camera lỗi thì nhập chuỗi mã.
- [ ] **QA-19:** seed hiện hành đã đúng (`doimatkhau` là Bảo vệ tòa B). DB seed trước #202 phải seed lại.
- [ ] **QA-30:** seed có 3 tài liệu FAQ tòa A. Hỏi sát chữ (QA-33): "Giờ đổ rác", "Đăng ký thẻ xe", "Tốc độ trong hầm xe".
- [ ] **QA-31:** seed có 3 tiện ích tòa A (sân cầu lông, phòng sinh hoạt, phòng tập). Kiểm cư dân thấy đủ.
- [ ] **QA-12:** đã sửa, CSKH chọn Kỹ thuật theo họ tên. Không phải chuẩn bị.

## 3. Dữ liệu nền cho kịch bản (seed không có)

- [ ] Thứ tự diễn: DEMO-01 trước DEMO-05/06/07 (cần kỳ đã khóa và thông báo phí đã phát hành).
- [ ] DEMO-05: thêm hộ thứ hai/ba có tài khoản nếu muốn diễn tranh chỗ và nợ.
- [ ] DEMO-08 (bất thường nước): cần 6 kỳ lịch sử chỉ số và kỳ đã khóa cho đồng hồ mẫu. Spec e2e tạo qua API,
      **chưa có script chạy tay**: nhập trước, hoặc bỏ phần A3 khỏi phần diễn trực tiếp.
- [ ] DEMO-02: kill switch AI đang tắt. DEMO-04: thu hồi QR cũ còn hiệu lực; QR chuyển đồ "Cả ngày" chỉ quét 07:00–18:00;
      quét tối đa 30 lần/phút (QA-29).
- [ ] Đăng nhập: demo LAN không đặt `TRUST_PROXY` nên mọi máy chung một IP, giới hạn **20 lần đăng nhập/5 phút**.
      Đăng nhập sẵn từng vai ở từng hồ sơ trình duyệt, đừng đăng nhập/đăng xuất liên tục.

## 4. Sáng ngày diễn

- [ ] Cắm sạc, tắt ngủ máy, tắt cập nhật tự động; bật Docker Desktop.
- [ ] Đặt lại hai biến ở mục 1, chạy `start.ps1` **trước giờ diễn ≥ 20 phút**. Không chạy `docker compose up` trần.
- [ ] Sao lưu trước khi diễn, rồi kiểm (khoảng 1–2 phút):

```powershell
$env:SA_COMPOSE_PROJECT = 'sa-demo'; $env:SA_BACKUP_DIR = 'E:/sa-backups/sa-demo'; npm run backup
```

```powershell
npm run restore:check
```

- [ ] Đăng nhập thử mỗi vai; chạy mục 2.5; giữ sẵn video/ảnh dự phòng của luồng chính.
- [ ] Hỏng dữ liệu giữa buổi: `ops/backup/README.md` §6 (`restore.sh`, dừng `demo-caddy` và `api` trước).

## 5. Nghiệm thu điện thoại thật (người dùng làm, chưa ai chạy)

Trên **cả** Android Chrome và iPhone Safari, ghi thiết bị, hệ điều hành, trình duyệt:

- [ ] Cài CA; mở `https://<IP>:8443` không cảnh báo; `window.isSecureContext` là `true`.
- [ ] Đăng nhập, xem trang chính, đăng xuất.
- [ ] Cài PWA lên màn hình chính, mở lại.
- [ ] Cấp quyền camera; bảo vệ quét QR khách; Kỹ thuật quét QR thiết bị (nếu iPhone thiếu `BarcodeDetector`, ghi lại).
- [ ] Chụp và tải ảnh phản ánh / chỉ số.
- [ ] Web Push: mặc định tắt; chỉ thử khi đã tạo khóa VAPID.
- [ ] Sau demo: gỡ CA khỏi điện thoại.

## 6. Kết thúc

```powershell
docker compose --profile demo stop demo-caddy api db
```

Không dùng `down -v` (xóa DB và CA). Khởi động lại API dev với `APP_ORIGINS` dev nếu cần Vite.

## Checkpoint

- Đã làm: gom bước demo LAN và mục chuẩn bị của QA; số đo lấy từ lần chạy 01/12 trên loopback.
- Đã thử thêm: migrate rồi seed trên project trống (`sa-demo-check`, 269 s + 75 s).
- Chưa thử: bind IP LAN, điện thoại thật, chuỗi QA-17 qua đêm, `start.ps1` sau khi seed trước.
- Bước tiếp: người dùng quyết mục 0, tổng duyệt mục 1–5 ngày 04/12.
