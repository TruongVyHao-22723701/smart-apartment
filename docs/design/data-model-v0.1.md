# Mô hình dữ liệu — v0.1 (TASK-007 #1)

**Trạng thái:** DRAFT (chưa Gate 3; chờ Codex review chéo) · **Ngày:** 19/10/2026
**Nguồn lược đồ:** [smart-apartment.dbml](dbml/smart-apartment.dbml) (rev.3: 74 bảng, 17 TableGroup, 144 quan hệ; parse OK bằng `@dbml/core` 11.0.0 cho tệp chính và 6 view, 30/10/2026; bản 66 bảng đã parse bằng `@dbml/core`, bản rev.1 chỉ kiểm bằng script nội bộ — parse `@dbml/core` NOT RUN). ERD xuất ảnh bằng dbdiagram.io do **người dùng** thực hiện (D-056); tài liệu này là từ điển dữ liệu và quy tắc mà DBML không biểu diễn được.
**Cơ sở:** D-053 (ADR-P03, P04, P07, P10, P12), D-054, D-056, D-022; [domain-model](../models/domain-model-v0.1.md), [SRS](../requirements/srs-v0.1.md). Nhãn: FACT · SOURCE CLAIM · ASSUMPTION · PROPOSAL · APPROVED. **Mọi lựa chọn trong tài liệu này là PROPOSAL** trừ ràng buộc nêu rõ là đã duyệt ở ADR.
**Không có** mã ứng dụng, script migration chạy được, Dockerfile hay dữ liệu thật. SQL dưới đây chỉ là **mô tả** để thiết kế migration ở bước implement.

---

## 1. Nguyên tắc thiết kế

| # | Nguyên tắc | Căn cứ |
|---|---|---|
| N1 | Một PostgreSQL 17, một database, schema logic theo module (17 nhóm trong DBML); module chỉ đọc/ghi bảng của mình, module khác đi qua service công khai (kiểm trong CI). | ADR-P01, P03 |
| N2 | Tiền là `bigint` số nguyên **đồng**, hậu tố `_vnd`; không `numeric`/`float` cho tiền; số đo có phần thập phân (diện tích, m³) lưu số nguyên nhân hệ số (`_x100`, `_x1000`). | ADR-P03, NFR-06 |
| N3 | Thời điểm `timestamptz` (UTC lưu trữ, hiển thị Asia/Ho_Chi_Minh); **ngày nghiệp vụ** (hiệu lực, chốt kỳ, hạn) là `date` theo giờ Việt Nam. | NFR-06, FR-CFG-01 |
| N4 | Mọi bảng có phạm vi tòa mang `building_id` (sao chép từ căn/thiết bị khi tạo, bất biến); Policy lọc theo cột này. Ràng buộc tổng hợp `FOREIGN KEY (unit_id, building_id) → unit(id, building_id)` (thêm `UNIQUE(id, building_id)` ở `unit`) để cột không lệch. | ADR-P04, FR-AUTH-02 |
| N5 | Bảng **chỉ-thêm** (`[APPEND-ONLY]` trong DBML): vai trò ứng dụng chỉ có `INSERT`+`SELECT`; sai thì ghi bản ghi đảo/đính chính. | ADR-P03, P10 (APPROVED) |
| N6 | Ghi nghiệp vụ + `audit_log` + `job_queue` (outbox) **cùng một giao dịch DB**; audit không đi qua hàng đợi. | ADR-P03, P07, P10 |
| N7 | Khóa chính nội bộ `bigint identity`; không lộ ra ngoài như khả năng đoán quyền: truy cập đối tượng không thuộc phạm vi trả **404** (không lộ tồn tại, FR-AUTH-03). Mã QR/thiết bị là mã ngẫu nhiên ≥ 128 bit, DB chỉ lưu SHA-256. | FR-AUTH-03, BR-741 |
| N8 | Enum trong DBML để đọc; PostgreSQL dùng `text` + `CHECK` (migration mở rộng/co lại dễ hơn `ALTER TYPE`). | ADR-P12 |
| N9 | Không xóa vật lý bản ghi nghiệp vụ (cư trú, thông báo, giao dịch…); kết thúc bằng trạng thái/ngày. Ngoại lệ có kiểm soát: dọn dẹp retention (§7). | BR-102, FR-AUD-06 |
| N10 | Dữ liệu tổng hợp mang `data_origin` ở nơi trộn thật/giả lập có thể xảy ra (chỉ số, cờ A3, tệp, IoT). | D-022, FR-SIM-03, NFR-11 |

### 1.1. Cách trình bày ERD (74 bảng quá lớn cho một hình)

| Hình | Nguồn | Dùng cho |
|---|---|---|
| ER tổng quan khái niệm (~20 thực thể, không cột) | `diagrams/er-overview.html` → `docs/diagrams/svg/er-overview.svg` (skill diagram-design) | thân báo cáo, mở đầu chương dữ liệu |
| 6 hình theo module | `dbml/views/v1…v6-*.dbml` (**sinh tự động** bằng `python scripts/dbml_split.py`, không sửa tay); người dùng nhập từng tệp vào dbdiagram.io và xuất ảnh | thân báo cáo hoặc phụ lục; bảng khác hình chỉ hiện dạng tham chiếu (xám) |
| Toàn bộ 74 bảng | `dbml/smart-apartment.dbml` (nguồn duy nhất) | phụ lục, bản in lớn/tra cứu |
| Từ điển dữ liệu | tài liệu này + `.dbml` | phụ lục |

Sửa lược đồ chỉ ở `smart-apartment.dbml`, rồi chạy lại script để sinh các hình con.

## 2. Ánh xạ thực thể domain-model → bảng

Mỗi thực thể trong glossary domain-model (38 thuật ngữ) có bảng hoặc lý do không có.

