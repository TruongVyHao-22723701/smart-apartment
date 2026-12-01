# Review — PR #214: nhãn `authz.denied` cho danh sách rỗng (Claude opus-architect, 01/12/2026)

**Scope:** `git diff origin/main HEAD -- apps/api/src`: `PolicyEnforcer.actsAsResident` (`auth/policy/enforcer.ts`) và 8 chỗ gọi
(`amn/booking`, `ntf/announcement`, `qr/access-pass`, `qr/move-request`, `res/people/residency`, `res/space/space`,
`res/vehicle/vehicle`, `tkt/ticket`). Đối chiếu `policy.service.ts` (`decide`, `scopeFor`, `residentScope`), `grants.ts`,
`actor.loader.ts`, `policy.guard.ts`, `auth.module.ts`, `pg-residency.reader.ts`, và test `apps/api/test/auth/auth.test.ts` (phần diff).
**Branch + commit SHA reviewed:** `claude/followup-199-195@6ac262fa604aa9c3270f2aeda2609e846a5c0508`.
**Not reviewed:** UI (`apps/web/src/features/mnt/AssetScanPage*`), các service danh sách khác không đổi; không chạy test (CI là cổng, D-137).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận kiểm chứng (FACT, đọc mã)
- `actsAsResident` chỉ khác điều kiện cũ (`assignments.some(RESIDENT)`) khi actor **không có role assignment nào còn hiệu lực hôm nay**
  (ActorLoader chỉ nạp dòng hiệu lực), có `personId`, có reader, và có ≥ 1 residency (mọi trạng thái).
- Trong cả 8 service, nhãn cư trú (`*.read_own`, `move_request.create`) **trùng đúng** action dùng cho `scopeFor` phía cư dân. Mọi nhãn
  cư trú chỉ cấp `RESIDENT`; mọi nhãn dự phòng (`*.read`, `read_pending`, `read_assigned`, `lookup`, `announcement.write`,
  `move_request.approve`) không chứa `RESIDENT`; không nhãn nào `_bqt`, `projectOnly`, hay `history.read_own`.
- Với actor không role: `scopeFor(X)` rỗng ⇔ không có residency hiệu lực (nhánh thường: gom unit hiệu lực; `announcement.read_own` thuộc
  PERSON_OWNED: `self` ⇔ có hiệu lực). Khi đó `decide(X)` không resource → `residentScope` trả `not_a_resident` → `action_not_granted` 403;
  nhãn cũ → không vai trò nào khớp → `action_not_granted` 403. **Cùng mã 403, cùng reason, cùng thân lỗi; trả về `[]` không đổi.**
  Lập luận của tác giả đúng (trừ cửa sổ race RV-02).
- DI: `ResidencyReader` luôn được AuthModule cung cấp (mặc định `NoResidencyReader`) cùng module với `PolicyEnforcer`; test tự `new` 4 tham số
  → `undefined` → hành vi cũ. Lời gọi đều nằm ngoài `tx.run` (access-pass/move-request đã xong `tx.run` trước đó) → không lồng transaction.
