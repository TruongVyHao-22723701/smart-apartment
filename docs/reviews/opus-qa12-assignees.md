# Review — QA-12 chọn Kỹ thuật theo họ tên khi phân công (Claude opus-architect, 01/12/2026)

**Scope:** `git diff origin/main...HEAD` trong `apps/api/src`, `apps/api/test`, `apps/web/src/features`; đọc thêm
`ticket.service.ts` (`assignees`, `assign`, `ticketRef`), `auth/staff-directory.ts` và mọi nơi gọi `userIdsWithRole`
(mnt-jobs, ntf/alert, pay/reminder, tkt/incident, tkt/ticket), `auth/policy/pii.ts` (bảng `full_name`, `presentPii`),
`auth/policy/grants.ts` (`ticket.assign`), `features/auth/session-api.ts` (middleware ném lỗi), `app.setup.ts` (Cache-Control).
**Branch + commit SHA reviewed:** `claude/tkt-assignee-names@da471f4` (base `origin/main`).
**Not reviewed:** `openapi.json`, `schema.ts` (sinh tự động); không chạy test (người giao việc báo tickets.test.ts 14 test,
web tkt 25 test, typecheck, lint, deps:check đều qua).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kết luận:** CHẤP NHẬN. Không có finding High/Medium. Thay đổi đúng phạm vi D-140.

Đã kiểm (FACT, đọc mã):
- Phân quyền: `@RequireAction('ticket.assign')` chặn trước khi nạp ticket, nên vai trò không có quyền nhận 403 kể cả với
  id không tồn tại (không lộ sự tồn tại). `authorizeObject(… ticketRef)` trả 404 cho ticket ngoài tòa của người gọi
  (test: `hcB` → 404). `ticket.assign` chỉ cấp cho `ADMIN_CSKH` (grants.ts:144), không có grant mới.
- Phạm vi tòa: danh sách lấy theo `ref.buildingId` của ticket, cùng truy vấn mà `assign` dùng để kiểm `NOT_TECH_OF_BUILDING`,
  nên danh sách hiển thị khớp đúng tập `assign` chấp nhận (tài khoản active, phân công còn hiệu lực, scope building hoặc global).
- Tối thiểu dữ liệu: chỉ trả `id` (mã tài khoản) và `full_name` qua `presentPii`; không trả `person_id`, SĐT, email
  (test `toStrictEqual`). `ADMIN_CSKH` có `full_name: 'full'` trong pii.ts.
- Hồi quy `userIdsWithRole`: không có. `person_id` lấy từ `user_account` nối 1:1 theo `u.id = r.user_id`, nên
  `DISTINCT (user_id, person_id)` cho đúng số dòng như `DISTINCT user_id` cũ; `ORDER BY r.user_id` vẫn nằm trong danh sách
  select. 8 nơi gọi cũ giữ nguyên chữ ký `Promise<string[]>`.
- Ranh giới module: `PersonNameReader` thuộc RES, đọc bảng `person` của RES, xuất qua `modules/res/index.ts`; TKT
  không đọc thẳng bảng của module khác.
- Log/audit/cache: `assignees` không ghi audit hay log họ tên; API đặt `Cache-Control: no-store` toàn cục (app.setup.ts:26).
- Web: middleware `onResponse` ném lỗi khi HTTP không ok, nên nhánh `catch` → `ProblemNotice` + nút "Tải lại" chạy đúng;
  có hủy request bằng AbortController; reset lựa chọn khi đổi ticket.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | `ticket.service.ts` `assignees` (~dòng 484) | Endpoint trả danh sách cho ticket ở mọi trạng thái (kể cả `closed`), trong khi D-140 ghi "chỉ để phân công" và `assign` chỉ nhận `triaged`/`reopened`. Dữ liệu lộ ra vẫn là danh sách Kỹ thuật của chính tòa người gọi đã được phép, nên rủi ro thấp. | FACT (đọc mã `assign` kiểm trạng thái, `assignees` thì không) | Tùy chọn: trả 409 khi trạng thái khác `triaged`/`reopened`, hoặc ghi rõ trong api-contract rằng danh sách không phụ thuộc trạng thái. Có thể để follow-up. |
| RV-02 | Low | `res/people/person-name.reader.ts`, `res/index.ts` | `PersonNameReader.namesOf` không kiểm quyền và đã nằm trên public surface của RES: module khác về sau có thể gọi và trả họ tên mà quên `presentPii`. Hiện chỉ TKT dùng, và có `presentPii`. | FACT (mã); rủi ro dùng sai về sau là ASSUMPTION | Giữ JSDoc hiện có; thêm một dòng vào api-contract/data-model §6A rằng mọi nơi gọi phải authorize và qua `presentPii`. Không chặn merge. |
| RV-03 | Low | `tickets.test.ts` test QA-12 | Test chưa phủ tài khoản TECH scope `global` (hiện ra ở danh sách của mọi tòa, khớp `assign`) và TECH có `person_id = null` (`full_name: null`). | FACT (đọc test) | Thêm 1–2 assert khi tiện; không chặn merge. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Đúng với D-140 "chỉ để phân công" | 409 ngoài `triaged`/`reopened`, dùng chung điều kiện với `assign`; có test |
| RV-02 | REJECT | Quy tắc đã ghi ngay ở chú thích `PersonNameReader`; chỉ một nơi gọi | Không đổi |
| RV-03 | ACCEPT | Bổ sung rẻ | Test TECH toàn cục, vô hiệu hóa ngay; ca không có cá nhân không thể xảy ra (`user_account.person_id` NOT NULL, test bắt được) |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Tác giả tự kiểm bằng test (409); reviewer không re-check lại (chỉ Low, D-137) |
| RV-02 | NO | Không đổi, lý do ở Author response |
| RV-03 | YES | Tác giả tự kiểm bằng test |

## Needs the user
- TECH scope `global` (cấp dự án) hiện ra trong danh sách của mọi tòa. D-140 nói "Kỹ thuật của tòa của ticket"; mã hiện
  hành của `assign` vốn đã chấp nhận TECH global. **Mặc định:** giữ nguyên (nhất quán với `assign`), không cần quyết định mới.

## Checkpoint
Done: review bảo mật/riêng tư PR QA-12, kết luận chấp nhận, 3 finding Low. Decisions: không có. Open questions: mục
"Needs the user" (mặc định giữ nguyên). Next step: tác giả điền Author response; merge khi CI xanh.
