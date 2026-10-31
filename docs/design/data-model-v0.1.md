# Mô hình dữ liệu — v0.1 (TASK-007 #1)

**Trạng thái:** DRAFT (chưa Gate 3; chờ Codex review chéo) · **Ngày:** 19/10/2026
**Nguồn lược đồ:** [smart-apartment.dbml](dbml/smart-apartment.dbml) (rev.4: 75 bảng, 17 TableGroup, 147 quan hệ, parse OK 7 tệp 30/10/2026; rev.3: 74 bảng, 144 quan hệ; parse OK bằng `@dbml/core` 11.0.0 cho tệp chính và 6 view, 30/10/2026; bản 66 bảng đã parse bằng `@dbml/core`, bản rev.1 chỉ kiểm bằng script nội bộ — parse `@dbml/core` NOT RUN). ERD xuất ảnh bằng dbdiagram.io do **người dùng** thực hiện (D-056); tài liệu này là từ điển dữ liệu và quy tắc mà DBML không biểu diễn được.
**Cơ sở:** D-053 (ADR-P03, P04, P07, P10, P12), D-054, D-056, D-022; [domain-model](../models/domain-model-v0.1.md), [SRS](../requirements/srs-v0.1.md). Nhãn: FACT · SOURCE CLAIM · ASSUMPTION · PROPOSAL · APPROVED. **Mọi lựa chọn trong tài liệu này là PROPOSAL** trừ ràng buộc nêu rõ là đã duyệt ở ADR.
**CR-003 (áp dụng 31/10/2026, phần A + B5, D-102/D-103):** DBML thêm ràng buộc đã chạy ở migration L0A: `role_assignment.valid_to` bao gồm + CHECK, `file_object` FK/CHECK/chỉ mục, trigger và CHECK của `approval_request`, `user_account`/`job_queue` (ghi chú), 3 Ref `building_id`; `job_queue.requested_by` + Ref `user_account` (B5; code vẫn đọc từ `payload` đến PR migration riêng). Tổng 4 Ref thêm: 147 → 151 quan hệ (đếm tay; parse `@dbml/core` NOT RUN).
**CR-004 (áp dụng 31/10/2026, D-107):** `user_account` thêm `must_change_password boolean NOT NULL DEFAULT false` (buộc đổi mật khẩu sau khi Quản trị HT đặt lại hoặc tạo tài khoản); migration ở PR code làn A. Mật khẩu tạm là SECRET (§9).

**Không có** mã ứng dụng, script migration chạy được, Dockerfile hay dữ liệu thật. SQL dưới đây chỉ là **mô tả** để thiết kế migration ở bước implement.

---

## 1. Nguyên tắc thiết kế

| # | Nguyên tắc | Căn cứ |
|---|---|---|
| N1 | Một PostgreSQL 17, một database, schema logic theo module (17 nhóm trong DBML); module chỉ đọc/ghi bảng của mình, module khác đi qua service công khai (kiểm trong CI; mẫu giao dịch xuyên module: §6A). | ADR-P01, P03 |
| N2 | Tiền là `bigint` số nguyên **đồng**, hậu tố `_vnd`; không `numeric`/`float` cho tiền; số đo có phần thập phân (diện tích, m³) lưu số nguyên nhân hệ số (`_x100`, `_x1000`). | ADR-P03, NFR-06 |
| N3 | Thời điểm `timestamptz` (UTC lưu trữ, hiển thị Asia/Ho_Chi_Minh); **ngày nghiệp vụ** (hiệu lực, chốt kỳ, hạn) là `date` theo giờ Việt Nam. | NFR-06, FR-CFG-01 |
| N4 | Mọi bảng có phạm vi tòa mang `building_id` (sao chép từ căn/thiết bị khi tạo, bất biến); Policy lọc theo cột này. Ràng buộc tổng hợp `FOREIGN KEY (unit_id, building_id) → unit(id, building_id)` (thêm `UNIQUE(id, building_id)` ở `unit`) để cột không lệch. **Rev.4 (AF-013):** bảng con không mang cột lấy phạm vi qua bảng cha (§4A); `NULL` = cấp dự án, chỉ vai trò `global`. | ADR-P04, FR-AUTH-02 |
| N5 | Bảng **chỉ-thêm** (`[APPEND-ONLY]` trong DBML): vai trò ứng dụng chỉ có `INSERT`+`SELECT`; sai thì ghi bản ghi đảo/đính chính. | ADR-P03, P10 (APPROVED) |
| N6 | Ghi nghiệp vụ + `audit_log` + `job_queue` (outbox) **cùng một giao dịch DB**; audit không đi qua hàng đợi. | ADR-P03, P07, P10 |
| N7 | Khóa chính nội bộ `bigint identity`; không lộ ra ngoài như khả năng đoán quyền: truy cập đối tượng không thuộc phạm vi trả **404** (không lộ tồn tại, FR-AUTH-03). Mã QR/thiết bị là mã ngẫu nhiên ≥ 128 bit, DB chỉ lưu SHA-256. | FR-AUTH-03, BR-741 |
| N8 | Enum trong DBML để đọc; PostgreSQL dùng `text` + `CHECK` (migration mở rộng/co lại dễ hơn `ALTER TYPE`). | ADR-P12 |
| N9 | Không xóa vật lý bản ghi nghiệp vụ (cư trú, thông báo, giao dịch…); kết thúc bằng trạng thái/ngày. Ngoại lệ có kiểm soát: dọn dẹp retention (§7). | BR-102, FR-AUD-06 |
| N10 | Dữ liệu tổng hợp mang `data_origin` ở nơi trộn thật/giả lập có thể xảy ra (chỉ số, cờ A3, tệp, IoT). | D-022, FR-SIM-03, NFR-11 |

### 1.1. Cách trình bày ERD (75 bảng quá lớn cho một hình)