| Thực thể miền | Bảng | Ghi chú |
|---|---|---|
| Dự án, Tòa, Căn hộ | `project`, `building`, `unit` | |
| Cá nhân, Quan hệ cư trú | `person`, `residency` | hiệu lực theo ngày §4 |
| Tài khoản, Gán vai trò | `user_account`, `role`, `role_assignment` | thêm `auth_session`, `login_attempt` (NFR-01) |
| Xe, Thẻ | `vehicle`, `card` | |
| Kỳ thanh toán, Loại phí, Tham số cấu hình | `billing_period`, `fee_type`, `config_value`, `water_tier` | bậc nước dạng bảng vì nhiều dòng |
| Đồng hồ, Chỉ số nước kỳ | `meter`, `meter_reading`, `meter_replacement` | |
| Thông báo phí, Dòng phí | `fee_notice`, `fee_notice_line` | |
| Khoản phải thu | `receivable` | **số còn nợ không lưu**, tính từ `ledger_entry` |
| Giao dịch thu | `payment_txn` (+ `payment_assignment`) | |
| **Phân bổ** | *(không có bảng riêng)* → các dòng `ledger_entry` có `entry_type=allocation` cùng `txn_id` | tránh hai nguồn sự thật; PROPOSAL khác DM-B2 ở mức vật lý, vẫn giữ quan hệ 1 giao dịch – nhiều phân bổ |
| **Dư có** | *(không có bảng riêng)* → `ledger_entry` với `account=unit_credit`; số dư = tổng | như trên |
| Điều chỉnh | `adjustment` (+ `approval_request`) | |
| Ticket, Gợi ý phân loại | `ticket`, `ticket_status_history`, `ai_suggestion` | |
| Work order, Kết quả checklist | `work_order`, `checklist_result` (+ `checklist_template`, `checklist_item`) | |
| Sự cố khẩn | `incident`, `incident_log` | |
| Thiết bị chung, Kế hoạch, Công việc bảo trì | `asset` (+`asset_qr`), `maintenance_plan`, `maintenance_task` | |
| Cờ bất thường | `anomaly_flag` | |
| QR cho phép vào, Lượt quét | `access_pass`, `gate_scan_log` (+ `gate`, `move_request`) | |
| Tiện ích, Lượt đặt | `amenity`, `amenity_rule`, `amenity_booking`, `amenity_slot_load` | cấu hình tiện ích có ngày hiệu lực |
| Thông báo, Bản gửi | `announcement`, `notice_delivery` | tên `announcement` để khỏi nhầm `fee_notice` |
| Tài liệu nội quy/FAQ | `kb_document`, `kb_document_version` | |
| Nhật ký thao tác | `audit_log` | |
| *Bảng nền tảng thêm (không có thực thể miền)* | `file_object`, `attachment`, `approval_request`, `job_queue`, `idempotency_key`, `statement_import/line`, `contractor_record`, `ocr_attempt`, `ai_control_event`, `ai_usage_log`, `iot_device`, `iot_event` | cần để thực thi FR/ADR; không thêm yêu cầu |

## 3. Cấu hình có ngày hiệu lực (INV-12, FR-CFG-01/02)

- `config_value` và `water_tier` là **chỉ-thêm**: đổi giá trị = thêm dòng mới với `effective_from`. Giá trị áp dụng tại ngày D = dòng có `effective_from` lớn nhất ≤ D (theo `building_id` cụ thể, rơi về `NULL` toàn dự án).
- Chỉ mục duy nhất vật lý: `UNIQUE (param_key, COALESCE(building_id,0), effective_from)`.
- Bảng `amenity_rule`, `checklist_template`, `maintenance_plan` cùng mô hình (version theo `effective_from`).
- Khi tính phí, `fee_notice_line.basis` lưu **id của dòng cấu hình đã dùng** để tái tạo kết quả và đối chiếu SC-104/117.
- Lịch sử + audit: mỗi thêm dòng sinh `audit_log` (`config.change`) cùng giao dịch (FR-CFG-02).
- Danh sách khóa `param_key` (cấu hình, **giữ chỗ**, không phải số liệu nghiệp vụ): đơn giá quản lý, đơn giá xe theo loại, làm tròn, hạn thanh toán (ngày), phí trễ (mặc định không), ngưỡng thay đổi quan hệ nhắc rà soát, hạn xử lý ticket theo ưu tiên, hạn mở lại/tự đóng, ngưỡng và z-score A3, số kỳ tối thiểu A3, hạn/lượt/giới hạn QR mỗi căn, retention, ngưỡng khóa đăng nhập, bật/tắt bước BQT, bật/tắt tách quyền lập–duyệt.

## 4. Quan hệ cư trú hiệu lực theo ngày (INV-1…4, FR-RES-02…07, FR-AUTH-03)

| Quy tắc | Cách thể hiện |
|---|---|
| Hiệu lực tại ngày D | `status='active' AND valid_from <= D AND (valid_to IS NULL OR valid_to >= D)`; `pending` và `rejected` không cấp quyền. |
| Không xóa; đổi chủ/thuê tạo bản mới | `replaces_residency_id` liên kết bản cũ; bản cũ nhận `valid_to`, `status='ended'`. Không có DELETE (quyền DB). |
| Chồng chủ sở hữu chỉ khi ghi chú đồng sở hữu (EX-102/103) | `EXCLUDE USING gist (unit_id WITH =, daterange(valid_from, valid_to,'[]') WITH &&) WHERE (type='owner' AND co_ownership_note IS NULL AND status IN ('pending','active'))` (cần `btree_gist`). Hệ quả chấp nhận: dòng **có** ghi chú được chồng với bất kỳ chủ nào; việc bắt buộc hai bên cùng có ghi chú là kiểm tra ở service. |
| Chồng khác loại (thuê, ở cùng) được phép | không ràng buộc (BR-101). |
| Ngày kết thúc hồi tố (FR-RES-10) | cho phép `valid_to` quá khứ kèm `retro_end_reason`; **không** sửa `fee_notice` đã phát hành; hệ thống đề nghị `adjustment` (xem §5). |
| Thu hồi khi kết thúc (FR-RES-05) | giao dịch DB duy nhất: đặt `valid_to/status`, `access_pass.status='revoked'` các pass của residency, `vehicle`/`card` → `ended/expired`; ghi audit. Quyền app tắt vì Policy đọc `residency` (không cache quá phiên ngắn). |
| Nợ gắn căn (INV-4) | `receivable.unit_id`, `ledger_entry.unit_id`; không có khóa tới `person`/`residency`. |
| Thông báo theo quan hệ hiệu lực (FR-NTF-04) | `notice_delivery.residency_id` chốt lúc phát hành. |

Chỉ mục: `residency(unit_id, status, valid_from)`, `residency(person_id, status)`, `residency(building_id, status)`.

## 5. Sổ cái chỉ-thêm và bút toán đảo (INV-6, INV-7, FR-PAY-01…17)

### 5.1. Bảng và vai trò

| Bảng | Chỉ-thêm? | Vai trò |
|---|---|---|
| `payment_txn` | Có | bằng chứng tiền đã nhận (`kind`: `receipt`, `reversal`, `refund`); số tiền luôn dương, chiều theo `kind`. |
| `payment_assignment` | Có | gán giao dịch chưa định danh (`unit_id IS NULL`) vào căn (FR-PAY-04). |
| `receivable` | Có | khoản phải thu phát sinh khi phát hành thông báo (số phải thu ban đầu). |
| `ledger_entry` | Có | **nguồn duy nhất** của số còn nợ và Dư có. |
| `adjustment` | Không (quy trình) | đề nghị điều chỉnh; hiệu lực tài chính chỉ qua `ledger_entry` khi duyệt. |
| `audit_log` | Có | nhật ký thao tác. |

