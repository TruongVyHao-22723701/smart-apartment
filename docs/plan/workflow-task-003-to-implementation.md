# Kế hoạch quy trình thực hiện: TASK-003 → bàn giao implement

**Trạng thái:** DRAFT — PROPOSAL, chưa phê duyệt · **Ngày:** 18/10/2026 · **rev.3:** 19/10/2026 (sau Gate 2: TASK-006 xong; chi tiết hóa TASK-007…011)
**Mục đích:** chuỗi task từ BA (TASK-003) đến plan và bàn giao cho agent implement (ví dụ GPT-Codex). Mỗi task có prompt sẵn để dán vào session mới.
**Không phải** SRS/ERD/kiến trúc. Các task kiến trúc, thiết kế, code **chỉ bắt đầu khi bạn duyệt cổng (gate) trước đó**.

## 0. Bối cảnh đã chốt (đầu vào chung)

| Mục | Giá trị | Nguồn |
|---|---|---|
| Nhóm | **2 người**; thời gian còn lại: **chưa biết** → không tự cắt phạm vi, lập kế hoạch theo đợt, cắt khi người dùng yêu cầu | Người dùng 18/10/2026; D-013, D-029 |
| Rubric khoa | **Không có rubric cụ thể**; tiêu chí = làm theo cách đang làm (BA → phân tích → thiết kế → prototype có kiểm chứng) | Người dùng 18/10/2026 |
| Phạm vi | L1–L9, V1, U1, Q1–Q3, A1–A3, A4 sau, IoT giả lập; demo 2 tòa; prototype | D-009…D-028; [boundary v0.1](../analysis/business-domain-and-boundary-v0.1.md) |
| Cách đọc đầu vào | [decision-log](../../research/decision-log.md) → boundary → proposal; đọc nguồn gốc chỉ khi cần kiểm chứng | [CLAUDE.md](../../CLAUDE.md) |

**Hệ quả của 2 người + chưa biết thời gian + không rubric (PROPOSAL):**
1. Tiêu chí thành công tự đặt, nêu rõ trong luận văn là "tự xác định".
2. Mỗi đợt phải **chạy được và demo độc lập** để có thể cắt cuối mà không hỏng đợt trước.
3. Tài liệu ngắn, kiểm chứng được; tránh tài liệu dài không dùng tới.
4. Agent implement cần **gói bàn giao nhỏ, rõ, có tiêu chí nghiệm thu**, mỗi lần một lát (slice).

## 1. Sơ đồ quy trình

```mermaid
flowchart TD
  T002["TASK-002 Boundary v0.1 ✔"] --> T003
  subgraph BA["Giai đoạn BA"]
    T003["TASK-003 Quy trình chi tiết + quy tắc"] --> T004["TASK-004 Tiêu chí thành công + kế hoạch đánh giá"]
    T004 --> T005["TASK-005 Yêu cầu (SRS gọn) + Acceptance Criteria"]
    T005 --> T005b["TASK-005b Bộ mô hình UML mức nghiệp vụ"]
  end
  T005b --> G1{"Gate 1: duyệt BA"}
  G1 --> T006["TASK-006 Kiến trúc ✔"]
  T006 --> G2{"Gate 2 ✔ D-053"}
  G2 --> T007["TASK-007 Thiết kế: data-model → security → API → sequence → UI"]
  T007 --> G3{"Gate 3: duyệt thiết kế"}
  G3 --> T008["TASK-008 Kế hoạch thực hiện theo lát"]
  T008 --> G4{"Gate 4: duyệt kế hoạch"}
  G4 --> T009["TASK-009 Gói bàn giao cho agent implement"]
  T009 --> T010["TASK-010 Implement theo lát (Codex) + review"]
  T010 --> T011["TASK-011 Kiểm thử/đánh giá"]
```

Quy tắc chung: một task = một file đầu ra + cập nhật decision-log + checkpoint cuối file. Không qua gate nếu chưa có xác nhận bằng chữ của bạn.

## 2. Danh sách task

### TASK-003 — Quy trình chi tiết và quy tắc nghiệp vụ

| | |
|---|---|
| Vai trò | Senior BA |
| Đầu vào | boundary §5, §7, §14, §15; proposal §3.2; S01 B1–B10, S02 L65–113 và L315–337 (đọc đúng dòng) |
| Đầu ra | `docs/analysis/process-catalog-v0.1.md` |
| Nội dung | Mỗi quy trình P-01…P-16: mục tiêu, actor, trigger, các bước (bảng + Mermaid), input/output, quy tắc **R-xx** có nhãn nguồn, ngoại lệ, vòng đời trạng thái đối tượng (ticket, thông báo phí, QR, lượt đặt, quan hệ cư trú). Chia 2 đợt: **003a** tài chính + cư dân (P-01…P-05, P-15); **003b** vận hành (P-06…P-14, P-16) |
| Không làm | SRS, ERD, API, chọn stack, UI chi tiết |
| Tiêu chí xong | Mọi P-xx có ngoại lệ; mọi R-xx có nhãn nguồn; câu hỏi mới ghi ở mục mở |