| Hình | Nguồn | Dùng cho |
|---|---|---|
| ER tổng quan khái niệm (~20 thực thể, không cột) | `diagrams/er-overview.html` → `docs/diagrams/svg/er-overview.svg` (skill diagram-design) | thân báo cáo, mở đầu chương dữ liệu |
| 6 hình theo module | `dbml/views/v1…v6-*.dbml` (**sinh tự động** bằng `python scripts/dbml_split.py`, không sửa tay); người dùng nhập từng tệp vào dbdiagram.io và xuất ảnh | thân báo cáo hoặc phụ lục; bảng khác hình chỉ hiện dạng tham chiếu (xám) |
| Toàn bộ 75 bảng | `dbml/smart-apartment.dbml` (nguồn duy nhất) | phụ lục, bản in lớn/tra cứu |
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
| Cảnh báo nhân viên (AF-011) | `staff_alert` | kênh riêng cho nhân viên; `notice_delivery` chỉ cho cư dân |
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
- **Ca làm việc (AF-012, D-081/AQ-09; PROPOSAL):** mỗi ca là một khóa `shift.<mã>` (ví dụ `shift.morning`), `value_text = HH:MM-HH:MM` giờ Việt Nam, `value_type='text'`, theo tòa hoặc toàn dự án, có `effective_from` như mọi khóa; giờ kết thúc < giờ bắt đầu = ca qua nửa đêm (cửa sổ thuộc ngày bắt đầu). `work_order.shift`/`maintenance_task.shift` lưu mã ca; `shift` rỗng ⇒ cả ngày `due_date` (ASSUMPTION). "Đúng ca" = thời điểm quét nằm trong cửa sổ đó **và** người quét là `assignee_id`; **không** có lịch trực theo người, không thêm bảng. Phân nhóm `unclassified` (xử lý như cần duyệt) chờ SR-11.

## 4. Quan hệ cư trú hiệu lực theo ngày (INV-1…4, FR-RES-02…07, FR-AUTH-03)

| Quy tắc | Cách thể hiện |
|---|---|
| Hiệu lực tại ngày D | `status='active' AND valid_from <= D AND (valid_to IS NULL OR valid_to >= D)`; `pending` và `rejected` không cấp quyền. |
| Vai trò hết hiệu lực (`role_assignment`, D-093b) | `valid_from <= D AND (valid_to IS NULL OR valid_to >= D)`; `valid_to` tính bao gồm như residency; CHECK `valid_to >= valid_from`. |
| Không xóa; đổi chủ/thuê tạo bản mới | `replaces_residency_id` liên kết bản cũ; bản cũ nhận `valid_to`, `status='ended'`. Không có DELETE (quyền DB). |
| Chồng chủ sở hữu chỉ khi ghi chú đồng sở hữu (EX-102/103) | `EXCLUDE USING gist (unit_id WITH =, daterange(valid_from, valid_to,'[]') WITH &&) WHERE (type='owner' AND co_ownership_note IS NULL AND status IN ('pending','active'))` (cần `btree_gist`). Hệ quả chấp nhận: dòng **có** ghi chú được chồng với bất kỳ chủ nào; việc bắt buộc hai bên cùng có ghi chú là kiểm tra ở service. |
| Chồng khác loại (thuê, ở cùng) được phép | không ràng buộc (BR-101). |
| Ngày kết thúc hồi tố (FR-RES-10) | cho phép `valid_to` quá khứ kèm `retro_end_reason`; **không** sửa `fee_notice` đã phát hành; hệ thống đề nghị `adjustment` (xem §5). |
| Thu hồi khi kết thúc (FR-RES-05) | theo §4.1: job `residency.apply_end` idempotent (00:00 ngày sau `valid_to`) hoặc chạy ngay nếu đã quá hạn; chuỗi `access_pass`, `move_request`, `amenity_booking` tương lai, `vehicle`, `card`; Policy đọc `residency` theo ngày ở mỗi request. |
| Nợ gắn căn (INV-4) | `receivable.unit_id`, `ledger_entry.unit_id`; không có khóa tới `person`/`residency`. |
| Thông báo theo quan hệ hiệu lực (FR-NTF-04) | `notice_delivery.residency_id` chốt lúc phát hành. |

Chỉ mục: `residency(unit_id, status, valid_from)`, `residency(person_id, status)`, `residency(building_id, status)`.

### 4.1. Kết thúc quan hệ: job `residency.apply_end` và chuỗi thu hồi (AF-006; PROPOSAL, D-065/D-070/D-072)

Mốc: hiệu lực đến hết ngày `valid_to`; quyền hết từ 00:00 ngày kế tiếp (Asia/Ho_Chi_Minh), Policy kiểm theo ngày ở **mỗi request** nên không phải đợi job. Job chỉ lo các quan hệ còn lại.

| Trường hợp | Cách chạy |
|---|---|
| `valid_to < hôm nay` (kể cả hồi tố, FR-RES-10) | chạy **ngay trong giao dịch** của `POST /residencies/{id}/end`: đặt `status='ended'`, RES phát `ResidencyEnded(tx)` (cơ chế B, §6A); handler lỗi ⇒ hoàn tác cả yêu cầu kết thúc. |
| `valid_to >= hôm nay` | giữ `status='active'`; cùng giao dịch enqueue job `residency.apply_end` (`dedupe_key = residency.apply_end:{residency_id}:{valid_to}`, `run_at` = 00:00 ngày `valid_to + 1`, giờ Việt Nam). Khi chạy: khóa hàng `residency`, **đọc lại**; nếu `valid_to` đã đổi, quan hệ không còn `active` hoặc chưa đến hạn ⇒ no-op (ghi `result`); nếu đến hạn ⇒ `status='ended'` + phát `ResidencyEnded`. Job lỗi ⇒ thử lại theo `max_attempts`, hết ⇒ `dead` (cơ chế C). |
| Lưới an toàn | job `residency.sweep_end` (`dedupe_key = cron:residency.sweep_end:{ngày}`, chạy sau 00:00 mỗi ngày) quét `status='active' AND valid_to < hôm nay` và xử lý như trên: bắt job mất/chậm. |

Chuỗi thu hồi: mỗi handler **idempotent** (chỉ tác động hàng còn ở trạng thái mở; chạy lại không đổi kết quả).

| Đối tượng | Module | Điều kiện | Kết quả |
|---|---|---|---|
| `access_pass` (`creator_residency_id`) | QR | `pending`/`active` | `revoked`, `revoke_reason='residency_ended'` |
| `move_request` của quan hệ | QR | `pending` | `cancelled` (pass sinh từ yêu cầu đã duyệt nằm ở dòng trên) |
| `amenity_booking` tương lai | AMN | `start_at >= 00:00 ngày valid_to+1`, `requested`/`confirmed` | `cancelled`, trả quota: chế độ sức chứa `booked = booked - n` cùng giao dịch; chế độ slot nhả EXCLUDE nhờ `status`; `quota_consumed=false` (FR-AMN-08) |
| `vehicle` đang `active` | RES | | `ended` (`valid_to` = ngày kết thúc quan hệ) |
| `vehicle` chờ duyệt (`pending`) | RES | | `rejected` (lý do `residency_ended` ghi audit); **không** dùng `ended` vì §Chú thích `vehicle` đếm xe `active`/`ended` để tính phí; `approval_request` chờ → `cancelled` |
| `card` | RES | `issued` | `expired` |

