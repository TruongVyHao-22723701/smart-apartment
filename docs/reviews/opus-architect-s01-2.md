# Review — T08-S01-2 cá nhân, quan hệ cư trú, `ResidencyReader` thật (Claude opus-architect, 31/10/2026)

**Scope:** PR #81. `db/migrations/20261031140000_res_person_residency.sql`; `apps/api/src/modules/res/people/` (`residency.service.ts`,
`person.service.ts`, `pg-residency.reader.ts`, `people.common.ts`, phần route của `people.controller.ts`, phần validate của `people.dto.ts`);
`apps/api/src/auth/auth.module.ts`, `apps/api/src/app.module.ts`; đối chiếu `policy.service.ts` (lọc `isEffective`), `pg-approval.service.ts`
(maker-checker), `audit.service.ts` (`redact`), `grants.ts`. Căn cứ: brief `slice-02-s01.md` §6 T08-S01-2, §7; data-model §4, §9;
security §9, §14 (NT-B/C/D5); api-contract §8.2; D-072, D-103, D-108; 9 PROPOSAL trong ghi chú tác giả (commit `3cc3070`, đã xóa ở `1596158`).
**Branch + commit SHA reviewed:** `claude/s01-2-people@1596158b5d3ffbc013a22511db1edb38648d7343`.
**Not reviewed (chưa kiểm):** `apps/api/test/res/people.test.ts` (chưa đọc nội dung ca test); `db/seed/seed.mjs` (chỉ lướt `data.mjs`);
`ALTER DEFAULT PRIVILEGES` của vai trò `sa_app`; `openapi.json`/client sinh; không chạy test hay CI lại. Hết lượt giữa chừng theo yêu cầu điều phối.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `residency.service.ts` `create` → `requireMutualNote` | Quy tắc "đồng sở hữu cần ghi chú ở **cả hai** bên" chỉ kiểm khi quan hệ **mới** có ghi chú. Ca lỗi: chủ X (có ghi chú, `active`) ở căn A-0101; HC tạo chủ Y **không** ghi chú, ngày chồng ⇒ service không gọi `requireMutualNote`, `EXCLUDE` bỏ qua dòng X (điều kiện `co_ownership_note IS NULL`) ⇒ Y được chèn. Kết quả: hai chủ chồng ngày, một bên không ghi chú, trái FR-RES-06 theo data-model §4 ("bắt buộc hai bên cùng có ghi chú là kiểm tra ở service"). | FACT: đọc mã (`if (values.co_ownership_note !== null) await this.requireMutualNote(...)`) và vị từ EXCLUDE trong migration. ASSUMPTION: test hiện có chưa phủ ca này (chưa đọc `people.test.ts`). | Với mọi `type='owner'`: nếu quan hệ mới không có ghi chú ⇒ từ chối khi có **bất kỳ** chủ `pending`/`active` chồng ngày (có hay không ghi chú); nếu có ghi chú ⇒ giữ kiểm hiện tại. Thêm ca test chiều ngược. |
| RV-02 | Medium | `residency.service.ts` `create` (giao dịch) | Kiểm tra ở service bị race: T1 tạo chủ không ghi chú, T2 đồng thời tạo chủ có ghi chú cùng căn/ngày. T2 không thấy T1 (chưa commit) nên qua `requireMutualNote`; dòng T2 có ghi chú nên không vào chỉ mục EXCLUDE ⇒ T1 cũng chèn được. Kết quả giống RV-01. (Hai chủ cùng **không** ghi chú thì EXCLUDE chặn đúng, 23P01 ⇒ 409.) | FACT: vị từ một phần của EXCLUDE; không có khóa nào trên `unit` trước kiểm tra. | Đầu giao dịch tạo chủ: `SELECT … FROM unit WHERE id = $1 FOR UPDATE` (tuần tự hóa tạo chủ theo căn), rồi mới kiểm RV-01. Không cần đổi schema. |
| RV-03 | Medium | `person.service.ts` `visible()`; PROPOSAL 2 | Nhân viên theo tòa thấy mọi `person` **chưa có quan hệ nào**. Theo seed, mỗi tài khoản có một `person` (data.mjs: "Every account has a person"), nhân viên không có quan hệ cư trú ⇒ HC tòa A `GET /persons` liệt kê và `GET/PATCH /persons/{id}` đọc/sửa họ tên, SĐT, email của **mọi nhân viên toàn dự án** (Quản trị HT, BQL tòa B, Kế toán…) và của người vừa được HC tòa B tạo nhưng chưa gắn căn; còn gắn được họ vào căn tòa A. Lộ PII chéo tòa, trái tinh thần NT-B3 và security §9 (HC chỉ thấy PII cư dân trong phạm vi). | FACT: đọc `visible()` và comment seed. FACT: `auth`/`platform` không đọc `person.email/phone` (grep), nên không thấy đường chiếm tài khoản. ASSUMPTION: chưa chạy thử với seed. | Mặc định đề xuất: loại khỏi nhánh "chưa có quan hệ" các `person` gắn với `user_account` có vai trò khác `RESIDENT`; người chưa gắn căn chỉ người tạo (theo `audit_log` `person.create`) hoặc vai trò toàn dự án thấy. Cần người dùng chốt PROPOSAL 2 (xem Needs the user). |
| RV-04 | Low | `residency.service.ts` `mapDbError` | Mọi `23514` đều báo `valid_to BEFORE_VALID_FROM`; nếu `residency_maker_checker_check`, `residency_rejected_reason_check` hay `residency_active_approved_check` bị kích hoạt, thông báo sai trường. `decide()` không qua `mapDbError` ⇒ vi phạm CHECK ở đó thành 500. Hiện khó xảy ra vì service kiểm trước. | FACT: đọc mã. | Ánh xạ theo `constraint` của lỗi PG; maker-checker ⇒ 403 `SeparationOfDutiesError`; bọc `decide()` bằng cùng hàm. |
| RV-05 | Low | `residency.service.ts` `decide`; `pg-approval.service.ts`; PROPOSAL 1 | "Ba lớp luôn bật" chỉ đúng một phần: lớp `ApprovalService` phụ thuộc `settings.separationOfDuties` (cấu hình, có đường waive); lớp DB chỉ phủ **duyệt** (`approved_by`), không phủ **từ chối** (bảng `residency` không lưu người từ chối). Lớp service là lớp vô điều kiện duy nhất cho reject. Không có lỗ hổng hiện tại (service ném `SeparationOfDutiesError` trước). | FACT: đọc `pg-approval.service.ts` dòng ~214–225 và migration. | Sửa comment/mô tả PR cho chính xác; giữ test NT-D5 cho cả approve và reject của người lập. Không cần cột mới. |
| RV-06 | Low | `residency.service.ts` `list` → `view(r, full)` | Kế toán có `unit.read` (grants) nên nhận bản `full`: `co_ownership_note`, `reject_reason`, `tenancy_registration_note`, `created_by`, `approved_by` (văn bản tự do). Đúng api-contract §8.2, nhưng data-model §9 chưa phân loại các cột này; Kế toán chỉ cần căn/loại/ngày. | FACT: `grants.ts` cấp `unit.read` cho ADMIN_CSKH, BQL_HEAD, ACCOUNTANT. | Đề xuất `full` chỉ khi caller có `residency.create` trong tòa; Kế toán nhận bản rút gọn. PROPOSAL, tác giả quyết. |
| RV-07 | Low | `person.service.ts` `create`; PROPOSAL 5 | `idempotency_key` chỉ lưu `{id}` (đúng), nhưng `requestHash(values)` là SHA-256 không khóa của `{full_name, phone, email}`; SĐT có không gian nhỏ ⇒ có thể dò ngược. | FACT: `requestHash` = `sha256(canonical(body))`. ASSUMPTION: hash được lưu trong bảng (chưa đọc `claim`). | Dùng HMAC với khóa máy chủ cho hash yêu cầu có PII, hoặc chấp nhận rủi ro cho dữ liệu tổng hợp và ghi vào open question. |