**Prompt (dán vào session mới):**
```
TASK-003 — PROCESS CATALOG & BUSINESS RULES (Senior BA).
Đọc theo thứ tự: research/decision-log.md; docs/analysis/business-domain-and-boundary-v0.1.md (§5, §7, §13–§16); research/proposal/de-xuat-pham-vi-v1.md §3.2. Chỉ đọc đúng dòng cần trích của research/gptwork-synthesis/02 và 03; không đọc lại toàn bộ research/orginal.
Làm 2 đợt, mỗi đợt một session: 003a = P-01…P-05 và P-15 (cư dân, chỉ số, phí, thu, công nợ, điều chỉnh, xe/thẻ); 003b = P-06…P-14 và P-16 (phản ánh, khẩn cấp, bảo trì, thông báo, ra vào, AI, nhật ký, đặt tiện ích).
Với mỗi quy trình: mục tiêu, actor, trigger, các bước (bảng + Mermaid), input/output, quy tắc R-xx (nhãn nguồn), ngoại lệ, vòng đời trạng thái đối tượng chính.
Ràng buộc: đã chốt D-009…D-029 (nhóm 2 người, 2 tòa, prototype, tiện ích không tính phí, BQT duyệt L3/L5/L7, IoT giả lập; không SRS/ERD/API/stack/code). Không thêm chức năng ngoài phạm vi; phát hiện mới ghi vào mục mở. Không đưa PII thật vào repo.
Output: docs/analysis/process-catalog-v0.1.md (DRAFT — NOT APPROVED) + cập nhật decision-log + checkpoint cuối file. Hỏi người dùng khi cần, kèm mặc định. Kiểm tra Mermaid bằng trình duyệt tích hợp, không cài plugin.
```

### TASK-004 — Tiêu chí thành công và kế hoạch đánh giá

| | |
|---|---|
| Vai trò | BA + QA |
| Đầu vào | process-catalog; proposal §4.3 (chỉ số AI); boundary §15–§16 |
| Đầu ra | `docs/analysis/success-criteria-v0.1.md` |
| Nội dung | Tiêu chí nghiệm thu theo đợt 1–5; kịch bản demo end-to-end; tiêu chí phân quyền/nhật ký/đồng thời QR; chỉ số AI + baseline; chỉ số tối ưu quy trình (số bước, thời gian, lỗi bắt được trên dữ liệu mô phỏng); mô tả bộ dữ liệu tổng hợp cần có (chưa sinh); tiêu chí cắt phạm vi. Ghi rõ "tiêu chí tự xác định vì không có rubric" |
| Tiêu chí xong | Mỗi chức năng trong phạm vi có ít nhất một tiêu chí kiểm chứng được; mỗi chỉ số có baseline |

**Prompt:**
```
TASK-004 — SUCCESS CRITERIA & EVALUATION PLAN (BA + QA).
Đầu vào: docs/analysis/process-catalog-v0.1.md, boundary §15–§16, proposal §3.3 và §4.3, decision-log.
Tạo docs/analysis/success-criteria-v0.1.md: tiêu chí nghiệm thu theo đợt 1–5; kịch bản demo end-to-end; tiêu chí phân quyền/nhật ký/đồng thời QR; chỉ số và baseline cho A1–A4 (tách dữ liệu tổng hợp/công khai/thật, tách theo thời gian); chỉ số tối ưu quy trình đo trên dữ liệu mô phỏng; mô tả bộ dữ liệu tổng hợp cần có (chưa sinh dữ liệu); tiêu chí cắt phạm vi cho nhóm 2 người, thời gian chưa biết.
Ghi rõ không có rubric của khoa nên tiêu chí tự xác định. Không SRS/ERD/API/stack/code. Không gộp thành một con số "độ chính xác hệ thống". Cập nhật decision-log, checkpoint cuối file.
```

### TASK-005 — Yêu cầu hệ thống (SRS gọn)

**Chỉ bắt đầu khi bạn cho phép gỡ D-002.**

