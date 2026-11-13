# Handoff S13-1/2 — báo cáo và nhật ký (module OPS)

**Mục tiêu:** T08-S13-1 (view `sa_report`, báo cáo cơ bản, quyền xem, xuất file không PII thừa) và T08-S13-2 (tra cứu + đính chính nhật ký, FR-AUD-07). FR-AUD-01…05, 07; SC-114, 411, 413, 414.
**Phụ thuộc:** S01…S12 đã merge. Không gói mới. Không đổi SRS/ADR/api-contract.

## Đã làm
- Migration `20261113140000_ops_report_views.sql`: `v_report_debt_aging`, `v_report_ticket_open`, `v_report_maintenance_open`, `v_report_meter_anomaly`
  (AS-08: thiếu/từ chối/đính chính/thay đồng hồ). Chỉ id, mã, ngày, số; không người, mô tả, căn hộ. `GRANT SELECT` cho `sa_app` và `sa_report`.
  Liệt kê trong `CROSS_MODULE_VIEWS` (D-082).
- `apps/api/src/modules/ops` (tầng L5, đã có trong bản đồ module): `GET /reports/{name}` (4 tên: `debt-aging-summary`, `overdue-tickets`,
  `overdue-maintenance`, `meter-anomalies`; khác tên các route cụ thể sẵn có `/reports/debt-aging|tickets|maintenance` để không che nhau),
  `POST /reports/{name}/export` (CSV UTF-8 BOM, chống công thức, ghi nhật ký `report.export`), `GET /audit-logs`, `POST /audit-logs/{id}/corrections`.
- `platform/audit/audit.reader.ts`: SQL đọc `audit_log` + thêm bản đính chính (ops không được gọi tên bảng của platform, `deps:check`).
- Quyền: `report.read` thấy chi tiết (theo kỳ/nhóm) mọi báo cáo; `report.read_summary` (BQT) chỉ tổng theo tòa; `report.read_technical` (KY) chỉ
  báo cáo ticket/bảo trì; xuất chỉ `report.read`. Nhật ký: `audit.read` (BQL_HEAD, SYSADMIN) theo tòa/dự án; `audit_summary.read` (BQT) chỉ đếm theo
  hành động; dòng không có tòa chỉ vai global thấy. Đính chính: bản ghi mới `audit.correction` trỏ `corrects_audit_id`, không sửa gốc; không đính chính
  một bản đính chính (422).

## Chưa làm / hạn chế
- `sa_report` vẫn NOLOGIN; app đọc view bằng `sa_app` (cấp LOGIN khi cần kết nối riêng, DEP).
- Báo cáo "thất thoát nước" (S18) và "lượt QR" (S14) chưa có (AS-08, plan §3.2).
- "Số giảm bị chặn" lúc nhập không được lưu nên không vào báo cáo bất thường.
- UI (UF-B10, UF-T1…) không nằm trong 2 task này.

## Kiểm
`npm run db:migrate`, `db:types:check`, `openapi:check`, `typecheck`, `lint`, `format:check`, `deps:check`, `test:authz`, test `apps/api/test/ops`.
