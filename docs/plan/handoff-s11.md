# Handoff / brief — S11 MNT (bảo trì theo lịch)

**Nhánh:** `claude/s11-maintenance-1f2818` · **Plan:** `implementation-plan-v0.1.md` §6 S11, §7 T08-S11-1/2 · **FR:** FR-MNT-01…09, SC-112, DEMO-03 (không QR) · **Thiết kế:** api-contract §8.8 (13 endpoint; QR/scan là S15), DBML `maintenance` + `work_order`/`contractor_record` (TKT), SD-08/09.

## Phạm vi (một PR, hai commit theo task)
- **S11-1:** migration `20261107100000_mnt_maintenance.sql` (`task_status`, `asset`, `checklist_template/item`, `maintenance_plan`, `maintenance_task`, `checklist_result` + trigger ảnh bắt buộc, FK `work_order.maintenance_task_id`); `GET /assets`; `POST/GET /asset-changes` + `approve` (qua `master_data_change`); `POST/GET /maintenance-plans`, `POST …/{id}/approve` (BQL rồi BQT nếu bật, từ chối có lý do).
- **S11-2:** job `mnt.generate` (ngày) sinh `maintenance_task` + `work_order` từ **bản kế hoạch hiệu lực**; `mnt.overdue` cảnh báo `maintenance_overdue`; `GET /maintenance-tasks`, `GET /work-orders/{id}`, `POST …/checklist` (ảnh bắt buộc; mục không đạt ⇒ ticket liên kết), `POST …/confirm`, `POST …/contractor-records`, `GET /reports/maintenance`; màn web KY/BQL.
- Sửa ngoài MNT (điểm tích hợp, cộng thêm): `tkt` thêm `WorkOrderPort`-style method (tạo/nộp/xác nhận WO bảo trì, ghi nhà thầu theo WO, mở ticket từ bảo trì); `platform` thêm `MasterDataChangePort` (bảng `master_data_change` thuộc platform, dùng chung cho S14/S15 sau này).

## Quyết định mặc định (đã chốt, không chờ người dùng)
1. CR-002 chưa duyệt: không cài `on_hold`/`cancelled`; QR thiết bị không bắt buộc (S15).
2. AF-020/SD-09: trạng thái nộp là `submitted` (DBML, FR-MNT-05); task: `due → assigned → submitted → done`, `overdue` khi quá hạn.
3. AF-026: `checklist_template/item` chỉ ghi qua `POST /maintenance-plans` (mỗi lần lập = một template mới); `gate`/`iot_device` là seed.
4. Chỉ sinh việc từ bản hiệu lực = bản `approved` có `effective_from` lớn nhất ≤ hôm nay của thiết bị đang hoạt động; mốc đến hạn = `effective_from + k × interval_days`; `UNIQUE(plan_id, due_date)` chống trùng; chỉ bù tối đa 14 ngày.
5. PROPOSAL (lệch DBML nhỏ, ghi trong PR): thêm `maintenance_plan.shift` (nullable) để biết ca; người nhận = Kỹ thuật của tòa có ít WO mở nhất (hòa ⇒ id nhỏ); không có Kỹ thuật ⇒ task `due` chưa giao, job lần sau thử lại.
6. BQT bước 2 chỉ cho kế hoạch (approve_bqt); `asset_change` chỉ BQL: nếu công tắc BQT bật, bước 2 bị hủy có lý do.
7. Quá hạn = `due_date` < hôm nay (giờ VN) và task chưa `submitted/done`; cảnh báo một lần/task (slot = due_date).

## ASK / mở (ghi vào PR)
- Không có endpoint "bắt đầu" WO bảo trì: KY nộp checklist trực tiếp từ `assigned` (WO `assigned → submitted`).
- Không có endpoint từ chối kết quả (BQL trả lại): chưa cài, cần CR nếu muốn.
- `GET /reports/maintenance`: tỷ lệ quá hạn = số task `overdue` (hoặc đã nộp sau hạn) / tổng task đến hạn trong khoảng; định nghĩa PROPOSAL.

## Lệnh kiểm
`npm run db:migrate && db:types && openapi && api:client`, rồi `typecheck lint format:check build test test:authz deps:check` và `scripts/check.ps1`.

## Trạng thái bàn giao (07/11/2026)
**Xong:** backend (commit `feat(mnt)…`), test API toàn bộ xanh (504 pass), typecheck/lint/deps/authz/build xanh. Docs: state-history, lessons.
**Đang/còn lại:** màn web `apps/web/src/features/mnt/` do agent viết (chưa commit): chạy lại `typecheck lint format:check` + test web + `build`, commit; `git fetch && git rebase origin/main` (đổi tên migration nếu cần, sinh lại `db:types openapi api:client`); `git push -u origin HEAD:claude/s11-maintenance-1f2818`; mở PR theo template (ghi lệch DBML: `maintenance_plan.shift`, `maintenance_task.overdue_at`; `WorkOrderService`/`openFromMaintenance` trong TKT; `MasterDataChangeService` trong platform; `BqtStepFlag` đóng cứng trong AuthModule; chưa có endpoint trả lại kết quả). DB dev: container `sa-s11-db` cổng 55411.
