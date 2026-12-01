# Handoff S15-1: chặn người được giao tự cấp mã rồi tự quét — 01/12/2026

PR smart-apartment#195, nhánh `claude/s14-4-s15-1`. **Chưa merge** trước khi xong tệp này.
Push: `git push origin HEAD:claude/s14-4-s15-1`; đồng bộ main: `npm run sync:main` rồi push (không force).
Skill: `implement-business-slice`.

## Trạng thái
- Cổng quét QR trước checklist đã xong (head `1d619dc`, đã gộp main có #196, #197). Cục bộ: typecheck, lint,
  format, deps, openapi PASS; API `test/mnt` + `test/qr` 88/88; web mnt/qr/app 105/105. CI của head đó chưa có kết quả
  khi bàn giao (commit tệp này tạo lượt CI mới).
- Lỗi CI đỏ ở `9ca9d7b` ("expected 200, got 403") đã sửa: do các tệp test chạy song song gọi job `generate`, không
  phải do giờ thật (test dùng `FixedClock`).

## Việc cần làm (điều phối yêu cầu sửa trước merge)
1. Người được giao việc không tự sinh/thay được mã của thiết bị mình đang có việc mở, và không quét được mã do chính
   mình cấp. Kiểm ở server (`apps/api/src/modules/mnt/asset-qr.service.ts`: `issue()` ~dòng 102, `scan()`), thêm test.
2. Bốn góp ý nhỏ, chỉ sửa cái nào dưới ~10 dòng, còn lại để ở follow-up trong mô tả PR: menu quét chọn việc mới
   nhất; `GET /work-orders/{id}` trả checklist trước khi quét; form nhập tay giới hạn 100 việc; `GateLogPage.load()`
   không bỏ phản hồi cũ.
3. Cập nhật mô tả PR (mục Next 1 và 6, Validation, Constraint delta), `docs/evaluation/demo-03-04-qr-v0.1.md`
   (§2 bước 2, §4 dòng "QR thiết bị: phải quét trước"), xóa tệp này, đọc CI.

## Lưu ý trước khi làm (đã tra)
- SRS FR-QR-01 (dòng 243) **không** giới hạn vai. api-contract dòng 284 (APPROVED) ghi `POST /assets/{id}/qr` dùng
  `maintenance_plan.write`, ma trận quyền cấp cho cả KY và BQL. Vì vậy **đừng đổi grant** (bỏ Kỹ thuật khỏi quyền cấp
  mã) khi chưa có người dùng đồng ý + CR.
- Đề xuất (PROPOSAL, giữ nguyên ma trận): thêm điều kiện ở service. (a) `issue()` từ chối 403 nếu actor là
  `assignee` của work order bảo trì còn mở của thiết bị; (b) lưu người cấp (`asset_qr.created_by`, cần migration; tệp
  `20261201095031_mnt_asset_qr.sql` chưa merge) và `scan()` từ chối mã do actor cấp, kể cả cấp trước khi được giao.
  Ghi rõ trong mô tả PR đây là siết thêm so với api-contract.
- `test/mnt/maintenance.test.ts` hàm `scanned()` đang để chính người được giao cấp mã: đổi sang người khác (BQL).
  `asset-qr.test.ts` `issue()` dùng `techA1`, cũng là `mine`: đổi sang `bqlA`. Tệp test không gọi job `generate`.

## Môi trường
Compose báo hết dải mạng: dùng `docker run --rm -d --name <tên> -p 127.0.0.1:<cổng>:5432 postgres:17.10-bookworm`
với biến trong `.env` (`npm run env:init`, sửa `DB_PORT`), rồi `npm run db:reset`. Sau khi merge main chạy `npm ci`
(#196 thêm gói). Hook `worktree_guard` chặn cả `git checkout -- <tệp>`.
