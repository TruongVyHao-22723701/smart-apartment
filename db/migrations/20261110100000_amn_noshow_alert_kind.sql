-- CR-007 (FR-AMN-05): staff alert kind for a unit that reached the no-show threshold in a quarter.
ALTER TABLE staff_alert DROP CONSTRAINT staff_alert_kind_check;
ALTER TABLE staff_alert ADD CONSTRAINT staff_alert_kind_check CHECK (kind IN (
  'ticket_overdue', 'urgent_report', 'ai_urgent_hint', 'maintenance_overdue',
  'residency_review_due', 'booking_debt_warning', 'notice_unread', 'amenity_noshow_threshold'
));