### 5.2. Quy ước sổ cái

- `ledger_entry.account='receivable'`: số dương = phát sinh nợ, số âm = giảm nợ. `account='unit_credit'`: số dương = tăng Dư có.
- `entry_type`: `charge` (+ khi phát hành), `allocation` (− gạch nợ từ giao dịch), `credit_in` (+ Dư có từ tiền dư), `credit_apply` (hai chân không `txn_id`: − `unit_credit` và − `receivable`), `reversal` (đối ứng, `reverses_entry_id` trỏ về dòng gốc), `adjustment`, `refund`.
- Số còn nợ của khoản = `SUM(amount_vnd)` theo `receivable_id`; công nợ căn = tổng theo `unit_id` và `account`. Cung cấp view `v_receivable_balance`, `v_unit_balance` (mô tả; tạo ở migration).
- Phân bổ nợ cũ nhất trước (FR-PAY-02) là logic service; thứ tự trong kỳ theo `fee_type.alloc_priority`. Phần dư → `credit_in`. Kỳ sau: `credit_apply`.
- Kỳ ghi sổ `period_id` = kỳ hiện tại (FR-PAY-14); kỳ gốc ở `adjustment.origin_period_id`.
- Công nợ âm sau điều chỉnh → chuyển Dư có (FR-PAY-17): **hai bước**. (1) Bút toán điều chỉnh nguồn (`adjustment`, âm) làm `receivable` âm. (2) Bút toán **tái phân loại dương** đưa `receivable` về 0 và ghi `unit_credit` bằng đúng số âm. Ví dụ: nợ 80.000 đã thu đủ (số còn nợ 0), giảm phí 20.000 ⇒ (1) `adjustment` −20.000 (receivable = −20.000); (2) `adjustment`/reclass **+20.000** trên `receivable` (về 0) và `credit_in` **+20.000** trên `unit_credit`. Không dùng cặp (−nợ, +credit) vì làm receivable thành −40.000. Đảo một tái phân loại = hai bút toán ngược dấu cùng `reverses_entry_id`.

### 5.3. Bút toán đảo

| Tình huống | Ghi |
|---|---|
| Ghi nhầm căn (FR-PAY-15, EX-405) | (1) `payment_txn kind=reversal` (`reverses_txn_id`, `reason`) + `ledger_entry` đảo từng dòng gốc (`reverses_entry_id`); (2) `payment_txn kind=receipt` mới đúng căn kèm phân bổ mới. Hai giao dịch liên kết qua `adjustment` (`kind=move_payment`). Cùng một giao dịch DB. |
| Thông báo đã có thu (FR-PAY-12) | không hủy; `adjustment kind=adjust_notice` → dòng `ledger_entry type=adjustment` ghi vào kỳ hiện tại, tham chiếu kỳ gốc. |
| Thông báo chưa có thu | `fee_notice` cũ → `replaced/cancelled`; bản mới `replaces_notice_id`; các `receivable` của bản cũ bị **đảo** bằng `ledger_entry type=reversal` (không xóa `receivable`). |
| Hoàn tiền (FR-PAY-03) | `payment_txn kind=refund` + `ledger_entry type=refund` sau `approval_request` và chứng từ. |
| Sai nhật ký (FR-AUD-07) | `audit_log` mới với `corrects_audit_id`. |

### 5.4. Trigger/ràng buộc bổ sung (mô tả)

- Trigger `BEFORE UPDATE OR DELETE` trên bảng chỉ-thêm → `RAISE EXCEPTION` (lớp phòng thủ thứ hai; lớp chính là quyền DB §7). **Ngoại lệ hẹp duy nhất (RV-07):** trên `gate_scan_log`, trigger cho phép `DELETE` khi đồng thời (a) `current_user = 'sa_retention'`, (b) `occurred_at < now() - retention_gate_scan` (cấu hình `config_value`, FR-AUD-06; 12 tháng chỉ là giữ chỗ), (c) không phải `UPDATE`. Mọi bảng khác (kể cả `audit_log`, `ledger_entry`, `payment_txn`) không có ngoại lệ; `sa_app` không được quyền đổi trigger hay vai trò. Ca test: xóa quá hạn bằng `sa_retention` được; xóa trước hạn, xóa bởi `sa_app`, xóa `audit_log`/sổ cái đều bị chặn.
- `fee_notice`/`fee_notice_line`: sau `issued`, UPDATE nội dung và DELETE dòng bị chặn (INV-6); chỉ `status` được chuyển (`issued→replaced`).
- `CHECK` liên quan: `ledger_entry.amount_vnd <> 0`; `account='receivable'` ⇒ `receivable_id NOT NULL`; `payment_txn.amount_vnd > 0`; `kind='reversal'` ⇒ `reverses_txn_id NOT NULL`; `reason` bắt buộc khi `kind<>'receipt'`.
- Đối chiếu bất biến (job kiểm tra/ca test), **có dấu theo kind/account/entry_type** (RV-06). `credit_apply` **không mang `txn_id`** vì không dùng tiền mới: nó gồm hai chân đối nhau cùng `entry_type=credit_apply` (`unit_credit` −X và `receivable` −X), nên **không** tham gia công thức tiền của giao dịch. Với giao dịch `receipt` đã định danh, chỉ tính các dòng mang `txn_id` của nó: `−SUM(allocation, account=receivable) + SUM(credit_in, account=unit_credit) = amount_vnd`. Ví dụ thu 100.000, gạch 80.000, dư 20.000: 80.000 + 20.000 = 100.000. Ví dụ bù Dư có: nợ 100.000, Dư có 30.000, thu 70.000 ⇒ `credit_apply` (−30.000 trên `unit_credit`, −30.000 trên `receivable`, không `txn_id`) và `allocation` −70.000 của giao dịch: 70.000 + 0 = 70.000 (đúng), nợ còn 100.000 − 30.000 − 70.000 = 0. Bất biến riêng cho `credit_apply`: tổng hai chân = −2X nhưng mỗi tài khoản giảm đúng X và không vượt số dư `unit_credit` trước đó. Ca riêng, không dùng một công thức chung: `receipt` chưa định danh (chưa có dòng sổ cái, tổng = 0 đến khi gán); `refund` (giảm `unit_credit`); `reversal` (tổng dòng đảo = −tổng dòng gốc).

### 5.5. Phát lại kỹ thuật tách khỏi trùng nghiệp vụ (FR-PAY-06, SC-422)

