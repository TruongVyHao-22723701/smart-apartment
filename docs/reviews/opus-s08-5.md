# Review — T08-S08-5 đóng sổ tài chính kỳ (Claude opus-architect, 13/11/2026)

**Scope:** `git diff origin/main...HEAD`: migration `db/migrations/20261113100000_pay_period_close.sql`;
`apps/api/src/modules/pay/{period-close.service.ts, period-close.controller.ts, period-close.dto.ts, booking-lock.ts,
booking-period.source.ts, payment.service.ts, queue.service.ts, notice-facts.ts}`; `apps/api/src/modules/mtr/period.closer.ts`;
`apps/api/src/modules/fee/{issue.job.ts, pay-notice-facts.ts}`; `apps/api/src/pay-period.ts`; `res/space/project.reader.ts`;
test `apps/api/test/pay/period-close.test.ts`. Đối chiếu SRS FR-PAY-14/18, api-contract dòng 179–180, grants `billing_period.*|P`,
fixture `tests/authz/fixtures/period.json`, các đường ghi sổ hiện có (adjustment `applyNotice`, `payment-correction.bookingPeriod`,
`correction-approval`, `replacement.lockMoney`, `issue.job.chunk`) để kiểm thứ tự khóa.
**Branch + commit SHA reviewed:** `claude/s08-5-period-close@59aa4be`.
**Not reviewed:** không chạy test/DB (DB đang được dùng, theo yêu cầu); `openapi.json`/`schema.ts` (sinh tự động); đường duyệt
nhiều bước của `approval_request` (không đổi).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận nhanh
Không có High. Khóa kỳ (advisory shared cho mọi bút toán, exclusive cho đóng sổ) được giữ đúng thứ tự kỳ → căn ở mọi đường ghi
`ledger_entry`/`receivable` (FACT: 12 call site `ledger.post*/apply*/reverse*` đều đi sau `lockPeriodShared` + đọc lại
`financialClosed`); không tìm thấy vòng chờ (đóng sổ chỉ giữ khóa kỳ + hàng `billing_period`, không đường nào giữ hàng kỳ rồi xin
khóa kỳ). READ COMMITTED (FACT: platform không đặt isolation khác) nên checklist đọc sau khóa exclusive thấy mọi bút toán đã commit.
Trigger `pay_period_closed` là lớp chặn thứ hai, có test (23514). Hai điểm Medium là về nghiệp vụ, không phải lọt tiền.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| S85-01 | Medium | `period-close.service.ts:157-172`; `booking-lock.ts:26-31`; test `period-close.test.ts:611-642` | Đóng sổ kỳ mới nhất khi **chưa có kỳ sau** làm mọi khoản thu bị từ chối (`PERIOD_CLOSED`), cả gán hàng chờ, hoàn tiền, duyệt điều chỉnh (`NO_OPEN_PERIOD`) cho tới khi có người mở kỳ mới. Mâu thuẫn vế cuối FR-PAY-18 "nợ chưa thu… vẫn được thu trong kỳ đang mở". Test ca song song còn khẳng định hành vi này là đúng (`after.body.code === 'PERIOD_CLOSED'`). | FACT: `earliestOpenFrom` trả `undefined` khi không còn kỳ mở ⇒ `conflict('PERIOD_CLOSED')`; đóng sổ không kiểm có kỳ sau. | Thêm điều kiện trước checklist: phải có kỳ sau chưa đóng sổ (`earliestOpenFrom` của kỳ kế tiếp ≠ ∅), nếu không 409 `PERIOD_NEXT_MISSING` ("Mở kỳ sau trước khi đóng sổ"). Sửa test 611-642 tạo kỳ sau, và thêm ca 409 mới. Không phải quy tắc ngoài SRS: là điều kiện để giữ đúng vế "vẫn được thu". |
| S85-02 | Medium | `fee/pay-notice-facts.ts:50-73`; `period-close.service.ts:226-228` | Mục 1 đạt **trống rỗng**: (a) tòa chưa có lô nào cho kỳ (không lập phí) vẫn qua; (b) căn bị chặn do thiếu diện tích (FR-FEE-09, `batch.service.blockedUnits`) không có hàng `fee_notice` nên không bị đếm. Sau đóng sổ, trigger cấm `receivable` vào kỳ đã đóng và không có mở lại ⇒ phí kỳ đó của các căn/tòa này **không bao giờ phát hành được** vào kỳ gốc. Chú thích PROPOSAL nói "held… blocks" nhưng thực tế các căn bị chặn không chặn. | FACT: truy vấn chỉ đếm `fee_notice` ở trạng thái chưa phát hành và `fee_batch` chưa xong; ASSUMPTION: căn bị chặn được coi là "hoãn" nhưng không có lý do ghi nhận. | Mặc định đề xuất: mục 1 thêm (a) mỗi tòa của dự án có ≥ 1 lô kỳ ở `issued`; (b) đếm căn bị chặn (FR-FEE-09) như chưa phát hành, trả trong detail. "Hoãn có lý do" vẫn là ASK (xem Needs the user). |
| S85-03 | Low | migration `20261113100000_pay_period_close.sql:56-71` | Guard cho phép `sa_app` đặt `financial_closed_at = NULL` (mở lại kỳ) và trong cùng câu UPDATE đổi người đóng/báo cáo; `sa_app` có GRANT UPDATE trên cả ba cột. Mở lại không có FR nên một lỗi/lạm dụng ở tầng app có thể mở lại kỳ mà DB không chặn. | FACT: điều kiện chỉ raise khi `NEW.financial_closed_at IS NOT NULL`. | Raise khi `OLD.financial_closed_at IS NOT NULL` và `current_user = 'sa_app'` (hoặc luôn raise; test mở lại bằng owner qua `ALTER TABLE … DISABLE TRIGGER` / `session_replication_role`). Thêm test guard. |
| S85-04 | Low | `mtr/period.closer.ts:60` (`forUpdate`) | `FOR UPDATE` xung đột với `FOR KEY SHARE` mà kiểm FK lấy khi chèn `ledger_entry`/`receivable`/`fee_notice`… tham chiếu kỳ. `prepareReconciliation` giữ khóa này (không có khóa advisory) trong lúc chạy reconciler toàn dự án ⇒ chặn mọi ghi sổ/lập nháp của kỳ trong thời gian đó. Không deadlock, chỉ tranh chấp. | FACT: bảng xung đột khóa hàng của PostgreSQL (UPDATE ⟂ KEY SHARE; NO KEY UPDATE không xung đột). | Dùng `.forNoKeyUpdate()` trong `lockForClose`; đóng sổ vẫn tuần tự hóa nhờ khóa advisory exclusive. |
| S85-05 | Low | `payment.service.ts:178-181` (nhánh `unitId === null`) | Giao dịch chưa định danh ngày ≤ cutoff ghi song song với đóng sổ không lấy khóa kỳ ⇒ có thể xuất hiện trong hàng chờ của kỳ ngay sau khi kỳ đóng (mục 3 đã đạt lúc kiểm). Không lọt tiền: khi gán sẽ ghi vào kỳ mở sớm nhất. | FACT: nhánh không định danh chỉ lấy khóa `pay.dup:<building>`. | Chấp nhận và ghi chú trong service (hoặc lấy `pay.dup` của các tòa trong đóng sổ nếu muốn chặt). |
| S85-06 | Low | `period-close.service.ts:230-250` | Mục 2 chỉ xét `adjustment`; đính chính chỉ số (`meter_reading_correction`) chờ duyệt của kỳ không chặn. Hành vi hiện tại vẫn đúng FR-PAY-14 (khi duyệt sẽ ghi kỳ mở sớm nhất, `correction-approval.service.ts:103-109` khóa + `assertOpen`). | FACT (code); ASSUMPTION: "điều chỉnh" trong FR-PAY-18 = FR-PAY-11 `adjustment`. | Giữ nguyên; ghi rõ PROPOSAL trong chú thích/handoff. |
| S85-07 | Low | `period-close.test.ts` | Thiếu test so với brief/rủi ro: nhánh `LEDGER_MISMATCH`; phần `statement_line` unmatched/suggested của mục 3; điều chỉnh `reverse_payment` chờ trỏ vào kỳ; guard S85-03; `PgProjectReader.buildingsOf` thật (test mock `ProjectReader`); đóng ∥ phát hành lô FEE. "Tòa khác 404" của brief không áp dụng (kỳ cấp dự án; BQL_HEAD theo tòa ⇒ 403, khớp fixture `period.json`). | FACT: danh sách `it(...)` dòng 375-680. | Thêm ít nhất LEDGER_MISMATCH, statement line, guard; các ca còn lại tùy. |
| S85-08 | Low | `period-close.service.ts:86,128,141,211`; `:198-210` | Nit: các nhánh `if (req.idempotencyKey !== undefined)` trong giao dịch là mã chết (đã 400 ở trên); audit đóng sổ không có `before` (`financial_closed_at: null`). | FACT. | Bỏ nhánh thừa; thêm `before`. |

