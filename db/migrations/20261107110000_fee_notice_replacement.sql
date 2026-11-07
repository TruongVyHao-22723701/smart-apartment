-- Up Migration
-- T08-S08-2: replacement of an issued notice that has no collection yet (FR-PAY-12, AF-003, D-075). The new notice
-- is a draft of its own (batch_id NULL, replaces_notice_id) that goes submit -> review -> approve (-> approve_bqt)
-- -> issue; the old one stays `issued` until the new one is issued. Added on top of the DBML (PROPOSAL, AF-003 "AUTO
-- for the index"), mirrored in docs/design/dbml/smart-apartment.dbml:
--  * one issued notice and at most one open notice (draft…approved) per unit x period, instead of one live notice;
--  * fee_notice.status also takes 'approved' (approved, not yet issued), only on a notice approved on its own;
--  * submitted_by/at and reviewed_by/at (the "review" step that approval needs, like fee_batch);
--  * a replacement is never part of a batch, and one notice is replaced at most once;
--  * the INV-6 guard also freezes the new columns after issue.

ALTER TABLE fee_notice
  ADD COLUMN submitted_by bigint REFERENCES user_account (id),
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN reviewed_by bigint REFERENCES user_account (id),
  ADD COLUMN reviewed_at timestamptz;

ALTER TABLE fee_notice DROP CONSTRAINT fee_notice_status_check;
ALTER TABLE fee_notice ADD CONSTRAINT fee_notice_status_check CHECK (
  status IN ('draft', 'pending_review', 'pending_bqt', 'approved', 'issued', 'replaced', 'cancelled'));
ALTER TABLE fee_notice ADD CONSTRAINT fee_notice_approved_standalone_check CHECK (
  status <> 'approved' OR batch_id IS NULL);
ALTER TABLE fee_notice ADD CONSTRAINT fee_notice_replacement_standalone_check CHECK (
  replaces_notice_id IS NULL OR batch_id IS NULL);
-- A standalone notice under approval names who submitted it (the maker the approver must differ from).
ALTER TABLE fee_notice ADD CONSTRAINT fee_notice_submitted_check CHECK (
  batch_id IS NOT NULL OR status NOT IN ('pending_review', 'pending_bqt', 'approved')
  OR (submitted_by IS NOT NULL AND submitted_at IS NOT NULL));

DROP INDEX fee_notice_unit_period_key;
CREATE UNIQUE INDEX fee_notice_unit_period_issued_key ON fee_notice (unit_id, period_id)
  WHERE status = 'issued';
CREATE UNIQUE INDEX fee_notice_unit_period_open_key ON fee_notice (unit_id, period_id)
  WHERE status IN ('draft', 'pending_review', 'pending_bqt', 'approved');
CREATE UNIQUE INDEX fee_notice_replaces_key ON fee_notice (replaces_notice_id)
  WHERE replaces_notice_id IS NOT NULL AND status <> 'cancelled';

-- INV-6 (same rules as 20261106120000_fee_batch_notice.sql), now also over the submit/review columns.
CREATE OR REPLACE FUNCTION fee_notice_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.issued_at IS NOT NULL THEN
      RAISE EXCEPTION 'thông báo % đã phát hành, không được xóa', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.issued_at IS NOT NULL THEN
    IF OLD.status = 'replaced' AND NEW.status <> 'replaced' THEN
      RAISE EXCEPTION 'thông báo % đã được thay thế', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status NOT IN ('issued', 'replaced', 'cancelled')
       OR (NEW.unit_id, NEW.building_id, NEW.period_id, NEW.batch_id, NEW.version, NEW.replaces_notice_id,
           NEW.missing_reading, NEW.total_vnd, NEW.due_date, NEW.issued_at, NEW.issued_by, NEW.created_by,
           NEW.created_at, NEW.submitted_by, NEW.submitted_at, NEW.reviewed_by, NEW.reviewed_at)
          IS DISTINCT FROM
          (OLD.unit_id, OLD.building_id, OLD.period_id, OLD.batch_id, OLD.version, OLD.replaces_notice_id,
           OLD.missing_reading, OLD.total_vnd, OLD.due_date, OLD.issued_at, OLD.issued_by, OLD.created_by,
           OLD.created_at, OLD.submitted_by, OLD.submitted_at, OLD.reviewed_by, OLD.reviewed_at) THEN
      RAISE EXCEPTION 'thông báo % đã phát hành, nội dung không được sửa (INV-6)', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON COLUMN fee_notice.replaces_notice_id IS 'Bản cũ được thay (FR-PAY-12): bản thay thế duyệt riêng (batch_id NULL), bản cũ giữ issued đến khi bản này phát hành.';
