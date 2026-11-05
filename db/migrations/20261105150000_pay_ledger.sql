-- Up Migration
-- T08-S06-1: PAY ledger core (FR-PAY-03 auto-offset, FR-PAY-05, INV-4, INV-6, INV-7, data-model §5, §6).
-- Columns follow docs/design/dbml/smart-apartment.dbml (Table receivable, Table ledger_entry). Added on top
-- (PROPOSAL, no new column): foreign keys, sign/account CHECKs, a reversal guard (data-model §5.4), a guard
-- that the Dư có never goes below 0, the per-unit money lock, the two balance views and no-update triggers.
-- Not FKs yet (their tables belong to later tasks, which add the FK): receivable.notice_line_id (S06-3),
-- ledger_entry.txn_id and ledger_entry.adjustment_id (S07).

CREATE TYPE ledger_account AS ENUM ('receivable', 'unit_credit');
CREATE TYPE ledger_entry_type AS ENUM (
  'charge', 'allocation', 'credit_in', 'credit_apply', 'reversal', 'adjustment', 'refund'
);

-- ---------------------------------------------------------------- the money lock of a unit (data-model §6)
-- Every write that moves money of a unit takes this lock before it reads what was posted. One function,
-- so the services and the guard trigger below use the same key. Transaction-scoped and re-entrant.
CREATE FUNCTION pay_lock_unit(p_unit_id bigint) RETURNS void
LANGUAGE sql AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('pay.unit:' || p_unit_id::text, 0));
$$;
GRANT EXECUTE ON FUNCTION pay_lock_unit(bigint) TO sa_app;

-- ---------------------------------------------------------------- receivable (FEE issue creates one per notice line)
CREATE TABLE receivable (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  period_id bigint NOT NULL REFERENCES billing_period (id),
  fee_type_id bigint NOT NULL REFERENCES fee_type (id),
  notice_line_id bigint NOT NULL,
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0),
  due_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT receivable_notice_line_key UNIQUE (notice_line_id),
  CONSTRAINT receivable_id_unit_key UNIQUE (id, unit_id),
  CONSTRAINT receivable_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id)
);
CREATE INDEX receivable_unit_period_idx ON receivable (unit_id, period_id);
CREATE INDEX receivable_building_due_idx ON receivable (building_id, due_date);
-- Order of the oldest-first scan of one unit (credit offset, allocation).
CREATE INDEX receivable_unit_due_idx ON receivable (unit_id, due_date, id);
COMMENT ON TABLE receivable IS '[APPEND-ONLY] FR-FEE-08, INV-4. Số phải thu ban đầu; số còn nợ = SUM(ledger_entry) theo receivable_id (v_receivable_balance), không lưu.';

