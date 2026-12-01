# Review — KB list: cán bộ phạm vi tòa đọc tài liệu FAQ toàn dự án (Claude opus-architect, 02/12/2026)

**Scope:** `git diff origin/main...HEAD` (base `9927bfa`): `kb.service.ts` `list` (biến `inBuilding`, `shared`, `filter`), `kb.test.ts` test "RV-07(a)", `e2e/faq-documents.spec.ts`, `e2e/res.spec.ts` (chỉ assertion chẩn đoán). Đọc thêm: `kb.service.ts` `within`, `create`, `approve`, `view`; `policy.service.ts` `decide`/`scopeFor`/`STAFF_SCOPE`/`COLLECT`; `grants.ts:103-105`; migration `20261030180000_auth_iam.sql:43-61,97`; `.github/workflows/ci.yml:36,85`; `apps/api/package.json` `test:modules`; `FaqDocumentsPage.tsx:39-42,109,265`; security-design §3 bước 5, §5 hàng "Hỏi đáp FAQ (A2)", ghi chú quyền đọc có giới hạn (dòng 192); review trước `opus-kb-list-scope.md`.
**Branch + commit SHA reviewed:** `claude/kb-faq-global-read@74133accb5b0c1a396abd25eeab02f79d63f2e64`.
**Not reviewed:** không chạy test (không có DB/Docker cục bộ; CI `checks` của PR #226 đang chạy lúc review); `ask`/`search` không đổi trong diff; `e2e/res.spec.ts` chỉ thêm assertion trạng thái, không đổi hành vi.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | High | `kb.test.ts` test "RV-07(a)", hàm `globalSession` (`delete from role_assignment where user_id=$1`) | Test mới sẽ đỏ trên CI: `pool` dùng `DATABASE_URL` = `sa_app`, mà `sa_app` chỉ có `SELECT, INSERT, UPDATE` trên `role_assignment` (không `DELETE`) → lỗi `42501` ngay ở `globalSession`, trước mọi assertion. Hệ quả: PR không merge được; và test không chứng minh được gì cho tới khi sửa. | FACT: `auth_iam.sql:97` `GRANT SELECT, INSERT, UPDATE ON user_account, role_assignment TO sa_app`; không migration nào cấp thêm `DELETE`/default privileges cho `sa_app`; `ci.yml:36` `DATABASE_URL=postgres://sa_app…`; `ci.yml:85` chạy `test:modules` (gồm config kb). Chính file test đã kỳ vọng `sa_app` bị `42501` khi xóa `kb_document_version`. | Thay `delete` bằng `update role_assignment set scope='global', building_id=null where user_id=$1` (thỏa CHECK `scope='global' AND building_id IS NULL AND unit_id IS NULL`), hoặc dùng `owner` pool. Không cấp `DELETE` cho `sa_app`. |
| RV-02 | Low | security-design §3 bước 5 (dòng 43), §5 dòng 162/192; `research/decision-log.md` | Mã nay có ngoại lệ có chủ ý cho quy tắc "vai trò gắn tòa thì `resource.building_id` phải thuộc tập tòa được gán": tài liệu `scope_building_id IS NULL` (đã qua nháp) đọc được bằng quyền phạm vi tòa. Quyết định (người dùng ủy quyền cho coordinator 02/12) chưa có mục declog và chưa ghi vào security-design/README KB; `handoff-coordinator.md:17` vẫn ghi là đề xuất. | FACT: `declog.py find RV-07` không có mục KB; grep docs chỉ thấy handoff. ASSUMPTION: rủi ro thấp vì tài liệu FAQ không chứa PII và bản đang hiệu lực đã hiện cho cư dân mọi tòa qua `search`. | Coordinator ghi một mục `declog.py add-decision` (nêu rõ: chỉ đọc, chỉ `approved`/`expired`, nháp toàn dự án chỉ global) và một câu ở ghi chú quyền đọc có giới hạn (security-design dòng 192 hoặc `kb/README.md`). |
| RV-03 | Low | `kb.service.ts:273-276` | `inBuilding` tính trên cả `kb.manage`: ADMIN_CSKH chỉ có phạm vi tòa (không có `kb.read`) cũng thấy bản đã duyệt/hết hạn toàn dự án. Khớp ý định "cán bộ phạm vi tòa", nhưng comment nói "building-scoped right" mà không nêu rõ manage cũng tính; phân công `unit` (CHECK cho phép với mọi vai) không được nhánh mới, vẫn qua cổng và nhận danh sách rỗng như trước. Không mở rộng quyền ghi/duyệt. | FACT: `scopeFor` → `units` khi chỉ có phân công `unit`; `create`/`approve` gọi `authorize` với `buildingId: undefined` → `out_of_scope` 404 cho phân công tòa (test kiểm cả hai). | Không bắt buộc; có thể ghi một dòng trong comment. |

**Đã kiểm, không có phát hiện (FACT, đọc mã):**
- Cổng: không đổi (`decide(MANAGE)` → `authorizeAction(MANAGE|READ)`); người không có `kb.*` vẫn 403. Phân công hết hạn/chưa tới hạn bị loại ở cả `decide` và `scopeFor` (`dayInRange`), nên không sinh `inBuilding`. RESIDENT không có trong `kb.*` → `ask`/`search` không đổi.
- SQL: `(managed or approvable or ((readable or shared) and v.status <> 'draft'))` có ngoặc đầy đủ. Nháp toàn dự án với cán bộ tòa: `in(...)` gặp NULL → NULL, nhánh thứ ba `(… or true) and false` → false ⇒ cả biểu thức NULL ⇒ loại. Không rò tòa khác: `shared` chỉ khớp `scope_building_id IS NULL`. Global vẫn `true` như cũ. `shared` là hằng SQL, không có tham số người dùng.
- Phân trang: lọc trước `limit 51`, `order by v.id`, con trỏ không đổi; số dòng không lộ phạm vi.
- Ghi/duyệt: HC tòa tạo phiên bản mới cho tài liệu toàn dự án → 404; BQL tòa duyệt nháp toàn dự án → 404 (`STAFF_SCOPE.building` với `buildingId` undefined). UI chỉ hiện nút soạn/duyệt khi `covers(..., null)` = có phân công global.
- Test (giả định RV-01 đã sửa): `view` trả `expired` khi `effective_to < today`; FixedClock 17:00Z = 14/11 giờ VN > `2026-11-13`; duyệt lúc 05:00Z không bị `lapsed`. Kỳ vọng `[true,true,false,false,false]` đúng cho `hc` (manage tòa) và `bql` (read+approve tòa); trên mã cũ cả hai được `[false,false,…]` ⇒ test thất bại trên mã cũ. HTTP của `writer`/`head` dùng `actor.loader` đọc DB mỗi request nên phân công global có hiệu lực qua cookie.
- `e2e/faq-documents.spec.ts`: tài khoản demo `cskh`/`bql` trong `db/seed/data.mjs:60-61` không gắn tòa (ASSUMPTION: được seed là global, cần cho tùy chọn "Toàn dự án"); test không phụ thuộc thay đổi API của PR.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Đúng: `auth_iam.sql:97` không cấp `DELETE` cho `sa_app` (đã đọc) | `globalSession` đổi sang `update ... set scope='global', building_id=null`; không đổi quyền DB |
| RV-02 | ACCEPT một phần | Tác giả không được sửa nhật ký quyết định trong task này; security-design là tài liệu đã duyệt | Thêm một mục vào `kb/README.md`; mục declog chuyển coordinator |
| RV-03 | ACCEPT | Khớp mã (`scopeFor`) | Comment nêu rõ `kb.manage` cũng tính |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | `claude/kb-faq-global-read@cd9a993`: `globalSession` dùng `update role_assignment set scope='global', building_id=null` (sa_app có `UPDATE`, `auth_iam.sql:97`); fixture để `unit_id` NULL nên thỏa CHECK phạm vi global; không đổi quyền DB. Đọc mã, chưa thấy CI xanh: CI của head mới đang chạy. |
| RV-02 | YES (một phần) | `cd9a993`: `kb/README.md` ghi quy tắc (chỉ đọc, bản đã duyệt/hết hiệu lực, nháp toàn dự án chỉ global). Mục declog vẫn còn mở, coordinator làm; không chặn merge. |
| RV-03 | YES | `cd9a993`: comment `kb.service.ts:271-272` nêu rõ `kb.manage` cũng tính. |

## Needs the user
- Không có mục mới. Quyết định RV-07(a) đã được người dùng ủy quyền cho coordinator (02/12); chỉ cần ghi lại (RV-02). Mặc định: giữ hành vi của PR (chỉ đọc, không nháp).

## Checkpoint
Done: review ở `74133ac` (1 High, 0 Medium, 2 Low); re-check ở `cd9a993`: RV-01 và RV-03 đã sửa, RV-02 sửa một phần (README). Decisions: không. Open: coordinator ghi mục declog cho RV-07(a). Next: merge khi CI `checks` của `cd9a993` xanh.
