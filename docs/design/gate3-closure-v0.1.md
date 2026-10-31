# Đóng Gate 3 — v0.1 (Gate 3 APPROVED 30/10/2026, D-084)

**Trạng thái:** DRAFT · **Ngày:** 30/10/2026 · **Nhánh:** `claude/close-gate3` · **Phạm vi:** chỉ lập kế hoạch đóng Gate 3 theo [workflow §7.5](../plan/workflow-task-003-to-implementation.md). Tài liệu này không tự duyệt Gate 3; người dùng đã duyệt ngày 30/10/2026 (D-084, mục 7). **không** sửa thiết kế, SRS hay ADR; mọi cột "đề xuất"/"mặc định" là PROPOSAL, chưa áp dụng. Việc #5 `ui-flows` do session khác làm; mục phụ thuộc #5 ghi "chờ #5".

Nguồn đã đọc (theo mục): workflow §7.5; `docs/audit/01-findings.md`, `03-open-questions-and-remediation.md` (AF-003, AF-006, AF-009…AF-017); SRS §8 (SR-10…SR-14, vì audit không chứa SR-1x); security-design §16, §19–20; data-model §11–15; api-contract §10–12; sequence-detailed §3, §4, §9, §11–12; `docs/reviews/codex-task-007-*.md` (mục Needs the user/Next).

## 1. Tiêu chí Gate 3 (workflow §7.5)

Nhãn: ĐẠT / CHƯA / NGƯỜI DÙNG (cần người dùng làm hoặc quyết). Số FR hiện hành là **146** (SRS rev.1); workflow §7.5 và data-model §11 còn ghi 141 (xem mục 2, hàng "Số FR 141 vs 146").

