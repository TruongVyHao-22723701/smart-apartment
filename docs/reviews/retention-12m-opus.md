# Review — Retention 12 tháng: gate_scan_log và ảnh đồng hồ (Claude opus-architect, 02/12/2026)

**Scope:** `db/migrations/20261201190255_retention_gate_scan_meter_photo.sql`, `apps/api/src/modules/qr/gate-scan-retention.ts`,
`apps/api/src/files/file.service.ts` (`claim`, `retainMonths`), `apps/api/src/modules/mtr/reading.service.ts`,
`apps/api/src/platform/retention/*` (`RetentionDatabase.run`, `retention.service.ts`, README), tests
`apps/api/test/{retention/retention.test.ts, db/retention-role.test.ts, mtr/metering.test.ts}`; đối chiếu migration
`20261030150000_platform_append_only`, `20261106190000_retention_role`, `20261110110000_qr_access`, `files/retention/file-retention.ts`.
**Branch + commit SHA reviewed:** `claude/retention-gate-scan-meter-photo@ba162d0`.
**Not reviewed:** không chạy test (không có Docker); CI chưa kiểm; `docs/reports/fr-test-matrix-v0.1.md` chỉ lướt qua diff stat.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận nhanh
Không có finding High. Quyền DB và trigger đúng phạm vi; không có đường xóa `audit_log`, sổ cái, thanh toán hay log quét
còn hạn. Hai Medium là lệch yêu cầu/PII đã biết (cần người dùng quyết), còn lại là Low.

**Đã kiểm (FACT, đọc mã):**
- `sa_retention` chỉ được `DELETE` + `SELECT (id, occurred_at)` trên `gate_scan_log`; test kiểm quyền *hiệu lực* (gồm PUBLIC và
  quyền kế thừa) cho cả bảng lẫn cột, và chặn mọi quan hệ khác. `DELETE … RETURNING`/`WHERE` trên cột khác bị từ chối vì thiếu
  SELECT cột (không lộ `presented_hash`, `deny_reason`).
- Chỉ thay trigger hàng `sa_append_only_row`; `sa_append_only_truncate` vẫn còn, và `sa_retention` không có quyền TRUNCATE.
  Hàm guard là SECURITY INVOKER nên `current_user` là vai gọi lệnh; `UPDATE` luôn bị chặn, `DELETE` của mọi vai khác (kể cả
  `sa_owner`) bị chặn. Không bảng nào có FK tới `gate_scan_log` (chỉ view `v_report_qr_scan` đọc).
- Biên: trigger `occurred_local < now_local − 12 tháng`; handler `occurred_at < ((now AT TZ) − 12 tháng) AT TZ` cho cả Clock và
  `now()` cùng giao dịch → tương đương (Asia/Ho_Chi_Minh cố định +07, không DST), nên trigger không bao giờ làm hỏng lô.
  Cuối tháng (29/02 → 28/02) dùng cùng phép trừ của PostgreSQL ở cả hai phía. Test biên `0 seconds` (giữ) / `-1 microsecond`
  (xóa) trong cùng giao dịch là đúng.
- `retention_until` khi claim: `(claim_VN + n tháng − 1µs)::date + 1` = ngày đầu tiên được dọn, cùng mẫu với hạn upload 24 giờ;
  `retainMonths` truyền tham số `::int` (không nối chuỗi). Ưu tiên toán tử: `AT TIME ZONE` gắn chặt hơn `+`. Guard
  `file_object_retention_guard` cho phép khi `retention_until <= today` → nhất quán "hơn hẳn 12 tháng".
- Lô xóa: mỗi lô một giao dịch qua `RetentionDatabase.run` (kiểm `current_user = 'sa_retention'` và ngày Clock không đi trước DB);
  không `FOR UPDATE` là bắt buộc (không có quyền UPDATE). Hai lần quét song song chỉ làm vòng lặp dừng sớm, không mất an toàn.
- Ảnh đồng hồ chỉ vào `meter_reading.photo_file_id` qua `claim` (kiểm `purpose` và `isReferenced`), nên một tệp không thể vừa là
  ảnh đồng hồ vừa là chứng cứ của module khác qua đường ứng dụng. `db/seed` không tạo `photo_file_id`.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | migration 20261201190255; `gate-scan-retention.ts`; SRS FR-AUD-06, FR-QR-11; data-model §5.4 (RV-07) | Hạn 12 tháng cố định trong trigger và handler, trong khi SRS ghi "retention cấu hình ((12 tháng))" và data-model §5.4 nêu `retention_gate_scan` từ `config_value`. Lệch yêu cầu đã được ghi ở README nhưng chưa có quyết định/CR. | FACT (đọc SRS dòng 253, 292; data-model dòng 222) | Không tự sửa. Đề xuất giữ 12 tháng cố định làm **sàn** trong trigger DB (nếu trigger đọc cấu hình mà `sa_app`/BQL sửa được thì guard yếu đi), ghi lệch bằng decision/CR; cấu hình (nếu cần) chỉ được kéo dài, không rút ngắn. |
