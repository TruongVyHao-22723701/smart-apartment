# Review — PR #199 sửa lỗi chặn demo QA-11 / QA-02 (Claude opus-architect, 01/12/2026)

**Scope:** `git diff origin/main...HEAD` (5 tệp): `apps/api/src/auth/auth.service.ts` `me()`, `apps/api/test/auth/auth.test.ts` (ca QA-11), `apps/web/src/features/fee/FeeBatchPage.tsx`, `apps/web/src/features/fee/FeePages.test.tsx`. Đối chiếu: `auth/policy/policy.service.ts` (`decide`, `scopeFor`, `residentScope`), `auth/policy/residency.ts`, `auth/policy/actor.loader.ts`, `modules/res/people/pg-residency.reader.ts`, `app.module.ts` (wiring), migration `residency`/`role_assignment`/`unit`, `db/seed/data.mjs` (RESIDENCIES), `apps/web/src/app/RoleShell.tsx`, các nơi đọc `role_code === 'RESIDENT'` trong `apps/web`, các service backend rẽ nhánh theo `actor.assignments` RESIDENT, `modules/fee/batch.service.ts` `visibility()`.
**Branch + commit SHA reviewed:** `claude/fix-demo-blockers@fe085797da0f88d02d9b14a23a073688ca531c3b`.
**Not reviewed:** không chạy test (theo yêu cầu; CI là cổng kiểm thử); không đọc `notice.service.ts visibility()` chi tiết; không kiểm `pwa/runtime.ts` ngoài dòng cache `/auth/me`; SRS/ui-flows RS-23 chỉ suy từ code RoleShell.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