| Tiêu chí | Trạng thái | Bằng chứng | Việc còn lại |
|---|---|---|---|
| TC1 Đủ năm đầu ra, DRAFT, có checkpoint | CHƯA (5/5 DRAFT; chờ Codex re-check #5: UI-RV-01…03) | `docs/design/data-model-v0.1.md` + `dbml/smart-apartment.dbml`; `security-design-v0.1.md`; `api-contract-v0.1.md`; `sequence-detailed-v0.1.md` + 8 `.puml` ở `puml/`; mỗi tệp có mục Checkpoint cuối | Chờ #5 `ui-flows` (session khác); kiểm checkpoint của #5 |
| TC2 Truy vết, ma trận FR → thiết kế, trace_lint 0 ERROR | CHƯA | Truy vết từng tài liệu: data-model §11, api §11 (phủ 146/146 trừ FR-AUTH-04/05 là quy tắc Policy), sequence §5; trace_lint chạy ở mục 6 | Ma trận gộp đã sinh: [fr-design-matrix-v0.1](fr-design-matrix-v0.1.md) (146/146 FR, `scripts/fr_matrix.py`, mục 4); sửa số 141 → 146 ở data-model §11 và workflow §7.5; chờ #5 cho cột màn hình |
| TC3 ERD: DBML nhập dbdiagram.io, đã xuất ảnh; thực thể → bảng; đủ thuộc tính | NGƯỜI DÙNG | DBML 74 bảng, parse `@dbml/core` 11.0.0 7 tệp OK (STATE rev.2); data-model §2 (ánh xạ thực thể → bảng), §3 hiệu lực, §5 sổ cái chỉ-thêm, §8 chỉ mục, §7 vai trò DB, §9 PII; chỉ có `diagrams/er-overview.html`, chưa có ảnh ERD xuất từ dbdiagram.io | Người dùng nhập thử và xuất ảnh (D-056); đồng bộ DBML với SEQ-F2/F3 (SQ-2); cột `building_id` theo AF-013 |
| TC4 Đồng thời và bất biến (QR giảm lượt, đặt tiện ích, phát lại kỹ thuật vs trùng nghiệp vụ, đảo giao dịch, outbox; ngày hiệu lực; nhập bù NFR-13; lưu tệp/khôi phục) | CHƯA (đặc tả gần đủ) | sequence §2 (8 bất biến kèm ca kiểm thử), seq-01…08; data-model §6, §10 (sao lưu, nhập bù); PoC và ca kiểm thử trên PostgreSQL thật NOT RUN | Đóng AF-009 (đảo có Dư có đã dùng); SEQ-F1…F6; ca phản ví dụ T2 của Codex; PoC dời sang lát 0 (mục 3, 5) |
| TC5 Bảo mật: ma trận → Policy, ca phủ định SC-109, sự kiện audit, PII theo cột, Kill Switch khớp ADR-P06/P15, D-050 | CHƯA (gần đạt) | security §5 (ma trận 145 action, 216 cặp, rev.2), §8 audit, §9 PII, §11 Kill Switch, §14 ca NT-A…I, §20 quy tắc rev.1; Codex #1/#2 7/7 YES | Đóng AF-012, AF-013, AF-014 (thiết kế); SC-109 chưa chạy thực; Codex re-check rev.1/rev.2 |
| TC6 Lựa chọn kỹ thuật có tiêu chí, bằng chứng, nhãn PROPOSAL; chưa cái nào duyệt trước Gate 3 | CHƯA | 6/6 có mục (mục 3 bên dưới); build frontend và thư viện QR ở `ui-flows-v0.1.md` §10 (PROPOSAL, bằng chứng mỏng) | Ghi điều kiện chốt (PoC ở lát 0) |
| TC7 Ranh giới: mục chưa duyệt không thành yêu cầu; Open Questions có mặc định | ĐẠT sơ bộ | data-model §13–14, security §17/§19, api §12–13, sequence §8–9 (mỗi mục có mặc định) | Kiểm lại sau khi sửa các FIX ở mục 2 và sau #5 |
| TC8 Review chéo (Codex), High/Medium đã xử lý, `check.ps1` đạt, decision-log cập nhật | CHƯA | `docs/reviews/codex-task-007-data-security.md` (7/7 YES), `-api.md` (re-check 3/4, API-RV-03 NO, rev.2 REV1-05 thêm đường đọc), `-sequence.md` (SQ-RV-01…08 ACCEPT, re-check chưa có) | Codex re-check rev.2 và PR #9; ghi declog quyết định 30/10/2026 (mục 5); chạy `scripts/check.ps1` ở bước đóng |
| TC9 Người dùng duyệt "APPROVED Gate 3" kèm danh sách lựa chọn kỹ thuật | NGƯỜI DÙNG | Chưa có | Người dùng nói rõ cụm duyệt, kèm lựa chọn được duyệt (điều kiện: chốt có điều kiện, PoC ở lát 0); ghi declog; sau đó mới TASK-008 |

## 2. Xử lý mục còn mở (chỉ đề xuất, chưa áp dụng)

Nhãn đề xuất: FIX = sửa DRAFT trước Gate 3; DEFER = dời sang lát N hoặc TASK-011; QUYẾT = cần người dùng. Nội dung ngắn lấy từ nguồn; mục không tìm thấy ghi UNKNOWN.

| Id | Nội dung ngắn | Ảnh hưởng | Đề xuất | Mặc định |
|---|---|---|---|---|
| AF-003 | P1. `replace` thông báo phí một người tự hủy/phát hành, bỏ lập ≠ duyệt, xung đột UNIQUE một phần, race với ghi thu. Audit §5 và api rev.1 ghi đã sửa (bản thay thế là dự thảo đi luồng duyệt); phần race dùng khóa chung theo căn (data-model rev.2 REV1-03) | Tiền, tách quyền | FIX (chỉ xác minh): Codex re-check; kiểm UNIQUE một phần ở DBML khớp bản thay dự thảo (UNKNOWN đã khớp chưa) | Coi là đã sửa, chờ re-check |
| AF-006 | Kết thúc cư trú: mốc ngày đã chốt ở SRS (D-065, D-070); còn mở thiết kế job `residency.apply_end` và mở rộng chuỗi thu hồi (`amenity_booking` tương lai, `move_request` chờ, `vehicle` chờ duyệt) | Quyền truy cập, quota tiện ích | FIX (thêm job và chuỗi thu hồi vào data-model §6/§15, sequence nếu cần) | Job idempotent, thu hồi theo từng quan hệ, kiểm 00:00 ngày sau `valid_to` (security §20) |
| AF-009 | Đảo giao dịch có phần Dư có đã `credit_apply` làm `unit_credit` âm; cũng còn OPEN ở sequence §12 | Tiền | QUYẾT (phương án) rồi FIX + ca test | Chặn đảo/`move_payment` khi phần `credit_in` đã tiêu, xử lý tay; phương án (b) bút toán thu hồi Dư có là tùy chọn sau |
| AF-010 | Đề nghị hoàn tiền chưa có đối tượng lưu khi chờ duyệt (`adjustment.kind` thiếu `refund`) | Tiền, API | FIX | `adjustment.kind = refund` (số tiền ≤ Dư có, chứng từ); duyệt cuối sinh `payment_txn kind=refund`; endpoint `POST /units/{id}/refund-requests` |
| AF-011 | Không có kênh cảnh báo cho nhân viên (FR-TKT-05, FR-MNT-07, FR-RES-08, FR-AMN-06, FR-AI-03) | Dữ liệu, API | FIX | Bảng `staff_alert` + `GET /me/alerts` |
| AF-012 | "Đúng ca" chưa mô hình hóa (FR-QR-02, FR-MNT-03) | Dữ liệu, QR | FIX theo mặc định + xác nhận AQ-09 | Ca = cửa sổ giờ trong `config_value`; không lịch trực theo người |
| AF-013 | Quy tắc cột `building_id` (N4) không khớp lược đồ: bảng con thiếu cột, cột nullable, `amenity_booking.building_id` nullable. Số liệu 18/9 bảng là của audit; số hiện tại UNKNOWN (chưa chạy lại script) | Phạm vi tòa, bảo mật | FIX; chạy lại script kiểm trước | Bảng liệt kê phạm vi qua bảng cha; `amenity_booking.building_id NOT NULL`; NULL = cấp dự án, chỉ vai trò `global` |
| AF-014 | Chưa có quy tắc ủy quyền cho id tham chiếu trong thân yêu cầu (tệp, cổng, ticket gốc) | Bảo mật (BOLA) | FIX | Quy tắc chung "id tham chiếu được Policy kiểm đọc + cùng phạm vi"; tệp chỉ gắn khi `uploaded_by = caller` và chưa gắn; `pass.building_id = gate.building_id`; thêm NT-B7/B8 |
| AF-015 | HC vừa tạo vừa duyệt quan hệ cư trú. 03 §5 ghi đã xử lý; security §20: HC lập, chỉ BQL duyệt (D-072), ca NT-D5 | Tách quyền | FIX (chỉ xác minh) | Coi là đã sửa, Codex re-check |
| AF-016 | Work order thiếu trạng thái hủy/tạm hoãn; giao lại ticket để WO mồ côi; SD-08 bắt QR thiết bị cho WO sửa chữa trong căn | State, quy trình | QUYẾT (AQ-10: đổi SD-08, change request mô hình); nếu chưa quyết kịp thì DEFER sang lát 3 (ticket + bảo trì) và ghi Open Question | Đồng ý thêm `on_hold`, `cancelled(reason)`; giao lại hủy WO mở; QR chỉ bắt buộc cho WO bảo trì có thiết bị |
| AF-017 | Ghi xuyên module trong một giao dịch DB mâu thuẫn quy tắc ranh giới module; sequence #4 chưa vẽ DAG phụ thuộc module (không thấy trong sequence-detailed) | Kiến trúc | FIX phần thiết kế (DAG + cổng "ngữ cảnh giao dịch" + luật CI); hỏi `opus-architect` trước; kiểm bằng PoC ở lát 0 | Trình xử lý sự kiện miền đồng bộ cùng giao dịch hoặc service công khai truyền `tx`; luật CI kiểm phụ thuộc |
| Mở SR-10 | Thời hạn xem lịch sử sau khi hết quan hệ (FR-RES-16) | Retention, PII | QUYẾT | Theo retention của loại dữ liệu (SRS §8) |
| Mở SR-11 | Danh mục khóa cấu hình theo nhóm `money`/`deadline`/`resident_rights`/`technical` | Cấu hình | DEFER sang lát 0/lát 2 (danh mục điền khi seed) | Khóa chưa phân loại xử lý như cần duyệt (D-067) |
| Mở SR-12 | Căn cứ biểu giá nước và phí trông giữ xe | Dữ liệu tổng hợp | DEFER sang TASK-011 (dữ liệu giả lập) | Ghi loại căn cứ, dữ liệu tổng hợp (A28, A29) |
| Mở SR-13 | Quy tắc kỳ đầu, kỳ chuyển lịch, kỳ bất thường (FR-FEE-09, FR-MTR-09) | Công thức phí | DEFER sang lát 2 (phí + chỉ số) | Không tự cấp định mức đầy đủ, không tự sinh tiền nước (D-076, D-077) |
| Mở SR-14 | Định mức nước theo nhân khẩu (per_person) | Phạm vi | DEFER (ngoài prototype) | Chỉ `per_meter` (D-076) |
| SEQ-F1 | data-model §6 "Phát hành kỳ: một job" lệch thiết kế job cha/con theo chunk | Tài liệu, job | FIX (cùng SQ-2) | Sửa data-model §6; thêm `parent_job_id` hoặc quy ước `dedupe_key` (sequence §12) |
| SEQ-F2 | DBML `fee_batch.status` dùng `notice_status`, không có trạng thái "đang phát hành"/tiến độ | DBML | FIX (cùng SQ-2) | Thêm trạng thái hoặc bảng tiến độ |
| SEQ-F3 | DBML `job_queue` thiếu chỉ mục reaper, `updated_at/finished_at`, cột kết quả | DBML | FIX (cùng SQ-2) | Thêm cột và chỉ mục `(locked_until) WHERE status='running'` |
| SEQ-F4 | Ngữ nghĩa `failed` vs `dead` (trùng SQ-4) | DBML, job | FIX | `failed` = lỗi nghiệp vụ không thử lại; `dead` = hết lần thử |
| SEQ-F5 | `dedupe_key UNIQUE` toàn cục: dọn `done` xóa chống trùng; job định kỳ cần slot | DBML, job | FIX | Key chứa slot/kỳ; không xóa `done` trước hạn khử trùng |
| SEQ-F6 | `adjustment` thiếu cột nối hai giao dịch `move_payment` | DBML, tiền | FIX (xác nhận) | Nối qua `ledger_entry.adjustment_id` + `approval_request`; xác nhận bằng Codex |
| SQ-1 | Hàng đợi: tự dựng hay pg-boss | Kiến trúc | DEFER chốt sang lát 0 (PoC); giữ `JobQueuePort` | PoC pg-boss trước; chỉ khi PoC không đạt mới tự dựng tối thiểu. **Kết quả (PoC-2, D-097 Q1, CR-003 A1):** pg-boss 12.38.0 không đạt điều kiện 5 (khử trùng sau `done`) và 7 (cha/con cộng dồn `result`); đã chọn dự phòng tự dựng `SKIP LOCKED` trên `job_queue` sau `JobQueuePort`; DBML giữ nguyên |
| SQ-2 | Đồng bộ DBML/data-model/API với SEQ-F1…F3: DBML (`fee_batch`, `job_queue`), data-model §6, api (trạng thái lô nếu cần, mã lỗi SQ-5), sau đó sinh lại view `dbml_split.py`, parse lại, Codex re-check | Đồng bộ | FIX trước Gate 3 | Có, ở rev kế tiếp (sequence §9) |
| SQ-3 | Cỡ chunk phát hành lô | Hiệu năng | DEFER sang lát 0/lát 2 (benchmark 10/50/100 trên ~1.000 căn tổng hợp) | 50 căn; UNKNOWN đến khi đo |
| SQ-4 | `failed` vs `dead` | DBML | FIX (= SEQ-F4) | Như SEQ-F4 |
| SQ-5 | Mã lỗi suy ra ở sequence §7.1 | API | FIX | Thêm vào api-contract §3 |
| SEQ-OPEN | Còn mở sequence §12: `parent_job_id`/trạng thái tổng hợp job cha; `receivable_id` đích bút toán đính chính; chụp người nhận thông báo lúc publish; `max_delivery_attempts`; n = 1 + guests (giả định); `locked_by` duy nhất/fencing trước khi chốt tự dựng | Thiết kế chi tiết | FIX phần thiết kế nhỏ; còn lại DEFER sang lát 4/lát 5 | Theo mặc định ghi tại sequence §12 |
| CODEX-RECHECK | Codex re-check rev.1/rev.2 (REV1-01…05) và PR #9 (SQ-RV-01…08); API-RV-03 còn "NO" ở lượt cũ, rev.2 ghi đã thêm đường đọc (UNKNOWN Codex xác nhận); API-08 (HC nhập biên bản nhà thầu) mặc định chỉ BQL | Cổng TC8 | Mở yêu cầu re-check sau khi các FIX trên xong; không tự đánh dấu verified | Reviewer dùng worktree riêng, ghim SHA |
| Số FR 141 vs 146 | Workflow §7.5 và data-model §11 vẫn ghi 141 FR; SRS rev.1 là 146 | Truy vết | FIX (câu chữ) | Sửa thành 146; workflow sửa qua cập nhật có ghi nhận |
| Mục khác UNKNOWN | Finding P3 và AF-018…AF-029 không nằm trong phạm vi đọc của tài liệu này | UNKNOWN | UNKNOWN: rà bảng 01-findings trước khi chốt | — |

Các bước FIX lên Gate 3 nhóm theo thứ tự đề xuất: (1) AF-009 chọn phương án; (2) SQ-2 + SEQ-F1…F6; (3) AF-006, AF-010…AF-014, AF-017 vào data-model/DBML/API/security; (4) re-check Codex; (5) #5; (6) ma trận FR.

## 3. Sáu lựa chọn kỹ thuật (PROPOSAL, chốt có điều kiện)

Theo quyết định người dùng 30/10/2026: PoC dời sang **lát 0**; Gate 3 chỉ duyệt lựa chọn **có điều kiện**, tức hướng chọn kèm cổng chấp nhận bằng PoC; chưa lựa chọn nào là APPROVED.

| Lựa chọn | Tài liệu nguồn | Khuyến nghị PROPOSAL hiện tại | Bằng chứng / UNKNOWN | Thực nghiệm cần làm | Nơi làm |
|---|---|---|---|---|---|
| ORM / migration | data-model §12.1 | Migration SQL-first có phiên bản + lớp truy vấn có kiểu mỏng (Kysely/node-pg-migrate hoặc tương đương); ORM đầy đủ chỉ nếu PoC chứng minh không drift | Bằng chứng mỏng. Prisma/Drizzle không khai báo EXCLUDE: SOURCE CLAIM từ options, chưa kiểm docs hiện hành. TypeORM: UNKNOWN. PoC NOT RUN | Trên PG 17 thật: migration tạo EXCLUDE chồng slot + EXCLUDE cư trú + GRANT; test vi phạm ràng buộc; `sa_app` bị từ chối UPDATE sổ cái; so sánh drift với ORM ứng viên | Lát 0 |
| Hàng đợi | sequence §3 (SQ-1) | Giữ `JobQueuePort`; PoC pg-boss trước; dự phòng tự dựng `SKIP LOCKED` trên `job_queue` | README pg-boss đọc 30/10/2026 (FACT: không ghi exactly-once, một người bảo trì); `migrate:false`/`createSchema:false` là SOURCE CLAIM. UNKNOWN: chạy được với vai không DDL | Migration bằng vai riêng + runtime `sa_app` không DDL; enqueue/complete cùng giao dịch nghiệp vụ; kill/reclaim; stale completion; benchmark chunk 10/50/100 | Lát 0 |
| Gói xác thực / phân quyền | security-design §16.1 | Tự lắp Policy trung tâm + Guard NestJS + phiên lưu DB; gói chính thức 0.1.x chỉ hỗ trợ nếu PoC phù hợp; ghim phiên bản | UNKNOWN: khả năng lưu phiên DB, mô hình phạm vi × ngày của gói (pre-1.0, bản đầu 29/09/2026, SOURCE CLAIM options). Thuật toán băm mật khẩu chưa chọn | Chạy ma trận NT-A trên Policy; phiên thu hồi và khóa sống sót khởi động lại; kiểm quan hệ cư trú theo ngày | Lát 0 (phiên + Policy + nhật ký là phần của lát 0) |
| Kiểm tra đầu vào / OpenAPI | api-contract §10.1 | `class-validator` + `class-transformer` + `@nestjs/swagger`; Zod chỉ nếu chia sẻ kiểu với frontend đáng giá | Tên gói/phiên bản chưa kiểm (UNKNOWN); tài liệu mặc định NestJS: SOURCE CLAIM chưa kiểm phiên bản | PoC 3 endpoint (ghi thu, quét QR, đặt tiện ích): sinh OpenAPI, lỗi 422 đúng định dạng api §3 | Lát 0 |
| Công cụ build frontend | `ui-flows-v0.1.md` (mục lựa chọn kỹ thuật); ADR §6 | **Vite + `@vitejs/plugin-react` + `vite-plugin-pwa`** (PROPOSAL) | FACT (registry npm 30/10/2026): Vite 8.3.5 hỗ trợ Node 22.12+, `vite-plugin-pwa` 2.0.0 (peer Workbox 7.4.1), cả hai MIT. UNKNOWN: Next.js/Rsbuild/Parcel, tích hợp Tailwind phiên bản hiện hành | Build chạy trên Node ≥ 22.12; manifest + service worker; Tailwind; cache Workbox | Lát 0 |
| Thư viện giải mã QR | `ui-flows-v0.1.md` (mục lựa chọn kỹ thuật); ADR | `BarcodeDetector` khi có, dự phòng **`zxing-wasm`**; `jsQR` làm đối chứng (PROPOSAL) | `BarcodeDetector` trên Safari iOS ghi 'Disabled by default' (SOURCE CLAIM, chưa kiểm kỹ). `jsQR` 1.4.0 không có bản từ 2021 (FACT). `zxing-wasm` 3.1.6 ngày phát hành UNKNOWN. `qr-scanner`/`html5-qrcode`/`@zxing/*` chưa đánh giá | ≥ 20 mã QR thật (in giấy, màn hình, ánh sáng yếu) trên iPhone và Android, camera PWA qua HTTPS | Lát 0 |

## 4. Phương pháp ma trận FR → thiết kế gộp (đã sinh 30/10/2026)

Đề xuất tệp đầu ra: `docs/design/fr-design-matrix-v0.1.md`, sinh bằng script (đề xuất `scripts/fr_matrix.py`, chưa tạo). **Làm sau khi #5 xong** để có cột màn hình.

| Cột | Nguồn | Cách lấy |
|---|---|---|
| Yêu cầu (146 FR, đợt) | SRS rev.1 | Quét mã `FR-xxx-nn` ở các hàng định nghĩa FR; lấy đợt 1–5 |
| Bảng | data-model §11 | Mở rộng cột "FR phủ" dạng `FR-RES-01…15` thành từng mã; kèm cột bảng chính |
| Endpoint | api-contract §8 | Cột FR của từng endpoint, đảo thành FR → danh sách endpoint |
| Sequence | sequence-detailed §5 + `.puml` | Đối chiếu bảng truy vết tổng hợp; chỉ FR có sequence |
| Màn hình | #5 `ui-flows` (chờ #5) | Cột FR/SC của bảng màn hình |
| Ghi chú / lý do trống | tay + danh sách ngoại lệ | FR chỉ là quy tắc Policy (FR-AUTH-04, FR-AUTH-05, FR-AUTH-02/03/06, FR-RES-15 theo các tài liệu hiện có) ghi "Policy: security §5" thay vì endpoint/bảng |

Kiểm tra bắt buộc của script: (1) tập FR sinh ra bằng đúng tập FR trong SRS (146), không thừa, không thiếu; (2) mỗi FR có ít nhất một trong bảng/endpoint/sequence/màn hình, hoặc nằm trong danh sách ngoại lệ có lý do; script in danh sách FR trống và thoát lỗi nếu còn FR trống chưa có lý do; (3) ô đầu tiên mỗi hàng đặt tiền tố chữ ("Yêu cầu: …") để `trace_lint` không coi là định nghĩa; (4) đối chiếu mã FR cũ/mới giữa data-model (141) và SRS (146), liệt kê FR mới của CR-001 (FR-RES-16, FR-MTR-09, FR-PAY-18, FR-EMG-05, FR-AI-16) có mặt đủ; (5) chạy `trace_lint` và `check.ps1` sau khi sinh.

## 5. Quyết định người dùng 30/10/2026 (đã nhận qua chat; đã ghi: QD-a = D-079, QD-b = D-080)

| Mục | Nội dung | Ràng buộc kèm theo |
|---|---|---|
| QD-a Phạm vi MVP đề xuất | Đợt 1 (L1–L9, V1, U1) là bản demo tối thiểu bắt buộc; đợt 2–5 làm thêm theo thời gian | Vẫn không tự cắt FR (D-009, D-013); 146 FR giữ trong thiết kế; mọi phạm vi cắt do người dùng quyết từng lát |
| QD-b PoC dời lát 0 | PoC (ORM với EXCLUDE; pg-boss với vai DB không DDL) dời sang lát 0; chốt lựa chọn kỹ thuật có điều kiện ở Gate 3 | Cổng chấp nhận ở mục 3; nếu PoC không đạt, mở lại lựa chọn (hàng đợi: tự dựng tối thiểu); không cài gói bên thứ ba khi chưa có đồng ý |

Đã ghi declog: D-079 và D-080. Hệ quả: TC6 chuyển từ "có bằng chứng PoC" sang "có cổng chấp nhận và nơi làm".

## 5A. Tiến độ xử lý mục còn mở (cập nhật 30/10/2026, nhánh claude/gate3-money-security)

| Mục | Tình trạng | Ghi chú |
|---|---|---|
| Nhóm 1: SQ-2, SEQ-F1…F6, SQ-4, SQ-5, số FR 146 (data-model §11) | ĐÃ SỬA, chờ Codex re-check | PR #12 |
| AF-009 | ĐÃ SỬA (D-081): chặn đảo khi `credit_in` đã tiêu, mã `CREDIT_ALREADY_APPLIED`; phương án thu hồi Dư có (DM-08) DEFER | data-model §5.3.1, seq-04 |
| AF-010 | ĐÃ SỬA: `adjustment kind=refund`, `POST /units/{id}/refund-requests` thay `POST /payments/{id}/refund` (API-09) | api §9.4a |
| AF-011 | ĐÃ SỬA: bảng `staff_alert`, `GET /me/alerts`, `POST /me/alerts/{id}/read` | DBML 75 bảng, 200 endpoint |
| AF-012 | ĐÃ SỬA (AQ-09): ca = khóa `shift.<mã>` trong `config_value` | ca rỗng = cả ngày (ASSUMPTION) |
| AF-013 | ĐÃ SỬA: `amenity_booking.building_id` NOT NULL; bảng con liệt kê phạm vi qua bảng cha (§4A); bảng chưa có quy tắc 22 → 0 | chạy lại kiểm bằng script |
| AF-014 | ĐÃ SỬA: quy tắc id tham chiếu, NT-B7/B8/B9 | security §3, §20.1 |
| AF-006 | ĐÃ SỬA: job `residency.apply_end`/`sweep_end`, chuỗi thu hồi, NT-C7; xe chờ duyệt → `rejected` | data-model §4.1 |
| AF-017 | ĐÃ SỬA, 3 mặc định đã xác nhận (D-082; vẫn PROPOSAL đến Gate 3): DAG module, ba cơ chế A/B/C, `approval_request` sang nhóm `platform`; công cụ CI UNKNOWN | data-model §6A; 3 mặc định chờ xác nhận |
| AF-016 / AQ-10 | MỘT PHẦN: DBML/design + CR-002 DRAFT (`docs/requirements/change-request-cr-002-v0.1.md`), **chờ APPROVED CR-002** trước khi áp vào SRS/SD-08 | `wo_status` thêm `on_hold`, `cancelled` |
| Mở SR-10 | ĐÃ GHI đề xuất theo retention (D-081); trần thời gian xem (SEC-10) chờ quyết | security §20.1 |
| AF-003, AF-015 | Chỉ xác minh, chờ Codex | — |
| Mở SR-11…SR-14, SQ-1, SQ-3 | DEFER (lát 0/2/TASK-011) như bảng §2 | — |

Còn cần người dùng/Codex: DM-09/SEC-09 (KT/TQ theo tòa có thấy hàng chờ cấp dự án không), CR-002, xác nhận 3 mặc định AF-017, Codex re-check toàn bộ, #5, ma trận FR gộp.

## 5B. Disposition đề xuất cho mục audit còn UNKNOWN (30/10/2026; PROPOSAL, chưa quyết)

Theo review Codex Gate 3, các mục sau chưa có disposition. Đề xuất dưới đây theo mặc định của audit `03-open-questions-and-remediation.md`; chưa xác minh lại pháp lý AF-028.

| Mục | Nội dung | Đề xuất | Mặc định |
|---|---|---|---|
| AF-018 / AQ-08 | Khoản thu của người ở mới khi căn còn nợ người ở trước | DEFER sang lát 2 (phí + thu); cần người dùng chốt nghiệp vụ trước khi cài đặt | Giữ nợ gắn căn (D-026), cảnh báo khi đổi quan hệ, cho chỉ định khoản trước khi áp thứ tự mặc định |
| AF-025 | Đếm QR hoạt động tính cả pass hết hạn hoặc hết lượt (giới hạn FR-QR-04) | FIX nhỏ ở lát 5 (QR + tiện ích): chỉ đếm `status=active` và còn hạn, còn lượt | Như đề xuất; ghi ca kiểm |
| AF-027 / AQ-12 | Đơn vị quota đặt tiện ích | DEFER sang lát 5 | Theo căn |
| AF-028 / AQ-11 | Lưu và xóa PII, nhật ký chỉ-thêm; căn cứ pháp lý | DEFER sang TASK-011 (đánh giá); không tuyên bố tuân thủ | Ẩn danh hóa `person` thay vì xóa; ghi SOURCE CLAIM thứ cấp (A27) |
| AF-029 | Liên kết người nộp và lịch sử | Đã có `payment_payer_link` và nhánh `history.read_own`; không tự đóng toàn audit | Giữ |
| AF-019…AF-024, AF-026, P3 | Chưa đọc trong lượt này | UNKNOWN: rà `01-findings.md` từng mục trước khi trình Gate 3 | Gán FIX/DEFER sau khi rà |

## 7. Phê duyệt Gate 3 (30/10/2026, D-084)

Người dùng đã merge PR #15, #16 và duyệt Gate 3 qua chat. Phạm vi duyệt: bộ thiết kế TASK-007 làm đường cơ sở cho TASK-008; sáu lựa chọn ở mục 3 duyệt **có điều kiện** (cổng chấp nhận bằng PoC ở lát 0, D-080).

| Ngoại lệ ghi nhận lúc duyệt (chưa đóng) | Nơi xử lý |
|---|---|
| ERD ảnh từ dbdiagram.io chưa xuất (TC3) | Người dùng; không chặn TASK-008 |
| Codex chưa re-check G3-RV-01, SQ-RV-03, AF-023, G3-RV-02, G3-RV-03 | `docs/reviews/codex-task-007-gate3.md` (cột Re-check) |
| AF-019…AF-024, AF-026, P3 chưa rà | Rà trước hoặc trong lát tương ứng của TASK-008 |
| PostgreSQL thật, PoC, SC-109 chưa chạy | Lát 0 |
| CR-002, AQ-08, AQ-11, AQ-12, SEC-10, DM-09 chưa duyệt | Còn là PROPOSAL; không cài đặt như đã quyết |

Mọi trạng thái CHƯA/NGƯỜI DÙNG ở mục 1 được đọc cùng bảng ngoại lệ này. Duyệt Gate 3 không cho phép viết mã (D-002 chỉ gỡ cho thiết kế).

## 6. Checkpoint

- **Đã xong:** bảng 9 tiêu chí, bảng xử lý mục còn mở (AF-003, AF-006, AF-009…AF-017, SR-10…SR-14, SEQ-F1…F6, SQ-1…SQ-5, SEQ-OPEN, CODEX-RECHECK, hàng 141 vs 146), bảng 6 lựa chọn kỹ thuật, phương pháp ma trận FR. Không sửa tài liệu nào khác.
- **Quyết định:** không có APPROVED mới; QD-a/QD-b là USER DECISION 30/10/2026 (D-079, D-080).
- **Chưa làm/UNKNOWN:** #5 ui-flows (đã merge, chờ Codex re-check); ERD ảnh dbdiagram.io (người dùng); PoC mọi lựa chọn (lát 0); lựa chọn build frontend và thư viện QR; ma trận FR; trạng thái hiện tại của AF-018…AF-029 và P3; chạy lại script phạm vi tòa.
- **Đã quyết (D-081, 30/10/2026: dùng mặc định):** AF-009, AQ-09, AQ-10, SR-10 theo cột mặc định ở mục 2; còn lại để quyết: sửa số 141 → 146 đã làm ở workflow, data-model §11 chưa sửa. **Câu hỏi cũ (đã trả lời):** phương án AF-009; AQ-09 (ca); AQ-10 (đổi SD-08/WO); SR-10; sửa số 141 → 146 ở workflow §7.5; cho phép Codex re-check rev.2 và PR #9 sau khi sửa SEQ-F/SQ-2.
- **Bước tiếp:** áp các FIX sau khi người dùng đồng ý; ma trận FR đã sinh; Codex re-check; người dùng "APPROVED Gate 3" kèm danh sách lựa chọn có điều kiện; rồi TASK-008.
- **Đã duyệt:** Gate 3 APPROVED, D-084 (mục 7). Bước tiếp: TASK-008 lập kế hoạch triển khai theo lát; Codex re-check; ERD ảnh.
