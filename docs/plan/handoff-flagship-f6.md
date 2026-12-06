# Bàn giao F6: phiếu kiểm tra rò rỉ (nhánh `claude/flagship-leak-check`)

Quyết định: người dùng chọn hướng A qua coordinator 06/12/2026, "Quyền hẹp cho BQL_HEAD": action `ticket.create_leak_check|BQL_HEAD`,
phạm vi tòa, chỉ tạo phiếu nhóm nước, ưu tiên cao, chỉ cho căn đang bị dự báo đánh dấu (kiểm ở server), có audit, chống trùng.

## Đã làm (commit WIP trên nhánh, chưa có PR)
- `docs/design/permission-matrix.json`: thêm vào BQL ở khối "unit (cư dân); building (staff)". `grants.ts` sinh lại bằng `node tests/authz/harness/gen-grants.mjs`.
- `apps/api/src/modules/ai/forecast/leak-check.{service,controller,dto,module}.ts`: `POST /ai/water-forecast/leak-check`.
  Kiểm theo thứ tự: action, phạm vi tòa, dự báo đang chạy (`WaterForecastService.building`), căn có `check`, phiếu mở trùng tiền tố
  `[Kiểm tra rò rỉ]` (trùng thì trả `created:false`), rồi `TicketService.create(..., {action})` và audit `ai.leak_check_ticket`.
- `TicketBoardReader.openForUnitWithPrefix` (thêm cuối class). `app.module.ts`: thêm dòng `WaterLeakCheckModule.register(...)` ở cuối.
- `WaterForecastPage.tsx`: cột "Phiếu" chỉ cho BQL_HEAD, nút trên dòng có `check`. openapi + api client đã sinh lại. tsc + `deps:check` sạch.

## Còn phải làm
1. Ghi declog sửa D-176: `declog.py add-decision`, nội dung "đổi grants hẹp cho F6 (ticket.create_leak_check, BQL_HEAD), người dùng duyệt 06/12".
2. Test: integration API (mẫu `apps/api/test/ai/triage.test.ts`): BQL tạo được; lần hai trả `created:false`; căn không bị đánh dấu → 409;
   CSKH/TECH → 403; khác tòa → 404; Kill Switch → 409. Kiểm `tests/authz` (fixture, nt-a, routes) với action mới. Web: test cho nút.
3. Bắt buộc gọi `opus-architect` review (grants/Policy) và ghi kết quả vào PR.
4. Rủi ro còn lại cần ghi: hai lần bấm đồng thời có thể tạo hai phiếu (chỉ chặn được bằng Idempotency-Key cùng khóa).
   Nếu opus yêu cầu thì thêm advisory lock theo unit.
5. Chạy `npm run sync:main -- --push`, mở PR riêng (điền đủ template, Constraint delta = grants hẹp + D-xxx). Không tự merge.

## Bối cảnh
PR #300 (cụm e5 + F1), #303 (bảng điều phối web) đã mở. Ghi chú vận hành (DB 5761, mô hình e5, MSYS_NO_PATHCONV):
thư mục ghi chú chung `flagship-center-handoff.md`. Sau F6 còn F4 phần 2, F5, F8, F9.
