# Handoff S01-3 (kết thúc quan hệ cư trú)

Nhánh `claude/s01-3-end`, PR #88. Brief: `docs/handoff/codex/slice-02-s01.md` §6 T08-S01-3.

## Trạng thái
- Xong: `POST /residencies/{id}/end` (hồi tố cần `retro_end_reason`), job `residency.apply_end` (00:00 giờ VN sau `valid_to`), `residency.sweep_end` hằng ngày (offset 5 phút, tối đa 500 dòng), sự kiện L0 `ResidencyEnded` (cơ chế B, cùng transaction), `replaces_residency_id` khi tạo quan hệ.
- Chỉ quan hệ `active` mới kết thúc được (pending → 409). Không có route/quyền DELETE. Tài khoản không khóa khi còn quan hệ khác (D-065/D-070).
- Kiểm tra: typecheck, lint, format, build, deps:check, db:types:check, openapi:check, npm test (220), test:authz (43), seed verify, check.ps1 đều PASS. `auth.test.ts` (đăng nhập sai song song) từng fail một lần do thời gian, chạy riêng và chạy lại đều qua.
- Test: `apps/api/test/res/residency-end.test.ts` (11), `apps/api/test/platform/events.test.ts`. Test nâng ngưỡng rate limit đăng nhập vì nhiều lần login lại sau khi đổi giờ giả.

## Đọc gì
`apps/api/src/modules/res/people/residency-end.service.ts` (toàn bộ), `apps/api/src/platform/events/residency-ended.ts`, review `docs/reviews/opus-architect-s01-3.md`.

## Việc kế
CR-004 (D-107) → L0B-4… → S01-4 làn B (Codex). CR ghi `person.created_by` vào DBML còn treo.

## Câu hỏi mở
Không có. Người nhận sự kiện `ResidencyEnded` (thu hồi QR/quyền, ticket) thuộc các lát sau.

## Mức dùng (`python scripts/usage_report.py 1`)
```
## e1852f33 2329 KB
  claude-sonnet-5-5: req 104, cacheR 11.4M (avg ctx 109K), cacheW 471K, out 95K
  Bash 44, agents {'opus-architect': 1}
```
(Chưa tính phần review opus và các bước sau.)
