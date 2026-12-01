# Nước rút cuối 01/12 → 04/12/2026 (D-137)

Bảo vệ ≈ 05/12. Không cắt FR; bớt khâu kiểm theo D-137. Coordinator = session điều phối; mỗi việc dưới là một session
Sonnet (high cho mã nghiệp vụ, medium cho sửa nhỏ), worktree riêng, tối đa 4 session chạy cùng lúc.

## Quy tắc tốc độ (D-137)
- Không chạy bộ test cục bộ (máy chậm, ổ C đầy). Chỉ chạy đúng tệp vừa sửa nếu cần; push và đọc CI `checks` (~6 phút).
- opus-architect chỉ review auth/Policy và tiền (PAY/FEE). PR khác: session tự `code-review` medium.
- Merge: CI xanh + không High mở; Medium ngoài bảo mật/PII/tiền → follow-up. e2e chỉ chạy trên `main`.
- Session xong thì báo cáo ≤ 400 ký tự mở đầu bằng link PR; coordinator merge ngay, giao việc kế tiếp.

## Lịch
| Ngày | Việc | Ghi chú |
|---|---|---|
| 01/12 | Đóng PR tồn: #179 (sửa 1 test mtr), #181, #180 → `claude/s17-faq-v2`, S14-3 (mở PR), #177 + nối `opsRoutes`/menu | 4 session đang chạy lại |
| 01–02/12 | S14-4 (nhập bù, báo cáo lượt QR), S15-1 (QR thiết bị MNT), S13-3 (nghiệm thu báo cáo) | sau S14-3 merge |
| 01–03/12 | Đợt FE theo DEMO-01…08: (a) ghi thu/công nợ/đóng sổ/hoàn tiền; (b) tiện ích/chốt bảo vệ/hỏi đáp/bất thường/báo cáo; (c) danh sách nhân viên/căn, nhà thầu, chọn tòa bảo trì, thông báo cư dân | 3 session song song, mỗi session một thư mục `features/*` |
| 02–03/12 | Web Push tối thiểu (D-135); S19 OCR (cần bộ ảnh có giấy phép — hỏi người dùng trước khi tải) | làm sau cùng trong mã, rủi ro cao nhất |
| 02/12 | Triển khai: DEP-02/03 nếu đã có VPS/tên miền; nếu chưa, demo LAN (Compose profile `demo`) | người dùng cấp VPS/secret |
| 03/12 | QA: `@playwright/test` mỗi DEMO một spec, chạy trên `main`; sửa lỗi chặn demo | 1 session QA + sửa nhanh |
| 03–04/12 | RC 04/12: sao lưu + diễn tập khôi phục một lần; tài liệu (phụ lục pháp lý, bảng FR → test, quyển báo cáo) | đóng băng mã tối 03/12 |

## Rủi ro (thẳng thắn)
- Khối lượng còn lại lớn so với 4 ngày; nếu trễ, thứ tự giữ chất lượng: DEMO-01…08 chạy được > triển khai online > Web Push > OCR.
- Bỏ test cục bộ và opus review rộng làm tăng khả năng lỗi lọt; bù bằng QA trên `main` ngày 03/12.
- Chờ người dùng: VPS + tên miền + Cloudflare + secret; thiết bị thật (PoC-6); bộ ảnh S19; xác nhận RV-03 (#180) và UI-07.