- Không lộ dữ liệu mới: helper chỉ trả boolean; audit row chỉ đổi `attempted_action`.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `apps/api/test/auth/auth.test.ts` ~234–245, 266–274 | Test hồi quy không phân biệt mã cũ và mới: dòng RESIDENT "leftover" (`valid_from` 2026-01-01, `valid_to` NULL) vẫn hiệu lực nên nằm trong `actor.assignments`; `actsAsResident` trả `true` ở dòng đầu, mã cũ cũng ra `unit.read_own`. Nhánh đọc reader (mục đích của PR) chưa được test nào chạm. Không phải lỗi an ninh/tiền, có thể làm follow-up theo D-137. | FACT: `actor.loader.ts` không lọc theo role; test không xóa/hết hạn dòng đó trước `GET /units`. | Đặt `valid_to` quá khứ (hoặc xóa) dòng RESIDENT trước `GET /units`, hoặc thêm unit test `actsAsResident` với `InMemoryResidencyReader`: không role + relation `ended` → true; staff + relation → false; không reader → false. |
| RV-02 | Low | `enforcer.ts` `actsAsResident` + `policy.service.ts` `decide` | Race: `scopeFor` và `decide` đọc residency/`today` hai lần. Nếu residency vừa thành hiệu lực giữa hai lần đọc (duyệt đồng thời, qua nửa đêm), nhãn mới cho `allow` → 200 với `[]` thay vì 403. Không lộ dữ liệu; actor có dòng RESIDENT đã có cùng race từ trước. | FACT (mã); ASSUMPTION: cửa sổ ms, thực tế hiếm. | Không cần sửa; ghi nhận. |
| RV-03 | Low | `enforcer.ts` `actsAsResident` | Thêm một truy vấn `residency` cho actor không role; lỗi DB ở đây → 500 thay vì 403. Không phải lỗi mới trên thực tế: `scopeFor` vừa gọi cùng reader trong cùng request. Docstring chỉ nhắc "residency ended" nhưng điều kiện gồm cả `pending`/`rejected` (người mới nộp hồ sơ cũng mang nhãn `*_own`). | FACT | Tùy chọn: sửa docstring cho khớp ("any relation, including pending/rejected"). |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Dòng RESIDENT còn hiệu lực nên mã cũ cũng đạt (đọc test, `actor.loader.ts`) | Test cho dòng đó hết hạn (`valid_to` 2026-11-01) trước `GET /units`; CI chạy |
| RV-02 | DEFER | Chỉ trả danh sách rỗng, không lộ dữ liệu; race đã có từ trước | Không sửa |
| RV-03 | ACCEPT | Docstring thiếu pending/rejected | Sửa docstring; truy vấn thêm giữ nguyên |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Tại `bec474f`: `UPDATE role_assignment SET valid_to = '2026-11-01'` chạy trước `GET /units`. Lúc đó tài khoản chỉ có dòng RESIDENT (ADMIN_CSKH thêm sau). Hôm nay của test là 2026-11-02 (suy ra từ `lastDay` 11-02 hiệu lực, `expired` 11-01 không), nên ActorLoader trả `assignments = []` → `actsAsResident` đi qua reader (các relation ended/pending/rejected/future) → `unit.read_own`. Mã cũ sẽ ra `unit.read`, nên test giờ phân biệt được. Các khẳng định sau vẫn đúng: `/me` vốn loại dòng RESIDENT (`auth.service.ts` `role_code != RESIDENT`); ADMIN_CSKH chèn sau với `valid_from` 2026-01-01, `valid_to` NULL; `audit_log` chỉ có một dòng `authz.denied` (các lần gọi `/me` trước đó là `@SessionOnly`, không bị từ chối). |
| RV-02 | DEFER (chấp nhận) | Đồng ý: chỉ ra `[]`, không lộ dữ liệu. |
| RV-03 | YES | Docstring đã nêu ended/pending/rejected. |

## Needs the user
Không có. Không chạm quyết định APPROVED, PII, chi phí hay phạm vi.

## Checkpoint
Done: review phần đổi nhãn audit tại `6ac262f`. Kết luận: không actor nào đổi kết quả cấp quyền, mã lỗi hay dữ liệu trả về (ngoại trừ race RV-02
vô hại); không lỗi DI/transaction mới. Findings: 0 High, 1 Medium (test không chứng minh thay đổi), 2 Low. Next: tác giả sửa RV-01 (hoặc mở
follow-up), CI xanh thì merge được theo D-110/D-137.
Re-check tại `claude/followup-199-195@bec474f2bb3cc766a0f18ddc9aac0e8574a127e3`: RV-01 và RV-03 đã sửa, RV-02 DEFER được chấp nhận. Không còn finding
High/Medium mở. Next: push, CI `checks` xanh thì merge (D-110/D-137). Tôi không chạy test; việc test đạt do CI xác nhận.
