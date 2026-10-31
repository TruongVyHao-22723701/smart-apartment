# Slice 02 — `S01`: không gian, cư dân, quan hệ cư trú

**Trạng thái:** APPROVED 31/10/2026 (D-107): người dùng duyệt brief và mặc định Q1–Q7 ở mục 9.
D-002 được gỡ cho `T08-S01-1…4`; mỗi task bắt đầu khi đủ phụ thuộc (`S01-3` sau `L0B-2`). PR `S01` do người dùng merge.
**Căn cứ:**
- `docs/plan/implementation-plan-v0.1.md` (Gate 4 APPROVED, D-085): §4 bảng 3.2 dòng `S01`, §6 khối `S01`, §7 dòng `T08-S01-1…4`.
- Mẫu brief đã duyệt: `slice-00-l0a.md` (D-089) và `slice-01-l0b.md` (D-101). Quy ước §3, §7 của hai brief đó giữ nguyên; brief này chỉ ghi phần khác.
- `docs/poc/poc-results-v0.1.md` § Bàn giao cho lát sau (D-097); `AGENTS.md` § Active constraints.

**Người đọc:** agent implement và người review; Thành viên A/B theo D-090. Agent chỉ đọc tài liệu nêu ở mục 2.

## 1. Mục tiêu lát

Hành chính (HC) khai báo tầng → căn (tòa có sẵn từ seed, AF-026), tạo cá nhân và quan hệ cư trú; Trưởng/phó BQL duyệt hoặc từ chối (D-072);
cư dân đăng nhập chỉ thấy căn của mình; kết thúc quan hệ thu hồi quyền app từ 00:00 ngày sau `valid_to` (Asia/Ho_Chi_Minh);
hết mọi quan hệ thì chỉ còn chế độ lịch sử chỉ đọc (`RS-23`). Thay stub `ResidencyReader` của `L0A-6` bằng bản đọc DB thật.

| Phạm vi | Có trong `S01` | Không có (lát khác) |
|---|---|---|
| Yêu cầu | FR-RES-01, 02, 03, 04, 05, 06, 09, 10, 16; FR-AUTH-03 (10 FR, plan bảng 3.2) | FR-RES-07 nợ theo căn (`S07`); FR-RES-08 nhắc rà soát (`S04-3`); FR-RES-11…15 xe/thẻ (`S03`) |
| Yêu cầu: FR-RES-05 | Quyền app hết theo ngày (Policy); job `residency.apply_end`, `residency.sweep_end`; phát `ResidencyEnded` cùng giao dịch, registry handler **rỗng** + test hợp đồng | Handler thu hồi QR/`move_request` (`S14`), đặt tiện ích (`S12`), xe/thẻ (`S03`) |
| Yêu cầu: FR-RES-10 | Ngày kết thúc hồi tố bắt buộc `retro_end_reason`; chạy ngay trong giao dịch | Đề nghị tạo điều chỉnh phí (`S08`, chưa có thông báo phí) |
| Yêu cầu: FR-RES-16 | Khung `GET /me/history` + phần cư trú (quan hệ, căn, ngày của chính mình) | Nguồn lịch sử ticket, đặt chỗ, QR, thông báo, giao dịch đã xác minh: mỗi lát chủ thêm vào khung |
| Bảng mới | `unit`, `person`, `residency` (đúng DBML); FK `user_account.person_id`, `role_assignment.unit_id/building_id` | `vehicle`, `card`, `access_pass`, … |
| Gói mới | **Không** | — |

Endpoint (api §8.2, chỉ phần không gian, người, quan hệ): `GET /buildings`; `GET/POST /units`, `PATCH /units/{id}`;
`GET/POST /persons`, `GET/PATCH /persons/{id}`; `GET/POST /residencies`, `POST /residencies/{id}/approve|reject|end`,
`PATCH /residencies/{id}/tenancy-note`; `GET /me/history`. **Không** làm `POST /residency-reviews` (FR-RES-08, `S04-3`)
và `GET /units/{id}/debt-history` (FR-RES-07, `S07`).
Màn hình: UF-H1 (HC-01…HC-05; HC-06 rà soát ở `S04-3`), UF-B7 (BL-13), UF-R1 (RS-02 chọn căn), UF-R11 (RS-23).