| | |
|---|---|
| Đầu ra | `docs/requirements/srs-v0.1.md` (một file, gọn) |
| Nội dung | FR-xx truy vết về P-xx/R-xx và L/Q/A/V/U; NFR chọn lọc (bảo mật, PII, nhật ký, hiệu năng demo) theo ISO 25010; ma trận vai trò × quyền (L2); ma trận truy vết nguồn → yêu cầu → tiêu chí TASK-004 |
| Acceptance Criteria | **Mỗi FR có AC dạng Given/When/Then** (mã AC-xx), gồm trường hợp thường, ngoại lệ và phân quyền; AC là đầu vào trực tiếp cho kiểm thử và cho `slice-NN` ở TASK-009 |
| Không làm | ERD, API chi tiết, stack |
| Gate 1 | Bạn duyệt SRS **và** bộ mô hình TASK-005b |

**Prompt:**
```
TASK-005 — REQUIREMENTS (SRS gọn) — CHỈ chạy khi người dùng đã cho phép gỡ D-002.
Đầu vào: process-catalog, success-criteria, boundary, decision-log. Tạo docs/requirements/srs-v0.1.md: FR-xx truy vết về P-xx/R-xx/L-Q-A-V-U; NFR chọn lọc (bảo mật, PII, nhật ký bất biến, đồng thời QR, tiếng Việt/VND/múi giờ); ma trận vai trò × quyền; ma trận truy vết yêu cầu → tiêu chí TASK-004. Mỗi yêu cầu có nhãn nguồn và ưu tiên theo đợt. Không ERD/API/stack/code. Điều chưa rõ đưa vào Open Questions.
```

### TASK-005b — Bộ mô hình UML mức nghiệp vụ (chưa phụ thuộc công nghệ)

| | |
|---|---|
| Đầu ra | `docs/models/`: `use-cases-v0.1.md`, `domain-model-v0.1.md`, `activity-diagrams-v0.1.md`, `state-diagrams-v0.1.md`, `sequence-system-v0.1.md` |
| Use case | Sơ đồ use case theo nhóm (cư dân, BQL, BQT, bảo vệ, kỹ thuật, quản trị) + bảng mô tả use case (UC-xx → FR-xx → P-xx) |
| Domain model | Sơ đồ lớp khái niệm (thực thể nghiệp vụ, quan hệ, bội số) + glossary dữ liệu; **chưa** là ERD vật lý |
| Activity | Sơ đồ hoạt động có làn bơi (swimlane) cho các quy trình chính, lấy từ process-catalog |
| State | Vòng đời: quan hệ cư trú, thông báo phí/công nợ, ticket/work order, QR, lượt đặt tiện ích, thẻ xe |
| Sequence (mức hệ thống) | Hộp đen: actor ↔ hệ thống ↔ hệ thống ngoài (mô phỏng) cho luồng chính và ngoại lệ chính |
| Không làm | ERD vật lý, API, sequence mức thành phần bên trong |

**Prompt:**
```
TASK-005b — UML BUSINESS MODELS. Đầu vào: srs-v0.1, process-catalog, boundary §3, §4, §6. Tạo trong docs/models/: use-cases (Mermaid + bảng UC-xx→FR-xx→P-xx), domain-model (class diagram khái niệm + glossary dữ liệu), activity-diagrams (swimlane), state-diagrams (vòng đời đối tượng chính), sequence-system (hộp đen). Mỗi sơ đồ truy vết về FR/P. Không ERD vật lý/API/stack/code. Kiểm tra Mermaid bằng trình duyệt tích hợp.
```

### TASK-006 — Kiến trúc hệ thống (Gate 2) — **XONG, Gate 2 APPROVED (D-053, 19/10/2026)**

