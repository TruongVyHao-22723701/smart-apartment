-- Up Migration
-- T08-S13-1: report views for FR-AUD-03/04/05 (data-model §6A, §7; D-082 lists every view).
-- Each view exposes only the columns a report needs: ids, codes, dates, amounts and counts. No person,
-- description, contact or free-text column (NFR-04, security §xuất báo cáo). sa_report reads these views
-- only; the API (sa_app) reads the same views so one definition serves both.

CREATE VIEW v_report_debt_aging AS
SELECT r.building_id, r.period_id, bp.code AS period_code, r.due_date, r.balance_vnd
  FROM v_receivable_balance r
  JOIN billing_period bp ON bp.id = r.period_id
 WHERE r.balance_vnd > 0;
COMMENT ON VIEW v_report_debt_aging IS 'FR-AUD-03: số dư phải thu còn nợ theo tòa/kỳ/hạn; không có căn hộ, cư dân.';

CREATE VIEW v_report_ticket_open AS
SELECT t.building_id, COALESCE(t.scope::text, '-') AS scope,
       t.status::text AS status, t.due_at
  FROM ticket t
 WHERE t.status IN ('triaged', 'assigned', 'in_progress', 'reopened');
COMMENT ON VIEW v_report_ticket_open IS 'FR-AUD-03: ticket đang xử lý kèm hạn; không có mô tả, người báo, nhóm tự do (category là văn bản tự do).';

CREATE VIEW v_report_maintenance_open AS
SELECT m.building_id, m.status::text AS status, m.due_date, m.overdue_at
  FROM maintenance_task m
 WHERE m.status IN ('due', 'assigned', 'overdue');
COMMENT ON VIEW v_report_maintenance_open IS 'FR-AUD-03: việc bảo trì chưa xong kèm hạn; không có người thực hiện.';

-- AS-08: anomaly = exceptions MTR already records (missing, rejected, corrected, replaced).
CREATE VIEW v_report_meter_anomaly AS
SELECT r.building_id, r.period_id, bp.code AS period_code, 'missing_reading'::text AS kind, count(*) AS n
  FROM meter_reading r JOIN billing_period bp ON bp.id = r.period_id
 WHERE r.status = 'missing'
 GROUP BY r.building_id, r.period_id, bp.code
UNION ALL
SELECT r.building_id, r.period_id, bp.code, 'rejected_reading', count(*)
  FROM meter_reading r JOIN billing_period bp ON bp.id = r.period_id
 WHERE r.status = 'rejected'
 GROUP BY r.building_id, r.period_id, bp.code
UNION ALL
SELECT r.building_id, r.period_id, bp.code, 'corrected_reading', count(*)
  FROM meter_reading_correction c
  JOIN meter_reading r ON r.id = c.reading_id
  JOIN billing_period bp ON bp.id = r.period_id
 WHERE c.status = 'approved'
 GROUP BY r.building_id, r.period_id, bp.code
UNION ALL
SELECT m.building_id, x.period_id, bp.code, 'meter_replaced', count(*)
  FROM meter_replacement x
  JOIN meter m ON m.id = x.meter_id
  JOIN billing_period bp ON bp.id = x.period_id
 GROUP BY m.building_id, x.period_id, bp.code;
COMMENT ON VIEW v_report_meter_anomaly IS 'FR-AUD-03, AS-08: số ngoại lệ chỉ số theo tòa/kỳ; không có căn hộ, đồng hồ.';

GRANT SELECT ON v_report_debt_aging, v_report_ticket_open, v_report_maintenance_open,
  v_report_meter_anomaly TO sa_app, sa_report;
