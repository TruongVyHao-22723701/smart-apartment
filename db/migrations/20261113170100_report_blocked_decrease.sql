-- Up Migration
-- S13 backlog: a reading refused because it is lower than the previous one (READING_DECREASE, BR-201) is an anomaly
-- too, but the refused entry is rolled back and left no row. MTR now writes an audit row `meter_reading.decrease_blocked`
-- (ids and the entered figure only) in its own transaction; the AS-08 report counts those rows.
-- The view keeps its columns (building_id, period_id, period_code, kind, n) and gains one kind: 'blocked_decrease'.

CREATE OR REPLACE VIEW v_report_meter_anomaly AS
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
 GROUP BY m.building_id, x.period_id, bp.code
UNION ALL
SELECT a.building_id, bp.id, bp.code, 'blocked_decrease', count(*)
  FROM audit_log a
  JOIN billing_period bp ON bp.id = CASE WHEN a.action = 'meter_reading.decrease_blocked'
                                          AND a.after_data ->> 'period_id' ~ '^[0-9]{1,18}$'
                                         THEN (a.after_data ->> 'period_id')::bigint END
 WHERE a.action = 'meter_reading.decrease_blocked' AND a.building_id IS NOT NULL
 GROUP BY a.building_id, bp.id, bp.code;
COMMENT ON VIEW v_report_meter_anomaly IS 'FR-AUD-03, AS-08: số ngoại lệ chỉ số theo tòa/kỳ (thiếu, bị từ chối, đính chính, thay đồng hồ, số giảm bị chặn); không có căn hộ, đồng hồ.';
