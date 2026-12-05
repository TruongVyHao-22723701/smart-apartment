# Bàn giao DIAG-B (05/12/2026) — ngữ cảnh ≥ 250k (D-119)

Nhánh: `claude/diag-b-g3-g5-238287`. Kế hoạch: `docs/plan/plan-diagrams-full.md` (§1, §3, §4), PR #246.

## Trạng thái
- **Xong:** 54 sơ đồ ở `docs/models/puml/detail/g3-g5/` (UC-20…UC-37 activity + sequence, 5 hình `-ad-ex`, `bp-04…bp-10`,
  6 hình PAY-01), `docs/models/puml/detail/_style.iuml`, ảnh SVG + PNG ở `docs/diagrams/detail/`, chỉ mục + truy vết +
  "Lệch SRS" ở `docs/models/detail/g3-g5.md`. Render toàn bộ `rc=0`; kiểm link và ảnh thiếu: không có.
- **Đã mở PR #252** (05/12): đã gộp `main` (`sync:main --push --no-db`, không xung đột), `check.ps1` PASS. Không merge (coordinator merge).
- **Còn lại:** #249 và #251 mang cùng một `_style.iuml` khác bản này. Sau khi một trong hai vào `main`: `sync:main`, lấy bản `main`,
  render lại toàn bộ `g3-g5`, xem lại hình rồi mới merge #252.
- **Kiểm hình:** tác tử vẽ đã mở PNG nhóm của mình; phiên chính chỉ mở PAY-01. `uc-31-ad.png` đã mở lại khi mở PR, đạt. `uc-25-ad-ex` còn một đoạn nối ngắn gạch ngang nhãn `[đảo, chuyển căn]`.
- **Render:** `C:\Program Files\Java\jdk-17`; `plantuml-mit-1.2026.9.jar` tải ngoài repo; lệnh trong `g3-g5.md`.

## Câu hỏi mở (người dùng quyết: sửa mã hay ghi hạn chế)
- UC-28: phiếu giao đơn vị ngoài kẹt ở "Đã phân công" (không có work order; `progress` và kiểm bàn giao đều cần work order).
  Đã đối chiếu mã, chưa chạy thử.
- UC-21: web không có màn hình gán giao dịch chưa định danh và nhập sao kê (API có).
- Các mục khác: "Lệch SRS" trong `docs/models/detail/g3-g5.md`.

## Nội dung PR (điền theo `.github/pull_request_template.md`)
- What: bộ sơ đồ chi tiết DIAG-B (54 hình PlantUML + SVG/PNG, `g3-g5.md`), 2 dòng `lessons.md`. Chỉ tài liệu.
- Evidence: render PlantUML 1.2026.9 / Java 17 `rc=0`; `check.ps1`. Không chạy ứng dụng hay test.
- Tried and dropped: `skinparam ConditionEndStyle hline` (vỡ nối giữa làn); chuỗi `elseif` dài.
- Constraint delta: none (không thêm gói; jar chỉ ở thư mục scratch).
- Dòng cuối: 🤖 Generated with [Claude Code](https://claude.com/claude-code)
