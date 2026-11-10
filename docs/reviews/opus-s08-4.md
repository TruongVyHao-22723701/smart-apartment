# Review — T08-S08-4 đính chính chỉ số đã khóa (Claude opus-architect, 10/11/2026)

**Scope:** `git diff c9c10d8..HEAD` của `db/migrations/20261110120000_mtr_reading_correction.sql`,
`apps/api/src/modules/fee/correction-approval.service.ts`, `fee.calculator.ts` (`water()`), `draft.job.ts`,
`pay/correction-posting.ts`, `pay/ledger.service.ts` (`netCharge`, `receivablesOfLines`, `postNoticeAdjustment`),
`mtr/correction.gate.ts`, `mtr/correction.service.ts`, `mtr/consumption.reader.ts`, `mtr/reading.service.ts`; danh sách
ca của `apps/api/test/fee/correction.test.ts`; các điểm lấy khóa khác (`payment.service`, `adjustment.service.apply`,
`replacement.service`, `issue.job`, `queue.service`, `platform/approval/pg-approval.service.ts decide`); SRS FR-MTR-07/09,
FR-PAY-11…16; D-068, D-077, D-127; plan §6 S08 dòng "Rủi ro / dự phòng"; api §8.4a.
**Branch + commit SHA reviewed:** `claude/s08-4-final@87748286` (base `main@c9c10d8`).
**Not reviewed:** tệp sinh (`openapi.json`, `schema.ts`), DBML, controller/DTO chi tiết, UI; không chạy test (tác giả báo 12 ca
qua); không đọc CR-001 §5 gốc (dựa vào D-077/D-068 qua `declog.py show`). S08-5 (đóng sổ, khóa exclusive) chưa có code.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| S84-01 | Medium | `fee/correction-approval.service.ts:122-127`; `mtr/correction.service.ts:320-338` | Khóa ngược chiều (ABBA) giữa duyệt và từ chối cùng một đính chính. Duyệt: `approvals.decide` khóa `approval_request` FOR UPDATE → `markApproved` khóa dòng `meter_reading_correction` FOR UPDATE. Từ chối: khóa dòng đính chính FOR UPDATE trước → `decide` khóa `approval_request`. Hai Trưởng/phó BQL bấm cùng lúc ⇒ PG báo deadlock 40P01, không được ánh xạ ⇒ 500. Tiền không sai (một giao dịch rollback) nhưng là lỗi 500 trên đường tiền và không có test. | FACT: đọc code `pg-approval.service.ts:180-188` (FOR UPDATE chuỗi round), `correction.gate.ts:219` (FOR UPDATE dòng đính chính). | Thống nhất thứ tự dòng đính chính → approval_request: trong `approve` gọi `corrections.find(tx, id, true)` (FOR UPDATE) ngay sau `lockMeter` (dòng 111) và trước `decide`; `markApproved` khóa lại là no-op. Thêm test `Promise.all([approve, reject])` ⇒ đúng một 200 + một 409 `NOT_PENDING`/`APPROVAL_NOT_PENDING`, reconciler = []. |
| S84-02 | Medium | `fee/correction-approval.service.ts:238-244` (+ `pay/adjustment.service.ts:480-500`) | Δ chỉ tính điều chỉnh **đã ghi sổ**; một điều chỉnh S08-1 `adjust_notice` còn `pending` (chờ BQL/BQT) trên cùng thông báo nước không được tính. Ví dụ: KT đề nghị −30.000 vì sai chỉ số (chờ BQT), KY đề nghị đính chính; BQL duyệt đính chính ⇒ ghi −40.000 đủ; sau đó BQT duyệt −30.000 ⇒ giảm tổng −70.000 (trùng). Trái tinh thần D-068 "chống ghi chênh lệch trùng". | FACT: `netCharge` đọc `ledger_entry` (chỉ bút toán đã ghi); `apply()` S08-1 không xét đính chính. ASSUMPTION: KT và KY có thể cùng phát hiện một lỗi (luồng nghiệp vụ hợp lý, chưa có trong SRS). | Dưới khóa căn, nếu tồn tại `adjustment` `status='pending'` có `target_notice_id = issued.id` (hoặc `target_receivable_id` thuộc dòng nước) ⇒ 409 `ADJUSTMENT_PENDING` ("xử lý điều chỉnh đang chờ trước"). Đối xứng với `replacementBlockers` (đã coi pending là chặn). Ghi là PROPOSAL trong PR; thêm 1 test. |
| S84-03 | Medium | `pay/correction-posting.ts:72-109`; api §8.4a | Bút toán chênh lệch được tạo `pending` rồi `approved` ngay, không có `approval_request`; khi tòa **bật bước BQT** (FR-PAY-13 "Trưởng/phó BQL, sau đó BQT nếu bật") thì Δ của đính chính bỏ qua BQT, kể cả số tiền lớn. FR-MTR-07 chỉ nêu BQL duyệt đính chính, FR-PAY-13 nêu BQT cho điều chỉnh ⇒ hai FR giao nhau, SRS không nói rõ. | FACT: SRS dòng FR-MTR-07, FR-PAY-13; code không đọc cấu hình BQT. Quy tắc nghiệp vụ chưa kiểm chứng ⇒ ASK. | Không tự quyết. Mặc định đề xuất: giữ BQL-only (FR-MTR-07 là quy tắc riêng, D-068 "BQL duyệt"), ghi rõ trong PR "Constraint delta: none, PROPOSAL" và audit `separation_waived`/`bqt_bypassed: true`. Phương án khác (nếu người dùng chọn): khi BQT bật, sinh `approval_request` bước BQT cho adjustment và chỉ ghi sổ khi BQT duyệt. Xem § Needs the user. |
| S84-04 | Medium | `mtr/correction.gate.ts:201-216`; `fee/correction-approval.service.ts:219-227`; plan §6 S08 "Rủi ro / dự phòng" | PROPOSAL 2 (không chia `by_days`) lệch chữ FR-MTR-09 ("tính theo đặc tả `by_days`"). Plan Gate 4 chỉ cho phép dự phòng "chỉ ca D-077 đã duyệt, ca khác trả cần xử lý tay". Code không phát hiện "ca khác": một đoạn tiêu thụ kéo dài hơn một kỳ (kỳ trước thiếu chỉ số chốt ⇒ điểm đọc kế tiếp đo từ hai kỳ trước) bị gán hết vào kỳ của điểm đọc thay vì trả `MANUAL_REQUIRED`. | FACT: SRS FR-MTR-09; plan dòng 400; `impact()` chỉ lấy kỳ của điểm đọc và kỳ của điểm kế tiếp. ASSUMPTION: S06 lúc phát hành cũng gán như vậy (handoff nói, chưa kiểm). | Thêm kiểm: nếu kỳ của `prev_reading` (với đoạn của điểm đọc được sửa và đoạn của điểm kế tiếp) không phải kỳ liền trước kỳ của điểm đọc (hoặc `prev.measured_on` < `period_start` của kỳ trước) ⇒ 409 `MANUAL_REQUIRED`. Khi đó PROPOSAL 2 nằm trong dự phòng đã duyệt (không cần ASK); nếu không thêm kiểm thì phải hỏi người dùng. Thêm 1 test kỳ thiếu chỉ số. |
| S84-05 | Medium | `platform/db/db.module.ts:25`; `fee/draft.job.ts:133` | `query_timeout: 2000` là hẹn giờ phía client: chờ khóa > 2 s ⇒ 500 (đã thấy một lần, cả S08-1). Không có ánh xạ 40P01/55P03/57014 thành lỗi thử lại được. PR này **tăng** độ phơi nhiễm: `draft.job` giờ giữ tới 50 khóa căn (`CHUNK_SIZE`) suốt giao dịch chunk, nên thu tiền/duyệt điều chỉnh/duyệt đính chính của các căn đó chờ cả chunk. | FACT: `db.module.ts:25`, `fee.common.ts:26`, grep không có mã 40P01/55P03. ASSUMPTION: với node-pg, hết `query_timeout` không hủy câu lệnh phía server, kết nối bận tới khi khóa được cấp (chưa kiểm trên tài liệu node-pg). | Không chặn PR này nếu được theo dõi. Trong PR: cân nhắc khóa căn trong draft chỉ quanh phần đọc tiêu thụ + ghi thông báo của từng căn là không đủ (khóa giao dịch giữ tới commit) ⇒ giảm `CHUNK_SIZE` cho chunk nháp hoặc ghi rủi ro vào PR. PR nền tảng riêng (trước demo): `SET LOCAL lock_timeout = '1500ms'` trong `TxRunner`, ánh xạ 55P03/40P01/40001 ⇒ 409/503 `BUSY` có `Retry-After`, client tự thử lại cho lệnh có Idempotency-Key. |
| S84-06 | Low | `fee/correction-approval.service.ts:238-252` | Công thức Δ = tiền đúng − tổng đã ghi (đúng chữ FR-MTR-09/D-068) xóa mọi chênh lệch "không do chỉ số" trên dòng nước: ghi đè dòng nước lúc nháp (`basis.overridden`, `notice.service.ts:383-393`) hoặc điều chỉnh thiện chí trước đó. Người duyệt không xem trước Δ. | FACT: code; SRS FR-MTR-09. | Giữ công thức; trả và audit thêm cờ `line_overridden` và `prior_adjustments_vnd` cho từng kỳ; cân nhắc GET xem trước Δ (PROPOSAL, sau). |
| S84-07 | Low | `fee/correction-approval.service.ts:225-227, 253-261` | `MANUAL_REQUIRED` (PROPOSAL 3) là ngõ cụt: S08-1 chỉ hỗ trợ `adjust_notice` có khoản phải thu, nên không có đường "xử lý tay" trong hệ thống; đính chính treo `pending` mãi, giá trị hiệu lực của điểm đọc không đổi, điểm đọc sau vẫn đo từ số sai. | FACT: `adjustment.service.ts:484` (`KIND_NOT_SUPPORTED`). | Ghi rõ đường tay trong PR (từ chối đính chính + dòng thủ công FR-FEE-05 trên nháp kỳ hiện tại, kèm lý do) hoặc thay 409 bằng `outcome: 'manual_required'` cho kỳ đó (vẫn duyệt đính chính, audit việc cần làm). |
| S84-08 | Low | `fee/fee.calculator.ts` `water()` (`waterTiers`/`lineOptions` tại cutoff) | Tính lại theo biểu giá/làm tròn/VAT **hiện đọc** tại cutoff, không đối chiếu `basis.tariff_change_request_id`, `rounding`, `vat_percent` đã lưu trên dòng. Nếu sau này có cấu hình hiệu lực hồi tố ≤ cutoff thì Δ chứa cả phần đổi giá. | ASSUMPTION: CFG có thể duyệt thay đổi với `effective_from` trong quá khứ (chưa kiểm). | So sánh basis đã lưu với bộ biểu giá tính lại; khác ⇒ `MANUAL_REQUIRED`. |
| S84-09 | Low | `mtr/correction.gate.ts:139-153` | `successors()` không lọc trạng thái: điểm đọc `rejected` (hoặc `missing`) có `prev_reading_id` = điểm được sửa vẫn vào `impact` và `assertNoDecrease` ⇒ có thể báo `READING_DECREASE` sai hoặc thêm kỳ bị ảnh hưởng. | FACT: `READING_STATUSES` có `rejected`, `missing`; `reading.service.ts:352` gán `prev_reading_id` khi chèn. ASSUMPTION: điểm bị từ chối giữ `prev_reading_id`. | Lọc `status NOT IN ('rejected','missing')` trong `successors()` (đúng như `consumption.reader.ts:71` bỏ `missing`). |
| S84-10 | Low | `pay/ledger.service.ts` `netCharge` | Chưa tính bút toán đảo của dòng điều chỉnh (S08-3) — comment đã nêu. | FACT: comment trong code. | Mang sang S08-3: bổ sung `reverses_entry_id` vào `netCharge` + test đính chính sau đảo. |

