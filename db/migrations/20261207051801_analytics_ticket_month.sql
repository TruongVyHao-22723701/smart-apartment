-- Phiếu theo tháng (tạo / đóng) cho xu hướng phản ánh của GET /analytics/overview (AC-08, D-188).
-- Chỉ đếm theo tòa và tháng giờ Việt Nam; không có mô tả, người báo hay căn.
CREATE VIEW v_analytics_ticket_month AS
SELECT t.building_id,
       to_char(t.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM') AS month_code,
       'created'::text AS event,
       count(*) AS n
  FROM ticket t
 GROUP BY 1, 2
UNION ALL
SELECT t.building_id,
       to_char(h.at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM'),
       'closed',
       count(DISTINCT t.id)
  FROM ticket_status_history h
  JOIN ticket t ON t.id = h.ticket_id
 WHERE h.to_status = 'closed'
 GROUP BY 1, 2;
COMMENT ON VIEW v_analytics_ticket_month IS 'Số phiếu tạo và đóng theo tòa và tháng (xu hướng phản ánh); không có nội dung phiếu.';
GRANT SELECT ON v_analytics_ticket_month TO sa_app;