Không tác động: ticket đang xử lý, công nợ (INV-4), thông báo đã gửi, giao dịch (đọc lịch sử theo FR-RES-16). Khoảng hở 00:00 → lúc job chạy: bước quét QR gọi `ResidencyReader.isEffective(creator_residency_id, hôm nay)` (đọc không khóa, qua giao diện L0, không SQL chéo bảng) trước khi giảm lượt (ASSUMPTION, PoC). Audit job: `actor_user_id=NULL`, `action='residency.end_applied'`.

## 4A. Quy tắc phạm vi tòa `building_id` (AF-013; PROPOSAL, thay N4 "mọi bảng")

Kiểm lại bằng script (`node` + `@dbml/core` 11.0.0, 30/10/2026): **trước** (DBML rev.3, 74 bảng): 24 bảng `building_id NOT NULL`, 10 nullable (`role_assignment`, `approval_request`, `file_object`, `config_change_request`, `config_value`, `payment_txn`, `announcement`, `amenity`, `amenity_booking`, `audit_log`), 40 không có cột (22 bảng con thuộc phạm vi tòa nhưng chưa có quy tắc; 18 bảng cấp dự án/toàn cục). Số 18 của audit (19/10) nay là 22 vì CR-001 thêm `meter_reading_correction`, `payment_payer_link`, `incident_responder`, `attachment`. **Sau** (rev.4, 75 bảng): 25 `NOT NULL` (`amenity_booking` đổi sang NOT NULL), 10 nullable (`staff_alert` thêm, `amenity_booking` bỏ), 40 không có cột; bảng thiếu cột **chưa có quy tắc: 22 → 0**.

Quy tắc: (1) bảng có `building_id NOT NULL` tự mang phạm vi (sao chép từ căn/thiết bị, bất biến, FK tổng hợp); (2) bảng con không có cột lấy phạm vi **qua bảng cha** như dưới đây, repository luôn JOIN cha khi lọc; (3) `NULL` nghĩa là **cấp dự án** và chỉ vai trò `global` thấy, không phải "mọi tòa".

| Bảng con | Phạm vi qua | Bảng con | Phạm vi qua |
|---|---|---|---|
| `meter_replacement`, `ocr_attempt` | `meter.building_id` | `fee_notice_line` | `fee_notice.building_id` |
| `meter_reading_correction` | `meter_reading` → `meter` | `payment_assignment` | `unit_id` → `unit.building_id` |
| `payment_payer_link` | `payment_txn` (đã gán căn: qua `payment_assignment`) | `ticket_status_history`, `ai_suggestion` | `ticket.building_id` |
| `incident_responder`, `incident_log` | `incident.building_id` | `asset_qr`, `checklist_template`, `maintenance_plan` | `asset.building_id` |
| `checklist_item` | `checklist_template` → `asset` | `checklist_result`, `contractor_record` | `work_order.building_id` |
| `amenity_rule`, `amenity_slot_load` | `amenity.building_id` (`NULL` = dự án) | `kb_document_version` | `kb_document.scope_building_id` |
| `iot_event` | `iot_device.building_id` | `attachment` | đối tượng sở hữu (`owner_type`, `owner_id`), phân giải ở service |

Cấp dự án/toàn cục (không phải lỗi): `project`, `building`, `person`, `user_account`, `role`, `auth_session`, `login_attempt`, `fee_type`, `config_key`, `water_tier(_draft)`, `billing_period`, `statement_import`, `statement_line` (hàng chờ sao kê), `kb_document`, `ai_control_event`, `ai_usage_log`, `job_queue`, `idempotency_key`. Lưu ý: `statement_line` cũng thuộc nhóm 22 ở trên về nội dung nhưng được xếp hàng chờ cấp dự án (xem DM-09).

`payment_txn.building_id NULL` (chưa định danh) = hàng chờ **cấp dự án**, chỉ vai trò `global` (KT/TQ gán toàn dự án) thấy; `payment_txn` chỉ-thêm nên khi gán, phạm vi tòa lấy từ `payment_assignment.unit_id`. `amenity_booking.building_id` NOT NULL, sao chép từ `unit`.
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
| Hoàn tiền (FR-PAY-03) | `adjustment kind=refund` (§5.3.2) → sau `approval_request` và chứng từ: `payment_txn kind=refund` + `ledger_entry type=refund` (giảm `unit_credit`). |
| Sai nhật ký (FR-AUD-07) | `audit_log` mới với `corrects_audit_id`. |
| Đảo khi Dư có đã tiêu (AF-009) | chặn, xem §5.3.1. |

#### 5.3.1. Chặn đảo/chuyển khi phần `credit_in` đã tiêu (AF-009; PROPOSAL theo D-081)

Áp cho mọi đường tạo `payment_txn kind=reversal` (`reverse_payment`, bước đảo của `move_payment`). Sửa G3-RV-01 (30/10/2026): bản trước cộng **mọi** `credit_in` lịch sử (kể cả nguồn đã bị đảo) và mọi `credit_apply`/`refund` (kể cả dòng tiêu đã bị đảo) nên vừa cho đảo sai (Dư có âm) vừa chặn thừa; quy tắc dưới đây chỉ tính **nguồn và dòng tiêu còn hiệu lực**.

**Dữ liệu.** Dưới khóa căn `u` (căn của giao dịch gốc `T`), **đọc sau khi giữ khóa**: mọi dòng `ledger_entry` có `unit_id=u`, `account='unit_credit'`, xếp theo `ledger_entry.id` tăng dần (không dùng `posted_at` vì trùng trong một giao dịch; mọi đường ghi `unit_credit` giữ khóa căn §6 tới COMMIT nên thứ tự `id` trong một căn là thứ tự ghi). Phân loại:

