# Review — L0B-1 quản trị tài khoản, vai trò, phạm vi (Claude / opus-architect, 31/10/2026)

**Scope:** PR #76, `git diff origin/main...HEAD`: `apps/api/src/auth/admin/**` (service, controller, DTO, test, README),
`apps/api/src/auth/password-change-flag.ts`, `auth.module.ts` (đăng ký), `apps/web/src/features/admin/AccountAdminPage.tsx`
(liếc nhanh). Đối chiếu: brief `slice-01-l0b.md` §3, §6 T08-L0B-1, §7; `queue-l0b.md` §3.3; api-contract §3, §8.1;
security-design §2, §3, §6, §8 (dòng 242), §13 (dòng 329), §14.2 NT-I1/I2/NT-F9b; ui-flows §4.9 UF-Q1; CR-004;
migration `db/migrations/20261030180000_auth_iam.sql`; `policy.service.ts`, `grants.ts` (chỉ đọc).
**Branch + commit SHA reviewed:** `codex/l0b-1-account-admin@fc094db22f5c9edb2f0b3c57ac97ce5e98238ee4`.
**Not reviewed / NOT RUN:** không chạy được suite admin (`vitest` chưa cài trong worktree review, `npx --no-install` từ chối);
không chạy `db:reset` theo chỉ thị (DB dùng chung). Các kết luận về hành vi dựa trên đọc mã + DDL, không phải kết quả chạy.
OpenAPI/`api:client` sinh lại và phần còn lại của FE không rà chi tiết.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| L1-01 | Medium | `admin.service.ts:231` (chỉ chặn tự đặt lại), `admin.service.ts:370-400` (`end`), `AccountAdminPage.tsx:405-410` (nút khóa bật cho chính mình) | Thiếu "bảo vệ quyền cuối cùng": SYSADMIN có thể tự khóa/`disabled` chính mình, tự kết thúc gán SYSADMIN của mình, hoặc khóa/kết thúc gán của SYSADMIN toàn dự án cuối cùng còn lại. Kết quả: không còn ai có `account.manage`/`role.assign`, chỉ khôi phục được bằng sửa DB tay | FACT: security §13 dòng 329 "Leo thang đặc quyền … chỉ SYSADMIN gán; audit; **bảo vệ quyền cuối cùng**". FACT: `patch` chỉ từ chối `reset && accountId === actor.userId`; `status` cho chính mình không bị chặn; `end` không đếm SYSADMIN còn lại | Trong cùng transaction: (a) `PATCH status≠active` và `DELETE roles` với `id = caller` ⇒ 403 `FORBIDDEN`; (b) trước khi khóa tài khoản / kết thúc gán SYSADMIN `global`, đếm tài khoản `active` còn gán SYSADMIN `global` hiệu lực (hôm nay và sau `valid_to` mới); nếu về 0 ⇒ 409 `STATE_CONFLICT`. Tuần tự hóa phép đếm bằng `pg_advisory_xact_lock` cố định cho mutation quản trị (khóa hàng caller+target không đủ khi hai cặp khác nhau chạy song song). Thêm test; FE tắt nút khóa với chính mình |
| L1-02 | Medium | `admin.service.ts:320-326, 340-350`; `admin.dto.ts:83-96`; migration `20261030180000_auth_iam.sql:4,49,55-59`; `AccountAdminPage.tsx:13-23, 503-530` | Gán vai trò/phạm vi sai dạng được chấp nhận: (a) `scope=unit` với `unit_id` bất kỳ — `role_assignment.unit_id` **chưa có FK** (bảng `unit` chưa tồn tại), nên id căn không tồn tại được ghi; cột identity sau này có thể trùng căn thật ⇒ quyền tiềm ẩn; (b) `scope=unit` kèm `building_id` tùy ý (mã không chặn, CHECK DB cho phép), Policy bỏ qua tòa; (c) `role_code=RESIDENT` ghi được nhưng Policy bỏ qua (`policy.service.ts:68`), là hàng "chết" gây hiểu nhầm; (d) SYSADMIN theo tòa/căn vô hiệu vì `account.manage`, `role.assign` là `P` (`grants.ts:26,140`). Test chỉ phủ tòa không tồn tại (`admin.test.ts:334-341`) | FACT: DDL và mã nêu trên. FACT: security §2 "staff: toàn dự án hoặc theo tòa; RESIDENT: quyền suy từ `residency`"; ui-flows §4.9 UF-Q1 "Gán vai trò + phạm vi tòa". ASSUMPTION: chưa vai trò staff nào cần phạm vi căn ở MVP | Ở L0B: chỉ nhận vai trò staff (loại `RESIDENT`) và `scope ∈ {global, building}`; `scope=unit` ⇒ 422 cho tới khi S01 thêm bảng `unit` + FK (ghi lại cho S01); vai trò mà mọi action đều `P` (SYSADMIN) chỉ nhận `global`. FE bỏ "Cư dân" và "Theo căn". Thêm test 422 cho từng ca |
| L1-03 | Medium | `admin.service.ts:386` | Không thu hồi ngay được một gán vai trò bắt đầu hôm nay hoặc trong tương lai: theo D-093 (`valid_to` tính bao gồm) và CHECK `valid_to >= valid_from`, `end` chỉ cho `validTo >= valid_from`. Gán nhầm (ví dụ SYSADMIN) cấp hôm nay vẫn hiệu lực hết ngày; phiên bị thu hồi một lần nhưng người được gán đăng nhập lại ngay và vẫn có quyền. Gán tương lai không hủy được. Đây chính là đường sửa sai sau một lần leo thang quyền | FACT: mã + CHECK DDL dòng 60; test NT-I2 (`admin.test.ts:304-316`) xác nhận vai trò còn hiệu lực ngày `valid_to`. Không có tài liệu nào mô tả cách hủy gán chưa hiệu lực | Cần người dùng chọn (xem "Needs the user"). Tối thiểu trong PR này: UI/README ghi rõ "muốn chặn ngay thì khóa tài khoản", và test cho ca đó |
| L1-04 | Low | `admin.service.ts:386` | `valid_to` lùi về quá khứ được (ví dụ gán từ 01/01, đặt `valid_to` = 01/03 khi hôm nay là 02/11): viết lại lịch sử "ai có vai trò gì ngày X". Audit có before/after nên truy được, nhưng giống `residency.retro_end` vốn là action riêng | FACT: không có so sánh với `clock.today()` | Giới hạn `validTo >= max(valid_from, today − 1)`; lùi xa hơn cần action/CR riêng |
| L1-05 | Low | `admin.service.ts:312-330` (`grant`) | SYSADMIN tự gán thêm vai trò nghiệp vụ cho mình (ACCOUNTANT, TREASURER…) để có quyền PII/tài chính mà ma trận không cho QT. Không có quy tắc tài liệu cấm; chặn tự gán cũng chỉ là rào yếu vì SYSADMIN có thể tạo tài khoản phụ + đặt lại mật khẩu + gán vai trò. Audit `role.assign` có ghi | FACT: không kiểm `accountId === actor.userId`. FACT: brief §6 nêu "SYSADMIN tự gán" là điểm leo thang. ASSUMPTION: không có quy tắc nghiệp vụ nào đã duyệt | Quy tắc nghiệp vụ chưa xác minh ⇒ hỏi người dùng (mặc định bên dưới) |
| L1-06 | Low | `admin/README.md` § Kiểm thử; `vitest.config.mts` | Suite tích hợp admin (NT-I1/I2, AUTH-RV-01, nghiệm thu chính của task) **không** chạy trong `npm test` lẫn CI; cổng merge dựa vào người review tự chạy | FACT: README tự ghi như vậy; brief §6 "Lệnh: lệnh chung; test tích hợp trên PG thật" | Trước merge: PR đính kèm log chạy suite. Sau đó (cần người dùng đồng ý phạm vi tệp): đưa suite vào cấu hình test/CI dùng chung |
| L1-07 | Low | `admin.service.ts:236-262` | SYSADMIN đặt lại mật khẩu của SYSADMIN khác rồi đăng nhập bằng mật khẩu tạm ⇒ hành động dưới danh nghĩa người kia. CR-004 C4-07 đã ghi nhận là rủi ro còn lại; audit `account.password_reset` có người thực hiện | SOURCE CLAIM: CR-004 C4-07 | Không sửa ở PR này; nếu người dùng muốn: đặt lại tài khoản SYSADMIN cần người thứ hai (để sau MVP) |

