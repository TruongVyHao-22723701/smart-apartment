# Bàn giao `fe-admin-screens` (01/12, D-137)

Nhánh `claude/fe-admin-screens` (từ `main` 99b5c71). Phiên trước chỉ **rà soát xong, chưa viết mã**; bàn giao vì ngữ cảnh > 200k.
Không sửa `features/{pay,fee,debt,ops}`; không sửa tệp sinh; không chạy cả bộ test; PR đúng template, **không merge**.
Worktree này chưa có `node_modules` riêng (kiểm xem Node có dùng được bản ở checkout gốc, nếu không thì `npm ci`).
PR mở có chạm chung: #184, #186 (`App.tsx`, `RoleShell.tsx`, `app.test.tsx`); #181/#187 (`features/tkt/TicketDetail.tsx`,
`TicketPage.test.tsx`, `labels.ts`) → sửa tối thiểu các tệp này, viết test ở **tệp test mới**.

## Kết quả rà soát
- Đã có, không làm lại: danh sách căn (`ResidencyPage` tab "Căn hộ"), tài khoản/vai trò (`AccountAdminPage`), hộp thư cư dân
  `/notices`, form biên bản nhà thầu ở work order bảo trì (`mnt/WorkOrderDetail.tsx` `ContractorForm`).
- "danh sách nhân viên/căn, UI nhà thầu" gốc là dòng TKT trong `docs/plan/backlog-open-items-13-11.md`; "chọn tòa" là dòng MNT.

## Việc cần làm (đã chốt phạm vi)
1. `features/admin/StaffListPage.tsx`, route `/admin/staff`, chỉ SYSADMIN global (mẫu kiểm quyền: `AccountAdminPage`), menu RoleShell
   "Danh sách nhân viên". `GET /accounts?limit=25&cursor&q` rồi mỗi tài khoản `GET /accounts/{id}/roles?limit=100`; chỉ hiện vai khác
   `RESIDENT` chưa hết hạn (`valid_to` còn hiệu lực cả ngày, giờ VN; `valid_from` tương lai ghi "chưa hiệu lực"); lọc theo vai; tòa hiện
   "Tòa #id" (SYSADMIN không có `unit.read`); "Tải thêm" vẫn hiện khi trang không có nhân viên; link sang `/admin/accounts`.
2. `res/ResidencyPage.tsx`: BQL_HEAD cũng thấy tab "Căn hộ" (`filter((t) => hc || t !== 'people')`); nút tạo/sửa vẫn chỉ `hc`;
   tab mặc định giữ nguyên. Kiểm `ResPages.test.tsx` dòng ~128.
3. `res/UnitPicker.tsx` (chọn tòa `GET /buildings` → căn `GET /units?building_id&limit=100`, đi hết cursor có chặn vòng lặp; đổi tòa thì
   xóa căn; đủ tải/rỗng/lỗi). Dùng trong `tkt/TicketPage.tsx` `CreateForm` khi người dùng không phải cư dân (HC nhập hộ), thay ô "Mã căn hộ".
4. `tkt/ContractorPanel.tsx` + chèn vài dòng vào `TicketDetail.tsx`: `BQL_HEAD`, `status !== 'new'`; tải tệp bằng `uploadFile` của
   `../mnt/upload` (purpose `contractor_report`, `ticket.building_id`), kiểm `MAX_DOC` (mnt/labels), rồi
   `POST /tickets/{id}/contractor-records` `{contractor_name, report_file_id}` với `Idempotency-Key`, gọi qua `act(...)`.
   `TicketDetailDto` không trả danh sách biên bản nên chỉ báo thành công.
5. Chọn tòa bảo trì: `mnt/buildings.ts` = id tòa từ gán vai MNT; nếu có gán global (`building_id` null) thì gộp thêm `GET /buildings`
   (TECH nhận `[]`) và `building_id` từ `GET /assets?limit=100&active=true`; chịu được `data` undefined (mock test cũ). Hiện select "Tòa"
   khi > 1 lựa chọn (có "Tất cả tòa"), 1 tòa thì tự chọn. Truyền `building_id` vào `/maintenance-tasks`, `/maintenance-plans`
   (ApprovalQueue, PlansList), `/reports/maintenance`; `/asset-changes` **không** có tham số này. `PlanForm`/`AssetChangeForm` thêm
   `key={buildingId}`; tạo thiết bị khi chưa chọn tòa thì báo "Vui lòng chọn tòa ở đầu trang."
