# Review — T08-S01-3 kết thúc quan hệ cư trú (Claude / opus-architect, 31/10/2026)

**Scope:** PR #88. `apps/api/src/modules/res/people/residency-end.service.ts` (toàn bộ); `platform/events/residency-ended.ts`;
thay đổi `create` trong `residency.service.ts` (`replaces_residency_id`); tên test và các test biên giờ/hoàn tác/idempotency trong
`apps/api/test/res/residency-end.test.ts`; brief `docs/handoff/codex/slice-02-s01.md` §T08-S01-3; SRS FR-RES-04, 05, 10 (dòng 119, 120, 125).
Đối chiếu thêm: `pg-job-queue.ts` `enqueue` (dedupe), `idempotency.service.ts` `normalizeEndpoint`, thứ tự khóa trong `residency.service.ts` approve.
**Branch + commit SHA reviewed:** `claude/s01-3-end@a66e70b7a6d0dfb8b4e10e22a447fb9288e23686`.
**Not reviewed:** `openapi.json`/`apps/web/src/api/schema.ts` (sinh tự động), `events.test.ts`, nội dung `EventBus`/`JobWorker` (tin vào test mechanism B và test retry), CI. Không chạy test.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `residency-end.service.ts:102`, `:113`, `:119-135` | `end` chỉ chặn `status !== 'active'`. Một quan hệ đã **hết hạn nhưng còn `active`** (`valid_to < hôm nay`, trong khoảng 00:00 → lúc job chạy, hoặc lâu hơn nếu `apply_end` chết và sweep kẹt, xem RV-02) có thể bị gọi `end` với `valid_to >= hôm nay`: hàng giữ `active`, `valid_to` dời về sau, Policy cấp lại quyền, `ResidencyEnded` cho ngày cũ không bao giờ phát. Tức là endpoint "kết thúc" có thể **hồi sinh** quan hệ đã hết hiệu lực, trái FR-RES-05 (thu hồi lúc 00:00) và FR-RES-04 (đổi chủ/thuê phải tạo quan hệ mới). | FACT: đọc code; không có điều kiện nào so `before.valid_to` với `clock.today()`. ASSUMPTION: việc dời `valid_to` **về sau** khi chưa hết hạn (test `:330`) là quy tắc chưa có trong SRS. | Tính `lapsed = before.valid_to !== null && before.valid_to < today`. Nếu `lapsed` và `input.valid_to >= today` ⇒ 409 `STATE_CONFLICT` (hoặc đóng hàng ngay bằng `markEnded` với `valid_to` cũ rồi 409). Nếu `lapsed` và `input.valid_to < today` ⇒ đi nhánh hồi tố như hiện tại (cần lý do). Thêm test cho cả hai. Quy tắc "được dời ngày kết thúc về sau khi chưa hết hạn" đưa vào "Needs the user". |
| RV-02 | Medium | `residency-end.service.ts:170-184` | `sweepEnd` xử lý tới 500 quan hệ trong **một giao dịch** của job. Một subscriber `ResidencyEnded` lỗi bền vững (QR/AMN/xe ở lát sau) với **một** quan hệ làm hoàn tác cả lô; vì `orderBy('id')` + `limit`, hàng lỗi luôn nằm trong lô ⇒ sweep kẹt vĩnh viễn cho mọi quan hệ, mỗi ngày. Kết hợp `apply_end` hết số lần thử (dead), các quan hệ đó ở `active` mãi: quyền app vẫn bị Policy chặn, nhưng phần thu hồi QR/xe/đặt chỗ của FR-RES-05 không bao giờ chạy. Lô dài còn giữ khóa hàng lâu, chặn `end` của BQL. | FACT: code; brief yêu cầu "sweep bắt quan hệ quá hạn mà job mất". ASSUMPTION: subscriber lỗi bền vững là khả năng thực tế khi thêm QR/xe. | Sweep chỉ **fan-out**: với mỗi id quá hạn, enqueue `residency.apply_end` riêng (một job = một giao dịch = một quan hệ), dedupe theo ngày sweep, ví dụ `residency.apply_end:{id}:{valid_to}:sweep:{today}` để không đụng job gốc đã `dead`. Cách khác: savepoint cho từng hàng và bỏ qua hàng lỗi (ghi log/audit lỗi). Thêm test: một quan hệ có subscriber lỗi không chặn quan hệ khác trong cùng sweep. |
| RV-03 | Low | SRS FR-RES-10 (dòng 125); brief §T08-S01-3 "Nghiệm thu" | AC của FR-RES-10 có vế "hệ thống **đề nghị tạo điều chỉnh**" cho thông báo phí đã phát hành. PR này chỉ có lý do + `ResidencyEnded.retroactive = true` (móc nối), chưa có đề nghị điều chỉnh (BILL ở S07). Nếu PR/ma trận ghi FR-RES-10 "xong" là truy vết sai. | FACT: SRS dòng 125; không có code billing trong diff. | Ghi trong PR và truy vết: FR-RES-10 **một phần** (lý do hồi tố, sự kiện có cờ `retroactive`); vế đề nghị điều chỉnh chuyển S07 (subscriber `ResidencyEnded` với `retroactive`). |
| RV-04 | Low | `residency-end.service.ts:128-134`; `residency.service.ts` create/approve | Chỉ `end` mới enqueue `apply_end`. Quan hệ được **tạo kèm `valid_to`** (`CreateResidencyDto.valid_to`) rồi được duyệt không có job; chỉ sweep 00:05 đóng hàng (sự kiện trễ ~5 phút; trễ 1 ngày nếu tồn > 500). Quyền app vẫn đúng giờ nhờ Policy. | FACT: code. ASSUMPTION: chưa đọc approve để chắc không enqueue (grep không thấy `queue.enqueue` trong `residency.service.ts`). | Khi duyệt quan hệ có `valid_to`, enqueue `apply_end` cùng dedupe key; hoặc ghi rõ chấp nhận độ trễ 5 phút. |
| RV-05 | Low | `residency-end.service.ts:219-223` | Ở nhánh hồi tố (người dùng thực hiện), `cancelPending` ghi `userId: null`, mất người chịu trách nhiệm trên bản ghi hủy duyệt (audit `residency.end` vẫn có actor). | FACT: code. | Truyền `actor.userId` xuống `markEnded` cho nhánh `end`; `null` chỉ cho job. |
| RV-06 | Low | `residency.service.ts:182-192` | Kiểm `replaces_residency_id` đúng phạm vi (cùng căn ⇒ cùng tòa đã qua Policy, không lộ tồn tại: id lạ và id căn khác cùng trả 400). Chưa có: (a) một quan hệ cũ có thể bị **nhiều** quan hệ mới thay; (b) không so ngày (`valid_from` mới so với `valid_to` cũ). SRS không nói rõ, nên không tự thêm quy tắc. | FACT: code + test `:433-450`. ASSUMPTION: có cần ràng buộc 1-1 hay không chưa được SRS xác nhận. | Giữ nguyên; ghi câu hỏi ở "Needs the user". Nếu người dùng chọn 1-1: chỉ mục unique một phần trên `replaces_residency_id` (migration). |
| RV-07 | Low | `residency-end.test.ts:378-394`, toàn file | Test hoàn tác không kiểm mã HTTP trả về, cũng không kiểm Idempotency-Key dùng lại được sau khi hoàn tác. Không có test đồng thời (hai `end` song song; `end` hồi tố song song với `apply_end`). Không có test cho RV-01, RV-02. | FACT: test. | Thêm `.expect(500)` (hoặc mã đã định) và một lần gọi lại cùng key; một test `Promise.all` hai `end`; test cho RV-01/RV-02. |
| RV-08 | Low | `residency-end.service.ts:175` | `this.clock.today() as unknown as Date` nói dối kiểu cột; chạy được vì PG tự ép `text` → `date`, nhưng dễ vỡ khi đổi driver/kiểu. | FACT: code. | Dùng `sql<string>` cast `::date` hoặc so trên cột đã chọn dạng text như `selectResidency`. |
| RV-09 | Low | `residency-end.service.ts:88`, `:145` | `retro_end_reason` là văn bản tự do đi vào `residency` và `audit.reason`; không thể chặn PII bằng code. D-022 chỉ cấm gửi ra AI ngoài, dữ liệu ở lại nội bộ. | FACT: code + mô tả DTO. | Không đổi code; giữ gợi ý "không ghi dữ liệu cá nhân" ở UI. |