| | |
|---|---|
| Đầu ra | `docs/architecture/architecture-options-v0.1.md` (phân tích) và `architecture-decision-v0.1.md` (ADR-P01…P15, APPROVED theo §6), sơ đồ AR-01…AR-08 |
| Kết quả | Phương án B: React + TypeScript + Tailwind (Responsive Web/PWA), NestJS modular monolith, một PostgreSQL, Docker Compose một máy, GitHub Actions, AI Gateway (AI cục bộ bật, External LLM tắt L0, Kill Switch). Chi tiết: `docs/plan/STATE.md` |
| Review chéo | Codex review 7 findings, đã phản hồi tại `docs/reviews/codex-task-006.md` (PR #2) |
| Còn mở (không chặn Gate 3) | MFA, nhà cung cấp/ngân sách LLM, Payload Approval Policy, thay đổi ngoài SRS, Web Push, RPO/RTO (ứng viên) |

### TASK-007 — Thiết kế hệ thống (Gate 3)

**Điều kiện bắt đầu (cả hai phải đúng; không tự bắt đầu):**
1. Gate 2 APPROVED (D-053); PR #2 (sửa 7 findings review) **đã merge** và Codex đã re-check 7/7 (`docs/reviews/codex-task-006.md`).
2. Bạn ra lệnh bắt đầu. D-002 đã gỡ riêng cho TASK-007 (D-054): được thiết kế ERD/API/sequence/UI flows/security; **vẫn không viết mã ứng dụng**.

#### 7.1. Phạm vi
| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Mô hình dữ liệu cho **146 FR / 13 NFR của SRS (rev.1 sau CR-001)**; hợp đồng API; sequence mức thành phần; luồng màn hình (wireframe văn bản); thiết kế phân quyền, nhật ký, PII, QR; thiết kế xử lý đồng thời | Mã ứng dụng, Dockerfile/Compose, pipeline CI, script migration chạy được, mockup đồ họa (K1), sinh dữ liệu mẫu |
| Đề xuất lựa chọn kỹ thuật còn mở, kèm tiêu chí (mục 7.3) | Chọn thư viện mà **không** có Gate 3; thêm yêu cầu mới ngoài SRS (đi qua change request, ghi Open Questions) |

#### 7.2. Công cụ ERD (USER DECISION 19/10/2026, D-056)
- Nguồn ERD là **DBML**, vẽ/xuất bằng [dbdiagram.io](https://dbdiagram.io/). Khớp chính sách CLAUDE.md (DBML cho lược đồ CSDL; chuẩn Crow's Foot).
- File chuẩn trong repo: `docs/design/dbml/smart-apartment.dbml` (một file, mỗi module một `TableGroup`). Ảnh xuất ra `docs/diagrams/svg/` (hoặc PNG). Từ điển dữ liệu nằm trong `data-model-v0.1.md` và trỏ về file `.dbml`.
- **Chỉ đưa lược đồ lên dbdiagram.io, không dữ liệu thật** (D-022). Tài khoản và xuất file trên web do **bạn làm**; agent không đăng nhập hộ. Giới hạn gói miễn phí của dbdiagram.io: **chưa kiểm** (ASSUMPTION); vì vậy `.dbml` trong repo là nguồn duy nhất, không phụ thuộc dịch vụ.
- **Sequence (#4) dùng PlantUML** theo CLAUDE.md: nguồn `.puml` ở `docs/design/puml/`, SVG ở `docs/diagrams/svg/`. Sơ đồ kiến trúc AR-xx vẫn dùng diagram-design; wireframe/UI flow ở dạng văn bản (K1).
- DBML không biểu diễn được ràng buộc loại trừ (chống chồng slot), quyền DB, trigger: ghi chú trong `Note` và mô tả SQL trong `data-model` (chỉ mô tả, không script chạy).

#### 7.3. Thứ tự năm đầu ra (mỗi tài liệu xong mới bắt đầu tài liệu sau; đề xuất, bạn xác nhận khi bắt đầu)
| # | Đầu ra | Phụ thuộc | Nội dung chính | Lựa chọn kỹ thuật thuộc tài liệu này (PROPOSAL, chốt ở Gate 3) |
|---|---|---|---|---|
| 1 | `data-model-v0.1.md` + `dbml/smart-apartment.dbml` | domain-model (005b), SRS, ADR-P03/P10 | ERD, từ điển dữ liệu, quan hệ cư trú hiệu lực theo ngày, cấu hình có hiệu lực, sổ giao dịch/nhật ký chỉ-thêm và bút toán đảo, tiền số nguyên đồng, cột phạm vi tòa, cột gắn nhãn PII, chỉ mục, ràng buộc chống chồng slot, vai trò DB | **ORM/truy vấn và công cụ migration** (tiêu chí options §11.2) |
| 2 | `security-design-v0.1.md` | data-model | Ma trận quyền SRS §3 → quy tắc Policy (vai trò × tòa/căn × quan hệ hiệu lực, từ chối mặc định), phiên cookie + CSRF, khóa tài khoản lưu DB, sự kiện nhật ký, phân loại PII theo cột, QR, vai trò/audit Kill Switch (D-050), trạng thái AI (cục bộ/ngoài/Kill Switch), danh sách ca kiểm thử phủ định (SC-109) | **Gói xác thực/phân quyền** (`@nestjs/authentication`/`authorization` 0.1.x hay tự lắp); MFA ghi **chưa duyệt** kèm điểm mở rộng |
| 3 | `api-contract-v0.1.md` | data-model, security-design | Endpoint theo module, lỗi, phân quyền từng endpoint, phân trang/giới hạn, phiên bản API, idempotency | **Thư viện kiểm tra đầu vào, cách sinh/mô tả OpenAPI** |
| 4 | `sequence-detailed-v0.1.md` | api-contract, data-model | Sequence mức thành phần: QR giảm lượt nguyên tử, đặt tiện ích chống chồng, ghi thu và cảnh báo trùng (FR-PAY-06), đảo giao dịch (FR-PAY-15), outbox/thông báo, phát hành phí, luồng AI qua Gateway | **Hàng đợi/outbox trong PostgreSQL** (thư viện hay tự dựng; tiêu chí options §11.2) |
| 5 | `ui-flows-v0.1.md` | api-contract, security-design | Luồng màn hình theo vai trò (cư dân, BQL, BQT, bảo vệ, kỹ thuật), wireframe văn bản, trạng thái lỗi/ngoại tuyến nhập bù, PWA và quét QR | **Công cụ build frontend, thư viện giải mã QR**; Web Push ghi **chưa duyệt** |

**Cập nhật 30/10/2026 (rev.3 của kế hoạch):** #1–#4 đã có DRAFT và qua review Codex (#4 ở PR #9); #5 đang làm. Thêm bước **đóng Gate 3** sau #5, soạn trong `docs/design/gate3-closure-v0.1.md`: bảng 9 tiêu chí, xử lý finding còn mở (FIX/DEFER/hỏi người dùng), tóm tắt 6 lựa chọn kỹ thuật, ma trận FR → thiết kế gộp (146 FR). Quyết định người dùng: MVP chỉ là thứ tự ưu tiên đợt 1 trước, không cắt FR (D-079); PoC ORM/EXCLUDE và pg-boss dời sang lát 0 (D-080), Gate 3 không viết mã.

**Kiểm tra chéo sớm:** sau khi xong #1 và #2 (khó sửa nhất), nhờ Codex review trên worktree riêng (quy trình `AGENTS.md`), xử lý finding trước khi làm #3–#5.

#### 7.4. Đã duyệt và chưa duyệt (ranh giới khi thiết kế)
| Đã duyệt: dùng như ràng buộc cố định | Chưa duyệt: thiết kế phải ghi PROPOSAL hoặc chỉ chừa điểm mở rộng |
|---|---|
| D-022 (không PII/ảnh ra AI ngoài); Gate 1 (SRS, mô hình); D-053 (ADR-P01…P15 theo bảng §6 của ADR); D-050 (quyền Kill Switch); D-054 (gỡ D-002 cho TASK-007); D-056 (ERD bằng DBML/dbdiagram.io) | MFA/TOTP; nhà cung cấp và ngân sách LLM; Payload Approval Policy; khóa QR theo số lần sai (RV-02); FR cho Kill Switch; Web Push; RPO/RTO; mọi thay đổi ngoài SRS |
| Stack: React + TS + Tailwind (PWA), NestJS 12 (Node ≥ 22.12), một PostgreSQL 17, Compose, Actions; cookie phiên + CSRF; Policy từ chối mặc định; sổ cái/nhật ký chỉ-thêm bằng quyền DB, sai thì đảo; tiền số nguyên đồng; cột phạm vi tòa; giới hạn tốc độ trong tiến trình + khóa tài khoản lưu DB (một instance); IoT HTTP + `event_id`; hàng đợi trong DB, không Redis; AI cục bộ bật, External LLM tắt | ORM, thư viện hàng đợi, gói xác thực, thư viện kiểm tra đầu vào, công cụ build, thư viện QR **(chọn ở TASK-007, duyệt ở Gate 3)**; Redis/Kafka/Kubernetes/microservices/MQTT/Python ML Worker (DEFERRED/CONDITIONAL, không đưa vào thiết kế MVP) |

Quy tắc: thiết kế **không thêm yêu cầu**. Chỗ lệch SRS hoặc ADR → ghi Open Questions (kèm mặc định) hoặc change request; không tự sửa SRS/ADR.

#### 7.5. Tiêu chí hoàn thành Gate 3 (tất cả phải đạt trước khi trình duyệt)
1. **Đủ năm đầu ra**, trạng thái DRAFT, mỗi tài liệu có checkpoint ở cuối.
2. **Truy vết:** mọi bảng/endpoint/màn hình/sequence truy về FR/NFR/SC và đợt (1–5), **không tự cắt 146 FR thành phạm vi MVP mới**; ma trận FR → thiết kế phủ **146 FR** (không FR nào bị bỏ sót, hoặc ghi lý do "không cần thiết kế"); `trace_lint` 0 ERROR.
3. **ERD:** `smart-apartment.dbml` nhập vào dbdiagram.io không lỗi, đã xuất ảnh; mỗi thực thể của domain-model có bảng hoặc lý do không có; có đủ: hiệu lực theo ngày, chỉ-thêm + bút toán đảo, tiền số nguyên đồng, cột tòa, cột PII, chỉ mục, mô tả ràng buộc chống chồng slot, vai trò DB.
4. **Đồng thời và bất biến:** thiết kế và đặc tả ca kiểm thử cho QR giảm lượt, đặt tiện ích chống chồng, **phát lại kỹ thuật tách khỏi trùng nghiệp vụ** (cảnh báo + xác nhận, FR-PAY-06), đảo giao dịch, idempotency outbox; bất biến sổ cái/audit **ghi cùng giao dịch**; ngày hiệu lực; nhập bù (NFR-13) và lưu tệp/khôi phục.
5. **Bảo mật:** ma trận quyền → Policy đầy đủ cho mọi vai trò; danh sách ca phủ định (SC-109); sự kiện nhật ký; phân loại PII theo cột; Kill Switch và trạng thái AI khớp ADR-P06/P15 và D-050.
6. **Lựa chọn kỹ thuật:** mỗi lựa chọn mở (ORM, hàng đợi, gói xác thực, kiểm tra đầu vào, công cụ build, thư viện QR) có tiêu chí, bằng chứng, khuyến nghị gắn nhãn PROPOSAL; không có lựa chọn nào được coi là đã duyệt trước Gate 3.
7. **Ranh giới:** mục "chưa duyệt" (7.4) không bị đưa vào thiết kế như yêu cầu; Open Questions/change request có mặc định.
8. **Review chéo:** Codex review (ít nhất #1 và #2, tốt nhất cả năm), finding High/Medium đã ACCEPT và sửa hoặc DEFER có bạn đồng ý; `scripts/check.ps1` đạt; decision-log cập nhật.
9. **Bạn duyệt rõ ràng** (nói "APPROVED Gate 3" kèm danh sách lựa chọn kỹ thuật được duyệt); ghi decision-log. Chỉ sau đó mới TASK-008.

**Prompt (dán vào session mới, chỉ khi bạn ra lệnh):**
```
TASK-007 — SYSTEM DESIGN (Gate 3). Điều kiện: Gate 2 APPROVED (D-053), D-054 đã gỡ D-002 cho thiết kế (không code), PR #2 đã merge, người dùng đã ra lệnh.
Đọc: CLAUDE.md, AGENTS.md, docs/plan/STATE.md, architecture-decision-v0.1 §6, srs-v0.1, process-catalog, domain-model; options §11.2 (tiêu chí chọn ORM/queue/auth) khi cần.
Tạo trong docs/design/ theo THỨ TỰ: (1) data-model + dbml/smart-apartment.dbml (DBML, mỗi module một TableGroup; ERD xuất từ dbdiagram.io do người dùng thực hiện), (2) security-design, (3) api-contract, (4) sequence-detailed (PlantUML trong docs/design/puml/), (5) ui-flows. Mỗi tài liệu có mục "Lựa chọn kỹ thuật" (PROPOSAL, tiêu chí + bằng chứng) và truy vết FR/NFR. Sau (1) và (2) dừng để review chéo.
Ràng buộc: dùng stack/ADR đã duyệt như cố định; mục "chưa duyệt" (MFA, LLM provider/budget, Payload Approval Policy, khóa QR theo số lần sai, FR Kill Switch, Web Push, RPO/RTO) chỉ ghi PROPOSAL/điểm mở rộng; không thêm yêu cầu; không mã ứng dụng, không Dockerfile/pipeline. Ghi quyết định bằng declog.py, chạy scripts/check.ps1, commit theo quy tắc đặt tên, làm trên nhánh claude/design-<tài liệu>.
```

### TASK-008 — Kế hoạch thực hiện theo lát (Gate 4)

| | |
|---|---|
| Đầu ra | `docs/plan/implementation-plan-v0.1.md` |
| Nội dung | Chia **lát dọc** (UI → DB), thứ tự theo đợt và phụ thuộc theo ranh giới module; Definition of Done từng lát; gán việc **người ↔ agent**; rủi ro; cổng kiểm thử; cách cắt khi thiếu thời gian (D-013); kế hoạch dữ liệu tổng hợp |
| **Lát 0 (nền tảng, làm trước, một agent)** | Khung dự án (NestJS + React), Docker Compose, **CI GitHub Actions** (lint, typecheck, test, kiểm phụ thuộc module, quét secrets, ma trận quyền), migration vai trò DB chỉ-thêm, phiên + Policy + nhật ký, cờ AI (cục bộ/ngoài) + Kill Switch, tập lệnh seed và backup/restore. Các lát sau chỉ bắt đầu khi lát 0 đã merge |
| Gợi ý lát tiếp | 1 cư dân/căn hộ/xe-thẻ; 2 phí + chỉ số + thu; 3 ticket + bảo trì; 4 thông báo; 5 QR + tiện ích; 6 AI (A1/A2/A3); 7 OCR/IoT giả lập |
| Definition of Done mỗi lát | Test theo AC của FR liên quan đạt; ca phủ định về quyền đạt; nhật ký ghi đúng; không PII thật; `check.ps1` + CI xanh; review chéo xong; PR do bạn merge |
| Phân công | Mỗi lát một nhánh và một worktree; một người sở hữu một module tại một thời điểm; việc cắt ngang (DB, xác thực, Policy, CI) một agent làm trước (`AGENTS.md`) |
| Gate 4 | Bạn duyệt kế hoạch |

**Prompt:**
```
TASK-008 — IMPLEMENTATION PLAN. Chỉ chạy sau khi Gate 3 APPROVED.
Đầu vào: srs, architecture-decision, design/*, success-criteria, D-013, AGENTS.md (quy trình nhánh/worktree/PR). Tạo docs/plan/implementation-plan-v0.1.md: lát 0 nền tảng (khung, Compose, CI, DB roles, Policy, nhật ký, cờ AI, seed, backup/restore) rồi các lát dọc theo đợt 1–5; phụ thuộc; Definition of Done mỗi lát (truy vết FR-xx và tiêu chí TASK-004); gán việc cho 2 người và agent (một nhánh/worktree/lát); review chéo; rủi ro (gói xác thực pre-1.0, công lắp ráp NestJS); chiến lược cắt khi thiếu thời gian; kế hoạch dữ liệu tổng hợp. Không code.
```

### TASK-009 — Gói bàn giao cho agent implement (GPT-Codex)

| | |
|---|---|
| Đầu ra | `docs/handoff/codex/slice-NN-<tên>.md` cho từng lát; **cập nhật `AGENTS.md` gốc** (không tạo `AGENTS.md` thứ hai) với lệnh build/test và quy ước mã khi lát 0 xong |
| Mỗi `slice-NN` | Mục tiêu, FR/P liên quan, link data-model/API/security, **tiêu chí nghiệm thu dạng kiểm thử**, dữ liệu mẫu tổng hợp, **file/module được phép sửa**, phụ thuộc lát khác, thứ tự làm, **lệnh kiểm tra**, điều kiện dừng và hỏi |
| Nguyên tắc | Mỗi lát nhỏ (một session); agent chỉ đọc đúng link nêu, không cần đọc research/; phần nền dùng chung đã merge trước |

**Prompt:**
```
TASK-009 — CODEX HANDOFF PACK. Chỉ chạy sau khi Gate 4 APPROVED.
Tạo docs/handoff/codex/slice-NN-<tên>.md cho từng lát trong implementation-plan (mục tiêu, FR/P, link design, tiêu chí nghiệm thu dạng test, dữ liệu mẫu tổng hợp, file được phép sửa, phụ thuộc, thứ tự, lệnh kiểm tra, điều kiện dừng). Cập nhật AGENTS.md gốc bằng lệnh build/test sau khi lát 0 tồn tại. Không tạo AGENTS.md thứ hai. Không viết code ứng dụng.
```

### TASK-010 — Implement theo lát + review

| | |
|---|---|
| Thực hiện | GPT-Codex làm từng lát theo `slice-NN` trong worktree riêng; Claude hoặc bạn review theo tiêu chí nghiệm thu |
| Mỗi lát | 1) giao lát; 2) agent làm, chạy test và `check.ps1`; 3) mở PR (nhánh `codex/<lát>`, commit `type(scope): ...`); 4) agent còn lại review PR theo `docs/reviews/_template.md`, tác giả phản hồi, người review re-check; 5) CI xanh; 6) ghi kết quả vào decision-log; 7) **bạn merge và xác nhận xong lát** |
| Quy tắc | Một lát một nhánh một worktree; agent không đổi phạm vi; đổi thiết kế thì quay về TASK-007 (change request, decision-log); lát nhạy cảm (phân quyền, tài chính) bạn review kỹ |

