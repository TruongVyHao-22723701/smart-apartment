# Slice 03 — `S02`: cấu hình có hiệu lực theo ngày và đề nghị đổi cấu hình

**Trạng thái:** DRAFT 05/11/2026, Claude tự viết theo D-118 (không cần duyệt từng lát). D-002 đã gỡ cho `T08-S02-1…2` (D-118).
Mặc định ở mục 8 là PROPOSAL; mục nào chạm ASK (SR-11, quyền, PII, gói, chi phí) vẫn dừng chờ người dùng.
**Căn cứ:**
- `docs/plan/implementation-plan-v0.1.md` (Gate 4 APPROVED, D-085): §4 dòng `S02`, §6 khối `S02`, §7 dòng `T08-S02-1…2`.
- Mẫu: `slice-02-s01.md` (D-108). Quy ước `slice-00-l0a.md` §3 và `slice-01-l0b.md` §3 giữ nguyên.
- D-062, D-067 (vòng đời cấu hình), D-018 (bước BQT tắt), D-072/D-108 (mẫu duyệt), D-116/D-118.

**Người đọc:** agent implement và người review. Chỉ đọc tài liệu nêu ở mục 2.

## 1. Mục tiêu lát

Biểu phí, bộ bậc nước, hạn thanh toán, ngưỡng và hạn mức là cấu hình **có hiệu lực theo ngày**; thay đổi đi qua đề nghị–duyệt,
không hồi tố, không tính lại thông báo đã phát hành (SC-117). Các lát sau (S03, S05, S09, S11, S12, S06, S14, S17) đọc giá trị
qua một giao diện duy nhất `ConfigReader`, không đọc bảng cfg trực tiếp.

| Phạm vi | Có trong `S02` | Không có (lát khác) |
|---|---|---|
| Yêu cầu | FR-CFG-01 (giá trị tại ngày D = bản đã duyệt có `effective_from` lớn nhất ≤ D), FR-CFG-02 (đề nghị: người lập, người duyệt, căn cứ, audit trước/sau, chặn hồi tố) | Dùng giá trị trong phí/điện nước/QR (S05, S06, S09…) |
| Bảng mới | `config_key`, `config_change_request`, `water_tier_draft`, `config_value`, `water_tier`, `fee_type` (đúng DBML, nhóm `config`) | `billing_period` (S05), `fee_notice_line` (S06) |
| Gói mới | **Không** | — |
| Cấu hình duyệt | Bộ chuyển `separation_of_duties`/`bước BQT` đọc từ cấu hình **không làm** ở lát này (đụng Policy/auth, cần opus); giữ `DefaultApprovalSettings` | Lát nối cấu hình ↔ `ApprovalSettingsPort` (đề xuất sau S02, có opus) |

Endpoint (api §8.3, 7 endpoint): `GET /config/values`, `POST /config/change-requests` (Idem), `POST /config/change-requests/{id}/approve`,
`GET /config/water-tiers`, `GET /config/change-requests`, `GET /fee-types`, `PATCH /fee-types/{id}`.
Màn hình: UF-Q2 (QT-04 loại phí, QT-05 cấu hình `technical`), UF-B6 (BL-12 duyệt), UF-K6 (KE-12 đề nghị), UF-T2 (BT-02 mục cấu hình; chỉ hiện khi bước BQT bật).
Không làm `POST /billing-periods`, `/retention/run`, `/ai/a3/run` (QT-03, 06, 07 thuộc lát khác).

## 2. Tài liệu cần đọc (chỉ các mục nêu)

| Tài liệu | Mục | Dùng cho |
|---|---|---|
| `docs/requirements/srs-v0.1.md` | FR-CFG-01/02, NFR-09, SR-11, SR-12 | tất cả |
| `docs/design/dbml/smart-apartment.dbml` | enum `config_category`, `fee_type`, `config_key`, `config_change_request`, `water_tier_draft`, `config_value`, `water_tier`, TableGroup `config` | S02-1…2 |
| `docs/design/data-model-v0.1.md` | §3 (tra cứu tòa → dự án), §7 (quyền `sa_app`), append-only | S02-1 |
| `docs/design/api-contract-v0.1.md` | §3, §4, §5, §8.3 | S02-1…2 |
| `docs/design/security-design-v0.1.md` | §5 (action `config.*`), §8 (audit), §14 (NT-I5) | S02-1…2 |
| `docs/design/ui-flows-v0.1.md` | UF-Q2, UF-B6, UF-K6, UF-T2 | S02-2 |
| `docs/design/ui-motion-direction-v0.1.md` | §8 | S02-2 |
| Mã có sẵn | `platform/approval/` (`ApprovalPort`), `modules/res/space/`, `modules/res/people/residency.service.ts` (mẫu duyệt), `platform/clock`, `platform/audit`, `platform/idempotency` | S02-1…2 |

