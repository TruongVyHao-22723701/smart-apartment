# QA e2e DEMO 03/12: phát hiện

Truy vết: success-criteria §3 (DEMO-01, 06, 07, 08), spec `e2e/demo/demo-0N.spec.ts`. Mức "Chặn" = bước demo không làm được
qua giao diện. Dữ liệu tổng hợp (D-022).

| ID | DEMO | Mức độ | Tái hiện | Tệp liên quan | Trạng thái |
|---|---|---|---|---|---|
| QA-01 | 01 | Thấp | `sysadmin` mở "Chỉ số nước": `GET /billing-periods` trả 403, ô kỳ trống và báo lỗi, dù vai này là người "Mở kỳ" (QT-03). Chưa đổi quyền. | `apps/api/src/modules/mtr/period.service.ts`, `apps/web/src/features/meter/MeterPage.tsx` | Chưa sửa (quyền: cần quyết định) |
| QA-02 | 01 | Chặn (bước tùy chọn "BQT duyệt") | `bqt` mở "Thông báo phí": báo không có quyền, ô kỳ và tòa trống, không mở được lô nào dù `GET /fee-batches/{id}` đọc được. Khi bật duyệt BQT, không bấm được "Ban quản trị duyệt". | `apps/web/src/features/fee/FeeBatchPage.tsx`; quyền đọc kỳ/tòa của `BQT_REP` | Chưa sửa (quyền: cần quyết định) |
| QA-03 | 01 | Cao | Vai toàn dự án (`ketoan`) mở "Chỉ số nước": chỉ tải 100/122 đồng hồ và 100 chỉ số mỗi kỳ; không chọn được cuối tòa B, nhãn hiện `#id`. | `apps/web/src/features/meter/MeterPage.tsx` | Đã sửa (đi hết `next_cursor`) |
| QA-04 | 01 | Vừa | Lưu một chỉ số xong, ảnh cũ vẫn hiện như đã chọn; lần lưu tiếp báo "Vui lòng bổ sung ảnh". | `apps/web/src/features/meter/MeterPage.tsx` | Đã sửa (đặt lại ô ảnh) |
| QA-05 | 01 | Vừa | Màn lô phí hiện "Căn {mã số}" (ví dụ "Căn 1") thay cho mã căn. | `apps/web/src/features/fee/FeeBatchPage.tsx` | Đã sửa (mã căn, giữ mã số nếu vai không đọc được) |
| QA-06 | 01 | Thấp | "Thông báo phí của tôi" hiện "Kỳ {mã số}" thay cho tháng. | `apps/web/src/features/fee/ResidentFeePage.tsx` | Chưa sửa (cư dân cần đọc mã kỳ) |
| QA-07 | 01 | Thấp | `bql` (không có quyền ghi chỉ số) thấy đồng hồ dạng `#id` ở danh sách chỉ số và hồ sơ thay đồng hồ cần duyệt. | `MeterPage.tsx`, `GET /meters` | Chưa sửa (quyền đọc) |
| QA-08 | 01, 07 | Thấp | Hồ sơ cư trú: tạo quan hệ phải gõ "Mã cá nhân"; danh sách và hộp duyệt chỉ hiện `#người / #căn`. | `apps/web/src/features/res/ResidencyPage.tsx` | Chưa sửa |
| QA-09 | mọi | Vừa | API thoát hẳn (`Unhandled 'error' event: Connection terminated unexpectedly`) khi kết nối PostgreSQL bị cắt (gặp lúc reset DB khi API đang chạy). Sản xuất: khởi động lại DB làm sập tiến trình API. | `apps/api` (pg client của job/scheduler) | Chưa sửa |
| QA-10 | 01 | Thấp | "Chạy nhắc nợ" có lần chạy quá 10 giây (lần khác khoảng 2 giây); chưa rõ nguyên nhân. | `apps/api/src/modules/pay` (debt reminders) | Chưa sửa (theo dõi) |
| QA-11 | 07 (và mọi DEMO dùng cư dân mới) | Chặn | HC tạo cá nhân + quan hệ, BQL duyệt, QT tạo tài khoản và đặt lại mật khẩu; cư dân đăng nhập thấy "Chưa có vai trò được hỗ trợ": không có menu/màn cư dân (phí, xe, QR). API vẫn cho phép (quyền suy từ cư trú) nhưng `/auth/me` chỉ đọc `role_assignment`; QT không cấp được vai `RESIDENT` (422). Chỉ `cudan` của seed dùng được. Chiều ngược lại cần kiểm: `cudan` hết cư trú vẫn còn dòng vai nên vẫn thấy menu. | `apps/api/src/auth/auth.service.ts` (`me`), `apps/web/src/app/RoleShell.tsx` | Chưa sửa (auth: cần phiên chính, ưu tiên 1) |

## Phạm vi chưa phủ

- DEMO-08 (A2/A3, SC-303, SC-304): chưa viết spec; màn FAQ và cảnh báo bất thường chưa được kiểm.
- Kết quả chạy: demo-01, 06, 07 đạt khi chạy riêng; chạy chung ba spec: đạt. Chạy bằng runner tạm (DB riêng,
  API mới mỗi lần) vì stack nền chết do QA-09.
- DEMO-01: BQT duyệt lô (cấu hình đang tắt; xem QA-02); khai báo cư dân mới không kiểm phần cư dân đó đăng nhập.
- DEMO-07: xe, thẻ (đăng ký), QR của người chuyển đi tạo qua API (QA-11; QR đang có phiên khác sửa); người mới chưa
  đăng nhập (QA-11). Phí xe vào thông báo (SC-115) chưa kiểm.
- DEMO-02…05 không thuộc phiên này.