| Loại | Nhận diện | Hành vi |
|---|---|---|
| **Phát lại kỹ thuật** (retry mạng, nhấn đúp) | cùng `Idempotency-Key` (`idempotency_key.key`, và `payment_txn.idempotency_key UNIQUE`) | trả **đúng phản hồi cũ**, không tạo bản ghi, không cảnh báo. Cùng key khác nội dung → lỗi 422. |
| **Trùng nghiệp vụ** (hai lần thu giống nhau cố ý hoặc nhầm) | khác key nhưng cùng `dup_fingerprint` (căn, số tiền, tham chiếu, ngày) hoặc cùng `reference_no` | **cảnh báo + yêu cầu xác nhận**; khi xác nhận lưu `duplicate_confirmed_by`. Không chặn cứng, không unique. |

## 6. Đồng thời và chống chồng (INV-10, INV-11, NFR-05)

| Đối tượng | Cơ chế (mô tả) | Ca kiểm thử (SC) |
|---|---|---|
| **QR giảm lượt** (FR-QR-07, SC-203/421) | `UPDATE access_pass SET remaining_uses=remaining_uses-1 WHERE id=? AND status='active' AND remaining_uses>0 AND now() BETWEEN valid_from AND valid_until AND (gate_id IS NULL OR gate_id=?) RETURNING …`; **0 hàng ⇒ từ chối** (đọc lại lý do để ghi kết quả). `INSERT gate_scan_log` cùng giao dịch. `CHECK remaining_uses>=0`. Lệnh này chỉ chạy ở **quyết định cuối `admit`** của bảo vệ (bước kiểm tra trước đó không có tác dụng phụ; `deny` chỉ INSERT log `denied_by_guard`, không UPDATE `access_pass`). Chiều ra (FR-QR-08): chỉ `INSERT gate_scan_log`, không UPDATE `access_pass`. | N luồng quét song song cùng pass còn k lượt ⇒ đúng k thành công, N−k `denied_no_uses`; log đủ N dòng. Không lượt âm. |
| **Giới hạn QR hiệu lực/căn** (FR-QR-04) | giao dịch `SELECT … FROM unit WHERE id=? FOR UPDATE` rồi đếm pass hoạt động | tạo song song 2 pass khi đang 4/5 ⇒ đúng 1 thành công. |
| **Đặt tiện ích chế độ slot** (FR-AMN-04, SC-407) | `amenity_booking.slot_exclusive` (chốt lúc đặt = `rule.mode='slot'`, không đổi sau đó) + `EXCLUDE USING gist (amenity_id WITH =, blocked_range WITH &&) WHERE (slot_exclusive AND status IN ('requested','confirmed'))` — ràng buộc **không** áp cho chế độ sức chứa (sửa RV-04; tránh CHECK/EXCLUDE tham chiếu bảng khác); vi phạm ⇒ lỗi 409 "slot đã có". `blocked_range` gồm thời gian đệm tính theo `amenity_rule` hiệu lực lúc đặt. | N người đặt cùng slot ⇒ đúng 1 thành công. |
| **Đặt tiện ích chế độ sức chứa** | `INSERT … ON CONFLICT DO NOTHING` vào `amenity_slot_load`, rồi `UPDATE … SET booked=booked+n WHERE booked+n<=capacity RETURNING`; 0 hàng ⇒ hết chỗ; hủy: `booked=booked-n` cùng giao dịch trả quota. | sức chứa 10: nhiều lượt cùng khung giờ được chấp nhận đến khi đủ chỗ (ví dụ 1+1+… ≤ 10), đặt song song 6+5 ⇒ một bị từ chối (FR-AMN-07); chế độ slot vẫn chặn chồng. |
| **Quota/tuần** | đếm trong giao dịch có khóa hàng `residency` (hoặc `unit`) | đặt song song vượt quota ⇒ từ chối. |
| **Ghi thu** | một giao dịch DB: insert `payment_txn`, `ledger_entry`, `audit_log`, `job_queue`. Khóa tư vấn theo `unit_id` (`pg_advisory_xact_lock`) để hai thu đồng thời cùng căn phân bổ tuần tự. **Đây là khóa tiền chung của căn**: mọi đường ghi tiền theo căn (ghi thu, gán giao dịch chưa định danh, duyệt điều chỉnh/đảo, duyệt đính chính chỉ số sinh chênh lệch, phát hành thông báo của căn) đều lấy khóa này **trước** khi đọc số đã ghi và tính chênh. Thứ tự khóa thống nhất để tránh deadlock: (1) khóa lô/kỳ nếu có → (2) khóa căn theo `unit_id` tăng dần → (3) khóa đồng hồ theo `meter_id` tăng dần (REV1-03). Ca kiểm: hai đính chính của hai đồng hồ cùng căn/kỳ duyệt đồng thời ⇒ tổng tiền cuối bằng tiền tính trên tổng lượng cuối (ví dụ 11 m³ ⇒ 120.000, không phải 110.000). | kill tiến trình giữa chừng ⇒ đủ hoặc không có gì (NFR-05). |
| **Phát hành kỳ** (PROPOSAL rev.3, SEQ-F1) | job **cha** (`dedupe_key=fee.generate:{batch}:{version}`, khóa lô `(period, building)`) chỉ chia việc, tạo job **con** theo chunk ~50 căn (`unit_id` tăng dần, `dedupe_key=…:{chunk}`, `parent_job_id`); con lấy khóa lô shared rồi khóa từng căn; hủy lô/đóng kỳ lấy khóa lô exclusive; `fee_batch.issue_state` (`not_started/issuing/issued/partially_failed`) đặt `issued` chỉ khi mọi con `done`; `UNIQUE(unit_id, period_id)` một phần + `receivable.notice_line_id UNIQUE` chống tạo trùng | chạy hai lần ⇒ không nhân đôi; kill worker giữa chunk ⇒ lease hết, chunk chạy lại; `GET /jobs/{cha}` chỉ `done` khi mọi con `done`. |
| **Idempotency outbox** | `job_queue.dedupe_key UNIQUE` chứa slot/kỳ (`cron:<kind>:<slot>`, `fee.generate:{batch}:{version}[:{chunk}]`; SEQ-F5); dòng `done` không bị dọn trước hạn khử trùng; `failed` = lỗi nghiệp vụ không thử lại, `dead` = hết `max_attempts` (SEQ-F4); consumer idempotent; claim `FOR UPDATE SKIP LOCKED`; reaper dùng `ix_job_reaper (locked_until) WHERE status='running'` | lấy một job hai worker ⇒ chỉ một xử lý; chạy lại không gửi trùng (`notice_delivery UNIQUE(announcement_id, residency_id, channel)`). |
| **Chỉ số nước** | `UNIQUE(meter_id, period_id) WHERE reading_kind='period_close'` (một điểm chốt mỗi kỳ) và `UNIQUE(meter_id, measured_on)`; bản bổ sung giữa kỳ (`reading_kind='mid_period'`, FR-MTR-08) được phép; chuỗi `prev_reading_id` nối theo `measured_on`, tiêu thụ mỗi đoạn tính giữa hai bản liền kề (không cộng lặp vào tổng kỳ); chặn số giảm bằng `CHECK`/service (trừ `meter_replacement` đã duyệt) | nhập song song hai lần cùng điểm chốt ⇒ một; bản giữa kỳ + bản chốt cùng kỳ ⇒ cả hai được lưu. |

