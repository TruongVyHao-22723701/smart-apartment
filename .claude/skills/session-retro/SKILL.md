---
name: session-retro
description: "Rút kinh nghiệm cuối mỗi task/session của Smart Apartment: ghi tối đa 3 gạch đầu dòng vào docs/plan/lessons.md (sai lầm, chỗ tốn token/usage, việc đã thử và bỏ), chạy usage ledger cho session này, và chỉ lưu vào memory những điều không suy ra được từ repo. Dùng ngay sau khi xong, bàn giao hoặc dừng một task; không dùng giữa chừng."
license: MIT
metadata:
  version: "0.1"
---

# session-retro

Chạy một lần khi kết thúc task. Ngắn: mục tiêu là bài học tái sử dụng, không phải nhật ký.

1. **Số liệu session** (chỉ đọc): `python scripts/usage_ledger.py --session <8 ký tự đầu id>` — số call, ngữ cảnh đầu/TB/tối đa,
   cache-read, lỗi tool theo loại. Nếu bàn giao hoặc xong PR, thêm `--append docs/plan/usage-ledger.md`.
2. **Soát nhanh** (không đọc lại transcript): lỗi tool lặp? chỗ nào đọc/chạy lại cùng thứ? log nào làm phình ngữ cảnh?
   việc nào đã thử rồi bỏ? PR bị trả lại vì gì?
3. **Ghi bài học** vào `docs/plan/lessons.md` (một dòng mỗi ý, định dạng `[tag] điều xảy ra → cách làm đúng`; tag:
   `lỗi` · `token` · `quy-trình` · `bỏ`). Tối đa 3 dòng mới/task. Trùng ý cũ thì sửa dòng cũ; tệp ≤ 40 dòng, xóa dòng
   đã lỗi thời hoặc đã thành luật trong AGENTS/orchestration (không giữ hai nơi).
4. **Memory** (`MEMORY.md` index): chỉ khi người dùng đã chỉnh cách làm hoặc có sự kiện không suy ra từ code/git. Trước khi
   tạo, tìm memory đã có để cập nhật thay vì tạo trùng.
5. Không ghi: chi tiết triển khai (đã nằm trong code/PR), bí mật, dữ liệu cá nhân, số tiền quy đổi như thể là quota Pro.
   Quy đổi API ≠ quota Claude Pro (quota tính theo cửa sổ 5 giờ và tuần).
