# Biên bản kiểm thử trên bản online (05/12/2026)

Người thực hiện: Claude (Playwright điều khiển Chromium, script ngoài repo). Không sửa mã ứng dụng. Dữ liệu tổng hợp (D-022, D-116).
Lỗi đã biết không báo lại: [qa-findings-0312.md](../plan/qa-findings-0312.md) QA-01…QA-44.

## 1. Môi trường và cách chạy

- Staging `https://staging.sa-chungcu.site`, prod `https://app.sa-chungcu.site`, cả hai chạy image `sha-ec2e4fa1114d` (`main` `ec2e4fa`),
  `PAYMENT_PROVIDER=mock`. Đo lúc 11:40–12:25, máy kiểm ở Việt Nam, đi qua Cloudflare.
- Có đăng nhập: **chỉ staging**. Prod: kiểm khói không đăng nhập.
- Tài khoản: 11 tài khoản seed online. Tệp mật khẩu seed staging trên VPS đã bị xóa sau khi seed (đúng `ops/deploy/README.md` §7) và
  không ai giữ bản sao, nên người dùng đồng ý đặt lại mật khẩu cho 11 tài khoản staging (băm argon2id trong container `api`, ghi vào
  tệp cục bộ của người dùng ngoài repo). Prod không bị đụng. Không có mật khẩu nào trong biên bản, commit hay log.
- Cách chạy:
  1. bò qua mọi mục menu của 10 vai (cư dân và bảo vệ ở khổ iPhone 13, các vai khác 1280×800);
  2. chạy lại spec `e2e/demo/demo-0N.spec.ts` trên staging (bản sao ngoài repo, chỉ đổi phần đăng nhập sang mật khẩu riêng từng tài khoản);
  3. hai biến thể an toàn cho online: DEMO-01 trên tòa B kỳ `2026-10`, DEMO-09 chuyển thiếu tiền để giữ khoản 20.000 đ của `A-0101`;
  4. gọi API chéo vai.
- Chưa làm: camera và điện thoại thật, Safari/iOS, webhook SePay (sandbox/Live), nhiều người dùng cùng lúc, đo hiệu năng dưới tải.

## 2. Kết quả

| Luồng | Vai | Kết quả | Bằng chứng, ghi chú |
|---|---|---|---|
| Kiểm khói staging + prod (không đăng nhập) | — | Đạt | `/api/v1/ready` 200 (≈ 0,8 s) cả hai; HSTS, CSP, `X-Frame-Options: DENY`, `nosniff`, Referrer/Permissions-Policy; `http://` → 301; `/manifest.webmanifest`, `/sw.js` 200; `/api/v1/auth/me` 401; `/api/v1/openapi.json` 404 |
| Đăng nhập và mở mọi mục menu | 10 vai | Đạt có lưu ý | Đăng nhập 2,3–5 s; mỗi màn 0,7–2,6 s; không có 5xx, lỗi JS hay tràn ngang ở 390 px. Lưu ý QA-45, QA-46, QA-47, QA-48 |
| Đổi mật khẩu bắt buộc lần đầu | `doimatkhau` | Đạt | Vào thẳng «Đặt mật khẩu mới»; API nghiệp vụ trả 403 khi chưa đổi; đổi xong 200, đăng nhập lại bằng mật khẩu mới được |
| Kịch bản DEMO-01 bản online (tòa B, kỳ 2026-10) | Kỹ thuật B, Kế toán, BQL, BQT, Thủ quỹ | Đạt có lưu ý | Ghi chỉ số có ảnh (kỳ 2026-11); dự thảo, trình, kiểm, duyệt, phát hành 59 phiếu trong 7,7 s; BQT xem lô; Thủ quỹ ghi thu 100.000 đ (biên nhận BN-2026-000002, căn A-0104); nhắc nợ, báo cáo, CSV, nhật ký. Không có tiền nước vì seed thiếu chỉ số (QA-49). Spec gốc không chạy được (cần kỳ m-3) |
| Kịch bản DEMO-02 phản ánh, AI A1, Kill Switch, báo khẩn, sự cố | Cư dân, CSKH, Kỹ thuật A, BQL, Quản trị HT | Đạt | Spec gốc, 56 s. Kill Switch đã bật lại (`/ai/status`: `kill_switch=false`) |
| Kịch bản DEMO-03 bảo trì định kỳ, quét QR thiết bị, sai người bị chặn | Kỹ thuật A/B, BQL | Đạt có lưu ý | Spec gốc, 28 s. Bước đọc dòng `authz.denied` trong DB bị bỏ (không có quyền DB trên online) |
| Kịch bản DEMO-04 QR khách, chuyển đồ, chốt bảo vệ, thu hồi | Cư dân, Bảo vệ A, CSKH, BQL | Đạt | Spec gốc, 45 s |
| Kịch bản DEMO-05 đặt tiện ích, trùng chỗ, hạn mức, đóng bảo trì | Cư dân, CSKH, Quản trị HT | Đạt (có tác dụng phụ) | Spec gốc, 66 s. Spec tự phát hành lô tòa A kỳ 2026-10 (xem §4) |
| Kịch bản DEMO-06 thay thế phiếu, điều chỉnh do người khác duyệt | Kế toán, BQL | Đạt | Spec gốc, 29 s |
| Kịch bản DEMO-07 kết thúc cư trú, người mới | CSKH, BQL, Quản trị HT | Đạt | Spec gốc, 29 s |
| Kịch bản DEMO-08 A2 hỏi đáp có nguồn, từ chối ngoài tài liệu và dữ liệu căn khác | Cư dân, BQL | Đạt | Spec gốc phần A2, 16 s. A3 không chạy: seed online không có lịch sử chỉ số (QA-49) |
| Kịch bản DEMO-09 bản online: QR VietQR giả lập | Cư dân (390 px), Quản trị HT, Kế toán | Đạt | Mã `SA…` 20.000 đ, hình QR, «Tôi đã chuyển»; giả lập 1.000 đ → ngoại lệ `UNDERPAID` ở «Ngoại lệ chuyển khoản QR»; nợ A-0101 vẫn 20.000 đ. Chưa thử trả đủ (để giữ căn demo Live) |
| Phân quyền chéo qua API | Cư dân, Bảo vệ, Thủ quỹ, Kế toán, Quản trị HT | Đạt | 38 lệnh gọi sai vai đều 403/404 (thủ quỹ gọi lập dự thảo với body rỗng nhận 400 vì kiểm dữ liệu trước quyền): cư dân gọi tài khoản, nhật ký, thu tiền, tạo kỳ, Kill Switch, giả lập ngân hàng, phiếu/ticket căn khác; bảo vệ gọi phí, ticket; kế toán gọi Kill Switch, giả lập; Quản trị HT gọi thu tiền, công nợ, ticket |
| PWA | — | Đạt | Staging và prod: service worker `activated`, scope `/`, manifest và icon 192/512 trả 200, `theme-color` có; trang đăng nhập tải xong 3,1 s (staging) và 4,6 s (prod, lần đầu) ở khổ Pixel 7; JS 197 KB nén |
| Thời gian phản hồi | — | Đạt | API trong các lần gọi 100–420 ms; không có request API nào quá 2 s trong lúc bò menu |

