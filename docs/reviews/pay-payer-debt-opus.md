# Review — PAY payer links (FR-RES-16) + debt history (FR-RES-07) (Claude opus-architect, 13/11/2026)

**Scope:** `db/migrations/20261113130000_pay_payer_link.sql`; `apps/api/src/modules/pay/payer-link.{service,controller,dto}.ts`;
`debt.service.ts` (`debtHistory`), `debt.controller.ts`, `debt.dto.ts`, `pay.files.ts`, `pay.module.ts`;
`res/space/residency-history.reader.ts`; `apps/api/test/pay/payer-link.test.ts` (đọc, không chạy lại).
So với: api-contract §8 (dòng `payer-links`, `debt-history`), security-design §3 bước 5–7 và bảng quyền "Xác minh người nộp tiền",
§20 (`history.read_own`), SRS FR-RES-16/FR-RES-07, DBML `payment_payer_link`, mẫu `adjustment.service.ts`, `asset.service.ts`.
**Branch + commit SHA reviewed:** `claude/pay-payer-debt@f27db60`.
**Not reviewed:** file sinh (`schema.ts`, `openapi.json`); `GET /me/history` (chưa có trong PR, nên liên kết approved chưa được ai tiêu thụ).

## Findings
| ID | Severity | Location | Finding | Evidence | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | payer-link.service.ts:155-161, 220-235 | Khi bật bước BQT (D-018, `bqtStepEnabled`), `approvals.create` thêm bước 2 `BQT_REP`. BQL duyệt bước 1 → `chainApproved=false`, link vẫn `pending`. Lần verify sau: BQL gặp bước 2 → `decide` trả 403 (thiếu vai trò `BQT_REP`); BQT_REP không có `payment.payer_verify` (grants.ts:126) → 403. Link treo `pending` vĩnh viễn, và khóa `payment_payer_link_open_key` chặn đề nghị lại cùng cặp; không có đường rút. | FACT: pg-approval.service.ts:117-120, 200-202, 285; grants.ts:126. FR-RES-16 chỉ nêu Trưởng/phó BQL xác minh. Mặc định BQT tắt nên hiện chưa lộ (latent). | Theo tiền lệ asset.service.ts:278-285: khi approved mà `!chainApproved` thì `cancelPending` bước BQT kèm lý do rồi đặt `approved`. Thêm test bật BQT. |
| RV-02 | Medium | file.service.ts:251-253 (không có resolver cho purpose `evidence`) | Sau `claim`, chứng từ không ai mở được: chưa module nào đăng ký `FileAccessRegistry` cho `evidence`, và nhánh người tải lên chỉ đúng khi tệp chưa được tham chiếu. Trưởng BQL phải "xác minh kèm chứng từ" mà không xem được chứng từ → xác minh hình thức; người đề nghị cũng mất quyền xem. | FACT: grep `access.register` chỉ có tkt/ntf/mnt. Cùng lỗ hổng tồn tại sẵn với `payment_txn.evidence_file_id`. | Trong PayModule đăng ký resolver `['evidence']`: đọc được khi tệp là `evidence_file_id` của một link mà `mayRead` (cùng luật `get`) cho phép; cân nhắc thêm nhánh cho chứng từ phiếu thu (`payment.record` cùng tòa). Thêm test tải tệp bởi BQL A = 200, BQL B = 404. |
| RV-03 | Low | payer-link.service.ts:354-362 | `receipt()` chỉ kiểm `kind='receipt'`; phiếu thu đã bị đảo (có dòng `reversal` với `reverses_txn_id`) vẫn đề nghị và xác minh được, sau này lộ ra trong lịch sử như "giao dịch đã xác minh". Test 271 chỉ phủ chính dòng reversal. | FACT: code; payment_txn migration dòng 43. | Từ chối (409/422) khi phiếu đã đảo; hoặc ít nhất trả cờ `reversed` cho BQL. |
| RV-04 | Low | migration:22-23 | Khóa duy nhất theo (txn_id, person_id) cho phép nhiều người khác nhau cùng được xác minh là người nộp một phiếu. SRS nói "người nộp" (số ít). | ASSUMPTION: luật nghiệp vụ chưa xác minh. | Hỏi người dùng; mặc định: một liên kết `approved` mỗi phiếu (unique `txn_id` WHERE status='approved'). |
| RV-05 | Low | payer-link.service.ts:123-125; residency-history.reader.ts:25-32 | `personExists` không ràng buộc tòa/căn: KT tòa A dò được `person.id` của mọi tòa (422 vs 201) và có thể gắn người không từng ở căn của phiếu (liên kết vô hiệu với `history.read_own`). | FACT: code. Tác hại nhỏ (chỉ id). | Đòi người có quan hệ (active/ended) với `t.unit_id` (hoặc cùng tòa nếu phiếu chưa định danh); cùng một mã lỗi. |
| RV-06 | Low | payer-link.service.ts:306-317 | Lọc theo `requested_by` làm sau `limit` → KT/TQ có thể nhận trang rỗng/thiếu kèm `next_cursor`; `view()` gọi `listForSubject` từng dòng (N+1, ≤ MAX_LIMIT). | FACT: code. | Khi actor không có scope verify ở tòa nào: thêm `l.requested_by = actor` vào SQL. N+1 chấp nhận được ở quy mô 2 tòa. |
| RV-07 | Low | payer-link.service.ts:261-275 vs api-contract dòng 154 | Hợp đồng ghi "BQL: bản chờ cùng tòa"; code cho BQL đọc mọi trạng thái trong tòa. Vẫn đúng phạm vi tòa, không rò; chỉ lệch văn bản. | FACT. | Sửa câu hợp đồng (bản đã quyết cần cho tra cứu) hoặc thêm lọc; mặc định sửa hợp đồng. |

