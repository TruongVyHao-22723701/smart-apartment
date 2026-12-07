# Handoff S2 (lần 2): analytics API (07/12/2026)

Nhánh `claude/analytics-api-3ac83c`, worktree `analytics-api-3ac83c`. Thay cho `handoff-analytics-api.md` (thiết kế gốc, vẫn đúng).
Chưa mở PR.

## Đã xong (đã commit, đẩy lên nhánh)
- Migration `db/migrations/*_analytics_profiles.sql`: `project_profile`, `building_profile`, `unit_profile`, `elec_reading_sim`, `sim_anomaly_label`, `anomaly_flag_ticket`; view `v_analytics_unit|receivable_period|flag|elec`; config_key `ai.a3.vacant_m3`, `ai.a3.peer_ratio` (chưa seed giá trị: API dùng mặc định 1 và 2,5).
- Seed: `db/seed/sim.mjs` (đọc CSV `ml/sim/out`, env `SIM_CSV_DIR`), `db/seed/sim-a3.mjs` (bản JS của luật A3), `demo-rich.mjs` + `demo-rich-data.mjs` (25 kỳ 2024-11→2026-11, nước 120 căn từ CSV, cờ A3 thật; cờ trước 2026-09 đóng có kết luận). `Dockerfile` seed: thêm 2 tệp và `COPY ml/sim/out`. Đã chạy thật: `db:reset` + `seed:demo` OK, 35 cờ, đúng 6 nhãn demo kỳ 2026-11.
- `apps/api/src/modules/analytics/**` (metrics, explain, data, service, usage.service, controller, module), `modules/ai/index.ts`, export thêm ở `ai/forecast/index.ts` và `pay/index.ts`, `modules.cjs` (layer 6), `app.module.ts` (dòng cuối).
- Test `apps/api/test/analytics/*` (4 tệp, 30 test pass: U2–U6 trên chuỗi §4.1, cổng A3 JS = TS, AC-14, câu giải thích) và sửa `seed-demo-rich.test.ts` (25 kỳ).
- Đã regenerate `db:types`, `openapi.json`, `apps/web/src/api/schema.ts`. `deps:check`, `typecheck`, eslint sạch.

## Chốt cho S3 (PR #330): tên trường đã khớp
Overview: `building_id`, `loss_series[{period_code,master_m3,units_m3,loss_pct}]`, `occupancy_delta_pt` (luôn null), `collection_delta_pt`, `tickets_overdue_delta` (luôn null), `debt_aging` bucket `0-30|31-60|61-90|90+` (nợ chưa đến hạn chỉ nằm trong tổng), `sparkline{water,elec,loss,occupancy,collection}`. Building-series: `items`, `forecast_next{period_code,value,low,high}` (low/high null). Heatmap: `items`. Unit detail: `unit_id`, `u2…u6` phẳng ở gốc, `peer_group`, `flags[].rule_code`. Anomalies: `kind = flag|suggestion`. `/me/usage`: `unit_id`, `is_provisional`, `peer_group`, `series[].peer_median`, `fee_due{period_code,amount_vnd,due_date}`. Khác với types.ts của S3: `position` là số (có thêm `corner`), `debt_total_vnd`/`tickets_overdue`/`debt_aging` có thể null khi không có quyền báo cáo.
Quyền: đọc = `anomaly_flag.read` (BQL_HEAD, ACCOUNTANT, TECH), không thêm grant. BQT_REP **chỉ mở cho `/analytics/overview`** qua `report.read_summary` (không có dữ liệu căn); các endpoint khác 403. Tạo phiếu = `ticket.create_leak_check` (BQL_HEAD). `/me/usage` = `receivable.read_own`, `unit_id` ngoài căn của mình → 403.

## Còn lại, theo thứ tự
1. `git fetch`; `npm run sync:main -- --push` (cần Postgres local: `docker compose up -d db`, `.env` lấy từ `E:\SmartApartment\.env`, vì container `smart-apartment-db-1` dùng chung volume; sau đó `npm run db:reset`). Main đã có CSV của S1 (PR #331): bỏ `SIM_CSV_DIR`, chạy `npm run seed:demo` để kiểm lại với CSV thật và so cờ kỳ 2026-11 với `ml/sim/out/flags_2026-11.csv`.
2. Smoke thật các endpoint (chưa chạy server): đăng nhập `quanly.demo`/`cudan.demo` (mật khẩu in ra khi `db:reset`), gọi `/analytics/overview?building_id=…`, `building-series`, `heatmap`, `units/:id`, `anomalies`, `POST …/ticket` hai lần (lần hai `created:false`), `/me/usage` (unit_id khác → 403). Kiểm AC-02, 05, 06, 09, 13, 14 với số thật (A-0101: 23,9 m³, U2 +76,5%).
3. Gọi `opus-architect` review phần quyền: `accessOverview` (BQT_REP), `createTicket` (đối chiếu cờ ↔ tòa), `/me/usage`. Sửa nếu có High/Medium.
4. Chạy `npm run format:check`, `npm run lint`, `npm run deps:check`, `npm run db:types:check`, `npm run openapi:check` (không chạy bộ test cục bộ).
5. Mở PR theo `.github/pull_request_template.md` (Constraint delta: Dockerfile seed copy `ml/sim/out`, export mới ở `ai/forecast`, `pay`; không thêm package; không đổi grants), `gh pr merge N --auto --merge`, rồi `ccd_pr` bind. Báo coordinator link PR + danh sách endpoint (đã có ở trên).

## Câu hỏi mở / lưu ý
- AC-08 đã làm (S5, 07/12): kỳ chưa khóa trả số từ chỉ số đã nhập với `is_provisional: true` (`WaterSeriesReader.series(..., {includeOpen: true})`; A3 và dự báo vẫn chỉ đọc kỳ khóa). Mặc định vẫn là kỳ khóa mới nhất; `/me/usage` mặc định kỳ mới nhất có số của căn. Kỳ không có chỉ số nào: 422 `PERIOD_NO_READINGS`.
- Overview thêm `meta`, `access`, `provisional_periods`, `ticket_trend`; ADMIN_CSKH đọc khối phiếu qua `ticket.read` (không đổi grants). `meta.*.sources` dùng `fee_bill`, `service_ticket` (không dùng `fee_notice`, `ticket` vì `deps:check` đọc chúng là tên bảng).
- Race hai lần bấm "Tạo phiếu" đồng thời có thể tạo 2 phiếu (kiểm trước, khóa bằng PK `anomaly_flag_ticket`); đã giảm bằng `openForUnitWithPrefix`.
- `ai.a3.vacant_m3` / `peer_ratio` chưa có `config_value` trong `cfg-data.mjs` (tránh đổi test cấu hình); thêm nếu muốn chỉnh được trên giao diện.
- `session-retro` chưa chạy.
