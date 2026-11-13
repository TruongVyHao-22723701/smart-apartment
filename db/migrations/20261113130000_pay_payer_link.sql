-- Up Migration
-- payment_payer_link (FR-RES-16, FR-AUTH-04; CR-001, D-070, D-077; plan S07; api §8.6). Columns follow
-- docs/design/dbml/smart-apartment.dbml (Table payment_payer_link). Beyond DBML (PROPOSAL): foreign keys, a
-- guard that only a pending row changes and only its status, a unique index that stops a second open request for
-- the same receipt and person. The verification chain lives in approval_request (subject_type =
-- 'payment_payer_link'); an approved row is the only source of FR-RES-16 "đã xác minh" (payment_txn is append-only,
-- so the link lives here, not in a payer_person_id column).

CREATE TABLE payment_payer_link (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  txn_id bigint NOT NULL REFERENCES payment_txn (id),
  person_id bigint NOT NULL REFERENCES person (id),
  evidence_file_id bigint NOT NULL REFERENCES file_object (id),
  method varchar(20) NOT NULL CHECK (method IN ('staff_evidence', 'in_app_confirmation')),
  status approval_status NOT NULL DEFAULT 'pending',
  requested_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_payer_link_txn_status_idx ON payment_payer_link (txn_id, status);
CREATE INDEX payment_payer_link_person_status_idx ON payment_payer_link (person_id, status);
-- One verified payer per receipt (default of review RV-04; a business rule not confirmed otherwise).
CREATE UNIQUE INDEX payment_payer_link_approved_key ON payment_payer_link (txn_id) WHERE status = 'approved';
-- One open or approved link per receipt and person; a rejected one may be asked again.
CREATE UNIQUE INDEX payment_payer_link_open_key ON payment_payer_link (txn_id, person_id)
  WHERE status IN ('pending', 'approved');
COMMENT ON TABLE payment_payer_link IS 'FR-RES-16: liên kết giao dịch ↔ người nộp đã/đang chờ xác minh. Quy trình mutable (chỉ status, theo một chiều); duyệt qua approval_request subject_type=payment_payer_link.';

CREATE FUNCTION payment_payer_link_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'payment_payer_link %: đã ở trạng thái %, không đổi nữa', OLD.id, OLD.status
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.status = 'pending' THEN
    RAISE EXCEPTION 'payment_payer_link %: dòng pending chỉ được chuyển sang trạng thái quyết định', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF (to_jsonb(NEW) - 'status') <> (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'payment_payer_link %: chỉ được đổi status', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payment_payer_link_guard BEFORE UPDATE ON payment_payer_link
  FOR EACH ROW EXECUTE FUNCTION payment_payer_link_guard();
CREATE FUNCTION payment_payer_link_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'payment_payer_link không được xóa' USING ERRCODE = 'restrict_violation';
END;
$$;
CREATE TRIGGER payment_payer_link_no_delete BEFORE DELETE ON payment_payer_link
  FOR EACH ROW EXECUTE FUNCTION payment_payer_link_no_delete();
-- A request is born pending.
CREATE FUNCTION payment_payer_link_insert_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'payment_payer_link mới phải ở trạng thái pending' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payment_payer_link_insert_guard BEFORE INSERT ON payment_payer_link
  FOR EACH ROW EXECUTE FUNCTION payment_payer_link_insert_guard();

GRANT SELECT, INSERT ON payment_payer_link TO sa_app;
GRANT UPDATE (status) ON payment_payer_link TO sa_app;
