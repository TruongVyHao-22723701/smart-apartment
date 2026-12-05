# Review — FEE L-14: phát hành riêng thông báo bị giữ (Claude opus-architect, 05/12/2026)

**Scope:** money review (D-137) của PR #254, `git diff origin/main...HEAD` giới hạn ở
`apps/api/src/modules/fee/{issue.job.ts,replacement.service.ts,fee.common.ts,draft.job.ts}`,
`apps/api/test/fee/issue-policy.test.ts`, `apps/web/src/features/fee/FeeBatchPage.tsx`. Đọc thêm (read-only):
`replacement.service.ts` 74-137 (ref/claim/lockMoney/assertPeriodOpen), `issue.job.ts` 94-244 và 342-390
(current/chunk/finalize), `notice.service.ts` 333-359 (lockDraft), `correction-approval.service.ts` 213-232,
`batch.service.ts` 115-133 (fingerprint), `auth/policy/grants.ts:75`, SRS dòng 163-164.
**Branch + commit SHA reviewed:** `claude/fee-l14-hold@43aab000ade46f14f0540b5ea10fb99de0bbdb00`.
**Not reviewed:** file sinh (`openapi.json`, `api/schema.ts`), `fee.controller.ts` (1 dòng mô tả), `FeePages.test.tsx`,
docs/decision-log. Không chạy test (theo yêu cầu; CI là cổng kiểm thử).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

### Kết luận đã kiểm (FACT, đọc code)
- **Phân quyền:** `issue()` gọi `authorizeObject(A.approve = fee_notice.approve)` trên đối tượng thông báo (phạm vi tòa
  qua `ref`), chỉ `BQL_HEAD` có quyền (`grants.ts:75`). Test: kế toán 403. Không có vai trò phó riêng; giả định phó BQL
  dùng chung `BQL_HEAD` (ASSUMPTION, khớp cách cấp quyền hiện có).
- **Thứ tự khóa:** period (shared) → unit → hàng `fee_notice` FOR UPDATE, giống luồng thay thế; không khóa `fee_batch`
  nên không tạo vòng với chunk (batch share → period → units). Lô `issued` là trạng thái cuối (issue/reject/cancel đều
  bị từ chối: `batch.service.ts:444`, test dòng 133-134), nên đọc trạng thái lô không khóa là an toàn.
- **Đồng thời / ghi trùng:** trạng thái được kiểm sau khi giữ khóa hàng; yêu cầu thứ hai thấy `issued` → 409. Test hai
  POST song song → [200, 409], đúng 1 receivable. `postReceivable` còn idempotent theo `noticeLineId`.
- **Idempotency:** `claim` trước khóa, `complete(200)` trong cùng giao dịch; lỗi 409 rollback cả claim. Replay trả view.
- **Điều kiện "bị giữ":** `batch.status='issued'` ∧ `missing_reading` ∧ status ∈ {pending_review, pending_bqt}.
  `finalize` chỉ đặt lô `issued` khi số thông báo pending còn lại (lọc `missing_reading=false` dưới `hold`) bằng 0,
  nên mọi thông báo pending trong lô `issued` đều là thông báo thiếu chỉ số bị `hold` bỏ lại; với `issue_rest` không có
  thông báo pending nào sót. Không thấy đường nào để thông báo khác lọt điều kiện.
- **Kỳ đã đóng:** `assertPeriodOpen` chạy sau khi giữ khóa period shared; ngoài ra đóng kỳ bị chặn bởi
  `CLOSE_NOTICES_NOT_ISSUED` khi còn thông báo giữ (test), nên nhánh "kỳ đã đóng" thực tế không tới được.
- **Toàn vẹn nội dung đã duyệt:** dòng và số tiền giữ nguyên (chỉ thông báo `draft` mới sửa được, `notice.service.ts:355`);
  đính chính bị chặn `NOTICE_IN_PROGRESS` khi còn giữ, sau phát hành thì đi luồng đính chính/dòng bổ sung (FR-FEE-09).
- **Hạn thanh toán:** max(hạn đã duyệt, today + `fee.due_days` hiệu lực tại cutoff, theo tòa); so sánh chuỗi ISO đúng;
  receivable dùng cùng hạn mới. Test phủ cả hai nhánh (giữ 10/12; lùi 15/12).
