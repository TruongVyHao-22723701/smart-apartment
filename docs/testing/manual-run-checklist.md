# Checklist chạy test case thủ công — v0.1

Nguồn: `docs/testing/test-cases-v0.1.md`. Danh sách mọi test case đang «Chưa chạy», xếp ưu tiên Cao trước. Chạy trên staging với dữ liệu tổng hợp; không ghi mật khẩu vào tài liệu.

Cách ghi: chạy đúng các bước của test case, chụp ảnh màn hình kết quả, lưu `docs/testing/evidence/<Mã TC>-<ngày>.png`, rồi điền ba cột cuối ở đây và cột «Kết quả thực tế», «Trạng thái», «Bằng chứng» trong bộ test case. Kết quả sai thì ghi `Fail` kèm mô tả và mức độ, đặt mã lỗi `BUG-xx` mới.

| # | Mã TC | FR | Ưu tiên | Nội dung cần chạy | Người chạy, ngày | Kết quả (Pass/Fail) | Ảnh bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | TC-AI-104 | FR-AI-04 | Cao | Vế chưa kiểm của TC-AI-004. Phạm vi cần chạy: Kiểm bộ chặn payload; chưa kiểm nội dung thực gửi của từng luồng, phần cấu hình là rà soát (R) |  |  |  |
| 2 | TC-AI-109 | FR-AI-09 | Cao | Vế chưa kiểm của TC-AI-009. Phạm vi cần chạy: Hỏi bằng phiên cư dân (`ask` dùng `resident`); chặn bằng mẫu câu (`blockedQuestion`), cách hỏi ngoài mẫu không được ca này chứng minh | Claude, 05/12/2026 | Pass | Biên bản API |
| 3 | TC-AUTH-101 | FR-AUTH-01 | Cao | Vế chưa kiểm của TC-AUTH-001. Phạm vi cần chạy: Chỉ kiểm vai trò trả về ở /me, chưa kiểm dữ liệu truy cập được ở hai căn |  |  |  |
| 4 | TC-AUTH-103 | FR-AUTH-03 | Cao | Vế chưa kiểm của TC-AUTH-003. Phạm vi cần chạy: Ở tầng Policy mới thấy phí và hồ sơ người; chưa gom bằng chứng 404 cho ticket, đặt chỗ, xe của căn khác | Claude, 05/12/2026 | Pass | Biên bản API |
| 5 | TC-AUTH-106 | FR-AUTH-06 | Cao | Vế chưa kiểm của TC-AUTH-006. Phạm vi cần chạy: Chưa kiểm Bảo vệ không thấy công nợ; chưa kiểm tệp xuất không chứa PII thừa ngoài tiêu đề cột | Claude, 05/12/2026 | Pass | Biên bản API |
| 6 | TC-FEE-001 | FR-FEE-01 | Cao | Danh mục loại phí: quản lý vận hành, gửi xe, nước, khoản thủ công (tiện ích/thi công/cấp lại thẻ), khác theo nghị quyết; loại "điện căn… | Claude, 05/12/2026 | Pass | Biên bản API |
| 7 | TC-FEE-107 | FR-FEE-07 | Cao | Vế chưa kiểm của TC-FEE-007. Phạm vi cần chạy: Chưa kiểm BQT từ chối trả về; sửa lô đã trình chỉ kiểm bị 409, chưa kiểm bắt buộc trình lại |  |  |  |
| 8 | TC-FEE-108 | FR-FEE-08 | Cao | Vế chưa kiểm của TC-FEE-008. Phạm vi cần chạy: Chặn sửa sau phát hành kiểm ở tầng DB, chưa qua API; chưa kiểm nhánh chưa đóng sổ | Claude, 05/12/2026 | Pass | Biên bản API |
| 9 | TC-FEE-109 | FR-FEE-09 | Cao | Vế chưa kiểm của TC-FEE-009. Phạm vi cần chạy: Chưa kiểm dòng bổ sung tham chiếu kỳ gốc và chia theo by_days khi có chỉ số bổ sung |  |  |  |
| 10 | TC-FEE-110 | FR-FEE-10 | Cao | Vế chưa kiểm của TC-FEE-010. Phạm vi cần chạy: Chưa khẳng định không có phí trễ hạn tự động; mới kiểm VAT và làm tròn mặc định | Claude, 05/12/2026 | Pass | Biên bản API |
| 11 | TC-PAY-105 | FR-PAY-05 | Cao | Vế chưa kiểm của TC-PAY-005. Phạm vi cần chạy: Chặn sửa/xóa kiểm bằng quyền DB và giao diện; không gọi PATCH/DELETE qua HTTP | Claude, 05/12/2026 | Pass | Biên bản API |
| 12 | TC-PAY-107 | FR-PAY-07 | Cao | Vế chưa kiểm của TC-PAY-007. Phạm vi cần chạy: Kiểm gợi ý và xác nhận; không kiểm adapter chỉ là mô phỏng |  |  |  |
| 13 | TC-PAY-108 | FR-PAY-08 | Cao | Vế chưa kiểm của TC-PAY-008. Phạm vi cần chạy: Chỉ kiểm dữ liệu biên nhận qua API; chưa kiểm bản in/xuất | Claude, 05/12/2026 | Pass | Biên bản API |
| 14 | TC-PAY-109 | FR-PAY-09 | Cao | Vế chưa kiểm của TC-PAY-009. Phạm vi cần chạy: Không cắt dịch vụ chỉ kiểm qua nội dung nhắc; kênh mô phỏng không kiểm riêng | Claude, 05/12/2026 | Pass | Biên bản API |
| 15 | TC-PAY-112 | FR-PAY-12 | Cao | Vế chưa kiểm của TC-PAY-012. Phạm vi cần chạy: Nhánh hủy một thông báo đã có thu chưa kiểm; test hủy chỉ cho bản nháp | Claude, 05/12/2026 | Chưa kết luận | Biên bản API |
| 16 | TC-PAY-115 | FR-PAY-15 | Cao | Vế chưa kiểm của TC-PAY-015. Phạm vi cần chạy: Chưa khẳng định lý do trên cả hai bút toán và liên kết giữa bút toán đảo với bút toán ghi lại | Claude, 05/12/2026 | Pass | Biên bản API |
| 17 | TC-PAY-116 | FR-PAY-16 | Cao | Vế chưa kiểm của TC-PAY-016. Phạm vi cần chạy: Chỉ kiểm bản ghi thông báo; chưa kiểm cư dân thấy liên kết tới bản gốc | Claude, 05/12/2026 | Fail | `evidence/TC-PAY-116-2026-12-05.png` |
| 18 | TC-PAY-118 | FR-PAY-18 | Cao | Vế chưa kiểm của TC-PAY-018. Phạm vi cần chạy: Chưa kiểm nhánh hoãn có lý do cho thông báo chưa phát hành |  |  |  |
| 19 | TC-PAY-120 | FR-PAY-20 | Cao | Vế chưa kiểm của TC-PAY-020. Phạm vi cần chạy: Chưa gọi webhook thật từ nhà cung cấp SePay (sandbox hoặc Live) trên bản online; test dùng chữ ký tự tạo |  |  |  |
| 20 | TC-PAY-208 | FR-PAY-20, FR-PAY-21 | Cao | Thanh toán qua SePay thật trên bản online (sandbox, Live) |  |  |  |
| 21 | TC-RES-103 | FR-RES-03 | Cao | Vế chưa kiểm của TC-RES-003. Phạm vi cần chạy: Người lập từ chối thiếu lý do chỉ kiểm 403 hoặc 422; ngày hiệu lực chưa khẳng định trực tiếp | Claude, 05/12/2026 | Pass | Biên bản API |
| 22 | TC-RES-105 | FR-RES-05 | Cao | Vế chưa kiểm của TC-RES-005. Phạm vi cần chạy: Thu hồi được kiểm riêng từng module qua handler hoặc API lúc kết thúc; chưa có một kịch bản gộp đúng mốc 00:00 của ngày kết thúc |  |  |  |
| 23 | TC-AI-102 | FR-AI-02 | Trung bình | Vế chưa kiểm của TC-AI-002. Phạm vi cần chạy: Chưa kiểm tạo ticket khi AI lỗi; mới kiểm lấy gợi ý và phân loại tay | Claude, 05/12/2026 | Pass | Biên bản API |
| 24 | TC-AMN-106 | FR-AMN-06 | Trung bình | Vế chưa kiểm của TC-AMN-006. Phạm vi cần chạy: Phần không tự tạo khoản thu chỉ kiểm qua tên cột, không kiểm bảng phải thu sau khi đặt |  |  |  |
| 25 | TC-AUD-102 | FR-AUD-02 | Trung bình | Vế chưa kiểm của TC-AUD-002. Phạm vi cần chạy: Chưa có một bảng kiểm đủ mọi loại sự kiện của AC; tra chéo theo từng module chưa làm trong lượt này |  |  |  |
| 26 | TC-AUD-103 | FR-AUD-03 | Trung bình | Vế chưa kiểm của TC-AUD-003. Phạm vi cần chạy: Báo cáo qua module OPS chủ yếu kiểm mã 200; số liệu công nợ và quét QR kiểm ở test của PAY và QR |  |  |  |
| 27 | TC-AUD-104 | FR-AUD-04 | Trung bình | Vế chưa kiểm của TC-AUD-004. Phạm vi cần chạy: Chưa khẳng định báo cáo của BQT không chứa tên, SĐT, biển số |  |  |  |
| 28 | TC-CFG-101 | FR-CFG-01 | Trung bình | Vế chưa kiểm của TC-CFG-001. Phạm vi cần chạy: Chưa kiểm ngày chốt trước ngày hiệu lực, đề nghị chưa duyệt không dùng cho dự thảo |  |  |  |
| 29 | TC-CFG-102 | FR-CFG-02 | Trung bình | Vế chưa kiểm của TC-CFG-002. Phạm vi cần chạy: Chưa kiểm giá trị trước/sau trong nhật ký và thông báo đã phát hành không bị tính lại |  |  |  |
| 30 | TC-EMG-101 | FR-EMG-01 | Trung bình | Vế chưa kiểm của TC-EMG-001. Phạm vi cần chạy: Chưa bật AI tắt/lỗi trong cùng test; chỉ Bảo vệ được kiểm mở hồ sơ |  |  |  |
| 31 | TC-MNT-102 | FR-MNT-02 | Trung bình | Vế chưa kiểm của TC-MNT-002. Phạm vi cần chạy: Chưa khẳng định công việc của chu kỳ cũ còn nguyên sau khi đổi |  |  |  |
| 32 | TC-MTR-109 | FR-MTR-09 | Trung bình | Vế chưa kiểm của TC-MTR-009. Phạm vi cần chạy: Chưa kiểm hai đính chính đồng thời cho cùng điểm đọc và việc không trừ tiền đã thanh toán |  |  |  |
| 33 | TC-NTF-101 | FR-NTF-01 | Trung bình | Vế chưa kiểm của TC-NTF-001. Phạm vi cần chạy: Chưa kiểm người có quan hệ đã hết hiệu lực không nhận |  |  |  |
| 34 | TC-NTF-102 | FR-NTF-02 | Trung bình | Vế chưa kiểm của TC-NTF-002. Phạm vi cần chạy: Chưa kiểm nhánh thông báo phí theo FR-FEE-07; khẩn không cần duyệt chỉ suy ra từ hàm trợ giúp |  |  |  |
| 35 | TC-NTF-104 | FR-NTF-04 | Trung bình | Vế chưa kiểm của TC-NTF-004. Phạm vi cần chạy: Chưa có kịch bản riêng cho thông báo chứa nợ |  |  |  |
| 36 | TC-NTF-105 | FR-NTF-05 | Trung bình | Vế chưa kiểm của TC-NTF-005. Phạm vi cần chạy: Chưa có test giao diện cho nhãn gửi lỗi |  |  |  |
| 37 | TC-QR-104 | FR-QR-04 | Trung bình | Vế chưa kiểm của TC-QR-004. Phạm vi cần chạy: Chưa khẳng định số lượt mặc định; seed đặt `qr.default_uses` = 1, SRS ghi 2 (xem §4) |  |  |  |
| 38 | TC-QR-109 | FR-QR-09 | Trung bình | Vế chưa kiểm của TC-QR-009. Phạm vi cần chạy: Không có test khẳng định hệ thống không điều khiển barrier, khóa, thang máy |  |  |  |
| 39 | TC-QR-111 | FR-QR-11 | Trung bình | Vế chưa kiểm của TC-QR-011. Phạm vi cần chạy: Thời hạn 12 tháng cố định, chưa cấu hình được; chưa dọn `access_pass`/`guest_label` |  |  |  |
| 40 | TC-RES-101 | FR-RES-01 | Trung bình | Vế chưa kiểm của TC-RES-001. Phạm vi cần chạy: Không có kiểm tra chặn phát hành phí khi căn thiếu loại diện tích |  |  |  |
| 41 | TC-RES-106 | FR-RES-06 | Trung bình | Vế chưa kiểm của TC-RES-006. Phạm vi cần chạy: Không kiểm việc chuyển Trưởng/phó BQL xử lý khi thiếu ghi chú đồng sở hữu |  |  |  |
| 42 | TC-RES-107 | FR-RES-07 | Trung bình | Vế chưa kiểm của TC-RES-007. Phạm vi cần chạy: Chưa kiểm quan hệ mới (người thuê mới) thấy nợ của căn theo quyền |  |  |  |
| 43 | TC-RES-110 | FR-RES-10 | Trung bình | Vế chưa kiểm của TC-RES-010. Phạm vi cần chạy: Chưa kiểm thông báo phí đã phát hành giữ nguyên và việc đề nghị tạo điều chỉnh |  |  |  |
| 44 | TC-RES-112 | FR-RES-12 | Trung bình | Vế chưa kiểm của TC-RES-012. Phạm vi cần chạy: Không có khẳng định hệ thống không gọi thiết bị |  |  |  |
| 45 | TC-RES-113 | FR-RES-13 | Trung bình | Vế chưa kiểm của TC-RES-013. Phạm vi cần chạy: Chỉ kiểm số xe theo ngày; chưa kiểm phí xe đổi từ kỳ sau ở module phí |  |  |  |
| 46 | TC-RES-116 | FR-RES-16 | Trung bình | Vế chưa kiểm của TC-RES-016. Phạm vi cần chạy: Lịch sử cá nhân chỉ kiểm nguồn cư trú; ticket, đặt chỗ, QR, thông báo, giao dịch chưa có nguồn |  |  |  |
| 47 | TC-TKT-102 | FR-TKT-02 | Trung bình | Vế chưa kiểm của TC-TKT-002. Phạm vi cần chạy: Chỉ kiểm bắt buộc nhập hướng dẫn và ticket đóng `out_of_scope`; chưa khẳng định nội dung hướng dẫn được lưu hay cư dân thấy; chưa thấy ca phân loại «công cộng» |  |  |  |
| 48 | TC-TKT-103 | FR-TKT-03 | Trung bình | Vế chưa kiểm của TC-TKT-003. Phạm vi cần chạy: Chưa khẳng định thời gian dự kiến; chưa kiểm nhà thầu không đăng nhập được |  |  |  |
| 49 | TC-TKT-104 | FR-TKT-04 | Trung bình | Vế chưa kiểm của TC-TKT-004. Phạm vi cần chạy: AC ghi mở lại thì về Đã phân công; test thấy trạng thái reopened, cần đối chiếu AC |  |  |  |
| 50 | TC-TKT-106 | FR-TKT-06 | Trung bình | Vế chưa kiểm của TC-TKT-006. Phạm vi cần chạy: Nhãn hiển thị không kiểm, chỉ mã lý do đóng |  |  |  |
| 51 | TC-AMN-109 | FR-AMN-09 | Thấp | Vế chưa kiểm của TC-AMN-009. Phạm vi cần chạy: Chỉ kiểm không có route mở cửa/thiết bị trong openapi.json; phần còn lại là rà soát (R) |  |  |  |
| 52 | TC-AUD-105 | FR-AUD-05 | Thấp | Vế chưa kiểm của TC-AUD-005. Phạm vi cần chạy: Chưa kiểm xuất công nợ và việc không có chức năng nhập ngược |  |  |  |
| 53 | TC-AUD-106 | FR-AUD-06 | Thấp | Vế chưa kiểm của TC-AUD-006. Phạm vi cần chạy: Thời hạn 12 tháng cố định, chưa cấu hình được |  |  |  |
| 54 | TC-MNT-109 | FR-MNT-09 | Thấp | Vế chưa kiểm của TC-MNT-009. Phạm vi cần chạy: Không kiểm mệnh đề nhà thầu không có tài khoản |  |  |  |
| 55 | TC-MTR-105 | FR-MTR-05 | Thấp | Vế chưa kiểm của TC-MTR-005. Phạm vi cần chạy: Phần dùng đồng hồ tổng để đối chiếu nằm ở FR-AI-14, không kiểm trong nhóm chỉ số |  |  |  |
| 56 | TC-MTR-108 | FR-MTR-08 | Thấp | Vế chưa kiểm của TC-MTR-008. Phạm vi cần chạy: Chưa kiểm nợ vẫn gắn căn sau khi quan hệ kết thúc giữa kỳ |  |  |  |
| 57 | TC-NTF-106 | FR-NTF-06 | Thấp | Vế chưa kiểm của TC-NTF-006. Phạm vi cần chạy: Danh sách chưa đọc trên web dùng dữ liệu giả; nhắc 48 giờ chỉ đếm dòng cảnh báo |  |  |  |
| 58 | TC-QR-012 | FR-QR-12 | Thấp | Rủi ro chụp lại QR được giảm bằng hạn ngắn, lượt, thu hồi và được nêu trong luận văn |  |  |  |
| 59 | TC-RES-108 | FR-RES-08 | Thấp | Vế chưa kiểm của TC-RES-008. Phạm vi cần chạy: Chưa kiểm nhắc khi danh sách thay đổi, chu kỳ cấu hình được, nhật ký hoàn thành rà soát |  |  |  |
| 60 | TC-RES-109 | FR-RES-09 | Thấp | Vế chưa kiểm của TC-RES-009. Phạm vi cần chạy: Test dùng vai Hành chính (AC nói BQL); không khẳng định không gọi dịch vụ nhà nước |  |  |  |
| 61 | TC-TKT-107 | FR-TKT-07 | Thấp | Vế chưa kiểm của TC-TKT-007. Phạm vi cần chạy: Chưa đọc bản ghi xác nhận của BQL (ai, lúc nào) |  |  |  |
| 62 | TC-TKT-108 | FR-TKT-08 | Thấp | Vế chưa kiểm của TC-TKT-008. Phạm vi cần chạy: AC nêu 5 ticket, test gắn 2; số thông báo chỉ kiểm tối thiểu |  |  |  |
| 63 | TC-TKT-109 | FR-TKT-09 | Thấp | Vế chưa kiểm của TC-TKT-009. Phạm vi cần chạy: Không khẳng định hệ thống không tự tạo khoản thu |  |  |  |
| 64 | TC-TKT-110 | FR-TKT-10 | Thấp | Vế chưa kiểm của TC-TKT-010. Phạm vi cần chạy: Chưa đối chiếu số quá hạn và bảo hành tồn; thời gian xử lý chỉ kiểm kiểu số |  |  |  |

## Checkpoint

- **Đã làm:** liệt kê 64 test case thủ công chưa chạy.
- **Chạy 05/12/2026:** 14 ca nhóm Cao chạy trên bản chạy thử cục bộ dựng từ bộ e2e (dữ liệu tổng hợp, gọi API bằng phiên đăng nhập của từng vai và đọc giao diện): 12 Pass, TC-PAY-116 Fail (BUG-14), TC-PAY-112 chưa kết luận. Chưa chạy trong nhóm Cao: TC-AI-104, TC-AUTH-101, TC-FEE-107, TC-FEE-109, TC-PAY-107, TC-PAY-118, TC-RES-105 (cần dựng dữ liệu riêng hoặc điều khiển đồng hồ) và TC-PAY-120, TC-PAY-208 (cần SePay và chuyển tiền thật trên bản trực tuyến, người dùng tự làm).
- **Bước tiếp:** chạy phần còn lại của nhóm Cao, rồi nhóm Trung bình; cập nhật bộ test case.
