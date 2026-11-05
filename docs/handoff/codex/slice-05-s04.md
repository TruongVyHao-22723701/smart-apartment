# Slice 05 — `S04`: thông báo và cảnh báo nhân viên

**Trạng thái:** Claude tự viết theo D-118 (không cần người dùng duyệt từng lát); các mặc định ở mục 8 là PROPOSAL, người dùng
đổi được bất kỳ lúc nào qua CR. Web Push **không** được duyệt; kênh ngoài chỉ là adapter mô phỏng (FR-NTF-05).
**Căn cứ:** `docs/plan/implementation-plan-v0.1.md` §6 khối `S04`, §7 dòng `T08-S04-1…3`; mẫu `slice-02-s01.md`
(quy ước §3, §7 của `slice-00-l0a.md`/`slice-01-l0b.md` giữ nguyên); `AGENTS.md` § Active constraints (D-110, D-116, D-118).

## 1. Mục tiêu lát

HC soạn thông báo theo phạm vi dự án/tòa/tầng/căn; thông báo chung do Trưởng/phó BQL duyệt rồi HC phát hành, thông báo khẩn phát
ngay; lúc phát hành hệ thống **chụp danh sách người nhận** (quan hệ cư trú hiệu lực tại thời điểm đó) và ghi một dòng
`notice_delivery` cho mỗi (quan hệ, kênh) trong **cùng giao dịch** với việc phát hành (outbox, seq-07). Trạng thái gửi / nhận / đọc
riêng từng người. Kênh ngoài mô phỏng có "Gửi lỗi" + thử lại. `staff_alert` là kênh cảnh báo nhân viên dùng chung (AF-011) cùng cổng
`NotificationPort` cho các lát sau; nhắc rà soát cư dân (FR-RES-08).

| Phạm vi | Có trong `S04` | Không có |
|---|---|---|
| Yêu cầu | FR-NTF-01…08, FR-RES-08 (9 FR) | Web Push, email/SMS thật (chưa duyệt); nội dung thông báo phí (`S08`) |
| Bảng | `announcement`, `notice_delivery`, `staff_alert` (đúng DBML); `attachment` (nhóm FILES, tạo ở đây vì chưa lát nào tạo) | `fee_notice` (FK `announcement.fee_notice_id` để trống, không FK) |
| Cổng | `NotificationPort` (phát hành + cảnh báo nhân viên), xuất từ `modules/ntf/index.ts` | Nơi gọi ở S06, S07, S09, S10, S12, S14, S16 |
| Gói mới | **Không** | — |

Endpoint (api §8.10 + `GET /me/alerts`): `POST/GET /announcements`, `POST /announcements/{id}/approve`, `…/publish`, `…/correct`,
`GET …/deliveries`, `POST …/read`, `POST …/paper-posted`, `GET /me/notifications`, `GET /me/alerts`, `POST /me/alerts/{id}/read`,
`POST /residency-reviews` (api §8.2, action `residency.create`). Thêm (PROPOSAL, đối xứng `residencies/{id}/reject`):
`POST /announcements/{id}/reject`. Màn hình: UF-H4 (HC-12, HC-13), UF-R9 (RS-21), danh sách cảnh báo nhân viên, BQL duyệt thông báo.

## 2. Tài liệu cần đọc (chỉ các mục nêu)

| Tài liệu | Mục | Task |
|---|---|---|
| `docs/requirements/srs-v0.1.md` | FR-NTF-01…08, FR-RES-08; BR-731…738 | tất cả |
| `docs/design/sequence-detailed-v0.1.md` | §2 #07 (outbox thông báo), SEQ-OPEN (chụp người nhận, `max_delivery_attempts`) | S04-1, 2 |
| `docs/design/dbml/smart-apartment.dbml` | `announcement`, `notice_delivery`, `staff_alert`, `attachment`, enum `announcement_scope`, `delivery_status` | tất cả |
| `docs/design/api-contract-v0.1.md` | §3, §4, §5, §8.10, §8.2 dòng `residency-reviews` | tất cả |
| `docs/design/permission-matrix.json` | `announcement.*` (RES read_own; HC write/publish; BQL read_pending/approve) | tất cả |
| `docs/design/ui-flows-v0.1.md` | UF-H4, UF-R9 | S04-2, 3 |
| `docs/design/ui-motion-direction-v0.1.md` | §8 | web |
| `docs/analysis/success-criteria-v0.1.md` | SC-113 | nghiệm thu |
| Mã có sẵn | `platform/{jobs,events,approval,audit}`, `modules/res/people`, `files/`, `auth/policy` | tất cả |

