---
name: implement-business-slice
description: "Triển khai một lát nghiệp vụ S02…S19 (hoặc một task T08-Sxx-n) của Smart Apartment từ tài liệu đã duyệt, không phân tích lại hệ thống: đọc đúng mục kế hoạch/brief, kiểm phụ thuộc, viết brief ngắn, code + test, regenerate tệp sinh, rebase, PR đúng template, cập nhật STATE. Dùng khi được giao một lát/task triển khai; không dùng cho thiết kế, SRS, ADR hay review."
license: MIT
metadata:
  version: "0.1"
---

# implement-business-slice

Mục tiêu: một session = một lát/task độc lập, ngữ cảnh tối thiểu, không mở rộng phạm vi. Luật gốc ở `AGENTS.md`
(§ Active constraints); điều phối ở `docs/plan/orchestration-v0.1.md`. Skill này chỉ gom thứ tự đọc và danh sách việc.

## 0. Điều kiện bắt đầu (trước khi đọc gì khác)
1. `docs/plan/STATE.md` (≤ 30 dòng) và, nếu là session nối tiếp, `docs/plan/handoff-<task>.md`.
   Đọc cả `docs/plan/lessons.md` (~9 KB, một lần): tránh lỗi lặp (migration trùng timestamp, `bash -c` nháy lồng, `sleep` bị chặn, Edit trước khi Read, log đổ vào ngữ cảnh).
2. Phụ thuộc đã merge: `gh pr list --state merged --limit 30`, cột "Phụ thuộc / bắt đầu khi" của lát. Chưa đủ → dừng, báo.
3. Không trùng chủ module: `gh pr list` + `git worktree list`. Có session khác đang giữ module/tệp nóng → dừng.
4. Model/effort theo `orchestration-v0.1.md` §3. Lát tiền/nhất quán/bảo mật (S06, S07, S08, S12-2, S14-3, S16, auth/Policy) cần review `opus-architect`.

## 1. Đọc đúng mục (không đọc cả tệp)
| Cần | Cách lấy |
|---|---|
| Kết quả, DoD riêng, test bắt buộc, ranh giới PR | `docs/plan/implementation-plan-v0.1.md` §6, đúng mục `### Sxx` (dùng `grep -n "^### S0x"` rồi Read theo offset) |
| Task, tệp được sửa, tiêu chí | §7 dòng `T08-Sxx-*` |
| FR của lát | §3.2 chỉ các dòng FR của lát; AC lấy ở `docs/requirements/srs-v0.1.md` bằng grep theo ID |
| Endpoint, màn hình | api-contract §8.x và `UF-*` được nêu trong mục lát (grep ID, đọc quanh dòng) |
| Bảng, ràng buộc | `docs/design/dbml/` và data-model: chỉ bảng của lát |
Tệp > ~20 KB (plan, SRS, DBML, poc-results): dùng `haiku-scout` trích mục cần, giữ tóm tắt. Không đọc `architecture-options`,
`research/`, `docs/reviews/` cũ nếu mục lát không dẫn tới.

## 2. Brief ngắn (≤ 1 trang) — `docs/plan/handoff-<slice>.md`
Mục tiêu · tệp/module được sửa · FR/SC · phụ thuộc · test bắt buộc · việc ASK (blocker, gói mới, PII, quy tắc chưa chắc) · lệnh kiểm.
Gặp mục ASK → dừng và hỏi kèm mặc định; không tự quyết, không thêm FR, không đổi SRS/ADR/API contract (cần CR).

## 3. Làm việc
- Worktree + nhánh `claude/<slice>-<mô-tả>`; một chủ module. Không gói mới, không đổi phiên bản gói.
- `platform` không import `auth`/module nghiệp vụ (`deps:check`); thời gian qua `Clock`; không hằng số nghiệp vụ trong mã (NFR-09).
- Migration: tên timestamp sau migration mới nhất của `main`. Tệp sinh (`platform/db/schema.ts`, `openapi.json`, `apps/web/src/api/schema.ts`) chỉ regenerate, không sửa tay.
- Test: làm đủ danh sách "Test bắt buộc" của lát trước khi báo xong. Không bỏ, không nới test để qua CI.
- Lệnh có log dài (`npm ci`, `npm test`, build): ghi ra tệp rồi `tail`/`grep`, không đổ vào ngữ cảnh. Không `sleep` + poll; dùng chạy nền.
- Read tệp trước khi Edit/Write; ghi script nhiều dòng bằng Write rồi chạy, không nhồi nháy lồng nhau vào `bash -c`.

## 4. Kiểm trước PR (một lần, ghi kết quả vào PR)
`git fetch -q` · rebase lên `main` · đổi tên migration nếu cần · `npm run db:migrate` · `db:types` · `openapi` · `api:client` ·
`typecheck` · `lint` · `format:check` · `deps:check` · `npm test` · `test:authz` · `build` · `scripts/check.ps1`.
Báo từng lệnh PASS/FAIL/NOT RUN; FAIL thì sửa, không che.

## 5. PR, merge, kết thúc
1. Điền đủ `.github/pull_request_template.md` (Tried and dropped, Constraint delta).
2. Merge chỉ khi CI xanh **trên đúng head** (so `headRefOid`) và không còn High/Medium (D-110); mục ASK dừng chờ người dùng.
3. Một dòng đầu `state-history.md` §1, sửa Phase/Next trong `STATE.md`.
4. Chạy skill `session-retro` rồi dừng. Ngữ cảnh ≥ 250k thì bàn giao theo orchestration §4.
