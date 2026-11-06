-- Up Migration
-- Retention role (T08-L0B-5, FR-AUD-06, data-model §7, ADR-P03). sa_retention is the only role that may
-- mark expired data. LOGIN and the password are set by db/roles/apply-roles.mjs from RETENTION_DATABASE_URL
-- (never in the repo). Minimal grant: column-level SELECT and UPDATE(deleted_at) on file_object, nothing else.
-- No DELETE, no INSERT, no other column. audit_log, ledger_entry, payment_*, gate_scan_log stay ungranted.
-- Which files count as "unattached" is decided by the consuming modules (AF-014, FileAttachPort), not here.
-- gate_scan_log (S14) will add its own grant in its migration.

GRANT SELECT (id, storage_key, purpose, retention_until, deleted_at) ON file_object TO sa_retention;
GRANT UPDATE (deleted_at) ON file_object TO sa_retention;