Mức cô lập mặc định `READ COMMITTED`; các điểm cần mạnh hơn dùng ràng buộc khai báo/UPDATE có điều kiện thay vì `SERIALIZABLE` (PROPOSAL, tránh thử lại phức tạp).

## 7. Vai trò DB và quyền (ADR-P03 APPROVED; chi tiết PROPOSAL)

| Vai trò DB | Dùng bởi | Quyền |
|---|---|---|
| `sa_owner` | chạy migration (CI/deploy), sở hữu đối tượng | DDL; **không** dùng khi chạy ứng dụng |
| `sa_app` | tiến trình web và worker | `SELECT, INSERT, UPDATE` bảng thường; **chỉ `SELECT, INSERT`** (không UPDATE/DELETE) trên: `audit_log`, `ledger_entry`, `payment_txn`, `payment_assignment`, `receivable`, `login_attempt`, `ticket_status_history`, `incident_log`, `gate_scan_log`, `config_value`, `water_tier`, `amenity_rule`, `ai_control_event`, `ai_usage_log`, `iot_event`, `incident_responder`; không `DELETE` ở bất kỳ bảng nghiệp vụ nào (trừ dọn dẹp `auth_session`, `idempotency_key`, `job_queue` đã xong); không quyền DDL, không `TRUNCATE` |
| `sa_retention` | job retention (kết nối riêng, lịch cố định) | `DELETE` duy nhất trên `gate_scan_log` (quá 12 tháng) và `UPDATE file_object.deleted_at`; **không** đụng `audit_log`/sổ cái (FR-AUD-06) |
| `sa_report` | báo cáo/xuất (nếu tách) | `SELECT` trên view báo cáo; không PII thừa |
| `sa_backup` | `pg_dump` | `SELECT` toàn bộ |

Ghi chú: DBML **không** biểu diễn GRANT; migration `GRANT/REVOKE` + test "sa_app UPDATE `ledger_entry` bị từ chối" là cổng chấp nhận (ADR-P03 giao TASK-007). Khi `sa_app` là chủ sở hữu bảng thì quyền bị bỏ qua, vì vậy **bảng thuộc `sa_owner`**.

## 8. Chỉ mục và hiệu năng (NFR-08, PROPOSAL)

- Mọi khóa ngoại thường dùng để lọc có chỉ mục; chỉ mục đã khai báo trong DBML (`indexes`).
- Chỉ mục một phần (DBML ghi trong `note`): `fee_notice(unit_id, period_id) WHERE status IN (draft,pending_review,pending_bqt,issued)`; `access_pass(unit_id) WHERE status='active'`; `residency(unit_id) WHERE status='active'`; `job_queue(run_at) WHERE status='queued'`.
- `kb_document_version.body_tsv` chỉ mục GIN (FTS cấu hình `simple` + bỏ dấu; PROPOSAL, chưa đo chất lượng truy xuất tiếng Việt).
- Phát hành 1 kỳ cho toàn bộ căn ≤ ngưỡng cấu hình (NFR-08): tính theo lô theo tòa trong một job, chèn nhiều dòng; số liệu thực đo ở TASK-011 (UNKNOWN).
- Phân vùng bảng: **chưa dùng** (dữ liệu demo nhỏ); điểm mở rộng cho `gate_scan_log`, `audit_log` theo tháng.

## 9. Phân loại PII theo cột (NFR-04, FR-AUTH-06, SC-413)

Nhãn trong DBML: `PII:direct` (nhận diện trực tiếp), `PII:indirect` (nhận diện gián tiếp/kết hợp), `PII:image`, `PII:free-text` (văn bản tự do có thể chứa PII), `SECRET`.

| Bảng.cột | Lớp | Hiển thị cho (đề xuất) | Ghi chú |
|---|---|---|---|
| `person.full_name`, `phone`, `email` | direct | chủ thể; Hành chính/CSKH; Trưởng/phó BQL; Kế toán/Thủ quỹ chỉ tên và căn khi cần; **BQT, Bảo vệ, Kỹ thuật: không** (trừ phạm vi đã duyệt) | xuất báo cáo loại bỏ |
| `vehicle.plate_no` | direct | Hành chính, BQL; **Bảo vệ tra cứu** chỉ biển số + căn (FR-RES-15, FR-AUTH-06) | không công nợ |
| `access_pass.guest_label`; `payer_name` (`payment_txn`); `statement_line.description` | direct | người tạo; BQL/Bảo vệ theo luồng; Kế toán | retention 12 tháng với log QR |
| `user_account.login_id`, `auth_session.ip_hash`, `login_attempt.*_hash` | indirect | Quản trị HT | chỉ băm; không IP thô |
| `ticket.description`, `incident_log.step_text`, `announcement.body`, `amenity_booking` (liên kết người) | free-text / indirect | theo quyền xem đối tượng | không đưa vào log ứng dụng; không gửi ra AI ngoài (D-022) |
| `file_object` (ảnh đồng hồ, ảnh ticket, chứng cứ) | image | theo quyền đối tượng | không gửi ra ngoài; retention |
| `user_account.password_hash` | SECRET | không bao giờ hiển thị/log | |
| `audit_log.before_data/after_data` | — | Trưởng/phó BQL, Quản trị HT, BQT tổng hợp | **không chứa giá trị PII**: trường PII ghi `{"changed":true}`; vì nhật ký chỉ-thêm không xóa được, quyết định này tránh vĩnh viễn hóa PII (SR-06 còn mở) |
| `job_queue.payload` | — | — | chỉ id, không PII |

Quy tắc: không PII thật trong repo/dữ liệu demo (NFR-04, D-022); log ứng dụng không chứa PII (ADR-P10).

## 10. Bảo toàn, khôi phục và nhập bù