Đã kiểm, **không** thành finding (đọc mã, chưa chạy):
- Lõi Policy/Guard không đổi (diff không đụng `auth/policy/**`, `auth.guard.ts`); service gọi `PolicyPort.decide` với actor nạp lại trong transaction sau `FOR UPDATE` theo thứ tự id.
- Người không phải SYSADMIN hoặc SYSADMIN theo tòa: route bị `RequireAction` chặn (P-only), test NT-I1 phủ cả 6 endpoint (`admin.test.ts:135-159`).
- Đổi vai trò, kết thúc gán, khóa/mở khóa, đặt lại đều thu hồi tường minh mọi phiên trong **cùng** transaction (`revoke`); `ActorLoader` nạp vai trò mỗi request nên mốc `valid_to` qua đêm vẫn đúng.
- `DELETE …/roles/{rid}` chỉ `UPDATE valid_to`, không xóa hàng; lọc thêm `user_id` (404 khi lệch tài khoản, có test).
- Audit: `role.assign` chỉ chứa mã vai trò/phạm vi/ngày/`user_id`; `account.*` chỉ trạng thái; không mật khẩu/hash/`login_id`. Mật khẩu tạm chỉ trả một lần, `Cache-Control: no-store`, `PATCH` không dùng idempotency; test quét `audit_log`/`idempotency_key`/log.
- CR-004: không có cột/migration/guard `must_change_password`; chỉ có port `PasswordChangeFlag` + bản giữ chỗ, đúng queue §3.3. Gọi `require` trong transaction ở cả tạo và đặt lại (có test rollback).
- AUTH-RV-01: test phiên tạo cùng mốc `password_changed_at` bằng FixedClock (`admin.test.ts:203-255`).
- NT-A: `tests/authz/fixtures/system.json` đã có 10 hàng mỗi action `account.manage`, `role.assign`.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| L1-01 | ACCEPT | Đúng: security §13; kiểm bằng test `L1-01` (3 test, giao dịch rollback nên không đụng dữ liệu người khác) | `assertSysadminRemains` trong cùng giao dịch cho khóa/vô hiệu và kết thúc gán SYSADMIN toàn dự án (409 `STATE_CONFLICT`); `pg_advisory_xact_lock` cố định cho mọi mutation quản trị; FE tắt nút khóa với chính mình. Không dùng 403 cho tự khóa khi còn người khác (chỉ chặn khi về 0) |
| L1-02 | ACCEPT | Test `L1-02`: RESIDENT 422; SYSADMIN/BQT_REP theo tòa 422; unit không tồn tại 422 (FK 23503); unit kèm building_id 422; unit hợp lệ và building hợp lệ 201 | Service chặn RESIDENT, ép SYSADMIN/BQT_REP global, unit chỉ nhận `unit_id`. Tòa/căn tồn tại do FK vì `deps:check` cấm auth đọc bảng res. FE bỏ "Cư dân", khóa phạm vi tòa/căn cho vai trò toàn dự án |
| L1-03 | DEFER | Giữ D-093 (phương án A) | README mục "Giới hạn đã biết": muốn chặn ngay thì khóa tài khoản; xóa hàng gán chưa hiệu lực cần quyết định riêng |
| L1-04 | ACCEPT | Test `L1-04`: 2026-03-01 ⇒ 422, hôm qua ⇒ 200 | `end` yêu cầu `valid_to >= max(valid_from, hôm nay − 1)` (Clock), 422 |
| L1-05 | ACCEPT | Test `L1-05`: tự gán và tự kết thúc ⇒ 403 `SEPARATION_OF_DUTIES` (mã có sẵn ở api §3) | Chặn trong `grant` và `end` khi `accountId === actor.userId`; FE tắt nút |
| L1-06 | ACCEPT (một phần) | Không đổi cấu hình test/CI ở PR này | Lệnh: `cd apps/api && npx --no-install vitest run --config src/auth/admin/vitest.config.mts` ⇒ 1 file, 13/13 test pass; web `vitest run src/features/admin` 3/3. Đưa vào CI: PR riêng |
| L1-07 | REJECT | Rủi ro đã ghi nhận ở CR-004 C4-07 | Không sửa |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| L1-01 | YES | Kiểm tại `codex/l0b-1-account-admin@787e57df301a8e18251ab67e5f096d49991f3856`. `authorize` lấy `pg_advisory_xact_lock(7608001)` trước khóa hàng ở mọi mutation (create/patch/grant/end); `assertSysadminRemains` chạy sau UPDATE trong cùng giao dịch (patch: khi active ⇒ không active; end: SYSADMIN `global`, kiểm tại `max(valid_to + 1, hôm nay)`). An toàn đua vì `TxRunner` dùng mức cô lập mặc định READ COMMITTED (không cấu hình RR/SERIALIZABLE ở `platform/tx`, compose, migration), nên câu đếm sau khi chờ khóa thấy dữ liệu đã commit. Tự khóa khi còn SYSADMIN khác được phép (FE tắt nút); chấp nhận vì security §13 chỉ đòi giữ quyền cuối. Ghi chú Low còn lại: (a) test đua `mutual concurrent locks` đi qua khóa hàng caller+target trùng nhau, nên vẫn đạt khi bỏ khóa tư vấn; ca thực sự cần khóa tư vấn (hai SYSADMIN **cùng lúc tự khóa** chính mình, tập hàng rời nhau) chưa có test; (b) nếu sau này nâng mức cô lập lên RR thì snapshot có trước lúc chờ khóa, cơ chế này hỏng (cùng lưu ý như `file.service.ts:270`). Không chặn merge |
| L1-02 | YES | `grant`: `RESIDENT` ⇒ 422; `SYSADMIN`/`BQT_REP` khác `global` ⇒ 422; `unit` kèm `building_id` ⇒ 422; tòa/căn không tồn tại ⇒ 422 nhờ FK (sau khi merge main có `20261031130000_res_unit.sql:26-27` thêm FK `role_assignment.unit_id`). FE bỏ "Cư dân", khóa phạm vi về `global` cho SYSADMIN/BQT_REP. Vai trò staff theo căn vẫn nhận được (FK bảo đảm tồn tại); khác chữ ui-flows §4.9 "phạm vi tòa" nhưng không phải leo thang quyền, để S01 quyết |
| L1-03 | DEFER (chấp nhận tạm) | Theo mặc định (A) ở "Needs the user": giữ D-093, README ghi giới hạn và cách chặn ngay bằng khóa tài khoản. Vẫn chờ người dùng xác nhận (A) hay chọn (B)/(C) |
| L1-04 | YES | `end` yêu cầu `valid_to >= max(valid_from, hôm nay − 1)` theo `Clock`, 422; có test |
| L1-05 | YES (chờ người dùng xác nhận quy tắc) | `grant`/`end` với `accountId === actor.userId` ⇒ 403 `SEPARATION_OF_DUTIES` trước giao dịch; FE tắt nút. Quy tắc nghiệp vụ là mặc định đề xuất, cần người dùng xác nhận và ghi decision-log |
| L1-06 | Một phần | Reviewer tự chạy ở `E:\SmartApartment-fix76`: `npx --no-install vitest run --config src/auth/admin/vitest.config.mts` ⇒ 1 file, **13/13 pass** (31/10/2026). Suite vẫn ngoài CI; giữ mục "Needs the user" số 4 |
| L1-07 | Chấp nhận REJECT | Rủi ro còn lại đã ghi ở CR-004 C4-07; không cần sửa ở L0B-1 |