## Đã kiểm, không có lỗi
- Thứ tự khóa: thu tiền/gán hàng chờ (kỳ shared → căn, thử lại khi kỳ vừa đóng), duyệt `adjust_notice` (hàng adjustment → kỳ → căn;
  đóng sổ không khóa adjustment nên không vòng), đảo/hoàn (`bookingPeriod` khóa + đọc lại), đính chính chỉ số (kỳ tăng dần → căn →
  đồng hồ), thay thế thông báo (kỳ → căn trước khóa hàng), phát hành FEE (lô shared → kỳ shared → căn). Mở kỳ MTR khóa hàng kỳ
  nhưng không xin khóa advisory ⇒ không vòng.
- Mục 2 khớp đường ghi thật: `earliestOpenFrom(origin)` cho `adjust_notice`/`reverse_payment`/`move_payment`, kỳ hôm nay cho
  `refund`; `status='pending'` bao cả bước BQT.
- Quyền: `billing_period.close|BQL_HEAD|P`, `reconciliation_prepare|ACCOUNTANT|P` (chỉ gán global); tệp của người khác ⇒ 404.
- Idempotency: replay trả cùng body (test), hash gồm `file_id`; lỗi 409 rollback cả claim.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| S85-01 | ACCEPT | Đóng kỳ cuối khóa mọi ghi thu | `PERIOD_NEXT_MISSING` (409) khi không còn kỳ sau chưa đóng (`openAfter`); test thay ca đua một kỳ bằng ca từ chối |
| S85-02 | ACCEPT (một phần) | Tòa không có lô đã phát hành đủ ⇒ mục 1 chưa đạt | `buildingsWithoutIssuedBatch` trong `periodState`; test xóa lô tòa B ⇒ 409. Căn bị chặn FR-FEE-09: DEFER (cần cờ từ FEE), ghi PR |
| S85-03 | DEFER | Mã ứng dụng không bao giờ đặt NULL; test cũ cần reopen bằng owner | Low, ghi PR |
| S85-04 | DEFER | Low, không ảnh hưởng tiền | Theo dõi sau |
| S85-05 | DEFER | Không ảnh hưởng tiền | Ghi PR |
| S85-06 | REJECT | Đúng FR-PAY-14 (reviewer cũng nhận định vậy) | — |
| S85-07 | DEFER | Test bổ sung LEDGER_MISMATCH/sao kê/guard để task sau | Ghi PR |
| S85-08 | DEFER | Dọn nhỏ | — |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| S85-01 | YES | Re-check tĩnh `59aa4be..d5d9ae7` (13/11/2026): `period-close.service.ts` chặn `PERIOD_NEXT_MISSING` khi `openAfter` rỗng, sau khóa exclusive và sau kiểm thứ tự; `openAfter` (MTR) lọc cùng dự án, `period_start` sau, chưa đóng sổ. Có kỳ sau thì `BookingLock`/`earliestOpenFrom` luôn ra kỳ mở nên vẫn thu được. Test mới khẳng định 409; ca đua đóng ∥ thu vẫn còn ở test "next period is open". |
| S85-02 | YES (phần a) / DEFER (phần b) | (a) `periodState` thêm `buildingsWithoutIssuedBatch` (lô `status='issued'` và `issue_state='issued'` cho từng tòa của dự án), cộng vào `counts.notices_issued`; test xóa lô tòa B ⇒ `CLOSE_NOTICES_NOT_ISSUED`. (b) căn bị chặn FR-FEE-09 chưa xử lý (tác giả DEFER, cần cờ từ FEE): đóng sổ vẫn bỏ qua các căn này và phí kỳ đó không phát hành được về sau. Rủi ro còn lại cần user chấp nhận hoặc chuyển thành việc tiếp theo; không chặn merge. |

## Needs the user
- **"Hoãn có lý do" (FR-PAY-18 mục 1, S85-02):** data model không có trạng thái hoãn. Mặc định: không hỗ trợ hoãn trong MVP; mục 1
  chặn khi tòa chưa phát hành lô hoặc còn căn bị chặn FR-FEE-09; ghi nhận PROPOSAL, không thêm FR.
- **Thứ tự đóng / chỉ sau cutoff / phải có kỳ sau (S85-01):** mặc định giữ hai điều kiện đã làm và thêm "phải có kỳ sau mở".
- Mở lại kỳ: ngoài phạm vi (không FR), giữ mặc định không làm.

## Checkpoint
Done: review tĩnh 59aa4be, 0 High, 2 Medium, 6 Low. Decisions: không. Open: hai mặc định ở trên. Next: tác giả sửa S85-01/02
(+ S85-03, S85-07 tối thiểu), reviewer re-check hai Medium trước merge.