| Chủ đề | Thiết kế | Căn cứ |
|---|---|---|
| Sao lưu | `pg_dump` hằng ngày + trước mỗi migrate + sao lưu thư mục tệp (`file_object.storage_key`); khôi phục vào DB tạm để kiểm tra khớp. **RPO 24h/RTO 4h chỉ là mục tiêu ứng viên, chưa duyệt.** | NFR-12, ADR-P09 |
| Khôi phục tệp ↔ DB | `file_object.sha256` cho phép kiểm tệp sau khôi phục; tệp thiếu → báo cáo không tự xóa dòng | NFR-12 |
| Nhập bù (NFR-13) | cột `is_backfill` + `occurred_at/actual_at` (thực tế) khác `recorded_at` ở `gate_scan_log`, `incident_log`, `payment_txn`, `meter_reading`; không ghi đè bản ghi thật | FR-QR-10, FR-EMG-03 |
| Dữ liệu mẫu | khôi phục trạng thái đầu kịch bản bằng seed tổng hợp; không bao gồm trong thiết kế này | NFR-07 |
| Migration | mở rộng/co lại; bản mã cũ chạy được trên DB đã migrate; sao lưu trước migrate | ADR-P12 |

## 11. Ma trận FR/NFR → bảng (146 FR + 13 NFR)

| Nhóm | FR phủ | Bảng chính | Ghi chú / FR không cần thiết kế dữ liệu riêng |
|---|---|---|---|
| RES (Đ1) | FR-RES-01…16 | `project, building, unit, residency, person, vehicle, card` | FR-RES-08 → `job_queue`+`config_value`; FR-RES-09 → `residency.tenancy_registration_note`; FR-RES-15 chỉ là quy tắc Policy/cột hiển thị (không bảng); FR-RES-16 → `payment_payer_link` (liên kết đã xác minh) + `residency` hết hiệu lực, đọc giới hạn bằng Policy (§15 D-070) |
| AUTH (Đ1) | FR-AUTH-01…07 | `user_account, role, role_assignment, approval_request, auth_session` | FR-AUTH-02/03/05/06 chủ yếu là Policy (security-design); dữ liệu cần: `role_assignment`, `residency`, `building_id` |
| CFG (Đ1) | FR-CFG-01…02 | `config_value, water_tier, audit_log` | |
| FEE (Đ1) | FR-FEE-01…11 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | FR-FEE-11 là nhãn giao diện (không cột) |
| MTR (Đ1) | FR-MTR-01…09 | `meter, meter_reading, meter_replacement, billing_period, file_object` | FR-MTR-08 → `meter_reading.reading_kind='mid_period'` + `measured_on`; công thức chia phí: DM-03; FR-MTR-09 → `meter_reading_correction`, `fee_notice_line.source_correction_id/consumption_from/to` (§15 D-063/068) |
| PAY (Đ1) | FR-PAY-01…18 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | FR-PAY-09 → `job_queue`; FR-PAY-10 → view báo cáo; FR-PAY-16 → `announcement`; FR-PAY-18 → `billing_period.financial_closed_at/by`, `reconciliation_file_id`, `approval_request` |
| TKT (Đ1) | FR-TKT-01…10 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | FR-TKT-09 là quy tắc (không tạo khoản thu tự động); FR-TKT-10 → view báo cáo |
| EMG (Đ1) | FR-EMG-01…05 | `incident, incident_log` | FR-EMG-04: số điện thoại trực lưu `config_value`; FR-EMG-05 → `incident` (hạ mức: trường đề nghị/quyết định), `incident_log`, `ticket.incident_id`, `approval_request` |
| MNT (Đ1) | FR-MNT-01…09 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | FR-MNT-07 → view/job |
| QR (Đ2) | FR-QR-01…12 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | FR-QR-12 là nội dung luận văn (R), không bảng |
| NTF (Đ1) | FR-NTF-01…08 | `announcement, notice_delivery, attachment, job_queue` | |
| AMN (Đ1) | FR-AMN-01…09 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | FR-AMN-09 là quy tắc (không cột điều khiển thiết bị) |
| AUD (Đ1) | FR-AUD-01…07 | `audit_log, file_object.retention_until, job_queue` | FR-AUD-03/04/05 → view báo cáo + vai trò `sa_report` |
| AI (Đ3) | FR-AI-01…16 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng); FR-AI-14 → `anomaly_flag.unit_id NULL`; FR-AI-16 → `ai_control_event` (+ `audit_log`; cờ AI trong `config_value`) |
| OCR (Đ4) | FR-OCR-01…03 | `ocr_attempt, meter_reading.source` | FR-OCR-03 là điều kiện bật (R) |
| SIM (Đ5) | FR-SIM-01…04 | `iot_device, iot_event` | |

NFR: NFR-01 `user_account, auth_session, login_attempt` · NFR-02 Policy (không bảng) · NFR-03 (không bảng) · NFR-04 §9 · NFR-05 §5, §6 · NFR-06 N2/N3 · NFR-07 §10 · NFR-08 §8 · NFR-09 §3 · NFR-10 (test) · NFR-11 `ai_suggestion, ai_usage_log, data_origin` · NFR-12 §10 · NFR-13 §10 (`is_backfill`).

Kiểm tra máy: danh sách FR trong cột "FR phủ" mở rộng đủ **146** mã FR của SRS rev.1 (kiểm máy 30/10/2026: 146 mã SRS, 0 mã thiếu; bản trước chỉ liệt kê 141, thiếu FR-RES-16, FR-MTR-09, FR-PAY-18, FR-EMG-05, FR-AI-16 — đã bổ sung ở rev.3).

## 12. Lựa chọn kỹ thuật (PROPOSAL, chốt ở Gate 3)

### 12.1. ORM/truy vấn và công cụ migration

Ràng buộc bắt buộc (options §11.2, ADR-P02): migration có phiên bản trên PG 17; thoát được sang SQL thô cho `EXCLUDE`, unique một phần, `CHECK`, trigger, `GRANT`; ranh giới giao dịch tường minh, audit cùng giao dịch; ORM không quyết định quyền; test trên PostgreSQL thật.

| Tiêu chí | Prisma | Drizzle | TypeORM | Truy vấn có kiểu + migration SQL (Kysely/node-pg-migrate hoặc tương đương) |
|---|---|---|---|---|
| EXCLUDE / trigger / GRANT | không khai báo được trong schema; viết SQL thô trong migration (SOURCE CLAIM từ options; tìm web không xác nhận, chưa kiểm docs hiện hành) | trang ràng buộc không có EXCLUDE (SOURCE CLAIM, options) | UNKNOWN | **viết thẳng SQL** — không có khoảng cách khai báo/thực tế |
| An toàn kiểu | mạnh (sinh client) | mạnh | trung bình | cần sinh kiểu từ DB hoặc viết tay (chưa kiểm công cụ cụ thể) |
| Giao dịch tường minh, audit cùng giao dịch | được | được | được | được (kiểm soát hoàn toàn) |
| Đường cong học cho 2 người | thấp | trung bình | trung bình | trung bình–cao (nhiều SQL thủ công) |
| Rủi ro lệch schema (drift) khi thêm SQL thô | **có** (schema khai báo không biết EXCLUDE) | có | có | thấp (SQL là nguồn) |

