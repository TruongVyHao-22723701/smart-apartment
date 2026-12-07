# Bộ mô hình UML mức nghiệp vụ — mục lục và mục mở — v0.1 (TASK-005b)

**Trạng thái:** APPROVED (Gate 1, 19/10/2026, D-036, D-039 bản PlantUML; mức nghiệp vụ, ASSUMPTION và SR-xx vẫn là mặc định) · **Ngày:** 19/10/2026
**Phạm vi:** Mục lục 5 tài liệu, danh sách diagram, phát hiện F-xx, checkpoint chung. **Không phải** kiến trúc, ERD vật lý, API hay mã. Cơ sở: D-031 (gỡ D-002 chỉ cho SRS/AC và mô hình mức nghiệp vụ).
**Đầu vào:** [process-catalog](../analysis/process-catalog-v0.1.md) · [SRS](../requirements/srs-v0.1.md) · [success-criteria](../analysis/success-criteria-v0.1.md) · [boundary](../analysis/business-domain-and-boundary-v0.1.md). Mục mở chung của bộ mô hình: [index-v0.1](index-v0.1.md).
**Nhãn:** SOURCE CLAIM · ASSUMPTION · PROPOSAL (suy luận ngoài nguồn) · USER DECISION. Mọi sơ đồ dưới đây là **PROPOSAL** thể hiện lại nguồn đã có; chỗ thêm/đổi so với nguồn được ghi riêng. **Nguồn chính của mọi sơ đồ là PlantUML** (`docs/models/puml/*.puml`, ký pháp OMG UML 2.5.1; USER DECISION 19/10/2026, D-037, D-038). Ảnh SVG kết xuất ở `docs/diagrams/svg/`. Mermaid và bản archify dựng trước đó **được thay thế**, không còn là nguồn.

---

## 1. Tài liệu

| Tài liệu | Nội dung | Số sơ đồ |
|---|---|---|
| [use-cases-v0.1](use-cases-v0.1.md) | Use case PlantUML theo 8 nhóm và phân cấp actor; bảng UC → FR → P | 10 sơ đồ, 52 UC (UC-51, UC-52 thêm theo CR-012, 07/12/2026) |
| [domain-model-v0.1](domain-model-v0.1.md) | Class diagram khái niệm, glossary, bất biến | 5 sơ đồ |
| [activity-diagrams-v0.1](activity-diagrams-v0.1.md) | Activity có làn bơi | 9 sơ đồ |
| [state-diagrams-v0.1](state-diagrams-v0.1.md) | Vòng đời ST-01…ST-14 | 14 sơ đồ |
| [sequence-system-v0.1](sequence-system-v0.1.md) | Sequence hộp đen | 9 sơ đồ |

## 2. Nguồn sơ đồ và công cụ

Chính sách sơ đồ (USER DECISION 19/10/2026, D-037): PlantUML cho UML chính thức, DBML cho schema (chưa dùng, chưa tới ERD), Mermaid cho tài liệu thường, `diagram-design` chỉ khi cần bản trình bày đẹp cho báo cáo đồ án.

- **Nguồn chính:** 46 tệp `docs/models/puml/*.puml` (9 use case, 5 class, 9 activity, 14 state, 9 sequence), nhúng trong từng tài liệu dưới thẻ chi tiết.
- **Kết xuất:** `docs/diagrams/svg/*.svg` bằng PlantUML 1.2026.9 (bản MIT, chạy cục bộ trên Java 17, không dùng máy chủ ngoài); jar không nằm trong repo. Lệnh dựng lại: `java -jar plantuml-mit.jar -tsvg -charset UTF-8 -o docs/diagrams/svg docs/models/puml/*.puml`.
- **Đã thay thế:** bản Mermaid và archify dựng trước đó (archify không có nút đầu/cuối, guard, combined fragment nên chưa đạt ký pháp UML). Candidate archify còn ở `.archify/` chỉ để tham khảo, không phải nguồn.
- **diagram-design** đã cài ở `.claude/skills/diagram-design`, chưa dùng; sẽ dùng khi bạn yêu cầu dựng bản trình bày cho báo cáo từ các `.puml` này.

## 3. Phát hiện F-xx và quyết định (19/10/2026)

| ID | Phát hiện | Quyết định |
|---|---|---|
| F-01 | ST-02 thiếu trạng thái Thiếu chỉ số (FR-MTR-06). | Chấp nhận, đã áp catalog |
| F-02 | Thu một phần/quá hạn/Dư có là thuộc tính khoản phải thu, không phải trạng thái thông báo phí. | Chấp nhận |
| F-03 | ST-07 thêm Đóng → Mở lại (FR-TKT-06). | Chấp nhận, đã áp catalog |
| F-04 | ST-08 và ST-09 chồng lấn. | Giữ hai vòng đời; Hoàn thành tương đương Đã xác nhận |
| F-05 | 5 đối tượng có trạng thái chưa có ST. | Thêm ST-13 (kỳ), ST-14 (sự cố khẩn); ba cái còn lại để sau |
| F-06 | ST-12 trộn thông báo và bản gửi. | Giữ một sơ đồ; tách khi thiết kế |
| F-07 | ST-05 tách Chờ duyệt BQL / BQT. | Chấp nhận, đã áp catalog |
| F-08 | A-11 không có UC. | Giữ mặc định: không có UC (chờ Q08) |
| F-09 | Ai duyệt quan hệ cư trú. | Giữ mặc định: A-04 chính; A-05 duyệt khi không là người lập |
| F-10 | SRS §7 gắn AUTH→P-01, CFG→P-03, SIM không có P. | Giữ nguyên |
| F-11 | archify không có tiếng Việt; HTML lớn. | Không giữ HTML; sau đó chuyển nguồn sang PlantUML (D-038) |
| F-12 | Quyền thành viên "ở cùng" (A-03) chưa xác định. | Giữ mặc định; chốt khi có dữ liệu BQL |
| F-13 | Thẻ cư dân gắn đối tượng nào. | Giữ mặc định: gắn Quan hệ cư trú |

Chốt theo khuyến nghị gom của trợ lý; đã được duyệt cùng bộ mô hình ở Gate 1 (D-036) và bản PlantUML (D-039). F-08, F-09, F-12 vẫn phụ thuộc xác nhận của BQL thật (D-027).

## 4. Mục mở liên quan còn chờ (đã có mặc định)

SR-01…SR-09 (SRS §8) · O-11…O-20 (process-catalog §23) · ba ứng viên ST còn lại ở [state-diagrams §15](state-diagrams-v0.1.md). DEC04, Q05, Q08–Q10, C03 vẫn là ASSUMPTION vì BQL chỉ trả lời khảo sát (D-027).

## 5. Checkpoint TASK-005b

- *Đã xong:* 5 tài liệu mô hình với 46 sơ đồ PlantUML (9 use case, 5 class, 9 activity, 14 state, 9 sequence), truy vết UC → FR → P; F-01…F-13 đã chốt; process-catalog §7, §21 đã cập nhật.
- *Quyết định:* USER DECISION 19/10/2026 như bảng trên. Gate 1 APPROVED 19/10/2026 (D-036); bản PlantUML APPROVED thay Mermaid/archify (D-039); mức nghiệp vụ.
- *Chờ:* không còn mục chờ Gate 1; SR-01…SR-09, O-11…O-20 và ASSUMPTION vẫn cần BQL.
- *Bước tiếp:* sau Gate 1: TASK kế tiếp theo workflow đã định; vẫn chưa kiến trúc/ERD/API/code.
