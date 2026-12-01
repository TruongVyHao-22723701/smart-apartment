# Bàn giao: fe-pay-screens (01/12/2026)

## Nhiệm vụ (nguyên văn rút gọn)
Màn FE phủ DEMO-01 và DEMO-06 (ghi thu KE-04/05, công nợ căn, đóng sổ kỳ, hoàn tiền) trong `apps/web/src/features/`
(chỉ thư mục pay/fee/debt, **không sửa `features/ops`**). Nối route + menu RoleShell theo vai. Test FE tối thiểu cho
từng màn. Nhánh `claude/fe-pay-screens`, PR đúng `.github/pull_request_template.md`. **Không merge, không force push,
không detach.** D-137 (`docs/plan/final-sprint-01-12.md`, PR #183): không chạy bộ test cục bộ (chỉ tệp vừa sửa), CI
`checks` là cổng; không cần opus review cho FE; tự `code-review` medium. Báo cáo ≤ 400 ký tự mở đầu bằng link PR.
Báo cáo về session điều phối `local_95520e2c-a1d0-4e10-ae1d-ec4b12e33cfa` (tự động chuyển; không tự gửi tiến độ).

## Đã xong (mã đã viết, CHƯA typecheck / format / test)
- `features/pay/`: `pay-common.tsx`, `PaymentPage.tsx` (KE-04/05, cảnh báo trùng, biên nhận, giao dịch gần đây),
  `AdjustmentPage.tsx` (điều chỉnh, đảo, chuyển căn, hoàn tiền; duyệt/từ chối), `PeriodClosePage.tsx`, `routes.tsx`
  (`PAY_ROUTES`, `PayMenu`).
- `features/debt/`: `DebtPage.tsx` (công nợ căn, tuổi nợ, nhắc nợ), `MyDebtPage.tsx` (cư dân), `debt-common.tsx`.
- `features/fee/ReplacementPage.tsx` (DEMO-06 nhánh chưa thu: lập thay thế, trình, kiểm, duyệt, phát hành, hủy).
- `App.tsx` (+8 dòng), `app/RoleShell.tsx` (+2 dòng). PR #184 và #177 cũng sửa hai tệp này: rebase nếu đã merge.

## Bước tiếp
1. Worktree chưa có `node_modules` (không có ở checkout gốc qua đường dẫn tương đối; ổ C còn ~2 GB, E còn 56 GB).
   `npm ci` tại gốc worktree, đặt cache npm trên E (`npm ci --cache E:/npm-cache`). `npx` hỏng vì `&` trong tên
   người dùng: dùng `npm run ...` hoặc `node node_modules/<pkg>/bin/...`.
2. `node node_modules/prettier/bin/prettier.cjs --write apps/web/src/features/{pay,debt,fee} apps/web/src/App.tsx
   apps/web/src/app/RoleShell.tsx`; `npm run typecheck -w apps/web`; eslint các tệp đã sửa.
   Điểm cần để ý: kiểu body/params của POST sinh từ `api/schema.ts` (header `Idempotency-Key` khai ở
   `params.header` cho route PAY, ở `headers` cho route FEE; typecheck sẽ chỉ ra chỗ sai, gồm body `cancel`).
3. Test (mẫu mock: `features/fee/FeePages.test.tsx` mock `../auth/session`, `../auth/session-api`; jsdom cần stub
   `showModal`/`close`): `pay/PayPages.test.tsx` (từ chối vai; ghi thu gửi key + 409 `PAYMENT_DUPLICATE_WARNING`
   rồi "Vẫn ghi"; duyệt điều chỉnh; hoàn tiền; đính kèm đối soát + đóng sổ), `debt/DebtPages.test.tsx`,
   `fee/ReplacementPage.test.tsx`. Chỉ chạy các tệp đó. Kiểm `app/app.test.tsx` còn đúng với menu mới.
4. Tự `code-review` medium, commit `test(pay): ...`, push `git push origin HEAD:claude/fe-pay-screens`, mở PR.

## Ghi vào PR
- Quyền (`auth/policy/grants.ts`): menu theo vai chỉ là tiện ích UI (D-100).
- Follow-up (không làm ở đây): KE-06 hàng chờ chưa định danh + gán, KE-07 sao kê, KE-10 liên kết người nộp chưa có
  màn (đóng sổ bị chặn nếu còn giao dịch chưa định danh); TREASURER không có `unit.read` nên chỉ chọn được căn còn
  nợ (đổi quyền là ASK); `AdjustmentDto`/`PaymentDto` chỉ trả mã căn nội bộ; chưa có GET checklist trước khi đóng sổ
  (chỉ thấy sau khi đính kèm báo cáo hoặc qua lỗi 409); tra nhật ký DEMO-06 thuộc `features/ops` (#177).
- Constraint delta: none (không thêm gói).

## Câu hỏi mở
Không có câu hỏi chặn.
