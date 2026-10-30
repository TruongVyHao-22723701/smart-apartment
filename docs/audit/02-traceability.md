# Audit độc lập TASK-007 — 02. Truy vết (script) và bảng kiểm chứng nhận định

**Ngày:** 19/10/2026 · Nhánh `claude/design-data-model` @ `cb70589`.

## 1. Kiểm tra cơ học (Pass 1)

### 1.0. Phương pháp
- Script dùng một lần `pass1.py` (Python 3.11, chạy `python -I`) đặt trong scratchpad của phiên, **không** thêm vào repo. Nó đọc SRS, api-contract, data-model, security-design, DBML, `permission-matrix.json` và `docs/models/puml/sd-*.puml`, rồi:
  - lấy FR/NFR định nghĩa trong SRS (dòng bảng bắt đầu bằng mã);
  - tách 165 dòng endpoint của api §8 (phương thức, đường dẫn, action, Idem, FR) và mở rộng dải FR (dạng "mã-01…15" và "mã-11, 13");
  - hợp action theo vai trò từ `permission-matrix.json` (`A` + `extra`) để suy ra vai trò gọi được từng endpoint;
  - đếm bảng/nhóm/quan hệ DBML; so tên bảng với tài nguyên API;
  - so nhãn trạng thái trong `sd-*.puml` với enum DBML qua **bảng ánh xạ do người rà soát khai báo trong script** (phần duy nhất có phán đoán; ánh xạ ghi ở §1.6).
- Script phụ (cùng phiên) liệt kê bảng thiếu hoặc nullable `building_id` (§1.5).
- Chạy `trace_lint.py` có sẵn một lần làm mốc.
- Giới hạn: "phủ" ở đây là **có trích dẫn mã**, không phải đã kiểm từng AC. Không làm tròn số.

### 1.1. Mốc trace_lint
`python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` → 24 tệp, 486 ID định nghĩa (BR 139, EX 77, FR 141, NFR 13, SC 48); **ERROR 0, WARN 2** (process-catalog dòng 467 tự khai 56 BR/34 EX nhưng đếm 139/77); INFO: EX-305 chưa được SRS/SC tham chiếu trực tiếp.

### 1.2. FR/NFR ↔ thiết kế
| Phép đo | Kết quả |
|---|---|
| FR định nghĩa trong SRS | 141 (không trùng) ; NFR 13 |
| FR được ít nhất một dòng endpoint trích | **139/141**; thiếu FR-AUTH-04, FR-AUTH-05 (đúng như api §11 tự khai: quy tắc Policy) |
| FR trích ở endpoint nhưng không tồn tại trong SRS | 0 |
| FR chỉ được phủ bởi endpoint chung | FR-AUD-04 (`GET /reports/{name}`), FR-AUD-05 (`POST /reports/{name}/export`) |
| FR có trong ma trận data-model §11 (mở rộng dải) | 141/141, không thừa |
| FR được ghi chú trong DBML | 109/141; 32 không có trong DBML (đa phần là hành vi/Policy: FR-AI-08/09/11, FR-AUTH-05/06, FR-QR-02/04/06, FR-RES-02/03/05…) |
| FR không được trích riêng ở cả API, DBML lẫn security | **0** |
| NFR ở dòng endpoint | chỉ NFR-01, NFR-04 (các NFR khác nằm ở phần văn bản) |
| NFR chỉ xuất hiện ở một tài liệu (data-model) | NFR-07, NFR-08, NFR-10, NFR-12 |

Đọc: truy vết **ở mức mã** gần như đủ; khoảng trống thật nằm ở ngữ nghĩa (ví dụ FR-EMG-01 có endpoint nhưng sai vai trò — AF-004; FR-QR-02 có endpoint nhưng không có dữ liệu "ca" — AF-012). Con số 141/141 không chứng minh AC được thỏa.

### 1.3. Endpoint ↔ ma trận quyền ↔ vai trò SRS
| Phép đo | Kết quả |
|---|---|
| Endpoint | 165 (khớp tự khai), không trùng phương thức + đường dẫn |
| Vai trò trong ma trận | 9, khớp 9 cột SRS §3 |
| Action khác nhau / cặp được cấp / tổng cặp | **109 / 150 / 981** (khớp security §5; NT-A1 ghi 882 — AF-019) |
| Hàng SRS §3 trong JSON | 27 (khớp SRS §3) |
| Action dùng ở API nhưng không có trong ma trận | 0 |
| Action trong ma trận không có endpoint | `profile.approve` (đã tự khai API-02) |
| Endpoint không mang action | 11: `public` 3 (`/auth/login`, `/health`, `/ready`), `session` 5, `service key` 1, `theo đối tượng` 1, `theo người tạo job` 1 |
| Endpoint ghi chỉ dựa action đọc | `POST /announcements/{id}/read` (`announcement.read_own`), `POST /audit-logs/{id}/corrections` (`audit.read`), `POST /reports/{name}/export` (`report.read`) |
| Endpoint dùng action của họ tài nguyên khác | 36 (ví dụ `/incidents*` dùng `ticket.*`; `/billing-periods*`, `/meters`, `/retention/run`, `/ai/a3/run` dùng `config.system`; `/work-orders/{id}/confirm` dùng `ticket.confirm_handover`) |

