# Nền giao diện dùng chung — L0A-15

Nhập component từ `src/ui` (barrel `index.ts`); barrel nạp `tokens.css`, gồm
Tailwind và token màu/bán kính. Component dùng React và HTML gốc, không thêm gói.

**Trước khi làm giao diện:** đọc `docs/design/ui-motion-direction-v0.1.md` (hướng thị giác,
motion tokens, §8 checklist chống AI slop và motion). Thư viện `motion` chỉ được thêm khi
brief của slice nêu phiên bản ghim; đến lúc đó dùng token trong tài liệu, không tự chọn
giá trị riêng cho từng màn hình.

## Trang mẫu

Chạy `npm run dev -w apps/web`, mở
`http://127.0.0.1:5173/src/app/ui-sample.html`. Đây là entry riêng của Vite dev,
không có trong menu, không import từ ứng dụng và không nằm trong entry build
production. Trang chỉ dùng dữ liệu tổng hợp và state trong RAM, không gọi API.

- `TextField`, `TextArea`, `SelectField`: nhãn nối với control, hint/lỗi nối qua
  `aria-describedby`; truyền thuộc tính HTML như `required`, `disabled`, `name`.
- `Button`: mặc định `type="button"`; đặt `type="submit"` khi gửi form. Consumer
  phải truyền `disabled` khi đang gửi; không suy ra kết quả giao dịch từ UI.
- `DataRegion`: tải/rỗng/lỗi/có dữ liệu; `DataTable`: caption, tiêu đề cột và vùng
  cuộn ngang có thể focus. Không đưa PII vào caption hoặc mã hỗ trợ.
- `LoadMore`: nhận cursor nguyên dạng từ API; không suy ra số trang/tổng cư dân.
  Consumer giữ cursor khi lỗi, thêm dữ liệu sau khi API thành công, truyền
  `loading` để khóa nút. `null` kết thúc danh sách.
- `Dialog`: HTML dialog modal; Tab/Shift+Tab vòng trong hộp thoại, Escape đóng
  khi không `busy`, trả focus về control mở. Consumer cung cấp nút đóng.
- `ReasonDialog`: trim lý do, chặn rỗng và focus lỗi, khóa khi `pending`, xóa
  lý do khi đóng. Consumer truyền `error` khi thất bại và quyết định đóng sau
  phản hồi thành công; không tự gửi lại yêu cầu ghi. `initialReason` điền sẵn ô
  khi mở (ví dụ lý do hệ thống ở chốt, UI-03); người dùng vẫn sửa được.
- `ImagePicker`: consumer truyền `maxBytes` theo purpose đã duyệt; chọn một
  JPEG/PNG/WebP, xem trước bằng URL blob, giải phóng URL khi thay/bỏ/unmount.
  Không tự tải lên, không chuyển ảnh tới AI. Kiểm MIME/cỡ ở đây chỉ giúp nhập
  liệu; máy chủ vẫn kiểm magic bytes, purpose và quyền. Nút chọn tệp gốc theo
  ngôn ngữ trình duyệt; luôn có nhãn/hướng dẫn tiếng Việt.
- `SuggestField`, `ChipGroup`, `QuantityField` (`suggest.tsx`): giảm gõ tay. `SuggestField` là ô chữ tự do kèm chip giá trị đã dùng
  (`recent(...)` lấy giá trị khác nhau, mới nhất trước) và `datalist`; chạm chip để điền, chạm lại để xóa. `ChipGroup` chọn nhiều
  mục, ghép bằng `joinChoices(chips, ghiChu)`. `QuantityField` là số nguyên có nút −/+ và giá trị nhanh; rỗng = không khai.
  Consumer chỉ truyền gợi ý lấy từ dữ liệu người dùng đã có (yêu cầu cũ, xe đã đăng ký); không ghi hằng số giả làm dữ liệu.
- `Tabs`, `TabPanel` (`Tabs.tsx`): hàng tab theo mẫu ARIA tabs (phím ←/→, Home, End; chỉ tab đang chọn nằm trong thứ tự Tab),
  cố định dưới đỉnh màn hình khi cuộn, cuộn ngang trên điện thoại, mỗi tab cao ≥ 48 px. Consumer giữ id đang chọn (ví dụ
  trong query `?tab=`) và chỉ dựng `TabPanel` của tab đó; truyền `prefix` khác nhau nếu một trang có nhiều hàng tab.
- `formatVnd`: đồng nguyên, locale `vi-VN`; `formatVietnamDate`: múi giờ Việt
  Nam, ngày `dd/mm/yyyy`, giờ 24h nếu cần. Chuỗi thời điểm phải có `Z`/offset;
  ngày thuần nghiệp vụ cần được consumer xử lý riêng, không đổi ngầm thành UTC.

## Bằng chứng

Ảnh trang mẫu thật: [375 px](evidence/sample-375.jpg),
[1280 px](evidence/sample-1280.jpg). Đã kiểm DOM ở hai cỡ: `scrollWidth` bằng
chiều rộng viewport, không tràn trang. Đã thử Enter mở hộp thoại lý do,
Shift+Tab từ textarea về nút cuối, Tab quay lại textarea, Escape đóng và
trả focus về nút mở trên trình duyệt tích hợp Chromium.

Test tái lập: `npm run test -w apps/web`, `npm run typecheck`, `npm run lint`,
`npm run build`, `npm run format:check`, `scripts/check.ps1`. Chưa kiểm máy đọc
màn hình, iPhone thật hoặc toàn bộ luồng nghiệp vụ; đây là nền UI cho lát sau.

## Checkpoint

- Đã xong: component và token, trang dev mẫu, test định dạng/nhãn/lý do/ảnh/
  danh sách, ảnh 375/1280 px và kiểm focus trên trình duyệt.
- Quyết định: không có quyết định mới; theo brief D-089 và queue §3.4.
- Mở: review độc lập; nối tải ảnh/API và màn nghiệp vụ thuộc task tiếp theo.
- Tiếp: reviewer chạy trang mẫu và test, phản hồi trong PR; Codex không merge.
