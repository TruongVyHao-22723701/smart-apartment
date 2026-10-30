-- Up Migration
-- Approval requests shared by every module (D-082, DBML Table approval_request, FR-AUTH-04, D-018).
-- Columns, defaults and the unique key follow the DBML. Added on top of it (PROPOSAL, no new column):
-- CHECKs that tie status to decided_by/decided_at/reason, foreign keys to user_account/building, and a
-- trigger that guards the state machine and the maker-checker rule in the database.

CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

CREATE TABLE approval_request (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject_type varchar(40) NOT NULL,
  subject_id bigint NOT NULL,
  building_id bigint REFERENCES building (id),
  step smallint NOT NULL CHECK (step IN (1, 2)),
  round smallint NOT NULL DEFAULT 1 CHECK (round >= 1),
  step_role varchar(30) NOT NULL,
  status approval_status NOT NULL DEFAULT 'pending',
  requested_by bigint NOT NULL REFERENCES user_account (id),
  decided_by bigint REFERENCES user_account (id),
  decided_at timestamptz,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- pending has no decision; approved/rejected name the decider; cancelled is decided by a person or
  -- by the system (decided_by NULL, for example residency ended) but always has a time.
  CHECK (
    (status = 'pending' AND decided_by IS NULL AND decided_at IS NULL)
    OR (status IN ('approved', 'rejected') AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
    OR (status = 'cancelled' AND decided_at IS NOT NULL)
  ),
  CHECK (status <> 'rejected' OR (reason IS NOT NULL AND length(btrim(reason)) > 0))
);
COMMENT ON TABLE approval_request IS 'D-082, FR-AUTH-04: một dòng cho mỗi bước duyệt (step 1 = BQL, step 2 = BQT nếu bật, D-018). Chỉ chứa id, không PII.';
COMMENT ON COLUMN approval_request.subject_id IS 'Id đối tượng cần duyệt trong bảng của module sở hữu; không có FK (đa hình)';
COMMENT ON COLUMN approval_request.round IS 'Lần trình; trình lại sau từ chối = round + 1 (CR-001, D-075)';
COMMENT ON COLUMN approval_request.reason IS 'Bắt buộc khi rejected';

CREATE UNIQUE INDEX approval_request_subject_uq ON approval_request (subject_type, subject_id, round, step);
CREATE INDEX approval_request_queue_idx ON approval_request (status, step_role, building_id);

-- State machine and maker-checker (PROPOSAL, DBML note "kiểm ở service + trigger"):
--  * INSERT: a new row is always pending, with no decision fields;
--  * UPDATE: identity columns never change; only pending rows change and they must leave pending
--    (approved/rejected/cancelled); a later step is decided only after every earlier step is approved;
--  * maker-checker (security-design §3.7, D-018): decided_by = requested_by, or a decider who already
--    approved an earlier step of the same round, is refused (SEPARATION_OF_DUTIES) for approve and
--    reject, unless the transaction declared sa.separation_disabled = 'on' (set by the service only
--    around the update, when the configuration turns separation off, NT-D3). Cancelling is the way the
--    maker withdraws a request. The setting is a second line of defence against a code bug, not an
--    access control: sa_app can set it, as it can write the table.
CREATE FUNCTION sa_approval_request_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.decided_by IS NOT NULL OR NEW.decided_at IS NOT NULL
       OR NEW.reason IS NOT NULL THEN
      RAISE EXCEPTION 'approval_request: dòng mới phải ở trạng thái pending, chưa có quyết định'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id <> OLD.id OR NEW.subject_type <> OLD.subject_type OR NEW.subject_id <> OLD.subject_id
     OR NEW.building_id IS DISTINCT FROM OLD.building_id OR NEW.step <> OLD.step
     OR NEW.round <> OLD.round OR NEW.step_role <> OLD.step_role
     OR NEW.requested_by <> OLD.requested_by OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'approval_request: cột định danh không được sửa' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'approval_request %: đã ở trạng thái %, không đổi nữa', OLD.id, OLD.status
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.status = 'pending' THEN
    RAISE EXCEPTION 'approval_request %: dòng pending chỉ được chuyển sang trạng thái quyết định', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF NEW.status IN ('approved', 'rejected') THEN
    IF EXISTS (
      SELECT 1 FROM approval_request e
      WHERE e.subject_type = NEW.subject_type AND e.subject_id = NEW.subject_id
        AND e.round = NEW.round AND e.step < NEW.step AND e.status <> 'approved'
    ) THEN
      RAISE EXCEPTION 'approval_request %: bước trước chưa được duyệt', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF coalesce(current_setting('sa.separation_disabled', true), '') <> 'on' THEN
      IF NEW.decided_by = NEW.requested_by THEN
        RAISE EXCEPTION 'SEPARATION_OF_DUTIES: người duyệt trùng người đề nghị (approval_request %)', OLD.id
          USING ERRCODE = 'check_violation';
      END IF;
      IF EXISTS (
        SELECT 1 FROM approval_request e
        WHERE e.subject_type = NEW.subject_type AND e.subject_id = NEW.subject_id
          AND e.round = NEW.round AND e.step < NEW.step AND e.decided_by = NEW.decided_by
      ) THEN
        RAISE EXCEPTION 'SEPARATION_OF_DUTIES: người duyệt đã duyệt bước trước (approval_request %)', OLD.id
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION sa_approval_request_guard() FROM PUBLIC;

CREATE TRIGGER sa_approval_request_guard BEFORE INSERT OR UPDATE ON approval_request
  FOR EACH ROW EXECUTE FUNCTION sa_approval_request_guard();
-- No DELETE: a request is history (FR-AUD-01); cancel instead.
CREATE TRIGGER sa_approval_request_no_delete BEFORE DELETE OR TRUNCATE ON approval_request
  FOR EACH STATEMENT EXECUTE FUNCTION sa_forbid_mutation();

GRANT SELECT, INSERT, UPDATE ON approval_request TO sa_app;
