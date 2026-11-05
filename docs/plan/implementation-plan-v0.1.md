# Kế hoạch triển khai theo lát — v0.1 (TASK-008, trình Gate 4)

**Trạng thái:** Gate 4 APPROVED 30/10/2026 (D-085); các ASK ở mục 14 dòng 10 vẫn chờ duyệt riêng · **Ngày:** 30/10/2026
**rev.1 (30/10/2026):** thêm 4 task (`L0A-15` nền giao diện, `L0B-11` HTTPS demo, `L0B-12` rà ASVS, `L0B-13` E2E), log có cấu trúc ở `L0A-3`, bảng NFR → lát (10.4), phụ lục A use case → lát.
**rev.2 (05/11/2026, DR-18, theo D-116/D-117/D-118; chỉ cộng thêm):** `S20` bị CẮT (D-117; còn 19 lát nghiệp vụ, 142 FR); thêm workstream `DEP` (image, deploy VPS, backup), `PAY-LIVE` (VietQR + SePay: chờ DR-06…09), `MOB` (TWA sau M2), `UXE` (đánh giá UX 5–8 người), `REL` (tài liệu, kịch bản bảo vệ); mốc M0 online staging · M1 thu phí end-to-end (mock) · M2 nghiệm thu đợt 1 trên staging · M3 đợt 2–3 · M4 hardening và diễn tập khôi phục · M5 RC đóng băng 02/12/2026; bảo vệ ≈ 05/12/2026. Lịch và chi tiết: `docs/plan/kickoff-review-v0.1.md` §C.9; thứ tự cắt §13 bỏ hàng 1 (`S20` đã cắt).
**Nhánh:** `claude/task-008-plan` (tách từ `main` @ `2f85b73`, sau PR #17) · **Phạm vi:** chỉ lập kế hoạch. Không mã,
không cài gói, không build, không sửa SRS/ADR/`docs/design/*`/DBML/script/`AGENTS.md`.
**Nhãn:** FACT · SOURCE CLAIM · ASSUMPTION · PROPOSAL · APPROVED DECISION (theo `AGENTS.md`). Mọi hạng mục kế hoạch
là PROPOSAL cho đến Gate 4. Không có quyết định APPROVED mới trong tài liệu này.

---

## 1. Tóm tắt và giả định

**Tóm tắt (PROPOSAL).**
- **22 lát:** lát 0 = `L0A` (tối thiểu để bắt đầu an toàn, gồm PoC-1…4, PoC-7 và phần build của PoC-5) + `L0B` (hoàn thiện theo nhu cầu lát
  sau, gồm PoC-6 QR và phần PWA của PoC-5); 20 lát nghiệp vụ `S01`…`S20` theo đợt D-079: đợt 1 = `S01`…`S13`, đợt 2 = `S14`–`S15`,
  đợt 3 = `S16`–`S18`, đợt 4 = `S19`, đợt 5 = `S20`.
- **80 task** (`T08-<lát>-<n>`), mỗi task là một PR review được trong một lượt; kích thước tương đối S/M/L, không ngày tuyệt đối.
- **Phủ FR:** 146/146 FR có đúng một lát chủ (kiểm bằng script, mục 3.4); 5 FR "không cần mã riêng" vẫn có lát kiểm chứng.
- **Critical path:** `L0A` (CI → migration + vai DB → nền L0 → phiên → Policy) → `S01` cư trú → `S03`/`S05` → `S06-2…4`
  phát hành phí → `S07-3` → `S08` điều chỉnh/đảo/đính chính/đóng sổ → `S13` nghiệm thu đợt 1 (mốc kiểm tra của người dùng,
  success-criteria §8.2). Lõi sổ cái PAY (`S06-1`) làm sớm để ghi thu (`S07`) chạy song song (mục 8.1).
- **Hai làn song song** (một người chủ mỗi làn): làn A giữ critical path (cư trú, chỉ số, phát hành phí, điều chỉnh,
  tiện ích); làn B cấu hình, xe/thẻ, thông báo, ghi thu, ticket/sự cố/bảo trì, khung giao diện (mục 8).
- **Bắt đầu sau Gate 4:** người dùng gỡ D-002 cho `L0A` và đồng ý danh sách gói của PoC → TASK-009 cho `L0A` →
  `T08-L0A-1` (mục 15).

**Giả định (mọi dòng chưa xác minh).**

| Id | Giả định | Nhãn | Hệ quả nếu sai |
|---|---|---|---|
| AS-01 | Nhóm 2 người gọi là **Thành viên A** (Integration Owner, thiên BE/DB, giữ chuỗi migration và Policy) và **Thành viên B** (thiên FE, seed, kiểm thử E2E). Tên (D-090, 30/10/2026): A = Trương Vỹ Hào, B = Nguyễn Nhật Minh Quang; thế mạnh, số giờ/tuần chưa có; D-045 ghi kỹ năng nhóm UNKNOWN | USER DECISION (tên) + ASSUMPTION (vai) | Đổi người chủ làn ở mục 7; không đổi thứ tự lát |
| AS-02 | **Merge Approver = người dùng** (workflow TASK-008/010: "PR do bạn merge"). Nếu người dùng cũng là A hoặc B, thành viên còn lại là người review người | FACT (workflow) + ASSUMPTION (vai trò) | — |
| AS-03 | Agent implement mặc định là **Codex**, review chéo là **Claude Code** (workflow TASK-010); đảo vai được theo task | PROPOSAL | Đổi cột agent ở mục 7 |
| AS-04 | Kích thước: **S** = một phiên agent, review < 1 giờ; **M** = 1–2 phiên, review 1–2 giờ; **L** = ≥ 3 phiên, phải xem xét tách. Điểm tương đối S=1, M=2, L=4 chỉ để so sánh tải | ASSUMPTION | Ước lượng lại sau `L0A` bằng số liệu thật |
| AS-05 | Môi trường của agent (Docker, PostgreSQL 17, Node ≥ 22.12) **chưa kiểm**; `T08-L0A-1` phải xác minh trước | UNKNOWN | Nếu Codex không chạy được Docker: test DB chạy ở máy người hoặc CI |
| AS-06 | GitHub Actions dùng được cho repo private; hạn mức phút miễn phí là SOURCE CLAIM chưa kiểm (D-054: điều kiện gói GitHub UNKNOWN) | UNKNOWN | CI chạy cục bộ bằng `scripts/check.ps1` + lệnh test, ghi bằng chứng vào PR |
| AS-07 | Sáu lựa chọn kỹ thuật chỉ được duyệt **có điều kiện** (D-084); tên gói/phiên bản chốt ở PoC | APPROVED DECISION (có điều kiện) | PoC không đạt ⇒ mở lại lựa chọn, dùng dự phòng ở mục 5.3 |
| AS-08 | Báo cáo "chỉ số bất thường" ở đợt 1 (FR-AUD-03, SC-114) dùng ngoại lệ của MTR (số giảm bị chặn, thiếu chỉ số, thay đồng hồ); cờ A3 thêm ở `S18` | ASSUMPTION | Nếu cần A3 ở đợt 1 thì `S18` lên trước `S13` |

## 2. Nguồn, ràng buộc đã duyệt, blocker mở

### 2.1. Nguồn đã đọc (theo mục)

`AGENTS.md`; `docs/plan/STATE.md`; `research/decision-log.md` (D-009, D-013, D-045, D-053, D-079…D-084);
`docs/design/gate3-closure-v0.1.md` §1–§7; `docs/design/fr-design-matrix-v0.1.md` (nguồn truy vết chính; chạy lại
`python scripts/fr_matrix.py --check` ngày 30/10/2026: exit 0, 146 FR, 200 endpoint); `docs/analysis/success-criteria-v0.1.md`
§2–§3, §4, §7, §8; `docs/design/data-model-v0.1.md` §6, §6A, §7, §9, §10; `security-design-v0.1.md` §14;
`sequence-detailed-v0.1.md` §1–§2; `api-contract-v0.1.md` §8 (đếm endpoint theo nhóm); `ui-flows-v0.1.md` §2;
`docs/audit/01-findings.md` (dòng AF-019…AF-026); `docs/reviews/codex-task-007-gate3.md` (mục mở);
`docs/plan/workflow-task-003-to-implementation.md` TASK-008…011; SRS §5 (danh sách FR, đợt), §6 (NFR).
Không đọc `research/orginal/`; không nghiên cứu lại kiến trúc.

### 2.2. Ràng buộc đã duyệt dùng trong kế hoạch

Danh sách đầy đủ ở `AGENTS.md` § Active constraints; ở đây chỉ nêu hệ quả cho kế hoạch.

| Quyết định | Hệ quả cho kế hoạch |
|---|---|
| D-053 (Gate 2, ADR-P01…P15) | React + TS + Tailwind PWA; NestJS modular monolith; một PostgreSQL; Docker Compose; GitHub Actions; AI Gateway, External LLM OFF, Kill Switch |
| D-084 (Gate 3) | Bộ thiết kế `docs/design/` là đường cơ sở; 6 lựa chọn kỹ thuật có điều kiện, cổng PoC ở lát 0 |
| D-079 | Đợt 1 bắt buộc, đợt 2–5 theo thời gian; là **thứ tự**, không cắt FR |
| D-080 | PoC ở lát 0, có tiêu chí đạt và dự phòng |
| D-009, D-013 | Không tự cắt; mục 13 chỉ là PROPOSAL |
| D-022 | Chỉ dữ liệu tổng hợp; không PII/ảnh ra AI ngoài |
| D-050, D-074 | Vai trò Kill Switch (`L0B`) |
| D-081…D-083 | Hướng thiết kế đã chọn (AF-009 chặn đảo, ca = cửa sổ giờ, SR-10, FEE→PAY một chiều, `approval_request` ở `platform`, đảo tái phân loại) |
| D-002 / D-054 | Chưa được viết mã: mọi task ở mục 7 chỉ bắt đầu khi người dùng ra lệnh |

### 2.3. Blocker và mục mở lúc bắt đầu (30/10/2026)

Mục nào chặn lát nào thì chặn **lát đó** (hoặc một nhánh của lát), không chặn cả kế hoạch.

| Mục | Nội dung ngắn | Lát bị chặn (mức) | Ai gỡ | Mặc định đề xuất (PROPOSAL; người dùng duyệt trước lát tương ứng, ghi decision-log khi duyệt) |
|---|---|---|---|---|
| D-002 | Chưa có lệnh viết mã | Mọi lát (toàn bộ) | Người dùng | — (điều kiện tiên quyết, mục 15) |
| Gói bên thứ ba | Chưa có đồng ý cài gói (D-084) | `L0A` | Người dùng (Gate 4, mục 14) | Danh sách gói đề xuất trình cùng TASK-009 cho `L0A` |
| CR-002 | WO `on_hold`/`cancelled`; QR thiết bị chỉ bắt buộc cho WO bảo trì có thiết bị (SD-08) | `S09` (nhánh giao lại ticket), `S11`, `S15` (một phần) | Người dùng duyệt CR-002 | Cài theo SRS/SD-08 hiện hành; trạng thái mới để sau cổng "chờ CR-002" (task điều kiện) |
| Codex re-check G3-RV-01 (High) | FIFO sau đảo có thể làm Dư có âm | `S08` (`T08-S08-3`) | Codex re-check + người dùng | Làm `S08-1`, `S08-2`, `S08-4` trước, giữ `S08-3` đến khi 13 ca §5.3.1 được re-check |
| Codex re-check AF-023 (High) | Idempotency phải gắn người dùng + endpoint | `L0A` (`T08-L0A-3`) | Codex re-check | Cài theo NT-J1…J6 (security §14) |
| Codex re-check SQ-RV-03 (High, ngữ nghĩa UML) | `break` lồng trong seq-02 | `S12` (chỉ tài liệu) | Claude sửa .puml qua PR riêng | Ngữ nghĩa cài đặt: 409 ⇒ rollback toàn bộ, không audit |
| G3-RV-02/03 (Medium) | Kiểm của `fr_matrix.py` | Không lát nào | — | `--check` đã kiểm tệp đầu ra (chạy 30/10/2026, exit 0) |
| Mục mở SR-11 | Danh mục khóa cấu hình | `S02` (seed) | Thành viên A đề xuất, người dùng duyệt khóa `money` | Khóa chưa phân loại xử lý như cần duyệt (D-067) |
| Mục mở SR-12 | Căn cứ biểu giá nước/phí xe | Không chặn (dữ liệu tổng hợp) | TASK-011 | Giá trị giả định gắn nhãn (A28, A29) |
| Mục mở SR-13 | Kỳ đầu/chuyển lịch/bất thường | `S06` (`FR-FEE-09` ca biên), `S08-4` | Người dùng | Không tự cấp định mức, không tự sinh tiền nước (D-076, D-077) |
| Mục mở SR-14 | Định mức theo nhân khẩu | Không (ngoài prototype) | — | Chỉ `per_meter` |
| SQ-1 | Hàng đợi pg-boss hay tự dựng | `L0A` (PoC-2) | Kết quả PoC | Dự phòng `SKIP LOCKED` sau `JobQueuePort` — **đã chốt: tự dựng** (PoC-2, D-097 Q1) |
| SQ-3 | Cỡ chunk phát hành | `S06-4` | Benchmark trong `S06-4` | 50 căn |
| SEQ-OPEN | Trạng thái job cha; đích bút toán đính chính; chụp người nhận lúc publish; `max_delivery_attempts`; n = 1 + khách | `S06`, `S08`, `S04`, `S12` | Tác giả lát, theo mặc định sequence §12 | Mặc định sequence §12 |
| DM-09 / SEC-09 | KT/TQ theo tòa có thấy hàng chờ chưa định danh cấp dự án | `S07-2` | Người dùng | Mặc định đề xuất ở gate3-closure §5A (D-082) |
| SEC-10 | Trần thời gian xem lịch sử | `S01-4` | Người dùng | Theo retention loại dữ liệu (D-081, SR-10) |
| AF-018 / AQ-08 | Thu của người ở mới khi căn còn nợ cũ | `S07-1` (một nhánh) | Người dùng | Nợ gắn căn (D-026), cảnh báo, cho chỉ định khoản |
| AF-019…AF-024, AF-026, P3 | Chưa rà disposition | Gắn lát: AF-020 → `S05`, `S11`, `S14`; AF-021 → `S05`, `S12`; AF-022 → `S07`; AF-023 → `L0A`; AF-024 → `L0A`; AF-026 → `S01`, `S11`, `S14`, `S20`; AF-019 → `L0A` (số cặp do script sinh); P3 → rà đầu lát liên quan | Tác giả lát rà ở bước "sẵn sàng" của lát; người dùng duyệt nếu là ASK | Mặc định cột "Đề xuất" của `01-findings.md` |
| AF-025 | Đếm QR hiệu lực tính cả pass hết hạn | `S14-1` | Tác giả lát | Đếm `valid_until > now() AND remaining_uses > 0` |
| AF-027 / AQ-12 | Đơn vị quota tiện ích | `S12-2` | Người dùng | Theo căn |
| AF-028 / AQ-11 | Xóa/ẩn danh PII | Không chặn (TASK-011) | Người dùng | Ẩn danh hóa `person`, không tuyên bố tuân thủ |
| Mục chưa duyệt | MFA/TOTP, LLM provider/budget, Payload Approval Policy, Web Push (RPO/RTO đã duyệt 31/10/2026, D-098) | Không lát nào cài như đã quyết | Người dùng | Đặt sau cổng "chờ duyệt" (mục 13) |
| Bộ ảnh OCR | 100–200 ảnh có quyền sử dụng (SC-404) | `S19` (toàn bộ) | Người dùng/nhóm | Không có ⇒ ghi "không đánh giá" |
| ERD ảnh dbdiagram.io | TC3 | Không chặn | Người dùng | — |
| Ghi chú thiết kế DN-1 | data-model §6A: bảng cấm cạnh cùng lớp nhưng hình vẽ có NTF → RES (L2 → L2); `S04` dùng cạnh này | `S04` (không chặn) | Người dùng xác nhận; sửa §6A qua PR thiết kế | Cho phép NTF → RES chỉ đọc qua `ResidencyReader` |
| Ghi chú thiết kế DN-2 | `project`/`building` thuộc nhóm `space` (RES, L2) nhưng phạm vi vai trò ở AUTH (L1) cần tham chiếu | `L0A-2` (không chặn) | Người dùng xác nhận ở Gate 4 | Bảng mốc tạo ở `L0A-2`; module RES sở hữu từ `S01` |
| Ghi chú thiết kế DN-3 | `asset_qr` thuộc TableGroup `maintenance` ở DBML nhưng data-model §11 và ma trận xếp vào nhóm QR | `S15` (không chặn) | Chủ thiết kế đồng bộ tài liệu | `S15` làm trong MNT theo DBML |
| Ghi chú thiết kế DN-4 | PoC-2 đạt với pg-boss ⇒ `job_queue` của DBML/data-model đổi, tức đổi đường cơ sở Gate 3 | `L0A-4` | Người dùng (CR) | Không sửa DBML trong lát; trình CR ở `L0A-13`. **Không phát sinh:** PoC-2 không đạt với pg-boss (CR-003 A1) |
| Mẫu thời gian 2 thành viên | AS-01 | Phân công (không chặn thứ tự) | Người dùng | "Thành viên A/B" |

## 3. Thứ tự đợt theo D-079 và phủ 146 FR

### 3.1. Tổng hợp đợt → lát → số FR

Đợt lấy từ SRS rev.1 qua `fr-design-matrix` (không đặt lại). `L0A`/`L0B` mang FR nền của đợt 1 và FR-AI-16 (đợt 3) vì
Kill Switch là hạ tầng ADR-P15 cần có trước mọi lát AI (đặt sớm là thứ tự, không đổi đợt của FR).

| Đợt (SRS) | Lát | Số FR | Ghi chú |
|---|---|---|---|
| 1 | `L0A` | 7 | khung xác thực, Policy, nhật ký |
| 1 | `L0B` | 2 | quản trị tài khoản, retention |
| 1 | `S01`…`S13` | 102 | lõi L1–L9, V1, U1 |
| 2 | `S14`, `S15` | 12 | Q1–Q3 |
| 3 | `L0B` (FR-AI-16), `S16`…`S18` | 16 | A1–A3, Kill Switch |
| 4 | `S19` | 3 | A4 OCR, có điều kiện SC-404 |
| 5 | `S20` | 4 | IoT giả lập |
| **Tổng** | 22 lát | **146** | đợt 1 = 111 FR |

### 3.2. FR → lát chủ (mỗi FR đúng một lát chủ)

Lát chủ là nơi FR được cài và nghiệm thu; lát khác có thể thêm phần tích hợp (ghi ở cột "Ghi chú").

| Lát | Đợt | FR (lát chủ) | Số | Ghi chú tích hợp |
|---|---|---|---|---|
| `L0A` | 1 | FR-AUTH-01, FR-AUTH-02, FR-AUTH-04, FR-AUTH-05, FR-AUTH-06, FR-AUD-01, FR-AUD-02 | 7 | FR-AUD-02: khung + sự kiện nền; mỗi lát thêm sự kiện của mình vào DoD |
| `L0B` | 1, 3 | FR-AUTH-07, FR-AUD-06, FR-AI-16 | 3 | FR-AI-16 thuộc đợt 3, làm trước `S16` |
| `S01` | 1 | FR-RES-01, FR-RES-02, FR-RES-03, FR-RES-04, FR-RES-05, FR-RES-06, FR-RES-09, FR-RES-10, FR-RES-16, FR-AUTH-03 | 10 | FR-RES-05: handler thu hồi thêm ở `S03`, `S12`, `S14`; FR-RES-10 phần điều chỉnh phí ở `S08` |
| `S02` | 1 | FR-CFG-01, FR-CFG-02 | 2 | — |
| `S03` | 1 | FR-RES-11, FR-RES-12, FR-RES-13, FR-RES-14, FR-RES-15 | 5 | FR-RES-13 cấp `VehicleCountReader` cho `S06` |
| `S04` | 1 | FR-NTF-01, FR-NTF-02, FR-NTF-03, FR-NTF-04, FR-NTF-05, FR-NTF-06, FR-NTF-07, FR-NTF-08, FR-RES-08 | 9 | FR-RES-08 là job nhắc rà soát của NTF đọc qua `ResidencyReader` (giữ DAG: NTF → RES) |
| `S05` | 1 | FR-MTR-01, FR-MTR-02, FR-MTR-03, FR-MTR-04, FR-MTR-05, FR-MTR-06, FR-MTR-07, FR-MTR-08 | 8 | — |
| `S06` | 1 | FR-FEE-01, FR-FEE-02, FR-FEE-03, FR-FEE-04, FR-FEE-05, FR-FEE-06, FR-FEE-07, FR-FEE-08, FR-FEE-09, FR-FEE-10, FR-FEE-11 | 11 | gồm lõi sổ cái PAY (`T08-S06-1`) |
| `S07` | 1 | FR-PAY-01, FR-PAY-02, FR-PAY-03, FR-PAY-04, FR-PAY-05, FR-PAY-06, FR-PAY-07, FR-PAY-08, FR-PAY-09, FR-PAY-10, FR-RES-07 | 11 | FR-RES-07 nghiệm thu qua DEMO-07; FR-PAY-03 phần tự bù Dư có khi phát hành cài ở `S06-1`/`S06-4` |
| `S08` | 1 | FR-PAY-11, FR-PAY-12, FR-PAY-13, FR-PAY-14, FR-PAY-15, FR-PAY-16, FR-PAY-17, FR-PAY-18, FR-MTR-09 | 9 | FR-MTR-09 do FEE điều phối (data-model §6A cơ chế A) |
| `S09` | 1 | FR-TKT-01, FR-TKT-02, FR-TKT-03, FR-TKT-04, FR-TKT-05, FR-TKT-06, FR-TKT-07, FR-TKT-08, FR-TKT-09, FR-TKT-10 | 10 | — |
| `S10` | 1 | FR-EMG-01, FR-EMG-02, FR-EMG-03, FR-EMG-04, FR-EMG-05 | 5 | FR-EMG-03 dùng khung ngoại tuyến `L0B` |
| `S11` | 1 | FR-MNT-01, FR-MNT-02, FR-MNT-03, FR-MNT-04, FR-MNT-05, FR-MNT-06, FR-MNT-07, FR-MNT-08, FR-MNT-09 | 9 | quét QR thiết bị thêm ở `S15` |
| `S12` | 1 | FR-AMN-01, FR-AMN-02, FR-AMN-03, FR-AMN-04, FR-AMN-05, FR-AMN-06, FR-AMN-07, FR-AMN-08, FR-AMN-09 | 9 | FR-AMN-06 đọc `DebtSummaryReader` (cài ở `S06-1`) |
| `S13` | 1 | FR-AUD-03, FR-AUD-04, FR-AUD-05, FR-AUD-07 | 4 | FR-AUD-03: mục "lượt QR" thêm ở `S14`, "thất thoát nước" ở `S18` |
| `S14` | 2 | FR-QR-04, FR-QR-05, FR-QR-06, FR-QR-07, FR-QR-08, FR-QR-09, FR-QR-10, FR-QR-11, FR-QR-12 | 9 | — |
| `S15` | 2 | FR-QR-01, FR-QR-02, FR-QR-03 | 3 | — |
| `S16` | 3 | FR-AI-01, FR-AI-02, FR-AI-03, FR-AI-04, FR-AI-05, FR-AI-06 | 6 | Gateway dùng chung cho `S17`…`S19` |
| `S17` | 3 | FR-AI-07, FR-AI-08, FR-AI-09, FR-AI-10, FR-AI-11 | 5 | — |
| `S18` | 3 | FR-AI-12, FR-AI-13, FR-AI-14, FR-AI-15 | 4 | — |
| `S19` | 4 | FR-OCR-01, FR-OCR-02, FR-OCR-03 | 3 | — |
| `S20` | 5 | FR-SIM-01, FR-SIM-02, FR-SIM-03, FR-SIM-04 | 4 | — |

### 3.3. FR không cần mã riêng (vẫn có lát kiểm chứng)

| Yêu cầu | Lý do không cần mã riêng | Kiểm chứng ở |
|---|---|---|
| Yêu cầu: FR-AUTH-05 | Quy tắc Policy: BQT chỉ có action đọc tổng hợp và bước duyệt đã bật trong ma trận (security §5); không endpoint riêng (ma trận FR) | `L0A` NT-A1 + NT-D4 |
| Yêu cầu: FR-AMN-09 | Yêu cầu phủ định: không có endpoint/tích hợp mở cửa | `S12` rà soát danh mục endpoint |
| Yêu cầu: FR-QR-12 | Biện pháp nằm ở FR-QR-04/06/07; phần còn lại là mục hạn chế luận văn (SC-208) | `S14` (mục hạn chế, R) |
| Yêu cầu: FR-EMG-04 | Nội dung tĩnh trên màn hình (kênh khẩn chính là điện thoại trực) | `S10` UI |
| Yêu cầu: FR-FEE-11 | Nhãn cố định trên mẫu thông báo phí | `S06` UI + test hiển thị |

### 3.4. Kiểm phủ bằng script

Kiểm 30/10/2026 bằng script tạm (không đưa vào repo) đọc bảng 3.2 và so với tập FR của `fr-design-matrix-v0.1.md`:
kết quả ghi ở mục 16 (Checkpoint).

## 4. Chiến lược triển khai

| Nguyên tắc | Nội dung (PROPOSAL) | Căn cứ |
|---|---|---|
| Lát dọc | Mỗi lát gồm migration → domain/service → API → màn hình → test → seed lát; chạy và demo được trên seed | workflow TASK-008 |
| Ranh giới lát | Theo module của DAG data-model §6A; một lát không ghi bảng của module khác ngoài service công khai nhận `TxContext` (cơ chế A) hoặc sự kiện đồng bộ (cơ chế B) | data-model §6A, D-082 |
| Thứ tự | (1) lớp dưới trước lớp trên trong DAG; (2) chuỗi tiền là critical path nên đi trước; (3) đợt 1 xong và nghiệm thu (`S13`) trước đợt 2 (D-079, success-criteria §8.2); (4) mỗi đợt chạy được độc lập (E6) | D-079, success-criteria §8 |
| Nền dùng chung một người làm trước | DB roles, phiên, Policy, CI, khung nền L0 do một agent trong `L0A` làm tuần tự và merge xong rồi mới chia lát song song | `docs/process/agents-extended.md` §2 (Parallel implementation) |
| Tích hợp xuyên module | Giao diện chỉ-đọc ở L0 (`PolicyPort`, `ResidencyReader`, `DebtSummaryReader`) và sự kiện `ResidencyEnded`; module dưới định nghĩa cổng, module trên gọi | data-model §6A |
| File nóng | Chuỗi migration, quy tắc Policy, fixture kỳ vọng NT-A, seed nền, OpenAPI, khung layout FE: một chủ tại một thời điểm, quy tắc ở mục 8.4 | prompt TASK-008 §6 |
| Mức kiểm thử theo rủi ro | Tiền, quyền, QR/đặt chỗ đồng thời, kết thúc cư trú, Kill Switch: test tích hợp trên PostgreSQL thật + test song song + kịch bản E2E; CRUD danh mục: unit + tích hợp API | mục 10 |
| Không làm | Redis, Kafka, Kubernetes, microservices, MQTT (`AGENTS.md`); Python ML Worker (CONDITIONAL theo ADR §1.6, ngoài phạm vi kế hoạch theo prompt TASK-008 §3); MFA/TOTP, Web Push, External LLM, Payload Approval Policy; không đặt RPO/RTO | `AGENTS.md` |

Quy ước mã cụ thể (thư mục, tên tệp, lệnh) để TASK-009 viết khi `L0A` tồn tại; kế hoạch này chỉ nêu ràng buộc cần giữ.

## 5. Lát 0: `L0A` / `L0B` và PoC theo D-080

### 5.1. `L0A` — tối thiểu để bắt đầu an toàn

| Id | Hạng mục | Vì sao ở `L0A` | Căn cứ | PoC |
|---|---|---|---|---|
| L0A-a | Khung monorepo: NestJS (`apps/api`), React + TS + Tailwind qua Vite (`apps/web`); `/health`, `/ready`; log ứng dụng không PII | Mọi lát cần | ADR-P01…P02, ADR-P10, ADR-P14 | PoC-5 (build) |
| L0A-b | Docker Compose: PostgreSQL 17, api, web; cấu hình qua biến môi trường mẫu (không `.env` thật) | Test tích hợp cần DB thật | ADR §6, D-053 | — |
| L0A-c | Migration SQL-first có phiên bản; vai DB `sa_owner`/`sa_app`/`sa_retention`/`sa_report`/`sa_backup`; GRANT/REVOKE; trigger chỉ-thêm; bảng mốc phạm vi `project`, `building` (DN-2) | Bất biến chỉ-thêm và phạm vi tòa phải có trước bảng nghiệp vụ | data-model §7, ADR-P03, NT-E1/E3 | PoC-1 |
| L0A-d | Nền L0: `TxContext`, `AuditService` (`audit_log` chỉ-thêm, PII ghi `{"changed":true}`), `Idempotency` (khóa gắn người dùng + endpoint + hash, AF-023), bus sự kiện đồng bộ, cổng `Clock` (Asia/Ho_Chi_Minh, giả lập giờ trong test), log có cấu trúc kèm request id (không PII), định dạng lỗi api §3 | Mọi lát ghi nghiệp vụ + audit + job cùng giao dịch | data-model §6A L0, api §3, §5 | PoC-7 |
| L0A-e | `JobQueuePort` + worker + reaper + `GET /jobs/{id}` | Phát hành phí, thông báo, kết thúc cư trú đều cần | sequence §3, SQ-1 | PoC-2 |
| L0A-f | Xác thực: tài khoản tách cá nhân, phiên lưu DB, đăng nhập/đăng xuất/`/auth/me`, CSRF, khóa tạm khi sai, băm mật khẩu | Mọi API cần người gọi | ADR-P04, NFR-01, FR-AUTH-01 | PoC-3 (phiên) |
| L0A-g | Policy deny-by-default + Guard; phạm vi tòa; `PolicyPort`/`ResidencyReader` (giao diện); hiển thị PII theo vai trò; harness NT-A với fixture kỳ vọng độc lập; cách ghi `authz.denied` (AF-024) | Mọi endpoint phải qua Policy từ đầu (NFR-02) | security §3, §5, §14, FR-AUTH-02/05/06 | PoC-3 (Policy) |
| L0A-h | `approval_request` + kiểm tách người lập/người duyệt | Dùng chung cho RES, CFG, FEE, PAY, MTR, MNT, NTF, AI | FR-AUTH-04, D-082 | — |
| L0A-i | Kiểm tra đầu vào + sinh OpenAPI + ánh xạ lỗi + sinh client FE có kiểu | Quy ước API trước khi lát viết endpoint | api §3, §10.1 | PoC-4 |
| L0A-j | Module FILE: tải lên/tải xuống qua kiểm quyền đối tượng, giới hạn loại/kích thước, quy tắc id tham chiếu | RES, MTR, TKT, MNT cần ảnh; lớp L1 của DAG | api §8.15, AF-014, NT-B7 | — |
| L0A-k | Khung FE: đăng nhập, chọn shell theo vai trò, client API, ánh xạ lỗi (ui-flows §5) | Các lát thêm màn hình vào khung chung | ui-flows §2–§3, §5 | PoC-5 |
| L0A-l | Seed nền + reset lặp lại: 2 tòa, tài khoản mọi vai trò kể cả nhân viên chỉ một tòa | Test quyền và demo cần dữ liệu ngay | success-criteria §7 DS-1 | — |
| L0A-m | CI: lint, typecheck, test (dịch vụ PostgreSQL), migration xuôi trên DB sạch, `scripts/check.ps1`, luật phụ thuộc module, cổng NT-A | Cổng merge cho mọi PR sau; việc cắt ngang nên làm ngay sau L0A-a, trước migration | ADR §6, data-model §6A luật CI | — |
| L0A-n | Fixture kỳ vọng NT-A độc lập với Policy (NT-A2) | Harness của L0A-g không được suy ra kỳ vọng từ chính Policy | security §14.1 | PoC-3 |
| L0A-o | Nền giao diện dùng chung: token Tailwind; component form, bảng, phân trang, hộp thoại, tải ảnh, nhập lý do; trạng thái tải/lỗi/rỗng; định dạng VND và ngày giờ Asia/Ho_Chi_Minh; bố cục mobile/desktop; tiếng Việt có dấu; truy cập cơ bản | Mọi lát dựng màn hình từ E1; làm một lần để giao diện thống nhất | ui-flows §1, §3, §5; NFR-06 | — |

### 5.2. `L0B` — hoàn thiện theo nhu cầu lát sau

| Id | Hạng mục | Cần trước | Vì sao không ở `L0A` | Căn cứ |
|---|---|---|---|---|
| L0B-a | Quản trị tài khoản/vai trò/phạm vi (QT), audit đổi vai trò | Nghiệm thu `S01` (trước đó dùng seed) | Seed đủ cho phát triển | FR-AUTH-07, NT-I1/I2 |
| L0B-b | Bộ lập lịch theo slot (`cron:<kind>:<slot>`) trên `JobQueuePort` | `S01-3` (`sweep_end`), `S04` (nhắc), `S07` (nhắc nợ), `S09` (SLA, tự đóng), `S11` (sinh việc) | Lát đầu không có việc định kỳ | data-model §6 (SEQ-F5) |
| L0B-c | Giới hạn tốc độ theo endpoint | `S14` (dò mã QR) | Khóa tạm đăng nhập đã ở `L0A-f` | api §7, NT-H5 |
| L0B-d | Sao lưu/khôi phục (`pg_dump` + thư mục tệp, khôi phục vào DB tạm, kiểm `sha256`) | `S13` (nghiệm thu đợt 1) | Chưa có dữ liệu đáng giữ trước đó; RPO 24 giờ / RTO 4 giờ (D-098) | NFR-12, data-model §10 |
| L0B-e | Job retention bằng `sa_retention` | `S13`; `S14` (log QR 12 tháng) | Chưa có dữ liệu hết hạn | FR-AUD-06, data-model §7 |
| L0B-f | Kill Switch + cờ AI: `ai_control_event`, endpoint §9.7, màn hình QT-09 | `S16` | Không lát đợt 1 nào gọi AI | FR-AI-16, ADR-P15, D-050 |
| L0B-g | PWA: manifest, service worker, khung nhập bù ngoại tuyến | `S10` (FR-EMG-03), `S14` (FR-QR-10) | Lát đầu là desktop/online | NFR-13, ui-flows §8–§9 |
| L0B-h | PoC-6 giải mã QR trên thiết bị thật | `S14`, `S15` (nên chạy sớm vì rủi ro iOS) | Không chặn đợt 1 | gate3-closure §3 |
| L0B-i | Kiểm lệch OpenAPI sinh từ mã với 200 endpoint của api §8 (client FE đã sinh ở L0A-i) | `S13` | Chỉ có ý nghĩa khi các lát đợt 1 xong | api §8, §10.1 |
| L0B-j | Phát hành: image có tag, duyệt triển khai thủ công, rollback = tag trước, sao lưu trước migrate, kiểm migration mở rộng/co lại; **cổng:** người dùng đồng ý Dockerfile/pipeline | `S13` | Chưa có bản để phát hành trước đợt 1 | ADR-P11, ADR-P12 |
| L0B-k | Môi trường demo có HTTPS cho điện thoại thật (chứng chỉ cục bộ hoặc đường hầm; công cụ chọn khi làm, cài khi người dùng đồng ý; chỉ dữ liệu tổng hợp) | `L0B-g`, `L0B-h` | Lát đầu chạy trên máy phát triển | ADR §6, ui-flows §9 |
| L0B-l | Rà bảo mật ASVS chọn lọc (security §15): header bảo mật, CSP, cookie, kiểm tệp tải lên, quét lỗ hổng phụ thuộc; sửa hoặc ghi hạn chế | `S13` | Cần đủ bề mặt API của đợt 1 | security §15, NFR-03 |
| L0B-m | Công cụ test E2E trình duyệt (đề xuất ở `L0A-13`, cài khi người dùng đồng ý) + kịch bản DEMO-01 tự động | `S13-3`; nên có từ E2 | DEMO chạy tay vẫn được trước đó | success-criteria §3 |

### 5.3. PoC theo D-080 (cổng chấp nhận của 6 lựa chọn có điều kiện + 1 kiểm ranh giới)

Ngưỡng có ghi "PROPOSAL" là đề xuất của kế hoạch này, cần người dùng chấp nhận ở Gate 4. PoC chạy trong nhánh của task
tương ứng; kết quả ghi `docs/poc/poc-results-v0.1.md` (tạo ở `T08-L0A-13`) và decision-log.

| PoC | Lựa chọn (gate3-closure §3) | Đạt khi (đo được) | Không đạt ⇒ dự phòng | Chặn |
|---|---|---|---|---|
| PoC-1 | ORM/migration: SQL-first + lớp truy vấn có kiểu mỏng | Trên PG 17, trong schema dùng một lần (bảng thật tạo ở `S01`/`S12`): migration tạo `EXCLUDE` chồng slot + `EXCLUDE` chủ sở hữu chồng ngày + GRANT; insert vi phạm ⇒ lỗi ràng buộc đúng mã; `sa_app` UPDATE/DELETE `ledger_entry` ⇒ lỗi quyền (NT-E1); lớp truy vấn sinh kiểu khớp lược đồ, so lệch lược đồ (dump trước/sau) = 0 | Bỏ lớp truy vấn có kiểu, dùng driver `pg` + repository viết tay có kiểu; không dùng ORM đầy đủ nếu không khai báo được `EXCLUDE` | Mọi lát |
| PoC-2 | Hàng đợi: pg-boss sau `JobQueuePort` | Schema hàng đợi tạo bằng vai migration; khởi động dưới `sa_app` với `migrate:false` (không DDL); enqueue **và** complete cùng giao dịch nghiệp vụ có kiểm lease (rollback ⇒ không job, không hoàn tất); kill worker ⇒ job được nhận lại sau lease; hoàn tất trễ (stale) bị từ chối; `dedupe_key` vẫn chặn trùng sau khi job `done`; khử trùng theo slot cron; job cha chỉ `done` khi mọi con `done`; payload chỉ id, không PII; benchmark chunk 10/50/100 trên ~1.000 căn: khung ở PoC, số đo thật ở `S06-4` — **lệch một phần D-080, cần người dùng chấp nhận (mục 14)** | Tự dựng `SKIP LOCKED` trên `job_queue` theo DBML hiện có (sequence §3) | `S04`, `S06`, `S01-3` |
| PoC-3 | Xác thực/Policy: tự lắp Policy + Guard + phiên DB (gói chính thức 0.1.x chỉ khi phù hợp) | NT-A chạy hết cặp sinh từ ma trận, 0 ca bị chặn lọt; NT-F1…F7 đạt; phiên thu hồi và khóa tạm còn sau khởi động lại; kiểm quan hệ cư trú theo ngày (00:00 ngày sau `valid_to`) qua stub `ResidencyReader`, chạy lại với bản thật ở `S01-2` | Không có lựa chọn thay thế (tự lắp đã là mặc định): **không đạt ⇒ chặn đóng `L0A`**, sửa đến khi đạt hoặc trình người dùng phương án khác. Thuật toán băm: PROPOSAL argon2id, dự phòng bcrypt | Mọi lát |
| PoC-4 | Kiểm tra đầu vào/OpenAPI: `class-validator` + `@nestjs/swagger` | 3 endpoint mẫu (ghi thu, quét QR, đặt tiện ích) ở dạng stub: OpenAPI sinh ra lệch 0 trường (đường dẫn, tham số, mã lỗi) so với api §8/§9; lỗi kiểm tra đầu vào là 400 `BAD_REQUEST` đúng định dạng api §3 (CR-003 A7); stub không merge | Zod + sinh OpenAPI từ schema | Mọi lát |
| PoC-5 | Build FE: Vite + `@vitejs/plugin-react` (+ `vite-plugin-pwa` ở `L0B-g`) | Build chạy trên Node ≥ 22.12; Tailwind hoạt động; (ở `L0B-g`) manifest + service worker cài được trên Android và iOS | Vite không plugin PWA, service worker viết tay | `L0A-k`, `L0B-g` |
| PoC-6 | Giải mã QR: `BarcodeDetector` khi có, dự phòng `zxing-wasm` | ≥ 20 mã thật (giấy, màn hình, ánh sáng yếu) trên ít nhất 1 iPhone và 1 Android, PWA qua HTTPS: giải mã ≥ 19/20 mỗi thiết bị, mỗi mã ≤ 3 s (ngưỡng PROPOSAL) | Thư viện ứng viên khác (chưa đánh giá); luôn giữ nhập mã tay (FR-QR-03, màn hình BV) | `S14`, `S15` |
| PoC-7 | Ranh giới module (AF-017, D-082) | Hai module giả gọi nhau qua service nhận `TxContext`: bơm lỗi cuối luồng ⇒ không còn dòng nào; luật phụ thuộc CI đỏ khi thêm import ngược hoặc SQL chéo bảng; kiểm thật lần hai ở `S08` (đính chính chỉ số song song ghi thu cùng căn ⇒ không deadlock) | Gộp FEE + PAY thành module BILLING (D-082 cho phép nếu PoC cần) | `S06`, `S08` |

Hệ quả cần nhớ: nếu PoC-2 **đạt** với pg-boss, bảng `job_queue` của DBML không còn là nơi lưu job ⇒ cập nhật DBML/data-model
là đổi đường cơ sở Gate 3: trình CR, cần người dùng đồng ý (DN-4), không tự sửa trong lát; nếu **không đạt**, DBML hiện có dùng nguyên.

### 5.4. Task `L0A` và phụ thuộc nội bộ

Chi tiết task ở mục 7. `L0A-1`, `-12`, `-2`, `-3`, `-5`, `-4`, `-6`, `-7`, `-8`, `-13` là nền cắt ngang (khung, CI, DB,
Policy): **một người/agent làm tuần tự** (làn A). `L0A-14` (sau `L0A-1`), `-9`, `-10`, `-11`, `-15` (sau `L0A-6`/`-8`/`-10`) làm
song song ở tệp tách biệt (làn B).

```mermaid
flowchart LR
  L1["L0A-1 khung + Compose"] --> L12["L0A-12 CI tối thiểu"]
  L12 --> L2["L0A-2 migration + vai DB (PoC-1)"]
  L2 --> L3["L0A-3 nền L0 + Clock (PoC-7)"]
  L2 --> L5["L0A-5 xác thực + phiên"]
  L3 --> L4["L0A-4 hàng đợi (PoC-2)"]
  L1 --> L14["L0A-14 fixture NT-A (B)"]
  L3 & L5 & L14 --> L6["L0A-6 Policy + harness (PoC-3)"]
  L6 --> L7["L0A-7 approval + SoD"]
  L3 --> L8["L0A-8 validation/OpenAPI/client (PoC-4)"]
  L6 --> L9["L0A-9 FILE (B)"]
  L5 & L8 --> L10["L0A-10 khung FE (B, PoC-5)"]
  L6 --> L11["L0A-11 seed nền (B)"]
  L10 --> L15["L0A-15 nền giao diện (B)"]
  L4 & L7 & L9 & L10 & L11 & L15 --> L13["L0A-13 tổng hợp PoC, đóng L0A"]
```

Điều kiện đóng `L0A` (cổng bắt đầu lát nghiệp vụ): 15 task merge; PoC-1…4, PoC-7 và phần build của PoC-5 có kết quả đạt hoặc dự phòng đã chọn
và ghi decision-log; CI xanh trên `main`; seed reset chạy lặp lại được; người dùng xác nhận đóng `L0A`.

## 6. Các lát nghiệp vụ

Quy ước: FR xem bảng 3.2 (không chép AC); task chi tiết ở mục 7; DoD chung và cổng merge ở mục 10 (mỗi lát chỉ ghi phần
riêng). "Endpoint" trỏ nhóm ở api-contract §8; "Màn hình" là mã luồng ở ui-flows §4 lấy từ `fr-design-matrix`. Người chủ
A/B theo AS-01; agent mặc định Codex implement / Claude review (AS-03), "+ opus" = thêm `opus-architect` review độc lập.

### S01 — Không gian, cư dân, quan hệ cư trú (đợt 1, L1/L2)

| Mục | Nội dung |
|---|---|
| Kết quả | HC khai báo tầng → căn (tòa từ seed, AF-026), lập quan hệ cư trú; BQL duyệt; cư dân đăng nhập chỉ thấy căn mình; kết thúc quan hệ thu hồi quyền app từ 00:00 ngày sau `valid_to`; hết mọi quan hệ chỉ còn chế độ lịch sử chỉ đọc. DEMO-01 (bước khai báo), DEMO-07 (phần cư trú); SC-102, SC-109 (phần cư dân) |
| FR | 10 (bảng 3.2) |
| Module / bảng | RES: `project`, `building` (mốc từ `L0A`), `unit`, `person`, `residency`; job `residency.apply_end`/`sweep_end` |
| Endpoint / màn hình | api §8.2 (phần không gian, người, quan hệ) · UF-H1, UF-R1, UF-R2, UF-R11 (RS-23), UF-B3, UF-B7, UF-K4, UF-K5 |
| Phụ thuộc / bắt đầu khi | `L0A` đóng (Policy, `ResidencyReader` giao diện, hàng đợi); `L0B-2` cho `S01-3` |
| Blocker | SEC-10 (chỉ `S01-4`, mặc định theo retention); AF-026 đường ghi `project/building` (mặc định: seed + endpoint đọc) |
| Task / người | `T08-S01-1`…`3` A; `T08-S01-4` B (nhận module RES sau khi `S01-3` merge) · Codex / Claude, `S01-3` + opus |
| DoD riêng | `ResidencyEnded` phát cùng giao dịch, có registry handler (rỗng; `S03`, `S12`, `S14` đăng ký) và test hợp đồng; mốc ngày theo Asia/Ho_Chi_Minh |
| Test bắt buộc | NT-B1/B2/B3/B5/B6, NT-C1 (quyền app), NT-C2, NT-C3 (EXCLUDE chủ chồng), NT-C7 (phần quyền app), tách lập/duyệt quan hệ (D-072, security §20); job chạy hai lần không đổi; lỗi giữa chuỗi ⇒ hoàn tác toàn bộ (data-model §6 hàng kết thúc cư trú) |
| Rủi ro / dự phòng | Sai biên ngày/múi giờ ⇒ bộ test biên 23:59/00:00/00:00:30; quan hệ chồng ⇒ ràng buộc DB, không chỉ service |
| Ranh giới PR | 4 PR theo task; `S01-2` trước `S01-3` |

### S02 — Cấu hình có ngày hiệu lực và đề nghị cấu hình (đợt 1)

| Mục | Nội dung |
|---|---|
| Kết quả | Biểu phí, bậc nước, hạn, ngưỡng, quota là cấu hình có ngày hiệu lực; đổi qua đề nghị–duyệt; không hồi tố. SC-117 |
| FR | 2 |
| Module / bảng | CFG: `config_value`, `water_tier` (+ bảng nháp theo DBML); `approval_request` (L0) |
| Endpoint / màn hình | api §8.3 (7) · UF-Q2, UF-B6, UF-K6, UF-T2 |
| Phụ thuộc / bắt đầu khi | `L0A` (gồm `L0A-7`); song song `S01` |
| Blocker | SR-11 danh mục khóa (mặc định D-067: khóa chưa phân loại cần duyệt) |
| Task / người | `T08-S02-1`, `2` · B · Codex / Claude |
| DoD riêng | Danh mục khóa seed có nhóm `money`/`deadline`/`resident_rights`/`technical`; không giá trị nghiệp vụ gắn cứng trong mã (NFR-09) |
| Test bắt buộc | Giá trị theo ngày (trước/sau mốc hiệu lực); đổi giá giữa kỳ không đổi chứng từ đã phát hành; người lập ≠ người duyệt; khóa `technical` chỉ QT có audit; `sa_app` không UPDATE `config_value`/`water_tier` (data-model §7) |
| Rủi ro / dự phòng | Cache sai ngày ⇒ không cache hoặc cache theo (khóa, ngày) |
| Ranh giới PR | 2 PR |

### S03 — Xe và thẻ (đợt 1, V1)

| Mục | Nội dung |
|---|---|
| Kết quả | Đăng ký xe – duyệt – ngừng; thẻ Cấp/Khóa/Mất ở mức bản ghi; bảo vệ tra cứu chỉ đọc; số xe theo loại tại ngày chốt cho phí xe. SC-115; DEMO-07 (thu hồi xe/thẻ) |
| FR | 5 |
| Module / bảng | RES (nhóm `vehicle`): `vehicle`, `card`; cổng `VehicleCountReader` |
| Endpoint / màn hình | api §8.2 (phần xe/thẻ) · UF-H2, UF-R8, UF-G4 |
| Phụ thuộc / bắt đầu khi | `S01-3` merge (quan hệ hiệu lực, `ResidencyEnded`), `S02-1`; không có độ trễ trên critical path (8.1) |
| Blocker | — |
| Task / người | `T08-S03-1`, `2` · B · Codex / Claude |
| DoD riêng | Handler `ResidencyEnded` cho xe/thẻ (xe chờ duyệt ⇒ `rejected`, data-model §4.1) |
| Test bắt buộc | NT-D2 (đăng ký xe), NT-I3 (BV không xem công nợ, không sửa xe; trường tối thiểu), NT-C7 phần xe/thẻ; biển trùng chỉ cảnh báo; đếm xe đúng tại ngày chốt (biên ngày) |
| Rủi ro / dự phòng | Biển số là PII ⇒ ẩn theo vai trò (FR-AUTH-06) |
| Ranh giới PR | 2 PR |

### S04 — Thông báo và cảnh báo nhân viên (đợt 1, L8)

| Mục | Nội dung |
|---|---|
| Kết quả | Soạn thông báo theo phạm vi dự án/tòa/tầng/căn, duyệt, gửi qua outbox, trạng thái gửi/nhận/đọc riêng; kênh ngoài mô phỏng; `staff_alert` dùng chung; nhắc rà soát cư dân. SC-113 |
| FR | 9 |
| Module / bảng | NTF: `announcement`, `notice_delivery`, `staff_alert`; cổng `NotificationPort` cho FEE/PAY/TKT/EMG/AMN/QR |
| Endpoint / màn hình | api §8.10 (11) + `GET /me/alerts` · UF-H4, UF-R9 · seq-07 |
| Phụ thuộc / bắt đầu khi | `S01` (người nhận theo quan hệ), `L0A-4`, `L0B-b` |
| Blocker | SEQ-OPEN: chụp người nhận lúc publish, `max_delivery_attempts` (mặc định sequence §12) |
| Task / người | `T08-S04-1`…`3` · B · Codex / Claude |
| DoD riêng | `NotificationPort` có tài liệu hợp đồng cho lát sau |
| Test bắt buộc | Bất biến sequence §2 #07 (rollback ⇒ không job; hai worker ⇒ một xử lý; thử lại không gửi trùng); NT-B9; FR-NTF-04 (quan hệ đã kết thúc không nhận nợ/PII); kênh lỗi ghi "Gửi lỗi" |
| Rủi ro / dự phòng | Gửi trùng ⇒ `UNIQUE(announcement_id, residency_id, channel)` |
| Ranh giới PR | 3 PR |

### S05 — Chỉ số nước (đợt 1, L4)

| Mục | Nội dung |
|---|---|
| Kết quả | KY nhập chỉ số kèm ảnh trên mobile; chặn số giảm; thay đồng hồ có duyệt; kiểm lần hai; đồng hồ tổng; thiếu chỉ số không tính 0; khóa kỳ; chỉ số giữa kỳ khi chuyển nhà. SC-103; DEMO-01 bước 2–3 |
| FR | 8 |
| Module / bảng | MTR: `meter`, `meter_reading`, `meter_replacement`, `billing_period`; FILE cho ảnh |
| Endpoint / màn hình | api §8.4 (phần nhập, thay, khóa) · UF-Y3 (KY-05), UF-B4, UF-B8, UF-Q2 · seq-05 (phần ghi) |
| Phụ thuộc / bắt đầu khi | `S01`, `S02`, `L0A-9` |
| Blocker | AF-020 (SD-02 lệch enum), AF-021 (action mượn cho tạo đồng hồ/kỳ): rà ở đầu lát |
| Task / người | `T08-S05-1`, `2` · A · Codex / Claude |
| DoD riêng | Cổng đọc tiêu thụ theo kỳ cho FEE (không để FEE đọc bảng MTR) |
| Test bắt buộc | Số giảm bị chặn trừ thay đồng hồ đã duyệt; `UNIQUE` điểm chốt và bản giữa kỳ (data-model §6); người ghi ≠ người kiểm khi bật tách quyền; NT-E5; ảnh bắt buộc; NT-B3 (KY tòa 1 với đồng hồ tòa 2) |
| Rủi ro / dự phòng | Ảnh lớn trên mobile ⇒ giới hạn kích thước ở FILE, nén phía client (PROPOSAL) |
| Ranh giới PR | 2 PR |

### S06 — Phát hành phí và lõi sổ cái PAY (đợt 1, L3)

| Mục | Nội dung |
|---|---|
| Kết quả | KT lập dự thảo hàng loạt theo kỳ; BQL (BQT nếu bật) duyệt lô kỳ × tòa; phát hành tạo khoản phải thu theo căn và gửi thông báo; cư dân xem thông báo phí. SC-104, SC-105, SC-423, SC-431; DEMO-01 bước 4–7 |
| FR | 11 |
| Module / bảng | PAY lõi (`receivable`, `ledger_entry`, service ghi sổ nhận `TxContext`, khóa tiền theo căn, service áp Dư có cho FR-PAY-03, hàm đối soát sổ cái, `DebtSummaryReader`); FEE: `fee_type`, `fee_notice`, `fee_notice_line`, `fee_batch` |
| Endpoint / màn hình | api §8.5 (18) · UF-K1, UF-B2, UF-B4, UF-R2, UF-Q2, UF-T2 · seq-06 |
| Phụ thuộc / bắt đầu khi | `S02`, `S03` (`VehicleCountReader`), `S05` (tiêu thụ, kỳ khóa); `S04` chỉ cần cho `S06-4`; `S07-1` cho test phát hành song song ghi thu ở `S06-4`; PoC-2, PoC-7 |
| Blocker | SR-13 (ca biên FR-FEE-09), SQ-3, SEQ-OPEN (trạng thái job cha), SR-12 (giá tổng hợp) |
| Task / người | `T08-S06-1`…`4` · A · Codex / Claude, `S06-1` và `S06-4` + opus |
| DoD riêng | `T08-S06-1` merge trước mọi task khác của `S06` và trước `S07`; số đo benchmark chunk ghi vào PR `S06-4`; phát hành kỳ sau tự bù Dư có (AC FR-PAY-03; data-model §5.3.1 ca 6) |
| Test bắt buộc | So khớp bộ ví dụ tính tay (SC-104, fixture); NT-D1, NT-D4; NT-E2/SC-423; bất biến sequence §2 #06 (chạy lại không nhân đôi, kill worker giữa chunk, `lock_timeout`); căn thiếu chỉ số không tính tiền nước; số nguyên VND (SC-412); `sa_app` không UPDATE `receivable`/`ledger_entry` |
| Rủi ro / dự phòng | Coupling FEE→PAY ⇒ PoC-7, dự phòng BILLING (D-082); sai công thức ⇒ fixture tính tay do người duyệt |
| Ranh giới PR | 4 PR; `S06-1` (PAY) tách khỏi PR FEE |

### S07 — Ghi thu và công nợ (đợt 1, L5)

| Mục | Nội dung |
|---|---|
| Kết quả | KT/TQ ghi thu có chứng từ, cảnh báo trùng, phân bổ nợ cũ nhất, Dư có, biên nhận; hàng chờ chưa định danh; nhập sao kê thủ công (adapter mô phỏng); nhắc nợ; báo cáo aging; cư dân xem nợ của căn mình; nợ gắn căn khi chuyển nhà. SC-106, SC-107 (phần không sửa/xóa), SC-422; DEMO-01 bước 8–11; DEMO-07 |
| FR | 11 |
| Module / bảng | PAY: `payment_txn`, `payment_assignment`, `ledger_entry`, `statement_import`, `statement_line`, `idempotency_key`, `payment_payer_link` |
| Endpoint / màn hình | api §8.6 (phần thu) + §9.1 · UF-K2, UF-K3, UF-K4, UF-R2, UF-B10 · seq-03 |
| Phụ thuộc / bắt đầu khi | `T08-S06-1` merge (chạy song song `S06-2`…`4`); `S04`; `L0B-b` |
| Blocker | DM-09/SEC-09 (`S07-2`), AF-018 (một nhánh `S07-1`), AF-022 `payment.read_own` (PROPOSE, rà đầu lát) |
| Task / người | `T08-S07-1`…`3` · B (A là người review người) · Codex / Claude, `S07-1` + opus |
| DoD riêng | Test dùng khoản phải thu tạo qua cổng ghi sổ của `S06-1`, không chèn thẳng bảng; PAY không đọc bảng FEE (DAG §6A) |
| Test bắt buộc | Bất biến sequence §2 #03; NT-J1…J6 trên `POST /payments`; NT-E1/E2; hai thu đồng thời cùng căn phân bổ tuần tự; EX-401…407 (thiếu/dư/không nội dung/trùng/nhầm căn); chưa định danh không tự gạch nợ; nhắc nợ không cắt dịch vụ; NT-B1 |
| Rủi ro / dự phòng | Thứ tự phân bổ là cấu hình ⇒ test đổi cấu hình |
| Ranh giới PR | 3 PR |

### S08 — Điều chỉnh, đảo, đính chính chỉ số, đóng sổ (đợt 1, L6)

| Mục | Nội dung |
|---|---|
| Kết quả | Điều chỉnh có duyệt và tách quyền; chưa thu ⇒ hủy và phát hành thay thế; đã thu ⇒ bút toán điều chỉnh; đảo/chuyển giao dịch nhầm căn; chặn đảo khi Dư có đã tiêu; hoàn tiền; đính chính chỉ số sinh chênh lệch; đóng sổ kỳ theo checklist. SC-107, SC-108; DEMO-06 |
| FR | 9 |
| Module / bảng | PAY (`adjustment`, `ledger_entry`, `approval_request`); FEE điều phối thay thế và đính chính; MTR (bản đính chính) |
| Endpoint / màn hình | api §8.6 (phần điều chỉnh), §8.4 (đính chính), §8.5 (thay thế), §9.4, §9.4a · UF-B2, UF-B3, UF-B5, UF-K5, UF-K6, UF-R2, UF-T2 · seq-04, seq-05 |
| Phụ thuộc / bắt đầu khi | `S05`, `S06`, `S07` merge |
| Blocker | G3-RV-01 Codex re-check (chặn `S08-3`); SR-13 (`S08-4`); SEQ-OPEN đích bút toán đính chính |
| Task / người | `T08-S08-1`…`5` · A · Codex / Claude + opus mọi task; người dùng review kỹ (workflow TASK-010) |
| DoD riêng | Kiểm tổng bất biến sổ cái sau mỗi test (tổng dòng đảo = −tổng gốc; Dư có ≥ 0) |
| Test bắt buộc | Bất biến sequence §2 #04, #05 (hai đính chính song song ⇒ 120.000); 13 ca data-model §5.3.1 gồm G3-RV-01; NT-E4, NT-E6, NT-E7, NT-D2; SC-108 hai nhánh; FR-PAY-14 ghi vào kỳ chưa đóng sớm nhất; checklist 4 điều kiện FR-PAY-18; PoC-7 lần hai (đính chính song song ghi thu cùng căn ⇒ không deadlock) |
| Rủi ro / dự phòng | Rủi ro tiền cao nhất ⇒ làm sau cùng trong chuỗi tiền, mỗi PR một luồng; nếu by_days quá phức tạp: chỉ ca D-077 đã duyệt, ca khác trả "cần xử lý tay" |
| Ranh giới PR | 5 PR |

### S09 — Phản ánh và work order (đợt 1, L6)

| Mục | Nội dung |
|---|---|
| Kết quả | Cư dân gửi phản ánh, HC phân loại/giao, KY xử lý work order, cư dân từ chối ⇒ mở lại ⇒ đóng; SLA quá hạn cảnh báo; gộp trùng; báo cáo tuần/tháng. SC-110; DEMO-02 (không AI) |
| FR | 10 |
| Module / bảng | TKT: `ticket`, `ticket_status_history`, `work_order`, `contractor_record`, `attachment` |
| Endpoint / màn hình | api §8.7 (phần TKT) · UF-R3, UF-H3, UF-Y1, UF-B8, UF-B10 |
| Phụ thuộc / bắt đầu khi | `S01`, `S02` (SLA), `S04`, `L0B-b` |
| Blocker | CR-002 (giao lại ticket hủy WO mở; trạng thái `on_hold`/`cancelled`) |
| Task / người | `T08-S09-1`…`4` · B · Codex / Claude |
| DoD riêng | Trạng thái WO chỉ gồm giá trị đã duyệt; task điều kiện "áp CR-002" mở khi CR-002 APPROVED |
| Test bắt buộc | Chuyển trạng thái ST-07 hợp lệ/không hợp lệ; mở lại trong hạn cấu hình; tự đóng sau hạn (job idempotent); NT-B1 (ticket căn khác); lịch sử trạng thái chỉ-thêm |
| Rủi ro / dự phòng | CR-002 chậm ⇒ giữ luồng SD-08 hiện hành, ghi hạn chế |
| Ranh giới PR | 4 PR |

### S10 — Sự cố khẩn (đợt 1, L6)

| Mục | Nội dung |
|---|---|
| Kết quả | Hồ sơ sự cố có người phụ trách ngay khi tạo; nhật ký diễn biến; phân công khi BQL vắng có lý do; xác nhận phục hồi; chỉ BQL đóng; liên kết ticket; hạ mức; nhập bù ngoại tuyến; không phụ thuộc AI. SC-111; DEMO-02 (ca khẩn) |
| FR | 5 |
| Module / bảng | TKT/EMG: `incident`, `incident_log`, `incident_responder` |
| Endpoint / màn hình | api §8.7 (phần EMG) · UF-X1…X3, UF-R1, UF-R4 |
| Phụ thuộc / bắt đầu khi | `S09`, `S04`, `L0B-g` |
| Blocker | — (D-061, D-066, D-077 đã quyết) |
| Task / người | `T08-S10-1`, `2` · B · Codex / Claude |
| DoD riêng | Chạy lại test SC-111 sau `S16` (AI bật/tắt) |
| Test bắt buộc | Người mở chỉ giao trong tòa, có lý do + audit, không đóng/hạ mức/xác nhận (D-066); chỉ BQL đóng sau xác nhận phục hồi; loại cần bằng chứng ngoài; bản nhập bù có `is_backfill`, `occurred_at` |
| Rủi ro / dự phòng | Ngoại tuyến phức tạp ⇒ chỉ nhập bù thủ công (NFR-13), không đồng bộ tự động |
| Ranh giới PR | 2 PR |

### S11 — Bảo trì theo lịch (đợt 1, L7)

| Mục | Nội dung |
|---|---|
| Kết quả | Danh mục tài sản; kế hoạch và checklist là cấu hình; BQT duyệt nối tiếp (bật/tắt); sinh việc đến hạn theo ca; checklist ảnh bắt buộc; lỗi ⇒ ticket liên kết; quá hạn cảnh báo; kết quả nhà thầu do BQL nhập. SC-112; DEMO-03 (không QR) |
| FR | 9 |
| Module / bảng | MNT: `asset`, `checklist_template`, `checklist_item`, `maintenance_plan`, `maintenance_task`, `checklist_result`, `contractor_record`; `work_order` qua TKT (MNT→TKT, ASSUMPTION của §6A) |
| Endpoint / màn hình | api §8.8 (16) · UF-Y1, UF-Y5, UF-B8, UF-B10, UF-T2 |
| Phụ thuộc / bắt đầu khi | `S09`, `S02`, `L0B-b` |
| Blocker | CR-002; AF-020 (SD-09 `submitted`); AF-026 (đường ghi checklist template) |
| Task / người | `T08-S11-1`, `2` · B · Codex / Claude |
| DoD riêng | Bảng `asset` sẵn sàng cho `S15` (QR thiết bị) và `S20` |
| Test bắt buộc | Sinh việc không trùng (`UNIQUE(plan_id, due_date)` + chọn phiên bản kế hoạch hiệu lực); thiếu ảnh không nộp; NT-D4 (BQT); quá hạn cảnh báo; lỗi tạo ticket liên kết; chỉ BQL nhập kết quả nhà thầu |
| Rủi ro / dự phòng | — |
| Ranh giới PR | 2 PR |

### S12 — Đặt tiện ích (đợt 1, U1)

| Mục | Nội dung |
|---|---|
| Kết quả | Danh mục tiện ích cấu hình; đặt slot/sức chứa/quota, xác nhận tự động; hủy trả quota; no-show; khách đi cùng; đóng bảo trì hủy lượt; không phí, không chặn vì nợ. SC-116, SC-407; DEMO-05 |
| FR | 9 |
| Module / bảng | AMN: `amenity`, `amenity_rule`, `amenity_booking`, `amenity_slot_load` |
| Endpoint / màn hình | api §8.11 (9) + §9.3 · UF-R7, UF-H5, UF-B9, UF-Q3 · seq-02 |
| Phụ thuộc / bắt đầu khi | `S01`, `S02`, `S04`, `T08-S06-1` (`DebtSummaryReader`) |
| Blocker | AF-027 (quota theo căn), AF-021 (BQL đóng tiện ích, D-073), SQ-RV-03 (tài liệu), SEQ-OPEN (n = 1 + khách) |
| Task / người | `T08-S12-1`…`3` · A · Codex / Claude, `S12-2` + opus |
| DoD riêng | Handler `ResidencyEnded` hủy lượt tương lai và trả quota |
| Test bắt buộc | Bất biến sequence §2 #02 (N cùng slot ⇒ 1; sức chứa 6+5; quota song song); thời gian đệm; NT-C1, NT-C7 phần đặt chỗ; cảnh báo nợ không chặn; không có trường phí/cọc |
| Rủi ro / dự phòng | `EXCLUDE` phụ thuộc PoC-1 |
| Ranh giới PR | 3 PR |

### S13 — Báo cáo, nhật ký và nghiệm thu đợt 1

| Mục | Nội dung |
|---|---|
| Kết quả | Báo cáo aging, ticket quá hạn, chỉ số bất thường (AS-08), bảo trì quá hạn; quyền xem theo vai trò; xuất file không PII thừa; đính chính nhật ký; **nghiệm thu đợt 1** (success-criteria §8.1). SC-114, SC-411, SC-413, SC-414; toàn bộ SC-101…117 |
| FR | 4 |
| Module / bảng | AUD/OPS: view `sa_report` (liệt kê từng view, D-082), xuất file |
| Endpoint / màn hình | api §8.12 (5) · UF-B10, UF-H1, UF-Q2, UF-T1 |
| Phụ thuộc / bắt đầu khi | `S01`…`S12` merge; `L0B-d`, `L0B-e`, `L0B-i` |
| Blocker | — |
| Task / người | `T08-S13-1`, `2` A; `T08-S13-3` A + B · Codex / Claude; `S13-3` do người chạy |
| DoD riêng | Biên bản nghiệm thu đợt 1 (DEMO-01, 02 không AI, 03 không QR, 05, 06, 07), ma trận quyền không lọt, diễn tập sao lưu/khôi phục; người dùng quyết định đi tiếp đợt 2; FR-RES-05 ghi "đạt trừ phần QR (chờ `S14`)" |
| Test bắt buộc | NT-I4; BQT chỉ tổng hợp; đính chính nhật ký là bản ghi thêm; chạy lại toàn bộ NT-* |
| Rủi ro / dự phòng | Lỗi tích hợp dồn cuối ⇒ mỗi lát trước đã chạy DEMO phần của mình |
| Ranh giới PR | 2 PR mã + 1 PR bằng chứng (`docs/evaluation/`) |

### S14 — QR ra vào và chốt bảo vệ (đợt 2, Q2/Q3)

| Mục | Nội dung |
|---|---|
| Kết quả | Cư dân tạo QR khách/shipper có hạn, lượt, cổng; chuyển đồ/thi công cần BQL duyệt; thu hồi ngay; bảo vệ quét hai bước, giảm lượt nguyên tử; chiều ra chỉ ghi; nhập bù tại chốt; nhật ký và retention. SC-202…208, SC-421; DEMO-04 |
| FR | 9 |
| Module / bảng | QR (nhóm `access`): `access_pass`, `move_request`, `gate`, `gate_scan_log` |
| Endpoint / màn hình | api §8.9 (phần ra vào) + §9.2 · UF-R5, UF-R6, UF-G1…G3, UF-G5, UF-G6, UF-H5, UF-B8 · seq-01 |
| Phụ thuộc / bắt đầu khi | `S13` (đợt 1 nghiệm thu, D-079); `L0B-c`, `L0B-e`, `L0B-g`, `L0B-h` |
| Blocker | AF-025; AF-020 (SD-10); AF-026 (cổng từ seed); kết quả PoC-6 |
| Task / người | `T08-S14-1`…`4` · A · Codex / Claude, `S14-3` + opus |
| DoD riêng | Handler `ResidencyEnded` thu hồi pass (hoàn tất FR-RES-05); mục hạn chế "chụp lại QR" cho luận văn (FR-QR-12) |
| Test bắt buộc | Bất biến sequence §2 #01; NT-H1…H6, NT-B8, NT-A3, NT-C1; giới hạn/căn tạo song song; chiều ra khi hết lượt; nhập bù có cờ |
| Rủi ro / dự phòng | Camera iOS ⇒ PoC-6 sớm, luôn có nhập mã tay |
| Ranh giới PR | 4 PR |

### S15 — QR thiết bị (đợt 2, Q1)

| Mục | Nội dung |
|---|---|
| Kết quả | Sinh và quản lý QR thiết bị; quét chỉ mở checklist khi đúng người được giao, đúng thiết bị, đúng ca; QR hỏng nhập tay + ảnh, BQL xác nhận. SC-201; DEMO-03 đầy đủ |
| FR | 3 |
| Module / bảng | MNT: `asset_qr` (TableGroup `maintenance` ở DBML, DN-3); không phụ thuộc module QR (tránh cạnh cùng lớp L3, data-model §6A) |
| Endpoint / màn hình | api §8.9 (phần thiết bị) · UF-Y2, UF-Y5 |
| Phụ thuộc / bắt đầu khi | `S11`, `S14-3` (chỉ thành phần quét FE dùng chung), `L0B-h` |
| Blocker | CR-002 (SD-08: QR chỉ bắt buộc cho WO bảo trì có thiết bị); ca = cửa sổ giờ (D-081, đã quyết) |
| Task / người | `T08-S15-1` (module MNT) · B · Codex / Claude |
| DoD riêng | — |
| Test bắt buộc | NT-H4, NT-H7; sai người/thiết bị/ca bị từ chối + audit `qr.asset_denied`; mã ngẫu nhiên tra phía máy chủ |
| Rủi ro / dự phòng | — |
| Ranh giới PR | 1 PR |

### S16 — AI Gateway và A1 phân loại phản ánh (đợt 3)

| Mục | Nội dung |
|---|---|
| Kết quả | Gateway theo thứ tự đánh giá security §11.2, kiểm Kill Switch, PayloadGuard, External LLM tắt; baseline từ khóa luôn chạy; A1 gợi ý nhóm/ưu tiên kèm độ tin cậy, người quyết định; ca khẩn không qua AI. SC-301, SC-302, SC-305; DEMO-02 có A1 |
| FR | 6 |
| Module / bảng | AI: `ai_suggestion`, `ai_usage_log`, `ai_control_event` (từ `L0B-f`), `config_value` |
| Endpoint / màn hình | api §8.13 (phần Gateway, A1) · UF-H3, UF-R4, UF-B11, UF-Q4 · seq-08 |
| Phụ thuộc / bắt đầu khi | Người dùng cho đi tiếp sau đợt 2 (hoặc chọn thứ tự khác); `L0B-f`, `S09`, `S10` |
| Blocker | Mô hình cục bộ cho A1 chưa chọn (không Python ML Worker) — UNKNOWN; LLM provider, Payload Approval Policy chưa duyệt (giữ tắt) |
| Task / người | `T08-S16-1`, `2` · A · Codex / Claude, `S16-1` + opus |
| DoD riêng | Báo cáo đánh giá A1 so baseline (success-criteria §5.1) trên DS-6 |
| Test bắt buộc | Bất biến sequence §2 #08; NT-G1, NT-G3, NT-G4; AI tắt ⇒ luồng thủ công chạy; dưới ngưỡng không gợi ý; chạy lại SC-111 |
| Rủi ro / dự phòng | Mô hình cục bộ trong Node không đạt ⇒ chỉ baseline + báo cáo trung thực (success-criteria §5.1) |
| Ranh giới PR | 2 PR |

### S17 — A2 hỏi đáp có trích dẫn (đợt 3)

| Mục | Nội dung |
|---|---|
| Kết quả | Quản lý tài liệu FAQ có hiệu lực, BQL duyệt; trả lời kèm nguồn; từ chối khi thiếu căn cứ, câu pháp lý, dữ liệu căn khác. SC-303, SC-305; DEMO-08 (A2) |
| FR | 5 |
| Module / bảng | AI: `kb_document`, `kb_document_version` (FTS) |
| Endpoint / màn hình | api §8.13 (KB, FAQ) · UF-H6, UF-R10 |
| Phụ thuộc / bắt đầu khi | `T08-S16-1` |
| Blocker | Chất lượng FTS tiếng Việt UNKNOWN |
| Task / người | `T08-S17-1`, `2` · B · Codex / Claude |
| DoD riêng | Báo cáo Recall@K, MRR, từ chối đúng, rò dữ liệu căn khác = 0 (success-criteria §5.2) trên DS-7 |
| Test bắt buộc | NT-G5; chỉ tài liệu đã duyệt và còn hiệu lực; trích dẫn có phiên bản |
| Rủi ro / dự phòng | Truy xuất kém ⇒ baseline từ khóa, nêu trung thực |
| Ranh giới PR | 2 PR |

### S18 — A3 bất thường chỉ số nước (đợt 3)

| Mục | Nội dung |
|---|---|
| Kết quả | Quy tắc cứng + thống kê có ngưỡng cấu hình; cờ "cần kiểm tra"; KY đóng cờ kèm kết luận; đồng hồ tổng so tổng nhánh; báo cáo % thất thoát (bổ sung FR-AUD-03). SC-304; DEMO-08 (A3) |
| FR | 4 |
| Module / bảng | AI: `anomaly_flag`; đọc tiêu thụ qua cổng MTR |
| Endpoint / màn hình | api §8.13 (A3) · UF-Y4, UF-B10, UF-Q2 |
| Phụ thuộc / bắt đầu khi | `T08-S16-1`, `S05`; seed DS-4 ≥ 12 kỳ |
| Blocker | — |
| Task / người | `T08-S18-1` · A · Codex / Claude |
| DoD riêng | Báo cáo precision/recall và cảnh báo giả mỗi căn mỗi kỳ (success-criteria §5.3) |
| Test bắt buộc | Thiếu lịch sử ⇒ không tính; Kill Switch chặn A3 (NT-G1); nhãn không gọi là rò rỉ |
| Rủi ro / dự phòng | — |
| Ranh giới PR | 1 PR |

### S19 — OCR số đồng hồ (đợt 4, có điều kiện)

| Mục | Nội dung |
|---|---|
| Kết quả | OCR đọc số từ ảnh, người xác nhận trước khi lưu; nhập tay luôn dùng được. SC-401…404 |
| FR | 3 |
| Module / bảng | AI/MTR: `ocr_attempt`, `meter_reading.source` |
| Endpoint / màn hình | api §8.13 (OCR) · UF-Y3 |
| Phụ thuộc / bắt đầu khi | **Điều kiện cứng SC-404:** 100–200 ảnh có quyền sử dụng và bảng kiểm kê; `T08-S16-1`, `S05` |
| Blocker | Bộ ảnh; công cụ OCR cục bộ trong Node (không Python ML Worker) UNKNOWN |
| Task / người | `T08-S19-1` (người kiểm kê), `T08-S19-2` · B · Codex / Claude |
| DoD riêng | Không đủ ảnh ⇒ ghi "không đánh giá" và lý do (SC-404), lát dừng ở `S19-1`; người dùng ghi decision-log (success-criteria §8.2) |
| Test bắt buộc | Số chưa xác nhận không bao giờ lưu (điều kiện cứng); Kill Switch chặn OCR; ảnh không ra ngoài (D-022) |
| Rủi ro / dự phòng | Engine OCR không đạt ⇒ dừng, ghi hạn chế |
| Ranh giới PR | 1 PR tài liệu + 1 PR mã |

### S20 — IoT giả lập (đợt 5)

| Mục | Nội dung |
|---|---|
| Kết quả | Simulator phát sự kiện lặp, trễ, mất kết nối; chống tạo trùng theo định danh sự kiện; dữ liệu gắn `nguồn = giả lập`; im lặng = "không biết". SC-501…504; DEMO-09 |
| FR | 4 |
| Module / bảng | SIM: `iot_device`, `iot_event` (không MQTT) |
| Endpoint / màn hình | api §8.14 (2) · UF-Y5 (trạng thái); FR-SIM-01/02 không màn hình riêng |
| Phụ thuộc / bắt đầu khi | `S11` (`asset`) |
| Blocker | AF-026 (`iot_device` từ seed) |
| Task / người | `T08-S20-1` · A · Codex / Claude |
| DoD riêng | Mục hạn chế: simulator không chứng minh mạng/cảm biến thật (SC-504) |
| Test bắt buộc | Chuỗi lặp/trễ/mất ⇒ không trùng; im lặng ⇒ `unknown` |
| Rủi ro / dự phòng | — |
| Ranh giới PR | 1 PR |

## 7. Backlog task và phân công

Mỗi task = một nhánh/worktree + một PR. KT = kích thước (AS-04); TT = mức tự tin của ước lượng (C cao, TB trung bình,
T thấp). Agent: mặc định Codex implement / Claude review; "+ opus" = thêm `opus-architect` review độc lập. Phạm vi là
module/thư mục dự kiến (tên thư mục chốt ở TASK-009). Người chủ A/B theo AS-01. Task KT = L đã cân nhắc tách và ghi lý do giữ.

| Task | Mục tiêu | Phạm vi | KT | TT | Phụ thuộc | Người | Agent |
|---|---|---|---|---|---|---|---|
| T08-L0A-1 | Khung monorepo NestJS + React/Vite/Tailwind, Compose (PG 17), `/health`, `/ready`, log không PII; xác minh môi trường agent (AS-05) | gốc repo, `apps/api`, `apps/web`, Compose | M | TB | Gate 4, gỡ D-002 cho `L0A`, đồng ý gói + Compose (mục 14) | A | Codex / Claude |
| T08-L0A-12 | CI tối thiểu ngay sau khung: lint, typecheck, test với PostgreSQL, migration trên DB sạch, `scripts/check.ps1`; sau đó thêm luật phụ thuộc module (cùng PoC-7) và cổng NT-A (khi `L0A-6` merge). CI là việc cắt ngang ⇒ cùng người với nền (`AGENTS.md`) | `.github/workflows` | M | TB | L0A-1, đồng ý pipeline (mục 14) | A | Codex / Claude |
| T08-L0A-2 | PoC-1; migration SQL-first; vai DB, GRANT/REVOKE, trigger chỉ-thêm; bảng mốc `project`, `building` (ghi chú thiết kế ở 5.1); NT-E1/E3 | thư mục migration, cấu hình vai DB | M | TB | L0A-12 (CI cơ bản) | A | Codex / Claude + opus |
| T08-L0A-3 | Nền L0: `TxContext`, `AuditService`, `Idempotency` (NT-J1…J6), bus sự kiện đồng bộ, cổng `Clock` (múi giờ Asia/Ho_Chi_Minh, giả lập giờ trong test), log có cấu trúc kèm request id, định dạng lỗi; PoC-7 | module `platform` | M | TB | L0A-2 | A | Codex / Claude |
| T08-L0A-5 | Xác thực: tài khoản, phiên DB, đăng nhập/đăng xuất/`me`, CSRF, khóa tạm, băm mật khẩu; NT-F1…F7 | module `auth` | M | TB | L0A-2 | A | Codex / Claude |
| T08-L0A-4 | PoC-2; `JobQueuePort`, worker, reaper, `GET /jobs/{id}` | `platform` (jobs) | M | T | L0A-3 | A | Codex / Claude |
| T08-L0A-14 | Fixture kỳ vọng NT-A **độc lập** với Policy: viết từ SRS §3 và `permission-matrix.json`, người rà từng hàng (NT-A2) | thư mục test quyền (fixture) | M | TB | L0A-1 | B | Codex / Claude |
| T08-L0A-6 | PoC-3; Policy deny-by-default + Guard, phạm vi tòa, PII theo vai trò, harness NT-A đọc fixture `L0A-14`, ghi `authz.denied` (AF-024); kiểm quan hệ theo ngày qua stub `ResidencyReader` (chạy lại thật ở `S01-2`). Giữ M vì fixture đã tách | `auth` (policy), harness test quyền | M | T | L0A-3, L0A-5, L0A-14 | A | Codex / Claude + opus |
| T08-L0A-7 | `approval_request` + kiểm tách lập/duyệt; audit `separation_disabled` (NT-D3) | `platform` (approval) | S | C | L0A-6 | A | Codex / Claude |
| T08-L0A-8 | PoC-4; kiểm tra đầu vào toàn cục, sinh OpenAPI, ánh xạ lỗi, **sinh client FE có kiểu** (để lát dựng màn hình từ E1) | khởi động `apps/api`, client `apps/web` | S | TB | L0A-3 | A | Codex / Claude |
| T08-L0A-9 | Module FILE: tải lên/xuống theo quyền đối tượng; AF-014; NT-B7 | module `files` | S | C | L0A-6 | B | Codex / Claude |
| T08-L0A-10 | Khung FE: đăng nhập, shell theo vai trò, dùng client sinh từ `L0A-8`, ánh xạ lỗi; PoC-5 (phần build) | `apps/web` | M | TB | L0A-5, L0A-8 | B | Codex / Claude |
| T08-L0A-11 | Seed nền + reset tất định (mục 11.1), gồm phạm vi vai trò | thư mục seed (nền) | S | C | L0A-6 | B | Codex / Claude |
| T08-L0A-15 | Nền giao diện dùng chung (5.1, L0A-o) + trang mẫu dùng mọi component | `apps/web` (components, định dạng) | M | TB | L0A-10 | B | Codex / Claude |
| T08-L0A-13 | Tổng hợp PoC (`docs/poc/poc-results-v0.1.md`), ghi decision-log, đề xuất lệnh build/test cho TASK-009; nêu lệch thiết kế cần CR (nếu có) | `docs/poc/` | S | C | mọi task `L0A` khác | A | Claude / Codex |
| T08-L0B-1 | Quản trị tài khoản/vai trò/phạm vi (endpoint mở rộng, không sửa lõi Policy); NT-I1/I2 | `auth` (admin), màn hình QT | S | C | `L0A` | B | Codex / Claude (A review người) |
| T08-L0B-2 | Lập lịch theo slot trên `JobQueuePort` | `platform` (jobs) | S | TB | `L0A` | A | Codex / Claude |
| T08-L0B-3 | Giới hạn tốc độ theo endpoint; NT-H5 | middleware `apps/api` | S | TB | `L0A` | A | Codex / Claude |
| T08-L0B-4 | Sao lưu/khôi phục + diễn tập khôi phục vào DB tạm | thư mục ops | S | TB | `L0A` | B | Codex / Claude |
| T08-L0B-5 | Job retention bằng `sa_retention` | `platform` (retention) | S | TB | L0B-2 | A | Codex / Claude |
| T08-L0B-6 | Kill Switch + cờ AI, QT-09; NT-G2, G6, G7, G8 | module `ai` (control) | M | TB | `L0A` | A | Codex / Claude + opus |
| T08-L0B-7 | PWA (manifest, service worker) + khung nhập bù ngoại tuyến; PoC-5 (phần PWA) | `apps/web` | M | T | L0A-10, L0B-11 | B | Codex / Claude |
| T08-L0B-8 | PoC-6 giải mã QR trên iPhone + Android (người chạy trên thiết bị) | trang thử `apps/web`, báo cáo | S | T | L0B-7 | B | Codex / Claude |
| T08-L0B-9 | Kiểm lệch OpenAPI sinh từ mã với 200 endpoint của api §8 (script + báo cáo) | thư mục test/script | S | TB | các lát đợt 1 | B | Codex / Claude |
| T08-L0B-10 | Phát hành theo ADR-P11/P12: image có tag, duyệt triển khai thủ công, rollback = tag trước, sao lưu trước migrate, kiểm migration mở rộng/co lại. **Có cổng:** cần người dùng đồng ý Dockerfile/pipeline | Dockerfile, workflow phát hành, `docs/` | M | TB | L0B-4, đồng ý người dùng | A | Codex / Claude |
| T08-L0B-11 | Môi trường demo HTTPS cho thiết bị thật | cấu hình ops/Compose | S | T | `L0A`, đồng ý công cụ | B | Codex / Claude |
| T08-L0B-12 | Rà ASVS chọn lọc + sửa (header, CSP, cookie, tệp tải lên, quét phụ thuộc) | middleware `apps/api`, `docs/reviews/` | M | TB | các lát đợt 1 | A | Codex / Claude + opus |
| T08-L0B-13 | Công cụ E2E trình duyệt + kịch bản DEMO-01 tự động | thư mục e2e | M | TB | L0A-15, đồng ý gói | B | Codex / Claude |
| T08-S01-1 | Không gian: tầng, căn (diện tích, loại, tình trạng); tòa từ seed + endpoint đọc (AF-026 mặc định) | module RES (space) | M | TB | `L0A` | A | Codex / Claude |
| T08-S01-2 | Người + quan hệ cư trú: tạo, duyệt/từ chối (D-072), nhiều quan hệ, EXCLUDE chủ chồng; cài `ResidencyReader` thay stub; FR-AUTH-03 | RES (people) | M | TB | S01-1 | A | Codex / Claude |
| T08-S01-3 | Kết thúc/hồi tố quan hệ; job `apply_end`/`sweep_end`; `ResidencyEnded`; tạm trú (FR-RES-09) | RES (people), handler registry | M | TB | S01-2, L0B-2 | A | Codex / Claude + opus |
| T08-S01-4 | Chế độ lịch sử chỉ đọc (FR-RES-16, RS-23) + bộ NT-C cho cư trú; DEMO-07 phần cư trú | RES (đọc), `apps/web` | M | TB | S01-3 | B | Codex / Claude |
| T08-S02-1 | `config_value` theo ngày + `water_tier` + danh mục khóa (SR-11) | module CFG | M | C | `L0A` | B | Codex / Claude |
| T08-S02-2 | Đề nghị–duyệt cấu hình (D-062, D-067); màn hình QT/BQL/KT | CFG, `apps/web` | M | TB | S02-1 | B | Codex / Claude |
| T08-S03-1 | Xe: đăng ký–duyệt–ngừng; cảnh báo biển trùng/giới hạn; handler `ResidencyEnded` | RES (vehicle) | M | C | S01-3, S02-1 | B | Codex / Claude |
| T08-S03-2 | Thẻ Cấp/Khóa/Mất; BV tra cứu chỉ đọc; `VehicleCountReader` | RES (vehicle), `apps/web` (BV) | S | C | S03-1 | B | Codex / Claude |
| T08-S04-1 | Thông báo: soạn, phạm vi dự án/tòa/tầng/căn, duyệt, đính kèm, hiệu lực, thu hồi/đính chính; `NotificationPort` | module NTF | M | TB | S01-2 | B | Codex / Claude |
| T08-S04-2 | Outbox gửi, trạng thái gửi/nhận/đọc, kênh ngoài mô phỏng, "Gửi lỗi" + thử lại (seq-07) | NTF | M | TB | S04-1, L0A-4 | B | Codex / Claude |
| T08-S04-3 | `staff_alert` + `GET /me/alerts`; nhắc chưa đọc; ghi "đã dán giấy"; nhắc rà soát cư dân (FR-RES-08) | NTF, `apps/web` | S | TB | S04-2, L0B-2 | B | Codex / Claude |
| T08-S05-1 | Đồng hồ, kỳ, nhập chỉ số kèm ảnh, chặn số giảm, thiếu chỉ số, đồng hồ tổng; KY-05 mobile | module MTR | M | TB | S01-1, S02-1, L0A-9 | A | Codex / Claude |
| T08-S05-2 | Thay đồng hồ (duyệt), kiểm lần hai, khóa kỳ, chỉ số giữa kỳ; cổng đọc tiêu thụ | MTR | M | TB | S05-1 | A | Codex / Claude |
| T08-S06-1 | PAY lõi: `receivable`, `ledger_entry`, service ghi sổ nhận `TxContext`, khóa tiền theo căn, **service áp Dư có** (`credit_apply`, FR-PAY-03 phần tự bù), hàm đối soát sổ cái (`unit_credit` ≥ 0, tổng bất biến) dùng trong test, `DebtSummaryReader` | module PAY | M | TB | `L0A` (PoC-7) | A | Codex / Claude + opus |
| T08-S06-2 | Loại phí + công thức (quản lý, xe tại ngày chốt, nước bậc, thủ công, làm tròn/VAT cấu hình, nhãn FR-FEE-11); fixture tính tay | module FEE | M | TB | S06-1, S02-1, S03-2, S05-2 | A | Codex / Claude |
| T08-S06-3 | Lập dự thảo hàng loạt (job) + lô kỳ × tòa + duyệt BQL/BQT (D-075); BL-03 | FEE, `apps/web` | M | TB | S06-2 | A | Codex / Claude |
| T08-S06-4 | Phát hành lô qua job cha/con → khoản phải thu + gọi service áp Dư có + thông báo; căn thiếu chỉ số; benchmark chunk (SQ-3, SC-431); test phát hành song song ghi thu (sequence §2 #06) | FEE | M | T | S06-3, S04-1, S07-1 | A | Codex / Claude + opus |
| T08-S07-1 | Ghi thu + Idempotency/trùng + phân bổ FIFO + tạo Dư có + biên nhận; KE-04/05. L vì ghi thu và phân bổ là một giao dịch (seq-03), tách không an toàn | PAY | L | TB | S06-1, S04-1 | B | Codex / Claude + opus (A review người) |
| T08-S07-2 | Hàng chờ chưa định danh + gán; nhập sao kê thủ công; adapter mô phỏng | PAY | M | TB | S07-1 | B | Codex / Claude (A review người) |
| T08-S07-3 | Nhắc nợ (lịch), báo cáo aging, cư dân xem nợ/biên nhận (AF-022); DEMO-01 đầu-cuối. Không đọc bảng FEE (xem thông báo phí qua endpoint FEE) | PAY, `apps/web` | M | TB | S07-2, S06-4, L0B-2 | B | Codex / Claude (A review người) |
| T08-S08-1 | Đề nghị/duyệt điều chỉnh; công nợ âm → Dư có (D-083); thông báo cư dân về điều chỉnh | PAY | M | TB | S06-4, S07-3 | A | Codex / Claude + opus |
| T08-S08-2 | Hủy–thay thế thông báo chưa thu (FR-PAY-12, AF-003), FEE gọi PAY đọc phân bổ | FEE | M | TB | S08-1 | A | Codex / Claude + opus |
| T08-S08-3 | Đảo/chuyển giao dịch nhầm căn; chặn khi Dư có đã tiêu (13 ca §5.3.1); hoàn tiền | PAY | M | T | S08-1, re-check G3-RV-01 | A | Codex / Claude + opus |
| T08-S08-4 | Đính chính chỉ số sinh chênh lệch (FEE điều phối, khóa căn → đồng hồ); PoC-7 lần hai | FEE, MTR, PAY (qua service) | M | T | S08-2, S05-2 | A | Codex / Claude + opus |
| T08-S08-5 | Đóng sổ kỳ (checklist 4 điều kiện) + điều chỉnh sau đóng sổ; DEMO-06 | PAY | S | TB | S08-3, S08-4 | A | Codex / Claude + opus |
| T08-S09-1 | Tạo ticket (cư dân/HC nhập hộ, ảnh), phân loại phạm vi, phân công, work order | module TKT | M | TB | S01-2, S02-1, S04-1 | B | Codex / Claude |
| T08-S09-2 | Vòng đời ST-07: mở lại, xác nhận cư dân, tự đóng (job), BQL kiểm sơ bộ | TKT | M | TB | S09-1, L0B-2 | B | Codex / Claude |
| T08-S09-3 | SLA theo ưu tiên + cảnh báo quá hạn (`staff_alert`); gộp ticket trùng | TKT | S | TB | S09-2, S04-3 | B | Codex / Claude |
| T08-S09-4 | Báo cáo tuần/tháng; DEMO-02 (không AI) | TKT, `apps/web` | S | C | S09-3 | B | Codex / Claude |
| T08-S10-1 | Hồ sơ sự cố: mở, nhật ký, phân công khi BQL vắng, xác nhận phục hồi, đóng, liên kết, hạ mức | TKT/EMG | M | TB | S09-1 | B | Codex / Claude |
| T08-S10-2 | Nhập bù ngoại tuyến; kênh khẩn chính (FR-EMG-04); DEMO-02 ca khẩn | TKT/EMG, `apps/web` | S | TB | S10-1, L0B-7 | B | Codex / Claude |
| T08-S11-1 | Tài sản, kế hoạch, checklist template, BQT duyệt nối tiếp | module MNT | M | TB | S09-1, S02-1 | B | Codex / Claude |
| T08-S11-2 | Sinh việc theo ca, checklist ảnh bắt buộc, BQL xác nhận, nhà thầu, lỗi → ticket, quá hạn; DEMO-03 (không QR) | MNT | M | TB | S11-1, L0B-2, S04-3 | B | Codex / Claude |
| T08-S12-1 | Danh mục tiện ích + `amenity_rule` + đóng bảo trì (BQL) | module AMN | S | C | S01-2, S02-1 | A | Codex / Claude |
| T08-S12-2 | Đặt chỗ slot (`EXCLUDE`) / sức chứa / quota; xác nhận tự động, duyệt tay theo cấu hình | AMN | M | T | S12-1 | A | Codex / Claude + opus |
| T08-S12-3 | Hủy/đổi trả quota, no-show, khách đi cùng, cảnh báo nợ (`DebtSummaryReader`), đóng bảo trì hủy lượt, handler `ResidencyEnded`; DEMO-05 | AMN | M | TB | S12-2, S04-1, S06-1 | A | Codex / Claude |
| T08-S13-1 | View `sa_report`, báo cáo cơ bản, quyền xem, xuất file không PII thừa | module AUD/OPS | M | TB | S01…S12 | A | Codex / Claude |
| T08-S13-2 | Đính chính nhật ký (FR-AUD-07); tra cứu nhật ký | AUD | S | C | S13-1 | A | Codex / Claude |
| T08-S13-3 | Nghiệm thu đợt 1: chạy DEMO, toàn bộ NT-*, diễn tập sao lưu; biên bản | `docs/evaluation/` | M | TB | S13-2, L0B-4, L0B-5, L0B-9, L0B-10, L0B-12, L0B-13 | A + B | người chạy; Claude tổng hợp |
| T08-S14-1 | QR khách/shipper, giới hạn/căn (AF-025), thu hồi, hiển thị QR; handler `ResidencyEnded` | module QR | M | TB | S13 | A | Codex / Claude |
| T08-S14-2 | Chuyển đồ/thi công: yêu cầu → duyệt → QR theo ngày/ca/cổng | QR | S | TB | S14-1 | A | Codex / Claude |
| T08-S14-3 | Chốt bảo vệ: quét hai bước, giảm lượt nguyên tử, chiều ra, nhật ký; test song song; thành phần quét FE dùng chung | QR, `apps/web` (BV) | M | T | S14-1, L0B-3, L0B-8 | A | Codex / Claude + opus |
| T08-S14-4 | Nhập bù tại chốt; báo cáo lượt QR; mục hạn chế FR-QR-12; DEMO-04 | QR, `docs/` | S | TB | S14-3, L0B-7 | A | Codex / Claude |
| T08-S15-1 | QR thiết bị **trong module MNT** (`asset_qr` thuộc TableGroup `maintenance`): sinh, quét đúng người/thiết bị/ca, QR hỏng; dùng thành phần quét FE của `S14-3`; DEMO-03 đầy đủ | MNT, `apps/web` | M | TB | S11-2, S14-3 | B | Codex / Claude |
| T08-S16-1 | AI Gateway: thứ tự đánh giá, Kill Switch, PayloadGuard, `ai_usage_log`, baseline từ khóa | module `ai` | M | TB | L0B-6, S09-4 | A | Codex / Claude + opus |
| T08-S16-2 | A1 gợi ý + độ tin cậy + ngưỡng + lưu quyết định + cảnh báo dấu hiệu khẩn; báo cáo đánh giá §5.1 | `ai`, `apps/web` | M | T | S16-1, S10-2 | A | Codex / Claude |
| T08-S17-1 | Tài liệu FAQ có hiệu lực, duyệt BQL, FTS | `ai` (kb) | S | TB | S16-1 | B | Codex / Claude |
| T08-S17-2 | Hỏi đáp có trích dẫn, từ chối, chặn căn khác/pháp lý; báo cáo §5.2 | `ai` | M | T | S17-1 | B | Codex / Claude |
| T08-S18-1 | A3 quy tắc + thống kê, cờ, đóng cờ, đồng hồ tổng, báo cáo thất thoát; báo cáo §5.3 | `ai` (anomaly) | M | TB | S16-1, S05-2 | A | Codex / Claude |
| T08-S19-1 | Kiểm kê bộ ảnh + giấy phép (SC-404); **bắt đầu sớm từ E0** (việc của người, không phụ thuộc) | `docs/evaluation/` | S | TB | — | B | người làm |
| T08-S19-2 | OCR qua Gateway + xác nhận trước khi lưu; báo cáo §5.4 | `ai`, MTR (qua service), `apps/web` | M | T | S19-1 đạt, S16-1, S05-2 | B | Codex / Claude |
| T08-S20-1 | Simulator + ingest chống trùng + nguồn giả lập + trạng thái "không biết"; DEMO-09 | module SIM, công cụ CLI | M | TB | S11-1 | A | Codex / Claude |

Tổng: 80 task (`L0A` 15, `L0B` 13, nghiệp vụ 52). Đợt 1 sau `L0A` (không tính `S13-3` chung): làn A 19 task (gồm `S13-1`, `S13-2`), làn B 19 task
(gồm `S07`). A giữ critical path; B nhận `S07` để ghi thu chạy song song với FEE, A là người review người cho mọi PR tiền
của B. Việc của người bắt đầu từ E0: `S19-1`, soạn DS-6/DS-7 (dữ liệu A1/A2), chuẩn bị iPhone/Android cho PoC-6.

## 8. Đồ thị phụ thuộc, critical path, chặng thực thi, thứ tự merge

### 8.1. Phụ thuộc cấp lát

Mũi tên X → Y nghĩa là Y (hoặc một task của Y) cần X (hoặc một task của X) merge trước; phụ thuộc chính xác ở cột
"Phụ thuộc" mục 7. Đường `==>` là critical path. Phụ thuộc cấp task `L0A` ở mục 5.4.

```mermaid
flowchart LR
  L0A ==> S01
  L0A --> S02
  L0A --> L0B
  L0B --> S01
  L0B --> S04
  L0B --> S09
  L0B --> S10
  S01 ==> S06
  S01 ==> S05
  S02 --> S05
  S01 --> S03
  S02 --> S03
  S01 --> S04
  S05 ==> S06
  S03 --> S06
  S04 --> S06
  S02 --> S06
  S06 ==> S07
  S04 --> S07
  S06 ==> S08
  S07 ==> S08
  S05 --> S08
  S01 --> S09
  S02 --> S09
  S04 --> S09
  S09 --> S10
  S09 --> S11
  S02 --> S11
  S04 --> S11
  S02 --> S12
  S04 --> S12
  S06 --> S12
  S08 ==> S13
  S10 --> S13
  S11 --> S13
  S12 --> S13
  S13 --> S14
  S14 --> S15
  S11 --> S15
  S13 --> S16
  S09 --> S16
  S10 --> S16
  S16 --> S17
  S16 --> S18
  S05 --> S18
  S16 --> S19
  S05 --> S19
  S11 --> S20
```

**Critical path theo phụ thuộc (cấp task):** `L0A` làn A (`L0A-1` → `-12` → `-2` → `-3`/`-5` → `-6` → `-7` …, 9 task
một người) → `L0B-2` → `S01-1` → `S01-2` → `S01-3` → `S03-1`/`S05-1` → `S05-2` → `S06-2` → `S06-3` → `S06-4`
→ `S07-3` → `S08-1` → `S08-2` → `S08-4` → `S08-5` → `S13`. `S06-1` không nằm trên đường găng (chỉ cần `L0A`) nhưng làm
sớm để mở `S07-1`. `S03` không có độ trễ: `S06-2` cần `S03-2` ⇒ B làm `S03` ngay khi `S01-3` merge.

**Theo tải làn:** ở E4–E5 làn B (ghi thu còn lại, ticket, sự cố, bảo trì) dài hơn làn A; Integration Owner xem lại ở
cuối E3 và chuyển `S11` sang A sau `S08` nếu cần (một chủ một module tại một thời điểm vẫn giữ).

### 8.2. Chặng thực thi (tương đối, không ngày)

"Chặng" là thứ tự thực thi; "đợt" là đợt của SRS. Mỗi người tối đa một task đang implement (mục 8.4).

| Chặng | Làn A (lõi, critical path) | Làn B (vận hành, giao diện, kiểm thử) | Điểm tích hợp / cổng ra |
|---|---|---|---|
| E0 | `L0A-1`, `-12`, `-2`, `-3`, `-5`, `-4`, `-6`, `-7`, `-8`, `-13` (tuần tự) | `L0A-14` (sau `L0A-1`), `L0A-9`, `-10`, `-11`, `-15` (sau `L0A-6`/`-8`/`-10`, tệp tách biệt); người: `S19-1`, DS-6/7 | Đóng `L0A` (mục 5.4) |
| E1 | `L0B-2` → `S01-1` → `S01-2` → `S01-3` → `S06-1` | `S02-1`, `S02-2`, `S04-1` (sau `S01-2`), `L0B-1`, `L0B-11` | `ResidencyReader` thật; cổng ghi sổ PAY |
| E2 | `S05-1` → `S05-2` | `S03-1` → `S03-2` (ngay sau `S01-3`), `S04-2`, `S07-1`, `L0B-13` | `VehicleCountReader`, cổng tiêu thụ, `NotificationPort` |
| E3 | `S06-2` → `S06-3` → `S06-4` | `S07-2`, `S04-3`, `S01-4`, `L0B-7` | Khoản phải thu thật từ phát hành; DEMO-01 đến bước 7 |
| E4 | `S12-1` → `S12-2` → `S12-3` | `S07-3`, `S09-1`, `S09-2` | DEMO-01 đầu-cuối; DEMO-05 |
| E5 | `S08-1` → `S08-5` | `S09-3`, `S09-4`, `S10`, `S11` (xem cân bằng tải 8.1), `L0B-8` | DEMO-06; DEMO-02, 03 (không QR) |
| E6 | `S13-1`, `S13-2`, `L0B-3`, `L0B-5`, `L0B-12`, `L0B-10` (nếu được đồng ý) | `L0B-4`, `L0B-9` | `S13-3` nghiệm thu đợt 1 → **mốc người dùng quyết định đi tiếp** |
| E7 (đợt 2) | `S14` | `S15` (sau `S14-3`) | DEMO-03 đầy đủ, DEMO-04 |
| E8 (đợt 3) | `L0B-6` → `S16` → `S18` | `S17` (sau `S16-1`) | DEMO-08 |
| E9 (đợt 4–5) | `S20` | `S19-2` (nếu `S19-1` đạt SC-404) | DEMO-09; báo cáo OCR hoặc "không đánh giá" |

### 8.3. Song song được / bắt buộc tuần tự

| Bắt buộc tuần tự | Lý do |
|---|---|
| `L0A-12` → `L0A-2` → `L0A-3` → `L0A-6` → `L0A-7` | Nền cắt ngang (DB, Policy, CI) do một người/agent (`AGENTS.md`); không merge nền khi chưa có CI |
| `S06-1` trước `S06-2` và `S07` | FEE→PAY một chiều (D-082); PAY định nghĩa cổng ghi sổ và áp Dư có |
| `S08` sau `S05`, `S06`, `S07` | Điều chỉnh/đảo/đính chính cần đủ ba luồng |
| `S13` sau mọi lát đợt 1; `S14` sau `S13` | D-079: đợt 1 trước; mốc kiểm tra success-criteria §8.2 |
| `S09-1` trước `S10`, `S11` | Liên kết ticket, `work_order` (MNT→TKT) |
| `S16-1` trước `S17`, `S18`, `S19` | Gateway + Kill Switch dùng chung |

Song song an toàn (module khác nhau, không chung tệp nóng): `S01` ∥ `S02`; `S05` ∥ `S03`/`S04`/`S07-1`; `S06-2…4` (FEE)
∥ `S07` (PAY); `S12` ∥ `S09`; `S08` ∥ `S10`/`S11`; `S14` ∥ `S15` (sau `S14-3`); `S17` ∥ `S18`.

### 8.4. Giới hạn WIP, file nóng, thứ tự merge (PROPOSAL)

| Tài nguyên | Chủ | Quy tắc |
|---|---|---|
| WIP | Mỗi người | ≤ 1 task đang implement + ≤ 1 PR đang review; ≤ 2 worktree implement cùng lúc toàn dự án |
| Chuỗi migration | Thành viên A (Integration Owner) | Một chuỗi duy nhất, chỉ tiến (không sửa migration đã merge); kiểu mở rộng/co lại để bản mã trước chạy được (ADR-P12); sao lưu trước migrate ở môi trường demo; tên có dấu thời gian UTC + module; mỗi migration chỉ đụng bảng của module mình; trước merge rebase lên `main`, migration mới xếp sau migration cuối của `main` (CI kiểm); tại một thời điểm chỉ một PR có migration ở trạng thái "sẵn sàng merge"; CI chạy migration xuôi trên DB sạch |
| Lõi Policy, Guard, `TxContext`, nội bộ `JobQueuePort` | Thành viên A | Chỉ PR của A. Phần mở rộng trên lõi (endpoint quản trị `L0B-1`, quy tắc Policy của module) do người khác làm với A là người review; lát thêm quy tắc trong tệp quy tắc **của module mình** |
| Fixture kỳ vọng NT-A | Thành viên B (`L0A-14`) | Viết độc lập với Policy; lát thêm hàng cho action của module mình, người rà đối chiếu SRS §3 |
| `permission-matrix.json`, `docs/design/*` | Người dùng (qua CR) | Lát không sửa; lệch thiết kế ⇒ change request, quay về TASK-007 |
| Seed nền | Thành viên B | Lát thêm tệp seed của module; đổi seed nền qua PR của chủ |
| OpenAPI, client FE | Sinh tự động (`L0A-8`) | Không sửa tay; xung đột ⇒ sinh lại |
| Khởi động `apps/api` (middleware, pipe) | Thành viên A | Một PR tại một thời điểm (`L0A-8`, `L0B-3` không chạy song song) |
| Khung FE (shell, điều hướng) và component dùng chung (`L0A-15`) | Thành viên B | Lát đăng ký route trong thư mục module; đổi shell qua PR của chủ |
| CI, Dockerfile, workflow phát hành | Thành viên A | PR riêng; người dùng đồng ý trước (pipeline/Dockerfile là ràng buộc `AGENTS.md`) |

Thứ tự merge: theo đồ thị 8.1 và cột phụ thuộc mục 7; trong một chặng, PR lớp dưới của DAG merge trước; PR đến sau rebase
và chạy lại CI. Không merge PR nào khi `main` đỏ.

## 9. Quy trình người ↔ agent

| Vai | Ai | Trách nhiệm |
|---|---|---|
| Task Owner | Thành viên A/B (mục 7) | Chọn task theo chặng; kiểm brief TASK-009; kiểm điều kiện bắt đầu và blocker; nghiệm thu lát |
| Implementing Agent | Codex (mặc định) | Làm trong worktree riêng `codex/<lát>-<chủ-đề>`; chỉ sửa phạm vi của task; chạy test + `scripts/check.ps1`; mở PR |
| Reviewer | Claude Code (mặc định; đảo khi Claude implement) | Review trong worktree riêng, ghim nhánh + SHA, ghi `docs/reviews/<reviewer>-<lát>.md`; re-check sau khi sửa |
| Advisor rủi ro cao | `opus-architect` | Review độc lập task đánh dấu "+ opus" (Policy, sổ cái, đồng thời, Kill Switch); chỉ đọc, không commit |
| Integration Owner | Thành viên A | Chuỗi migration, lõi Policy/`platform`, thứ tự merge, rebase, giữ `main` xanh |
| Merge Approver | Người dùng | Merge duy nhất; xác nhận xong lát; duyệt mọi mục ASK |

Luồng mỗi task: (1) Task Owner kiểm điều kiện bắt đầu → (2) tạo worktree + nhánh → (3) agent implement theo brief →
(4) agent chạy kiểm tra, mở PR theo `.github/pull_request_template.md` (đủ mục "Tried and dropped", "Constraint delta")
→ (5) reviewer review, tác giả trả lời từng finding (ACCEPT/REJECT/DEFER) → (6) re-check → (7) Integration Owner kiểm
migration/rebase → (8) người dùng merge → (9) Task Owner cập nhật `docs/plan/STATE.md` một dòng.

Quy tắc: **Handoff = mô tả PR** (task chưa có PR qua nhiều phiên dùng `docs/plan/handoff-<task>.md` cùng các mục); không
tạo template mới. Agent không đổi phạm vi; lệch thiết kế hoặc gặp mục ASK (MVP, bảo mật/riêng tư, chi phí, quy tắc
nghiệp vụ chưa xác minh) thì dừng và hỏi kèm mặc định. Không giả định agent có công cụ chưa kiểm (AS-05). Không viết
prompt chi tiết cho từng task ở đây: thuộc TASK-009.

## 10. Cổng chất lượng và DoD

### 10.1. (a) Điều kiện merge PR

- Lint, typecheck, test unit + tích hợp liên quan đạt trên CI (hoặc bằng chứng chạy cục bộ nếu AS-06 chưa có CI).
- `scripts/check.ps1` đạt (doc lint, decision-log, quét secret); `trace_lint` 0 ERROR nếu PR sửa tài liệu.
- Migration chạy xuôi trên DB sạch; không sửa migration đã merge.
- Cổng NT-A (ma trận quyền) đạt; mọi endpoint mới có ca "được" và "bị chặn".
- Review chéo xong, finding High/Medium đã xử lý hoặc DEFER có lý do; re-check xong.
- Không PII thật, không `.env`, không bí mật; D-022.
- Không đụng tệp ngoài phạm vi task; không sửa mục APPROVED.

### 10.2. (b) Điều kiện nghiệm thu lát (DoD lát)

- AC của mọi FR lát chủ đạt (test theo AC ở SRS, không chép AC vào kế hoạch).
- Ca phủ định quyền liên quan (NT-*) và cô lập theo tòa (NT-B3/B5) đạt.
- Bất biến sequence §2 liên quan có test trên PostgreSQL thật.
- Audit đúng sự kiện nghiệp vụ (security §8) và không chứa giá trị PII.
- DEMO phần của lát chạy trên seed; bằng chứng (log, ảnh, kết quả test) đính kèm PR cuối của lát.
- DoD riêng ở mục 6 đạt; `docs/plan/STATE.md` cập nhật.

### 10.3. Mức kiểm thử theo rủi ro

| Mức | Lát / task | Bắt buộc |
|---|---|---|
| Cao | `L0A-2`, `L0A-6`, `L0B-6`, `S01-3`, `S06`, `S07`, `S08`, `S12-2`, `S14-3` | Tích hợp trên PG thật; test song song (N luồng); bơm lỗi giữa chừng; E2E API của DEMO; review + opus; người dùng review kỹ |
| Trung bình | `S04`, `S05`, `S09`, `S10`, `S11`, `S14` (còn lại), `S15`, `S16`…`S19` | Tích hợp API + một luồng DEMO; ca phủ định |
| Thấp | danh mục CRUD (`S02-1`, `S03-2`, `S12-1`), báo cáo | Unit + tích hợp API; ca phủ định quyền |

Công cụ E2E trình duyệt chưa chọn (UNKNOWN): đề xuất ở `L0A-13`, dựng ở `L0B-13` khi người dùng đồng ý gói; trước đó DEMO
chạy tay theo kịch bản có ảnh/log làm bằng chứng.

### 10.4. NFR → lát (rev.1)

| NFR | Cài ở | Kiểm chứng |
|---|---|---|
| Yêu cầu: NFR-01 xác thực | `L0A-5` | NT-F1…F7 |
| Yêu cầu: NFR-02 kiểm quyền phía máy chủ | `L0A-6` + quy tắc từng lát | NT-A (cổng CI), NT-B/C/D trong DoD lát |
| Yêu cầu: NFR-03 bảo mật dữ liệu, đầu vào | `L0A-1` (log không PII), `L0A-8` (kiểm đầu vào), `L0B-3` (giới hạn tốc độ), `L0B-11` (TLS), `L0B-12` (ASVS) | NT-H5; báo cáo `L0B-12` |
| Yêu cầu: NFR-04 PII | `L0A-6` (ẩn theo vai trò), `L0A-3` (audit không PII), `L0A-11` (seed tổng hợp), `S13-1` (xuất báo cáo) | NT-I3, NT-I4; SC-413, SC-414 |
| Yêu cầu: NFR-05 toàn vẹn | `L0A-3` (`TxContext`), `S06`…`S08`, `S12-2`, `S14-3` | Bất biến sequence §2; test song song |
| Yêu cầu: NFR-06 VND, múi giờ, tiếng Việt | `L0A-3` (`Clock`), `L0A-15` (định dạng, giao diện) | SC-412; test biên ngày |
| Yêu cầu: NFR-07 khả dụng demo | `L0A-1` (Compose), `L0A-11` (reset seed), `L0B-4` | Diễn tập ở `S13-3` |
| Yêu cầu: NFR-08 hiệu năng demo | `S06-4` (phát hành), `S13-3` (thao tác thường) | SC-431, SC-432 (số đo thật) |
| Yêu cầu: NFR-09 cấu hình, adapter | `S02`; cổng L0 (`JobQueuePort`, `NotificationPort`, adapter thanh toán mô phỏng) | SC-117; rà mã |
| Yêu cầu: NFR-10 khả năng kiểm thử | DoD mục 10.2; seed DS-1…DS-9 (mục 11.1) | Mỗi FR có test ở lát chủ |
| Yêu cầu: NFR-11 giải thích AI | `S16`…`S18` | Báo cáo đánh giá success-criteria §5 |
| Yêu cầu: NFR-12 sao lưu | `L0B-4`, `L0B-10` (sao lưu trước migrate) | Diễn tập khôi phục; RPO 24 giờ / RTO 4 giờ (D-098) |
| Yêu cầu: NFR-13 ngoại tuyến hạn chế | `L0B-7`, `S10-2`, `S14-4` | Bản ghi nhập bù có cờ |

## 11. Dữ liệu tổng hợp và tích hợp

### 11.1. Seed (chỉ dữ liệu giả, gắn nhãn tổng hợp)

| Bộ | Lát tạo | Nội dung (tham số là PROPOSAL) | Ca biên chèn sẵn |
|---|---|---|---|
| Seed nền (DS-1 phần mốc) | `L0A-11` | 2 tòa (A, B); tài khoản mỗi vai trò (RES, HC, BQL, KT, TQ, KY, BV, QT, BQT); nhân viên chỉ tòa A và chỉ tòa B; nhân viên toàn dự án; một người vừa là nhân viên vừa là cư dân | Nhân viên một tòa cố truy cập tòa kia |
| DS-1 cấu trúc | `S01` | Mỗi tòa tham số tầng × căn/tầng; mặc định demo ≈ 2 × 10 × 8 = 160 căn; bộ `perf` ≈ 1.000 căn chỉ cho benchmark | Căn trống |
| DS-2 cư dân | `S01`, `S03` | Chủ/thuê/ở cùng; đồng sở hữu có ghi chú; một người nhiều căn; quan hệ đã kết thúc; chuyển nhà giữa kỳ; xe theo loại, thẻ | Quan hệ hết hạn hôm qua; biển số trùng; vượt giới hạn xe |
| DS-3 biểu phí | `S02` | Phí quản lý/m², phí xe theo loại, bậc nước, hạn, ngày hiệu lực; giá trị giả định (A28, A29) | Đổi giá giữa kỳ |
| DS-4 chỉ số | `S05`, `S18` | ≥ 12 kỳ mỗi căn | Số giảm, 0 kéo dài, nhảy, thay đồng hồ, thiếu chỉ số, đính chính |
| DS-5 giao dịch | `S07`, `S08` | Thu đủ/thiếu/dư | Chuyển khoản không nội dung (chưa định danh), trùng tham chiếu, ghi nhầm căn, Dư có đã tiêu rồi đảo |
| DS-6, DS-7 AI | `S16`, `S17` | Phản ánh tiếng Việt tự soạn có nhãn; FAQ có hiệu lực + bộ câu hỏi | Ca khẩn; câu không có đáp án; câu hỏi về căn khác |
| DS-8 xe/thẻ, tiện ích, QR | `S03`, `S12`, `S14` | Tiện ích slot và sức chứa; cổng; pass | Slot cuối; sức chứa sắp đầy; QR còn 1 lượt; QR hết hạn |
| DS-9 IoT | `S20` | Chuỗi sự kiện | Lặp, trễ, mất, im lặng |

Quy tắc: seed và reset tất định (hạt giống cố định), chạy lại cho cùng kết quả; seed nền ở `L0A`, seed từng lát trong lát
đó; tên/SĐT giả rõ ràng, email dùng miền dành riêng `example.test` (FACT: RFC 2606 dành `.test`, `example.*`); không ảnh
thật của người; ảnh đồng hồ là ảnh tổng hợp hoặc tự chụp có đồng ý (success-criteria §7).

### 11.2. Điểm tích hợp giữa lát

| Cổng / sự kiện | Cung cấp | Dùng bởi |
|---|---|---|
| `PolicyPort`, `ResidencyReader` | `L0A` (giao diện), `S01-2` (cài) | mọi lát |
| `ResidencyEnded` (sự kiện đồng bộ) | `S01-3` | `S03-1`, `S12-3`, `S14-1` |
| `approval_request` + SoD | `L0A-7` | `S01`, `S02`, `S03`, `S05`, `S06`, `S08`, `S11`, `S04`, `S14`, `S17` |
| `NotificationPort`, `staff_alert` | `S04` | `S06`, `S07`, `S08`, `S09`, `S10`, `S11`, `S12`, `S14`, `S16` |
| `VehicleCountReader` | `S03-2` | `S06-2` |
| Cổng tiêu thụ theo kỳ | `S05-2` | `S06-2`, `S08-3`, `S18` |
| Service ghi sổ PAY, áp Dư có, `DebtSummaryReader` | `S06-1` | `S06-4`, `S07`, `S08`, `S12-3` |
| Liên kết ticket, `work_order` | `S09` | `S10`, `S11`, `S15` |
| AI Gateway + Kill Switch | `L0B-6`, `S16-1` | `S17`, `S18`, `S19` |
| View báo cáo `sa_report` | `S13-1` | `S14-4`, `S18` (bổ sung FR-AUD-03) |

## 12. Sổ rủi ro

Khả năng (K) và ảnh hưởng (Ả): C cao, TB trung bình, T thấp — đánh giá của kế hoạch (ASSUMPTION).

| Id | Rủi ro | K | Ả | Giảm thiểu | Dự phòng | Chủ |
|---|---|---|---|---|---|---|
| R-01 | Auth/Policy tự lắp có lỗ hổng (BOLA, lọt phạm vi tòa, SoD) | TB | C | Deny-by-default từ `L0A-6`; harness NT-A với fixture kỳ vọng độc lập; NT-B/C/D trong DoD từng lát; opus review | Chặn merge khi NT-* đỏ; sửa trước khi lát sau dùng | A |
| R-02 | Migration + vai DB: `sa_app` lỡ là chủ bảng ⇒ GRANT vô hiệu; migration lệch giữa hai nhánh | TB | C | PoC-1; bảng thuộc `sa_owner` (data-model §7); test NT-E1 trong CI; một chủ chuỗi migration (8.4) | Migration sửa chữa tiến (không sửa migration cũ) | A |
| R-03 | Công lắp NestJS (module, guard, TxContext, worker) lớn hơn dự kiến ⇒ `L0A` kéo dài | C | C | `L0A` chia 15 task nhỏ; PoC trước khi xây rộng; AS-04 ước lượng lại sau `L0A-3` | Giảm tính năng `L0B` không chặn đợt 1; báo người dùng để xem mục 13 | A |
| R-04 | Coupling FEE→PAY: vòng phụ thuộc hoặc deadlock khi phát hành/đính chính song song ghi thu | TB | C | PoC-7; `S06-1` tách trước; thứ tự khóa data-model §6; `lock_timeout` | Gộp BILLING (D-082) | A |
| R-05 | PWA/camera QR trên iOS không ổn định (`BarcodeDetector` tắt mặc định — SOURCE CLAIM) | C | TB | PoC-6 sớm (`L0B-8`, ngay khi có PWA); HTTPS cho thiết bị thật | Nhập mã tay luôn có; ghi hạn chế luận văn | B |
| R-06 | Năng lực 2 người: số giờ/tuần chưa biết; người thành nút cổ chai review/merge | C | C | Hai làn, WIP ≤ 1; agent implement, người review có trọng tâm; mốc kiểm tra sau `S13` | Mục 13 (thứ tự cắt, người dùng quyết) | Người dùng |
| R-07 | PoC-2 pg-boss đạt ⇒ `job_queue` của DBML không còn đúng (đổi đường cơ sở Gate 3) | TB | TB | Giữ `JobQueuePort`; trình CR ở `L0A-13` (DN-4) | Tự dựng `SKIP LOCKED` (đã thiết kế) | A |
| R-08 | Sai tiền ở đảo/Dư có (G3-RV-01) | TB | C | Chặn `S08-3` đến khi re-check; 13 ca §5.3.1; kiểm tổng bất biến sau mỗi test | Chặn thao tác, xử lý tay (D-081) | A |
| R-09 | A1/A4 cục bộ không khả thi trong Node khi không có Python ML Worker | C | TB | Baseline luôn có; đánh giá trung thực | Chỉ baseline; A4 "không đánh giá" (SC-404) | A/B |
| R-10 | CR-002 chưa duyệt kéo dài | TB | T | Cài theo SRS/SD-08 hiện hành; task điều kiện | Ghi hạn chế | Người dùng |
| R-11 | CI không dùng được hoặc hết hạn mức (AS-06) | TB | TB | Kiểm ở `L0A-12` | Chạy cục bộ + bằng chứng trong PR | B |
| R-12 | Agent lệch phạm vi hoặc tự đổi thiết kế | TB | TB | Brief TASK-009 nêu tệp được sửa; review kiểm phạm vi; CR khi lệch | Từ chối PR | Reviewer |
| R-13 | Lỗi tích hợp dồn đến `S13` | TB | TB | Mỗi lát chạy DEMO phần mình; cổng tích hợp 11.2 có test hợp đồng | Thêm chặng sửa trước mốc đợt 1 | A + B |
| R-14 | Hiệu năng phát hành 1 kỳ vượt 60 s (SC-431, giữ chỗ) | T | TB | Benchmark chunk ở `S06-4` | Đổi cỡ chunk; ghi số đo thật | A |
| R-15 | Codex re-check G3-RV-01 trễ ⇒ `S08-3` trên critical path bị chặn | TB | C | Yêu cầu re-check ngay sau Gate 4, song song `L0A` | Làm `S08-1`, `-2`, `-4` trước | Người dùng |
| R-16 | CR thường xuyên vào ma trận quyền/thiết kế (người dùng sở hữu) làm chậm lát | TB | TB | Gom CR theo chặng; lát dùng mặc định đã ghi | Hoãn phần bị ảnh hưởng, ghi hạn chế | Người dùng |
| R-17 | Thành viên A quá tải: critical path + Integration Owner + lõi Policy + review người cho PR tiền của B | C | C | B nhận fixture NT-A, FILE, seed, khung FE, `S07`; opus review độc lập task rủi ro cao; cân bằng tải cuối E3 | Chuyển `S11`/`S12` giữa hai làn; báo người dùng | A + người dùng |
| R-18 | Sai mốc ngày/múi giờ (00:00 ngày sau `valid_to`, ngày chốt kỳ, hạn) | TB | C | Cổng `Clock` ở `L0A-3`; test biên trong DoD | — | A |

## 13. Phương án dự phòng thứ tự cắt (PROPOSAL, chờ người dùng — D-013)

Không cắt gì khi người dùng chưa yêu cầu. Thứ tự dưới đây lấy từ success-criteria §8.2 (IoT → A4 → A3 → A2 → U1 → Q3 → A1)
và được hiệu chỉnh theo D-079; phát hiện mâu thuẫn ghi ngay dưới bảng.

| Thứ tự | Lát | Phụ thuộc khiến cắt không an toàn |
|---|---|---|
| 1 | `S20` IoT giả lập | Không lát nào phụ thuộc |
| 2 | `S19` OCR | Không lát nào phụ thuộc; nhập tay luôn có |
| 3 | `S18` A3 | Báo cáo thất thoát nước (một mục FR-AUD-03) mất theo; ghi hạn chế |
| 4 | `S17` A2 | Không lát nào phụ thuộc |
| 5 | `S16-2` A1 | **Không cắt `S16-1`** khi còn bất kỳ lát AI nào; `L0B-6` Kill Switch là hạ tầng ADR-P15, giữ khi có AI |
| 6 | `S14-3` Q3 (màn hình bảo vệ) | **Không an toàn:** Q2 (`S14-1`, `S14-2`, không cắt) cần bước kiểm tại chốt để giảm lượt (FR-QR-07); nếu cắt Q3 thì phải giữ tối thiểu API kiểm + quyết định và một màn hình tối giản ⇒ đề xuất **không cắt** |

Mâu thuẫn cần người dùng xác nhận: success-criteria §8.2 xếp **U1** (`S12`) vào danh sách có thể cắt, nhưng D-079
(30/10/2026, mới hơn) đặt U1 trong đợt 1 bắt buộc. Kế hoạch theo D-079: **không** đưa `S12` vào thứ tự cắt.
Không bao giờ cắt (D-009, D-079): L1–L9, V1, U1, Q1, Q2 và mọi lát nền (`L0A`, `L0B-a`…`e`, `L0B-g`, `L0B-i`).

## 14. Checklist duyệt Gate 4

| # | Người dùng kiểm | Nơi xem |
|---|---|---|
| 1 | Phủ đủ 146 FR, mỗi FR một lát chủ; 5 FR không cần mã có lý do | 3.2, 3.3, 3.4 |
| 2 | Thứ tự đợt đúng D-079; không có nhãn cắt phạm vi | 3.1, 13 |
| 3 | Lát 0 tách `L0A`/`L0B` có lý do; 7 PoC có tiêu chí đạt/không đạt và dự phòng (D-080) | 5 |
| 4 | Ngưỡng PROPOSAL chấp nhận được: PoC-6 (19/20, ≤ 3 s), cỡ seed (160 căn demo, ~1.000 căn perf); benchmark chunk của PoC-2 đo thật ở `S06-4` (lệch một phần D-080) | 5.3, 11.1 |
| 5 | Phân công: Thành viên A/B và vai Integration Owner (AS-01); Merge Approver là người dùng (AS-02); Codex implement / Claude review (AS-03) | 1, 7, 9 |
| 6 | Critical path, chặng, quy tắc file nóng và chuỗi migration | 8 |
| 7 | Cổng merge PR và DoD lát | 10 |
| 8 | Sổ rủi ro và thứ tự cắt PROPOSAL (không có hiệu lực đến khi người dùng yêu cầu) | 12, 13 |
| 9 | Mục chưa duyệt vẫn đứng sau cổng (MFA/TOTP, LLM, Payload Approval Policy, Web Push, CR-002; RPO/RTO đã duyệt ở D-098) | 2.3 |
| 10 | Quyết định kèm Gate 4 (mỗi cái là ASK riêng): (a) gỡ D-002 cho `L0A`; (b) đồng ý danh sách gói của PoC (trình ở TASK-009 `L0A`); (c) cho phép Docker Compose (`L0A-1`), GitHub Actions (`L0A-12`) và, khi tới, Dockerfile/workflow phát hành (`L0B-10`); (d) mâu thuẫn U1 ở mục 13; (e) ghi chú thiết kế DN-1…DN-4 (2.3); (f) từng mặc định đề xuất ở 2.3 (AQ-08, AQ-12, SEC-10, DM-09/SEC-09), duyệt trước lát tương ứng | 2.3, 13, 15 |
| 11 | Kết quả review độc lập `opus-architect` đã được xử lý | 16 |
| 12 | rev.1: 4 task mới (`L0A-15`, `L0B-11`…`13`), NFR → lát, UC → lát; `L0A-15` được gỡ D-002 (D-088) | 5, 7, 10.4, phụ lục A |

## 15. Task đầu tiên đề xuất sau Gate 4

| Bước | Ai | Làm gì | Xong khi |
|---|---|---|---|
| 0 | Người dùng | Duyệt Gate 4; ra lệnh gỡ D-002 cho `L0A`; (tùy chọn) cung cấp tên/vai/số giờ 2 thành viên | Ghi decision-log; `AGENTS.md` § Active constraints cập nhật "Scope of current work" trong cùng PR (Constraint delta) |
| 1 | Claude (TASK-009) | Brief `docs/handoff/codex/slice-00-l0a.md`: phạm vi `T08-L0A-1`…`13`, danh sách gói + phiên bản đề xuất để người dùng đồng ý, lệnh kiểm tra, điều kiện dừng | Người dùng duyệt brief và danh sách gói |
| 2 | Codex, Task Owner A | **`T08-L0A-1`**: khung monorepo NestJS + React/Vite/Tailwind, Compose với PostgreSQL 17, `/health`, `/ready`, log không PII; báo cáo môi trường agent (Docker, Node, PG) | `docker compose up` chạy được api + web + PG 17 trên máy người; `/ready` trả OK khi DB sẵn; lint + typecheck + 1 test mẫu đạt; `scripts/check.ps1` đạt; không `.env` thật; PR theo mẫu, Claude review xong, người dùng merge |

Ngay sau `T08-L0A-1`: `T08-L0A-12` (CI tối thiểu) rồi `T08-L0A-2` (PoC-1, vai DB) ở làn A; `T08-L0A-14` (fixture NT-A) song song ở làn B. Phía người, song song: yêu cầu Codex re-check G3-RV-01, AF-023, SQ-RV-03; bắt đầu `S19-1`; soạn DS-6/DS-7.

## 16. Checkpoint

- **Đã xong:** kế hoạch 22 lát / 80 task (rev.1); FR → lát chủ cho 146 FR; lát 0 tách `L0A`/`L0B` với 7 PoC; đồ thị phụ thuộc,
  critical path, 10 chặng thực thi; quy trình người ↔ agent; cổng merge và DoD; seed tổng hợp; 18 rủi ro; thứ tự cắt
  PROPOSAL; checklist Gate 4; task đầu tiên.
- **Review độc lập (`opus-architect`, chỉ đọc, 30/10/2026):** 21 finding (3 High, 11 Medium, 7 Low), đã kiểm chứng với nguồn
  (DBML `TableGroup maintenance` chứa `asset_qr`; AC FR-PAY-03; ADR-P11/P12) và áp dụng: áp Dư có vào `S06-1`/`S06-4`;
  `S15` trong MNT; critical path cấp task, `S03` không có độ trễ; tiêu chí PoC-1…5; CI do làn A làm trước migration;
  ranh giới lõi/mở rộng ở 8.4; phụ thuộc bị thiếu, client FE sinh ở `L0A-8`; DN-1…DN-4; task phát hành `L0B-10`;
  nhãn PROPOSAL cho mặc định 2.3; Python ML Worker ghi CONDITIONAL; tách `S04`, `S08`, `S09`, `S12` và fixture NT-A
  (`L0A-14`); rủi ro R-15…R-18, đối soát sổ cái, chủ test sequence #06; việc của người bắt đầu từ E0. Giữ nguyên có lý
  do: `S07-1` cỡ L (ghi thu và phân bổ cùng một giao dịch). Chưa kiểm: phủ NFR theo lát ngoài cột căn cứ.
- **Kiểm phủ FR (script tạm ngoài repo, 30/10/2026, exit 0):** ma trận 146 FR; bảng 3.2 liệt kê 146; thiếu 0, thừa 0,
  trùng lát chủ 0; số FR tự khai mỗi lát khớp; theo đợt 111 / 12 / 16 / 3 / 4; 5 FR không cần mã đều có lát chủ.
  `python scripts/fr_matrix.py --check`: exit 0 (ma trận khớp nguồn).
- **Quyết định:** không có APPROVED mới; mọi nội dung là PROPOSAL chờ Gate 4. Không sửa SRS, ADR, `docs/design/*`, script,
  `AGENTS.md`; không ghi decision-log.
- **Câu hỏi mở cho người dùng:** (1) duyệt Gate 4; (2) tên/vai/số giờ của 2 thành viên (AS-01); (3) các quyết định ở mục 14
  dòng 10 (gồm DN-1…DN-4); (4) CR-002; (5) DM-09/SEC-09, SEC-10, AF-018, AF-027 trước lát tương ứng; (6) bộ ảnh OCR (SC-404).
- **Bước tiếp:** người dùng duyệt Gate 4 → TASK-009 cho `L0A` → `T08-L0A-1`. Song song: Codex re-check các mục mở Gate 3.

## Phụ lục A. Use case → lát (rev.1)

Sinh bằng script tạm ngoài repo (30/10/2026): đọc bảng UC → FR → P ở `docs/models/use-cases-v0.1.md` §3, mở rộng dải FR,
tra lát chủ ở bảng 3.2. Kết quả: **50/50 UC** có lát; không UC nào trỏ tới FR không có lát; **P-01…P-16** đều có UC đã
xếp lát (UC-48 không có P riêng theo SRS §7). Năm FR mới của CR-001 (FR-AI-16, FR-EMG-05, FR-MTR-09, FR-PAY-18,
FR-RES-16) **chưa thuộc UC nào** vì `use-cases-v0.1.md` viết trước CR-001; các FR này vẫn có lát chủ (3.2). Cập nhật
tài liệu use case là việc thiết kế riêng, không thuộc kế hoạch này.

| UC | Tên | Quy trình | Lát |
|---|---|---|---|
| UC-01 | Khai báo / tạo quan hệ cư trú | P-01 | `S01` |
| UC-02 | Duyệt hoặc từ chối quan hệ cư trú | P-01 | `S01` |
| UC-03 | Kết thúc quan hệ, thu hồi quyền, đổi chủ/thuê | P-01 | `S01`, `S07` |
| UC-04 | Quản lý dự án, tòa, tầng, căn hộ | P-01 | `S01` |
| UC-05 | Rà soát danh sách cư dân định kỳ | P-01 | `S04` |
| UC-06 | Đăng ký / ngừng xe, thẻ | P-15 | `S03` |
| UC-07 | Duyệt xe/thẻ, khóa, báo mất, cấp lại | P-15 | `S03` |
| UC-08 | Tra cứu xe/thẻ (chỉ đọc) | P-15 | `S03` |
| UC-09 | Quản lý tài khoản, vai trò, phạm vi | P-01 | `L0A`, `L0B` |
| UC-10 | Đăng nhập và xem dữ liệu căn của mình | P-01 | `L0A`, `S01` |
| UC-11 | Cấu hình tham số có ngày hiệu lực | P-03 | `S02`, `S06` |
| UC-12 | Nhập chỉ số nước kèm ảnh | P-02 | `S05` |
| UC-13 | Duyệt ngoại lệ thay/quay vòng đồng hồ | P-02 | `S05` |
| UC-14 | Kiểm tra lần hai và khóa kỳ chỉ số | P-02 | `S05` |
| UC-15 | Lập dự thảo thông báo phí hàng loạt | P-03 | `S06` |
| UC-16 | Kiểm tra và duyệt phát hành thông báo phí | P-03 | `S06` |
| UC-17 | BQT duyệt nối tiếp (bật/tắt) | P-03, P-05, P-08 | `S06` |
| UC-18 | Phát hành thông báo phí | P-03 | `S06` |
| UC-19 | Xem thông báo phí và công nợ của căn mình | P-03, P-04 | `S01`, `S06` |
| UC-20 | Ghi nhận thu (tiền mặt, chuyển khoản, QR) | P-04 | `S07` |
| UC-21 | Xử lý giao dịch chưa định danh / nhập sao kê tay | P-04 | `S07` |
| UC-22 | Nhắc nợ theo lịch | P-04 | `S07` |
| UC-23 | Xem báo cáo công nợ | P-04 | `S07` |
| UC-24 | Đề nghị điều chỉnh / đảo giao dịch | P-05 | `S08` |
| UC-25 | Duyệt điều chỉnh, thực hiện, thông báo cư dân | P-05 | `S08` |
| UC-26 | Gửi phản ánh | P-06 | `S09` |
| UC-27 | Tiếp nhận, phân loại, gộp ticket trùng | P-06 | `S09` |
| UC-28 | Phân công, xử lý work order, cập nhật hộ nhà thầu | P-06 | `S09` |
| UC-29 | Xác nhận hoàn tất / mở lại / tự đóng | P-06 | `S09` |
| UC-30 | Theo dõi hạn xử lý và báo cáo ticket | P-06 | `S09` |
| UC-31 | Báo và xử lý sự cố khẩn | P-07 | `S10` |
| UC-32 | Quản lý thiết bị chung và lập kế hoạch bảo trì | P-08 | `S11` |
| UC-33 | Thực hiện bảo trì: quét QR thiết bị, checklist, ảnh | P-08 | `S11`, `S15` |
| UC-34 | Xác nhận kết quả và theo dõi quá hạn bảo trì | P-08 | `S11` |
| UC-35 | Tạo / thu hồi QR khách, shipper | P-10 | `S14` |
| UC-36 | Yêu cầu và duyệt chuyển đồ / thi công | P-10 | `S14` |
| UC-37 | Quét và xác nhận tại chốt, nhập bù | P-10 | `S14` |
| UC-38 | Soạn, duyệt, phát thông báo theo phạm vi | P-09 | `S04` |
| UC-39 | Nhận, đọc thông báo; theo dõi chưa đọc | P-09 | `S04` |
| UC-40 | Quản lý danh mục tiện ích và đóng bảo trì | P-16 | `S12` |
| UC-41 | Đặt / hủy tiện ích | P-16 | `S12` |
| UC-42 | Duyệt lượt đặt (tiện ích cấu hình cần duyệt) | P-16 | `S12` |
| UC-43 | Nhận gợi ý phân loại phản ánh (A1) | P-11 | `S16` |
| UC-44 | Hỏi đáp nội quy có trích dẫn (A2) | P-12 | `S17` |
| UC-45 | Quản lý tài liệu nội quy/FAQ | P-12 | `S17` |
| UC-46 | Xem và đóng cờ bất thường chỉ số nước (A3) | P-13 | `S18` |
| UC-47 | Đọc chỉ số từ ảnh bằng OCR, người xác nhận (A4) | P-02 | `S19` |
| UC-48 | Mô phỏng sự kiện thiết bị IoT | — | `S20` |
| UC-49 | Xem nhật ký thao tác | P-14 | `L0A`, `S13` |
| UC-50 | Xem và xuất báo cáo, quản lý retention | P-14 | `S13`, `L0B` |
