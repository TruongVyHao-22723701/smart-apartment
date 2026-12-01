# Handoff S15-1: bắt buộc quét QR trước khi mở và nộp checklist — 01/12/2026

Nhánh `claude/s14-4-s15-1`, PR smart-apartment#195 (mở, **chưa nên merge** trước khi xong phần này).
Push bằng `git push origin HEAD:claude/s14-4-s15-1`. Skill: `implement-business-slice`.

## Quyết định (phiên điều phối chuyển, dựa trên D-081 AQ-10/AF-016)
- WO bảo trì (`work_order.maintenance_task_id IS NOT NULL`): phải quét đúng QR thiết bị (được giao, đúng thiết bị,
  đúng ca = cửa sổ giờ `shift.<mã>`) **trước khi mở và nộp checklist**. Khớp SD-08 `Đã giao → Đang làm : quét QR đúng`.
- WO sửa chữa từ ticket (FR-TKT-03): không cần QR.
- QR hỏng: FR-QR-03 (mã tay + ảnh, ngoại lệ chờ BQL xác nhận), đã có.
- Retention `gate_scan_log`: follow-up, không chặn merge.

## Đã có
- `apps/api/src/modules/mnt/asset-qr.service.ts`: `scan()` kiểm đủ điều kiện và audit `qr.asset_scan`, **chưa đổi trạng
  thái**; `manual()` đặt `qr_exception`. Hàm `check()` dùng chung.
- Test `apps/api/test/mnt/asset-qr.test.ts` (10 ca), `apps/api/test/qr/gate-scan.test.ts`.

## Việc cần làm (đề xuất, không cần migration)
1. `scan()` và `manual()` thành công: `assigned → in_progress` qua `WorkOrderService` (`modules/tkt/work-order.service.ts`,
   TKT sở hữu `work_order`), khóa dòng (`get(tx, id, true)`), quét lại là idempotent. Sửa chú thích ở `scan()`.
2. `modules/mnt/task.service.ts` (khoảng dòng 150–230, nộp checklist): WO bảo trì còn `assigned` thì từ chối 409
   `QR_SCAN_REQUIRED`. Không đụng đường WO của ticket (`work-order.service.ts` `submit` dùng chung: kiểm ở MNT).
3. Web: `features/mnt/WorkOrderDetail.tsx` chỉ hiện `ChecklistForm` khi `in_progress`; khi `assigned` hiện liên kết
   "Quét QR để mở checklist" tới `/maintenance/scan`. Sau quét, `AssetScanPage` đã điều hướng về work order.
4. Test: nộp khi chưa quét → 409; quét/nhập tay rồi nộp → được; sửa `test/mnt/maintenance.test.ts` và test web mnt
   đang nộp thẳng từ `assigned`; `permission` không đổi. Sửa `docs/evaluation/demo-03-04-qr-v0.1.md` §4 (bỏ gạch đầu
   dòng SD-08) và mục "Next / open questions" 1 trong mô tả PR.

## Câu hỏi mở (cần điều phối/người dùng trước khi merge)
- **Việc quá hạn bị kẹt:** `check()` chỉ cho quét trong cửa sổ ca của đúng ngày `due_date` (AF-012). Khi đã bắt buộc
  quét, việc quá ngày không bao giờ nộp được (cả đường nhập tay). Mặc định đề xuất (PROPOSAL): việc quá hạn được quét
  trong giờ ca của ngày sau đó, vẫn đúng người và thiết bị, vẫn giữ nhãn quá hạn. Đây là diễn giải quy tắc nghiệp vụ.
- Nộp checklist không kiểm lại cửa sổ ca (chỉ kiểm lúc quét): mặc định giữ vậy.

## Môi trường
Docker Desktop trên máy này không lên. Cụm tạm: `"C:/Program Files/PostgreSQL/17/bin/initdb.exe" -D <scratchpad>/pg17
-U $POSTGRES_USER --pwfile=<tệp> -A scram-sha-256`, `pg_ctl -o "-p $DB_PORT" start`, `createdb`, rồi `npm run db:reset`.
`.env` chép từ worktree cũ (cổng 55437). Test API: `set -a; . ../../.env` trong `apps/api`,
`--no-file-parallelism`. Đồng bộ main: `npm run sync:main` (không dùng `--push` nếu upstream không phải nhánh PR).
