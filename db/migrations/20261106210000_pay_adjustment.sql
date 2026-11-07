-- Up Migration
-- T08-S08-1: adjustment requests (FR-PAY-11, 13, 14, 16, 17; data-model §5.2, §5.3; api §9.4). Columns follow
-- docs/design/dbml/smart-apartment.dbml (Enum adjustment_kind, Table adjustment; target_receivable_id added to DBML by D-127). Beyond DBML (PROPOSAL):
--  * target_receivable_id: the notice line (receivable) the adjustment posts to. A notice has one receivable per
--    fee line, an `adjustment` ledger line needs one receivable, so the request names it (default: the only line);
--  * foreign keys, CHECKs, a guard that only a pending row changes and only its status/booking period;
--  * the FK ledger_entry.adjustment_id -> adjustment (column created in S06-1).
-- The approval chain lives in approval_request (subject_type = 'adjustment'); the money effect is only the
-- ledger_entry rows written by the final approval (FR-PAY-13).

CREATE TYPE adjustment_kind AS ENUM (
  'adjust_notice', 'reverse_payment', 'move_payment', 'negative_to_credit', 'refund'
);

CREATE TABLE adjustment (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind adjustment_kind NOT NULL,
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  target_notice_id bigint REFERENCES fee_notice (id),
  target_receivable_id bigint REFERENCES receivable (id),
  target_txn_id bigint REFERENCES payment_txn (id),
  origin_period_id bigint REFERENCES billing_period (id),
  booking_period_id bigint REFERENCES billing_period (id),
  amount_vnd bigint,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  evidence_file_id bigint NOT NULL REFERENCES file_object (id),
  status approval_status NOT NULL DEFAULT 'pending',
  requested_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT adjustment_unit_building_fkey FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  -- The target line belongs to the unit of the adjustment.
  CONSTRAINT adjustment_receivable_unit_fkey
    FOREIGN KEY (target_receivable_id, unit_id) REFERENCES receivable (id, unit_id),
  CONSTRAINT adjustment_kind_check CHECK (
    CASE kind
      WHEN 'adjust_notice' THEN target_notice_id IS NOT NULL AND target_receivable_id IS NOT NULL
        AND origin_period_id IS NOT NULL AND amount_vnd IS NOT NULL AND amount_vnd <> 0
      WHEN 'reverse_payment' THEN target_txn_id IS NOT NULL
      WHEN 'move_payment' THEN target_txn_id IS NOT NULL
      WHEN 'refund' THEN amount_vnd IS NOT NULL AND amount_vnd > 0
      ELSE true
    END
  ),
  -- An approved adjustment that moved money names the period it was booked in (FR-PAY-14).
  CONSTRAINT adjustment_booking_check CHECK (status <> 'approved' OR booking_period_id IS NOT NULL)
);
CREATE INDEX adjustment_unit_status_idx ON adjustment (unit_id, status);
CREATE INDEX adjustment_target_notice_idx ON adjustment (target_notice_id);
CREATE INDEX adjustment_target_txn_idx ON adjustment (target_txn_id);
CREATE INDEX adjustment_target_receivable_idx ON adjustment (target_receivable_id);
-- Close checklist (FR-PAY-18): pending adjustments tied to a period.
CREATE INDEX adjustment_origin_status_idx ON adjustment (origin_period_id, status);
CREATE INDEX adjustment_building_status_idx ON adjustment (building_id, status, id);
COMMENT ON TABLE adjustment IS 'FR-PAY-11…17 (data-model §5.3). Đề nghị điều chỉnh: quy trình mutable (chỉ status, booking_period_id khi duyệt); hiệu lực tài chính chỉ qua ledger_entry mang adjustment_id sinh ở bước duyệt cuối. Duyệt qua approval_request subject_type=adjustment.';
COMMENT ON COLUMN adjustment.target_receivable_id IS 'adjust_notice: khoản phải thu (dòng thông báo) nhận bút toán điều chỉnh (D-127)';
COMMENT ON COLUMN adjustment.amount_vnd IS 'Giá trị điều chỉnh có dấu (adjust_notice: + tăng nợ, − giảm nợ); refund: số hoàn > 0';

-- Only a pending row changes, only its status and booking period, and it leaves pending (no way back).
CREATE FUNCTION adjustment_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'adjustment %: đã ở trạng thái %, không đổi nữa', OLD.id, OLD.status
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.status = 'pending' THEN
    RAISE EXCEPTION 'adjustment %: dòng pending chỉ được chuyển sang trạng thái quyết định', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'booking_period_id') <> (to_jsonb(OLD) - 'status' - 'booking_period_id') THEN
    RAISE EXCEPTION 'adjustment %: chỉ được đổi status và booking_period_id', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER adjustment_guard BEFORE UPDATE ON adjustment
  FOR EACH ROW EXECUTE FUNCTION adjustment_guard();
CREATE FUNCTION adjustment_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'adjustment không được xóa' USING ERRCODE = 'restrict_violation';
END;
$$;
CREATE TRIGGER adjustment_no_delete BEFORE DELETE ON adjustment
  FOR EACH ROW EXECUTE FUNCTION adjustment_no_delete();
-- A request is born pending, without a booking period: only the approval moves it on (review S81-03).
CREATE FUNCTION adjustment_insert_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'pending' OR NEW.booking_period_id IS NOT NULL THEN
    RAISE EXCEPTION 'adjustment mới phải ở trạng thái pending, chưa có kỳ ghi sổ'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER adjustment_insert_guard BEFORE INSERT ON adjustment
  FOR EACH ROW EXECUTE FUNCTION adjustment_insert_guard();

-- ledger_entry.adjustment_id now has its table.
ALTER TABLE ledger_entry
  ADD CONSTRAINT ledger_entry_adjustment_fkey FOREIGN KEY (adjustment_id) REFERENCES adjustment (id);
-- An `adjustment` ledger line always belongs to an adjustment request (review S81-03).
ALTER TABLE ledger_entry
  ADD CONSTRAINT ledger_entry_adjustment_link_check CHECK (entry_type <> 'adjustment' OR adjustment_id IS NOT NULL);

GRANT SELECT, INSERT ON adjustment TO sa_app;
GRANT UPDATE (status, booking_period_id) ON adjustment TO sa_app;