**Kết luận re-check:** không còn High; Medium L1-01, L1-02 đã sửa và kiểm; L1-03 (Medium) hoãn theo mặc định (A), chỉ còn chờ người dùng xác nhận, không chặn merge nếu người dùng chấp nhận (A).

## Needs the user
1. **L1-03 — hủy ngay gán vai trò chưa/vừa hiệu lực.** Phương án: (A) giữ D-093, ghi giới hạn và dùng khóa tài khoản để chặn ngay;
   (B) cho `DELETE` xóa vật lý gán có `valid_from > today` (chưa từng hiệu lực), audit giữ bản trước; (C) CR thêm cột `revoked_at` (migration làn A).
   **Mặc định: (A) cho L0B-1, (B) nếu người dùng đồng ý nới "không xóa hàng" chỉ cho gán tương lai.**
2. **L1-05 — SYSADMIN tự gán/tự kết thúc vai trò của mình** (quy tắc nghiệp vụ chưa xác minh). **Mặc định: cấm (403)**, mọi thay đổi vai trò của
   một SYSADMIN do SYSADMIN khác làm; ghi decision-log khi duyệt.
3. **L1-01** dựa trên security §13 (đã có trong thiết kế), không cần quyết định mới; chỉ cần người dùng biết hệ quả: với một SYSADMIN duy nhất,
   tài khoản đó không tự khóa được.
4. **L1-06** — đưa suite admin vào CI dùng chung (sửa tệp ngoài phạm vi task). **Mặc định: có**, ở PR riêng.

## Checkpoint
- Đã xong: review tĩnh PR #76 tại `fc094db`; 7 finding (0 High, 3 Medium, 4 Low).
- Quyết định: không có (chỉ đề xuất).
- Còn mở: 4 mục "Needs the user"; suite admin chưa được chạy bởi reviewer (NOT RUN).
- Bước tiếp: Codex trả lời từng finding trong tệp này, sửa L1-01/L1-02 (và L1-03 theo lựa chọn), đính log chạy suite admin; reviewer re-check.
