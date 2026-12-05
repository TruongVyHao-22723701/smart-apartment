# Bàn giao: sửa sau nhận xét GVHD (06/12/2026, D-171)

Nguồn: `docs/plan/audit-gvhd-0612.md` (§3 AUDIT, §6 ma trận = hợp đồng nghiệm thu, §7.2–7.4 hướng AI, §8 kế hoạch, §9 mặc định
đã duyệt). Hạn: tối 07/12. CI `checks` là cổng (D-137); trước khi báo PR sẵn sàng chạy `npm run sync:main -- --push` (D-138);
migration mới đặt tên theo giờ UTC thật; chỉ THÊM bảng/cột, không sửa/xóa dữ liệu cũ (D-171). Mỗi mục: chạy E2E bằng mọi vai trò
liên quan (DB riêng, không `db:reset` DB chính của người dùng) và ghi kết quả vào mô tả PR theo dạng `ROLE_TEST.md`
(Vai trò | Chức năng | Bước | Mong đợi | Thực tế | Pass/Fail). Commit nhỏ theo chức năng. Không có nút chết, không trang "đang phát triển";
danh sách có chi tiết, lọc, phân trang; form có validate và thông báo thành công/lỗi. Chặn quyền ở backend (`grants.ts` + service)
và frontend (menu, route).

Cách chạy DB riêng: xem `docs/plan/audit-gvhd-0612.md` §2 (trỏ các `*_DATABASE_URL` sang database mới rồi `npm run db:reset`).

## Phiên A — giao diện cư dân, phản ánh, dashboard (nhánh `claude/gvhd-a`)
Sở hữu: `apps/web/src/features/qr/**`, `features/tkt/**`, `apps/api/src/modules/tkt/**`, `app/RoleShell.tsx`, trang dashboard mới,
`features/res/HistoryPage.tsx` (chỉ dòng chữ placeholder).
1. P0-1 QR: cuộn + focus tới "QR vừa tạo", nút Tải PNG/Chia sẻ, nói rõ mã chỉ hiện một lần (`AccessPassPage.tsx:181`).
2. P0-7: bỏ câu "sẽ xuất hiện khi được triển khai", ẩn "Lịch sử của tôi" với nhân viên, ẩn `/dev/qr-poc` khỏi menu, seed số điện thoại trực.
3. P0-2 Phản ánh: cả dòng bấm được, chi tiết mở trang riêng/cuộn tới (`TicketPage.tsx:209-243`); bảng `ticket_comment` + API
   `GET/POST /tickets/{id}/comments` (cư dân của căn, CSKH, BQL, KT được giao) + UI hai phía; điểm đánh giá 1–5 + nhận xét khi cư dân xác nhận đóng.
4. P0-6 Dashboard theo vai trò ở trang chủ (số liệu từ API sẵn có; thêm endpoint tổng hợp nếu cần): BQL, CSKH, Kế toán, Thủ quỹ,
   Kỹ thuật, Bảo vệ, BQT, QTHT, Cư dân. BQL có biểu đồ phản ánh theo loại/trạng thái, công nợ, cảnh báo.
5. Sau khi phiên B merge lõi thông báo: gọi `notifyUser` khi phản ánh đổi trạng thái/có bình luận và khi khách quét QR.
6. Rảnh: P1-4 trang "Đánh giá mô hình" (đọc `metrics.json` do phiên C xuất).

## Phiên B — cư trú, thông báo cá nhân (nhánh `claude/gvhd-b`)
Sở hữu: `apps/api/src/modules/ntf/**`, `modules/res/**`, `apps/web/src/features/res/**` (trừ dòng placeholder), `features/ntf/**`, chuông trong `AppShell.tsx` (chỉ thêm).
1. P0-3 trước tiên, merge sớm: bảng `user_notification` + `NotificationPort.notifyUser(tx, {userId|residencyId, kind, title, body, link})`,
   `GET /me/notifications` gộp thông báo cá nhân, đánh dấu đã đọc, chuông có số chưa đọc. Báo coordinator khi merge để A, C nối vào.
2. P0-4 Cư dân khai báo cư trú cả hộ: bảng `residency_request` (+ thành viên), trường: họ tên, ngày sinh, giới tính, số CCCD (12 số),
   quê quán, căn, quan hệ chủ hộ, thường trú/tạm trú, từ–đến, ảnh CCCD (kho tệp riêng tư, chỉ CSKH/BQL xem), thành viên hộ; validate;
   CCCD hiển thị che. Hàng chờ CSKH (kiểm) → BQL duyệt/từ chối có lý do; duyệt tạo `person` + `residency`; cư dân xem trạng thái + lý do; thông báo.
   Mở rộng `person` bằng cột mới cho hồ sơ (nullable). Dữ liệu tổng hợp (D-022).
3. P0-8 Chủ hộ vs thành viên: chỉ `residency.type = owner` được khai báo/sửa hồ sơ hộ (backend + ẩn FE).
4. Sau đó: P1-3 trợ lý hỏi đáp ngữ nghĩa (I2) — chờ phiên C có lõi embedding; xóa `ai/kb/retrieval.ts` so khớp, thay hybrid BM25 + e5,
   trích nguồn, ý định cá nhân (nợ, phản ánh, phí) gọi service theo quyền; bộ thử ≥ 150 câu diễn đạt lại, so với cũ; xuất số liệu.

## Phiên C — thanh toán, ML (nhánh `claude/gvhd-c`)
Sở hữu: `apps/api/src/modules/pay/**`, `apps/web/src/features/debt/**`, `features/pay/**`, `ml/**`, `apps/api/src/modules/ai/a1/**`, lõi embedding mới trong `modules/ai`.
1. P0-5: cư dân báo đã chuyển + upload minh chứng; màn "Chờ xác nhận" cho Kế toán/Thủ quỹ (lọc, chi tiết, ảnh); xác nhận → ghi thu qua
   luồng `payments` sẵn có (không đổi sổ cái), từ chối có lý do; lịch sử hai phía; hiển thị Quá hạn theo hạn thông báo phí; thông báo khi
   lõi của B có. **opus-architect review bắt buộc** (tiền, D-137).
2. P1-1 `ml/` (Python): EDA NYC HPD (`ygpa-z7cr`) / 311, ánh xạ nhãn sang 9 nhóm, sinh ~1.500 câu tiếng Việt tổng hợp (ghi cách sinh,
   seed), tập thử viết tay ~200 câu + DS-6, khử trùng; huấn luyện TF-IDF+LR vs `multilingual-e5-small`+LR; cặp trùng ~400; xuất
   `metrics.json` (accuracy, macro-F1, confusion matrix, recall khẩn, F1 trùng), trọng số; README nguồn + license.
3. P1-2: phục vụ trong Node qua AI Gateway (gói ONNX/embedding theo D-133, nêu trong PR; mô hình đóng gói trong image, không gọi mạng);
   cư dân thấy loại dự đoán khi gửi; CSKH thấy gợi ý + "có thể trùng #x" + gộp. Báo B khi lõi embedding có.

## Coordinator (phiên này hoặc phiên thay thế)
Merge từng PR một khi CI xanh, không còn High (D-110/D-137); sau mỗi merge báo các phiên còn lại chạy `sync:main`. Cuối: P2-1 seed demo
(vài chục căn, hóa đơn 3 tháng, phản ánh, nước 12 tháng), `DEMO.md`, `ROLE_TEST.md` gộp không còn Fail, deploy staging rồi báo người dùng chạy prod.
Kiểm 9/9 vai trò ở Giai đoạn 0 xong (audit §4).
