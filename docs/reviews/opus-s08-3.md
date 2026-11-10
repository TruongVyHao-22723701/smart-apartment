# Review — T08-S08-3 đảo/chuyển/hoàn tiền (Claude opus-architect, 10/11/2026)

**Scope:** `git diff origin/main...HEAD`: `apps/api/src/modules/pay/{payment-correction.ts, ledger.service.ts (assessCreditReversal,
creditReversalCheck, reversePaymentLines, postRefund, netCharge), adjustment.service.ts (requestReversal, requestRefund,
createRequest, approve/apply), ledger.reconciler.ts, refund.controller.ts, adjustment.dto.ts}`, migration
`db/migrations/20261110130000_pay_reversal_refund.sql`, test `apps/api/test/pay/{credit-reversal,reversal}.test.ts` (đọc tên ca
và ca 12, 13, song song, move). Đối chiếu data-model §5.3, §5.3.1 (13 ca), §5.3.2, §5.4, §6; api §9.4a; RC-01…RC-07
(`opus-g3-rv-01-recheck.md`); handoff-s08-3 mục "Bắt buộc".
**Branch + commit SHA reviewed:** `claude/s08-3-move-payment@0d48989` (worktree đang ở nhánh cục bộ `s08-3-s2`, cùng SHA).
**Not reviewed:** không chạy test DB (session chính đang dùng DB, theo yêu cầu); `openapi.json`/`schema.ts` (sinh tự động);
`approvals.decide`/`authorizeDecision` (có từ S08-1, không đổi); RC-05 (CACHE của sequence `ledger_entry.id`) không kiểm.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| S83-01 | Medium | `ledger.service.ts:620` (creditReversalCheck), `payment-correction.ts:179`; data-model §5.3.1 | Đảo/chuyển `T` khi phần đã gạch của `T` sau đó bị tái phân loại FR-PAY-17 (adjust_notice giảm dưới số đã thu) để lại **Dư có "ma"**. Ví dụ: thông báo 100.000, `T` thu 100.000 (allocation −100.000), điều chỉnh −20.000 ⇒ `adjustment` +20.000 trên receivable và `credit_in` +20.000 (`adjustment_id`, không `txn_id`). Đảo `T`: `C = 0`, `B − C = 20.000 ≥ 0` ⇒ cho qua; allocation đảo +100.000 ⇒ nợ còn 100.000 trong khi `netCharge` = 80.000, Dư có 20.000 vẫn còn (tiền này sinh từ `T` đã bị đảo). Ròng của căn đúng (100.000 − 20.000), nhưng 20.000 có thể **hoàn ra ngoài** qua `refund-requests` (mặc định "không tự bù Dư có sau đảo" khiến số này không tự triệt tiêu). Reconciler không bắt (không có bất biến nợ ≤ `netCharge`). §5.3.1 không nói tới ca này ⇒ lỗ hổng đặc tả, không phải sai mã so với đặc tả. | FACT: đọc mã `postNoticeAdjustment` (ledger.service.ts:440–446, tái phân loại không mang `txn_id`), `assessCreditReversal` chỉ lấy `N_T` theo `txn_id`; ca 12 trong test đảo một giao dịch **khác** (30.000), không phải giao dịch đã bị tái phân loại. Diễn biến số là ASSUMPTION (tính tay, chưa chạy). | Mặc định đề xuất (PROPOSAL, cần người dùng/kiến trúc chốt vì đổi quy tắc §5.3.1): dưới khóa căn, nếu một receivable mà `T` có allocation còn hiệu lực có `credit_in` tái phân loại còn hiệu lực ghi **sau** allocation đó ⇒ chặn 409 `CREDIT_ALREADY_APPLIED` (xử lý tay, cùng tinh thần D-081), cả lúc đề nghị và lúc duyệt. Thêm bất biến reconciler `receivable_over_net`: số dư receivable ≤ `netCharge` (luôn đúng khi chưa đảo; vi phạm đúng ở ca này). Thêm ca kiểm 15. |
| S83-02 | Low | `payment-correction.ts:165–174` | `before.unitId` đọc **trước** khóa và dùng để khóa; sau khóa đọc lại `t.unitId` nhưng không khẳng định `t.unitId === before.unitId`. Nếu khác, đảo chạy trên căn không giữ khóa. | FACT: không có so sánh. Thực tế khó xảy ra vì gán giao dịch chưa định danh chỉ một lần và `originPeriodId` chỉ có sau khi gán (ASSUMPTION, chưa đọc ràng buộc `payment_assignment`). | Thêm `if (t.unitId !== before.unitId) throw conflict('PAYMENT_CHANGED', …)` (rẻ, phòng thủ). |
| S83-03 | Low | `adjustment.service.ts:320–360` | Cho phép nhiều đề nghị đảo/chuyển `pending` cùng một `T` (test dòng 643 tạo a1, a2). Tiền vẫn đúng (khóa căn + `t.reversed` đọc lại + UNIQUE), nhưng đề nghị thua phải từ chối tay. | FACT: không có kiểm đề nghị đang chờ cùng `target_txn_id`. | Tùy chọn: 409 `PAYMENT_REVERSAL_PENDING` khi đã có `reverse_payment`/`move_payment` `pending` cho `T` (đọc dưới khóa căn `u`, đã giữ trong `assertCreditUntouched`). Giữ test song song bằng cách tạo đề nghị thứ hai qua fixture hoặc bỏ ca. |
| S83-04 | Low | `ledger.reconciler.ts` (khối `corrections`, lọc `a.unit_id = ANY(ids)`) | Với `move_payment`, `a.unit_id` = căn đích `v`; chạy reconciler chỉ cho `[u]` sẽ không kiểm phần đảo trên `u`. Không báo sai, chỉ thiếu phủ khi chạy theo căn. | FACT: điều kiện lọc. Chạy toàn bộ (`ids = NULL`) vẫn phủ. | Lọc thêm `OR EXISTS (SELECT 1 FROM ledger_entry x WHERE x.adjustment_id = a.id AND x.unit_id = ANY(ids))`. |
| S83-05 | Low | `adjustment.service.ts:296–302` | Resource của `authorizeObject` cho đề nghị đảo dùng `type: 'adjustment'`, `id: t.id` (id giao dịch). Hiện chính sách chỉ xét `buildingId`/`unitId` nên không lộ quyền, nhưng nhãn sai dễ gây nhầm khi Policy dùng `id`. | FACT: dòng mã; ASSUMPTION: Policy không đọc `id` cho `adjustment.request`. | Bỏ `id` hoặc đặt `type: 'payment_txn'` nếu Policy hỗ trợ. |

