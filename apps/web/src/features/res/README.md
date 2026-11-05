# Cư trú — S01-4

Theo brief `docs/handoff/codex/slice-02-s01.md` mục T08-S01-4, D-108;
phạm vi API lịch sử và đăng ký tối thiểu được người dùng xác nhận trong chat ngày 05/11/2026.

- `/res`: HC quản lý căn, cá nhân, tạo quan hệ chờ duyệt, kết thúc và ghi tạm trú;
  BQL duyệt/từ chối. Không có xóa hoặc rà soát định kỳ của S04.
- Trang chủ cư dân: chọn căn tường minh, không tự chọn căn đầu; Thêm → Lịch sử.
  Không còn căn hiệu lực thì chỉ còn lịch sử chỉ đọc. Không giả số dư, phí hay ticket.
- `/history`: `GET /me/history` dùng `history.read_own` có sẵn. API lọc cá nhân
  từ phiên, trạng thái active/ended, kiểm Policy từng bản ghi. Chỉ trả mã căn,
  loại quan hệ và khoảng ngày; không PII, ghi chú nhân viên hoặc dữ liệu cư dân mới.
  Ngày theo `Clock`, `valid_to` bao gồm cả ngày đó; job chưa chạy vẫn hết quyền lúc 00:00 hôm sau.
- `HistorySource`: nguồn cư trú đầu tiên; lát chủ đăng ký nguồn bổ sung qua
  `HistoryModule.register`. Mỗi nguồn lọc người trước phân trang và chịu trách nhiệm
  xác minh liên kết trực tiếp, ngày bản ghi, retention. Q7: chưa áp trần thời gian cho nguồn cư trú.
- Ghi dữ liệu chỉ báo thành công khi máy chủ trả lời. Lỗi mạng/5xx hiển thị CHƯA RÕ,
  khóa gửi lại trong hộp thoại; đóng và đối chiếu danh sách trước thao tác tiếp.
  POST mang khóa idempotency giữ theo nội dung trong RAM; không có browser storage.

## Nghiệm thu thủ công

Chỉ dùng seed tổng hợp. HC tạo cá nhân → chọn căn → tạo quan hệ Chờ duyệt;
đăng nhập BQL khác người lập → duyệt/từ chối có lý do. HC ghi tạm trú, kết thúc
với ngày/lý do hồi tố. Cư dân chỉ thấy quan hệ của mình, chọn căn tường minh;
còn căn khác thì vẫn dùng bình thường; hết tất cả thì chỉ còn lịch sử.
Không dùng luồng này để xác nhận thu hồi QR/xe/đặt chỗ của các lát sau.

UI dùng component/token chung, không thêm motion hoặc gói. Danh sách có tải/rỗng/lỗi/dữ liệu,
cuộn ngang trong bảng; dialog có Escape, vòng Tab và trả focus từ nền UI. Kiểm
hiệu năng Android, máy đọc màn hình và DEMO-07 của người dùng: **NOT RUN**.

## Checkpoint

- Đã làm: API lịch sử nguồn cư trú, HC-01…05, BL-13, RS-02/23, route/menu, test API/web/E2E.
- Quyết định: không thêm; không thay Policy, permission matrix, gói hay migration.
- Còn mở: review độc lập, DEMO-07/thiết bị thật; nguồn tài chính/ticket/QR do lát chủ bổ sung.
- Tiếp: xem kết quả chạy thực tế và PR; Codex không merge, không đóng slice thay người dùng.