- **Refactor `post`:** cùng truy vấn dòng, cùng thứ tự postReceivable → applyCredit → announce, cùng `due_date` chuỗi;
  hành vi `issue_rest` không đổi.
- **Audit:** `fee_notice.issue_held` kèm batch, tổng, hạn duyệt/hạn mới, số receivable, Dư có bù, correlationId.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | `issue.job.ts:173-215` | `releaseHeld` là method public nhưng dựa vào caller để khóa period/unit/notice và kiểm kỳ mở; nó đã đọc `period` mà không kiểm `financialClosed`. Một caller tương lai có thể bỏ sót. | FACT (code); rủi ro là inference | Thêm `if (period.financialClosed) throw` (hoặc trả lỗi) ngay trong `releaseHeld`, như `chunk` đã làm. Rẻ, không đổi hành vi hiện tại. |
| RV-02 | Low | `issue.job.ts:155-162`; `batch.service.ts:127` | Hạn thanh toán của thông báo đổi sau khi lô được duyệt; fingerprint lô có gồm `due_date`, nên `content_hash` lưu trên lô không còn khớp. Hiện không thấy chỗ nào kiểm lại fingerprint sau `issued`. | FACT (fingerprint gồm due); "không kiểm lại" là inference từ đọc lướt | Không cần sửa code; ghi một dòng trong g1-g2/L-14 rằng fingerprint chỉ có nghĩa đến lúc phát hành, hạn lùi được truy vết qua audit `approved_due_date`. |
| RV-03 | Low | `issue.job.ts:158-159` | Thông báo cho cư dân khi phát hành riêng không nói tiền nước kỳ này chưa tính (thiếu chỉ số), dễ bị hiểu là đã đủ. | FACT (chuỗi body); SRS không bắt buộc | PROPOSAL: thêm câu chung "chưa gồm tiền nước kỳ này do thiếu chỉ số" cho đường release (không PII, D-022). Tùy chọn. |
| RV-04 | Low | `FeeBatchPage.tsx:210-220` | Danh sách giữ lấy tối đa 100/trạng thái, không phân trang, không báo bị cắt. | FACT | Chấp nhận với dữ liệu 2 tòa; hoặc hiện "còn nữa" khi `items.length === 100`. |
| RV-05 | Low | `issue-policy.test.ts` | Chưa có test replay cùng Idempotency-Key cho release (trả 200 + view, không ghi thêm). | FACT | Thêm 1 assert replay vào test đầu (tùy chọn). |

Không có finding High hoặc Medium.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | DEFER | Đọc mã: chỉ có một caller (`ReplacementService.releaseHeld`) và nó gọi `assertPeriodOpen` sau khi giữ khóa; `postReceivable` chạy dưới khóa kỳ. | Thêm kiểm trong method khi có caller thứ hai. |
| RV-02 | ACCEPT | `batchFingerprint` gồm `due_date`; ghi chú tài liệu, không sửa mã. | Thêm câu vào hàng L-14 của `docs/models/detail/g1-g2.md`. |
| RV-03 | DEFER | Văn bản gửi cư dân, SRS không yêu cầu; người dùng quyết. | Follow-up nếu muốn. |
| RV-04 | DEFER | Dữ liệu đồ án 2 tòa; phát hành xong thì phần còn lại hiện ra khi tải lại. | Không. |
| RV-05 | DEFER | Replay dùng cùng `claim`/`complete` đã có cho luồng thay thế; không chạy thêm vòng test lúc nước rút (D-137). | Bổ sung khi sửa tệp test lần sau. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| Không cần | N/A | Không có High/Medium; sau SHA đã review chỉ đổi tài liệu. |

## Needs the user
- RV-03 là văn bản gửi cư dân (PROPOSAL); mặc định: không đổi trong PR này, để follow-up nếu muốn.

## Checkpoint
Ghi chú: quyết định đổi mã từ D-169 sang D-170 khi gộp `main` (D-169 đã thuộc PR #253).
Done: review tiền độc lập PR #254 tại `43aab00`. Decisions: không có (D-170 giữ nguyên). Open: RV-01…05 đều Low,
không chặn merge theo D-110/D-137. Next: tác giả trả lời bảng, CI xanh rồi merge.
