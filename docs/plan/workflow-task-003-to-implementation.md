# Kế hoạch quy trình thực hiện: TASK-003 → bàn giao implement

**Trạng thái:** DRAFT — PROPOSAL, chưa phê duyệt · **Ngày:** 18/10/2026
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
  G1 --> T006["TASK-006 Kiến trúc (đề xuất → chọn)"]
  T006 --> G2{"Gate 2: duyệt kiến trúc/stack"}
  G2 --> T007["TASK-007 Thiết kế (dữ liệu, API, màn hình)"]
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

### TASK-006 — Kiến trúc hệ thống (Gate 2)

| | |
|---|---|
| Vai trò | Solution Architect |
| Đầu ra | `docs/architecture/architecture-options-v0.1.md`, rồi `architecture-decision-v0.1.md` sau khi bạn chọn |
| Nội dung | Mục tiêu chất lượng; 2–3 phương án kiến trúc và stack kèm trade-off cho 2 người, chi phí thấp; quyết định về PII (không gửi ra ngoài, D-022), AI (tự chạy hay API), adapter thanh toán/nhắn tin/IoT giả lập, QR, sao lưu, nhật ký, triển khai demo. ADR ngắn. Tài liệu kiến trúc tham khảo cũ (D-006) chỉ là PROPOSAL |
| Gate 2 | Bạn chọn phương án thì mới ghi APPROVED |

**Prompt:**
```
TASK-006 — SYSTEM ARCHITECTURE OPTIONS (Solution Architect). Chỉ chạy sau khi SRS được duyệt.
Đầu vào: srs-v0.1, success-criteria, decision-log (D-006 chỉ là PROPOSAL; D-022 PII; D-012 IoT), research/architecture-references (chỉ làm tham khảo).
Đề xuất 2–3 phương án kiến trúc + stack kèm trade-off cho nhóm 2 người, chi phí thấp, demo 2 tòa; quyết định mở: lưu trữ, xác thực/phân quyền, AI tự chạy hay API (PII không ra ngoài), QR, adapter thanh toán/nhắn tin/IoT giả lập, nhật ký, triển khai demo. ADR ngắn cho từng quyết định, nêu phương án khuyến nghị. Không code. Chờ người dùng chọn rồi mới ghi APPROVED.
```

### TASK-007 — Thiết kế hệ thống (Gate 3)

| | |
|---|---|
| Đầu ra | `docs/design/`: `data-model-v0.1.md` (ERD vật lý/logic Mermaid + từ điển dữ liệu, suy ra từ domain model), `api-contract-v0.1.md` (OpenAPI-style), `sequence-detailed-v0.1.md` (sequence mức thành phần, ca đồng thời), `ui-flows-v0.1.md`, `security-design-v0.1.md` |
| Nội dung | Mô hình dữ liệu (căn hộ, quan hệ cư trú theo thời gian, sổ giao dịch bất biến, ticket, QR, tiện ích…), hợp đồng API theo module, luồng màn hình theo vai trò, thiết kế phân quyền và nhật ký, xử lý đồng thời (QR, đặt tiện ích chống chồng lịch), cấu hình có hiệu lực theo ngày |
| Gate 3 | Bạn duyệt thiết kế |

**Prompt:**
```
TASK-007 — SYSTEM DESIGN. Chỉ chạy sau khi kiến trúc được duyệt.
Đầu vào: srs, architecture-decision, process-catalog. Tạo trong docs/design/: data-model (ERD Mermaid + từ điển, lịch sử hiệu lực, sổ giao dịch không xóa), api-contract (theo module, lỗi, phân quyền), ui-flows (theo vai trò: cư dân, BQL, BQT, bảo vệ, kỹ thuật), security-design (RBAC theo tòa/căn/quan hệ hiệu lực, nhật ký, PII, QR), thiết kế xử lý đồng thời (QR, đặt tiện ích). Mọi bảng/endpoint truy vết về FR-xx. Không code.
```

### TASK-008 — Kế hoạch thực hiện theo lát (Gate 4)

| | |
|---|---|
| Đầu ra | `docs/plan/implementation-plan-v0.1.md` |
| Nội dung | Chia **lát dọc** (mỗi lát chạy được từ UI đến DB); thứ tự theo đợt và phụ thuộc; Definition of Done từng lát; gán việc **người ↔ agent**; rủi ro; cổng kiểm thử; cách cắt khi thiếu thời gian (D-013); kế hoạch dữ liệu tổng hợp. Gợi ý: lát 0 khung dự án + phân quyền + nhật ký; lát 1 cư dân/căn hộ/xe-thẻ; lát 2 phí + chỉ số + thu; lát 3 ticket + bảo trì; lát 4 thông báo; lát 5 QR + tiện ích; lát 6 AI; lát 7 OCR/IoT giả lập |
| Gate 4 | Bạn duyệt kế hoạch |

**Prompt:**
```
TASK-008 — IMPLEMENTATION PLAN. Chỉ chạy sau khi thiết kế được duyệt.
Đầu vào: srs, architecture-decision, design/*, success-criteria, D-013. Tạo docs/plan/implementation-plan-v0.1.md: lát dọc theo đợt 1–5, phụ thuộc, Definition of Done mỗi lát (truy vết FR-xx và tiêu chí TASK-004), gán việc cho 2 người và agent implement, review/kiểm thử, rủi ro, chiến lược cắt khi thiếu thời gian, kế hoạch dữ liệu tổng hợp. Không code.
```