## 3. Quy ước

| Đường dẫn | Nội dung |
|---|---|
| `apps/api/src/modules/ntf/**` | module NTF (L2): `announcement/`, `delivery/` (outbox, kênh mô phỏng), `alert/` (`staff_alert`, review), `notification.port.ts` |
| `apps/api/src/modules/res/people/audience.ts` | cổng đọc người nhận theo phạm vi (`AudiencePort`) + bản Pg; RES giữ SQL `residency`/`unit`, NTF chỉ gọi cổng. Cần cạnh `ntf → res` trong `scripts/deps/modules.cjs` (EXTRA, DN-1) |
| `apps/api/src/auth/staff-directory.ts` | `StaffDirectoryPort`: người dùng có vai trò hiệu lực trong tòa (đọc `role_assignment`); thay đổi AUTH ⇒ opus review |
| `apps/api/src/files/attachment.*` | `AttachmentPort` (gắn/liệt kê tệp theo chủ), checker `attachment.file_id` |
| `db/migrations/*_files_attachment.sql`, `*_ntf_notice.sql` | migration; đổi timestamp khi rebase nếu `main` có migration mới hơn |
| `apps/web/src/features/ntf/**` | RS-21, HC-12, HC-13, BQL duyệt, danh sách cảnh báo |

- Job payload chỉ chứa id (`assertIdOnlyPayload`); thông báo chứa tên/PII chỉ nằm trong DB, không vào log/audit/job (D-022).
- Ngày nghiệp vụ từ `Clock`; không `new Date()` trong miền.
- Nhánh `claude/s04-<n>-<chủ-đề>`; 3 PR theo task, merge tuần tự (PR sau rebase).

## 4. Gói mới

Không có.

## 5. Thứ tự

| Task | Phụ thuộc | PR | opus |
|---|---|---|---|
| T08-S04-1 | S01-2 (đã merge), L0A-4 | brief + migration + soạn/duyệt/phát hành/đính chính + `NotificationPort` + đính kèm | Có ở phần `StaffDirectoryPort` (AUTH) |
| T08-S04-2 | S04-1 | outbox gửi, trạng thái, kênh mô phỏng, thử lại, hộp thư cư dân (BE+FE) | Không |
| T08-S04-3 | S04-2, L0B-2 | `staff_alert`, `/me/alerts`, nhắc chưa đọc, đã dán giấy, FR-RES-08, FE staff | Không |

## 6. Từng task

### T08-S04-1 — Soạn, duyệt, phát hành, đính chính, `NotificationPort`

Soạn (`announcement.write`, `kind` `general`|`urgent`, phạm vi `project|building|floor|unit`, `valid_from/valid_until`, ≤ 5 tệp
`notice_attachment`). Phạm vi dự án cần vai trò global (AF-013); tòa/tầng/căn kiểm theo tòa của đối tượng (NT-B5, suy `building_id`
từ căn). `general` ⇒ `pending_approval` + `approval_request` (subject `announcement`, bước `BQL_HEAD`, người lập ≠ người duyệt luôn bật);
`urgent` ⇒ `draft`. `approve`/`reject` (BQL; từ chối cần lý do, `withdrawn`). `publish` chặn `general` chưa duyệt (409). Phát hành: khóa
hàng, chụp người nhận qua `AudiencePort`, ghi `notice_delivery`, `published_at`, audit, tất cả một giao dịch. `correct` (`action`:
`withdraw`|`correct`): thu hồi hoặc đính chính (tạo `kind=correction`, `corrects_announcement_id`, cùng người nhận đã chụp, gốc `withdrawn`,
không qua duyệt, có lý do, audit). `NotificationPort.announce(tx, …)` cho FEE/PAY/TKT/EMG/AMN/QR: phát hành ngay trong giao dịch người gọi
(`kind` `fee|adjustment|urgent|general`, phạm vi, tiêu đề/nội dung, `createdBy`); duyệt thuộc lát gọi (FR-FEE-07).
Nghiệm thu: FR-NTF-01, 02, 07, 08; SC-113 phần phạm vi; NT-A cho `announcement.*`.

### T08-S04-2 — Outbox gửi, trạng thái, kênh mô phỏng, thử lại

