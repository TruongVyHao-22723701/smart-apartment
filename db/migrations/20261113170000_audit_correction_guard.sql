-- Up Migration
-- S13 review L3 (docs/reviews/s13-ops-opus-review.md): "a correction cannot be corrected" was enforced by the
-- application only. The same rule now holds in the database, so a second writer cannot break it either.
-- Rule: a row whose corrects_audit_id points at a row that is itself a correction is refused (EX-781: correct the original again).

CREATE FUNCTION audit_log_forbid_correction_of_correction() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.corrects_audit_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM audit_log WHERE id = NEW.corrects_audit_id AND corrects_audit_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'audit_log: a correction cannot be corrected (id %)', NEW.corrects_audit_id
      USING ERRCODE = '23514', CONSTRAINT = 'audit_log_no_correction_of_correction';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER audit_log_no_correction_of_correction BEFORE INSERT ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_forbid_correction_of_correction();
