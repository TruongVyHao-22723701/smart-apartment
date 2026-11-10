-- Up Migration
-- T08-S08-4: correction of a locked meter reading (FR-MTR-07, FR-MTR-09, D-063, D-068, D-077; seq-05).
-- Table as in docs/design/dbml/smart-apartment.dbml (meter_reading_correction). Added on top (PROPOSAL):
--  * a guard: a correction is born pending on a locked reading; only its status changes, once, out of pending;
--  * the FK fee_notice_line.source_correction_id that S06 left open;
--  * adjustment.source_correction_id: the difference of a correction is booked as an approved notice adjustment
--    on the water receivable of the origin period (D-127, SEQ-OPEN "đích bút toán đính chính"), at most once per
--    (correction, origin period) (FR-MTR-09 "mỗi bản đính chính sinh dòng tối đa một lần").

CREATE TABLE meter_reading_correction (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reading_id bigint NOT NULL REFERENCES meter_reading (id),
  corrected_value_x1000 bigint NOT NULL CHECK (corrected_value_x1000 >= 0),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  evidence_file_id bigint NOT NULL REFERENCES file_object (id),
  status approval_status NOT NULL DEFAULT 'pending',
  requested_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- One pending correction per reading (D-077 rule 7).
CREATE UNIQUE INDEX meter_reading_correction_pending_uq ON meter_reading_correction (reading_id)
  WHERE status = 'pending';
-- Effective value of a reading = its newest approved correction.
CREATE INDEX meter_reading_correction_reading_idx ON meter_reading_correction (reading_id, status, id);
CREATE INDEX meter_reading_correction_requested_idx ON meter_reading_correction (requested_by, id);
COMMENT ON TABLE meter_reading_correction IS '[APPEND-ONLY trừ status] FR-MTR-07, FR-MTR-09, D-063. Đính chính chỉ số đã khóa; giá trị hiệu lực của điểm đọc = bản đã duyệt mới nhất. Duyệt (FEE điều phối) dưới khóa kỳ ghi sổ (shared) → khóa căn → khóa đồng hồ (data-model §6).';

CREATE FUNCTION meter_reading_correction_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'meter_reading_correction mới phải ở trạng thái pending' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM meter_reading WHERE id = NEW.reading_id AND status = 'locked') THEN
      RAISE EXCEPTION 'meter_reading_correction: chỉ đính chính điểm đọc đã khóa (FR-MTR-07)'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'pending' OR NEW.status = 'pending' THEN
    RAISE EXCEPTION 'meter_reading_correction %: chuyển % -> % không hợp lệ', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF (to_jsonb(NEW) - 'status') <> (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'meter_reading_correction %: chỉ được đổi status', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION meter_reading_correction_guard() FROM PUBLIC;
CREATE TRIGGER meter_reading_correction_guard BEFORE INSERT OR UPDATE ON meter_reading_correction
  FOR EACH ROW EXECUTE FUNCTION meter_reading_correction_guard();
CREATE TRIGGER meter_reading_correction_no_delete BEFORE DELETE OR TRUNCATE ON meter_reading_correction
  FOR EACH STATEMENT EXECUTE FUNCTION sa_forbid_mutation();

-- The FK S06 could not add yet.
ALTER TABLE fee_notice_line
  ADD CONSTRAINT fee_notice_line_source_correction_fkey
  FOREIGN KEY (source_correction_id) REFERENCES meter_reading_correction (id);

-- The difference of a correction, booked as an approved adjustment on the origin period's water receivable.
ALTER TABLE adjustment ADD COLUMN source_correction_id bigint REFERENCES meter_reading_correction (id);
COMMENT ON COLUMN adjustment.source_correction_id IS 'FR-MTR-09: điều chỉnh do duyệt đính chính chỉ số sinh ra (không có approval_request riêng; quyết định là bước duyệt đính chính)';
ALTER TABLE adjustment
  ADD CONSTRAINT adjustment_correction_kind_check
  CHECK (source_correction_id IS NULL OR kind = 'adjust_notice');
CREATE UNIQUE INDEX adjustment_correction_origin_uq ON adjustment (source_correction_id, origin_period_id)
  WHERE source_correction_id IS NOT NULL;

GRANT SELECT, INSERT ON meter_reading_correction TO sa_app;
-- SELECT ... FOR UPDATE (the approval re-reads the row under lock) needs an UPDATE privilege.
GRANT UPDATE (status) ON meter_reading_correction TO sa_app;
