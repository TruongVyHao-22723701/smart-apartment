-- Up Migration
-- P0-5 (audit-gvhd-0612 §3 rows 18–19, D-171): a resident reports a bank transfer they made, with proof
-- (an `evidence` file), and the accountant or treasurer of the building confirms or rejects it. Confirming books a
-- normal receipt through the existing payment path (payment_txn + ledger gate, FR-PAY-02); this table holds the
-- report only and is never money by itself. Only new objects: no existing table or row changes (D-171).

CREATE TABLE payment_claim (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  intent_id bigint REFERENCES payment_intent (id),
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0 AND amount_vnd <= 1000000000000),
  transferred_on date NOT NULL,
  bank_reference varchar(100),
  note varchar(500),
  evidence_file_id bigint NOT NULL REFERENCES file_object (id),
  status varchar(20) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'confirmed', 'rejected', 'withdrawn')),
  decision_note varchar(500),
  decided_by bigint REFERENCES user_account (id),
  decided_at timestamptz,
  txn_id bigint REFERENCES payment_txn (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_claim_unit_building_fkey FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT payment_claim_evidence_key UNIQUE (evidence_file_id),
  CONSTRAINT payment_claim_txn_key UNIQUE (txn_id),
  CONSTRAINT payment_claim_confirmed_check CHECK ((status = 'confirmed') = (txn_id IS NOT NULL)),
  CONSTRAINT payment_claim_decided_check CHECK ((status = 'submitted') = (decided_at IS NULL)),
  CONSTRAINT payment_claim_reject_reason_check CHECK (status <> 'rejected' OR decision_note IS NOT NULL)
);
-- One open report per QR request: a second "I paid" for the same code waits for the first decision.
CREATE UNIQUE INDEX payment_claim_open_intent_key ON payment_claim (intent_id)
  WHERE status = 'submitted' AND intent_id IS NOT NULL;
CREATE INDEX payment_claim_queue_idx ON payment_claim (status, building_id, id);
CREATE INDEX payment_claim_unit_idx ON payment_claim (unit_id, id);
COMMENT ON TABLE payment_claim IS 'P0-5 (D-171): cư dân báo đã chuyển khoản kèm minh chứng; Kế toán/Thủ quỹ xác nhận (ghi thu qua payment_txn) hoặc từ chối có lý do. Bản thân bảng không phải tiền.';
COMMENT ON COLUMN payment_claim.bank_reference IS 'Mã giao dịch ngân hàng cư dân khai (tùy chọn); kế toán đối chiếu sao kê';
COMMENT ON COLUMN payment_claim.evidence_file_id IS 'PII:indirect; ảnh/PDF biên lai chuyển khoản, chỉ cư dân gửi và KT/TQ của tòa xem';

-- A decided report is final; only the decision columns move, and only away from 'submitted'.
CREATE FUNCTION payment_claim_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'submitted' THEN
    RAISE EXCEPTION 'payment_claim % is final (%)', OLD.id, OLD.status USING ERRCODE = '23514';
  END IF;
  IF NEW.unit_id <> OLD.unit_id OR NEW.building_id <> OLD.building_id
     OR NEW.amount_vnd <> OLD.amount_vnd OR NEW.evidence_file_id <> OLD.evidence_file_id
     OR NEW.created_by <> OLD.created_by THEN
    RAISE EXCEPTION 'payment_claim % report data is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_claim_guard BEFORE UPDATE ON payment_claim
  FOR EACH ROW EXECUTE FUNCTION payment_claim_guard();

GRANT SELECT, INSERT ON payment_claim TO sa_app;
GRANT UPDATE (status, decision_note, decided_by, decided_at, txn_id) ON payment_claim TO sa_app;
