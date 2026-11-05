# Handoff — S06-3 PR #117 và S06-4 (06/11/2026)

Brief: `docs/handoff/codex/slice-07-s06.md` §1, §2, §5. Ghi chú opus (thư mục notes của session cha `local_4b364b68-4e63-4ac1-ac2a-44aa6c9f84cb`):
`s06-4-design.md`, `s06-4-design-review.md` (H1, H2, M1…M6, đã áp dụng phần lớn trong code), `s06-3-code-review.md` (đã sửa H1, M1…M3; Low còn lại chưa làm).

## Trạng thái
- **PR #117 (S06-3)** nhánh `claude/s06-batch-2-cfa171`, đã đẩy, review opus xong và đã sửa; CI đang chờ lúc bàn giao. Việc còn lại: chờ CI xanh trên head, merge (D-110), rồi rebase nhánh S06-4.
  Người dùng cần xác nhận: ngoại lệ DELETE `fee_notice_line` của sa_app (data-model §7 đã sửa, ghi PROPOSAL trong PR).
- **S06-4** nhánh `claude/s06-issue` (từ #117), local DB `COMPOSE_PROJECT_NAME=sa-s06b`, `DB_PORT=5496` (`.env` git-ignored). Đã có:
  `fee/issue.job.ts` (cha `fee.generate`, con `fee.issue_chunk` theo `notice_ids`, finalizer `fee.issue_done`; CAS trạng thái notice sau `lockUnits`;
  chính sách `fee.missing_reading_policy` issue_rest/hold), `BatchService.issue` + `POST /fee-batches/{id}/issue`, migration `20261106110000_fee_issue_config.sql`,
  `app.module`/`fee.module` nối `pay`, `ntf`; test issue trong `apps/api/test/fee/batch.test.ts` (PASS 7/7).
- Chưa làm: (1) knob `issueChunkSize()` (env `FEE_ISSUE_CHUNK`, mặc định 50) trong `issue.job.ts` — chỉnh sửa python bị mất, làm lại bằng Edit; (2) `apps/api/test/fee/issue-bench.test.ts`
  (FEE_BENCH=1: 1000 căn, chunk 10/50/100, + đua với thanh toán stub `credit_in` dưới `lockUnits`, kiểm `LedgerReconciler`, `unit_credit` không âm, đo độ trễ tối đa);
  chạy và ghi số vào PR; (3) test bổ sung: parent chết ⇒ POST issue sửa được; hold policy; (4) cập nhật web: bật nút "Phát hành" (đang disabled) trong
  `apps/web/src/features/fee/FeeBatchPage.tsx` + poll `issue_state`; (5) `db:types`, `openapi`, `api:client`; chạy typecheck lint format:check build test test:authz deps:check, `scripts/check.ps1`;
  (6) PR S06-4 (điền template), opus review PR, merge; (7) STATE một dòng, `docs/plan/state-history.md`, `session-retro`.
- Không làm ở S06-4: thay thế thông báo (FR-PAY-12, đảo hai chân `credit_apply` trước `charge`) thuộc S07; phát hành từng thông báo ngoài lô.

## Lưu ý
- Test API song song trên một DB dễ flaky; `npm run db:reset` trước khi chạy toàn bộ, chạy lại file lỗi riêng.
- Ghi file nhiều dòng bằng Write tool (heredoc có dấu nháy lỗi).
