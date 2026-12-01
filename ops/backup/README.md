# Sao lưu và khôi phục (T08-L0B-4, D-098, NFR-12)

Mục tiêu đã duyệt: **RPO 24 giờ, RTO 4 giờ** (D-098). Cách đạt: sao lưu PostgreSQL + thư mục tệp **hằng ngày**,
kiểm sha256, diễn tập khôi phục vào DB tạm. Không HA, không replica, không máy thứ hai.
Dữ liệu là dữ liệu tổng hợp (D-022, D-116), nên bản sao lưu **không mã hóa**; xem §8 trước khi đưa dữ liệu thật vào.

Một bộ script dùng cho hai nơi: dev (`compose.yaml`, project `smart-apartment`) và VPS (`ops/deploy/compose.app.yaml`,
project `sa-staging` / `sa-prod`). Script tìm container `db` và volume `file-data` **theo nhãn Compose** của project, nên không cần
tệp compose hay tệp env, và **không đọc, truyền hay in mật khẩu nào**: `pg_dump`/`psql` chạy trong container `db` qua socket cục bộ.

| Tệp | Việc |
|---|---|
| `backup.sh [--label NAME]` | `pg_dump -Fc` (vai `sa_backup`, chỉ đọc) → tar thư mục tệp → bản kê số dòng + migration → `SHA256SUMS`; giữ 7 bản ngày |
| `restore-check.sh [BẢN]` | **Diễn tập, không phá hủy**: khôi phục vào DB tạm, kiểm, xóa DB tạm, lưu biên bản |
| `restore.sh [BẢN] --into DB` / `--replace-live --confirm DB` | Khôi phục thật (thảm họa); xem §6 |
| `status.sh` | Thoát mã 1 nếu bản mới nhất quá 26 giờ hoặc sai sha256 (cho giám sát) |
| `run.mjs` | Cầu nối `npm run backup` / `npm run restore:check` trên máy dev (Windows cần Git Bash) |
| `systemd/sa-backup@.{service,timer}` | Lịch 02:30 giờ Việt Nam cho `prod` và `staging` |

## 1. Cấu hình (biến môi trường, tất cả có mặc định)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SA_COMPOSE_PROJECT` | `smart-apartment` | Project Compose cần sao lưu. VPS: `sa-prod` hoặc `sa-staging` |
| `SA_BACKUP_DIR` | `~/sa-backups/<project>` | Nơi lưu. **Phải ngoài cây git** (script từ chối nếu nằm trong repo); `.gitignore` cũng chặn `*.dump`, `backups/` |
| `SA_BACKUP_KEEP` | `7` | Số bản ngày giữ lại |
| `SA_BACKUP_KEEP_LABELED` | `5` | Số bản có nhãn (ví dụ `pre-deploy`) giữ lại |
| `SA_BACKUP_ROLE` | `sa_backup` | Vai chỉ-đọc dùng để dump (data-model §7). Đặt rỗng để dump bằng superuser |
| `SA_RTO_SECONDS` | `14400` | Ngưỡng RTO để biên bản so sánh (4 giờ) |
| `SA_BACKUP_MAX_AGE_HOURS` | `26` | Ngưỡng của `status.sh` (RPO 24 giờ + dự phòng) |

Một bản sao lưu là một thư mục `YYYYMMDDTHHMMSSZ[_nhãn]` gồm: `db.dump`, `files.tar.gz`, `table-counts.tsv` (số dòng từng bảng
lúc sao lưu), `migrations.txt`, `manifest.env`, `SHA256SUMS`. Thư mục chỉ xuất hiện (đổi tên nguyên tử) khi mọi bước xong và
`sha256sum -c` đạt; bản dở dang (`in-progress-*`) bị dọn ở lần chạy sau. DB được dump **trước**, tệp **sau**, nên mọi hàng
`file_object` đều có tệp trong tar.

## 2. Máy dev (Windows, Docker Desktop)

Cần Docker đang chạy `docker compose up -d db` (hoặc cả stack) và Git for Windows.
```bash
npm run backup            # ra ~/sa-backups/smart-apartment/<mốc thời gian>
npm run restore:check     # khôi phục bản mới nhất vào DB tạm và kiểm
SA_BACKUP_DIR=D:/sa-backups npm run backup     # chọn thư mục khác
```
Chạy hằng ngày bằng Task Scheduler (một lần, PowerShell thường):
```powershell
schtasks /Create /SC DAILY /ST 02:30 /TN SmartApartmentBackup /TR "\"C:\Program Files\Git\bin\sh.exe\" E:\SmartApartment\ops\backup\backup.sh"
```
(sửa đường dẫn repo; máy phải bật và Docker chạy lúc đó. Dev không phải môi trường cần RPO, chỉ để tập.)

## 3. VPS: cài đặt một lần