**Đã kiểm, không thấy lỗi:** không có tác động tiền/sổ cái (chỉ ghi `payment_payer_link`, `approval_request`, `audit_log`, idempotency, `file_object.retention_until`); trigger chặn đổi cột khác `status`, chặn quay lại `pending`, chặn xóa, chèn chỉ `pending`; GRANT chỉ `UPDATE(status)`. Duyệt hai lần → khóa dòng + `APPROVAL_NOT_PENDING` 409. Maker ≠ verifier qua dịch vụ duyệt chung (test 333). Tòa khác → 404, sai vai trò → 403. Idempotency claim sau authorize, hash gồm txn/person/file. Claim chứng từ đúng chủ, đúng purpose, đúng tòa, chưa dùng. DTO/audit chỉ có id, không tên/liên hệ. `debt-history`: `receivable.read` theo tòa của căn, chỉ đọc, không PII, cư dân bị 403 (đọc qua `/receivables`).

## Author response
| ID | Decision | Reason | Action |
|---|---|---|---|
| RV-01 | Fixed | BQT step làm link kẹt pending | `cancelPending` bước BQT khi BQL duyệt (như asset); test BQT bật |
| RV-02 | Fixed | Người xác minh không mở được chứng từ | `FileAccessRegistry` purpose `evidence`: BQL (`payer_verify`) hoặc người đề nghị (`payer_link_read`) của chính link; test tải tệp. Chứng từ phiếu thu/điều chỉnh vẫn chưa có luật đọc (khoảng trống có từ trước, đề nghị lát riêng) |
| RV-03 | Fixed | Phiếu đã đảo vẫn liên kết được | 409 `PAYMENT_ALREADY_REVERSED` khi tạo đề nghị (chưa có test riêng: cần dựng đảo qua luồng điều chỉnh) |
| RV-04 | Fixed (mặc định) | Một người nộp xác minh mỗi phiếu | unique index một dòng approved mỗi txn + 409 `PAYER_ALREADY_VERIFIED`; chờ người dùng xác nhận |
| RV-05 | Deferred | Dò person.id giữa tòa | Low; person là danh bạ cấp dự án, cần quy tắc SRS về ai được liên kết |
| RV-06 | Fixed | Lọc "của mình" sau limit | chuyển vào SQL; N+1 approval theo dòng giữ nguyên (≤100/trang) |
| RV-07 | Deferred | BQL đọc mọi trạng thái | superset của "bản chờ", cùng tòa; đề nghị cập nhật chữ api §8.6 qua CR-A |

## Needs the user
- RV-04: một phiếu thu có thể có nhiều người nộp được xác minh không? Mặc định: không (một link approved mỗi phiếu).
- RV-02: ai được xem chứng từ phiếu thu/liên kết? Mặc định: người có `payment.payer_link_read` (theo luật đọc của link) và `payment.record` cùng tòa.