Đếm: 15 luồng, 9 Đạt, 6 Đạt có lưu ý, 0 Lỗi. Mức Chặn: 0. Lỗi mã mức Cao: 0. Một mục Cao về chuẩn bị dữ liệu (QA-49).

## 3. Phát hiện mới

Chi tiết trong [qa-findings-0312.md](../plan/qa-findings-0312.md).

| Mã phát hiện | Mức | Tóm tắt và cách tái hiện |
|---|---|---|
| Lỗi QA-45 | Vừa | Trang chủ mọi vai nhân viên hiện câu giữ chỗ «…sẽ được bổ sung trong các lát tiếp theo.» (`RoleShell.tsx`). Thấy ngay khi đăng nhập trước GVHD |
| Lỗi QA-46 | Thấp | «Lịch sử của tôi» trong menu nhân viên: `GET /me/history` 403, trang báo không có lịch sử cư trú, không có khung trang |
| Lỗi QA-47 | Thấp | Thủ quỹ: `/buildings`, `/units` 403 ở 4 màn tiền; «Tòa mã 1», chỉ liệt kê căn còn nợ, biên nhận ghi «Khoản mã 4» |
| Lỗi QA-48 | Thấp | Quản trị HT: «Cấu hình tiện ích» phải gõ «Mã tòa»; danh sách tài khoản hiện `#1` |
| Lỗi QA-49 | Cao (chuẩn bị demo) | Seed online không có chỉ số nước: lô phí chỉ có phí quản lý, A3 không có dữ liệu. Prod giống staging lúc đầu |

## 4. Dữ liệu staging đã bị thay đổi (tổng hợp)

Lô #1 (tòa A, 2026-10, 59 phiếu, do spec DEMO-05 gọi `ensureIssued`) và lô #2 (tòa B, 2026-10, 59 phiếu) đã phát hành, chỉ số kỳ
2026-10 đã khóa, có thêm kỳ 2026-11 và 2026-12; thêm ticket, sự cố, tiện ích, tài liệu hỏi đáp, QR, cư trú (A-0201 đổi người, A-0905 có
cư dân mới), một biên nhận A-0104, thay thế/điều chỉnh A-0102/A-0103, mã thanh toán `SA…` của A-0101 đang chờ và một ngoại lệ
`UNDERPAID`. **Căn `A-0101` vẫn chỉ có phiếu 20.000 đ của kỳ 2026-10** (đã kiểm `GET /fee-notices?unit_id=1`). Mật khẩu 11 tài khoản
seed staging đã khác bản seed gốc. Prod không bị đụng.

## 5. Bẫy khi diễn tối 05/12 (bổ sung bẫy ở demo-walkthrough-0212 §4)

- Diễn trên prod: dữ liệu như staging lúc đầu, kỳ 2026-10 chưa có chỉ số. Muốn diễn tiền nước thì Kỹ thuật nhập vài chỉ số trước;
  nếu không, nói rõ phiếu chỉ có phí quản lý (QA-49). Không mở A3.
- Đừng lập lô tòa A kỳ 2026-10 trên prod trước phần Live: lô bỏ qua A-0101 (đã có phiếu), nhưng tránh rủi ro thì làm tòa B.
- Đăng nhập sẵn từng vai trước giờ: giới hạn 20 lần/5 phút theo IP (D-109). Lúc thử, loạt đăng nhập liên tục đã chạm giới hạn.
- Trang chủ nhân viên có câu giữ chỗ (QA-45): mở thẳng màn nghiệp vụ từ menu.

## Checkpoint

Đã làm: kiểm khói 2 môi trường, 10 vai × mọi mục menu, DEMO-02…08 (A2) trên staging, hai biến thể DEMO-01 và DEMO-09, phân quyền chéo, PWA.
Không có lỗi Chặn/Cao do mã nên không mở PR sửa. Còn mở: QA-45 (sửa một dòng nếu người dùng muốn trước giờ đóng băng mã), QA-49 (chuẩn
bị dữ liệu prod), thiết bị thật, SePay sandbox.