## 2. Tài liệu cần đọc (chỉ các mục nêu)

| Tài liệu | Mục | Dùng cho task |
|---|---|---|
| `docs/requirements/srs-v0.1.md` | FR-RES-01…06, 09, 10, 16; FR-AUTH-03; BR-101…110, EX-101…107, EX-302 | tất cả |
| `docs/design/data-model-v0.1.md` | §4, §4.1 (apply_end, sweep_end, chuỗi thu hồi), §4A (phạm vi tòa), §6 (thứ tự khóa), §6A (cơ chế B sự kiện cùng giao dịch, C job), §9 (PII) | S01-1…3 |
| `docs/design/dbml/smart-apartment.dbml` | `project`, `building`, `unit`, `person`, `residency`, enum `residency_type`/`residency_status`, `approval_request` (subject `residency`) | S01-1…3 |
| `docs/design/api-contract-v0.1.md` | §3 (lỗi), §4 (phân trang), §5 (idempotency), §8.2 (các dòng nêu ở mục 1) | S01-1…4 |
| `docs/design/security-design-v0.1.md` | §3 (Policy), §5 (action `unit.*`, `person.*`, `residency.*`, `history.read_own`), §8 (audit), §9 (PII theo vai trò, D-103), §14 (NT-B1/B2/B3/B5/B6, NT-C1/C2/C3/C7, NT-D5), §20 (D-072) | S01-2…4 |
| `docs/design/permission-matrix.json` | các action trên (chỉ đọc) | S01-1…4 |
| `docs/design/ui-flows-v0.1.md` | §2 (shell RES), UF-H1, UF-B7, UF-R1, UF-R11 | S01-4 |
| `docs/analysis/success-criteria-v0.1.md` | SC-102, SC-109; DEMO-07; §7 DS-1 | S01-1, S01-4 |
| Mã có sẵn | `apps/api/src/auth/policy/` (`ResidencyReader`, `InMemoryResidencyReader`), `platform/approval/`, `platform/events/`, `platform/jobs/` (`JobScheduler` từ `L0B-2`), `db/seed/` | S01-1…3 |

## 3. Quy ước

Giữ `slice-00-l0a.md` §3 và `slice-01-l0b.md` §3. Phần thêm (PROPOSAL):

| Đường dẫn | Nội dung | Chủ |
|---|---|---|
| `apps/api/src/modules/res/space/**` | `unit`, đọc `project`/`building` | A |
| `apps/api/src/modules/res/people/**` | `person`, `residency`, `ResidencyReader` thật, `ResidencyEnded`, job `residency.*` | A |
| `apps/api/src/modules/res/history/**` | `GET /me/history` và giao diện nguồn lịch sử | B (S01-4) |
| `db/migrations/*_res_*.sql` | migration RES, chuỗi migration do A giữ | A |
| `db/seed/**` | thay giữ chỗ `unit_id`/`person_id` bằng FK thật; tầng/căn DS-1 | A sửa ở S01-1/S01-2 (Q2) |
| `apps/web/src/features/res/**` | HC-01…05, BL-13, RS-02, RS-23 | B (S01-4) |

- Module RES nằm ở L2 (data-model §6A): chỉ phụ thuộc `platform` và giao diện `auth`; module khác đọc cư trú qua `ResidencyReader`, không SQL chéo bảng (`deps:check`).
- Ngày nghiệp vụ lấy từ `Clock` (`today()`); so sánh `valid_from`/`valid_to` kiểu `date`, `valid_to` tính bao gồm.
- Nhánh `claude/s01-<n>-<chủ-đề>` / `codex/s01-<n>-<chủ-đề>`; review ở `docs/reviews/<người-review>-s01-<n>.md`.

## 4. Gói và công cụ mới

