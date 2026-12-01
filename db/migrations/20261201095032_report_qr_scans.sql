-- Up Migration
-- S14-4, FR-AUD-03 "lượt QR": counts of gate scans per building, Vietnam month, result and backfill mark. No pass,
-- guard, unit or guest column, so the report cannot rebuild one person's movements (BR-784).
CREATE VIEW v_report_qr_scan AS
SELECT building_id,
       to_char(occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM') AS month,
       result::text AS result,
       is_backfill,
       count(*) AS n
  FROM gate_scan_log
 GROUP BY 1, 2, 3, 4;
COMMENT ON VIEW v_report_qr_scan IS 'FR-AUD-03: số lượt quét tại chốt, chỉ số đếm.';
GRANT SELECT ON v_report_qr_scan TO sa_app, sa_report;
