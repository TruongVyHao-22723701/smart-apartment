# S13 — giao diện báo cáo và nhật ký

## Brief và phạm vi

UI của UF-B10 / UF-T1, FR-AUD-01…05, FR-AUD-07; SC-114, SC-411, SC-413.
Phụ thuộc: API PR #171, #175, #176 đã merge. Không sửa backend, Policy hay dữ liệu
sinh. Không gói mới.
Hướng UI: `docs/design/ui-flows-v0.1.md` §1, §4.3–4.6;
`docs/design/ui-motion-direction-v0.1.md` §8 và `apps/web/src/ui/README.md`.

## Tích hợp

- `ReportsPage` và `AuditLogsPage` dùng `SessionProvider` hiện có, tự chặn trạng thái
  chưa đăng nhập / phải đổi mật khẩu / không có vai phù hợp. Policy ở API quyết định quyền thật.
- `routes.tsx` xuất `opsRoutes` (`/reports`, `/audit-logs`), được `App.tsx` nối sau guard
  session/đổi mật khẩu. `RoleShell.tsx` có menu theo vai đang chọn.

## Hành vi cần nghiệm thu

- Báo cáo: công nợ theo tuổi nợ, phản ánh quá hạn, bảo trì quá hạn, chỉ số bất thường,
  thất thoát nước (đổi sang m³, ô thiếu số hiện “—”, không cộng tỷ lệ).
  Hiển thị đúng `columns`, `rows`, `totals`, ngày nghiệp vụ và chế độ `detail` từ API;
  lọc mã tòa được gửi cùng báo cáo và lần xuất. BQL/KT/TQ/QT có CSV; BQT chỉ tổng hợp;
  kỹ thuật chỉ ticket/bảo trì, cỡ chữ 18 px. Menu chỉ giúp tránh nhầm, không cấp quyền.
- CSV: `POST`, client session/CSRF chung, tải nguyên blob của server (BOM và chống
  công thức do server xử lý), không dựng lại bảng thành CSV, không lưu browser storage.
  Khóa nút khi gửi, chỉ tải sau phản hồi thành công; thu hồi URL blob sau khi kích tải.
- Nhật ký: BQL/QT thấy bản ghi theo phạm vi; BQT chỉ bảng đếm, không trường người/
  đối tượng cụ thể/ngày. Tra cứu thay toàn bộ danh sách và bỏ cursor cũ; tải thêm
  nối trang, không nhân đôi id, giữ cursor và bản ghi đã tải nếu lỗi.
- Bản ghi gốc chỉ đọc, có người/thời điểm/hành động/đối tượng/tòa, trước/sau/lý do
  và các mã liên kết đính chính. Chỉ BQL có nút thêm bản đính chính cho bản gốc.
  Lý do bắt buộc, tối đa 500 ký tự; nội dung đúng tùy chọn, tối đa 1.000 ký tự.
  Khóa thao tác khi gửi, giữ key khi retry cùng payload, chỉ báo thành công sau 201.
  Lỗi mạng báo kết quả chưa rõ; không tự gửi lại. Đóng dialog trả focus về nút mở.
- Bốn trạng thái tải/rỗng/lỗi/dữ liệu; lỗi quyền được hiển thị, mã hỗ trợ nếu có.
  Bảng cuộn có focus; nhãn HTML; dùng token/component UI chung; không thêm animation.

## Kiểm chứng

Lệnh: `npm run test -w apps/web -- src/features/ops`, `npm run typecheck -w apps/web`,
`npm run lint`, `npm run format:check`, `npm run build -w apps/web`,
`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`.
Kết quả thực tế được ghi ở phần Validation của PR; không suy từ test mock ra nghiệm thu API thật.

Đã kiểm Chromium headless với API giả lập, BQL/BQT/kỹ thuật, ở 1280 và 375 px:
`scrollWidth` bằng viewport; select kỹ thuật 18 px. Dialog đính chính giữ vòng Tab,
Escape đóng và trả focus về nút mở. Đã xem ảnh ở hai cỡ. Chưa đo FPS/thiết bị thật.

RTL bao phủ vai trò, trạng thái tải/rỗng/lỗi, response cũ, CSV, cursor/retry,
đính chính và focus. Test wire dùng session client thật với fetch giả lập để kiểm
path/query/CSRF/idempotency/BOM; không thay thế kiểm tích hợp backend và thiết bị thật.

## Checkpoint

- Đã làm: hai trang, client API, route, menu, báo cáo thất thoát nước, test RTL/wire.
- Quyết định: không quyết định mới.
- Mở: kiểm với API thật, iPhone/Android và đo hiệu năng chưa được nghiệm thu. Lượt QR chưa có
  báo cáo trong API. `totals` của API vẫn cộng `loss_pct` (UI ẩn dòng này).
- Tiếp: CI và review PR.
