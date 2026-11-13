-- Up Migration
-- T08-S08-5: financial close of a billing period (FR-PAY-18, BR-505, O-01, SC-107) and the reconciliation report it
-- needs. Columns already exist (20261105100000_mtr_metering: financial_closed_at/by, reconciliation_file_id); here:
--  * sa_app may write them (column grants only, as for the reading lock);
--  * defence in depth beside the period advisory lock (LedgerService.lockPeriodShared/Exclusive): no ledger line and
--    no receivable is ever inserted into a financially closed period (FR-PAY-14: later corrections go to the earliest
--    open period), whatever path the insert comes from;
--  * a closed period keeps its report: once closed, the report and the closer do not change (PROPOSAL; re-opening a
--    period has no FR and is not built).

GRANT UPDATE (financial_closed_at, financial_closed_by, reconciliation_file_id) ON billing_period TO sa_app;

CREATE FUNCTION pay_refuse_closed_period() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM billing_period WHERE id = NEW.period_id AND financial_closed_at IS NOT NULL) THEN
    RAISE EXCEPTION '%: kỳ % đã đóng sổ tài chính, ghi vào kỳ chưa đóng sớm nhất (FR-PAY-14)', TG_TABLE_NAME, NEW.period_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'pay_period_closed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_entry_period_open BEFORE INSERT ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION pay_refuse_closed_period();
CREATE TRIGGER receivable_period_open BEFORE INSERT ON receivable
  FOR EACH ROW EXECUTE FUNCTION pay_refuse_closed_period();

CREATE FUNCTION billing_period_close_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.financial_closed_at IS NOT NULL AND NEW.financial_closed_at IS NOT NULL AND (
       NEW.financial_closed_at IS DISTINCT FROM OLD.financial_closed_at
    OR NEW.financial_closed_by IS DISTINCT FROM OLD.financial_closed_by
    OR NEW.reconciliation_file_id IS DISTINCT FROM OLD.reconciliation_file_id) THEN
    RAISE EXCEPTION 'billing_period %: đã đóng sổ, không đổi người đóng/báo cáo đối soát', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER billing_period_close_guard BEFORE UPDATE OF financial_closed_at, financial_closed_by, reconciliation_file_id
  ON billing_period FOR EACH ROW EXECUTE FUNCTION billing_period_close_guard();
