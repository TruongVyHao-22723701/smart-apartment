-- Up Migration
-- FR-AUD-06, FR-QR-11, data-model §5.4 (RV-07) and §7: gate_scan_log older than 12 months may be deleted by
-- sa_retention only; meter photos expire after 12 months (D-127). Audit log and money records are untouched.
-- The 12 months are fixed here and in the QR retention handler (not configurable yet).

-- Only the two columns that DELETE ... WHERE needs.
GRANT DELETE ON gate_scan_log TO sa_retention;
GRANT SELECT (id, occurred_at) ON gate_scan_log TO sa_retention;

-- The narrow exception of RV-07, for this table only. The TRUNCATE trigger of sa_make_append_only stays.
-- SECURITY INVOKER (default) on purpose: current_user must be the caller.
CREATE FUNCTION sa_gate_scan_log_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user = 'sa_retention' THEN
    -- Strictly older than 12 calendar months in Vietnam time; a row exactly 12 months old stays.
    IF OLD.occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh'
       < (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '12 months' THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'bảng % chỉ cho phép thêm (append-only): % bị chặn', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;
REVOKE EXECUTE ON FUNCTION sa_gate_scan_log_guard() FROM PUBLIC;

DROP TRIGGER sa_append_only_row ON gate_scan_log;
CREATE TRIGGER sa_append_only_row BEFORE UPDATE OR DELETE ON gate_scan_log
  FOR EACH ROW EXECUTE FUNCTION sa_gate_scan_log_guard();

-- Backfill meter photos attached before this change. retention_until is the first day cleanup is allowed.
UPDATE file_object f
   SET retention_until =
       ((f.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh' + interval '12 months' - interval '1 microsecond')::date + 1)
 WHERE f.retention_until IS NULL
   AND f.deleted_at IS NULL
   AND f.purpose = 'meter_photo'
   AND EXISTS (SELECT 1 FROM meter_reading r WHERE r.photo_file_id = f.id);
