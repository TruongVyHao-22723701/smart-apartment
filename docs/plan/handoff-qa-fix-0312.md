# Bàn giao: sửa phát hiện QA (PR nhánh `claude/fix-qa-seed-moves`)

Bàn giao vì ngữ cảnh ≥ 250k (D-119). `session-retro` chưa chạy.

## Trạng thái
- Đã commit + push: seed tiện ích/FAQ (QA-30/31), cột Căn/Cổng/Nội dung (QA-24, `gate_name`), cột trạng thái QA.
- Đã merge `origin/main` (có #195) bằng `sync:main --no-db`. PR đã mở.
- Đã tự review medium: 1 nit không chặn (`useUnitCodes` bỏ hết khi một lần đọc lỗi).

## Còn lại
1. Đọc CI `checks` của PR (`gh pr checks`), sửa nếu đỏ. Không tự merge: coordinator merge.
2. Nếu `main` đổi: `npm run sync:main -- --push --no-db`.
3. Chạy `session-retro`, xóa tệp bàn giao này trong cùng lần push cuối.

## Câu hỏi mở (ASK, chưa được trả lời, không tự làm)
- QA-12: có cho CSKH thấy họ tên Kỹ thuật của tòa qua `GET /tickets/{id}/assignees` (quyền `ticket.assign` sẵn có)?
  Mã liên quan: `features/tkt/TicketDetail.tsx` (AssignPanel), `modules/tkt/ticket.service.ts` (~dòng 500),
  `auth/staff-directory.ts` (hiện chỉ trả id). Sửa `auth` thì cần opus-architect review (D-137).
- QA-19: có đổi seed `doimatkhau` để không còn là Kỹ thuật tòa A?

## Lưu ý
- Phiên giao việc: `local_589a4641-5c58-4b08-bea9-3f53fbaa816a`; báo cáo cuối ≤ 400 ký tự, mở đầu bằng link PR.
- Heredoc dài trong Bash tool hay lỗi nháy: ghi script bằng Write.
