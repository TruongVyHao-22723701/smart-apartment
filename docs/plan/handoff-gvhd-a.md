# Bàn giao Phiên A (GVHD, 06/12/2026)

Đã làm:
- `claude/gvhd-a` (PR #274): P0-1 QR, P0-7 placeholder + số trực, P0-2 phản ánh (chi tiết, bình luận, đánh giá).
- `claude/gvhd-a-dashboard` (nối trên #274): P0-6 trang chủ 9 vai (`apps/web/src/features/dashboard/**`), thêm
  `by_status` vào `GET /reports/tickets`.

Còn lại:
1. Nối `notifyUser` sau khi lõi của phiên B (PR #273, chưa merge lúc dừng) vào `main`: đổi trạng thái phản ánh
   (`modules/tkt/ticket.service.ts` `pushUpdate`), bình luận mới (`addComment`), khách quét QR (module `qr`).
2. P1-4 trang "Đánh giá mô hình" (đọc `metrics.json` của phiên C).
3. Khi #275+ thêm hàng chờ mới (khai báo cư trú của B, báo đã chuyển khoản của C): thêm ô vào `dashboard/data.ts`.

Chưa kiểm: giao diện QR tải/chia sẻ và trang phản ánh trên trình duyệt thật; e2e demo (chỉ chạy trên `main`).
Dashboard đã kiểm bằng cả 9 vai trên DB riêng `sa_gvhd_dash` (cổng 5433).

Thấy thêm (có sẵn, ngoài phạm vi): trang đăng nhập khổ điện thoại, tiêu đề lớn trên ảnh bị tách dấu tiếng Việt
("Kế t nố i").
