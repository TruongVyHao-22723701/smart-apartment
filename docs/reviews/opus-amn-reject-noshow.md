# Review — AMN reject + no-show, CR-007 (Claude opus-architect, 10/11/2026)

**Scope:** PR #141 `feat(amn): add reject and no-show endpoints (CR-007)`, diff `origin/main...origin/claude/goofy-tu-b51f3e`: `grants.ts`, `amn.controller.ts`, `booking.service.ts` (`reject`, `markNoShow`), `apps/api/test/amn/amenity.test.ts` (khối CR-007), `tests/authz/fixtures/amenity.json` (đọc lướt), `grants.drift.test.ts`, `permission-matrix.json`, `api-contract-v0.1.md` §8.11, `security-design-v0.1.md` §5.2, `fr-design-matrix-v0.1.md`, `cr-007-amn-reject-no-show.md`; đối chiếu migration `20261106200000_amn_amenity.sql` (EXCLUDE, GRANT, cột `noshow_threshold`), `amn-jobs.service.ts` (CAS của job), D-127.
**Branch + commit SHA reviewed:** `claude/goofy-tu-b51f3e@a445a7b` (a445a7bd2a14bca62d436a248e2ce932a9ac10b4).
**Not reviewed:** không chạy test (`npm test`, `test:authz`, `openapi:check`); không đọc `openapi.json`/`apps/web/src/api/schema.ts` (file sinh); không đọc mã `enforcer.authorize`/`idempotent`/`releaseSeats` (giả định giống đường `approve`/`cancel` đã review ở S12); CI chưa kiểm.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| AN-01 | Low | `docs/design/cr-007-amn-reject-no-show.md` dòng "Chưa làm (giữ ASK)" | CR ghi nhắc no-show vượt ngưỡng chưa làm vì "ngưỡng chưa có cột cấu hình". Sai: `amenity_rule.noshow_threshold` đã có (migration dòng 34, CHECK > 0) và đã nhận/trả qua API cấu hình luật (`amn.dto.ts:123,231`, `amn.rules.ts:26`). Hoãn vẫn được (phạm vi CR), nhưng lý do ghi sai một FACT. | FACT (migration + DTO trên nhánh) | Sửa lý do thành "cột `noshow_threshold` đã có; chưa làm cơ chế đếm/nhắc (chưa rõ kênh nhắc và người nhận)" và giữ là việc còn mở của FR-AMN-05. |
| AN-02 | Low | `docs/design/security-design-v0.1.md` §14.1 (dòng ~340) và §20 (dòng ~507) | Còn câu ở thì hiện tại "1.305 cặp, 145 action" (§14.1) và "ma trận giữ 145 action, 216 cặp" (§20). §5.2 "Quy mô" và drift test đã lên 147/218/1323 nên hai chỗ này lệch. | FACT (`git grep`) | Ghi chú ngắn "(trước CR-007; nay 147/218/1323, xem §5.2)" ở hai chỗ, trong phạm vi CR-007. |
| AN-03 | Low | `booking.service.ts` `markNoShow`, `audit.before` | `before.status` lấy từ `found` đọc ở giao dịch trước; nếu job `completed` chạy xen giữa, audit ghi `confirmed` thay vì `completed`. Không ảnh hưởng trạng thái, chỉ độ chính xác audit. | FACT (mã); ASSUMPTION về khả năng xen kẽ | Đọc lại lượt trong cùng tx (hoặc `SELECT … FOR UPDATE` trước UPDATE) để lấy trạng thái trước. |
| AN-04 | Low | `booking.service.ts` `markNoShow`; migration EXCLUDE `WHERE status IN ('requested','confirmed')` | Ghi no-show khi lượt đang diễn ra (`start_at <= now < end_at`): chế độ slot nhả EXCLUDE (phần còn lại và đệm có thể bị đặt mới với `start > now`), chế độ sức chứa giữ nguyên `amenity_slot_load`. Hai chế độ cư xử khác nhau; CR chỉ nói "đã qua giờ". | FACT (mã + migration) | Chấp nhận và ghi một câu trong CR C2, hoặc đổi điều kiện thành `end_at <= now` nếu muốn không đụng chỗ đang chạy. Mặc định: giữ, ghi vào CR. |
| AN-05 | Low | `apps/api/test/amn/amenity.test.ts` (hcB reject/no-show) | Test HC tòa khác chấp nhận `403` hoặc `404`, trong khi fixture authz ghi `other-building` = 404. Test lỏng hơn hợp đồng. | FACT | Ghim `.expect(404)` cho khớp fixture và security §3 bước 5–6. |

Kết quả kiểm theo yêu cầu (không thành finding):
- (1) Quyền: hai action chỉ cấp `ADMIN_CSKH`; `authorizeAction` trước khi kiểm id (cư dân/bảo vệ 403, không lộ tồn tại); `authorize` theo `resource(found)` có `buildingId` như `approve`; fixture có hàng deny cho các vai còn lại và `other-building` 404; `grants.ts` ↔ `permission-matrix.json` ↔ drift test khớp (147 action, 218 cặp, 1323).
- (2) Reject: CAS `status = 'requested'` trong cùng tx với `releaseSeats` và audit; `quota_consumed=false`; `cancelled_at` từ `Clock`. Chạy đua với approve/cancel/job `not_approved` đều là UPDATE có điều kiện trạng thái, bên thua nhận 0 dòng ⇒ 409; ghế trả đúng một lần (test replay + `booked: 0`).
- (3) No-show: chỉ `confirmed`/`completed` và `start_at <= clock.now()` (giá trị tham số, không `now()` DB, không `new Date()`); giữ `quota_consumed`, không trả chỗ; lặp ⇒ 409; job `completed` dùng CAS `confirmed` nên không ghi đè `no_show`.
- (4) CR-007 có căn cứ D-127 (3) (USER DECISION, ủy quyền coordinator). Sửa api §8.11 (2 dòng), security §5.2 (hàng Đặt tiện ích + Quy mô), fr-design-matrix (FR-AMN-03/05) nằm trong phạm vi C4.
- (5) Không có migration, không đổi `package.json`/lockfile (diff stat 14 file); GRANT `sa_app` có sẵn đủ cột.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| AN-01 | | | |
| AN-02 | | | |
| AN-03 | | | |
| AN-04 | | | |
| AN-05 | | | |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| AN-01 | | |
| AN-02 | | |
| AN-03 | | |
| AN-04 | | |
| AN-05 | | |

## Needs the user
- Nhắc no-show vượt ngưỡng (FR-AMN-05) vẫn mở dù cột cấu hình đã có. Mặc định: làm trong một task AMN sau, nhắc qua `staff_alert` cho HC của tòa, không khóa tài khoản; không chặn merge PR này.

## Checkpoint
Done: review hẹp PR #141 tại `a445a7b`, 0 High, 0 Medium, 5 Low. Decisions: không. Open: AN-01…AN-05, chưa chạy test/CI. Next: tác giả trả lời; Claude có thể merge khi CI xanh (không còn High/Medium theo D-110).
