# Optimization log — Smart Apartment

Chỉ ghi phát hiện hữu ích tại milestone, không ghi từng tool call. Nhãn: **observation** (đã thấy), **hypothesis** (giả thuyết), **validated** (đã kiểm chứng trước/sau). Không có số liệu token đo được thì không ghi phần trăm tiết kiệm. Đo bằng `get_usage` tại checkpoint.

## 19/10/2026 — TASK-005b (baseline)

| # | Nhãn | Phát hiện | Hậu quả | Khắc phục / bước sau |
|---|---|---|---|---|
| 1 | observation | Đọc nguyên process-catalog (1017 dòng) và gần hết SRS dù handoff dặn chỉ đọc phần cần | Context lớn không cần thiết | Grep heading, đọc theo offset/limit trước |
| 2 | observation | Script sinh `.md` để ở scratchpad; chạy lại ghi đè dòng Trạng thái về DRAFT | Phải sửa tay | Sửa `.md` trực tiếp, không dùng lại generator; nguồn chính là `.puml` |
| 3 | observation | Patch script có `\n` bị chuyển thành xuống dòng, hỏng 3 lần | Vòng sửa lỗi | Viết patch script bằng công cụ Write, tránh heredoc chứa escape |
| 4 | observation | 35 sơ đồ archify dựng xong rồi bị thay bằng PlantUML (chính sách đổi) | Công dựng bỏ đi | Kiểm tra chính sách sơ đồ với người dùng trước khi dựng hàng loạt |
| 5 | hypothesis | Mô tả của `archify`, `diagram-design` (rộng, 45 loại) có thể tự kích hoạt cho sơ đồ Mermaid thường | Vi phạm chính sách PlantUML | Đã đặt gọi thủ công (P1); kiểm lại ở phiên sau xem skill còn tự kích hoạt không |

## Thay đổi cấu hình P1 (19/10/2026)

- Sao lưu `.claude/` và `CLAUDE.md` vào `side-session-notes/.../backup-pre-P1-20261019`.
- `archify`: thêm `disable-model-invocation: true` (hoàn tác: xóa dòng này). `diagram-design` đã được bật lại tự gọi theo yêu cầu người dùng (19/10/2026), dùng cho sơ đồ cần trực quan, đẹp.
- `.claude/settings.json`: `permissions.ask` cho `Read(./research/orginal/**)` (hoàn tác: xóa tệp).
