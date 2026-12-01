# Bàn giao: QA-17 (và theo dõi PR #215)

Ngày 01/12/2026. Giao bởi coordinator lần 14 (`local_e6f06017-7d86-4002-9631-93295e1866c4`), người merge (D-110/D-137);
session làm việc không tự merge. Bàn giao vì ngữ cảnh chạm ngưỡng D-119.

## Trạng thái
- **PR #215** (`claude/qa-20-27`, head `6fcd59d`, QA-20/QA-27): đã mở, đã `sync:main`; lúc bàn giao CI `checks` và e2e
  run `46626829760` chưa có kết quả được xác nhận. Self code-review medium: không có lỗi cần sửa trong PR.
- **QA-17** (`claude/qa-17-generate`, từ `origin/main` `04eff6d`): mã, test, `demo-03`, findings, demo-checklist,
  state-history đã commit và push. **Chưa** mở PR, chưa chạy test API (CI `checks` là cổng), chưa e2e, chưa code-review,
  chưa ghi decision log. `prettier`, `eslint`, `tsc` API đạt cục bộ.

## Quyết định cần ghi
Người dùng quyết 01/12/2026 (trả lời coordinator: "Sửa mã"): kế hoạch bảo trì duyệt hiệu lực hôm nay sinh việc ngay
trong ngày, không đợi 00:05; idempotent; không bù ngày cũ. Ghi bằng `declog.py next` + `add-decision` **sau**
`sync:main` (đụng số với PR khác thì đánh lại).

## Đọc
- `apps/api/src/modules/mnt/mnt-jobs.service.ts` (`generateOnApproval`), `plan.service.ts` (`decide`).
- `apps/api/test/mnt/maintenance.test.ts` (3 ca "QA-17"; ca thiết bị ngừng hiệu lực đổi sang hiệu lực ngày mai).

## Bước tiếp
1. Mở PR (template đủ mục), `gh workflow run e2e.yml --ref claude/qa-17-generate`.
2. `npm run sync:main -- --push --no-db`; ghi decision log; `scripts/check.ps1`; commit, push.
3. `code-review` medium; `gh pr checks --watch` chạy nền; kiểm #215.
4. Báo coordinator: số PR, SHA head; chạy `session-retro`.

Chạy công cụ không `npm ci` (ổ C ít chỗ): tạo junction `node_modules` (và `apps/web/node_modules` nếu cần web) trỏ tới
worktree `inspiring-bartik-ba1c08` (cùng lockfile), gỡ bằng `(Get-Item node_modules).Delete()` ngay sau khi chạy.

## Cần nêu trong PR / còn mở
- Đã có việc hôm nay của bản cũ rồi duyệt bản mới cũng hiệu lực hôm nay thì thiết bị có hai việc; trước đây job hôm sau
  cũng sinh việc đó (bù), nay chỉ sớm hơn.
- Duyệt sau khi ca đã hết: việc hạn hôm nay, không quét được ngoài ca, hôm sau quá hạn (giống việc do job sinh).
- Lỗi có sẵn (QR): lệnh từ chối rơi vào "CHƯA RÕ" thì hộp lý do vẫn mở; sửa lý do rồi xác nhận dùng khóa mới
  (`GateScanPage.tsx`, `send`).
- `docs/plan/handoff-coordinator.md` dòng 39 và STATE còn nhắc QA-17 phải chuẩn bị trước: coordinator cập nhật.
