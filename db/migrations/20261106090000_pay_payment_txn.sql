-- Up Migration
-- T08-S07-1: payment_txn (FR-PAY-01…06, 08, INV-8, data-model §5.2, §5.5, §6). Columns follow
-- docs/design/dbml/smart-apartment.dbml (Table payment_txn). Added on top (PROPOSAL, no new column): foreign keys,
-- CHECKs, the receipt sequence, the FK ledger_entry.txn_id → payment_txn, and a deferred conservation check
-- (a receipt of a unit: −SUM(allocation) + SUM(credit_in) = amount, checked at COMMIT).
-- Not in this migration (S07-2): payment_assignment, payment_payer_link, statement_import, statement_line and the
-- FK payment_txn.statement_line_id.

CREATE TYPE payment_kind AS ENUM ('receipt', 'reversal', 'refund');
CREATE TYPE payment_method AS ENUM ('cash', 'bank_transfer', 'bank_qr');

-- Receipt numbers (FR-PAY-08): one global sequence, printed as BN-<year>-<6 digits>. A rolled-back receipt leaves a
-- gap in the sequence; the numbers are unique and increasing, which is all FR-PAY-08 asks.
CREATE SEQUENCE payment_receipt_seq;
GRANT USAGE ON SEQUENCE payment_receipt_seq TO sa_app;

CREATE TABLE payment_txn (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind payment_kind NOT NULL DEFAULT 'receipt',
  unit_id bigint,
  building_id bigint REFERENCES building (id),
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0),
  method payment_method NOT NULL,
  reference_no varchar(100) NOT NULL CHECK (btrim(reference_no) <> ''),
  received_date date NOT NULL,
  payer_name varchar(200),
  receipt_no varchar(30) NOT NULL,
  reverses_txn_id bigint REFERENCES payment_txn (id),
  reason text,
  dup_fingerprint char(64) NOT NULL,
  duplicate_confirmed_by bigint REFERENCES user_account (id),
  idempotency_key varchar(80),
  statement_line_id bigint,
  recorded_by bigint NOT NULL REFERENCES user_account (id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  is_backfill boolean NOT NULL DEFAULT false,
  CONSTRAINT payment_txn_receipt_no_key UNIQUE (receipt_no),
  CONSTRAINT payment_txn_idempotency_key_key UNIQUE (idempotency_key),
  CONSTRAINT payment_txn_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  -- A transaction has a building even before it has a unit (the unidentified queue is per building, DM-09).
  CONSTRAINT payment_txn_scope_check CHECK (building_id IS NOT NULL),
  CONSTRAINT payment_txn_reversal_check CHECK ((kind = 'reversal') = (reverses_txn_id IS NOT NULL)),
  CONSTRAINT payment_txn_reason_check CHECK (kind = 'receipt' OR btrim(coalesce(reason, '')) <> '')
);
CREATE INDEX payment_txn_unit_date_idx ON payment_txn (unit_id, received_date);
CREATE INDEX payment_txn_fingerprint_idx ON payment_txn (dup_fingerprint);
CREATE INDEX payment_txn_reference_idx ON payment_txn (lower(btrim(reference_no)));
CREATE INDEX payment_txn_reverses_idx ON payment_txn (reverses_txn_id);
CREATE INDEX payment_txn_building_recorded_idx ON payment_txn (building_id, recorded_at);
COMMENT ON TABLE payment_txn IS '[APPEND-ONLY] FR-PAY-01…06, 08, 15; BR-406. Giao dịch thu không sửa/xóa. unit_id null = chưa định danh (INV-8): không có dòng sổ cái cho đến khi gán (S07-2).';

-- ledger_entry.txn_id now has its table.
ALTER TABLE ledger_entry
  ADD CONSTRAINT ledger_entry_txn_fkey FOREIGN KEY (txn_id) REFERENCES payment_txn (id);

-- Conservation (seq-03: −SUM(allocation) + SUM(credit_in) = amount), at COMMIT so the ledger lines may follow the
-- payment row in the same transaction. Only a receipt that already has a unit; an unidentified one carries no line
-- until it is assigned (S07-2 checks the same sum at the assignment).
CREATE FUNCTION payment_txn_check_conservation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  booked bigint;
BEGIN
  IF NEW.kind <> 'receipt' OR NEW.unit_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(SUM(CASE entry_type WHEN 'allocation' THEN -amount_vnd WHEN 'credit_in' THEN amount_vnd END), 0)
    INTO booked FROM ledger_entry WHERE txn_id = NEW.id;
  IF booked <> NEW.amount_vnd THEN
    RAISE EXCEPTION 'giao dịch thu % không cân: số tiền %, đã ghi sổ %', NEW.id, NEW.amount_vnd, booked
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER payment_txn_conservation AFTER INSERT ON payment_txn
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION payment_txn_check_conservation();

SELECT sa_make_append_only('payment_txn');

GRANT SELECT, INSERT ON payment_txn TO sa_app;