**Đã kiểm, không có lỗi (FACT, đọc code):**
- Thứ tự khóa: duyệt đính chính (kỳ shared tăng dần → căn → đồng hồ → approval_request → dòng đính chính) không tạo chu trình với
  thu tiền (căn), duyệt điều chỉnh S08-1 (dòng adjustment → approval_request khác → kỳ shared → căn), phát hành thay thế (kỳ shared → căn),
  `issue.job` (lô → các căn tăng dần), `draft.job` (lô → căn tăng dần), `reading.record` (chỉ đồng hồ), `queue.service` (căn). Khóa shared
  nhiều kỳ theo thứ tự tăng dần an toàn với đóng sổ S08-5 nếu S08-5 chỉ lấy exclusive **một** kỳ và không lấy khóa căn trước đó.
- TOCTOU kỳ ghi sổ: `earliestOpenFrom` trước khóa, `assertOpen` đọc lại dưới khóa shared ⇒ 409 `PERIOD_CLOSED` thử lại được. Kế tiếp
  mới xuất hiện trước khóa đồng hồ ⇒ `CORRECTION_CHANGED`. Mọi đọc quyết định tiền đều là câu lệnh mới sau khóa (READ COMMITTED).
- Δ: `netCharge` loại `allocation`/`credit_apply`, trừ `credit_in` của chính điều chỉnh; nhiều dòng nước được cộng; dòng thủ công thuộc
  loại phí `manual` nên không lẫn; lũy kế δ dùng bản đã duyệt mới nhất (một bản chờ/điểm đọc ⇒ id = thứ tự duyệt); điểm gốc (baseline)
  chỉ ảnh hưởng kỳ kế tiếp; hai đồng hồ một căn được tuần tự hóa bởi khóa căn.