Giả định `DEP-02` đặt repo tại `/srv/sa/repo` (sửa `ExecStart` trong unit nếu khác). Chạy bằng root hoặc người dùng thuộc nhóm `docker`.
```bash
cd /srv/sa/repo && git pull                              # lấy ops/backup/
sudo mkdir -p /srv/sa/backups/prod /srv/sa/backups/staging && sudo chmod 700 /srv/sa/backups
SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR=/srv/sa/backups/prod ops/backup/backup.sh         # bản đầu tiên, chạy tay
SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR=/srv/sa/backups/prod ops/backup/restore-check.sh  # diễn tập ngay
sudo cp ops/backup/systemd/sa-backup@.service ops/backup/systemd/sa-backup@.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now sa-backup@prod.timer sa-backup@staging.timer
systemctl list-timers 'sa-backup@*'                      # xem lần chạy kế tiếp
journalctl -u sa-backup@prod.service -n 30               # xem kết quả lần chạy gần nhất
```
Không dùng systemd? Cron của root: `30 19 * * * SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR=/srv/sa/backups/prod /srv/sa/repo/ops/backup/backup.sh >>/var/log/sa-backup.log 2>&1`
(19:30 UTC = 02:30 giờ Việt Nam).

**Trước mỗi lần deploy prod** (D-098, data-model §10: sao lưu trước migrate), chạy tay hoặc để workflow DEP-02 gọi:
```bash
SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR=/srv/sa/backups/prod /srv/sa/repo/ops/backup/backup.sh --label pre-deploy
```

**Giám sát RPO:** `status.sh` thoát mã 1 khi bản mới nhất quá 26 giờ; unit đã gọi nó sau mỗi lần sao lưu (lỗi hiện ở `systemctl --failed`).
Kiểm tay: `SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR=/srv/sa/backups/prod ops/backup/status.sh`.

## 4. Sao chép ra ngoài VPS (việc của người dùng)

Bản trên cùng VPS **không chống được mất VPS** (D-098 không có máy thứ hai). Mỗi tuần, người dùng kéo một bản về máy riêng
(không do script làm; chi phí/nơi lưu là quyết định của người dùng). Ví dụ từ máy cá nhân:
```bash
scp -r <user>@<vps>:/srv/sa/backups/prod/$(ssh <user>@<vps> cat /srv/sa/backups/prod/LAST_SUCCESS) ~/sa-offsite/
```
hoặc `rclone copy` lên kho đã có. Sau khi kéo về, chạy `sha256sum -c SHA256SUMS` trong thư mục đó.
Dữ liệu tổng hợp nên chưa cần mã hóa; nếu sau này có dữ liệu thật thì mã hóa (age/gpg) **trước** khi rời VPS (§8).
Kiểm dung lượng: `df -h /srv/sa/backups` (mỗi bản = dump + tar tệp; 7 bản ngày + 5 bản nhãn).

## 5. Danh sách việc diễn tập khôi phục (S13-3, trước demo)

Làm trên **staging** (hoặc prod ngoài giờ), ít nhất một lần trước demo, và sau mỗi thay đổi lớn về cách sao lưu.
- [ ] 1. Ghi giờ bắt đầu. Xác nhận có bản sao lưu < 24 giờ: `status.sh`.
- [ ] 2. `restore-check.sh` (bản mới nhất). Mong đợi `KẾT QUẢ: ĐẠT`; mọi mục 1…6 đạt.
- [ ] 3. Với một bản **cũ hơn một tuần** nếu có (chứng minh bản giữ lại dùng được): `restore-check.sh <tên thư mục>`.
- [ ] 4. Thử cố ý hỏng: sao chép một bản, đổi một byte của `db.dump`, chạy `restore-check.sh <bản sao>`: phải `KHÔNG ĐẠT` ngay ở mục 1. Xóa bản sao.
- [ ] 5. Kiểm DB tạm đã bị xóa: `docker exec <db> psql -U <user> -d postgres -Atc "select datname from pg_database"` không còn `sa_restore_check_*`.
- [ ] 6. (Một lần) khôi phục thật lên stack thử theo §6 và mở ứng dụng, đăng nhập bằng tài khoản tổng hợp, mở một ảnh đã tải.
- [ ] 7. Ghi biên bản (mẫu dưới) vào `docs/` hoặc PR của S13-3; so tổng thời gian với RTO 4 giờ (14400 giây).

**Mẫu biên bản diễn tập** (điền; `restore-check.sh` đã lưu bản thô `restore-check-<mốc>.txt` trong thư mục bản sao lưu):

