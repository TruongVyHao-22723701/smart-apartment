# Review — QA follow-up đồng hồ nước và mã chuyển đồ, PR #227 (Claude opus-architect, 02/12/2026)

**Scope:** review bảo mật/riêng tư (D-137) của `git diff origin/main...fabd615` (base `origin/main@9927bfa`), bỏ qua
`openapi.json`/`schema.ts` sinh tự động: (1) QA38-01 `apps/api/src/modules/qr/move-request.service.ts` `list` +
`qr.common.ts` `inWindows`/`residentWindows`, test QA38-01/QA38-04; (2) QA-07 `modules/mtr/replacement.service.ts`,
`mtr.dto.ts` (`meter_serial_no`, `meter_kind`); (3) QA-01 `apps/web/src/features/meter/MeterPage.tsx` đối chiếu
`apps/api/src/auth/policy/grants.ts`, `READ_ACTIONS` ở `period.service.ts`, `reading.service.ts` `listMeters`/`list`.
**Branch + commit SHA reviewed:** `claude/qa-meter-qr-followups@fabd615`.
**Not reviewed:** không chạy test (CI `checks` là cổng); không đọc lại `docs/plan/qa-findings-0312.md` ngoài diff; không
kiểm tra quyền `billing_period.open` của SYSADMIN (hành vi nút "Mở kỳ" không đổi trong PR).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

Các điểm đã kiểm, không có vấn đề (FACT, đọc mã ở `fabd615`):
- QA38-01: `inWindows` dùng đúng các cửa sổ `windows` đã lọc SQL nhánh cư dân (cùng `unitId`, `from`, `before`), nên
  mã chỉ cấp cho hàng nằm trong quan hệ cư trú của chính người gọi, kể cả khi hàng được thấy qua vai nhân viên
  (`staffIds`/`staffAll`). `create`, `approve`, `reject` luôn trả `tokenKey = null`; chỉ `list` cấp khóa. Không thấy
  `setTypeParser` trong `apps/api/src`, nên `created_at` là `Date` và phép so sánh hợp lệ. Test QA38-01 phủ đúng ca
  nhân viên + cư dân với hộ trước.
- QA-07: `list` vẫn lọc theo `meter_replacement.read_pending` (BQL_HEAD, theo tòa) hoặc `requested_by = actor`; `request`
  và `approve` chỉ trả hồ sơ người gọi đã được ủy quyền trên đồng hồ/tòa. Hai cột mới lấy từ `meter` đã `innerJoin`
  sẵn (cùng hàng đã lộ `meter_id`, `building_id`); không cấp quyền mới. Số seri là mã thiết bị (dữ liệu tổng hợp),
  không phải PII (D-022). Test có ca tòa khác (`bqlB`) không thấy hồ sơ.
- QA-01: `ENTRY_ROLES` khớp `meter_reading.record` (ACCOUNTANT, TREASURER, TECH), là action duy nhất của `listMeters`;
  `list` chỉ số thêm `meter_reading.verify` (TECH, đã trong ENTRY). `REPLACEMENT_ROLES` khớp `read_pending` (BQL_HEAD) ∪
  `request` (ENTRY). `PERIOD_ROLES` là tập con của `READ_ACTIONS` (ENTRY ∪ `fee_notice.read` = ADMIN_CSKH, BQL_HEAD,
  ACCOUNTANT, TREASURER). `can()` là hợp các vai, nên tài khoản nhiều vai (BQL_HEAD + TECH) vẫn gọi đủ API. Nút duyệt
  khóa chỉ số (BQL_HEAD, cần `period` từ danh sách kỳ) và nút duyệt thay đồng hồ (BQL_HEAD trong `REPLACEMENT_ROLES`)
  vẫn hoạt động. Web chỉ hẹp lại lời gọi, API vẫn quyết định.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| QMQ-01 | Low | `MeterPage.tsx:17` `PERIOD_ROLES`; `period.service.ts:37`; `grants.ts:129` | `READ_ACTIONS` còn `period_close_summary.read` (BQT_REP, scope `P` = chỉ gán global). `PERIOD_ROLES` không có BQT_REP, nên BQT_REP toàn dự án mở trang thấy "không có quyền xem danh sách kỳ" dù API cho đọc. Hướng chặt hơn API, không lộ dữ liệu; BQT_REP không có thao tác nào trên trang này. | FACT (grants + READ_ACTIONS). ASSUMPTION: BQT_REP không cần xem trạng thái chỉ số ở trang này. | Giữ nguyên; thêm chú thích cạnh `PERIOD_ROLES` rằng BQT_REP cố ý bỏ (thêm vào sẽ làm BQT_REP gán theo tòa nhận 403 vì `P`). |
| QMQ-02 | Low | `replacement.service.ts:142-146` (nhánh `requested_by`) | Người lập hồ sơ đã mất vai/tòa vẫn thấy hồ sơ cũ của mình, nay kèm số seri và loại đồng hồ. Trước PR họ đã thấy `meter_id`, `building_id`, chỉ số; họ cũng biết số seri lúc lập hồ sơ. Không phải PII. | FACT (lọc `r.requested_by = actor.userId`). | Chấp nhận, không đổi. |
| QMQ-03 | Low | `apps/api/test/mtr/metering.test.ts:377`; `MeterPage.test.tsx` | Thiếu test: (a) nhánh `requested_by` (`techA`) có `meter_serial_no`; (b) web cho tài khoản nhiều vai (BQL_HEAD + TECH) và ADMIN_CSKH (chỉ gọi `/billing-periods`). | FACT (đọc diff). | Tùy chọn: thêm 2 assertion/test nhỏ; không chặn merge. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| QMQ-01 | DEFER | Đọc báo cáo review: web chặt hơn API, không lộ dữ liệu; đóng băng mã. | Không đổi mã. |
| QMQ-02 | ACCEPT | Hành vi chấp nhận được, số seri không phải PII (theo đề xuất reviewer). | Không đổi mã. |
| QMQ-03 | DEFER | Test tùy chọn, không chặn merge. | Follow-up nếu còn thời gian. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| QMQ-01 | | |
| QMQ-02 | | |
| QMQ-03 | | |

Cả ba finding Low không kéo theo đổi mã nên không cần re-check.

## Needs the user
Không có. PR không cấp thêm quyền, không đổi grant, không đụng dữ liệu cá nhân.

## Checkpoint
Done: review 3 phạm vi ở `fabd615`; 0 High, 0 Medium, 3 Low. Decisions: không. Open questions: không. Next step: tác
giả trả lời QMQ-01…03 (mặc định: ACCEPT QMQ-02, DEFER QMQ-01/QMQ-03), CI `checks` xanh thì merge được theo D-110/D-137.