Vai trò gọi được (suy từ ma trận):

| Endpoint | Action | Vai trò |
|---|---|---|
| `POST /incidents` | `ticket.create_on_behalf`, `ticket.assign` | **HC** |
| `POST /incidents/{id}/log` | `ticket.update`, `ticket.update_progress` | HC, KY |
| `POST /incidents/{id}/confirm-recovery`, `/close` | `ticket.confirm_handover` | BQL |
| `PATCH /amenities/{id}` (đóng bảo trì) | `amenity.configure` | QT |
| `POST /billing-periods/{id}/lock-readings` | `config.system` | QT |
| `POST /fee-notices/{id}/replace` | `fee_notice.approve` | BQL |
| `GET /payments`, `/payments/{id}/receipt` | `payment.record` | KT, TQ |
| `GET /me/notifications` | `announcement.read_own` | RES |
| `GET/POST /config/water-tiers` | `config.fee.write` | KT, QT (không có duyệt) |
| `POST /audit-logs/{id}/corrections` | `audit.read` | BQL, QT |
| `POST /payments/{id}/refund` | `adjustment.request` | KT, TQ |

### 1.4. Bảng DBML ↔ API ↔ mô hình miền
| Phép đo | Kết quả |
|---|---|
| Bảng / TableGroup / Ref | 66 / 17 / 116 (khớp tự khai); mọi bảng thuộc đúng một nhóm |
| Lớp mô hình miền (dm-a…d, bỏ lớp `<<tham chiếu>>`) | 38 lớp (đếm từ khai báo `class` trong dm-a…d, bỏ lớp `<<tham chiếu>>`; khớp glossary 38 thuật ngữ); mỗi lớp có bảng hoặc lý do (data-model §2: Phân bổ, Dư có → `ledger_entry`) |
| Tài nguyên cấp đầu API | 50; mọi tài nguyên ánh xạ được tới bảng hoặc là dẫn xuất |
| Tài nguyên không có bảng lưu rõ | `residency-reviews` (FR-RES-08 "hoàn thành rà soát ghi nhật ký" — chỉ audit?), `asset-scans` (kết quả quét thiết bị lưu ở đâu: audit hay `work_order`?), `debt-reminders` (job) |
| Bảng không xuất hiện bằng tên/đường dẫn trong API | 27 theo khớp chữ; sau rà tay, phần lớn là bảng con ghi qua tài nguyên cha (`fee_notice_line` qua `/lines`, `payment_assignment` qua `/assign`, `notice_delivery` qua `/deliveries`…) hoặc nội bộ (`job_queue`, `approval_request`, `login_attempt`). **Không có đường ghi:** `gate`, `iot_device`, `project`, `building`; `checklist_template/item` chỉ ngầm trong `POST /maintenance-plans` (AF-026) |

### 1.5. Cột phạm vi tòa
- **Không có `building_id` dù thuộc phạm vi** (18): `meter_replacement`, `fee_notice_line`, `payment_assignment`, `statement_line`, `ticket_status_history`, `incident_log`, `asset_qr`, `checklist_template`, `checklist_item`, `maintenance_plan`, `checklist_result`, `contractor_record`, `amenity_rule`, `amenity_slot_load`, `kb_document_version`, `ai_suggestion`, `ocr_attempt`, `iot_event`.
- **`building_id` nullable** (9): `role_assignment`, `approval_request`, `file_object`, `config_value`, `payment_txn`, `announcement`, `amenity`, `amenity_booking`, `audit_log`. Có chủ đích (NULL = toàn dự án) với `config_value`, `amenity`, `announcement`; không có chủ đích rõ với `amenity_booking` (có `unit_id NOT NULL`) và `payment_txn`. Xem AF-013.