**Khuyến nghị (PROPOSAL, bằng chứng mỏng):** migration **SQL-first** (tệp `.sql` có phiên bản, đúng ràng buộc "migration tạo được EXCLUDE + test vi phạm") + một lớp truy vấn có kiểu mỏng; ORM đầy đủ chỉ nếu PoC chứng minh không drift. Lý do: hơn nửa bất biến (EXCLUDE, GRANT, trigger, partial index) vốn phải là SQL thô, nên nguồn sự thật vật lý là SQL. **Cổng chấp nhận trước khi chọn:** PoC trên PG 17 thật: (1) migration tạo EXCLUDE chồng slot + EXCLUDE cư trú + GRANT; (2) test vi phạm ràng buộc; (3) kiểm sa_app bị từ chối UPDATE sổ cái. Chưa chạy PoC nào ⇒ **UNKNOWN** về tương thích cụ thể từng công cụ; không chốt tên gói ở đây.

### 12.2. Khác

- Kiểu khóa: `bigint identity` thay `uuid` (ít chỉ mục lớn, dễ gỡ lỗi; chống đoán bằng 404 + quyền, mã QR tách riêng). Phương án: UUIDv7 (PostgreSQL 17 chưa có hàm gốc — ASSUMPTION, chưa kiểm).
- `text`+`CHECK` thay enum PG (N8).
- Số tiền: `bigint` không `numeric` (đã duyệt tiền số nguyên đồng).

## 13. Điểm mở rộng và mục chưa duyệt (không đưa vào thiết kế như yêu cầu)

| Chủ đề | Xử lý trong lược đồ |
|---|---|
| MFA/TOTP (chưa duyệt) | chưa có cột; điểm mở rộng: bảng `user_mfa_factor(user_id, type, secret_encrypted, enabled_at)` thêm bằng migration; `auth_session` có thể thêm `mfa_verified_at`. Không mô hình hóa ở v0.1. |
| LLM provider/ngân sách, Payload Approval Policy | `ai_control_event.control_key` có giá trị `provider`, `monthly_budget` **chỉ là chỗ chừa**; không có bảng payload/chính sách |
| FR Kill Switch | `ai_control_event` là cơ chế lưu theo ADR-P15; chưa có FR ⇒ change request (Open Question DM-04) |
| Web Push (chưa duyệt) | không có `push_subscription`; thông báo trong ứng dụng + kênh mô phỏng (`notice_delivery.channel`) |
| Khóa QR theo số lần sai (RV-02) | không có cột đếm lần sai; nếu duyệt thì thêm vào `gate_scan_log`/`access_pass` |
| RPO/RTO | chỉ mục tiêu ứng viên (§10) |
| Chuỗi băm audit (F-05) | không làm; thêm cột `prev_hash` sau nếu cần |
| Redis/Kafka/K8s/MQTT/Python ML Worker | không đưa vào |

## 14. Open Questions (kèm mặc định; không tự trả lời)

| ID | Câu hỏi | Mặc định đang dùng |
|---|---|---|
| DM-01 | `building_id` của `access_pass` cổng dùng chung nhiều tòa? | Mỗi cổng thuộc một tòa; cổng chung = hai bản ghi hoặc `gate.building_id NULL` (cần xác nhận) |
| DM-02 | Retention xóa dữ liệu cá nhân theo luật (SR-06) vs nhật ký chỉ-thêm | audit không chứa giá trị PII; PII chỉ ở `person` (có thể ẩn danh hóa bằng thao tác riêng, chưa thiết kế) |
| DM-03 | FR-MTR-08 chuyển nhà giữa kỳ: kỳ chia hai đoạn tính phí thế nào (theo ngày?) | Lưu được hai bản đo cùng kỳ (`mid_period` + `period_close`); công thức chia phí chốt ở api-contract/slice |
| DM-04 | FR cho quyền/audit Kill Switch (change request SRS) | Thiết kế `ai_control_event` theo ADR-P15/D-050; vẫn chờ CR |
| DM-05 | Cho phép sửa trực tiếp `residency` ở trạng thái `pending` (trước duyệt)? | Cho phép sửa khi `pending`; mọi thay đổi ghi audit |
| DM-06 | Cổng sổ giấy nhập bù: ai nhập và duyệt? | Bảo vệ nhập; BQL xem báo cáo nhập bù |
| DM-07 | Làm tròn tiền theo dòng hay theo tổng (BR-306 chỉ nói "làm tròn đồng") | Làm tròn từng dòng, tổng = tổng dòng (không lệch đồng) |

## 15. Sửa đổi rev.1 — áp dụng CR-001 (19/10/2026, D-061…D-077; không phải Gate 3)

| Quyết định | Thay đổi lược đồ / quy tắc | Finding |
|---|---|---|
| D-062, D-067 cấu hình | Thêm `config_key` (nhóm `money`/`deadline`/`resident_rights`/`technical`/`unclassified`; `unclassified` xử lý như cần duyệt) và `config_change_request` (vòng đời đề nghị, căn cứ `basis_type` + `basis_file_id`). `config_value`/`water_tier` chỉ nhận dòng **sau duyệt cuối** (`change_request_id`); bộ bậc nước đang chờ duyệt lưu ở `water_tier_draft` gắn request (bất biến sau khi trình), duyệt cuối chép **nguyên bộ** sang `water_tier` trong một giao dịch (REV1-02); §3 "giá trị tại ngày D" chỉ đọc các dòng này. Chặn hồi tố: `effective_from` ≥ ngày duyệt. `water_tier.norm_basis` = `per_meter` (D-076 R-2). | AF-002 |
| D-063, D-068, D-077 đính chính | Thêm `meter_reading_correction` (chỉ-thêm trừ trạng thái duyệt; một bản chờ mỗi điểm đọc). Giá trị hiệu lực của điểm đọc = đính chính đã duyệt mới nhất; chuỗi `prev_reading` dùng giá trị hiệu lực. `fee_notice_line` thêm `source_correction_id`, `consumption_from/to`, `tariff_change_request_id`; UNIQUE một phần `(source_correction_id, adjust_origin_period_id, fee_type_id)` chống ghi trùng. Chênh lệch = tiền đúng − tổng tiền phải thu đã ghi cho (kỳ gốc, phí nước, căn), tính dưới **khóa chung theo căn** (xem §6, thứ tự khóa); khóa riêng theo `meter_id` không đủ khi một căn có nhiều đồng hồ trong kỳ (REV1-03). Công thức: CR-001 §5. | AF-001 |
| D-064, D-069, D-076 kỳ | `billing_period` thêm `period_start`, `kind` (`regular`/`first`/`transition`/`irregular`), `financial_closed_at/by`, `reconciliation_file_id`; khóa chỉ số duyệt qua `approval_request` (`reading_lock`). "Kỳ hiện tại" để ghi điều chỉnh = kỳ chưa đóng sổ sớm nhất. Một ngày chốt cho dự án; `cutoff_date` thuộc tháng của `code`; kỳ liên tiếp không chồng/không hở. `reading_window_days` là khóa cấu hình (giữ chỗ ±3). | AF-005 |
| D-075 duyệt lô | Thêm `fee_batch` (kỳ × tòa, `version`, `content_hash`); `fee_notice.batch_id`; `approval_request.round` vào khóa duy nhất ⇒ trình lại được. | AF-007, AF-008 |
| D-061, D-066 sự cố | `incident.status` dùng enum `incident_status`; thêm `opened_by`, `recovery_confirmer_id`, `requires_external_clearance`, `clearance_file_id`, trường đề nghị hạ mức; bảng `incident_responder` (lý do bắt buộc khi người mở phân công lúc BQL vắng); `ticket.incident_id`; `incident_log.evidence_file_id`. | AF-004 |
| D-070, D-077 người nộp | Thêm `payment_payer_link` (KT/TQ đề nghị kèm chứng từ, BQL xác minh). **Khác CR-001:** không thêm cột `payment_txn.payer_person_id` vì `payment_txn` chỉ-thêm, không UPDATE được khi xác minh sau; liên kết đã duyệt là nguồn cho FR-RES-16. | AF-029 |
| D-077 danh mục | `asset.ended_on`, `meter.ended_on`, `gate.active/ended_on`: ngừng hiệu lực thay vì xóa; giá trị đề nghị lưu ở `master_data_change`, duyệt qua `approval_request` (`asset_change`, `meter_change`, `gate_change`). | AF-021 |