## 3. Quy ước

| Đường dẫn | Nội dung | Chủ |
|---|---|---|
| `apps/api/src/modules/cfg/**` | bảng cfg, `ConfigReader` (công khai qua `index.ts`), service, controller, DTO | Claude |
| `db/migrations/*_cfg_*.sql` | migration cfg | Claude |
| `db/seed/seed.mjs`, `db/seed/data.mjs` | giá trị nền tổng hợp (chỉ phần cfg); `config_key`, `fee_type` là dữ liệu tham chiếu nằm trong migration nên thêm vào `REFERENCE_TABLES` | Claude |
| `apps/web/src/features/config/**` | màn hình QT/BQL/KT/BQT | Claude |
| `tests/authz/fixtures/**` | bổ sung nếu thiếu cặp action | Claude |

- Module cfg ở L2: chỉ phụ thuộc `platform`, `auth`, `files`. FEE được import cfg (qua `index.ts`). Không SQL chéo bảng.
- Thời gian lấy từ `Clock.today()` (ngày nghiệp vụ VN), không `new Date()` hay `now()` DB trong logic miền.
- `config_value`, `water_tier`, `water_tier_draft` append-only (`sa_make_append_only`); `sa_app` chỉ SELECT, INSERT (data-model §7).
- File sinh (`schema.ts`, `openapi.json`, client) chạy lại lệnh, không sửa tay.

## 4. Gói và công cụ mới

Không có.

## 5. Thứ tự, làn, ranh giới PR

| PR | Task | Phụ thuộc | Ghi chú |
|---|---|---|---|
| PR1 | T08-S02-1 | `L0A` (đã đóng) | merge sớm: S03-1 và S05-1 chờ |
| PR2 | T08-S02-2 | PR1 | luồng đề nghị–duyệt + màn hình |

Một PR có migration sẵn sàng tại một thời điểm; trước khi merge: rebase `origin/main`, đổi timestamp migration sau migration mới nhất, chạy lại `db:types`, `openapi`, `api:client`.

## 6. Từng task

### T08-S02-1 — Bảng cấu hình, danh mục khóa, `ConfigReader` (PR1)

| | |
|---|---|
| Mục tiêu | Migration 6 bảng (enum `config_category`, append-only, GRANT theo data-model §7). Danh mục khóa `config_key` (SR-11) và `fee_type` là dữ liệu tham chiếu trong migration. `ConfigReader` (lớp trừu tượng xuất qua `modules/cfg/index.ts`, nhận `TxContext` để đọc cùng giao dịch của người gọi): `value(key, date, buildingId?)` trả bản có `effective_from` lớn nhất ≤ ngày (thử tòa trước, rồi cấp dự án); các hàm có kiểu `int/decimal/bool/text/duration`; `waterTiers(date)`; `feeTypes()`. Không cache, hoặc cache theo `(key, date)`. Endpoint đọc: `GET /config/values`, `GET /config/water-tiers`, `GET /config/change-requests`, `GET /fee-types`, `PATCH /fee-types/{id}` (bật/tắt, audit). Seed giá trị nền tổng hợp (có hồ sơ duyệt để lịch sử nhất quán) |
| Được sửa | `modules/cfg/**`, migration `*_cfg_*.sql`, `db/seed/**` (phần cfg), `app.module.ts` (đăng ký), file sinh |
| Nghiệm thu | FR-CFG-01: giá trị trước/sau ngày hiệu lực; đổi giá giữa kỳ không đổi chứng từ đã phát hành (test cấp đọc); `sa_app` không UPDATE/DELETE `config_value`/`water_tier` (kiểm quyền DB); NFR-09: không giá trị nghiệp vụ cứng; NT-A cho `config.fee.read`, `.write`, `.system` đạt |
| Dừng và hỏi | DBML thiếu cột cần cho màn hình (lệch thiết kế ⇒ CR) |

### T08-S02-2 — Đề nghị–duyệt cấu hình, màn hình (PR2)