### 1.6. State diagram ↔ enum
| SD | Enum | SD không có giá trị enum | Enum không có trong SD |
|---|---|---|---|
| SD-01 cư trú | `residency_status` | — | — |
| SD-02 chỉ số | `reading_status` | Cần kiểm tra | `rejected` |
| SD-03 thông báo phí | `notice_status` | — (Đã thanh toán đủ = dẫn xuất sổ cái) | `cancelled` |
| SD-04 giao dịch | (không cột, dẫn xuất) | — | — |
| SD-05 điều chỉnh | `approval_status` | Đề nghị, Đã thực hiện | `cancelled` |
| SD-06 xe/thẻ | `vehicle_status` + `card_status` | — | — |
| SD-07 ticket | `ticket_status` | — | — |
| SD-08 work order | `wo_status` | **Đã tạo, Tạm hoãn** | — |
| SD-09 bảo trì | `task_status` | — | `submitted` |
| SD-10 QR | `pass_status` | Từ chối (ở `move_request`) | — |
| SD-11 đặt chỗ | `booking_status` | — | — |
| SD-12 thông báo/bản gửi | `announcement.status` + `delivery_status` | — | `queued`, `expired`, `withdrawn` |
| SD-13 kỳ | `billing_period.reading_locked_at` | — (nhưng xem AF-005 về nghĩa của "Khóa") | — |
| SD-14 sự cố | `incident.status` (varchar, không liệt kê) | **Đang xử lý, Hạ mức** | — |

Ngoài enum: SD-03 cho BQL duyệt ⇒ phát hành trực tiếp, API tách duyệt và `issue-batch` (AF-008); SD-08 bắt quét QR để chuyển "Đang làm" (AF-016).

## 2. Truy vết bản ghi đại diện (input → DB → API → audit)
| Bản ghi | Đường đi | Nhận xét |
|---|---|---|
| Ghi thu tiền mặt | `POST /payments` (key bắt buộc) → `payment_txn` + `ledger_entry(allocation/credit_in)` + `audit_log payment.record` + `job_queue` cùng giao dịch, khóa theo căn → 201 có `allocations`, `unit_balance_vnd` | Đủ và nhất quán; `payer_name` là PII, audit ghi `{changed:true}`; cư dân không đọc lại được (AF-022) |
| Chỉ số nước | `POST /meter-readings` + `photo_file_id` → `meter_reading(recorded)` → verify → lock → `fee_notice_line.basis` lưu id cấu hình | Gãy khi cần đính chính sau khóa (AF-001); `photo_file_id` không ràng buộc người tải (AF-014) |
| Quét QR khách | `POST /gate/scans/check` (không ghi) → `POST /gate/scans decision=admit` → UPDATE có điều kiện + `gate_scan_log` + audit | Đúng một dòng kết quả, nguyên tử; thiếu kiểm tòa pass ↔ cổng (AF-014) |

## 3. Bảng nhận định nghiệp vụ/kỹ thuật (claim table)
Tầng: 1 = bằng chứng bên liên quan (S01 khảo sát, S02 quy trình BQL, quyết định người dùng); 2 = luật/văn bản; 3 = báo cáo nghiên cứu; 4 = ứng dụng đối thủ.