**Kết luận ngắn:** thay đổi `/auth/me` đúng hướng và khớp Policy (cùng reader, cùng `isEffective`, cùng `clock.today()`, lọc `personId`, bỏ dòng RESIDENT trong `role_assignment` như Policy bỏ). Không thấy lộ PII hay nới quyền: `/me` chỉ trả `unit_id`/`building_id` của chính người gọi, không trả quan hệ pending/rejected/ended. QA-02 chỉ sửa front-end, server vẫn lọc theo `visibility()` nên không mở thêm dữ liệu. Phát hiện chính: luồng cư dân mới vẫn bị chặn ở backend vì vài service còn suy "là cư dân" từ `actor.assignments` (role_assignment), lệch với nguồn mới của `/me`.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `apps/api/src/modules/tkt/ticket.service.ts:118` | Cư dân mới (cư trú active, không có dòng RESIDENT trong `role_assignment`) nay thấy menu cư dân nhờ PR, nhưng gửi phản ánh sẽ bị 403: `onBehalf = actor.assignments.every(a => a.role !== 'RESIDENT')` là `true` với mảng rỗng, nên action thành `ticket.create_on_behalf` (chỉ ADMIN_CSKH, `grants.ts:149`). Nhân viên đồng thời là cư dân (vd ADMIN_CSKH ở tòa mình) tạo phản ánh từ menu cư dân sẽ đi nhánh "tạo hộ" thay vì "tự tạo" (sai kênh/ghi nhận). Cùng gốc lệch dữ liệu mà QA-11 sửa cho `/me`; đóng an toàn (fail closed), không lộ dữ liệu, nhưng kịch bản demo "duyệt cư trú → cư dân mới gửi phản ánh" vẫn hỏng. | FACT: `actor.loader.ts:30-57` chỉ đọc `role_assignment`; `admin.service.ts:371` cấm cấp RESIDENT thủ công và không module RES nào chèn dòng RESIDENT, nên cư dân mới không bao giờ có dòng đó; seed (`data.mjs:67,107-111`) có cả dòng RESIDENT lẫn residency nên tài khoản demo seed không lộ lỗi. ASSUMPTION: QA chưa thử tạo phản ánh bằng cư dân mới. | Sửa trong PR này hoặc follow-up ngay trước demo: quyết định "tự tạo" theo cư trú hiệu lực thay vì theo `role_assignment`, vd `const own = await this.enforcer.scopeFor(actor, 'ticket.create'); const onBehalf = own.kind === 'none'` (staff kiêm cư dân: tự tạo khi `unit_id` thuộc `own.ids`, ngược lại tạo hộ). Thêm ca test API: cư dân không có dòng role tạo ticket → 201. |
| RV-02 | Low | `apps/api/src/modules/res/people/residency.service.ts:104`, `res/space/space.service.ts:106`, `amn/booking.service.ts:561`, `res/vehicle/vehicle.service.ts:122`, `tkt/ticket.service.ts:260`, `qr/access-pass.service.ts:323`, `qr/move-request.service.ts:328`, `ntf/announcement.service.ts:654` | Cùng mẫu `actor.assignments.some(role === 'RESIDENT')`, nhưng chỉ ở nhánh "không có phạm vi" để chọn action khi ghi `authz.denied`. Với cư dân có cư trú hiệu lực thì `scopeFor` trả units nên không vào nhánh này; với cư dân đã hết hạn thì nhánh ghi audit theo action staff (`unit.read`…) thay vì `*_own`: vẫn 403, chỉ sai nhãn audit. | FACT: đọc từng đoạn code trên. | Follow-up: một helper chung (vd `isResident(actor)` dựa trên `ResidencyReader`) hoặc để ActorLoader tổng hợp grant RESIDENT từ cư trú hiệu lực (Policy vốn bỏ qua grant RESIDENT nên không đổi quyết định). Không chặn merge. |
| RV-03 | Low | `apps/api/test/auth/auth.test.ts:171-264` | Ca QA-11 hợp lệ với ràng buộc DB (đã đối chiếu: FK `(unit_id, building_id)`, maker≠checker `approved_by <> created_by`, `reject_reason` cho rejected, `approved_by` cho active, exclusion chỉ áp `owner` — ca dùng `tenant`; `role_assignment` scope `unit` có `unit_id`, FK unit; clock `2026-11-02T03:00Z` → ngày VN 2026-11-02; test dùng `AppModule.forRoot` nên reader là `PgResidencyReader`). Thiếu: (a) tài khoản staff kiêm cư dân (hợp nhất `staffRoles` + RESIDENT, thứ tự), (b) hai quan hệ cùng một căn (Map khử trùng lặp). | FACT: migration `20261031140000_res_person_residency.sql`, `20261030180000_auth_iam.sql`, `20261031130000_res_unit.sql:26-28`. ASSUMPTION: chưa chạy, CI quyết định. | Tùy chọn: thêm một khẳng định staff+cư dân vào ca hiện có (gán thêm một vai building cho `account`). |
| RV-04 | Low | `apps/web/src/features/fee/FeeBatchPage.tsx:~241` và đoạn `hasMore` | Nhánh BQT hiển thị `mã kỳ {period_id} · mã tòa {building_id}` là id số thô, khó đọc với BQT; chỉ 50 lô mới nhất, có thông báo nhưng không có "tải thêm". Không lộ dữ liệu: server `batch.service.ts:168-190` giới hạn BQT ở trạng thái `pending_bqt/approved/issued` trong phạm vi grant. | FACT: diff; `visibility()`. | Follow-up UX: nếu DTO lô có/được thêm mã kỳ, tên tòa thì hiển thị; hoặc lọc mặc định `status=pending_bqt` cho BQT để danh sách ngắn và đúng việc cần làm. Không cần thêm quyền đọc. |
| RV-05 | Low | `apps/web/src/features/fee/FeeBatchPage.tsx` effect `/fee-batches` (`.catch`) | Khi GET lỗi (vd 403 do bước BQT tắt, D-018), `loaded` vẫn `false` nên `DataRegion` giữ trạng thái loading song song với thông báo lỗi. Có sẵn từ trước cho nhánh scoped, nay BQT cũng gặp. | FACT: diff (catch chỉ `setProblem`). ASSUMPTION: `DataRegion` không tự ẩn spinner khi có problem. | Trong `.catch` đặt `setLoaded(true)` hoặc truyền trạng thái lỗi cho `DataRegion`. |
| RV-06 | Low | `apps/web/src/app/RoleShell.tsx:95`, `apps/web/src/pwa/runtime.ts:105` | Người từng là cư dân (hết cư trú) và không có vai nào: `!role` nên vẫn thấy liên kết `/history` (RS-23 giữ được); Policy `HISTORY` vẫn cho quan hệ active/ended. Nhưng người từng là cư dân và **là nhân viên** thì không thấy liên kết `/history` (vai mặc định là staff). PWA cache `/auth/me` có thể giữ menu cư dân cũ khi offline; server vẫn từ chối. Cả hai có từ trước, PR không làm xấu đi. | FACT: code RoleShell; policy.service.ts:108-113, 136-141. | Không chặn merge; ghi nhận follow-up nếu RS-23 yêu cầu lịch sử cho cả nhân viên từng cư trú. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Đọc `ticket.service.ts`: không có dòng vai thì `every()` đúng, đi nhánh làm hộ, 403 | Sửa: nhân viên làm hộ trừ khi là căn của mình (theo `scopeFor` `ticket.create`); thêm ca test trong `tickets.test.ts` (CI chạy) |
| RV-02 | DEFER | Chỉ lệch nhãn hành động trong audit từ chối, quyền vẫn chặn | Việc theo sau |
| RV-03 | DEFER | Ca nhân viên kiêm cư dân đã có ở test ticket mới; ca hai quan hệ cùng căn chưa có | Việc theo sau |
| RV-04 | DEFER | Vai không được đọc danh mục; thêm quyền là ASK; 50 lô đủ cho demo | Ghi trong PR |
| RV-05 | DEFER | Hành vi có sẵn trước PR | Việc theo sau |
| RV-06 | DEFER | Hành vi có sẵn trước PR | Việc theo sau |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |
| RV-02 | | |
| RV-03 | | |
| RV-04 | | |
| RV-05 | | |
| RV-06 | | |

## Needs the user
- Không có mục chạm APPROVED/bảo mật/chi phí. RV-01 là chọn phạm vi: sửa ngay trong PR #199 hay PR follow-up. **Mặc định:** sửa trong PR #199 (cùng gốc QA-11, một dòng logic + một test), vì demo cư dân mới gửi phản ánh sẽ 403.

## Checkpoint
Done: review tĩnh PR #199 ở `fe08579`, 0 High, 1 Medium, 5 Low. Quyết định: không có. Câu hỏi mở: RV-01 sửa trong PR hay follow-up. Bước tiếp: tác giả trả lời bảng Author response; CI `checks` phải xanh (ca QA-11 chưa chạy cục bộ).
