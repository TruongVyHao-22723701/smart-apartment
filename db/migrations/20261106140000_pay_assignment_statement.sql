-- Up Migration
-- T08-S07-2: unidentified queue (FR-PAY-04) and manual statement import (FR-PAY-07), data-model §5.2.
-- Columns follow docs/design/dbml/smart-apartment.dbml. Added on top (PROPOSAL): foreign keys, CHECKs,
-- statement_import.building_id (an import is scoped to one building; the DBML has no column for scope),
-- a deferred conservation check on payment_assignment, grants.

-- ---------------------------------------------------------------- payment_assignment (append-only)
CREATE TABLE payment_assignment (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  txn_id bigint NOT NULL REFERENCES payment_txn (id),
  unit_id bigint NOT NULL REFERENCES unit (id),
  evidence_file_id bigint REFERENCES file_object (id),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  assigned_by bigint NOT NULL REFERENCES user_account (id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_assignment_txn_key UNIQUE (txn_id)
);
CREATE INDEX payment_assignment_unit_idx ON payment_assignment (unit_id);
COMMENT ON TABLE payment_assignment IS '[APPEND-ONLY] FR-PAY-04: gán giao dịch chưa định danh vào căn; sau đó mới có ledger_entry (allocation/credit_in) theo txn_id.';

-- The unit must be in the building of the transaction, and the transaction must be an unidentified receipt.
CREATE FUNCTION payment_assignment_check() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t payment_txn%ROWTYPE;
  unit_building bigint;
BEGIN
  SELECT * INTO t FROM payment_txn WHERE id = NEW.txn_id;
  SELECT building_id INTO unit_building FROM unit WHERE id = NEW.unit_id;
  IF t.kind <> 'receipt' OR t.unit_id IS NOT NULL OR unit_building IS DISTINCT FROM t.building_id THEN
    RAISE EXCEPTION 'không thể gán giao dịch % vào căn %', NEW.txn_id, NEW.unit_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payment_assignment_guard BEFORE INSERT ON payment_assignment
  FOR EACH ROW EXECUTE FUNCTION payment_assignment_check();

-- Conservation at COMMIT, same sum as payment_txn_conservation: −Σallocation + Σcredit_in = amount.
CREATE FUNCTION payment_assignment_check_conservation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  booked bigint;
  total bigint;
BEGIN
  SELECT amount_vnd INTO total FROM payment_txn WHERE id = NEW.txn_id;
  SELECT COALESCE(SUM(CASE entry_type WHEN 'allocation' THEN -amount_vnd WHEN 'credit_in' THEN amount_vnd END), 0)
    INTO booked FROM ledger_entry WHERE txn_id = NEW.txn_id;
  IF booked <> total THEN
    RAISE EXCEPTION 'giao dịch thu % gán không cân: số tiền %, đã ghi sổ %', NEW.txn_id, total, booked
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER payment_assignment_conservation AFTER INSERT ON payment_assignment
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION payment_assignment_check_conservation();

-- A ledger line may name an unidentified transaction only once it is assigned (INV-8).
CREATE FUNCTION ledger_entry_check_identified() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.txn_id IS NOT NULL AND NEW.entry_type IN ('allocation', 'credit_in') AND NOT EXISTS (
       SELECT 1 FROM payment_txn p
        WHERE p.id = NEW.txn_id
          AND (p.unit_id = NEW.unit_id
               OR EXISTS (SELECT 1 FROM payment_assignment a WHERE a.txn_id = p.id AND a.unit_id = NEW.unit_id))) THEN
    RAISE EXCEPTION 'giao dịch % chưa định danh căn %, không ghi sổ', NEW.txn_id, NEW.unit_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
-- The assignment row is inserted before its ledger lines in the same transaction, so a BEFORE INSERT check sees it.
CREATE TRIGGER ledger_entry_identified_guard BEFORE INSERT ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION ledger_entry_check_identified();

SELECT sa_make_append_only('payment_assignment');
GRANT SELECT, INSERT ON payment_assignment TO sa_app;

-- ---------------------------------------------------------------- statement import (FR-PAY-07)
CREATE TABLE statement_import (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file_id bigint NOT NULL REFERENCES file_object (id),
  building_id bigint NOT NULL REFERENCES building (id),
  imported_by bigint NOT NULL REFERENCES user_account (id),
  imported_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT statement_import_file_key UNIQUE (file_id)
);
COMMENT ON TABLE statement_import IS 'FR-PAY-07: nhập sao kê thủ công (adapter ngân hàng mô phỏng); không kết nối ngân hàng thật. Chỉ thêm.';
SELECT sa_make_append_only('statement_import');

CREATE TABLE statement_line (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  import_id bigint NOT NULL REFERENCES statement_import (id),
  line_date date NOT NULL,
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0),
  description varchar(300),
  suggested_unit_id bigint REFERENCES unit (id),
  status varchar(20) NOT NULL DEFAULT 'unmatched'
    CHECK (status IN ('unmatched', 'suggested', 'confirmed', 'ignored')),
  confirmed_txn_id bigint REFERENCES payment_txn (id),
  CONSTRAINT statement_line_confirmed_check CHECK ((status = 'confirmed') = (confirmed_txn_id IS NOT NULL))
);
CREATE INDEX statement_line_import_idx ON statement_line (import_id, id);
COMMENT ON TABLE statement_line IS 'Gợi ý ghép; chỉ người xác nhận mới ghi giao dịch (FR-PAY-07). Chỉ cột status/confirmed_txn_id được UPDATE (một lần).';

-- Only the review outcome may change, and only once.
CREATE FUNCTION statement_line_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'dòng sao kê không được xóa' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('confirmed', 'ignored')
     OR NEW.import_id <> OLD.import_id OR NEW.line_date <> OLD.line_date OR NEW.amount_vnd <> OLD.amount_vnd
     OR NEW.description IS DISTINCT FROM OLD.description THEN
    RAISE EXCEPTION 'dòng sao kê % không được sửa', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER statement_line_no_change BEFORE UPDATE OR DELETE ON statement_line
  FOR EACH ROW EXECUTE FUNCTION statement_line_guard();

GRANT SELECT, INSERT ON statement_import, statement_line TO sa_app;
GRANT UPDATE (status, confirmed_txn_id) ON statement_line TO sa_app;

ALTER TABLE payment_txn
  ADD CONSTRAINT payment_txn_statement_line_fkey FOREIGN KEY (statement_line_id) REFERENCES statement_line (id);
-- One payment per statement line, whatever the application does (opus review QS-06).
CREATE UNIQUE INDEX payment_txn_statement_line_key ON payment_txn (statement_line_id) WHERE statement_line_id IS NOT NULL;