Kiểm không thấy lỗi (FACT, đọc mã): (1) duyệt: service chặn người lập vô điều kiện + CHECK `approved_by <> created_by`; NT-D5 HC gọi approve ⇒ 403 ở guard (`residency.approve` chỉ `BQL_HEAD`). (3) `create` lấy `building_id` từ `unit` đã lưu (NT-B5); căn/người ngoài phạm vi và không tồn tại cùng 404; `GET /residencies` bộ lọc chỉ thu hẹp, cư dân chỉ thấy quan hệ của chính mình (NT-B2/B6); `GET /persons/{id}` người khác ⇒ 404. (4) audit person qua `redact` (`{changed:true}`), audit residency chỉ `has_*`; logger không ghi body (comment `logger.params`). (5) `PgResidencyReader` trả mọi trạng thái, Policy lọc `isEffective` (`active` + ngày) ⇒ `pending`/`rejected` không có quyền (NT-C2); `auth` không import `res`, hợp đồng `ResidencyReader` không đổi, mặc định `NoResidencyReader` (đóng an toàn). (6) `GRANT SELECT, INSERT, UPDATE` (không DELETE); approve đồng thời: `FOR UPDATE` trên `residency` rồi chuỗi `approval_request` ⇒ người thứ hai 409; hai chủ không ghi chú đồng thời ⇒ EXCLUDE 23P01 ⇒ 409.

