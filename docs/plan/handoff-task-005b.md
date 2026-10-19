# Handoff — TASK-005b (bộ mô hình UML mức nghiệp vụ)

**Ngày:** 19/10/2026 · **Trạng thái:** sẵn sàng bắt đầu; **chưa có file đầu ra nào** của 005b.
Dùng để mở session mới mà không đọc lại lịch sử. Quy tắc: [CLAUDE.md](../../CLAUDE.md) (nhãn FACT/SOURCE CLAIM/ASSUMPTION/PROPOSAL/APPROVED; không kiến trúc/ERD/API/code; không hỏi giới hạn số câu).

## 1. Đã xong (không làm lại)

| Task | Đầu ra | Ghi chú |
|---|---|---|
| TASK-001, 002 | [boundary v0.1](../analysis/business-domain-and-boundary-v0.1.md) | Actor A-xx/X-xx §3, context Mermaid §4 |
| TASK-003 | [process-catalog](../analysis/process-catalog-v0.1.md) | P-01…P-16, BR/EX, ST-01…ST-12 (có Mermaid flowchart/state) |
| TASK-004 | [success-criteria](../analysis/success-criteria-v0.1.md) | SC, DEMO-01…09 |
| TASK-005 | [SRS](../requirements/srs-v0.1.md) | 141 FR + AC, 13 NFR, ma trận quyền §3 |
| Công cụ | skill `archify`, `doc-trace-lint`, `decision-log-keeper` trong `.claude/skills/` | Lint hiện 0 ERROR |

Quyết định: [decision-log](../../research/decision-log.md) D-001…D-034. D-031 gỡ D-002 **chỉ** cho SRS+AC và mô hình mức nghiệp vụ.

## 2. Việc của TASK-005b

Đầu ra trong `docs/models/` (mỗi file có Mermaid để truy vết; bản archify HTML ở `docs/diagrams/`):

| File | Nội dung | Nguồn |
|---|---|---|
| `use-cases-v0.1.md` | **Use case (Mermaid)** theo nhóm actor + bảng UC-xx → FR-xx → P-xx; actor lấy từ boundary §3 (cư dân, BQL các vị trí, BQT, bảo vệ, kỹ thuật, quản trị; khách không đăng nhập) | SRS §3–4, process-catalog |
| `domain-model-v0.1.md` | Class diagram **khái niệm** (thực thể, quan hệ, bội số) + glossary dữ liệu; **không** là ERD vật lý | process-catalog (ST, BR), boundary §2 |
| `activity-diagrams-v0.1.md` | Activity có làn bơi cho các quy trình chính (P-01…P-05, P-06, P-08, P-10, P-16) | lấy từ flowchart trong process-catalog |
| `state-diagrams-v0.1.md` | Vòng đời ST-01…ST-12 (đã có Mermaid trong process-catalog; chuẩn hóa, thêm điều kiện chuyển) | process-catalog §7, §21 |
| `sequence-system-v0.1.md` | Sequence **hộp đen** (actor ↔ hệ thống ↔ hệ thống ngoài mô phỏng) cho DEMO-01…05 và ngoại lệ chính | success-criteria §3 |

Mỗi sơ đồ phải truy vết về FR/P. Nhãn PROPOSAL cho phần suy luận ngoài nguồn. Ghi mục mở, không tự thêm chức năng ngoài phạm vi.

## 3. Cách dùng archify (đã đọc SKILL.md và authoring-defaults)

- Loại: workflow → activity, lifecycle → state (schema v3: liệt kê `mainPath`, mọi transition), sequence, class → domain model. **Use case không có sẵn → Mermaid.**
- Chạy `finalize` với `ARCHIFY_UPDATE_CHECK_DISABLED=1`; lệnh: `node .claude/skills/archify/bin/archify.mjs finalize <type> <candidate.json> <output.html> --quality showcase --json`.
- Quy trình: đọc `references/authoring-defaults.md`, ví dụ của mode và `schemas/<mode>.schema.json` + `common.schema.json` **trước khi viết JSON** (session trước chưa đọc xong schema — việc đọc schema bị gián đoạn, hãy đọc lại).
- Mỗi yêu cầu diagram có một thư mục `.archify/<type>-<slug>-<YYYYMMDD-HHMMSS>/` (candidate + HTML); đầu ra cuối chép vào `docs/diagrams/`.
- Không cài/cập nhật thêm skill; không để mạng gọi update.
- Giới hạn: `finalize` cần Chrome cho browser-check; nếu không chạy được thì báo, đừng nói "đã kiểm tra".

## 4. Kiểm tra khi xong

1. `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` → 0 ERROR. (Cân nhắc mở rộng lint cho UC-xx → FR.)
2. Kiểm tra Mermaid bằng trình duyệt tích hợp: `python docs/tools/build-viewer.py docs/models/*.md` rồi mở `docs/viewer/*.html`.
3. Cập nhật decision-log bằng `decision-log-keeper` (`next D`, `add-log`, `check`).
4. Checkpoint cuối mỗi file: đã xong, quyết định, mở, bước tiếp.

## 5. Mục mở đang chờ người dùng (có mặc định)

SR-01…SR-09 (SRS §8) · O-11…O-20 (process-catalog §23) · T-01…T-08 đã xác nhận mặc định (D-032). DEC04, Q05, Q08–Q10, C03 vẫn là ASSUMPTION vì BQL chỉ trả lời khảo sát (D-027).

## 6. Prompt để dán vào session mới

```
TASK-005b — UML BUSINESS MODELS. Đọc docs/plan/handoff-task-005b.md trước, rồi CLAUDE.md. Làm theo mục 2–4 của handoff: tạo docs/models/ (use-cases, domain-model, activity-diagrams, state-diagrams, sequence-system), dùng skill archify cho workflow/lifecycle/sequence/class (đọc schema trước khi viết JSON, ARCHIFY_UPDATE_CHECK_DISABLED=1), use case để Mermaid. Chỉ đọc đúng phần cần của process-catalog, SRS, success-criteria. Không kiến trúc/ERD/API/code. Xong thì chạy doc-trace-lint, kiểm tra Mermaid, cập nhật decision-log và báo mục chờ.
```
