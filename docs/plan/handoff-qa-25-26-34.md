# Handoff: QA-25, QA-26, QA-34 (01/12/2026)

Branch `claude/qa-25-26-34-0f64b6`. Nhiệm vụ: sửa ba mục trong `docs/plan/qa-findings-0312.md` (người dùng chốt 01/12), mở
PR, **không tự merge** (coordinator merge), không gửi tin nhắn báo cáo; kết thúc bằng báo cáo ≤ 400 ký tự mở đầu bằng
link PR. Việc ngoài phạm vi đã chốt (quyền khác, quy tắc nghiệp vụ mới) thì dừng và hỏi người dùng. Session này sở hữu
`grants.ts`, `features/qr`, `features/amn`, module qr/amn (session khác làm QA-09/13/33). Ghi chú chung:
`C:\Users\T&T\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_9a252691-ab5a-40ae-95b9-a478a45f4148`.

## Đã xong (đã commit; CHƯA chạy typecheck/lint/test nào)
- QA-25: `AccessPassPage.tsx`: nút "Thu hồi" chỉ cho căn của mình hoặc `BQL_HEAD`; tiêu đề nhân sự "QR ra vào trong
  tòa"; thêm test web. Không đổi `access_pass.revoke`.
- QA-26: migration `db/migrations/20261201095101_qr_move_request_reject.sql` (cột `reject_reason`, CHECK, GRANT UPDATE;
  `note` giữ nguyên); `POST /move-requests/:id/reject` dùng **chính action `move_request.approve`** (cùng vai, cùng
  phạm vi tòa theo cấu trúc), chỉ từ `pending`, khóa căn, audit `move_request.reject`, không cấp QR, cho phép cả khi
  tính năng QR tắt; DTO `RejectMoveRequestDto` (1…300), `reject_reason` trong `MoveRequestDto`; UI nút "Từ chối" +
  `ReasonDialog` (thêm prop `maxLength`); cư dân thấy "Lý do: …"; test web.
- QA-34: action mới `amenity.read|BQL_HEAD` (ma trận JSON, security-design §5.2 + "Quy mô", `grants.ts` sinh lại, số đếm
  trong `grants.drift.test.ts` = 149/220/1341); `GET /amenities` thêm tòa của BQL (gồm tiện ích chung
  `building_id` null), `availability` không đổi; `BookingDto.unit_code` (chỉ ở danh sách); UI hiện tên, trạng thái, mã
  căn; tiện ích chung không có nút đóng/mở cho BQL gắn tòa; `e2e/demo/demo-05.spec.ts` dùng tên tiện ích; test web.
- Prettier đã chạy trên tệp `.ts/.tsx` đổi.

## Còn lại (theo thứ tự)
1. `tests/authz/fixtures/amenity.json`: thêm 9 dòng `amenity.read` (chỉ BQL_HEAD allow) + ca `other-building` 404, theo
   mẫu `tests/authz/fixtures/README.md`; chạy `python tests/authz/compare_fixture.py` (chỉ đọc; README ghi số cũ, không
   cần sửa số lịch sử). Kiểm `npm run test:authz` do CI chạy.
2. Test API (giao `sonnet-engineer` được): `apps/api/test/qr/move-request.test.ts` (reject: HC/BQL đúng tòa 200, sai tòa
   404, cư dân/bảo vệ 403, thiếu/trắng lý do 400, không pending 409, không có `access_pass`, `note` giữ nguyên, cư dân
   thấy `reject_reason`, audit); `apps/api/test/amn/amenity.test.ts` (BQL tòa A thấy A + chung, không thấy B; BQL B
   không thấy A; CSKH/kế toán/bảo vệ 403; BQL không tạo/sửa quy định; `unit_code` trong danh sách lượt đặt);
   `apps/api/test/qr/access-pass.test.ts` đã có ca HC không thu hồi được hay chưa (kiểm, thiếu thì thêm).
3. Kiểm `apps/api/test/db/roles.test.ts` có liệt kê cột GRANT UPDATE không.
4. Sinh lại tệp: `npm ci`; Postgres tạm riêng (cổng 5433 đang bị stack `sa-drill` của session khác dùng; ví dụ
   `docker run -d --name sa-qa2526-pg --tmpfs /var/lib/postgresql/data -p 127.0.0.1:55477:5432 postgres:17.10-bookworm`,
   mật khẩu test tự sinh), `db:migrate`, `db:types`, `openapi`, `api:client`; xóa container sau khi xong. Ổ C còn ~1,4 GB.
5. Tài liệu: `docs/design/api-contract-v0.1.md` §8.9 (reject) và §8.11 (`GET /amenities` cho BQL, `unit_code`);
   `docs/plan/qa-findings-0312.md` QA-25/26/34 → "Đã sửa".
6. Sau `git fetch` + sync main: `declog.py add-decision` cho QA-26 và QA-34 (quyết định người dùng 01/12; xung đột
   `research/decision-log.md` thì lấy bản main rồi chạy lại). Lưu ý: `scripts/perm_build.py` **đã cũ** so với ma trận
   (chạy sẽ xóa `gate.list_own`, `amenity_booking.reject/mark_no_show`), đừng chạy; ghi vào "Tried and dropped" và nêu là
   follow-up.
7. `npm run sync:main -- --push` (nhánh chưa có upstream đúng: kiểm `git push -u origin <nhánh>`), mở PR theo template
   (Constraint delta: action `amenity.read`, không thêm package), `bind_pr`.
8. Review `opus-architect` (đụng Policy), sửa và re-check đến khi không còn High/Medium bảo mật/PII; chờ CI `checks`.
   Nhờ reviewer xét thêm: cư dân mới của căn thấy `note`/`reject_reason` của yêu cầu cũ (danh sách lọc theo căn, hành vi
   `note` đã có từ trước).
9. `session-retro`, xóa tệp handoff này trước khi PR sẵn sàng.

Ghi chú: không `detach` session con (memory người dùng). STATE.md chưa sửa để tránh xung đột với PR song song.
Follow-up ngoài phạm vi: CSKH vẫn thấy "Tiện ích {id}" (không được đọc danh mục); form cư dân còn "Căn {id}" (QA-35).