Vai trò DB (§7): thêm `incident_responder` vào danh sách chỉ `SELECT, INSERT` của `sa_app`; `config_value`, `water_tier` giữ chỉ-thêm. Các finding audit **không** thuộc CR-001 (AF-003, AF-006 phần chuỗi thu hồi, AF-009…AF-014, AF-016, AF-017, P3) vẫn mở.

## 15A. Sửa đổi rev.3 — đồng bộ sequence (30/10/2026; PROPOSAL, không phải Gate 3, SQ-2)

| Id | Thay đổi | Vị trí |
|---|---|---|
| SEQ-F1 | §6 "Phát hành kỳ" và "Idempotency outbox" viết lại theo job cha/con theo chunk ~50 căn | §6 |
| SEQ-F2 | Enum mới `batch_issue_state`; `fee_batch.issue_state`, `fee_batch.issue_job_id` (`notice_status` giữ nguyên là trạng thái duyệt). Bộ đếm tiến độ không lưu ở lô: cộng dồn từ `job_queue.result` của job con | DBML |
| SEQ-F3 | `job_queue` thêm `parent_job_id`, `updated_at`, `finished_at`, `result jsonb` (không PII), chỉ mục `ix_job_reaper (locked_until) WHERE status='running'`, `(parent_job_id, status)` | DBML |
| SEQ-F4 | Ghi chú `job_status`: `failed` = lỗi nghiệp vụ không thử lại; `dead` = hết lần thử | DBML |
| SEQ-F5 | Quy ước `dedupe_key` chứa slot/kỳ; không dọn `done` trước hạn khử trùng (thời hạn là cấu hình retention) | DBML, §6 |
| SEQ-F6 | Xác nhận, không thêm cột: `move_payment` nối qua `ledger_entry.adjustment_id` + `approval_request` | DBML (ghi chú `adjustment`) |
| SEQ-OPEN | `notice_delivery` đã có `status/attempts/last_error`; thêm ghi chú `max_delivery_attempts` là khóa cấu hình kỹ thuật (`config_key`, mặc định 5, chưa duyệt) | DBML |
| Đếm FR | §11 bổ sung 5 FR còn thiếu (FR-RES-16, FR-MTR-09, FR-PAY-18, FR-EMG-05, FR-AI-16): 141 → 146 | §11 |

Số bảng giữ 74 (không thêm bảng); quan hệ 142 → 144 (`job_queue.parent_job_id`, `fee_batch.issue_job_id`). Còn mở: `receivable_id` đích bút toán đính chính, chụp người nhận lúc publish, fencing `locked_by` (DEFER sang lát 4/5).

## 16. Checkpoint

- *Đã xong:* lược đồ DBML 66 bảng/17 nhóm (parse OK), từ điển và quy tắc: hiệu lực cư trú, cấu hình, sổ cái chỉ-thêm + bút toán đảo, tách phát lại kỹ thuật/trùng nghiệp vụ (FR-PAY-06), đồng thời QR/tiện ích/ghi thu/outbox, vai trò DB, PII theo cột, chỉ mục, sao lưu/nhập bù, ma trận FR→bảng, lựa chọn ORM/migration (PROPOSAL, UNKNOWN nêu rõ).
- *Quyết định:* không có APPROVED mới; tất cả là PROPOSAL. Khác DM-B2 ở mức vật lý: Phân bổ và Dư có gộp vào `ledger_entry` (ghi tại §2).
- *Chưa làm:* ERD ảnh (người dùng xuất từ dbdiagram.io); PoC migration/EXCLUDE; kiểm máy FR ↔ bảng đã tự động ở mức mã FR, chưa đối chiếu từng AC.
- *Câu hỏi mở:* §14 (DM-01…07).
- *Sau review Codex (PR #6):* sửa RV-03…RV-07 (bút toán Dư có hai bước, bất biến có dấu, ngoại lệ retention, EXCLUDE theo `slot_exclusive`, chỉ số giữa kỳ); chờ Codex re-check.
- *Bước tiếp:* Codex re-check, rồi #3 khi người dùng cho tiếp.
- *rev.1 (19/10/2026):* áp dụng CR-001 — 73 bảng, 141 quan hệ (§15); views sinh lại bằng `dbml_split.py`; parse `@dbml/core` NOT RUN.
- *rev.2 (30/10/2026, review Codex `codex-task-007-rev1`):* REV1-01 bao kín hai Note DBML, sinh lại view, parse thật 7 tệp OK; REV1-02 thêm `water_tier_draft` (bộ bậc dự thảo thuộc đề nghị, chép nguyên bộ khi duyệt cuối); REV1-03 khóa tiền chung theo căn và thứ tự khóa lô/kỳ → căn → đồng hồ. 74 bảng, 142 quan hệ. Chưa có PoC SQL.
- *rev.3 (30/10/2026, SQ-2):* xem §15A; 74 bảng, 144 quan hệ; parse `@dbml/core` 11.0.0 OK 7 tệp.
