# Bàn giao DIAG-A (05/12/2026)

## Trạng thái
- **Xong:** UC-01…19 (activity + sequence, vài hình activity tách đôi) và `bp-01/02/03/15`: 46 tệp `.puml`, 46 SVG, 46 PNG;
  tài liệu `docs/models/detail/g1-g2.md` (danh sách hình, truy vết, "Lệch SRS" L-01…L-17). Kiểu chung `docs/models/puml/detail/_style.iuml`.
- Nhánh `claude/diag-a-g1-g2-f0542f` đã push; lúc push không chậm commit nào so với `origin/main`. `check.ps1` PASSED ở commit cuối của sơ đồ.
- **Chưa xong:** chỉ còn mở PR `docs(diagrams): detailed diagrams for UC-01..19` (không merge, coordinator merge).
- `npm run sync:main` merge được `origin/main` nhưng dừng ở `db:reset` (`db/tools/db-env.mjs:10`: worktree không có môi trường DB).
  PR chỉ có tài liệu; khi `main` đổi thì `git merge origin/main` rồi `scripts/check.ps1`, hoặc chạy `sync:main` ở nơi có DB.

## Bước tiếp
1. Mở PR theo `.github/pull_request_template.md`, dùng nội dung dưới đây.
2. `mcp__ccd_pr__get_status` / `bind_pr`, đọc CI. Không merge.

## Nội dung PR (chép vào template)
- **What and why:** bộ sơ đồ chi tiết G1–G2 theo `docs/plan/plan-diagrams-full.md` (DIAG-01, PR #246), vẽ theo code trên `main`; D-037, D-038.
- **Tried and dropped:** `elseif` của PlantUML (ra lục giác, không đúng UML) → `if` nối tiếp; time event cần `\n\n` sau nhãn để chữ không đè ký hiệu.
- **Constraint delta:** none.
- **Validation:** render PlantUML 1.2026.9 / JRE 17 (ngoài repo, không dùng server công cộng) PASS; `trace_lint.py docs` 0 ERROR (8 WARN) PASS;
  `scripts/check.ps1` PASS; test code N/A. Soát ảnh bằng mắt chỉ một phần (không phải cả 46 hình).
- **Next / open:** L-14 (bên dưới); `state-history.md` / STATE chưa ghi (tránh xung đột giữa 3 PR DIAG, coordinator ghi một lần);
  `_style.iuml` có thể trùng đường dẫn với PR DIAG-B/C: giữ một bản (bản đã vào `main` trước).

## Điểm "Lệch SRS" đáng chú ý (đủ danh sách trong g1-g2.md)
- L-14 (quy tắc tiền, cần người dùng quyết): cấu hình thiếu chỉ số = "hold" thì lô vẫn `issued`, thông báo bị giữ không có đường phát hành.
  Mặc định `issue_rest` (`fee/issue.job.ts:113`) không dính. Đã đối chiếu code (`issue.job.ts:192,283`, `batch.service.ts:438`,
  `replacement.service.ts:582`), chưa viết kiểm thử.
- L-12: Thủ quỹ có quyền lập/trình lô phí nhưng web chỉ hiện nút cho Kế toán.
- Cư dân không tự ngừng xe; yêu cầu thẻ chỉ ghi audit; rà soát cư trú (FR-RES-08) có API nhưng web không có nút.
- Không có API tạo dự án/tòa (FR-RES-01); kết thúc cư trú hồi tố không tự đề nghị điều chỉnh phí (FR-RES-10).

## Công cụ (nếu cần render lại)
PlantUML MIT 1.2026.9 + JRE 17 tải vào scratchpad ngoài repo; `-Xmx768m`, `-charset UTF-8`, SVG và PNG (`-Sdpi=170`).
Dữ kiện đã tra: `diag-a-facts.md` trong thư mục ghi chú chung của nhóm session.
