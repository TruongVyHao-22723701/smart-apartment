# Review — PR #236 tổng báo cáo tuổi nợ trên toàn tập (QA-39) (Claude opus-architect, 04/12/2026)

**Scope:** `git diff origin/main...HEAD -- apps/api/src apps/api/test` (debt.service.ts, debt.dto.ts, test/pay/debt.test.ts);
debt.service.ts dòng 20–135, 325–430; pay.common.ts (`encodeCursor`/`decodeCursor`); DebtPage.tsx dòng 128–215 (consumer, không đổi).
**Branch + commit SHA reviewed:** `claude/fix-debt-aging-total@1c68018`.
**Not reviewed:** không chạy test (CI là cổng kiểm thử; `checks` đang pending lúc review); không đọc định nghĩa view `v_receivable_balance` và fixture test ngoài đoạn diff.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết quả đã kiểm (FACT, đọc mã)
- Phạm vi không đổi, không nới rộng: điều kiện `scope.kind` (all / buildings / còn lại = `false`) và `building_id`/`period_id` nằm trong CTE `grouped`, nên `totals` chỉ cộng đúng tập người gọi được đọc. Cursor/limit chỉ áp ở CTE `page`.
- Tập rỗng: `totals` là aggregate không GROUP BY nên luôn trả 1 dòng (0); `LEFT JOIN page ON true` cho 1 dòng `key` null, được lọc bỏ. Cursor quá cuối cho cùng kết quả. Đúng.
- Thứ tự: `ORDER BY p.id` trên bigint (số, không phải text); `LIMIT limit+1` chỉ khi `apartment`; `next_cursor` dựa trên `groups.length > limit`. Đúng.
- `decodeCursor` kiểm `ID` trước khi `::bigint`, nên cursor sai trả 400, không 500.
- Đổi số: `SUM` trả numeric → text → `Number`; an toàn tới ~9·10^15 VND.
- Consumer `DebtPage` lấy `total_vnd` của trang mới nhất (`{...data, rows: [...]}`): trước đây hiển thị sai sau "Tải thêm", nay đúng mà không cần sửa web.
- Assertion test đúng với logic: cả 3 trang + `byUnit` có cùng `total_vnd`/`totals`; trang 2 chỉ `u2`, `next_cursor` null; cursor sau `u2` trả `rows: []` với tổng giữ nguyên.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | debt.service.ts CTE `totals` (`SUM(current)`, `t.current`, `p.current`) | Cột tên `current` được tham chiếu không trích dẫn. Hợp lệ vì `CURRENT` là từ khóa không dành riêng trong PostgreSQL, nhưng dễ vỡ khi sửa sau này và CI chưa xác nhận lúc review. | ASSUMPTION (từ khóa không dành riêng, theo bảng từ khóa PG; mã cũ đã dùng `AS current`); CI pending | Giữ nếu CI xanh; tùy chọn đổi alias nội bộ thành `cur` hoặc `"current"`. |
| RV-02 | Low | debt.dto.ts mô tả `total_vnd` | "giống nhau ở mọi trang" chỉ đúng khi sổ không đổi giữa các lần tải trang; mỗi trang là một snapshot riêng. | FACT (mỗi request một câu lệnh/transaction riêng) | Sửa mô tả: "tính trên toàn bộ tập đã lọc tại thời điểm gọi". |
| RV-03 | Low | test/pay/debt.test.ts | Chưa có ca phạm vi rỗng (scope `false` hoặc không còn nợ) với `group_by=apartment`, và chưa có ca `building_id` thu hẹp tổng khi nhóm theo căn. | FACT (đọc diff) | Thêm 1 assertion `totals` = 0, `rows` = [] cho người không có phạm vi; follow-up được. |
| RV-04 | Low | debt.service.ts:345–349 (không đổi) | Có sẵn từ trước: scope `buildings` bỏ qua `scope.unitIds` trong báo cáo (chỉ thu hẹp, không nới rộng). Ngoài phạm vi PR. | FACT | Không làm trong PR này. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | REJECT | Test API chạy câu SQL này trên PostgreSQL thật ở CI `checks`; merge chỉ khi xanh, nên lỗi cú pháp không lọt được | Không đổi alias |
| RV-02 | ACCEPT | Đúng: mỗi trang là một request, một snapshot | Sửa mô tả `total_vnd` trong DTO, sinh lại `openapi.json`, `api/schema.ts` |
| RV-03 | DEFER | Điều kiện scope và `building_id` không đổi, đã có ca ngoài scope/`building_id` ở nhóm Tòa trong cùng test; mã qua mốc đóng băng | Follow-up thêm ca nhóm Căn |
| RV-04 | DEFER | Có sẵn trên `main`, chỉ thu hẹp quyền đọc, ngoài phạm vi QA-39 | Follow-up |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | N/A | REJECT, không sửa; CI `checks` xác nhận câu SQL |
| RV-02 | YES | Re-check bằng haiku-scout trên `ead78b5`: chỉ đổi mô tả DTO và tệp sinh, không đổi logic |
| RV-03 | N/A | DEFER |
| RV-04 | N/A | DEFER |

## Needs the user
Không có. Không đụng quyết định APPROVED, phạm vi bảo mật/PII hay chi phí.

## Checkpoint
Done: review mã + test. Kết luận: không có High/Medium; merge được khi CI `checks` xanh trên head. Open: CI pending (xác nhận RV-01 khi chạy thật). Next: tác giả trả lời RV-01…RV-04 (đều có thể DEFER).