Không có. Dùng gói đã có trên `main`. `btree_gist` đã được tạo ở migration `20261030150000_platform_append_only.sql`.

## 5. Thứ tự và làn

| Task | Phụ thuộc (plan §7) | Làn | opus |
|---|---|---|---|
| T08-S01-1 | `L0A` (đã đóng, D-106) | A | Không |
| T08-S01-2 | S01-1 | A | **Đề xuất có** (Q6: thay `ResidencyReader` của Policy là thay đổi phân quyền) |
| T08-S01-3 | S01-2, `L0B-2` (PR #68 merge) | A | Có (plan) |
| T08-S01-4 | S01-3 merge (B nhận module RES phần đọc) | B | Không |

Song song: làn B làm `L0B-11` → `L0B-1` (queue L0B) trong lúc A làm S01-1…3. Một PR có migration sẵn sàng merge tại một thời điểm.
`L0B-1` (quản trị tài khoản) cần FK `user_account.person_id` của S01-2 nếu nó tạo cá nhân: B chờ S01-2 merge hoặc chỉ gắn `person_id` có sẵn.

## 6. Từng task

### T08-S01-1 — Không gian: tầng, căn; tòa từ seed (làn A)

| | |
|---|---|
| Mục tiêu | Bảng `unit` theo DBML (`floor`, `code`, `area_m2_x100`, `area_type`, `occupancy_status`; unique `(building_id, code)`); `GET /buildings` (đọc, AF-026: không có endpoint ghi dự án/tòa), `GET/POST /units`, `PATCH /units/{id}` lọc tòa/tầng, phạm vi tòa theo §4A; giá trị `area_type`, `occupancy_status` theo Q4; audit ghi tạo/sửa căn; seed DS-1 (tầng, căn/tầng tham số hóa, có căn thiếu diện tích để thử EX-302 sau); FK `role_assignment.unit_id` |
| Được sửa | `modules/res/space/**`, migration `*_res_unit.sql`, `db/seed/**` (phần căn), đăng ký module trong `app.module.ts`, `openapi.json` + client sinh |
| Nghiệm thu | FR-RES-01 AC (căn đúng tòa/tầng; thiếu loại diện tích được lưu, chặn ở phát hành phí là `S06`); nhân viên một tòa không đọc/ghi căn tòa khác (404 gộp, NT-B); NT-A cho action `unit.*` vẫn đạt; `db:reset` hai lần cho cùng dữ liệu |
| Dừng và hỏi | DBML thiếu cột cần cho UF-H1 (lệch thiết kế ⇒ CR) |

### T08-S01-2 — Cá nhân, quan hệ cư trú, duyệt; `ResidencyReader` thật (làn A)

| | |
|---|---|
| Mục tiêu | Bảng `person`, `residency` theo DBML: CHECK `valid_to >= valid_from`, ràng buộc tổng hợp `(unit_id, building_id)`, `EXCLUDE` chủ chồng (data-model §4), không quyền DELETE; FK `user_account.person_id`. `POST /persons` (Idem), `GET/PATCH /persons/{id}` che PII theo vai trò (security §9, D-103; PII không vào audit); `POST /residencies` tạo `pending` + `approval_request` (subject `residency`, một bước BQL); `approve`/`reject` (lý do bắt buộc) qua `ApprovalService`, người lập ≠ người duyệt **luôn bật** (D-072, Q5); `PATCH /residencies/{id}/tenancy-note` (FR-RES-09, không gọi dịch vụ ngoài); `GET /residencies`. Cài `ResidencyReader` đọc DB thay `NoResidencyReader`; chạy lại test Policy L0A-6 với bản thật. Seed: thay giữ chỗ `person_id`/`unit_id` bằng dòng thật, mỗi cư dân seed một quan hệ `active` |
| Được sửa | `modules/res/people/**` (trừ phần kết thúc), migration `*_res_person_residency.sql`, `auth/auth.module.ts` (chỉ chỗ provide `ResidencyReader`), `db/seed/**`, `openapi.json` + client |
| Nghiệm thu | FR-RES-02, 03, 06, 09, FR-AUTH-03 AC; NT-C2 (`pending`/`rejected` không quyền app); NT-C3 (hai chủ chồng không ghi chú ⇒ lỗi ràng buộc DB, có ghi chú ⇒ được); NT-D5 (HC tự duyệt ⇒ 403); NT-B1/B2/B3/B5/B6 (cư dân căn A đoán mã căn B ⇒ không lộ tồn tại); NT-A đủ cặp; người nhiều căn thấy đủ căn ở RS-02 |
| Dừng và hỏi | Policy cần đổi hợp đồng `ResidencyReader`; quy tắc chồng quan hệ khác SRS |

### T08-S01-3 — Kết thúc, hồi tố, job thu hồi, `ResidencyEnded` (làn A, + opus)

| | |
|---|---|
| Mục tiêu | `POST /residencies/{id}/end` (Idem): `valid_to < hôm nay` (kể cả hồi tố, bắt buộc `retro_end_reason`) ⇒ `ended` + phát `ResidencyEnded(tx)` trong cùng giao dịch; `valid_to >= hôm nay` ⇒ giữ `active`, enqueue `residency.apply_end` (`dedupe_key = residency.apply_end:{id}:{valid_to}`, `run_at` = 00:00 ngày `valid_to + 1` giờ VN). Handler `apply_end`: khóa hàng, đọc lại, no-op nếu đã đổi. Lịch `residency.sweep_end` hằng ngày trên `JobScheduler` (đăng ký trong `onModuleInit`). Đổi chủ/thuê: quan hệ mới `replaces_residency_id`. Định nghĩa `ResidencyEnded` ở L0 (`platform/events`), registry handler rỗng + test hợp đồng (handler lỗi ⇒ hoàn tác cả yêu cầu); `approval_request` chờ của quan hệ bị hủy. Audit job `actor_user_id = NULL`, `residency.end_applied` |
| Được sửa | `modules/res/people/**` (phần kết thúc), `platform/events/**` (chỉ thêm kiểu sự kiện), migration nếu cần chỉ mục |
| Nghiệm thu | FR-RES-04, 05 (phần quyền app), 10; NT-C1 và NT-C7 phần quyền app (QR, đặt chỗ, xe ở lát sau); biên giờ VN 23:59:59 / 00:00:00 / 00:00:30 bằng `FixedClock`; job chạy hai lần không đổi; sweep bắt quan hệ quá hạn mà job mất; lỗi giữa chuỗi ⇒ hoàn tác toàn bộ; tài khoản không bị khóa khi còn quan hệ hiệu lực ở căn khác (D-065, D-070); không có thao tác xóa |
| Dừng và hỏi | Cần pool riêng cho worker (L4-18); handler phải gọi ngược publisher |

### T08-S01-4 — Lịch sử chỉ đọc, NT-C, giao diện cư trú (làn B)

| | |
|---|---|
| Mục tiêu | `GET /me/history` (`history.read_own`): khung nguồn lịch sử (giao diện `HistorySource`, mỗi lát chủ đăng ký nguồn của mình) + nguồn cư trú (quan hệ của chính mình, căn, ngày); số dư ảnh chụp tại `valid_to` chờ `S07`. FE: HC-01…05, BL-13, RS-02, RS-23 (shell duy nhất khi hết mọi quan hệ, ui-flows §2). DEMO-07 phần cư trú |
| Được sửa | `modules/res/history/**`, `apps/web/src/features/res/**`, `openapi.json` + client, test E2E nếu `L0B-13` phần 1 đã có |
| Nghiệm thu | FR-RES-16 AC phần cư trú; NT-C bộ cư trú; không thấy dữ liệu sau `valid_to` hay của cư dân mới; người còn căn khác vào RS-23 từ Thêm → Lịch sử; trần thời gian xem theo Q7 |
| Dừng và hỏi | Hiển thị dữ liệu của lát chưa có (để trống, không giả) |

## 7. Điều kiện chung và điều kiện dừng

Giữ `slice-00-l0a.md` §7 và `slice-01-l0b.md` §7, thêm:
- Không sửa `docs/design/*`, `permission-matrix.json`, SRS. Lệch thiết kế ⇒ dừng, đề xuất CR.
- Ràng buộc nghiệp vụ quan trọng (chủ chồng, không xóa, phạm vi tòa) giữ ở DB, không chỉ ở service.
- Dữ liệu tổng hợp (D-022); log và audit không chứa họ tên, SĐT, email.
- **Kết thúc task:** PR đủ mục, checkpoint, một dòng `docs/plan/state-history.md` §1 + dòng Next của `STATE.md`. Người dùng merge.

## 8. Điều kiện đóng `S01`

- 4 PR merged, CI xanh, review/re-check xong, không còn High/Medium.
- 10 FR có test ở lát chủ; NT liệt kê ở mục 6 đạt; NT-A đủ cặp với `ResidencyReader` thật.
- `ResidencyEnded` có registry và test hợp đồng; `sweep_end` chạy theo lịch.
- Người dùng xác nhận DEMO-07 phần cư trú.

## 9. Cần người dùng duyệt (đã trả lời 31/10/2026: Q1–Q7 theo mặc định, D-107)

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| Q1 | Gỡ D-002 cho `T08-S01-1…4`? | Gỡ cho 4 task, mỗi task bắt đầu khi đủ phụ thuộc (mục 5). Ghi decision-log khi duyệt |
| Q2 | Làn A sửa `db/seed/**` (chủ B) để thay giữ chỗ `unit_id`/`person_id` bằng FK thật và thêm tầng/căn DS-1? | Có, trong S01-1/S01-2; dữ liệu tổng hợp, B review |
| Q3 | Đường ghi dự án/tòa (AF-026)? | Seed + endpoint đọc; không có màn hình tạo tòa ở MVP (2 tòa cố định) |
| Q4 | Giá trị `area_type`, `occupancy_status` (DBML chỉ ghi `varchar`, chưa liệt kê)? | `area_type`: `thong_thuy`, `tim_tuong` (ví dụ có trong DBML); `occupancy_status`: `vacant`, `occupied`, `renovating`. CHECK ở DB, thêm giá trị bằng migration. PROPOSAL, chưa xác minh quy định |
| Q5 | Tách người lập/duyệt quan hệ phụ thuộc cấu hình (FR-AUTH-04) hay luôn bật? | Luôn bật cho quan hệ cư trú (D-072 ghi không điều kiện); một bước BQL, không có bước BQT |
| Q6 | Thêm opus review cho S01-2? | Có (thay `ResidencyReader` của Policy) |
| Q7 | Trần thời gian xem lịch sử (SEC-10)? | Chưa áp trần ở S01-4 vì chỉ có nguồn cư trú; mỗi nguồn sau áp trần theo retention loại dữ liệu của nó (D-081, SR-10) |

## 10. Checkpoint

- **Đã xong:** DRAFT brief `S01`: phạm vi 10 FR, ranh giới với `S03`/`S04`/`S07`/`S08`/`S12`/`S14`, tệp được sửa, nghiệm thu theo FR/NT, làn và opus.
- **Phát hiện:** UF-H1 có HC-06 (rà soát, FR-RES-08) và api §8.2 có `debt-history` (FR-RES-07) nhưng plan giao cho `S04`/`S07` ⇒ để ngoài `S01`; DBML chưa liệt kê giá trị `area_type`/`occupancy_status` (Q4); DBML đã có `residency` trong `approval_request.subject_type` ⇒ dùng lại `ApprovalService` của `L0A-7`.
- **Quyết định:** không có. Không ghi decision-log.
- **Câu hỏi mở:** Q1–Q7 ở mục 9.
- **Bước tiếp:** người dùng trả lời Q1–Q7 → ghi decision-log → `T08-S01-1` (làn A). `S01-3` chờ PR #68 (`L0B-2`) merge.
- **Cập nhật 31/10/2026:** người dùng duyệt theo mặc định (D-107); `AGENTS.md` § Active constraints thêm mục `S01`.