### TASK-009 — Gói bàn giao cho agent implement (GPT-Codex)

| | |
|---|---|
| Đầu ra | `docs/handoff/codex/AGENTS.md` và `slice-NN-<tên>.md` cho từng lát |
| `AGENTS.md` | Bối cảnh ngắn, quy ước thư mục và mã, lệnh build/test, **điều không được làm** (không đổi phạm vi, không thêm thư viện ngoài ADR, không PII thật, không sửa docs/ ngoài phạm vi), cách báo cáo |
| Mỗi `slice-NN` | Mục tiêu, FR/P liên quan, link mô hình dữ liệu/API, tiêu chí nghiệm thu dạng kiểm thử, dữ liệu mẫu, danh sách file được phép sửa, thứ tự làm, điều kiện dừng và hỏi |
| Nguyên tắc | Mỗi lát nhỏ (một session); agent chỉ đọc đúng link nêu, không cần đọc research/ |

**Prompt:**
```
TASK-009 — CODEX HANDOFF PACK. Chỉ chạy sau khi kế hoạch được duyệt.
Tạo docs/handoff/codex/AGENTS.md (bối cảnh, quy ước, lệnh build/test, điều cấm, cách báo cáo) và docs/handoff/codex/slice-NN-<tên>.md cho từng lát trong implementation-plan: mục tiêu, FR/P liên quan, link data-model/API, tiêu chí nghiệm thu dạng test, dữ liệu mẫu tổng hợp, file được phép sửa, thứ tự làm, điều kiện dừng và hỏi. Mỗi gói đủ để agent không cần đọc research/. Không viết code ứng dụng.
```

### TASK-010 — Implement theo lát + review

| | |
|---|---|
| Thực hiện | GPT-Codex làm từng lát theo `slice-NN`; Claude hoặc bạn review theo tiêu chí nghiệm thu |
| Mỗi lát | 1) giao lát; 2) agent làm và chạy test; 3) review diff so với thiết kế/SRS; 4) chạy tiêu chí nghiệm thu; 5) ghi kết quả vào decision-log; 6) bạn xác nhận xong lát |
| Quy tắc | Một lát một nhánh; agent không đổi phạm vi; đổi thiết kế thì quay về TASK-007 và ghi decision-log |

**Prompt review (Claude):**
```
REVIEW SLICE-NN. Đọc slice-NN, diff của nhánh, design/* liên quan. Đối chiếu tiêu chí nghiệm thu, phân quyền, nhật ký, PII, ngoại lệ trong process-catalog. Báo lỗi theo mức độ, thiếu test, lệch phạm vi. Không tự sửa phạm vi; không merge.
```

### TASK-011 — Kiểm thử và đánh giá

Chạy kịch bản demo end-to-end, kiểm thử bảo mật chọn lọc (OWASP ASVS), đánh giá A1–A4 theo TASK-004, đo chỉ số tối ưu quy trình, ghi `docs/evaluation/results-v0.1.md` và cập nhật hạn chế luận văn.

## 3. Phân công đề xuất giữa người và agent (PROPOSAL)

| Giai đoạn | Chủ trì | Hỗ trợ | Ai duyệt |
|---|---|---|---|
| BA (003–005) | Claude (BA) | Bạn trả lời câu hỏi, cung cấp dữ liệu | Bạn |
| Kiến trúc/thiết kế (006–007) | Claude (Architect) | Bạn chọn phương án | Bạn (Gate 2, 3) |
| Kế hoạch + bàn giao (008–009) | Claude | Bạn | Bạn (Gate 4) |
| Implement (010) | GPT-Codex theo lát | Bạn làm hoặc review kỹ lát nhạy cảm (phân quyền, tài chính) | Bạn + review Claude |
| Đánh giá (011) | Bạn + Claude | Codex sinh test | Bạn |

Lý do giữ phân quyền/tài chính ở bạn hoặc review kỹ: đây là phần chứng minh nghiệp vụ và bảo mật (proposal §3.3), sai sót gây hậu quả lớn nhất.

## 4. Câu hỏi còn mở ảnh hưởng quy trình này

| # | Câu hỏi | Mặc định |
|---|---|---|
| K1 | Cần mockup UI chi tiết trước khi implement? | Chỉ luồng màn hình và wireframe văn bản |
| K2 | Bạn có ngôn ngữ/CSDL ưa thích hoặc ràng buộc từ khoa? | Chưa có; quyết ở TASK-006 |
| K3 | Bạn có dùng Git/GitHub? (thư mục hiện chưa phải repo Git) | Khởi tạo Git trước TASK-009 |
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
| Kiến trúc, ADR, sơ đồ thành phần/triển khai | 006 | Thêm: sơ đồ thành phần và triển khai (Mermaid) |
| ERD, từ điển dữ liệu | 007 | |
| API contract | 007 | |
| Sequence chi tiết (đồng thời, lỗi) | 007 | |
| UI flows / wireframe văn bản | 007 | |

## 5. Checkpoint

- *Đã xong:* TASK-001, TASK-002 (v0.1).
- *Quyết định:* nhóm 2 người; không có rubric; chưa biết thời gian (D-029).
- *Chờ:* K1–K4; bạn bắt đầu TASK-003a.
- *Bước tiếp:* chạy prompt TASK-003a.