- `R` (dòng đã bị đảo) = các dòng `x` có một dòng `entry_type='reversal'` với `reverses_entry_id = x.id`. Dòng `reversal` và dòng gốc của nó triệt tiêu nhau nên **không** dòng nào trong cặp được tính dưới đây.
- `N` (nguồn còn hiệu lực) = dòng `entry_type='credit_in'`, `amount_vnd > 0`, không thuộc `R`: gồm `credit_in` của giao dịch thu (`txn_id`) **và** `credit_in` của tái phân loại FR-PAY-17 (`adjustment_id`, không `txn_id`).
- `K` (dòng tiêu còn hiệu lực) = dòng `credit_apply` hoặc `refund` (âm) không thuộc `R`. Dòng `unit_credit` loại khác: âm ⇒ tính như dòng tiêu, dương ⇒ **không** tính là nguồn (bảo thủ, chỉ có thể chặn thừa).
- `N_T` = các dòng của `N` có `txn_id = T`; `C = Σ amount_vnd(N_T)`; `m = min(id)` của `N_T`.
- `P` = Σ `amount_vnd` các dòng `N` có `id < m` (nguồn còn hiệu lực ghi trước nguồn của `T`).
- `U` = −Σ `amount_vnd(K)` (tổng đã tiêu, số dương). Bản trước gọi là `S`.
- `B` = Σ `amount_vnd` **mọi** dòng `unit_credit` của căn (kể cả `reversal`) = Dư có hiện tại.

**Quy tắc (FIFO trên nguồn còn hiệu lực).** `U` được gán lần lượt vào các nguồn của `N` theo `id` tăng dần. Nguồn của `T` còn nguyên ⇔ **`U ≤ P`**. `C = 0` ⇒ không chặn (đảo phân bổ chỉ tăng nợ). `C > 0` và `U > P` ⇒ **chặn**; `consumed_vnd = min(C, U − P)`.

**Lớp bảo vệ bổ sung (không thay quy tắc trên).** Cũng dưới khóa: `B − C ≥ 0` (Dư có sau đảo không âm). Nếu sai ⇒ chặn như trên (`consumed_vnd = min(C, C − B)` khi lớp FIFO đã qua) và ghi log lỗi kỹ thuật không PII để job đối chiếu điều tra. Với sổ cái đúng ràng buộc §5.4 lớp này không bao giờ là lớp chặn duy nhất: các cặp gốc/đảo triệt tiêu nên `B = Σ N − U` (cộng phần dương loại khác), và `Σ N ≥ P + C` ⇒ `B − C ≥ P − U ≥ 0`. Nó chỉ bắt dữ liệu vi phạm giả định (dòng đảo lệch số tiền, dòng ghi ngoài khóa căn).

**Vì sao FIFO "gộp" đúng với thứ tự thời gian.** Nếu mọi lần đảo nguồn đều qua quy tắc này và Dư có không bao giờ âm, phần đã tiêu luôn lấp một **tiền tố** của `N` theo `id`; bỏ một nguồn chưa bị chạm (`U ≤ P`) hoặc bỏ một dòng tiêu (đảo `credit_apply`) vẫn giữ tính tiền tố. Vì vậy so `U` với `P` tương đương chạy lại FIFO theo thời gian. ASSUMPTION: không có đường nào đảo `credit_in` mà bỏ qua kiểm này (xem đề xuất dưới).

**Phản ví dụ G3-RV-01 (tính tay).** id1 `credit_in` +100.000 (giao dịch X) → id2 `reversal` −100.000 (đảo id1) → id3 `credit_in` +30.000 (giao dịch `T`) → id4 `credit_apply` −20.000. `R={id1}`, `N={id3}`, `K={id4}`; `C=30.000`, `m=id3`, `P=0`, `U=20.000` ⇒ `U > P` ⇒ **409**, `consumed_vnd = min(30.000; 20.000) = 20.000`. Lớp bảo vệ: `B = 100.000 − 100.000 + 30.000 − 20.000 = 10.000`, `B − C = −20.000 < 0` ⇒ cũng chặn. Công thức cũ: `I_T = 130.000`, `I_T − C = 100.000 ≥ 20.000` ⇒ cho đảo, Dư có còn −20.000 (sai).

- Chặn = không ghi gì, trả **409 `CREDIT_ALREADY_APPLIED`** (kèm `credit_in_vnd = C`, `consumed_vnd`; không PII); `move_payment` không ghi giao dịch `receipt` mới (không nửa chừng). Kiểm hai lần: lúc `POST /adjustments` (tư vấn, không khóa; chặn ⇒ 409, chưa tạo đề nghị) và ở bước duyệt cuối (quyết định, dưới khóa; đề nghị vẫn `pending`, người duyệt có thể `reject` kèm lý do).
- **Xử lý tay (mặc định D-081):** thu hồi/đối trừ ngoài hệ thống với căn nhận nhầm, ghi vào lý do từ chối; hệ thống không tự điều chỉnh. Phương án (b) bút toán "thu hồi Dư có" (tăng lại `receivable` đã nhận `credit_apply`, truy FIFO) là **tùy chọn sau, DEFER**. Bất biến: `unit_credit` không bao giờ âm (job đối chiếu).
- **Đã chọn (USER DECISION 30/10/2026, D-083: dùng mặc định "có"):** đảo một tái phân loại FR-PAY-17 cũng làm giảm `unit_credit` qua đảo một dòng `credit_in`, nên dùng cùng quy tắc với `N_T` = dòng `credit_in` có `adjustment_id` của tái phân loại đó. D-081 chỉ nêu đảo giao dịch/`move_payment`.

Ca kiểm (PostgreSQL thật; số là đồng, id theo thứ tự ghi trong căn):

