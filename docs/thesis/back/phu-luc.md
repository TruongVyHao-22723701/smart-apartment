<!--
Phụ lục (W3, THESIS-01). Mỗi `##` là một phụ lục (script gắn chữ A, B, C…). Bộ sơ đồ chi tiết do script tự thêm sau phụ lục cuối.
Nguồn: AGENTS.md, CLAUDE.md, docs/process/agents-extended.md, docs/reports/legal-appendix-v0.1.md (D-156),
docs/plan/huong-dan-deploy-tu-dau.md, ops/deploy/README.md, package.json.
-->

# Phụ lục

## Phương pháp làm việc có trí tuệ nhân tạo hỗ trợ

### Vai trò và phân quyền quyết định

Dự án do hai sinh viên thực hiện với hai công cụ AI lập trình là Claude Code và Codex. Người dùng (nhóm) giữ mọi quyết định thuộc diện cần duyệt: phạm vi, bảo mật và dữ liệu cá nhân, chi phí, gói phụ thuộc, các thay đổi của nội dung đã duyệt (APPROVED) và việc deploy lên prod. Công cụ AI soạn tài liệu, viết mã và kiểm thử, và chỉ tự quyết các việc rủi ro thấp, có thể hoàn tác.

Quy tắc chung nằm trong tệp `AGENTS.md` mà cả hai công cụ đều đọc, gồm các ràng buộc đang hiệu lực, thứ tự đọc tài liệu và quy ước nhánh, commit, pull request. Quyết định được ghi vào nhật ký quyết định bằng một công cụ riêng, không sửa tay, và mỗi quyết định có mã D-xxx để truy vết. Một quyết định đã duyệt chỉ đổi bằng yêu cầu thay đổi (CR) có bằng chứng, ảnh hưởng và đề xuất.

### Quy trình làm việc

Một phiên điều phối đọc trạng thái dự án và danh sách pull request, rồi giao việc cho tối đa ba phiên viết mã chạy song song (D-129). Mỗi phiên làm một task trên một nhánh và một worktree riêng, viết brief ngắn, mã và kiểm thử, rồi mở pull request. Codex làm theo hàng đợi và brief đã duyệt, không dùng chức năng tham vấn mô hình khác (D-096). Sơ đồ dưới đây thể hiện toàn bộ vòng này, từ giao việc đến deploy.