| # | Nhận định | Tầng | Nhãn | Bằng chứng |
|---|---|---|---|---|
| C1 | Sự cố khẩn do kỹ thuật và bảo vệ phối hợp xử lý, ghi diễn biến, báo BQL | 1 (S02) | CONFIRMED (nguồn S02, chưa rõ ngày/phiên bản) | S02 mục "Sự cố thang máy/mất điện"; process-catalog P-07 `:548` |
| C2 | Nợ gắn căn hộ, không gắn cá nhân (BR-107) | 1 (mặc định làm việc D-026) | SUPPORTED ASSUMPTION — không có tầng 1 nghiệp vụ hay tầng 2 xác nhận | D-026 "không gọi là APPROVED vì chưa kiểm chứng nghiệp vụ"; tìm S01/S02 không có |
| C3 | Ghi số thực thu, gạch từng phần (BR-401) | 1 (S01 B8a, nhiều đáp án) | SUPPORTED ASSUMPTION (chọn một đáp án) | S01 `[B8a]` liệt kê 4 phương án; process-catalog `:225` |
| C4 | Thứ tự phân bổ nợ cũ nhất trước; nước → xe → quản lý (BR-402) | — | UNVERIFIED (PROPOSAL) | process-catalog `:226` |
| C5 | Khóa kỳ tài chính sau khi BQL xác nhận báo cáo kỳ (BR-505, O-01) | — | UNVERIFIED (ASSUMPTION, "chưa có quy tắc khóa kỳ trong nguồn") | process-catalog `:284`, `:454` |
| C6 | BQT duyệt biểu phí/phát hành, điều chỉnh, kế hoạch bảo trì (D-018) | 1 (quyết định người dùng) | CONFIRMED như quyết định thiết kế; thẩm quyền thật **UNVERIFIED** (chờ Q10) | decision-log D-018 |
| C7 | Kinh phí quản lý vận hành = giá dịch vụ × diện tích sử dụng; chủ sở hữu, người sử dụng đóng hằng tháng/định kỳ, kể cả khi chưa sử dụng; diện tích theo GCN, chưa có thì theo hợp đồng/biên bản bàn giao (TT 05/2024/TT-BXD, Điều 30) | 2 (qua nguồn thứ cấp) | SUPPORTED — chưa đọc văn bản gốc | thuvienphapluat (truy cập 19/10/2026), xem §4 |
| C8 | Giá dịch vụ do chủ đầu tư đề xuất, Hội nghị nhà chung cư thông qua; BQT đề nghị Hội nghị thông qua thay đổi (TT 05/2024) | 2 (thứ cấp) | SUPPORTED — chưa đọc văn bản gốc; hệ quả: duyệt trong hệ thống là kiểm soát nội bộ, không phải thẩm quyền định giá | §4 |
| C9 | Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 thông qua 26/06/2025, hiệu lực 01/01/2026; NĐ 356/2025/NĐ-CP hướng dẫn; thay thế NĐ 13/2023 | 2 (thứ cấp: LSVN, VCCI, công ty luật) | SUPPORTED — chưa đọc công báo; giải quyết mâu thuẫn A09 nghiêng về Luật 91/2025 | §4 |
| C10 | Prisma/Drizzle không khai báo được EXCLUDE trong schema (data-model §12.1) | 3 | UNVERIFIED (tài liệu tự ghi SOURCE CLAIM) | data-model `:233` |
| C11 | PostgreSQL 17 không có hàm UUIDv7 gốc | — | UNVERIFIED, không ảnh hưởng thiết kế (đang dùng bigint) | data-model `:243` |
| C12 | Quét QR bằng camera trên PWA iOS, Web Push iOS | — | UNVERIFIED — không kiểm vì thiết kế không phụ thuộc (không dùng Web Push; camera là ràng buộc ADR-P08) | STATE.md "Verify" |
| C13 | Số tiền, thời hạn, ngưỡng (7 ngày, 5 QR, 12 tháng…) | — | Giữ chỗ cấu hình, không phải số liệu nghiệp vụ | SRS C-7 |

## 4. Nguồn kiểm chứng trực tuyến (19/10/2026)
- Luật BVDLCN 91/2025/QH15 và NĐ 356/2025: [LSVN — tag Luật số 91/2025/QH15](https://lsvn.vn/tag/luat-bao-ve-du-lieu-ca-nhan-so-912025qh15.html); [LSVN — xử lý không cần đồng ý từ 01/01/2026](https://lsvn.vn/cac-truong-hop-xu-ly-du-lieu-ca-nhan-khong-can-su-dong-y-cua-chu-the-tu-01-01-2026-a167690.html); [VCCI](https://vcci.com.vn/tin-tuc/luat-bao-ve-du-lieu-ca-nhan-luu-y-ve-hanh-lang-phap-ly-moi-cho-doanh-nghiep); [GV Lawyers legal alert](https://gvlawyers.com.vn/wp-content/uploads/2025/09/VN_Legal-alert-_Law-on-PDP-2025.pdf). Hỗ trợ C9. Văn bản gốc trên Công báo chưa mở.
- TT 05/2024/TT-BXD Điều 29–30: [thuvienphapluat — Kinh phí QLVH do ai đóng](https://thuvienphapluat.vn/phap-luat-nha-dat/kinh-phi-quan-ly-van-hanh-nha-chung-cu-do-ai-dong-8641.html); [thuvienphapluat — được tính như thế nào](https://thuvienphapluat.vn/phap-luat-nha-dat/kinh-phi-quan-ly-van-hanh-nha-chung-cu-duoc-tinh-nhu-the-nao-8642.html); [thuvienphapluat — xác định giá dịch vụ](https://thuvienphapluat.vn/phap-luat-nha-dat/viec-xac-dinh-gia-dich-vu-quan-ly-van-hanh-nha-chung-cu-phai-bao-dam-dieu-gi-8604.html). Một trang trả 403 khi mở trực tiếp; nội dung lấy từ đoạn trích kết quả tìm kiếm. Hỗ trợ C7, C8 ở mức thứ cấp.
- Không tìm thấy quy định về chuyển nợ phí dịch vụ khi đổi chủ ⇒ C2 giữ UNVERIFIED.