6. `mnt/WorkOrderDetail.tsx`: mỗi biên bản nhà thầu thêm link "Xem biên bản" `/api/v1/files/{report_file_id}` (target `_blank`).
7. `ntf/UnreadSummary.tsx`: `GET /me/notifications` (đánh dấu đã nhận, FR-NTF-05; hiện chưa màn nào gọi) → số chưa đọc + tối đa 3 tiêu đề +
   link `/notices`; đủ tải/rỗng/lỗi; kiểm `typeof unread_count === 'number'`. Gắn vào trang chủ cư dân trong `RoleShell` khi `hasCurrentResidency`.

Mỗi mục có test FE tối thiểu (mẫu mock `session-api`: `mnt/MaintenancePage.test.tsx`). UI: `apps/web/src/ui`, token, checklist
`ui-motion-direction-v0.1.md` §8. Rồi `npm run typecheck`, `lint`, `format:check`, chạy riêng test vừa sửa, `code-review` medium,
PR, thêm 1 dòng `state-history.md` chỉ khi không gây xung đột (nếu bỏ, ghi trong PR).

## Follow-up (không làm ở đây, nêu trong PR)
- Gán phản ánh vẫn nhập "Mã tài khoản Kỹ thuật": không có API danh sách nhân viên cho `ADMIN_CSKH` (`/accounts` chỉ SYSADMIN);
  cần `GET /staff?role=TECH&building_id=` (đổi Policy → opus review).
- `GET /tickets/{id}` không trả biên bản nhà thầu. `TECH` gán global không có tên tòa (`/buildings` đòi `unit.read`).
- Báo sự cố khu chung (backlog TKT) chưa thuộc việc này.

## Phiên 2 (01/12): mã và test xong
- Mục 1–7 đã viết, commit `feat(web): add the missing admin screens`. `origin/main` (#184) đã merge vào nhánh.
- Đạt cục bộ: `typecheck`, eslint + prettier trên tệp đổi, test `features/{admin/StaffListPage,res,tkt/TicketStaff,tkt/TicketPage,mnt,ntf}`,
  `App.test`, `app/app.test`. Một ca `app.test` ("logs in then loads /auth/me") lỗi chờ 1s khi chạy 11 tệp song song,
  chạy lại cùng `Buildings.test` thì đạt (35/35).
- Chưa làm: `code-review` medium, mở PR, `bind_pr`/đọc CI. Chưa xem trên trình duyệt thật.

## PR cần ghi
- Constraint delta: none. Không thêm `state-history.md` (tránh xung đột các nhánh song song).
- Thử và bỏ: không dùng lại ô "Mã căn hộ" cho Hành chính; không tạo API mới (không sửa Policy/tệp sinh).
- Điểm reviewer nên xem: `/admin/staff` gọi 1 + 25 request mỗi trang; người gán global chỉ tự chọn tòa khi danh sách tòa chắc đủ
  (`mnt/buildings.ts`); biên bản nhà thầu của phản ánh dùng lại tệp đã tải và Idempotency-Key khi gửi lại.
- Chạm chung với #181/#187 (`TicketDetail.tsx`), #186 (`App.tsx`, `RoleShell.tsx`), nhánh fe-pay (`App.tsx`, `RoleShell.tsx`).
- Follow-up: mục ở trên.

## Checkpoint
- Xong: mục 1–7, test.
- Mở: review, PR (không merge).
- Tiếp: `git fetch -q`, merge `origin/main` nếu đổi (không force push), `code-review medium` trên `git diff origin/main...HEAD`, mở PR.

## Phiên 2, phần cuối
- PR #191 đã mở; đã sync main, route/menu mới ở cuối (D-138); review agent: 4 Medium, đã sửa.
- Còn: CI xanh trên head, merge (không phải việc của phiên này), `session-retro` + usage ledger chưa chạy.
- Bài học: kiểm quyền từng API theo `grants.ts` trước khi cho một vai gọi/thấy link; danh sách suy từ dữ liệu khác không coi là đủ.