| | |
|---|---|
| Mục tiêu | `POST /config/change-requests` (Idem): xác thực kiểu, `effective_from` ≥ ngày duyệt, nhóm `money` bắt buộc căn cứ, bộ bậc nước có `tiers[]` liên tục (không hở, không chồng). Khóa `technical` do QT (`config.system`) ghi trực tiếp vào `config_value` (không có `change_request_id`) kèm audit. Khóa lạ ⇒ coi `unclassified` ⇒ cần duyệt. Dùng `ApprovalPort` (`subjectType='config_change_request'`, bước `BQL_HEAD`); duyệt cuối ⇒ chèn `config_value` hoặc sao chép `water_tier_draft` ⇒ `water_tier` cùng giao dịch; người lập ≠ người duyệt khi công tắc bật; từ chối/rút dùng `cancelPending`. Nội dung đề nghị bất biến sau khi nộp. Màn hình: UF-Q2 (QT-04, QT-05), UF-K6 (KE-12), UF-B6 (BL-12), UF-T2 (chỉ khi bước BQT bật) |
| Được sửa | `modules/cfg/**`, `apps/web/src/features/config/**`, `App.tsx` (route), file sinh, `tests/authz/fixtures/**` |
| Nghiệm thu | FR-CFG-02; SC-117; NT-I5 (QT đổi trực tiếp `money`/`unclassified` bị chặn); người lập ≠ người duyệt (`SEPARATION_OF_DUTIES`); `technical` chỉ QT và có audit; hồi tố bị chặn; bậc nước hở/chồng bị từ chối; `approve_bqt` bị từ chối khi bước BQT tắt; trùng `(key, building, effective_from)` ⇒ 409 |
| Dừng và hỏi | Quy tắc duyệt khác D-062/D-067; cần gói mới |

## 7. Điều kiện chung và điều kiện dừng

- Không sửa `docs/design/*`, `permission-matrix.json`, SRS. Lệch thiết kế ⇒ dừng, đề xuất CR.
- Ràng buộc quan trọng (append-only, unique, bậc nước liên tục) có ở DB hoặc trong giao dịch duyệt, không chỉ ở giao diện.
- Dữ liệu tổng hợp (D-022). Audit/log không chứa PII.
- Không chạm khu vực song song: thông báo (S04), đổi mật khẩu bắt buộc (CR-004), sao lưu (L0B-4).
- **Kết thúc task:** PR đủ mục mẫu, checkpoint, một dòng `docs/plan/state-history.md` §1 + dòng Next của `STATE.md`.

## 8. Câu hỏi mở và mặc định an toàn (PROPOSAL)

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| Q1 | Danh mục khóa (SR-11): khóa nào thuộc `money`/`deadline`/`resident_rights`/`technical`? | Dùng tên đã có trong tài liệu: `fee.mgmt.unit_price_vnd_per_m2`, `fee.parking.*`, `fee.due_days` …; khóa chưa phân loại ⇒ `unclassified` (cần duyệt, D-067). Người dùng chốt danh mục `money` sau; lát sau tự thêm khóa bằng migration của mình |
| Q2 | Khóa `technical`: ghi trực tiếp hay đề nghị–duyệt? (UF-Q2 ghi "đề nghị–duyệt", D-062/DBML cho QT đổi trực tiếp có audit) | Theo D-062/DBML: QT ghi trực tiếp + audit; UF-Q2 ghi nhận lệch văn bản |
| Q3 | Khóa chưa có trong danh mục? | Coi `unclassified`, cần duyệt, không bắt căn cứ |
| Q4 | Định dạng kiểu `duration`? | Tập con ISO-8601 (`PT30M`, `P7D`); PROPOSAL |
| Q5 | Đổi kiểu của khóa giữa các phiên bản? | Chặn, so với bản gần nhất |
| Q6 | Giá trị nền (đơn giá, bậc nước, hạn) | Giả định tổng hợp A28/A29, ghi rõ trong seed; không phải số liệu thật |
| Q7 | Nối `ApprovalSettingsPort` (tách quyền, bước BQT) với cấu hình? | Để lát sau (đụng Policy/auth, cần opus); S02 giữ `DefaultApprovalSettings` (tách quyền BẬT, BQT TẮT) |

## 9. Checkpoint

- **Đã xong:** DRAFT brief `S02`: 2 task / 2 PR, phạm vi FR-CFG-01/02, danh sách endpoint, mặc định Q1–Q7.
- **Quyết định:** không ghi decision-log (mặc định nằm trong D-062/D-067/D-118).
- **Câu hỏi mở:** Q1 (danh mục SR-11 là ASK nếu chạm `money`), Q7.
- **Bước tiếp:** PR1 `T08-S02-1`.
