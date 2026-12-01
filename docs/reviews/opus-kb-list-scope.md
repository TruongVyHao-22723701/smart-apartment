# Review — KB list: hợp nhất phạm vi theo tòa (Claude opus-architect, 01/12/2026)

**Scope:** `git diff origin/main...HEAD -- apps/api` (`kb.service.ts` `list` + `within`, `kb.test.ts` 2 test mới); đọc thêm `kb.controller.ts` (route list), `kb.dto.ts` `ListKbQuery`, `grants.ts:100-106`, `policy.service.ts` `decide`/`scopeFor`/`COLLECT`, `enforcer.ts`, `actor.loader.ts` (nạp quyền mỗi request), migration `20261201090000_ai_kb.sql` (`kb_status`), security-design §5 hàng "Hỏi đáp FAQ (A2)" và ghi chú quyền đọc có giới hạn, RV-07 trong `opus-s17-faq.md`.
**Branch + commit SHA reviewed:** `claude/kb-list-scope@4ccce559b7eafa1890a87751bf48b7066b921cfa`.
**Not reviewed:** create/approve/ask (không đổi trong diff); không chạy test (CI `checks` chạy `npm run test:modules`).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | `kb.service.ts:263-264` | Cổng vẫn là `MANAGE` hoặc `READ`. Người chỉ có `kb.approve` (không `kb.read`/`kb.manage`) sẽ bị 403 dù `scopeFor(APPROVE)` cho thấy bản nháp. Không mở rộng quyền, chỉ có thể thiếu hiển thị; hiện không xảy ra được vì `grants.ts` cấp cả `kb.read` lẫn `kb.approve` cho BQL_HEAD (security-design §5 ghép hai quyền). | FACT (đọc `grants.ts:102-104`, `decide`) | Giữ nguyên (an toàn mặc định), hoặc cho qua khi có ít nhất một trong ba action. Có thể DEFER. |
| RV-02 | Low | `kb.test.ts` test "a building the caller may only read shows no draft" | Test stub `PolicyEnforcer.prototype.scopeFor`, nên chỉ chứng minh cách ghép SQL (nhánh `read and status <> 'draft'`), không chứng minh grants thật. Hợp lý vì không vai trò nào có `kb.read` mà thiếu `kb.approve`; stub nằm trong `try/finally` + `mockRestore`, cổng `authorizeAction` vẫn chạy thật (otherBql có `kb.read` ở otherTower). Test thất bại trên mã cũ (mã cũ hiện bản nháp `hidden`). | FACT | Không bắt buộc. Có thể ghi rõ trong comment rằng nhánh này là phòng vệ cho thay đổi grants sau này. |
| RV-03 | Low (info) | `kb.service.ts:44-50` | RV-07(a) vẫn mở có chủ ý: tài liệu toàn dự án (`scope_building_id IS NULL`) chỉ hiện với phân công global (`in (...)` với NULL → NULL → loại). RV-07(b) (manage ở A + read global bị thu hẹp) nay đã được giải quyết nhờ phép hợp. | FACT | Giữ follow-up RV-07(a); chờ BQL xác nhận tài liệu chung có hiện ở cấp tòa không. |

**Đã kiểm, không có phát hiện (FACT, đọc mã):**
- Rò rỉ giữa tòa / bản nháp: mỗi nhánh lọc theo phạm vi của đúng action đó (`scopeFor` chỉ gom tòa của phân công còn hiệu lực có role được cấp action). Bản nháp tòa X chỉ hiện khi có `kb.manage` hoặc `kb.approve` ở X (hoặc global); `kb.read` chỉ thấy `approved`/`expired` (enum `kb_status` chỉ có 3 giá trị, cột NOT NULL). Global ADMIN_CSKH/BQL_HEAD thấy tất cả, đúng như grants. Không rộng hơn quyền từng tòa.
- SQL: `sql.join(scope.ids)` tham số hóa từng id, không nối chuỗi; `buildings` rỗng → `false` (bỏ placeholder `'0'` cũ, đúng hơn); `units`/`self`/`history`/`none` → `false` (KB không cấp cho RESIDENT). Ba mảnh `RawBuilder` lồng trong `sql` được Kysely biên dịch inline với tham số. Toàn bộ biểu thức bọc ngoặc trước `.where` khác.
- Phân quyền: người không có quyền → `decide(MANAGE)` deny → `authorizeAction(READ)` 403 + audit `authz.denied`. Phạm vi lọc trong SQL trước `limit`, không lộ qua số lượng/trang (security §4).
- Phân trang: `after` khớp `^[1-9]\d{0,17}$`, `v.id > after`, `order by v.id`, `limit 51` → `next_cursor` đúng; phạm vi tính lại mỗi request.
- Test 1: `actor.loader` đọc `role_assignment` mỗi request, nên phân công BQL_HEAD chèn sau fixture có hiệu lực qua cookie; `valid_from 2026-01-01` ≤ FixedClock 13/11/2026; FK `granted_by` = chính user (cùng mẫu với fixture). Test thất bại trên mã cũ (mixed chỉ thấy tòa manage) và kiểm cả hai chiều không rò (bql, otherHc). Con trỏ `before(toApprove)` tránh giới hạn 50.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | DEFER | Cổng giữ như cũ và như api-contract (`kb.manage`, `kb.read`); không vai nào chỉ có `kb.approve` (`grants.ts`) | Giữ mặc định đóng |
| RV-02 | DEFER | Comment trong test đã ghi không vai nào có `kb.read` mà thiếu `kb.approve` nên phải stub | Không đổi |
| RV-03 | DEFER | Ngoài phạm vi, sửa sẽ mở rộng quyền đọc | Giữ follow-up RV-07(a) |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |
| RV-02 | | |
| RV-03 | | |

## Needs the user
- RV-07(a) (đã có từ S17): tài liệu toàn dự án có hiện cho cán bộ phạm vi tòa không. Mặc định: giữ như hiện nay (chỉ global thấy), không đổi trong PR này.

## Checkpoint
Done: review diff ở SHA trên, 0 High, 0 Medium, 3 Low. Decisions: không. Open: RV-07(a). Next: tác giả điền Author response; PR có thể merge khi CI `checks` xanh.