**Prompt review (Claude):**
```
REVIEW SLICE-NN. Đọc slice-NN, diff của PR, design/* liên quan. Ghi finding vào docs/reviews/<reviewer>-slice-NN.md theo mẫu (nhánh + SHA). Đối chiếu tiêu chí nghiệm thu, phân quyền (ca phủ định), nhật ký chỉ-thêm, PII/D-022, ngoại lệ trong process-catalog, phạm vi file. Báo lỗi theo mức độ, thiếu test, lệch phạm vi. Không tự sửa phạm vi; không merge.
```

### TASK-011 — Kiểm thử và đánh giá

Chạy kịch bản demo end-to-end, kiểm thử bảo mật chọn lọc (OWASP ASVS), đánh giá A1–A4 theo TASK-004, đo chỉ số tối ưu quy trình; kiểm các giả định còn mở: restore test cho RPO 24 giờ/RTO 4 giờ (ứng viên), quét QR và Web Push trên iOS/Android (F-02, F-25), kiểm thử Kill Switch và FR-AI-04 (không PII ra ngoài). Ghi `docs/evaluation/results-v0.1.md` và cập nhật hạn chế luận văn.

## 3. Phân công đề xuất giữa người và agent (PROPOSAL)

| Giai đoạn | Chủ trì | Hỗ trợ | Ai duyệt |
|---|---|---|---|
| BA (003–005) | Claude (BA) | Bạn trả lời câu hỏi, cung cấp dữ liệu | Bạn |
| Kiến trúc/thiết kế (006–007) | Claude (Architect) | Codex review chéo (quy trình `AGENTS.md`); bạn trả lời câu hỏi | Bạn (Gate 2 ✔, Gate 3) |
| Kế hoạch + bàn giao (008–009) | Claude | Bạn | Bạn (Gate 4) |
| Implement (010) | GPT-Codex theo lát (worktree riêng) | Claude review PR; bạn làm hoặc review kỹ lát nhạy cảm (phân quyền, tài chính) | Bạn merge |
| Đánh giá (011) | Bạn + Claude | Codex sinh test | Bạn |

