# Review — T08-S08-2 thay thế thông báo chưa có thu (Claude opus-architect, 07/11/2026)

**Scope:** `db/migrations/20261107110000_fee_notice_replacement.sql`; `apps/api/src/modules/fee/replacement.service.ts`;
`apps/api/src/modules/pay/ledger.service.ts` (`replacementBlockers`, `reverseNoticeReceivables`); `notice.service.ts`
(view, visibility); `fee.controller.ts`; `apps/api/test/fee/replacement.test.ts`; đối chiếu `draft.job.ts`, `issue.job.ts`,
`batch.service.ts`, `adjustment.service.ts`, `payment.service.ts`, `pg-approval.service.ts`, `ledger.reconciler.ts`,
`20261105150000_pay_ledger.sql`, `20261106120000_fee_batch_notice.sql`, `grants.ts`; brief `docs/plan/handoff-s08.md`
§ "Brief S08-2"; api §9.6a; AF-003; D-075; SRS FR-PAY-12.
**Branch + commit SHA reviewed:** `claude/s08-2-notice-replace@d71b477` (base `origin/main@97146a8`).
**Not reviewed:** `openapi.json`, `apps/web/src/api/schema.ts` (sinh tự động), DBML views; không chạy test/CI (đọc mã).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận nhanh
0 High · 2 Medium · 7 Low. Phần tiền đúng: thứ tự khóa kỳ (shared) → căn → hàng thống nhất với điều chỉnh và
không tạo chu trình với ghi thu (chỉ khóa căn) hay chunk phát hành lô (lô → căn → hàng, không khóa kỳ tư vấn);
kiểm "chưa có thu" chạy lại dưới khóa căn trong cùng giao dịch phát hành, nên thu chen giữa duyệt và phát hành ⇒ 409
và rollback toàn bộ (FACT, test `replacement.test.ts:398`). Đảo: mỗi dòng còn hiệu lực (`charge`, hai chân
`credit_apply`) được đảo đúng tài khoản/receivable (trigger `ledger_entry_check_reversal` bảo đảm), số dư khoản cũ về 0,
Dư có chỉ tăng nên không thể âm; reconciler `credit_apply_unpaired` cộng cả bản đảo ⇒ cặp vẫn cân. Phát hành hai lần:
lần sau chờ khóa căn rồi gặp `status ≠ approved` ⇒ 409; cùng khóa ⇒ replay. Tách chỉ mục không mở đường cho hai bản
`issued` (UNIQUE `issued`) và không làm hỏng `draft.job`/`issue.job` (xem S82-09).

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| S82-01 | Medium | `replacement.service.ts:166-265`, `:302-333`, `:369-402`; migration `:33-36` | Bản thay thế "chết" không có lối ra. Khi bản cũ có thu hoặc có điều chỉnh sau khi đã lập nháp, bản thay thế (draft/pending/approved) không bao giờ phát hành được (409) nhưng cũng không hủy được (không có route; brief để "hủy nháp" ngoài phạm vi). Nó chiếm vĩnh viễn chỗ "một bản mở" của (căn, kỳ) và `fee_notice_replaces_key`, vẫn hiện trong hàng chờ kiểm/duyệt và với BQT (`approved`). `submit`/`review`/`approve` không kiểm lại "chưa có thu", nên người duyệt làm việc vô ích. | FACT: chỉ `issue` và `createDraft` gọi `assertReplaceable`; không có chuyển trạng thái nào sang `cancelled` cho bản riêng. | (a) Thêm `POST /fee-notices/{id}/cancel` cho bản riêng chưa phát hành (`draft…approved` → `cancelled`, lý do bắt buộc, audit, người lập hoặc `fee_notice.approve`; hủy chuỗi duyệt bằng `cancelPending`) — index đã loại `cancelled` nên lập lại được; (b) gọi `assertReplaceable` (đọc, không cần khóa tiền) trong `submit` và `approve` để báo sớm `NOTICE_COLLECTED`. Nếu không làm trong S08-2: ghi giới hạn trong PR và §9.6a. |
| S82-02 | Medium | `ledger.service.ts:416-441`, `:443-517`; brief "Mặc định (PROPOSAL…)"; SRS FR-PAY-12 | Quy tắc "bù Dư có không phải là thu" là quy tắc nghiệp vụ chưa kiểm chứng (mức ASK theo AGENTS.md). Dư có là tiền cư dân **đã nộp**; người đọc FR-PAY-12 ("đã có 1 khoản thu ⇒ không hủy") có thể coi khoản đã được bù là đã thu. Cơ chế kỹ thuật đúng và truy vết được (đảo `credit_apply` → Dư có quay lại → `applyCredit` bù lại theo FR-PAY-03), nhưng cư dân sẽ thấy khoản đã "trả bằng Dư có" bị đảo và bù lại. | FACT: mã coi chỉ `allocation` còn hiệu lực là "thu". ASSUMPTION: BQL chấp nhận cách hiểu này. | Giữ mặc định (đơn giản, cân sổ), nhưng ghi rõ PROPOSAL trong PR "Needs the user", thêm dòng vào api §9.6a đã có; ghi assumption bằng `declog.py add-assumption`. Phương án thay thế nếu người dùng từ chối: coi `credit_apply` còn hiệu lực là chặn (`collected`), chuyển sang điều chỉnh. |
| S82-03 | Low | `adjustment.service.ts:173-190` (request), `:497-500` (apply) | Đề nghị điều chỉnh đọc `status='issued'` không khóa căn; có thể commit ngay sau khi phát hành thay thế ⇒ đề nghị `pending` trên bản `replaced`, mãi mãi 409 `NOTICE_NOT_ISSUED` khi duyệt (phải từ chối tay). Không sai tiền. | FACT: `request` không gọi `lockUnits`; `replacementBlockers` không khóa bảng `adjustment`. | Trong `request` lấy khóa căn trước khi đọc `facts.status` (đúng thứ tự §6: không giữ khóa kỳ nên không vướng), hoặc chấp nhận và ghi trong handoff. |
| S82-04 | Low | `notice.service.ts` view (dòng ~246-269 sau diff) | `last_reject_reason` sắp theo round giảm rồi step giảm; khi bật BQT và bị trả ở **bước 1**, bước 2 bị hủy dây chuyền với lý do hệ thống "bước trước bị từ chối" ⇒ API trả lý do đó thay vì lý do thật. Test chỉ phủ trường hợp trả ở bước 2 (`replacement.test.ts:469`). | FACT: `pg-approval.service.ts` `decide` → `cancelRow(..., 'bước trước bị từ chối')`. | Ưu tiên dòng `rejected`; chỉ dùng `cancelled` khi `decided_by` là người rút (không phải hủy dây chuyền); thêm test trả ở bước 1 khi BQT bật. |
| S82-05 | Low | `replacement.service.ts:337-353`, `:369-402`, `:405-429` | Khi tách quyền tắt và người **lập** (khác người trình) kiểm/duyệt, không có audit `separation_disabled`; `decide` chỉ ghi khi trùng `requested_by` (người trình). | FACT: `pg-approval.service.ts` chỉ so `requested_by`/bước trước. | Khi `makers.includes(actor)` và tách quyền tắt: ghi audit `separation_disabled` (giống `decide`) trong review/approve/approveBqt. |
| S82-06 | Low | `replacement.service.ts:432-445` | `reject` chọn action theo `scopeFor` toàn cục; người có `approve` ở tòa A và chỉ `review` ở tòa B sẽ bị 403 khi rút ở tòa B. Cùng mẫu với lô. | FACT (đọc mã). | Chọn action theo phạm vi tòa của thông báo (thử `authorizeObject` lần lượt), hoặc để như lô và ghi chú. |
| S82-07 | Low | `ledger.reconciler.ts:30-154` | Reconciler không kiểm bất biến mới: khoản phải thu của thông báo `replaced` phải có số dư 0 và mọi `charge` đã đảo; (căn, kỳ) chỉ có một bộ khoản phải thu còn hiệu lực. Test hiện "reconciler = []" nên không bắt được lỗi đảo thiếu. | FACT. | Thêm mã vi phạm `replaced_notice_open` (JOIN `fee_notice_line`→`fee_notice.status='replaced'`, `balance ≠ 0` hoặc `charge` chưa đảo). Lưu ý PAY không được đọc bảng FEE (`deps:check`) — đặt kiểm này ở phía FEE hoặc qua view/port. |
| S82-08 | Low | `replacement.service.ts:221-245` | Dòng chép bỏ `source_correction_id` (chỉ giữ trong `basis`) để tránh chỉ mục `fee_notice_line_correction_key`; mọi truy vấn sau này tìm dòng chênh lệch theo cột sẽ trỏ vào dòng của bản `replaced`. | FACT. ASSUMPTION: chưa có truy vấn nào như vậy. | Ghi rõ trong data-model §5.3/§9.6a; hoặc đổi chỉ mục thành chỉ áp dụng cho thông báo chưa `replaced` (cần cột hoặc trigger, để sau). |
| S82-09 | Low | migration `:30-34`; `draft.job.ts:129-138` | Chỉ mục cũ "một bản sống" cũng chặn ở DB việc lô tạo nháp bên cạnh bản `issued`; nay chỉ còn kiểm ứng dụng (`live` đọc không khóa, danh sách trạng thái thiếu `approved`, `executeTakeFirst` không ORDER). Hiện vẫn an toàn vì một lô mỗi (tòa, kỳ) và bản thay thế luôn kèm một bản `issued` bị bỏ qua. | FACT: `fee_batch_period_building_key`; ASSUMPTION: không có luồng lô thứ hai cho cùng kỳ. | Thêm `'approved'` vào danh sách trạng thái trong `draft.job.ts` và comment lý do; tùy chọn CHECK/trigger "batch_id NOT NULL ⇒ không có bản issued khác cùng (căn, kỳ)". |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| S82-01 | ACCEPT | Đúng: nháp kẹt chặn chỗ bản mở và hàng duyệt. | Route `POST /fee-notices/{id}/cancel {reason}` (PROPOSAL, api §9.6a; `fee_notice.draft` hoặc `fee_notice.approve` trong tòa), hủy bước chờ, audit `fee_notice.cancel_replacement`. `submit`/`approve`/`approve-bqt` gọi lại kiểm "chưa có thu/không điều chỉnh" (`assertStillReplaceable`); `transition` khóa kỳ → căn trước khóa dòng (cùng thứ tự `issue`). Test mới. |
| S82-02 | ASK người dùng | Quy tắc nghiệp vụ chưa kiểm chứng. | Giữ mặc định (bù Dư có không tính là thu, đảo và bù lại), ghi ASK trong PR; coordinator hỏi người dùng trước khi merge. |
| S82-03 | DEFER | Không di chuyển tiền; đề nghị treo bị từ chối tay. | Ghi PR; S08-3/S08-5 có thể tự hủy đề nghị chờ khi thông báo bị thay. |
| S82-04 | ACCEPT | Đúng. | `last_reject_reason` ưu tiên dòng `rejected`; test BQT bật, trả ở bước 1. |
| S82-05 | ACCEPT | Đúng. | Audit review/approve/approve_bqt ghi `separation_waived` khi người lập/trình tự quyết lúc tách quyền tắt. |
| S82-06 | ACCEPT | Đúng. | `reject`/`cancel` chọn action theo phạm vi tòa của thông báo (`heldIn`). |
| S82-07 | ACCEPT (một phần) | PAY không đọc bảng FEE. | Reconciler thêm `reversed_receivable_open`: khoản có `charge` đã đảo phải còn số dư 0. |
| S82-08 | ACCEPT (tài liệu) | Chưa có truy vấn theo cột. | Ghi trong api §9.6a. |
| S82-09 | ACCEPT | Đúng. | `draft.job` thêm `approved` vào danh sách trạng thái. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| S82-01 | YES | `@c10d476`: route `cancel` (draft…approved → `cancelled`, lý do bắt buộc, `cancelPending`, audit) giải phóng cả `open_key` và `replaces_key` (cả hai loại `cancelled`); `submit`/`approve`/`approve-bqt` gọi `assertStillReplaceable`. `transition` nay khóa kỳ (shared) → căn → dòng `fee_notice` → `approval_request`: cùng thứ tự với `issue`; điều chỉnh khóa `adjustment`/`approval_request` của subject khác rồi kỳ → căn, không chung hàng nên không có chu trình. Test mới phủ 403/400/409 và chặn sớm `NOTICE_COLLECTED`. |
| S82-02 | — (ASK) | Không phải lỗi mã; chờ người dùng quyết. Không merge trước khi có trả lời hoặc người dùng chấp nhận mặc định. |
| S82-03 | DEFER (chấp nhận) | Không di chuyển tiền; ghi trong PR như tác giả nêu. |
| S82-04 | YES | Sắp ưu tiên `rejected` trong cùng vòng; test BQT bật, trả ở bước 1 ⇒ `Sai hạn`. |
| S82-05 | YES | `separation_waived` ghi trong audit review/approve/approve_bqt (chỉ tới được khi tách quyền tắt). Là trường trong audit hành động, không phải bản ghi `separation_disabled` riêng như `decide`: đủ truy vết. |
| S82-06 | YES | `heldIn` chọn action theo phạm vi tòa của thông báo (`all` hoặc `buildings` chứa tòa) cho `reject` và `cancel`. |
| S82-07 | YES | `reversed_receivable_open` (khoản có `charge` đã đảo mà số dư ≠ 0) đặt ở PAY, không đọc bảng FEE. |
| S82-08 | YES (tài liệu) | Ghi chú trong api §9.6a. |
| S82-09 | YES | `draft.job.ts:134` thêm `approved`. |

## Needs the user
- **S82-02 (quy tắc nghiệp vụ, ASK):** bù Dư có có tính là "đã thu" theo FR-PAY-12 không? Mặc định: **không** (đảo và bù lại), ghi PROPOSAL + assumption.
- **S82-01 (phạm vi):** thêm route hủy bản thay thế chưa phát hành trong S08-2? Mặc định: **có**, nhỏ, trong FR-PAY-12 ("hủy và phát hành thay thế"), không phải yêu cầu mới; nếu người dùng coi là ngoài SRS thì chỉ thêm kiểm sớm ở `submit`/`approve` và ghi giới hạn.

## Checkpoint
Done: review `d71b477`, 0 High / 2 Medium / 7 Low; re-check `c10d476`: S82-01, 04–09 đóng, S82-03 DEFER, S82-02 chờ người dùng. Decisions: không có. Open: S82-01, S82-02 cần trả lời trước merge
(D-110: không merge khi còn Medium mở). Next: tác giả điền "Author response", sửa S82-01 (ít nhất kiểm sớm) và ghi S82-02; reviewer re-check.