| RV-02 | Medium | README "Còn thiếu"; data-model dòng 339 | `access_pass.guest_label` (PII trực tiếp) theo data-model giữ 12 tháng cùng log QR, nhưng chưa được dọn; cần quyền mới ngoài thiết kế đã duyệt. Dữ liệu tổng hợp nên rủi ro thực tế thấp. | FACT (README, data-model); ASSUMPTION: không có dữ liệu thật (D-116) | Ghi follow-up có chủ; đề xuất cách tối thiểu: `UPDATE (guest_label)` thành NULL cho pass hết hạn > 12 tháng, có trigger guard giống `file_object` — cần người dùng duyệt quyền. |
| RV-03 | Low | `retention.test.ts` test "keeps rows the DB clock still protects…" | Hàng chèn tại `keptFrom(DB now) + 30s`, Clock = `actualNow + 60s` (lấy ở `beforeAll`). Nếu suite chạy > 30 s từ `beforeAll` tới test này, chính điều kiện Clock đã giữ hàng → test qua mà không kiểm điều kiện `now()` (lúc mạnh lúc rỗng, không flaky). | FACT (đọc test, `actualNow` lấy dòng 190) | Đọc `select now()` ngay trong test, đặt Clock = dbNow + 60s và chèn hàng tại `keptFrom(dbNow) + 30s`. |
| RV-04 | Low | migration, khối backfill `UPDATE file_object` | (a) Không lọc `f.purpose = 'meter_photo'` — an toàn qua đường ứng dụng, nhưng thiếu phòng thủ khi dữ liệu nạp tay/seed. (b) Lấy `created_at` (lúc upload) thay vì lúc claim/ghi chỉ số, có thể sớm hơn một ngày so với tệp claim mới. (c) Trái với chú thích `file-retention.ts` "không bao giờ suy hạn từ created_at/purpose/attachment (SR-06)". (d) Ảnh đã > 12 tháng sẽ bị xóa nội dung ở lần quét đầu sau deploy, không hoàn tác (chỉ còn backup). | FACT (đọc mã); ASSUMPTION: staging/prod chưa có ảnh > 12 tháng | Thêm `AND f.purpose = 'meter_photo'`; cân nhắc lấy `meter_reading.created_at`; sửa chú thích handler thành "trừ backfill một lần của migration 20261201190255". |
| RV-05 | Low | `file.service.ts` `claim` | `retainMonths` không được kiểm: 0 hoặc số âm cho hạn quá khứ → tệp vừa claim bị dọn ở lần quét kế; số lẻ làm lỗi SQL. Hiện chỉ có hằng 12. | FACT | `if (retainMonths !== undefined && !(Number.isInteger(retainMonths) && retainMonths > 0)) throw new Error(...)`. |
| RV-06 | Low | migration, `sa_gate_scan_log_guard` | Hàm trigger không ghim `search_path`. Không khai thác được hiện nay (`sa_retention` không có CREATE trên schema), chỉ là làm cứng. | FACT (apply-roles chỉ cấp USAGE) | Tùy chọn: `SET search_path = pg_catalog` trên hàm. |
| RV-07 | Low | `gate-scan-retention.ts` | Không có chỉ mục riêng trên `occurred_at`; truy vấn con `order by id limit 500` có thể quét tuần tự khi bảng lớn. Ở quy mô 2 tòa nhà không đáng kể. | FACT (chỉ có index `(building_id, occurred_at)`, `(guard_user_id, occurred_at)`) | Không cần sửa cho MVP; ghi chú nếu bảng tăng lớn. |
| RV-08 | Low | `meter_reading.photo_file_id` sau khi hết hạn | Sau 12 tháng chỉ số vẫn trỏ tới `file_object` đã đánh dấu xóa; tải ảnh trả 404. Chưa kiểm giao diện hiển thị "ảnh đã hết hạn lưu" thay cho ảnh vỡ. | ASSUMPTION (chưa đọc FE) | Kiểm FE/API hiển thị thông điệp hết hạn; không chặn merge. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | | | |
| RV-02 | | | |
| RV-03 | | | |
| RV-04 | | | |
| RV-05 | | | |
| RV-06 | | | |
| RV-07 | | | |
| RV-08 | | | |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |

## Needs the user
- **RV-01 (yêu cầu):** chấp nhận 12 tháng cố định thay cho "retention cấu hình"? Mặc định: chấp nhận, ghi decision/CR; trigger DB giữ
  12 tháng làm sàn.
- **RV-02 (PII):** cấp quyền hẹp để xóa `guest_label` sau 12 tháng? Mặc định: hoãn thành follow-up sau demo (chỉ dữ liệu tổng hợp).

## Checkpoint
Done: review mã và migration tại `ba162d0`, không chạy test. Decisions: không có. Open: RV-01, RV-02 chờ người dùng. Next: tác giả
sửa RV-03…RV-05 (nhỏ), đợi CI `checks` xanh rồi merge theo D-110/D-137 (không còn High).
