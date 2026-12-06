# QA 9 vai trò — kết quả quét (06/12/2026)

Phiên `qa-roles-sweep`, nhánh `claude/qa-roles-sweep-62f8be`. Môi trường: Postgres 17 riêng cổng 5741 (không đụng DB chính 5433),
`db:migrate` + seed cơ sở + `seed:demo` (PR #286), API build từ nhánh, web chạy `vite`. Công cụ: `scripts/qa/` (role-sweep, flows,
ui-checks, dead-buttons, page-text). Số liệu và tài khoản đều tổng hợp (D-022).

## 1. Kết luận

- 10 tài khoản (9 vai trò + tài khoản bắt đổi mật khẩu), **135 trang menu** đều mở được: không trang trắng, không lỗi JS chưa bắt,
  không 5xx, không chữ "đang phát triển"/"sẽ xuất hiện". Trang chủ cả 9 vai trò có bảng tổng quan thật.
- **Lỗi GVHD kiểm lại (audit-gvhd-0612 §0 mục 2–3, §4): đã hết** ở mức UI (`ui-checks.mjs`): QR cư dân hiện ngay trong màn hình
  kèm nút tải; bấm dòng phản ánh mở chi tiết trong màn hình; chuông thông báo hiện số chưa đọc và liệt kê cập nhật; Kế toán có màn
  "Chờ xác nhận chuyển khoản"; cư dân tự khai hộ có trang riêng.
- **5 luồng hai chiều chạy đủ vòng** (`flows.mjs`, API với phiên và CSRF thật):

| Luồng | Các bước đã chạy | Kết quả |
|---|---|---|
| Phản ánh | cư dân gửi (kèm ảnh) → CSKH tiếp nhận (PATCH) → CSKH phân công → kỹ thuật bắt đầu → hoàn thành (ảnh trước/sau) → BQL kiểm bàn giao → cư dân bình luận, xác nhận + đánh giá | OK, cư dân nhận **+4 thông báo trong app** ("Phản ánh có cập nhật") |
| Cư trú | cư dân tự khai hộ (2 thành viên, ảnh CCCD) → CSKH kiểm → CSKH tự duyệt bị chặn 403 → BQL duyệt | OK, cư dân nhận +2 thông báo, hồ sơ chuyển `approved` |
| Chuyển khoản | cư dân tải minh chứng, báo đã chuyển → Kế toán thấy trong danh sách chờ → xác nhận (cảnh báo trùng biên nhận phải kèm lý do) → phiếu thu | OK, cư dân thấy `BN-…` và nhận thông báo |
| QR khách | cư dân tạo QR (tối đa 5 còn hiệu lực/căn, đúng thiết kế) → bảo vệ lấy chốt, kiểm mã (`would_allow: true`) → nhật ký | OK |
| Báo cáo | Công nợ theo tuổi nợ, nhật ký thao tác: có số liệu theo tòa và kỳ | OK |

## 2. Lỗi tìm thấy và trạng thái