![Quy trình làm việc có AI trong dự án](../figures/w3/pl-ai-workflow.svg){#fig:quy-trinh-ai}

Mô tả pull request đóng vai trò bản bàn giao. Mẫu pull request có các mục cố định, gồm cả phần «đã thử và bỏ» để phiên sau không lặp lại hướng đã bị loại, và phần «thay đổi ràng buộc». Khi một task trải qua nhiều phiên trước khi có pull request, nhóm giữ cùng các mục đó trong tệp bàn giao ngắn. Ngữ cảnh của mỗi phiên bị giới hạn, nên phiên được bàn giao sang phiên mới khi ngữ cảnh chạm 250 nghìn token.

### Kiểm soát chất lượng và phạm vi tin cậy

Ba lớp kiểm soát được áp dụng. Lớp thứ nhất là CI chạy trên mọi pull request, nhờ vậy kết quả không phụ thuộc vào lời tự báo của phiên viết mã. Lớp thứ hai là review chéo: từ D-137, mô hình Opus review các thay đổi về xác thực, Policy và tiền, còn pull request khác do phiên khác hoặc Codex review. Lớp thứ ba là tài liệu và nhật ký quyết định được kiểm tự động bằng công cụ lint truy vết.

Phương pháp này có ba giới hạn cần nêu. Mã, test và dữ liệu đánh giá phần lớn do cùng họ mô hình tạo ra, nên một sai lầm có hệ thống có thể lọt qua cả ba lớp. Các ràng buộc nghiệp vụ lấy từ khảo sát một phía và tài liệu, không từ vận hành thực tế. Và trách nhiệm về nội dung quyển báo cáo thuộc về hai sinh viên, người đã đọc và chịu trách nhiệm cho từng chương [[TODO: nhóm xác nhận cách ghi nhận đóng góp của công cụ AI theo quy định của Khoa]].

## Văn bản pháp luật liên quan

### Phạm vi và cách đọc

Danh sách dưới đây nêu các văn bản mà một hệ thống quản lý chung cư có thể chạm tới và tính năng liên quan. Đây không phải tư vấn pháp lý và quyển không tuyên bố hệ thống tuân thủ văn bản nào (D-156). Hai văn bản nền về dữ liệu cá nhân là Luật 91/2025/QH15 [@ref:luat91] và Nghị định 356/2025/NĐ-CP [@ref:nd356]. Nhóm mở trang chi tiết của từng văn bản trên cổng văn bản của Chính phủ và Công báo ngày 02/12/2026 để chép số hiệu và ngày, nhưng chưa đọc toàn văn và chưa xác nhận tình trạng hiệu lực trên `vbpl.vn`.

Bảng: Văn bản pháp luật liên quan và tính năng chạm tới {#tab:phap-ly}
| Văn bản | Cơ quan; ngày ban hành | Tính năng liên quan |
|---|---|---|
| Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 | Quốc hội; 26/06/2025 | Dữ liệu cá nhân, thời hạn lưu, nhật ký, AI |
| Nghị định 356/2025/NĐ-CP | Chính phủ; 31/12/2025 | Hướng dẫn Luật Bảo vệ dữ liệu cá nhân |
| Nghị định 330/2026/NĐ-CP | Chính phủ; 19/08/2026 | Xử phạt về an ninh mạng và dữ liệu cá nhân |
| Luật An ninh mạng 116/2025/QH15 | Quốc hội; 10/12/2025 | Bảo vệ hệ thống thông tin |
| Văn bản hợp nhất 79/VBHN-VPQH (Luật Nhà ở) | Văn phòng Quốc hội; 26/03/2026 | Quản lý, vận hành nhà chung cư |
| Thông tư 05/2024/TT-BXD | Bộ Xây dựng; 31/07/2024 | Chi tiết một số điều của Luật Nhà ở |
| Thông tư 32/2025/TT-BXD | Bộ Xây dựng; 10/11/2025 | Sửa đổi Thông tư 05/2024/TT-BXD |
| Thông tư 08/2026/TT-BXD | Bộ Xây dựng; 15/02/2026 | Sửa đổi các thông tư về nhà ở |
| Thông tư 09/2025/TT-BXD | Bộ Xây dựng; 13/06/2025 (nguồn thứ cấp) | Sửa đổi Thông tư 05/2024/TT-BXD |
| Thông tư 145/2025/TT-BTC | Bộ Tài chính; 31/12/2025 | Định giá nước sạch, phí dịch vụ |
| Luật 118/2025/QH15 | Quốc hội; 10/12/2025 | Sửa đổi 10 luật về an ninh, trật tự (cư trú) |
| Thông tư 116/2026/TT-BCA | Bộ Công an; 29/06/2026 | Hướng dẫn Luật Cư trú |
| Nghị định 254/2026/NĐ-CP | Chính phủ; 30/06/2026 | Quản lý thuế, hóa đơn, chứng từ điện tử |

### Những việc chưa kiểm

Nhóm ghi các điểm sau là chưa xác nhận và không suy đoán. Tình trạng hiệu lực của cả 13 văn bản chưa kiểm, vì trang chính thống đã mở không có trường này. Điều 151, 152 của Luật Nhà ở và Điều 29, 30 của Quy chế nhà chung cư được lấy từ nguồn thứ cấp, chưa mở bản chính, và bản hợp nhất hiện hành của Quy chế nhà chung cư chưa xác định được. Luật Cư trú 68/2020/QH14 và Luật Nhà ở 27/2023/QH15 bản gốc chưa tra.

Có hai điểm liên quan trực tiếp đến thiết kế. Thời hạn lưu 12 tháng của nhật ký QR và ảnh đồng hồ là tham số cấu hình do nhóm đặt, chưa dựa trên điều khoản cụ thể. Quyền yêu cầu xóa dữ liệu cá nhân chưa có đường xử lý khi nhật ký thao tác chỉ cho thêm, và nhóm ghi đó là hạn chế. Tiền điện sinh hoạt nằm ngoài phạm vi (D-014), nên không tra văn bản về giá điện.

## Hướng dẫn cài đặt và chạy

### Chạy cục bộ để phát triển

Môi trường phát triển cần Node.js từ 22.22.2 trở lên, Docker để chạy PostgreSQL và Git. Các lệnh dưới đây chạy ở thư mục gốc của kho mã theo thứ tự.

```
git config core.hooksPath .githooks
npm ci
docker compose up -d
npm run env:init
npm run db:migrate
npm run seed
npm run dev --workspace apps/api
npm run dev --workspace apps/web
```

Lệnh `env:init` tạo tệp cấu hình cục bộ với giá trị ngẫu nhiên và không đưa tệp đó vào kho mã. Lệnh `seed` nạp bộ dữ liệu tổng hợp tất định gồm hai tòa và tài khoản cho các vai. Các lệnh kiểm gồm `npm run typecheck`, `npm run lint`, `npm test` và `npm run test:authz`; trong quá trình làm đồ án, nhóm để CI chạy các lệnh này thay vì chạy cục bộ (D-137). [[TODO: nhóm chạy lại chuỗi lệnh trên máy sạch để xác nhận thứ tự và tên script trước khi nộp]]

### Triển khai lên VPS

Việc triển khai dùng một VPS Ubuntu 24.04 với 2 vCPU và 4 GB RAM, một tên miền do nhóm sở hữu và một tài khoản Cloudflare. Các bước chuẩn bị VPS, tường lửa, khóa SSH, Docker, người dùng triển khai và thư mục `/srv/sa` được mô tả từng bước trong tài liệu hướng dẫn đưa hệ thống lên mạng từ lúc mua VPS. Chi tiết kỹ thuật của từng lệnh nằm ở `ops/deploy/README.md`.

Sau khi chuẩn bị xong, việc triển khai chạy bằng workflow `deploy` trên GitHub theo thứ tự `prepare`, `edge`, `seed` (một lần) và `deploy`, như chương 6 đã mô tả, với staging trước và prod sau. Bí mật như khóa SSH và mật khẩu chỉ nằm trong môi trường GitHub Environments hoặc trên VPS, không nằm trong kho mã hay trong cuộc trò chuyện. Mật khẩu của 11 tài khoản seed trực tuyến được tạo một lần khi nạp dữ liệu và người dùng tự cất giữ.
