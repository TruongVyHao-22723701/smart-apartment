# Bàn giao DIAG-C (bộ sơ đồ chi tiết G6–G8, ERD, kiến trúc)

Nhánh `claude/mystifying-kapitsa-ee3457` (giữ PR của nhánh này). Kế hoạch: `docs/plan/plan-diagrams-full.md` §1, §3, §4.

## Đã xong, đã commit

- `docs/models/puml/detail/_style.iuml`: lấy nguyên từ commit 076888d của DIAG-A (khi `sync:main` xung đột thì lấy bản `main`).
- `detail/g6-g8`: 48 sơ đồ (UC-38…47, 49, 50; bp-11…14, 16; Web Push, FAQ, kill switch; 6 state) và
  `docs/models/detail/g6-g8.md` (truy vết + 20 điểm lệch SRS/UC). Render đủ, soát PNG theo lô (phần AI do agent soát).
- `detail/data`: 15 ERD và `docs/models/detail/data.md` (agent báo phủ 78/78 bảng; mục "Lệch DBML").

## Còn lại (chỉ phần kiến trúc)

- `docs/models/puml/detail/arch/`: component (tổng thể + phụ thuộc module), deployment (+ phát hành, sao lưu nếu > ~25 nút),
  tài liệu `docs/models/detail/arch.md`. Chưa vẽ hình nào.
- Dữ kiện đã thu thập (ngoài repo), trong
  `C:/Users/T&T/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/side-session-notes/local_3bb67c1b-3839-4e61-82e8-0b7c427f6724/diag-c-arch/`:
  `handoff-diag-arch.md` (dữ kiện, danh sách hình, điểm lệch ứng viên), `api-fine.txt` (import thật giữa module),
  `diag-rules.md` (quy tắc vẽ), `render.sh` + `sheet.py` (sửa đường dẫn worktree/scratch trước khi dùng).
- Render: JRE 17 + `plantuml-mit-1.2026.9.jar` có ở `C:/Users/T&T/AppData/Local/Temp/claude/s/646897066966/scratchpad/{jre,dl}`
  hoặc `.../190218368124/scratchpad/{jre,dl}`; chạy ngoài repo, `-Xmx768m`, không dùng server công cộng.
- Điểm cần kiểm lại trước khi ghi là lệch: README deploy nói chưa chạy VPS thật so với QA staging 05/12 (#247);
  ADR-P09 sau CR-005.

## Kết thúc

Xóa tệp này, `npm run sync:main -- --push`, `scripts/check.ps1` PASSED, cập nhật mô tả PR (đủ template, bỏ draft). Không merge.
Báo: số sơ đồ, link PR, điểm lệch SRS/DBML.