| Ca | Dòng `unit_credit` của căn (trước khi đảo `T`) | Tính | Kết quả |
|---|---|---|---|
| 1 | id1 `credit_in` +20.000 (`T`; thu 100.000, gạch 80.000), id2 `credit_apply` −20.000 | `C=20.000`, `P=0`, `U=20.000` | 409, sổ cái không đổi |
| 2 | như ca 1 nhưng `credit_apply` −10.000 | `U=10.000 > 0` | 409 |
| 3 | chỉ id1 `credit_in` +20.000 (`T`) | `U=0 ≤ 0` | đảo được, `B` 20.000 → 0 |
| 4 | `T` không có `credit_in`; căn có Dư có khác đã tiêu | `C=0` | đảo được |
| 5 | id1 +30.000 (nguồn cũ), id2 +20.000 (`T`), id3 `credit_apply` −25.000 | `P=30.000`, `U=25.000` | đảo được, `B` 25.000 → 5.000 |
| 6 | duyệt đảo song song với phát hành kỳ có `credit_apply` cùng căn | tuần tự theo khóa căn | không bao giờ `unit_credit < 0` |
| 7 | `move_payment` bị chặn | — | không có `payment_txn` mới |
| 8 (G3-RV-01) | id1 +100.000 (X), id2 `reversal` −100.000 (đảo id1), id3 +30.000 (`T`), id4 `credit_apply` −20.000 | `N={id3}`, `P=0`, `U=20.000`; `B−C=−20.000` | **409** (công thức cũ cho qua) |
| 9 (đảo nguồn cũ rồi nguồn mới) | id1 +50.000 (A); đảo A: `P=0`, `U=0` ⇒ được, id2 `reversal` −50.000. Tiếp: id3 +40.000 (B), id4 `credit_apply` −10.000, id5 +25.000 (D) | đảo B: `N={id3,id5}`, `P=0`, `U=10.000` ⇒ 409. Đảo D: `P=40.000`, `U=10.000` ⇒ được | B bị chặn; D: `B` 55.000 → 30.000 |
| 10 (đảo dòng tiêu) | id1 +20.000 (`T`), id2 `credit_apply` −20.000, id3 `reversal` +20.000 (đảo id2, kèm chân `receivable` đảo tương ứng) | `R={id2}`, `K=∅`, `U=0 ≤ P=0` | đảo được, `B` 20.000 → 0 (công thức cũ chặn thừa vì `S=20.000`) |
| 11 (hoàn tiền là dòng tiêu) | id1 +50.000 (`T`), id2 `refund` −10.000 | `U=10.000 > 0` | 409 |
| 12 (tái phân loại là nguồn) | id1 `credit_in` +20.000 (FR-PAY-17, `adjustment_id`), id2 +30.000 (`T`), id3 `credit_apply` −20.000 | `P=20.000`, `U=20.000` | đảo được, `B` 30.000 → 0 |
| 13 (lớp bảo vệ) | fixture bỏ qua ràng buộc §5.4: id1 +30.000 (A), id2 `reversal` −40.000 (đảo id1, lệch), id3 +20.000 (`T`) | FIFO qua (`U=0`); `B=10.000`, `B−C=−10.000` | 409 nhờ lớp bảo vệ, có log đối chiếu |

#### 5.3.2. Hoàn tiền từ Dư có (AF-010; PROPOSAL)

`adjustment.kind = refund`: `unit_id`, `amount_vnd > 0`, `reason`, `evidence_file_id` (chứng từ) bắt buộc, `target_txn_id` tùy chọn (hoàn trừ vào Dư có của căn, FR-PAY-03, không gắn một giao dịch). Đề nghị chỉ nhận khi `amount_vnd ≤ Dư có − Σ refund đang chờ` (422 `REFUND_EXCEEDS_CREDIT`). Duyệt qua `approval_request` (`subject_type='adjustment'`, tách lập/duyệt; BQT nếu bật), action hiện có `adjustment.request`/`adjustment.approve`. Bước duyệt cuối, **dưới khóa căn, đọc lại Dư có**: nếu vượt ⇒ 409 `REFUND_EXCEEDS_CREDIT`; nếu đủ ⇒ cùng giao dịch INSERT `payment_txn kind=refund` (`unit_id`, `reason`, `reference_no` = chứng từ) + `ledger_entry` (`account=unit_credit`, `entry_type=refund`, `amount_vnd = −số hoàn`, `txn_id`, `adjustment_id`) + `audit_log payment.refund`. Không đổi `receivable`. Ca kiểm: hai đề nghị cùng rút một số dư ⇒ đề nghị thứ hai bị 422; Dư có giảm giữa lúc chờ ⇒ 409 khi duyệt; duyệt xong `unit_credit` giảm đúng số hoàn và không âm.
### 5.4. Trigger/ràng buộc bổ sung (mô tả)

- Trigger `BEFORE UPDATE OR DELETE` trên bảng chỉ-thêm → `RAISE EXCEPTION` (lớp phòng thủ thứ hai; lớp chính là quyền DB §7). **Ngoại lệ hẹp duy nhất (RV-07):** trên `gate_scan_log`, trigger cho phép `DELETE` khi đồng thời (a) `current_user = 'sa_retention'`, (b) `occurred_at < now() - retention_gate_scan` (cấu hình `config_value`, FR-AUD-06; 12 tháng chỉ là giữ chỗ), (c) không phải `UPDATE`. Mọi bảng khác (kể cả `audit_log`, `ledger_entry`, `payment_txn`) không có ngoại lệ; `sa_app` không được quyền đổi trigger hay vai trò. Ca test: xóa quá hạn bằng `sa_retention` được; xóa trước hạn, xóa bởi `sa_app`, xóa `audit_log`/sổ cái đều bị chặn.
- `fee_notice`/`fee_notice_line`: sau `issued`, UPDATE nội dung và DELETE dòng bị chặn (INV-6); chỉ `status` được chuyển (`issued→replaced`).
- `CHECK` liên quan: `ledger_entry.amount_vnd <> 0`; `account='receivable'` ⇒ `receivable_id NOT NULL`; `payment_txn.amount_vnd > 0`; `kind='reversal'` ⇒ `reverses_txn_id NOT NULL`; `reason` bắt buộc khi `kind<>'receipt'`; `adjustment.kind='refund'` ⇒ `amount_vnd > 0` và `evidence_file_id NOT NULL`.
- Dòng đảo (G3-RV-01, PROPOSAL, điều kiện của §5.3.1): `UNIQUE (reverses_entry_id) WHERE reverses_entry_id IS NOT NULL` (mỗi dòng gốc bị đảo tối đa một lần); trigger `BEFORE INSERT` kiểm dòng `entry_type='reversal'` có cùng `unit_id`, `account`, `receivable_id` với dòng gốc, `amount_vnd = −amount_vnd` gốc, và dòng gốc không phải `reversal` (không đảo dòng đảo). Chưa đồng bộ DBML.
- Đối chiếu bất biến (job kiểm tra/ca test), **có dấu theo kind/account/entry_type** (RV-06). `credit_apply` **không mang `txn_id`** vì không dùng tiền mới: nó gồm hai chân đối nhau cùng `entry_type=credit_apply` (`unit_credit` −X và `receivable` −X), nên **không** tham gia công thức tiền của giao dịch. Với giao dịch `receipt` đã định danh, chỉ tính các dòng mang `txn_id` của nó: `−SUM(allocation, account=receivable) + SUM(credit_in, account=unit_credit) = amount_vnd`. Ví dụ thu 100.000, gạch 80.000, dư 20.000: 80.000 + 20.000 = 100.000. Ví dụ bù Dư có: nợ 100.000, Dư có 30.000, thu 70.000 ⇒ `credit_apply` (−30.000 trên `unit_credit`, −30.000 trên `receivable`, không `txn_id`) và `allocation` −70.000 của giao dịch: 70.000 + 0 = 70.000 (đúng), nợ còn 100.000 − 30.000 − 70.000 = 0. Bất biến riêng cho `credit_apply`: tổng hai chân = −2X nhưng mỗi tài khoản giảm đúng X và không vượt số dư `unit_credit` trước đó. Ca riêng, không dùng một công thức chung: `receipt` chưa định danh (chưa có dòng sổ cái, tổng = 0 đến khi gán); `refund` (giảm `unit_credit`); `reversal` (tổng dòng đảo = −tổng dòng gốc).