-- ---------------------------------------------------------------- ledger_entry (the only source of debt and Dư có)
CREATE TABLE ledger_entry (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  account ledger_account NOT NULL,
  receivable_id bigint,
  entry_type ledger_entry_type NOT NULL,
  amount_vnd bigint NOT NULL,
  txn_id bigint,
  adjustment_id bigint,
  reverses_entry_id bigint REFERENCES ledger_entry (id),
  period_id bigint NOT NULL REFERENCES billing_period (id),
  posted_by bigint NOT NULL REFERENCES user_account (id),
  posted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_entry_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  -- A line of a receivable belongs to the unit of that receivable.
  CONSTRAINT ledger_entry_receivable_fkey
    FOREIGN KEY (receivable_id, unit_id) REFERENCES receivable (id, unit_id),
  CONSTRAINT ledger_entry_amount_check CHECK (amount_vnd <> 0),
  -- A receivable line names its receivable; a unit_credit line names one only as the leg of a credit_apply
  -- (or the reversal of that leg, which copies it: the reversal guard below).
  CONSTRAINT ledger_entry_receivable_check CHECK (
    (account = 'receivable' AND receivable_id IS NOT NULL)
    OR (account = 'unit_credit' AND (
      CASE entry_type
        WHEN 'credit_apply' THEN receivable_id IS NOT NULL
        WHEN 'reversal' THEN true
        ELSE receivable_id IS NULL
      END))
  ),
  -- Which account and sign each type may take; reversal and adjustment are free (their sign mirrors the origin).
  CONSTRAINT ledger_entry_type_check CHECK (
    CASE entry_type
      WHEN 'charge' THEN account = 'receivable' AND amount_vnd > 0
      WHEN 'allocation' THEN account = 'receivable' AND amount_vnd < 0
      WHEN 'credit_in' THEN account = 'unit_credit' AND amount_vnd > 0
      WHEN 'refund' THEN account = 'unit_credit' AND amount_vnd < 0
      WHEN 'credit_apply' THEN amount_vnd < 0 AND txn_id IS NULL
      WHEN 'reversal' THEN reverses_entry_id IS NOT NULL
      ELSE true
    END
  ),
  CONSTRAINT ledger_entry_reverses_check CHECK ((entry_type = 'reversal') = (reverses_entry_id IS NOT NULL))
);
CREATE INDEX ledger_entry_unit_account_idx ON ledger_entry (unit_id, account, id);
CREATE INDEX ledger_entry_receivable_idx ON ledger_entry (receivable_id);
CREATE INDEX ledger_entry_txn_idx ON ledger_entry (txn_id);
CREATE INDEX ledger_entry_adjustment_idx ON ledger_entry (adjustment_id);
CREATE INDEX ledger_entry_building_posted_idx ON ledger_entry (building_id, posted_at);
-- One charge per receivable (the amount of the receivable is that charge).
CREATE UNIQUE INDEX ledger_entry_charge_key ON ledger_entry (receivable_id) WHERE entry_type = 'charge';
-- A line is reversed at most once (data-model §5.4, G3-RV-01).
CREATE UNIQUE INDEX ledger_entry_reverses_key ON ledger_entry (reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;
COMMENT ON TABLE ledger_entry IS '[APPEND-ONLY] Sổ cái duy nhất của công nợ và Dư có (INV-4, INV-7). receivable: dương = phát sinh nợ; unit_credit: dương = Dư có tăng. credit_apply = hai chân (unit_credit −X và receivable −X) không txn_id.';

-- Reversal guard (data-model §5.4): same unit, account and receivable as the origin, amount = −origin,
-- and the origin is not itself a reversal.
CREATE FUNCTION ledger_entry_check_reversal() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  origin ledger_entry%ROWTYPE;
BEGIN
  IF NEW.entry_type <> 'reversal' THEN
    RETURN NEW;
  END IF;
  SELECT * INTO origin FROM ledger_entry WHERE id = NEW.reverses_entry_id;
  IF origin.id IS NULL
     OR origin.entry_type = 'reversal'
     OR origin.unit_id <> NEW.unit_id
     OR origin.account <> NEW.account
     OR origin.receivable_id IS DISTINCT FROM NEW.receivable_id
     OR origin.amount_vnd <> -NEW.amount_vnd THEN
    RAISE EXCEPTION 'bút toán đảo % không khớp dòng gốc %', NEW.id, NEW.reverses_entry_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ledger_entry_reversal_guard BEFORE INSERT ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION ledger_entry_check_reversal();

-- Dư có never goes below 0 (data-model §5.3.1 ca 6, INV-7): a line that lowers unit_credit takes the unit
-- lock itself (the services already hold it) and refuses when the balance would become negative.
CREATE FUNCTION ledger_entry_check_credit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  balance bigint;
BEGIN
  IF NEW.account <> 'unit_credit' OR NEW.amount_vnd >= 0 THEN
    RETURN NEW;
  END IF;
  PERFORM pay_lock_unit(NEW.unit_id);
  SELECT COALESCE(SUM(amount_vnd), 0) INTO balance
    FROM ledger_entry WHERE unit_id = NEW.unit_id AND account = 'unit_credit';
  IF balance + NEW.amount_vnd < 0 THEN
    RAISE EXCEPTION 'Dư có của căn % không được âm (còn %, giảm %)', NEW.unit_id, balance, -NEW.amount_vnd
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ledger_entry_credit_guard BEFORE INSERT ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION ledger_entry_check_credit();

-- A receivable is never over-paid by an allocation or an offset (opus MED-1): such a line takes the unit lock
-- itself and refuses when the balance of its receivable would go below 0. Reversals and adjustments are free
-- (FR-PAY-17 lets a balance go negative and reclassifies it to Dư có in the same transaction).
CREATE FUNCTION ledger_entry_check_receivable() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  balance bigint;
BEGIN
  IF NEW.account <> 'receivable' OR NEW.amount_vnd >= 0 OR NEW.entry_type NOT IN ('allocation', 'credit_apply') THEN
    RETURN NEW;
  END IF;
  PERFORM pay_lock_unit(NEW.unit_id);
  SELECT COALESCE(SUM(amount_vnd), 0) INTO balance
    FROM ledger_entry WHERE receivable_id = NEW.receivable_id AND account = 'receivable';
  IF balance + NEW.amount_vnd < 0 THEN
    RAISE EXCEPTION 'khoản phải thu % không được âm (còn %, gạch %)', NEW.receivable_id, balance, -NEW.amount_vnd
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ledger_entry_receivable_guard BEFORE INSERT ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION ledger_entry_check_receivable();

SELECT sa_make_append_only('receivable');
SELECT sa_make_append_only('ledger_entry');

-- ---------------------------------------------------------------- balances (derived, never stored)
CREATE VIEW v_receivable_balance AS
SELECT r.id AS receivable_id, r.unit_id, r.building_id, r.period_id, r.fee_type_id, r.due_date,
       r.amount_vnd AS original_vnd,
       COALESCE(SUM(e.amount_vnd), 0)::bigint AS balance_vnd
  FROM receivable r
  LEFT JOIN ledger_entry e ON e.receivable_id = r.id AND e.account = 'receivable'
 GROUP BY r.id;

CREATE VIEW v_unit_balance AS
SELECT unit_id,
       COALESCE(SUM(amount_vnd) FILTER (WHERE account = 'receivable'), 0)::bigint AS receivable_vnd,
       COALESCE(SUM(amount_vnd) FILTER (WHERE account = 'unit_credit'), 0)::bigint AS credit_vnd
  FROM ledger_entry
 GROUP BY unit_id;

-- No UPDATE and no DELETE for sa_app on the ledger (data-model §7, NT-E1).
GRANT SELECT, INSERT ON receivable, ledger_entry TO sa_app;
GRANT SELECT ON v_receivable_balance, v_unit_balance TO sa_app;