**Đã kiểm, không có lỗi (FACT trừ khi ghi khác):**
- Biên ngày VN: `retroactive = valid_to < clock.today()` (chuỗi `YYYY-MM-DD`, `today()` = `businessDate(now)`); `valid_to == hôm nay` giữ `active`; `run_at = startOfDay(nextDay(valid_to))` = 00:00 +07:00 ngày kế; `closeIfDue` đóng khi `valid_to < today`. Test có 23:59:59 / 00:00:00 / 00:00:30 và `run_at = …T17:00:00Z`.
- Idempotency: claim nằm trong cùng giao dịch nên lỗi 422/409/subscriber hoàn tác cả claim; endpoint gồm id (`normalizeEndpoint` giữ id); hash gồm `valid_to` + lý do đã trim; replay trả trạng thái hiện tại (nhất quán với `create`).
- Đồng thời: `end`, `apply_end`, `sweep` đều khóa `FOR UPDATE` rồi đọc lại; thứ tự khóa residency → approval khớp với approve (`residency.service.ts:328`, `:343`); enqueue trùng dedupe key trả `created: false`, không lỗi. Job chạy lại là no-op (test `:313-323`).
- Mechanism B: publish trong giao dịch; test hoàn tác cho request (`:378`) và job + retry (`:396`) (tin vào test, chưa đọc `EventBus`).
- Authz: 403 vai trò trước, 404 cho id lạ/khác tòa (`authorizeObject` + `residencyRef`), test NT-B `:461`. Payload job chỉ có id (`assertIdOnlyPayload`), audit chỉ có trạng thái/ngày; payload sự kiện chỉ id + ngày.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Sửa: `end` trả 409 khi `valid_to` hiện tại < hôm nay và ngày mới ≥ hôm nay; ngày mới cũng ở quá khứ vẫn đi nhánh hồi tố. Q-A dùng mặc định (dời về sau được khi chưa hết hạn). | Test `RV-01` trong `residency-end.test.ts` (409 rồi hồi tố 200) |
| RV-02 | ACCEPT | Sửa: `sweepEnd` chỉ fan-out một job `apply_end` cho mỗi quan hệ quá hạn (dedupe `…:{valid_to}:sweep:{today}`), nên một quan hệ lỗi không chặn quan hệ khác. | Test `RV-02` (subscriber lỗi cho một id, id còn lại `ended`); test sweep cũ cập nhật |
| RV-03 | ACCEPT | Ghi trong PR/handoff: FR-RES-10 một phần; vế đề nghị điều chỉnh thuộc S07 (subscriber `ResidencyEnded.retroactive`). | PR #88 mô tả |
| RV-04 | DEFER | Chấp nhận độ trễ ~5 phút cho quan hệ tạo kèm `valid_to`; quyền app vẫn đúng giờ nhờ Policy. Có thể thêm job khi duyệt ở lát sau. | Đọc code: Policy kiểm ngày mỗi request |
| RV-05 | ACCEPT | Sửa: `markEnded` nhận `byUserId`; nhánh `end` truyền `actor.userId`, job truyền `null`. | typecheck + test |
| RV-06 | DEFER | Q-B dùng mặc định: cho phép nhiều quan hệ mới thay một quan hệ cũ, không thêm ràng buộc. | Không đổi code |
| RV-07 | PARTIAL | Đã thêm test RV-01/RV-02. Test đồng thời và mã HTTP của hoàn tác để sau (khóa hàng `FOR UPDATE` đã được review đọc xác nhận). | `residency-end.test.ts` |
| RV-08 | DEFER | Giữ cast (cùng mẫu với code hiện có, PG ép kiểu); đổi khi đổi driver. | Test sweep chạy trên PG thật |
| RV-09 | DEFER | Không đổi code, theo đề xuất của reviewer. | — |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |
| RV-02 | | |

## Needs the user
- **Q-A (RV-01, quy tắc nghiệp vụ chưa có trong SRS):** `POST /residencies/{id}/end` có được dời `valid_to` **về sau** không? Mặc định đề xuất (PROPOSAL): được, chỉ khi quan hệ chưa hết hạn (`valid_to` hiện tại ≥ hôm nay); quan hệ đã hết hạn thì 409, muốn ở tiếp phải tạo quan hệ mới. Có audit before/after.
- **Q-B (RV-06):** một quan hệ cũ có được nhiều quan hệ mới "thay" (`replaces_residency_id`) không? Mặc định đề xuất: cho phép (đồng chủ/ở ghép), không thêm ràng buộc.

## Checkpoint
Done: review PR #88 tại `a66e70b`. Quyết định: không có High; 2 Medium (RV-01, RV-02) chặn merge theo D-110 cho tới khi sửa hoặc người dùng chấp nhận. Câu hỏi mở: Q-A, Q-B. Bước tiếp: tác giả trả lời từng dòng, sửa RV-01/RV-02 + test, reviewer re-check.