Đã kiểm, không có lỗi (FACT từ đọc mã):
- **Tiền:** đảo từng dòng còn hiệu lực của `T`, dấu ngược, `reverses_entry_id`, cùng `adjustment_id`, kỳ ghi sổ = kỳ chưa đóng sớm nhất từ kỳ gốc (FR-PAY-14); move ghi lại đủ `amount` ở căn đích (allocation + credit_in) trong cùng giao dịch; refund một dòng −amount, đọc lại Dư có dưới khóa (409). `netCharge` trừ đảo của dòng điều chỉnh và của `credit_in` tái phân loại (S81-02).
- **§5.3.1:** cặp gốc/đảo loại khỏi `N`/`K` (RC-03 đúng: dòng `reversal` không tính là dòng tiêu); FIFO gộp theo id (RC-06); lớp bảo vệ `B − C < 0` áp cả khi `C = 0` và ghi log chỉ id/số (RC-02). 13 ca + ca 14 có test.
- **RC-01:** `u = COALESCE(p.unit_id, a.unit_id)`; mọi dòng của `T` phải ở `u`; `C` tính không lọc căn rồi so khớp, lệch ⇒ 500 không ghi. **RC-07:** UNIQUE một phần `payment_txn_reverses_key` + `ledger_entry_reverses_key`; 23505 ⇒ 409 ở `approve` (dòng 624); trigger `payment_txn_kind_guard` kiểm đảo khớp gốc.
- **Khóa:** approve = idempotency → `adjustment FOR UPDATE` → kỳ shared (đọc lại `financialClosed`) → căn tăng dần (`lockUnits` sắp xếp, gọi lại là re-entrant); mọi dữ kiện quyết định đọc sau khóa. Hai approve cùng `T` tuần tự trên khóa `u`, người sau đọc `reversed` ⇒ 409. Hai move cùng `T` sang hai căn: thứ tự toàn cục tăng dần ⇒ không deadlock. `requestRefund`: `creditBalance` khóa căn **trước** khi đọc các hoàn `pending` ⇒ hai đề nghị song song không cùng giữ một số dư (422).
- **D-022/FR-PAY-16:** thông báo cư dân không có tên nhân viên, lý do, tên người nộp; căn nhận nhầm không biết tiền đi đâu (có test). Log lớp bảo vệ chỉ có id và số.
- **Authz:** phạm vi tòa ở đề nghị (đọc lại `t.buildingId` trong giao dịch), move chỉ cùng tòa và khác căn (422), tách lập/duyệt qua chuỗi duyệt hiện có (có test). Mặc định PROPOSAL đã áp (duyệt sau đóng sổ cùng chuỗi, move cùng tòa, `bank_transfer` + `HT-<id>`, không tự bù) nhất quán với mã.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| S83-01 | ACCEPT | Ca kiểm 15 trong `reversal.test.ts` tái hiện đúng số (100.000/80.000/20.000) và nay 409; biến thể còn giao dịch khác che phần tái phân loại (60.000 ≤ 80.000) vẫn cho đảo. | `creditReversalCheck`: sau FIFO/guard, mỗi receivable có allocation còn hiệu lực của `T` phải có `số dư sau đảo ≤ netCharge`, vượt ⇒ `blockedBy='reclassified'`, 409 `CREDIT_ALREADY_APPLIED` (`consumed_vnd` = phần vượt), cả lúc đề nghị và lúc duyệt (cùng hàm). Reconciler thêm `receivable_above_charge` (nợ > phí ròng). Quy tắc là PROPOSAL, ghi PR mục câu hỏi người dùng. |
| S83-02 | ACCEPT | Rẻ, phòng thủ. | `postReversal`: `t.unitId !== before.unitId` ⇒ 409 `PAYMENT_CHANGED`. |
| S83-03 | DEFER | Tiền đúng (khóa căn + đọc lại + UNIQUE); handoff yêu cầu test hai approve song song qua API trên hai đề nghị cùng T, chặn ở bước đề nghị sẽ bỏ đường đó. | Ghi PR "Next": cân nhắc 409 `PAYMENT_REVERSAL_PENDING` sau demo. |
| S83-04 | ACCEPT | | Khối `corrections` lọc thêm theo căn của các dòng của giao dịch gốc (`ledger_entry.txn_id = a.target_txn_id`). |
| S83-05 | ACCEPT | Policy của `adjustment.request` chỉ xét tòa/căn. | Bỏ `id` khỏi resource của đề nghị đảo/chuyển. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| S83-01 | | |

## Needs the user
- **S83-01 (quy tắc tiền, ngoài chữ §5.3.1):** đảo/chuyển một giao dịch mà phần đã gạch đã bị tái phân loại FR-PAY-17 thì làm gì?
  Mặc định: **chặn 409, xử lý tay** (giống D-081) + bất biến reconciler nợ ≤ `netCharge`. Phương án khác: tự đảo luôn dòng
  tái phân loại (D-083 cho phép đảo tái phân loại với cùng kiểm) — đúng hơn về sổ nhưng phức tạp khi nhiều giao dịch cùng trả
  một receivable.

## Checkpoint
Done: review tĩnh S08-3 tại `0d48989`. Không có High; 1 Medium (S83-01, lỗ hổng đặc tả), 4 Low. Theo D-110: còn Medium mở ⇒ chưa
merge cho tới khi S83-01 được sửa (theo mặc định) hoặc người dùng chấp nhận DEFER. Next: tác giả trả lời, thêm ca kiểm 15, re-check.