- Idempotency/replay; UNIQUE `(source_correction_id, origin_period_id)`; lỗi 409 trong `settlePeriod` rollback cả quyết định duyệt.
- SoD qua `ApprovalPort.decide` (giống module khác, có thể tắt theo tòa, có audit); phạm vi tòa qua `authorizeObject`; tệp chứng cứ
  được `claim` với `purpose: 'evidence'` và tòa; thông báo cư dân không chứa lý do/tên nhân viên.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| S84-01 | ACCEPT | Đúng: duyệt khóa approval_request trước dòng đính chính, từ chối ngược lại. | `approve` khóa dòng đính chính (`find(tx, id, true)`) ngay sau `lockMeter`, trước `decide`; test approve ∥ reject ⇒ một 200 + một 409 `NOT_PENDING`. |
| S84-02 | ACCEPT | Đúng: `netCharge` chỉ đọc sổ cái, bỏ qua điều chỉnh chờ. | `CorrectionPosting.assertNoPendingAdjustment` dưới khóa căn ⇒ 409 `ADJUSTMENT_PENDING` (PROPOSAL); test chặn rồi duyệt sau khi từ chối điều chỉnh. |
| S84-03 | DEFER (ASK) | Quy tắc nghiệp vụ tiền chưa rõ (FR-MTR-07 vs FR-PAY-13). | Giữ mặc định BQL-only, ghi PROPOSAL + câu hỏi cho người dùng trong PR; không đổi code. |
| S84-04 | ACCEPT | Đúng: cần dự phòng plan §6 S08 để PROPOSAL 2 nằm trong phạm vi đã duyệt. | `CorrectionImpact.spansPeriods` (kỳ của điểm trước không phải kỳ liền trước theo cutoff) ⇒ 409 `MANUAL_REQUIRED`; test kỳ 2026-10 thiếu chỉ số. |
| S84-05 | DEFER | Đúng nhưng là nền tảng (`db.module` + `TxRunner`), ngoài S08-4. | Ghi rủi ro trong PR; đề xuất task platform riêng: `lock_timeout` + ánh xạ 55P03/40P01 ⇒ 409/503 thử lại được. |
| S84-06 | DEFER | Công thức đúng chữ FR-MTR-09/D-068. | Cờ `line_overridden`/xem trước Δ: sau, khi có màn hình duyệt. |
| S84-07 | DEFER | Đường tay hiện có: từ chối đính chính + dòng thủ công FR-FEE-05 trên nháp kỳ hiện tại. | Ghi đường tay trong PR. |
| S84-08 | DEFER | Chưa có cấu hình hồi tố trong phạm vi hiện tại (ASSUMPTION của reviewer chưa kiểm). | Theo dõi khi CFG cho phép hiệu lực quá khứ. |
| S84-09 | ACCEPT | Rẻ, đúng như `consumption.reader` bỏ `missing`. | `successors()` lọc `status NOT IN (rejected, missing)`. |
| S84-10 | DEFER | Thuộc S08-3. | Đã ghi trong `docs/plan/handoff-s08-3.md` (mục S81-02). |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| S84-01 | YES | Re-check tại `claude/s08-4-final@ec9ac5a`. `approve` gọi `corrections.find(tx, id, true)` sau `lockMeter`, trước `listForSubject`/`decide` (`correction-approval.service.ts:112-116`); reject giữ thứ tự dòng đính chính → approval_request ⇒ một thứ tự duy nhất. Test `S84-01/02/04` chạy song song approve ∥ reject ⇒ [200, 409 `NOT_PENDING`] (chưa chạy lại test, theo tác giả). |
| S84-02 | YES | `CorrectionPosting.assertNoPendingAdjustment` (`correction-posting.ts:71-85`) gọi trong `settlePeriod` dưới khóa căn, trước khi tính Δ; test chặn ⇒ từ chối điều chỉnh ⇒ duyệt Δ −12.000. Còn sót (Low, ASSUMPTION chưa kiểm): nếu `POST /adjustments` không lấy khóa căn, một đề nghị tạo đúng lúc duyệt có thể lọt; cửa sổ hẹp, người lập đề nghị dựa trên số cũ ⇒ chấp nhận, không chặn merge. |
| S84-03 | NO (DEFER/ASK) | Không đổi code, đúng như đề xuất; vẫn chờ người dùng (mặc định BQL-only). Không chặn merge nếu PR ghi PROPOSAL + câu hỏi. |
| S84-04 | YES | `spans()` (`correction.gate.ts:163-177`): kỳ liền trước theo `cutoff_date` cùng `project_id` (FACT: UNIQUE `(project_id, code)` ở `mtr_metering.sql:26`); áp cho đoạn của chính điểm đọc và đoạn của điểm kế tiếp; `approve` ⇒ 409 `MANUAL_REQUIRED`, đính chính vẫn `pending`. Test kỳ 2026-10 thiếu chỉ số chốt. Mới (Low): kiểm chạy cả khi kỳ đó chưa phát hành (`not_issued`), nên chặn hơi rộng — chấp nhận được, vì đường tay đã ghi ở S84-07. |
| S84-05 | NO (DEFER) | Thuộc nền tảng; PR phải ghi rủi ro (draft giữ tới 50 khóa căn; 500 khi chờ khóa > 2 s) và mở task platform riêng trước demo. Không chặn merge S08-4. |
| S84-09 | YES | `successors()` lọc `status NOT IN ('rejected','missing')`. |

