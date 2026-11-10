# Handoff S14 (QR ra vào) — cập nhật 10/11/2026 (S14-2 xong)

**Brief:** `docs/handoff/codex/slice-15-s14.md` (đọc §2 thiết kế S14-1, §3 S14-2, §4 chuẩn bị S14-3). D-129: S14 chạy sớm, song song S08/S13.

## Trạng thái
- **S14-1** (nhánh `claude/s14-1-qr-pass`): module `apps/api/src/modules/qr` (service tạo/thu hồi/liệt kê, handler `ResidencyEnded`, `QrSettings` đọc `qr.*`
  từ cấu hình, cờ `qr.enabled`), migration `20261110110000_qr_access.sql` (gate, access_pass, gate_scan_log), seed cổng G1/tòa, FE `apps/web/src/features/qr`
  (trang `/access-passes`, bộ sinh QR viết tay `qrcode.ts` đã giải mã lại bằng OpenCV ở version 1–6), test `apps/api/test/qr/access-pass.test.ts` (16 ca, đạt).
- **S14-2** (XONG 10/11/2026, nhánh `claude/s14-2-move`, CR-008; xem PR):  bảng `move_request` + FK `access_pass.move_request_id`; `POST/GET /move-requests`, `POST /move-requests/{id}/approve`; handler hủy yêu cầu `pending`
  trong `residency-ended.handler.ts`; UI UF-R6/UF-H5. Nhánh mới từ `origin/main` sau khi S14-1 merge (hoặc cắt từ nhánh S14-1).
- **Không làm:** S14-3 (quét, giảm lượt nguyên tử), S14-4 — chờ PoC-6.

## Quy ước đã dùng (bám theo khi làm S14-2)
- Mẫu service: `modules/amn/booking.service.ts` (authorizeAction → tải đối tượng → authorize theo tòa/căn → `tx.run(idempotent(...))`, audit trong giao dịch).
- Khóa căn `lockUnitPasses` (`qr.common.ts`); mã tạo bằng `newToken`/`hashToken`; không lưu/ghi mã gốc, không ghi tên khách vào audit.
- Môi trường worktree: DB `docker run … sa-s14-db` cổng 55433 (đã sửa `.env`), `set -a; . ./.env` trước khi chạy vitest trong `apps/api`; máy chậm, test QR ~170 s.

## Việc còn của S14-1 trước khi mở PR
rebase `origin/main` (đang "behind 2"; đổi timestamp migration nếu có migration mới hơn `20261110110000`), `db:reset`+`db:migrate`+`db:types`+`openapi`+`api:client`, chạy
`lint format:check typecheck build test test:authz deps:check scripts/check.ps1`, điền PR template (Tried and dropped, Constraint delta: none), ghi số PR vào note
`side-session-notes`.