## Checkpoint
Done: review đọc tĩnh tại f27db60. Không High. Next: tác giả sửa RV-01, RV-02 (Medium) trước merge theo D-110; Low có thể hoãn có ghi chú.

## Re-check
**Re-checked at:** `claude/pay-payer-debt@1fac989` (sửa ở c9d62fc, gộp `main` có S08-5). Đọc tĩnh `git diff f27db60 c9d62fc` và tệp tại head; CI PR #164 xanh (checks, chromium); test không chạy lại.

| ID | Verdict | Evidence |
|---|---|---|
| RV-01 | Resolved | `verify`: approved mà `!chainApproved` thì `approvals.cancelPending` (lý do bắt buộc, khóa dòng, cùng tx), rồi link `approved`; khớp tiền lệ asset. Test "closes the request when the BQT step is on" bật `BqtStepFlag` + `ApprovalSettingsPort`. |
| RV-02 | Resolved | `pay.files.ts` đăng ký resolver `['evidence']`: tìm link theo `evidence_file_id`, cho phép khi `payment.payer_verify` cùng tòa hoặc (người đề nghị và `payment.payer_link_read`). Registry gộp nhiều resolver cùng purpose (bất kỳ cái nào true), nên không tranh chấp với module khác. Test: BQL A, người đề nghị ≠ 404; KT khác và BQL B = 404. Ghi chú Low: test chỉ kiểm `not 404` (tệp không có byte); chú thích nói "or record payments there" nhưng code không có nhánh `payment.record` (đúng với phạm vi đã nêu trong Author response). |
| RV-03 | Resolved (thiếu test) | 409 `PAYMENT_ALREADY_REVERSED` khi tạo đề nghị. Còn Low: không kiểm lại ở `verify` (phiếu bị đảo sau khi đề nghị vẫn duyệt được); test có thể chèn dòng `reversal` trực tiếp bằng pool owner, không cần luồng điều chỉnh. |
| RV-04 | Resolved (mặc định, chờ người dùng) | Unique index `payment_payer_link_approved_key (txn_id) WHERE status='approved'` + map 409 `PAYER_ALREADY_VERIFIED`; lỗi xảy ra sau `decide` nhưng cùng tx nên bước duyệt rollback, link thứ hai vẫn `pending` (test kiểm). Hai lần duyệt đồng thời trên hai link của cùng phiếu: index chặn ở commit, an toàn. |
| RV-05 | Deferred (chấp nhận) | Low, chỉ lộ id. |
| RV-06 | Resolved | Lọc `requested_by` / `building_id IN verifyIds` trong SQL trước `limit`. |
| RV-07 | Deferred (chấp nhận) | Lệch chữ hợp đồng, không rò. |

**Mới:**
| ID | Severity | Location | Finding | Suggested change |
|---|---|---|---|---|
| RV-08 | Medium (chặn merge, quy trình) | `db/migrations/20261113110000_pay_payer_link.sql` | `main` đã có `20261113120000_mtr_catalogue_write.sql` (#158), nhánh chưa gộp. `db/tools/migrate.mjs` chạy `checkOrder: true`: DB đã áp migration 120000 (staging, máy dev theo `main`) sẽ từ chối migration 110000 đứng trước. FACT: `git log origin/claude/pay-payer-debt..origin/main`, migrate.mjs dòng 50. | Rebase/gộp `main`, đổi tên migration sang mốc sau `20261113120000`, chạy lại `db:types`, `openapi`, `api:client` (AGENTS.md § S02…S19). |

**Đã kiểm, không thấy lỗi mới:** gộp S08-5 không chạm luồng liên kết (không ghi tiền/sổ cái; `pay.module.ts` khai đủ provider); quyền theo tòa giữ nguyên (resolver và list dùng cùng `PolicyPort`/scope); không race tiền vì liên kết không đổi số dư.

**Kết luận:** RV-01, RV-02 (Medium) đã đóng. Còn một Medium mở: RV-08 (thứ tự migration) phải sửa trước merge. Low còn lại có thể hoãn.

## Checkpoint (re-check)
Done: re-check tại 1fac989. Open: RV-08 (Medium) trước merge; câu hỏi RV-04/RV-02 vẫn chờ người dùng (mặc định đã áp). Next: tác giả rebase + đổi tên migration, CI xanh, rồi merge theo D-110.
