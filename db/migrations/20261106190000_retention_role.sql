-- Up Migration
-- Retention role (T08-L0B-5, FR-AUD-06, data-model §7, ADR-P03). sa_retention is the role the retention job uses
-- to mark expired data (sa_app also holds UPDATE(deleted_at) for FileAttachPort.claim). LOGIN and the password are
-- set by db/roles/apply-roles.mjs from RETENTION_DATABASE_URL (never in the repo). Minimal grant: column-level
-- SELECT and UPDATE(deleted_at) on file_object, nothing else.
-- No DELETE, no INSERT, no other column. audit_log, ledger_entry, payment_*, gate_scan_log stay ungranted.
-- Which files count as "unattached" is decided by the consuming modules (AF-014, FileAttachPort), not here.
-- gate_scan_log (S14) will add its own grant in its migration.

GRANT SELECT (id, storage_key, purpose, retention_until, deleted_at) ON file_object TO sa_retention;
GRANT UPDATE (deleted_at) ON file_object TO sa_retention;

-- Second layer (RV-01): the column grant cannot limit rows, so a trigger limits sa_retention to marking an
-- expired, not yet deleted file. Behaviour of sa_app and other roles is unchanged.
CREATE FUNCTION file_object_retention_guard() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user = 'sa_retention' THEN
    IF OLD.deleted_at IS NOT NULL
       OR NEW.deleted_at IS NULL
       OR OLD.retention_until IS NULL
       OR OLD.retention_until > (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN
      RAISE EXCEPTION 'sa_retention may only mark an expired, not yet deleted file_object'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER file_object_retention_guard
  BEFORE UPDATE OF deleted_at ON file_object
  FOR EACH ROW EXECUTE FUNCTION file_object_retention_guard();