PROPOSAL 1–9: 1 xem RV-05; 2 đáng ngại, xem RV-03; 3 đúng hướng nhưng thiếu chiều ngược và race (RV-01, RV-02); 4 khớp `grants.ts` (`person.read` và `person.write` cùng vai trò); 5 xem RV-07; 6, 7, 8, 9 chấp nhận được.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Tái hiện bằng đọc mã; sửa `requireMutualNote` chạy cho mọi chủ, hai chiều (ghi chú hai bên cùng có hoặc cùng không). Thêm ca test chiều ngược trong `people.test.ts` (NT-C3); `npm test` 206/206 PASS. | Xong ở commit sau 1596158. |
| RV-02 | ACCEPT | Khóa dòng `unit` (`FOR UPDATE`) trước khi kiểm, trong cùng giao dịch. Kiểm bằng đọc mã; KHÔNG có test đồng thời tự động (NOT RUN). | Xong; test đồng thời để sau nếu cần. |
| RV-03 | ACCEPT | Người dùng chọn mặc định (D-113). Thêm `person.created_by` (migration S01-2 chưa merge, sửa tại chỗ), `visible()` cho nhân viên theo tòa: quan hệ trong tòa hoặc người chưa có quan hệ do chính mình tạo. Test mới trong `people.test.ts` (HC khác 404, hàng người không do mình tạo 404, BQL 200); `npm test` 206/206, test:authz 58/58. | CR nhỏ ghi `person.created_by` vào DBML (không sửa docs/design trong PR này). |
| RV-04 | ACCEPT (một phần) | `mapDbError` ánh xạ 23514 theo tên constraint (valid → `valid_to`, còn lại `body/CONSTRAINT`). `decide()` chưa bọc: service kiểm trước nên không đạt được, ghi nhận. | Bọc `decide()` để S01-3 nếu cần. |
| RV-05 | ACCEPT | Mô tả đúng hơn: service là lớp vô điều kiện cho cả duyệt và từ chối; DB chỉ phủ duyệt; `ApprovalService` phụ thuộc cấu hình. | Sửa mô tả PR. |
| RV-06 | DEFER | Đúng api-contract §8.2; thu hẹp bản `full` cho Kế toán là quyết định phạm vi dữ liệu. | Ghi open question, S01-4. |
| RV-07 | DEFER | Chấp nhận cho prototype (dữ liệu tổng hợp, D-022); HMAC khi có dữ liệu thật. Chưa đọc `claim` để xác nhận hash có lưu bảng. | Open question. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Re-check tại `claude/s01-2-people@44c5090`. `requireMutualNote` nay chạy cho mọi chủ: mới không ghi chú ⇒ 409 nếu có chủ chồng **có** ghi chú; mới có ghi chú ⇒ 409 nếu có chủ chồng **không** ghi chú; hai bên cùng không ghi chú ⇒ EXCLUDE. Test chiều ngược có trong `people.test.ts` (`p4` ⇒ 409). |
| RV-02 | YES | Khóa `unit` `FOR UPDATE` trước khi kiểm, trong cùng giao dịch. FACT: `TxRunner` dùng `db.transaction()` không đặt mức cô lập ⇒ READ COMMITTED mặc định (ASSUMPTION: DB không đổi `default_transaction_isolation`), nên giao dịch thứ hai chờ khóa rồi thấy dòng đã commit. Low còn lại: chưa có test đồng thời cho ca này. |
| RV-03 | YES | D-113: `visible()` chỉ cho người chưa có quan hệ khi `person.created_by = caller`; cột `created_by` (FK `user_account`, null cho seed) trong migration; test: HC khác 404, người của nhân viên (seed, null) 404, người chỉ ở tòa A với HC tòa B 404. Low còn lại: DBML `docs/design` chưa có cột `person.created_by` (D-113 ghi cần CR nhỏ). |

## Needs the user
- **RV-03 / PROPOSAL 2 (quyền riêng tư, phạm vi):** phạm vi xem/sửa `person` cho nhân viên theo tòa. Mặc định đề xuất: nhân viên theo tòa
  chỉ thấy người có quan hệ trong tòa mình hoặc người chưa gắn căn **không** phải nhân viên; người chỉ ở tòa khác do BQL toàn dự án gắn.
- **RV-07 (PII trong hash):** mặc định chấp nhận cho prototype (dữ liệu tổng hợp, D-022), ghi open question; HMAC khi có dữ liệu thật.

## Checkpoint
- Done: review mã PR #81 tại `1596158`; 3 Medium (RV-01, RV-02, RV-03), 4 Low.
- Decisions: không có; RV-03 chờ người dùng.
- Open questions: RV-03, RV-07; chưa kiểm `people.test.ts`, `seed.mjs`, default privileges.
- Next: tác giả trả lời từng dòng, sửa RV-01/02 (+ test chiều ngược và đồng thời), opus re-check.
