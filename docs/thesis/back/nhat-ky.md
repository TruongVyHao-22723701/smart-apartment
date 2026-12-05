<!--
Nhật ký làm việc (W3, THESIS-01). Nguồn: git log, gh pr list (ngày hợp nhất, UTC), docs/plan/state-history.md.
Mẫu yêu cầu bảng 15 tuần. Kho mã chỉ có từ 19/10/2026 (tuần 9), nên tuần 1–8 là [[TODO]].
Số PR = số pull request hợp nhất trong tuần theo gh pr list (tổng 253 đến 05/12, gồm cả hai PR tài liệu quyển).
-->

# Nhật ký làm việc

Bảng dưới đây ghi công việc theo 15 tuần, tuần cuối kết thúc ngày 06/12/2026. Kho mã chỉ có commit đầu tiên từ ngày 19/10/2026, nên nội dung các tuần 1 đến 8 không thể dựng lại từ lịch sử kho và nhóm cần bổ sung. Từ tuần 9, mỗi dòng lấy từ nhật ký tiến độ của dự án và số pull request hợp nhất lấy từ GitHub. Hai tuần 13 và 14 (16/11 đến 29/11) không có commit hay pull request nào trong kho.

Bảng: Nhật ký làm việc 15 tuần {#tab:nhat-ky}
| Tuần | Thời gian | Công việc | Kết quả |
|---|---|---|---|
| 1 đến 8 | 24/08 đến 18/10 | [[TODO: nhóm bổ sung công việc các tuần này (khảo sát, phân tích yêu cầu, SRS, mô hình), vì kho mã chưa tồn tại]] | [[TODO]] |
| 9 | 19/10 đến 25/10 | Khởi tạo kho mã với tài liệu phân tích nghiệp vụ và quyết định kiến trúc Gate 2; thêm quy tắc cho tác tử, mẫu pull request và quy trình review chéo | 4 pull request hợp nhất |
| 10 | 26/10 đến 01/11 | Duyệt thiết kế Gate 3 và kế hoạch triển khai Gate 4 (30/10); hiện thực và đóng lát nền L0A (31/10); chốt RPO 24 giờ, RTO 4 giờ; bắt đầu L0B và S01 | 84 pull request hợp nhất |
| 11 | 02/11 đến 08/11 | Chốt khung triển khai trực tuyến (D-116) và cắt S20 (D-117) ngày 05/11; hiện thực S01 đến S07 và S09 đến S12; sao lưu và khôi phục (L0B-4) | 47 pull request hợp nhất |
| 12 | 09/11 đến 15/11 | Điều chỉnh, đảo và đóng sổ (S08); báo cáo và nhật ký (S13-1, S13-2); QR ra vào (S14); AI Gateway, Kill Switch và A3 (S16, S18); rà soát ASVS đợt 1; chính sách gói phụ thuộc (D-133) và Web Push (D-135) | 40 pull request hợp nhất |
| 13 | 16/11 đến 22/11 | Không có commit trong kho. [[TODO: nhóm ghi lại công việc trong tuần này nếu có, ví dụ làm ngoài kho mã]] | 0 |
| 14 | 23/11 đến 29/11 | Không có commit trong kho. [[TODO: nhóm ghi lại công việc trong tuần này nếu có]] | 0 |
| 15 | 30/11 đến 06/12 | Đợt nước rút từ 01/12 (D-137): S15, S19 (OCR), A1 gợi ý, giao diện FE-UI-01, thanh toán VietQR (PAY-01), sửa lỗi QA, sơ đồ chi tiết, diễn tập khôi phục; deploy staging và prod ngày 05/12, kiểm thử online 15 luồng; lập kế hoạch và công cụ xuất quyển báo cáo | 78 pull request hợp nhất |

Khoảng trống hai tuần giữa tháng 11 cần được nhóm giải thích với người hướng dẫn, và kho mã không có nguồn để làm việc đó.