Lý do giữ phân quyền/tài chính ở bạn hoặc review kỹ: đây là phần chứng minh nghiệp vụ và bảo mật (proposal §3.3), sai sót gây hậu quả lớn nhất.

## 4. Câu hỏi còn mở ảnh hưởng quy trình này

| # | Câu hỏi | Mặc định |
|---|---|---|
| K1 | Cần mockup UI chi tiết trước khi implement? | Chỉ luồng màn hình và wireframe văn bản |
| K2 | Bạn có ngôn ngữ/CSDL ưa thích hoặc ràng buộc từ khoa? | Chưa có; quyết ở TASK-006 |
| K3 | Bạn có dùng Git/GitHub? | **Đã trả lời:** repo Private `smart-apartment`, `main` bảo vệ chống force push/xóa (D-055); AGENTS.md, hooks, `scripts/check.ps1` đã có |
| K4 | TASK-003a/003b chạy một hay hai session? | Hai session để giảm context |

## 4b. Bảng đối chiếu: loại tài liệu → task (rev.2)

| Loại tài liệu | Task | Ghi chú |
|---|---|---|
| Quy trình + quy tắc, flowchart | 003 | Sơ đồ quy trình |
| Acceptance Criteria (Given/When/Then) | 005 (FR), 009 (nghiệm thu từng lát), 004 (tiêu chí cấp đợt) | Ba cấp: đợt, FR, lát |
| SRS | 005 | |
| Use case | 005b | |
| Domain model (khái niệm) | 005b | |
| Activity, State, Sequence mức hệ thống | 005b | |
| Kiến trúc, ADR, sơ đồ thành phần/triển khai | 006 ✔ | Sơ đồ AR-01…AR-08 bằng diagram-design (D-042) |
| ERD (DBML, dbdiagram.io), từ điển dữ liệu | 007 (#1) | D-056; thay Mermaid |
| API contract | 007 | |
| Sequence chi tiết (đồng thời, lỗi) | 007 | |
| UI flows / wireframe văn bản | 007 | |

## 5. Checkpoint

- *Đã xong:* TASK-001…005b, TASK-006 (Gate 1 và Gate 2 APPROVED: D-036, D-039, D-053).
- *Quyết định:* nhóm 2 người; không có rubric; chưa biết thời gian (D-029).
- *Chờ:* bạn ra lệnh bắt đầu TASK-007 (brief §TASK-007 7.1–7.5 chờ bạn xác nhận phạm vi, thứ tự, tiêu chí Gate 3).
- *Bước tiếp:* TASK-007 theo prompt ở trên, chỉ khi bạn ra lệnh.
