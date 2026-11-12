-- Up Migration
-- T08-S08-3: reversal / move of a receipt booked on the wrong unit (FR-PAY-15, EX-405) and refund from Dư có
-- (FR-PAY-03, AF-010); data-model §5.3, §5.3.1, §5.3.2, §5.4; review opus-g3-rv-01-recheck RC-07. No new column.
-- Added (PROPOSAL):
--  * UNIQUE payment_txn.reverses_txn_id WHERE kind = 'reversal': a receipt is reversed at most once (RC-07; the
--    service maps 23505 to 409). ledger_entry_reverses_key (one reversal per line) exists since S06-1.
--  * a guard on payment_txn: a reversal mirrors a receipt of the same building and amount; a refund names a unit.

CREATE UNIQUE INDEX payment_txn_reverses_key ON payment_txn (reverses_txn_id) WHERE kind = 'reversal';
DROP INDEX payment_txn_reverses_idx;

CREATE FUNCTION payment_txn_check_kind() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  origin payment_txn%ROWTYPE;
BEGIN
  IF NEW.kind = 'reversal' THEN
    SELECT * INTO origin FROM payment_txn WHERE id = NEW.reverses_txn_id;
    IF origin.id IS NULL OR origin.kind <> 'receipt' OR origin.building_id <> NEW.building_id
       OR origin.amount_vnd <> NEW.amount_vnd THEN
      RAISE EXCEPTION 'giao dịch đảo % không khớp giao dịch gốc %', NEW.id, NEW.reverses_txn_id
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.kind = 'refund' AND NEW.unit_id IS NULL THEN
    RAISE EXCEPTION 'giao dịch hoàn tiền phải có căn' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payment_txn_kind_guard BEFORE INSERT ON payment_txn
  FOR EACH ROW EXECUTE FUNCTION payment_txn_check_kind();

COMMENT ON INDEX payment_txn_reverses_key IS 'RC-07: mỗi giao dịch thu bị đảo tối đa một lần (FR-PAY-15)';