### 5.5. Phát lại kỹ thuật tách khỏi trùng nghiệp vụ (FR-PAY-06, SC-422)

| Loại | Nhận diện | Hành vi |
|---|---|---|
| **Phát lại kỹ thuật** (retry mạng, nhấn đúp) | cùng `Idempotency-Key` (`idempotency_key.key`, và `payment_txn.idempotency_key UNIQUE`) | trả **đúng phản hồi cũ**, không tạo bản ghi, không cảnh báo. Cùng key khác nội dung → lỗi 422. |
| **Trùng nghiệp vụ** (hai lần thu giống nhau cố ý hoặc nhầm) | khác key nhưng cùng `dup_fingerprint` (căn, số tiền, tham chiếu, ngày) hoặc cùng `reference_no` | **cảnh báo + yêu cầu xác nhận**; khi xác nhận lưu `duplicate_confirmed_by`. Không chặn cứng, không unique. |

Ghi chú AF-023 (rev.5): replay chỉ khi cùng `user_id` + endpoint chuẩn hóa (method + route kèm id đối tượng) + `request_hash`; sai user hoặc endpoint ⇒ 422 `IDEMPOTENCY_MISMATCH` và **không** trả `response_body`. Kiểm ở service, `PK(key)` toàn cục giữ nguyên; `payment_txn.idempotency_key UNIQUE` là lớp dự phòng. Xem api-contract §5, security NT-J1…J6.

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
| **Đảo khi Dư có đã tiêu** (AF-009) | khóa căn, FIFO trên nguồn/dòng tiêu còn hiệu lực + kiểm Dư có sau đảo ≥ 0 (§5.3.1); chặn ⇒ 409 `CREDIT_ALREADY_APPLIED` | 13 ca ở §5.3.1 (gồm phản ví dụ G3-RV-01); `unit_credit` không âm. |
| **Hoàn tiền** (AF-010) | khóa căn, đọc lại Dư có trước khi sinh `payment_txn kind=refund` | hai đề nghị cùng rút một số dư; duyệt khi Dư có đã giảm ⇒ 409. |
| **Kết thúc cư trú** (AF-006) | job idempotent + handler đồng bộ idempotent (§4.1) | chạy `residency.apply_end` hai lần ⇒ không đổi; lỗi giữa chuỗi ⇒ hoàn tác toàn bộ, không có quan hệ `ended` mà QR/đặt chỗ vẫn mở; `valid_to` đổi trước khi job chạy ⇒ no-op; QR quét lúc 00:00:30 ngày sau `valid_to` ⇒ từ chối dù job chưa chạy. |

Mức cô lập mặc định `READ COMMITTED`; các điểm cần mạnh hơn dùng ràng buộc khai báo/UPDATE có điều kiện thay vì `SERIALIZABLE` (PROPOSAL, tránh thử lại phức tạp).

## 6A. Ranh giới module và giao dịch xuyên module (AF-017; PROPOSAL, tư vấn `opus-architect` 30/10/2026; chưa APPROVED)

**Vấn đề.** ADR §6 giao CI kiểm "không vòng, không truy cập bảng module khác", nhưng N6 đòi ghi nghiệp vụ + audit + job cùng một giao dịch, và có luồng đi qua nhiều module: phát hành phí (FEE ghi `receivable`/`ledger_entry` của PAY, tạo `announcement` của NTF); thay thế thông báo (FEE đọc phân bổ của PAY) trong khi điều chỉnh (PAY trỏ `target_notice_id`) ⇒ vòng FEE↔PAY; kết thúc cư trú (RES ảnh hưởng QR, AMN, xe).

**Lớp (DAG; cạnh chỉ đi xuống).** Ánh xạ nhóm DBML → module: `iam`→AUTH · `files`→FILE · `space,people,vehicle`→RES · `config`→CFG · `notify`→NTF · `metering`→MTR · `payment`→PAY · `access`→QR · `amenity`→AMN · `ticket`→TKT/EMG · `maintenance`→MNT · `fee`→FEE · `ai`→AI · `sim`→SIM · `platform`→OPS/AUD.

| Lớp | Thành phần | Được phụ thuộc vào |
|---|---|---|
| L0 nền | `TxContext`, `AuditService`, `JobQueuePort` + điều phối worker, `Idempotency`, bus sự kiện đồng bộ, **giao diện** `PolicyPort`/`ResidencyReader` (chỉ giao diện); bảng `audit_log`, `job_queue`, `idempotency_key`, `master_data_change`, `approval_request` | không |
| L1 | AUTH (cài `PolicyPort`), FILE | L0 |
| L2 | RES (cài `ResidencyReader`), CFG, NTF | L0, L1 |
| L3 | MTR, PAY, QR, AMN, TKT/EMG, MNT | L0–L2; **MNT→TKT là ASSUMPTION** (`work_order` thuộc nhóm `ticket`) |
| L4 | FEE | PAY, MTR, CFG, NTF, RES |
| L5 | AI, SIM, OPS/AUD-báo cáo | các lớp dưới (chủ yếu đọc); cạnh cụ thể: UNKNOWN |

Cạnh ngang cùng lớp bị cấm trừ cạnh liệt kê (MNT→TKT). Cảnh báo nợ ở danh sách đặt tiện ích (FR-AMN-06) đọc qua giao diện chỉ-đọc `DebtSummaryReader` (L0, PAY cài) để AMN không phụ thuộc PAY (PROPOSAL).

```mermaid
flowchart BT
  AUTH --> L0[(L0 nền)]
  FILE --> L0
  RES --> FILE
  CFG --> FILE
  NTF --> RES
  MTR --> RES & CFG
  PAY --> RES & CFG
  QR --> RES & CFG
  AMN --> RES & CFG
  TKT --> RES & CFG & NTF
  MNT --> TKT
  FEE --> PAY & MTR & CFG & NTF & RES
  AI --> TKT & FEE
```