## Needs the user
1. **S84-03 (ASK, quy tắc nghiệp vụ tiền):** chênh lệch do đính chính có cần bước BQT khi tòa bật BQT (FR-PAY-13) không?
   Mặc định: **không** — đính chính chỉ cần Trưởng/phó BQL (FR-MTR-07, D-068), ghi PROPOSAL trong PR và audit.
2. **PROPOSAL 2 / S84-04:** nếu tác giả thêm kiểm "đoạn nhiều kỳ ⇒ MANUAL_REQUIRED" thì nằm trong dự phòng plan §6 S08 đã duyệt, không cần hỏi.
   Nếu không thêm: phải hỏi người dùng vì lệch chữ FR-MTR-09 (`by_days`). Mặc định: thêm kiểm.
3. PROPOSAL 1 (đích bút toán = khoản phải thu nước kỳ gốc, D-127; ghi vào kỳ mở sớm nhất, FR-PAY-14) và route reject (PROPOSAL, api §8.4a
   đã ghi) không mâu thuẫn SRS/quyết định đã duyệt; không cần ASK. PROPOSAL 3 xem S84-07 (Low).
4. **S84-05:** sửa nền tảng `lock_timeout` + ánh xạ lỗi thử lại là PR riêng (platform), không thuộc S08-4. Mặc định: mở việc riêng trước demo.

## Checkpoint
Done: review S08-4 tại `claude/s08-4-final@87748286` — 0 High, 5 Medium, 5 Low. Re-check tại `@ec9ac5a`: S84-01, S84-02, S84-04, S84-09
đã sửa (YES); S84-03 (ASK) và S84-05 (platform) DEFER có lý do; S84-06/07/08/10 DEFER (Low). Không còn High/Medium mở trong phạm vi PR.
Decisions: không có quyết định mới; S84-03 chờ người dùng (mặc định BQL-only, ghi PROPOSAL trong PR).
Open questions: S84-03; ASSUMPTION ở S84-02 (đề nghị điều chỉnh có lấy khóa căn không) — Low.
Next step: PR ghi PROPOSAL 1–3, S84-03 (câu hỏi người dùng) và rủi ro S84-05; CI xanh thì merge theo D-110; mở task platform
`lock_timeout` + ánh xạ lỗi thử lại; tiếp S08-3/S08-5.