| Mục | Giá trị |
|---|---|
| Ngày, người thực hiện | |
| Môi trường / project | `sa-staging` / `sa-prod` |
| Bản sao lưu dùng (tên thư mục, tuổi) | |
| Máy (VPS 2 vCPU/4 GB hay dev), phiên bản PostgreSQL | |
| sha256 `SHA256SUMS` | đạt / không |
| Số bảng, tổng số dòng khớp | `n` bảng, `m` dòng, sai `0` |
| Migration khớp (số, mới nhất) | |
| Tệp: khớp / thiếu / sai sha256 / mồ côi | |
| Thời gian: tổng, riêng `pg_restore` | `…s` / `…s` (RTO 14400 s) |
| Bước thủ công (nếu có) và thời gian ước tính để khôi phục thật | |
| Kết quả, vấn đề phát hiện, việc sửa | ĐẠT / KHÔNG ĐẠT |

## 6. Khôi phục thật (thảm họa) — dự toán RTO 4 giờ

Đặt `SA_COMPOSE_PROJECT` và `SA_BACKUP_DIR` như §3, `E=/srv/sa/<env>.env`, `C=/srv/sa/repo/ops/deploy/compose.app.yaml`.
1. **Dừng ghi:** `docker compose -p $P --env-file $E -f $C stop web api`.
2. **Chọn bản:** `ls /srv/sa/backups/prod` (mới nhất không nhãn, hoặc `*_pre-deploy` nếu lỗi do deploy). Kiểm: `restore-check.sh <bản>` (vài phút).
3. **Khôi phục:** `restore.sh <bản> --replace-live --confirm smart_apartment` (tên DB = `POSTGRES_DB`). Script từ chối nếu `api` còn chạy,
   từ chối nếu sha256 sai, xóa DB, tạo lại, `pg_restore`, thay nội dung volume `file-data` (volume đích không thuộc root thì
   tệp nhận chủ sở hữu của volume đó, để API non-root đọc được). Vai thiếu (VPS mới) được tạo `NOLOGIN`.
   Biên bản diễn tập trên máy dev: `docs/reports/restore-drill-0112.md`.
4. **Đưa lên:** `docker compose -p $P --env-file $E -f $C up -d --wait`. Dịch vụ `migrate` đặt lại mật khẩu vai theo env, thấy mọi migration
   đã áp dụng (hoặc áp dụng phần còn thiếu nếu bản sao lưu cũ hơn image), rồi `api`, `web` lên.
5. **Kiểm:** `curl -s https://<host>/api/v1/ready`; đăng nhập; mở một ảnh đã tải.
Khôi phục **vào một DB mới để xem dữ liệu** mà không đụng bản chạy: `restore.sh <bản> --into ten_db_moi`.
VPS mất hẳn: dựng VPS (DEP-02), chép bản đã kéo về (§4) vào `/srv/sa/backups/<env>`, chạy `up -d db` rồi bước 3 (cần chạy `up -d` một lần
trước để Compose tạo volume `file-data`), rồi bước 4.

## 7. Cách script kiểm tra (mục 1…6 của biên bản)

1. `sha256sum -c SHA256SUMS`: sai thì dừng ngay, không khôi phục tệp không tin cậy.
2. `pg_restore --exit-on-error` vào `sa_restore_check_<mốc>`; DB này luôn bị xóa khi kết thúc (kể cả lỗi).
3. Số dòng **từng bảng** trong schema `public` so với `table-counts.tsv`: ít hơn hoặc thiếu bảng là **không đạt**; nhiều hơn là ghi chú
   (ghi giữa lúc đếm và lúc dump; dump nhất quán theo snapshot, bản kê chụp ngay trước đó).
4. Danh sách `pgmigrations` đúng từng tên.
5. Giải nén `files.tar.gz` trong container tạm (không chạm host), băm từng tệp, so với `file_object.sha256` của hàng chưa xóa mềm. Tệp thiếu hoặc sai
   là **báo cáo và không đạt**, **không xóa hàng** (data-model §10). Tệp không có hàng (mồ côi, ví dụ tải lên giữa hai bước) chỉ đếm.
6. Tổng thời gian so với RTO.

## 8. Giới hạn đã biết và quyết định mở

- **Không mã hóa** bản sao lưu: dữ liệu tổng hợp (D-022). Khi có dữ liệu thật phải mã hóa trước khi rời VPS và bàn lại (ASK).
- **Không PITR**: tối đa mất 24 giờ dữ liệu (đúng RPO đã duyệt). Cần RPO thấp hơn thì phải bật WAL archive (thay đổi được duyệt).
- Vai `sa_backup` hiện `NOLOGIN` (apply-roles). Script dùng `pg_dump --role=sa_backup` từ phiên superuser **trong container**, nên không cần migration bật `LOGIN`
  và không có mật khẩu mới. Nếu sau này muốn kết nối từ ngoài container, cần migration riêng (chuỗi migration do làn A giữ).
- Bản kê số dòng và dump không cùng snapshot: nếu có ghi đúng khoảng giữa hai lệnh, một bảng có thể nhiều hơn bản kê (chỉ ghi chú).
- Script cần GNU `date` chỉ ở `status.sh` (Linux VPS); các script khác chạy được trên Git Bash.