**Gỡ vòng.** FEE→PAY một chiều: PAY chỉ giữ `adjustment.target_notice_id` (không import FEE); đọc phân bổ để thay thông báo do FEE gọi PAY. RES↔QR/AMN gỡ bằng sự kiện đồng bộ (cơ chế B).

**Ba cơ chế.**
- **A. Service công khai nhận `tx: TxContext` tường minh cho mọi luồng tiền.** Module không tự mở giao dịch. Ghi thu do PAY điều phối; đảo/chuyển trọn trong PAY; **duyệt đính chính do FEE điều phối**: lấy khóa căn trước → gọi MTR → gọi PAY (thứ tự khóa §6). **Không dùng sự kiện cho tiền** vì handler sẽ lấy khóa ngược thứ tự và gây deadlock.
- **B. Sự kiện miền đồng bộ cùng giao dịch cho thu hồi.** RES phát `ResidencyEnded(tx)`; QR (hủy pass, `move_request`), AMN (hủy đặt chỗ, trả quota) đăng ký nhận; kiểu sự kiện định nghĩa ở L0. Handler idempotent, không lấy khóa ngược thứ tự, không gọi ngược publisher; handler lỗi ⇒ hoàn tác toàn bộ giao dịch.
- **C. Outbox bất đồng bộ** cho thông báo, chunk phát hành, áp `valid_to` tương lai, AI. **Không bao giờ** cho sổ cái hoặc audit.

**Luật CI (PROPOSAL; công cụ UNKNOWN, chưa kiểm phiên bản, không cài khi chưa có đồng ý).** (1) luật import loại `dependency-cruiser` hoặc `eslint-plugin-boundaries`: chỉ import từ `index` công khai, cạnh ngoài danh sách bị loại, đồ thị không vòng; (2) thực thể ORM private (không export khỏi module); (3) architecture test quét tên bảng trong SQL thô và báo bảng của module khác; (4) ngoại lệ: view báo cáo `sa_report`, **liệt kê từng view**.

**Ba mặc định cần người dùng xác nhận.** (1) FEE→PAY một chiều, PAY chỉ giữ `target_notice_id`; gộp thành module BILLING chỉ khi PoC cho thấy cần. (2) Chuyển `approval_request` sang nhóm `platform` (đã đổi TableGroup ở DBML rev.4). (3) Chấp nhận ngoại lệ view báo cáo.

**Ca kiểm.** Bơm lỗi cuối mỗi luồng xuyên module ⇒ không còn dòng nào ghi; đính chính chỉ số duyệt đồng thời với ghi thu cùng căn ⇒ không deadlock; kết thúc cư trú thu hồi đủ chuỗi (§4.1); job chạy lại không ghi trùng; luật phụ thuộc CI đỏ khi thêm import ngược hoặc SQL chéo bảng. Chưa chạy PoC nào (NOT RUN).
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
| Mật khẩu tạm (không lưu cột nào; CR-004) | SECRET | chỉ Quản trị HT, một lần trong phản hồi `PATCH /accounts/{id}` | không vào `idempotency_key`, `audit_log`, log hay cache web |
| `audit_log.before_data/after_data` | — | Trưởng/phó BQL, Quản trị HT, BQT tổng hợp | **không chứa giá trị PII**: trường PII ghi `{"changed":true}`; vì nhật ký chỉ-thêm không xóa được, quyết định này tránh vĩnh viễn hóa PII (SR-06 còn mở) |
| `job_queue.payload` | — | — | chỉ id, không PII |

Quy tắc: không PII thật trong repo/dữ liệu demo (NFR-04, D-022); log ứng dụng không chứa PII (ADR-P10).

## 10. Bảo toàn, khôi phục và nhập bù

| Chủ đề | Thiết kế | Căn cứ |
|---|---|---|
| Sao lưu | `pg_dump` hằng ngày + trước mỗi migrate + sao lưu thư mục tệp (`file_object.storage_key`); khôi phục vào DB tạm để kiểm tra khớp. **RPO 24h/RTO 4h đã duyệt (D-098, 31/10/2026).** | NFR-12, ADR-P09 |
| Khôi phục tệp ↔ DB | `file_object.sha256` cho phép kiểm tệp sau khôi phục; tệp thiếu → báo cáo không tự xóa dòng | NFR-12 |
| Nhập bù (NFR-13) | cột `is_backfill` + `occurred_at/actual_at` (thực tế) khác `recorded_at` ở `gate_scan_log`, `incident_log`, `payment_txn`, `meter_reading`; không ghi đè bản ghi thật | FR-QR-10, FR-EMG-03 |
| Dữ liệu mẫu | khôi phục trạng thái đầu kịch bản bằng seed tổng hợp; không bao gồm trong thiết kế này | NFR-07 |
| Migration | mở rộng/co lại; bản mã cũ chạy được trên DB đã migrate; sao lưu trước migrate | ADR-P12 |

## 11. Ma trận FR/NFR → bảng (146 FR + 13 NFR)