Kênh `in_app` ghi `sent` ngay lúc phát hành; `GET /me/notifications` đánh dấu `delivered`; `POST …/read` đặt `read`. Kênh `sim_external`:
job `ntf.deliver` (payload `announcement_id`) xử lý dòng `queued|failed` còn `attempts < 5`; adapter mô phỏng thất bại theo cấu hình
(`NTF_SIM_FAIL_PERCENT`, mặc định 0; test tiêm adapter) ⇒ `failed` + `last_error`, tăng `attempts`, enqueue lại có backoff; không bao giờ
ghi `sent` khi lỗi. Lịch `ntf.retry_sweep` hằng giờ bắt dòng bị bỏ sót; `ntf.expire_sweep` hằng ngày đặt `expired`.
`GET /announcements/{id}/deliveries` (HC): trạng thái từng người, lọc chưa đọc. FE: RS-21 (hộp thư, chưa đọc, đánh dấu đọc, tệp đính kèm),
HC-12 (soạn/danh sách), HC-13 (trạng thái gửi/nhận/đọc), BQL duyệt.
Nghiệm thu: FR-NTF-03, 04, 05; SC-113 (căn B không nhận thông báo nợ căn A; trạng thái riêng từng người; Đã gửi ≠ Đã đọc); job chạy hai
lần không nhân đôi; hết hiệu lực ⇒ vào lịch sử.

### T08-S04-3 — `staff_alert`, nhắc chưa đọc, đã dán giấy, nhắc rà soát

`NotificationPort.raiseStaffAlert(tx, { kind, objectType, objectId, buildingId|null, roles, slot })`: chọn người nhận qua
`StaffDirectoryPort` lúc tạo (vai trò hiệu lực hôm nay; `buildingId` null ⇒ chỉ vai trò global), `dedupe_key =
kind:object_type:object_id:slot:user_id`, `ON CONFLICT DO NOTHING`, chỉ id + loại. `GET /me/alerts` (chỉ dòng của người gọi), `POST
/me/alerts/{id}/read` (404 nếu không phải của mình). Job `ntf.unread_reminder` hằng ngày: thông báo đã phát quá 48 giờ còn người chưa đọc ⇒
cảnh báo `notice_unread` cho HC của tòa. `POST …/paper-posted` ghi `paper_posted_at/by` + audit. FR-RES-08: job `ntf.residency_review_check`
hằng ngày; mỗi tòa quá hạn (lần rà soát gần nhất + 3 tháng, chưa rà soát ⇒ đến hạn ngay) ⇒ cảnh báo `residency_review_due` cho HC tòa đó;
`POST /residency-reviews { building_id }` ghi audit `residency.review`, đóng cảnh báo mở của tòa.
Nghiệm thu: FR-NTF-06, FR-RES-08; người này không đọc cảnh báo người khác; chạy job hai lần không nhân đôi cảnh báo.

## 7. Điều kiện chung và điều kiện dừng

Giữ `slice-02-s01.md` §7. Thêm: `ntf → res` và `ntf → auth` là cạnh phụ thuộc đã ghi ở mục 3; mọi SQL chéo bảng đi qua cổng.
Dừng và hỏi: nội dung thông báo cần PII ngoài tên căn; kênh ngoài thật; đổi trạng thái APPROVED.

## 8. Câu hỏi mở và mặc định an toàn (PROPOSAL)

| # | Câu hỏi | Mặc định |
|---|---|---|
| Q1 | Chụp người nhận lúc nào (SEQ-OPEN)? | Lúc phát hành; không thêm người nhận sau |
| Q2 | `max_delivery_attempts`? | 5, hằng số trong NTF đến khi `S02` có khóa cấu hình |
| Q3 | Chu kỳ rà soát cư dân; "khi có thay đổi" của FR-RES-08? | 3 tháng (hằng số); chỉ định kỳ, chưa kích hoạt theo thay đổi |
| Q4 | Quy trình duyệt thông báo chung? | Soạn ⇒ `pending_approval`; BQL duyệt; HC phát hành; từ chối ⇒ `withdrawn`, soạn lại |
| Q5 | Đính chính có qua duyệt? | Không (sửa lỗi gửi nhầm), có lý do và audit |
| Q6 | Thêm `staff_alert.kind = notice_unread`, ngưỡng 48 giờ? | Có (cột `varchar`, ghi chú DBML cập nhật) |
| Q7 | Tệp đính kèm | Bảng `attachment` (nhóm FILES) + `AttachmentPort`; tối đa 5 tệp |
| Q8 | `StaffDirectoryPort` ở AUTH | Có, chỉ đọc; opus review |
| Q9 | Bảng tin cư dân | Chỉ thông báo có dòng `notice_delivery` của chính họ (FR-NTF-04) |

## 9. Điều kiện đóng `S04`

3 PR merged, CI xanh, không còn High/Medium; 9 FR có test; SC-113 đạt; `NotificationPort` được ghi rõ cho các lát sau.