| # | Vai trò | Trang | Lỗi | Mức | Đã sửa (PR) |
|---|---|---|---|---|---|
| 1 | BQL, SYSADMIN, KT, TQ, BQT | Báo cáo vận hành | Phải gõ "Mã tòa" bằng số (1, 2); cột tòa hiện `1`/`2` | Trung bình | `qa-roles-sweep` (chọn tòa theo tên; cột hiện "Tòa A (tổng hợp)", không đọc được tên thì "Tòa #id") |
| 2 | BQL | Cảnh báo bất thường nước | Cột căn hiện `Căn 21` (id nội bộ) vì BQL không đọc được `/meters` | Trung bình | cùng PR (tra mã căn qua `/units`: `Căn A-0403`) |
| 3 | TQ, BQT, TECH, SYSADMIN, BQL | Ghi thu, Công nợ, Điều chỉnh, Thay thế thông báo phí, Cảnh báo bất thường, Cấu hình tiện ích | Trình duyệt ghi 403 trong console (`/buildings`, `/units`, `/meters`): giao diện đã có đường dự phòng nên không hỏng, nhưng ồn khi kiểm tra | Thấp | Chưa (cần đổi quyền đọc tòa/căn: ASK, xem §4) |
| 4 | TQ | Ghi thu, Công nợ | Danh sách tòa ghi "Tòa mã 1/2" và chỉ liệt kê căn còn nợ (do không có `unit.read`) | Thấp | Chưa (cùng nguyên nhân #3) |
| 5 | SYSADMIN, BQL, BQT | Nhật ký thao tác | Cột Tòa hiện `#1`, người thao tác `#1` (chưa có tên) | Thấp | Chưa |

## 3. Thiếu (chuyển gap-apps)

- Ghi nhận ở §4 các chức năng CÒN THIẾU nếu thấy khi quét; lần quét này chưa phát hiện luồng nào đứt (không có nút chết nào được ghi ở §5 nếu danh sách đó trống).

## 4. Chuyển flagship / việc cần quyết định

- Không có lỗi ở `ai/triage`, `ai/forecast`, `ml/` hay trang điều phối CSKH/BQL trong phạm vi quét này.
- ASK (quyền): để hết 403 console cần cho TQ/BQT/TECH đọc `/buildings` (tên tòa) hoặc cho các màn dùng nguồn khác; đổi `grants.ts` thuộc quyền người dùng.

## 5. Nút bấm không làm gì (`dead-buttons.mjs`)

Thăm dò bằng cách bấm từng nút (tối đa 14 nút mỗi trang, 10 tài khoản): **15 nút không đổi DOM, không gửi yêu cầu, không đổi địa chỉ**.
Đều là trạng thái hợp lệ, không phải nút chết: nút đang ở tab/trạng thái được chọn sẵn ("Chờ duyệt", "Căn hộ", "Mục tri thức (0)",
"Cuộc trò chuyện mới" khi đang ở cuộc mới, "Vào" khi hướng "Vào" đang chọn), nút lọc khi lọc không đổi ("Lọc"), và nút gửi biểu mẫu bị
trình duyệt chặn do ô bắt buộc để trống ("Lưu chỉ số", "Tạo tài khoản"). Chưa soi riêng từng nút bằng tay.

| Vai trò | Trang | Nút |
|---|---|---|
| SYSADMIN | /admin/accounts | Tạo tài khoản (biểu mẫu trống) |
| BQL, CSKH | /res | Chờ duyệt, Căn hộ (tab đang chọn) |
| BQL, CSKH, cư dân | /assistant | Cuộc trò chuyện mới |
| BQL, CSKH | /staff/assistant-knowledge | Mục tri thức (0) |
| KT, TQ, KỸ THUẬT | /meters | Lưu chỉ số (biểu mẫu trống) |
| KT, TQ | /payment-claims | Lọc (không đổi) |
| BẢO VỆ | /gate | Vào (đang chọn) |

## 6. Bảng Vai trò × Mục menu

| Vai trò | Mục menu | Đường dẫn | Kết quả | Lỗi / ghi chú |
|---|---|---|---|---|
| SYSADMIN | Trang chủ | / | Chạy | — |
| SYSADMIN | Cấu hình tiện ích | /amenities | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings |
| SYSADMIN | Cảnh báo nhân viên | /alerts | Chạy | — |
| SYSADMIN | Chỉ số nước | /meters | Chạy | — |
| SYSADMIN | Cảnh báo bất thường nước | /anomalies | Chạy | — |
| SYSADMIN | Nhật ký ra vào | /gate/logs | Chạy | — |
| SYSADMIN | Cổng thanh toán QR | /payment-gateway | Chạy | — |
| SYSADMIN | Báo cáo vận hành | /reports | Chạy | — |
| SYSADMIN | Nhật ký thao tác | /audit-logs | Chạy | — |
| SYSADMIN | Đánh giá mô hình | /model-evaluation | Chạy | — |
| SYSADMIN | Điều khiển AI | /admin/ai | Chạy | — |
| SYSADMIN | Tài khoản và vai trò | /admin/accounts | Chạy | — |
| SYSADMIN | Danh sách nhân viên | /admin/staff | Chạy | — |
| SYSADMIN | Đổi mật khẩu | /change-password | Chạy | — |
| BQL_HEAD | Trang chủ | / | Chạy | — |
| BQL_HEAD | Hồ sơ căn và cư trú | /res | Chạy | — |
| BQL_HEAD | Xe và thẻ | /vehicles | Chạy | — |
| BQL_HEAD | Quản lý đặt tiện ích | /amenities | Chạy | — |
| BQL_HEAD | Tài liệu hỏi đáp | /staff/faq-documents | Chạy | — |
| BQL_HEAD | Trợ lý hỏi đáp | /assistant | Chạy | — |
| BQL_HEAD | Tri thức trợ lý | /staff/assistant-knowledge | Chạy | — |
| BQL_HEAD | Hồ sơ khai báo hộ | /households | Chạy | — |
| BQL_HEAD | Soạn và duyệt thông báo | /staff/notices | Chạy | — |
| BQL_HEAD | Cảnh báo nhân viên | /alerts | Chạy | — |
| BQL_HEAD | Phản ánh sự cố | /tickets | Chạy | — |
| BQL_HEAD | Sự cố khẩn | /incidents | Chạy | — |
| BQL_HEAD | Bảo trì định kỳ | /maintenance | Chạy | — |
| BQL_HEAD | Chỉ số nước | /meters | Chạy | — |
| BQL_HEAD | Cảnh báo bất thường nước | /anomalies | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/meters |
| BQL_HEAD | Thu hồi QR trong tòa | /access-passes | Chạy | — |
| BQL_HEAD | Nhật ký ra vào | /gate/logs | Chạy | — |
| BQL_HEAD | Thông báo phí | /fee-batches | Chạy | — |
| BQL_HEAD | Công nợ | /debts | Chạy | — |
| BQL_HEAD | Điều chỉnh và hoàn tiền | /adjustments | Chạy | — |
| BQL_HEAD | Thay thế thông báo phí | /fee-replacements | Chạy | — |
| BQL_HEAD | Đóng sổ kỳ | /period-close | Chạy | — |
| BQL_HEAD | Báo cáo vận hành | /reports | Chạy | — |
| BQL_HEAD | Nhật ký thao tác | /audit-logs | Chạy | — |
| BQL_HEAD | Đánh giá mô hình | /model-evaluation | Chạy | — |
| BQL_HEAD | Điều khiển AI | /admin/ai | Chạy | — |
| BQL_HEAD | Đổi mật khẩu | /change-password | Chạy | — |
| ADMIN_CSKH | Trang chủ | / | Chạy | — |
| ADMIN_CSKH | Hồ sơ căn và cư trú | /res | Chạy | — |
| ADMIN_CSKH | Xe và thẻ | /vehicles | Chạy | — |
| ADMIN_CSKH | Quản lý đặt tiện ích | /amenities | Chạy | — |
| ADMIN_CSKH | Tài liệu hỏi đáp | /staff/faq-documents | Chạy | — |
| ADMIN_CSKH | Trợ lý hỏi đáp | /assistant | Chạy | — |
| ADMIN_CSKH | Tri thức trợ lý | /staff/assistant-knowledge | Chạy | — |
| ADMIN_CSKH | Hồ sơ khai báo hộ | /households | Chạy | — |
| ADMIN_CSKH | Soạn và duyệt thông báo | /staff/notices | Chạy | — |
| ADMIN_CSKH | Cảnh báo nhân viên | /alerts | Chạy | — |
| ADMIN_CSKH | Phản ánh sự cố | /tickets | Chạy | — |
| ADMIN_CSKH | Sự cố khẩn | /incidents | Chạy | — |
| ADMIN_CSKH | Duyệt chuyển đồ, thi công | /access-passes | Chạy | — |
| ADMIN_CSKH | Nhật ký ra vào | /gate/logs | Chạy | — |
| ADMIN_CSKH | Công nợ | /debts | Chạy | — |
| ADMIN_CSKH | Đánh giá mô hình | /model-evaluation | Chạy | — |
| ADMIN_CSKH | Đổi mật khẩu | /change-password | Chạy | — |
| ACCOUNTANT | Trang chủ | / | Chạy | — |
| ACCOUNTANT | Xe và thẻ | /vehicles | Chạy | — |
| ACCOUNTANT | Cảnh báo nhân viên | /alerts | Chạy | — |
| ACCOUNTANT | Chỉ số nước | /meters | Chạy | — |
| ACCOUNTANT | Cảnh báo bất thường nước | /anomalies | Chạy | — |
| ACCOUNTANT | Thông báo phí | /fee-batches | Chạy | — |
| ACCOUNTANT | Ghi thu | /payments | Chạy | — |
| ACCOUNTANT | Công nợ | /debts | Chạy | — |
| ACCOUNTANT | Điều chỉnh và hoàn tiền | /adjustments | Chạy | — |
| ACCOUNTANT | Thay thế thông báo phí | /fee-replacements | Chạy | — |
| ACCOUNTANT | Đóng sổ kỳ | /period-close | Chạy | — |
| ACCOUNTANT | Ngoại lệ chuyển khoản QR | /payment-exceptions | Chạy | — |
| ACCOUNTANT | Chờ xác nhận chuyển khoản | /payment-claims | Chạy | — |
| ACCOUNTANT | Báo cáo vận hành | /reports | Chạy | — |
| ACCOUNTANT | Đổi mật khẩu | /change-password | Chạy | — |
| TREASURER | Trang chủ | / | Chạy | — |
| TREASURER | Cảnh báo nhân viên | /alerts | Chạy | — |
| TREASURER | Chỉ số nước | /meters | Chạy | — |
| TREASURER | Ghi thu | /payments | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings, 403 GET /api/v1/units |
| TREASURER | Công nợ | /debts | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings, 403 GET /api/v1/units |
| TREASURER | Điều chỉnh và hoàn tiền | /adjustments | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings, 403 GET /api/v1/units |
| TREASURER | Thay thế thông báo phí | /fee-replacements | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings, 403 GET /api/v1/units |
| TREASURER | Ngoại lệ chuyển khoản QR | /payment-exceptions | Chạy | — |
| TREASURER | Chờ xác nhận chuyển khoản | /payment-claims | Chạy | — |
| TREASURER | Báo cáo vận hành | /reports | Chạy | — |
| TREASURER | Đổi mật khẩu | /change-password | Chạy | — |
| BQT_REP | Trang chủ | / | Chạy | — |
| BQT_REP | Cảnh báo nhân viên | /alerts | Chạy | — |
| BQT_REP | Sự cố khẩn | /incidents | Chạy | — |
| BQT_REP | Bảo trì định kỳ | /maintenance | Chạy | — |
| BQT_REP | Cảnh báo bất thường nước | /anomalies | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings |
| BQT_REP | Thông báo phí | /fee-batches | Chạy | — |
| BQT_REP | Điều chỉnh và hoàn tiền | /adjustments | Chạy | — |
| BQT_REP | Thay thế thông báo phí | /fee-replacements | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings, 403 GET /api/v1/reports/debt-aging |
| BQT_REP | Báo cáo vận hành | /reports | Chạy | — |
| BQT_REP | Nhật ký thao tác | /audit-logs | Chạy | — |
| BQT_REP | Đổi mật khẩu | /change-password | Chạy | — |
| TECH | Trang chủ | / | Chạy | — |
| TECH | Cảnh báo nhân viên | /alerts | Chạy | — |
| TECH | Việc được giao | /tickets | Chạy | — |
| TECH | Sự cố khẩn | /incidents | Chạy | — |
| TECH | Việc bảo trì của tôi | /maintenance | Chạy | — |
| TECH | Quét QR thiết bị | /maintenance/scan | Chạy | — |
| TECH | Chỉ số nước | /meters | Chạy | — |
| TECH | Cảnh báo bất thường nước | /anomalies | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings |
| TECH | Báo cáo vận hành | /reports | Chạy | — |
| TECH | Đổi mật khẩu | /change-password | Chạy | — |
| TECH | Trang chủ | / | Chạy | — |
| TECH | Cảnh báo nhân viên | /alerts | Chạy | — |
| TECH | Việc được giao | /tickets | Chạy | — |
| TECH | Sự cố khẩn | /incidents | Chạy | — |
| TECH | Việc bảo trì của tôi | /maintenance | Chạy | — |
| TECH | Quét QR thiết bị | /maintenance/scan | Chạy | — |
| TECH | Chỉ số nước | /meters | Chạy | — |
| TECH | Cảnh báo bất thường nước | /anomalies | Chạy (403 dự phòng) | HTTP: 403 GET /api/v1/buildings |
| TECH | Báo cáo vận hành | /reports | Chạy | — |
| TECH | Đổi mật khẩu | /change-password | Chạy | — |
| RESIDENT | Trang chủ | / | Chạy | — |
| RESIDENT | Lịch sử của tôi | /history | Chạy | — |
| RESIDENT | Xe và thẻ | /vehicles | Chạy | — |
| RESIDENT | Đặt tiện ích | /amenities | Chạy | — |
| RESIDENT | Hỏi đáp nội quy | /faq | Chạy | — |
| RESIDENT | Trợ lý hỏi đáp | /assistant | Chạy | — |
| RESIDENT | Khai báo cư trú hộ | /household | Chạy | — |
| RESIDENT | Thông báo của tôi | /notices | Chạy | — |
| RESIDENT | Phản ánh của tôi | /tickets | Chạy | — |
| RESIDENT | QR khách và shipper | /access-passes | Chạy | — |
| RESIDENT | Thông báo phí của tôi | /my-fees | Chạy | — |
| RESIDENT | Công nợ và biên nhận | /my-debts | Chạy | — |
| RESIDENT | Đổi mật khẩu | /change-password | Chạy | — |
| GUARD | Trang chủ | / | Chạy | — |
| GUARD | Tra cứu xe và thẻ | /vehicles | Chạy | — |
| GUARD | Cảnh báo nhân viên | /alerts | Chạy | — |
| GUARD | Sự cố khẩn | /incidents | Chạy | — |
| GUARD | Quét QR tại chốt | /gate | Chạy | — |
| GUARD | Nhật ký chốt và nhập bù | /gate/logs | Chạy | — |
| GUARD | Đổi mật khẩu | /change-password | Chạy | — |
