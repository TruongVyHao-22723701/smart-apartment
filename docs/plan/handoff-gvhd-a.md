# Bàn giao Phiên A (GVHD, 06/12/2026)

Đã làm (nhánh `claude/gvhd-a`): P0-1 QR, P0-7 placeholder + số trực, P0-2 phản ánh (trang chi tiết, bình luận, đánh giá).
Nguồn việc: `docs/plan/handoff-gvhd-0612.md` mục "Phiên A"; ma trận `docs/plan/audit-gvhd-0612.md` §6.

Còn lại:
1. **P0-6 dashboard theo vai trò** ở `apps/web/src/app/RoleShell.tsx` (`Home`): trang dashboard mới cho 9 vai trò, số liệu từ API
   sẵn có (`/reports/tickets`, danh sách phản ánh, công nợ, sự cố...), chỉ gọi API vai đó có grant; BQL có biểu đồ phản ánh theo
   loại/trạng thái, công nợ, cảnh báo. Dùng skill `ui-ux-pro-max` và `dataviz`. Nhân viên vẫn thấy câu "Chọn một chức năng
   trong menu" cho tới khi xong. Kèm sửa: `EmergencyContact` ở trang chủ cư dân phải truyền `buildingId` của căn (số trực seed
   theo tòa nên trang chủ cư dân vẫn hiện "chưa cấu hình").
2. Nối `notifyUser` (sau khi phiên B merge lõi): đổi trạng thái phản ánh (`ticket.service.ts` `pushUpdate`), bình luận mới
   (`addComment`), khách quét QR (module `qr`).
3. P1-4 trang "Đánh giá mô hình" (nếu còn thời gian, đọc `metrics.json` của phiên C).

Chưa kiểm: giao diện trên trình duyệt thật (QR tải/chia sẻ, trang phản ánh) và e2e demo (chỉ chạy trên `main`).
DB riêng đã dùng: `sa_gvhd_a` (cổng 5433), `.env` trong worktree.
