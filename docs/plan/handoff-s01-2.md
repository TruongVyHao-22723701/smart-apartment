# Handoff — T08-S01-2 (PR #81, `claude/s01-2-people`)

**Trạng thái:** mã xong, kiểm cục bộ PASS (typecheck, lint, format, build, deps, db:types, openapi, npm test 206+40+43, test:authz 58, seed tất định, check.ps1). #78 và #76 đã merge. Opus review xong (`docs/reviews/opus-architect-s01-2.md`): RV-01/02 đã sửa, RV-04/05 xử lý, RV-06/07 DEFER.
**RV-03 đã chốt (D-113) và sửa; trước đó chặn merge:** RV-03 (Medium, riêng tư): HC theo tòa thấy PII của nhân viên chưa có quan hệ cư trú. Sửa cần `person.created_by` hoặc cổng đọc từ `auth` (CR DBML/schema), `res` không được đọc bảng auth. Mặc định đề xuất: thêm `person.created_by`, nhân viên theo tòa chỉ thấy người có quan hệ trong tòa hoặc do chính họ tạo chưa gắn căn.
**Đọc:** review file §Findings RV-03, `person.service.ts` `visible()`.
**Việc kế:** opus re-check RV-01/02/03 → CI xanh → merge #81 (D-110); CR nhỏ ghi `person.created_by` vào DBML; sau đó S01-3 → CR-004 → L0B-4… → S01-4 (Codex).
**Usage (`usage_report.py 1`, session này):** sonnet-5-5 req 79, cacheR 7.6M (avg ctx 96K), cacheW 182K, out 31K; Bash 46; agents opus-architect 1 (hai lượt, một lần hết 25 turn giữa chừng: lần sau dặn đọc ít file hơn).
