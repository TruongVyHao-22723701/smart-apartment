# Handoff: vòng đời cư dân (06/12/2026)

Tài liệu chính: `docs/plan/lifecycle-audit-0612.md` (§0 trạng thái, §Luồng chuẩn cho demo, §3 Chưa kiểm).

## Quyết định người dùng 06/12 (D-177)
1. LC-01: nút "Cấp tài khoản" cho BQL theo tòa; đổi grants/Policy cần opus review.
2. LC-05: kết thúc cư trú hiện nợ còn của căn, bắt nhập lý do nếu vẫn kết thúc (nợ vẫn thuộc căn); cư dân chỉ thấy nợ các kỳ trùng thời gian mình ở; tiền cần opus review.
3. LC-10: giữ đăng ký tại quầy (BQL nhập).
4. Trần session Claude-mở là 4 tới hết 07/12.

## Trạng thái
- **#301 (đã merge):** D-177, tài liệu audit, LC-02/03 (thẻ)/04/06/07/08.
- **#304 `claude/lifecycle-provision` (LC-01, chờ merge):** opus đã review (0 High; M1, M2, L1–L4 đã sửa, L5 chặn login dành riêng còn để sau; bình luận trên PR). CI lần trước đỏ ở `grants.drift.test.ts` (số đếm 157 → 158 hành động); đã sửa trong commit bàn giao này, cần xem lại CI `checks` trên head mới. API test LC-01 chưa chạy local.
- LC-09, LC-10, LC-11: giữ hoặc chỉ ghi chú (xem §0).

## Bước tiếp
1. **#304:** chờ CI xanh. Nếu đỏ: xem log `gh run view <id> --log-failed`; các test mới ở `apps/api/test/res/people.test.ts` (it "LC-01"). Coordinator merge.
2. **LC-05 (nhánh mới từ origin/main, PR riêng, opus review):**
   - API `apps/api/src/modules/res/people/residency-end.service.ts` `end`: đọc nợ còn của căn qua cổng do PAY/FEE export (RES không đọc bảng chéo module; `npm run deps:check`). Còn nợ mà không có lý do → 422 `DEBT_OUTSTANDING` kèm số tiền; có lý do → audit lý do + số nợ.
   - Web `apps/web/src/features/res/ResidencyPage.tsx`, hộp thoại `end`: hiện số nợ + ô lý do. Nút "Kết thúc" hiện chỉ cho CSKH, dù BQL cũng có `residency.end`.
   - Cư dân: lọc `receivable.read_own` theo các kỳ trùng `valid_from..valid_to` của cư trú (debt service / MyDebtPage).
   - Không đụng `pay/payment.service.ts`, `claim.service.ts`, `ai/**`.
3. **Chưa kiểm (§3 tài liệu audit):** đối chiếu menu `apps/web/src/app/AppShell.tsx` (`menuFor`) với `@RequireAction` + `grants.ts` cho tickets, mnt, incidents, meters, anomalies, amenities, reports, audit-logs; luồng chỉ số nước → lập phí; phiếu CSKH → kỹ thuật → đóng. Sửa lỗi tìm thấy trong PR nhỏ riêng.
4. Mỗi PR trước khi báo sẵn sàng: `npm run sync:main -- --no-db --push` (không có migration). Cập nhật §0 của tài liệu audit.

## Cập nhật 06/12 (phiên lifecycle-2)
- **Phạm vi (coordinator, người dùng 06/12):** không thêm chức năng mới; chỉ sửa lỗi chặn luồng demo (quầy → BQL nhập → BQL_HEAD duyệt → cấp tài khoản → cư dân đăng nhập → phí/công nợ → chuyển đi).
- #304 đã merge. #307 (LC-05) giữ theo D-177; opus review ghi ở bình luận PR.
- **Mở, người dùng quyết (tiền):** FR-PAY-02 phân bổ tiền hộ mới vào nợ cũ của căn đang bị ẩn với cư dân; QR (`gateway.service.ts dueThrough`) và Dư có tính cả căn. Đề xuất: giữ luật, hiện thêm dòng tổng "nợ của căn trước thời gian bạn ở".
- **Follow-up (không làm trước bảo vệ):** nhắc nợ `reminder.service.ts` dùng tổng nợ cả căn; danh sách thông báo phí chưa áp cửa sổ LC-05; biên lai lọc theo ngày nhận (Low).
- **Bỏ (ngoài luồng demo):** đối chiếu menu–quyền cho meters, anomalies, water-forecast, gate/logs, model-evaluation, reports, audit-logs, incidents, maintenance (§3) chưa kiểm.