| Nhóm | FR phủ | Bảng chính | Ghi chú / FR không cần thiết kế dữ liệu riêng |
|---|---|---|---|
| RES (Đ1) | FR-RES-01…16 | `project, building, unit, residency, person, vehicle, card` | FR-RES-08 → `job_queue`+`config_value`+`staff_alert`; FR-RES-09 → `residency.tenancy_registration_note`; FR-RES-15 chỉ là quy tắc Policy/cột hiển thị (không bảng); FR-RES-16 → `payment_payer_link` (liên kết đã xác minh) + `residency` hết hiệu lực, đọc giới hạn bằng Policy (§15 D-070) |
| AUTH (Đ1) | FR-AUTH-01…07 | `user_account, role, role_assignment, approval_request, auth_session` | FR-AUTH-02/03/05/06 chủ yếu là Policy (security-design); dữ liệu cần: `role_assignment`, `residency`, `building_id` |
| CFG (Đ1) | FR-CFG-01…02 | `config_value, water_tier, audit_log` | |
| FEE (Đ1) | FR-FEE-01…11 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | FR-FEE-11 là nhãn giao diện (không cột) |
| MTR (Đ1) | FR-MTR-01…09 | `meter, meter_reading, meter_replacement, billing_period, file_object` | FR-MTR-08 → `meter_reading.reading_kind='mid_period'` + `measured_on`; công thức chia phí: DM-03; FR-MTR-09 → `meter_reading_correction`, `fee_notice_line.source_correction_id/consumption_from/to` (§15 D-063/068) |
| PAY (Đ1) | FR-PAY-01…18 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | FR-PAY-03 hoàn tiền → `adjustment.kind=refund` (AF-010); FR-PAY-09 → `job_queue`; FR-PAY-10 → view báo cáo; FR-PAY-16 → `announcement`; FR-PAY-18 → `billing_period.financial_closed_at/by`, `reconciliation_file_id`, `approval_request` |
| TKT (Đ1) | FR-TKT-01…10 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | FR-TKT-05 → `staff_alert`; FR-TKT-09 là quy tắc (không tạo khoản thu tự động); FR-TKT-10 → view báo cáo |
| EMG (Đ1) | FR-EMG-01…05 | `incident, incident_log` | FR-EMG-04: số điện thoại trực lưu `config_value`; FR-EMG-05 → `incident` (hạ mức: trường đề nghị/quyết định), `incident_log`, `ticket.incident_id`, `approval_request` |
| MNT (Đ1) | FR-MNT-01…09 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | FR-MNT-03 → ca = `config_value` `shift.*` (AF-012); FR-MNT-07 → view/job + `staff_alert` |
| QR (Đ2) | FR-QR-01…12 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | FR-QR-02 → `work_order.assignee_id/shift` + `config_value` `shift.*`; FR-QR-12 là nội dung luận văn (R), không bảng |
| NTF (Đ1) | FR-NTF-01…08 | `announcement, notice_delivery, attachment, job_queue` | |
| AMN (Đ1) | FR-AMN-01…09 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | FR-AMN-06 cảnh báo nợ → `staff_alert`; FR-AMN-09 là quy tắc (không cột điều khiển thiết bị) |
| AUD (Đ1) | FR-AUD-01…07 | `audit_log, file_object.retention_until, job_queue` | FR-AUD-03/04/05 → view báo cáo + vai trò `sa_report` |
| AI (Đ3) | FR-AI-01…16 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng); FR-AI-03 → `staff_alert`; FR-AI-14 → `anomaly_flag.unit_id NULL`; FR-AI-16 → `ai_control_event` (+ `audit_log`; cờ AI trong `config_value`) |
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
| RPO/RTO | đã duyệt 24h/4h (§10, D-098) |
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
| DM-08 | Phương án (b) bút toán "thu hồi Dư có" khi đảo (AF-009) | DEFER; mặc định chặn và xử lý tay (D-081) |
| DM-09 | Hàng chờ chưa định danh (`payment_txn`, `statement_line`) cấp dự án: KT/TQ gán theo tòa có thấy không? | Không, chỉ vai trò `global` (§4A); cần xác nhận |
| DM-10 | `shift` rỗng: cả ngày hay từ chối quét? Dung sai sớm/muộn? | Cả ngày `due_date` (ASSUMPTION); dung sai 0 |
| DM-11 | AF-016 (WO `on_hold`/`cancelled`, QR chỉ cho WO có thiết bị) | CHỜ CR-002 (đổi SD-08); chưa áp vào SRS/docs/models |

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

Vai trò DB (§7): thêm `incident_responder` vào danh sách chỉ `SELECT, INSERT` của `sa_app`; `config_value`, `water_tier` giữ chỉ-thêm. Các finding audit **không** thuộc CR-001 (AF-003, AF-006 phần chuỗi thu hồi, AF-009…AF-014, AF-016, AF-017, P3) được xử lý ở rev.4 (§15B); AF-016 chờ CR-002.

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

## 15B. Sửa đổi rev.4 — Gate 3 tiền và bảo mật (30/10/2026; PROPOSAL, D-081, không phải Gate 3)

| Id | Thay đổi | Vị trí |
|---|---|---|
| AF-009 | Chặn đảo/`move_payment` khi `credit_in` đã tiêu, xử lý tay | §5.3.1, §6 |
| AF-010 | `adjustment.kind=refund`; duyệt cuối sinh `payment_txn kind=refund` | DBML, §5.3.2 |
| AF-011 | Bảng `staff_alert` (75 bảng), `GET /me/alerts` | DBML, §2, §11 |
| AF-012 | Ca = cửa sổ giờ trong `config_value` (`shift.<mã>`), không lịch trực theo người | §3, §11 |
| AF-013 | Phạm vi qua bảng cha; `amenity_booking.building_id NOT NULL` | DBML, §4A |
| AF-006 | Job `residency.apply_end`/`sweep_end` + chuỗi thu hồi | §4.1 |
| AF-017 | Ranh giới module, DAG, 3 cơ chế, `approval_request` → `platform` | §6A, DBML |
| AF-016 | **CHỜ CR-002 (đổi SD-08/mô hình), chưa áp vào SRS/docs/models:** `wo_status` thêm `on_hold`, `cancelled(reason)`; cột `hold_reason`, `cancel_reason`, `cancelled_by/at`, `replaces_work_order_id`; giao lại ticket hủy WO mở cùng giao dịch; QR thiết bị chỉ bắt buộc khi `maintenance_task_id IS NOT NULL` | DBML `work_order` |

Số liệu: 74 → **75 bảng** (`staff_alert`), 144 → **147 quan hệ** (`staff_alert.user_id`, `staff_alert.building_id`, `work_order.replaces_work_order_id`), 17 TableGroup. Cột phạm vi: §4A. Parse `@dbml/core` 11.0.0: 7/7 tệp OK.
## 15C. Sửa đổi rev.5 — theo review Codex Gate 3 (30/10/2026; PROPOSAL, không phải Gate 3)
G3-RV-01: quy tắc AF-009 §5.3.1 viết lại trên nguồn còn hiệu lực (loại cặp gốc/đảo, 13 ca số); §5.4 thêm ràng buộc dòng đảo (UNIQUE `reverses_entry_id`, số tiền bằng −gốc, cùng căn và tài khoản, không đảo một dòng đảo). AF-023: ghi chú binding ở §5.5. Đã quyết D-083: đảo tái phân loại FR-PAY-17 dùng cùng kiểm.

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
- *rev.4 (30/10/2026, D-081):* §15B; 75 bảng, 147 quan hệ; parse `@dbml/core` 11.0.0 OK 7 tệp. Chưa có PoC SQL; công cụ CI luật import UNKNOWN; AF-016 chờ CR-002; câu hỏi mở DM-08…DM-11.
