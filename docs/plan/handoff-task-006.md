# Handoff — TASK-006 (phương án kiến trúc)

> **SNAPSHOT LỊCH SỬ — đã được thay thế.** TASK-006 đã có đầu ra và **Gate 2 APPROVED (D-053, 19/10/2026)**. D-002 đã gỡ riêng cho TASK-006 (D-040) và còn hiệu lực với ERD/API/code. Trạng thái hiện hành: `docs/plan/STATE.md`; quyết định: `docs/architecture/architecture-decision-v0.1.md` §6. Phần dưới giữ nguyên làm lịch sử.

**Ngày:** 19/10/2026 · **Trạng thái:** chỉ là ghi chú ngữ cảnh cho session mới; **chưa có đầu ra TASK-006**. Prompt do người dùng cung cấp riêng.

## 1. Đã có (không làm lại)

| Mục | Vị trí |
|---|---|
| SRS v0.1 (141 FR + AC, 13 NFR, ma trận quyền) — **APPROVED Gate 1, D-036** | [srs-v0.1](../requirements/srs-v0.1.md) |
| Bộ UML mức nghiệp vụ bằng PlantUML — **APPROVED D-039** | [index-v0.1](../models/index-v0.1.md), nguồn `docs/models/puml/` |
| Tiêu chí thành công, DEMO-01…09 | [success-criteria](../analysis/success-criteria-v0.1.md) |
| Process catalog đã cập nhật ST-02, 05, 07, 13, 14 (D-035) | [process-catalog](../analysis/process-catalog-v0.1.md) |
| Chính sách sơ đồ (D-037): PlantUML cho UML, DBML cho schema, Mermaid cho tài liệu thường, `diagram-design` cho hình trình bày | `CLAUDE.md` mục Diagrams |

## 2. Ràng buộc còn hiệu lực

- **D-002 vẫn chặn kiến trúc, stack, ERD, API, code.** Session mới cần người dùng ghi USER DECISION gỡ D-002 **riêng cho TASK-006** trước khi đề xuất kiến trúc; chưa có.
- Tham khảo cũ ở `research/architecture-references` chỉ là PROPOSAL (D-006). Không đọc `research/orginal` (có rule ask).
- Giữ nguyên quyết định đã chốt: D-022 (PII không ra ngoài), D-012 (IoT chỉ giả lập), D-017, D-018 (BQT duyệt bật/tắt), D-025.
- Mục mở cần BQL vẫn là ASSUMPTION: SR-01…SR-09, O-11…O-20, DEC04, Q05, Q08–Q10, C03.

## 3. Công cụ

- Kiểm tra truy vết: `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` (hiện 0 ERROR).
- Ghi quyết định: skill `decision-log-keeper` (D kế tiếp: D-040).
- C4/kiến trúc: PlantUML (jar MIT v1.2026.9 tải từ github.com/plantuml/plantuml/releases, chạy Java 17, `-Xmx768m`, ngoài repo, theo lô khoảng 12 tệp). Hình trình bày đẹp: skill `diagram-design` khi cần.
- `archify` chỉ gọi thủ công, không dùng cho mô hình chính thức.

## 4. Gợi ý bắt đầu session mới

Đọc theo thứ tự: `CLAUDE.md` → tệp này → mục TASK-006 trong `docs/plan/workflow-task-003-to-implementation.md` (dòng 122–137) → chỉ các section SRS/SC cần cho mục tiêu chất lượng (NFR-01…13, mục 5 SRS) → `research/optimization-log.md`.
