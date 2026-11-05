-- Up Migration
-- T08-S05-1…2: metering (MTR, FR-MTR-01…08, BR-201…207, D-063, D-064, D-076, D-077).
-- Columns, defaults and unique keys follow docs/design/dbml/smart-apartment.dbml (TableGroup metering,
-- without meter_reading_correction: S08-4). Added on top (PROPOSAL, no new column): foreign keys, CHECKs,
-- a guard that makes a reading immutable except for its verification and lock, and no-delete triggers.

CREATE TYPE meter_kind AS ENUM ('master', 'unit');
CREATE TYPE reading_source AS ENUM ('manual', 'ocr', 'simulated', 'device');
CREATE TYPE reading_status AS ENUM ('recorded', 'verified', 'rejected', 'missing', 'locked');
CREATE TYPE period_kind AS ENUM ('regular', 'first', 'transition', 'irregular');

-- ---------------------------------------------------------------- billing_period (FR-MTR-07)
CREATE TABLE billing_period (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES project (id),
  code char(7) NOT NULL CHECK (code ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  cutoff_date date NOT NULL,
  period_start date NOT NULL,
  kind period_kind NOT NULL DEFAULT 'regular',
  readings_lock_requested_by bigint REFERENCES user_account (id),
  financial_closed_at timestamptz,
  financial_closed_by bigint REFERENCES user_account (id),
  reconciliation_file_id bigint REFERENCES file_object (id),
  reading_locked_at timestamptz,
  locked_by bigint REFERENCES user_account (id),
  CONSTRAINT billing_period_project_code_key UNIQUE (project_id, code),
  CONSTRAINT billing_period_range_check CHECK (period_start <= cutoff_date),
  -- D-076 R-5: the cutoff day belongs to the month of the code.
  CONSTRAINT billing_period_cutoff_month_check CHECK (to_char(cutoff_date, 'YYYY-MM') = code)
);
COMMENT ON TABLE billing_period IS 'FR-MTR-07, FR-PAY-14. Kỳ = (period_start - 1, cutoff_date]; kỳ liên tiếp không chồng/không hở (D-076 R-5); khóa chỉ số qua approval_request reading_lock.';

-- ---------------------------------------------------------------- meter (FR-MTR-05)
CREATE TABLE meter (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  unit_id bigint REFERENCES unit (id),
  kind meter_kind NOT NULL,
  serial_no varchar(50),
  digits smallint NOT NULL DEFAULT 6 CHECK (digits BETWEEN 1 AND 12),
  active boolean NOT NULL DEFAULT true,
  ended_on date,
  CONSTRAINT meter_kind_unit_check CHECK ((kind = 'unit') = (unit_id IS NOT NULL))
);
CREATE INDEX meter_building_kind_idx ON meter (building_id, kind);
CREATE INDEX meter_unit_idx ON meter (unit_id);
COMMENT ON TABLE meter IS 'FR-MTR-05: đồng hồ tổng (master) và căn hộ (unit). Ngừng hiệu lực thay vì xóa; thay đổi qua đề nghị–duyệt (D-077, lát sau).';

-- ---------------------------------------------------------------- meter_reading (FR-MTR-01…08)
CREATE TABLE meter_reading (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  meter_id bigint NOT NULL REFERENCES meter (id),
  period_id bigint NOT NULL REFERENCES billing_period (id),
  building_id bigint NOT NULL REFERENCES building (id),
  unit_id bigint REFERENCES unit (id),
  value_m3_x1000 bigint CHECK (value_m3_x1000 >= 0),
  prev_reading_id bigint REFERENCES meter_reading (id),
  consumption_m3_x1000 bigint CHECK (consumption_m3_x1000 >= 0),
  photo_file_id bigint REFERENCES file_object (id),
  reading_kind varchar(12) NOT NULL DEFAULT 'period_close' CHECK (reading_kind IN ('period_close', 'mid_period')),
  measured_on date NOT NULL,
  source reading_source NOT NULL,
  data_origin data_origin NOT NULL DEFAULT 'synthetic',
  status reading_status NOT NULL DEFAULT 'recorded',
  recorded_by bigint NOT NULL REFERENCES user_account (id),
  verified_by bigint REFERENCES user_account (id),
  verified_at timestamptz,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  is_backfill boolean NOT NULL DEFAULT false,
  -- FR-MTR-06: a missing reading has no value and no consumption (never an implicit 0).
  CONSTRAINT meter_reading_missing_check CHECK (
    (status = 'missing') = (value_m3_x1000 IS NULL)
    AND (status <> 'missing' OR consumption_m3_x1000 IS NULL)
  ),
  -- FR-MTR-01, BR-202: a photo is mandatory for manual and OCR readings.
  CONSTRAINT meter_reading_photo_check CHECK (
    status = 'missing' OR source IN ('simulated', 'device') OR photo_file_id IS NOT NULL
  ),
  CONSTRAINT meter_reading_verified_check CHECK (
    (verified_by IS NULL) = (verified_at IS NULL)
  ),
  CONSTRAINT meter_reading_meter_measured_key UNIQUE (meter_id, measured_on)
);
CREATE UNIQUE INDEX meter_reading_close_uq ON meter_reading (meter_id, period_id)
  WHERE reading_kind = 'period_close';
CREATE UNIQUE INDEX meter_reading_photo_uq ON meter_reading (photo_file_id) WHERE photo_file_id IS NOT NULL;
CREATE INDEX meter_reading_building_period_idx ON meter_reading (building_id, period_id, status);
COMMENT ON TABLE meter_reading IS 'FR-MTR-01…08. Sau khóa kỳ: UPDATE bị trigger chặn; sửa qua đính chính chỉ-thêm (S08-4, FR-MTR-07).';

-- Immutable except verification and the lock (FR-MTR-07): status recorded -> verified -> locked.
CREATE FUNCTION sa_meter_reading_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM billing_period WHERE id = NEW.period_id AND reading_locked_at IS NOT NULL) THEN
      RAISE EXCEPTION 'meter_reading: kỳ % đã khóa chỉ số', NEW.period_id USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'locked' THEN
    RAISE EXCEPTION 'meter_reading %: bản ghi đã khóa, không sửa (FR-MTR-07)', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.id <> OLD.id OR NEW.meter_id <> OLD.meter_id OR NEW.period_id <> OLD.period_id
     OR NEW.building_id <> OLD.building_id OR NEW.unit_id IS DISTINCT FROM OLD.unit_id
     OR NEW.value_m3_x1000 IS DISTINCT FROM OLD.value_m3_x1000
     OR NEW.prev_reading_id IS DISTINCT FROM OLD.prev_reading_id
     OR NEW.consumption_m3_x1000 IS DISTINCT FROM OLD.consumption_m3_x1000
     OR NEW.photo_file_id IS DISTINCT FROM OLD.photo_file_id
     OR NEW.reading_kind <> OLD.reading_kind OR NEW.measured_on <> OLD.measured_on
     OR NEW.source <> OLD.source OR NEW.data_origin <> OLD.data_origin
     OR NEW.recorded_by <> OLD.recorded_by OR NEW.recorded_at <> OLD.recorded_at
     OR NEW.is_backfill <> OLD.is_backfill THEN
    RAISE EXCEPTION 'meter_reading %: chỉ trạng thái và thông tin kiểm được đổi', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.status NOT IN ('verified', 'locked') OR OLD.status NOT IN ('recorded', 'verified') THEN
    RAISE EXCEPTION 'meter_reading %: chuyển trạng thái % -> % không hợp lệ', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION sa_meter_reading_guard() FROM PUBLIC;
CREATE TRIGGER sa_meter_reading_guard BEFORE INSERT OR UPDATE ON meter_reading
  FOR EACH ROW EXECUTE FUNCTION sa_meter_reading_guard();
CREATE TRIGGER sa_meter_reading_no_delete BEFORE DELETE OR TRUNCATE ON meter_reading
  FOR EACH STATEMENT EXECUTE FUNCTION sa_forbid_mutation();

-- ---------------------------------------------------------------- meter_replacement (FR-MTR-03)
CREATE TABLE meter_replacement (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  meter_id bigint NOT NULL REFERENCES meter (id),
  period_id bigint NOT NULL REFERENCES billing_period (id),
  old_final_value_x1000 bigint NOT NULL CHECK (old_final_value_x1000 >= 0),
  new_initial_value_x1000 bigint NOT NULL CHECK (new_initial_value_x1000 >= 0),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  requested_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meter_replacement_meter_period_idx ON meter_replacement (meter_id, period_id);
COMMENT ON TABLE meter_replacement IS '[APPEND-ONLY] FR-MTR-03; duyệt qua approval_request (subject_type=meter_replacement).';
SELECT sa_make_append_only('meter_replacement');

-- ---------------------------------------------------------------- privileges (data-model §7)
GRANT SELECT ON meter TO sa_app;
-- SELECT ... FOR UPDATE (one writer per meter) needs an UPDATE privilege; deactivation is the only edit (D-077).
GRANT UPDATE (active, ended_on) ON meter TO sa_app;
GRANT SELECT, INSERT ON meter_reading, meter_replacement TO sa_app;
GRANT UPDATE (status, verified_by, verified_at) ON meter_reading TO sa_app;
GRANT SELECT, INSERT ON billing_period TO sa_app;
GRANT UPDATE (readings_lock_requested_by, reading_locked_at, locked_by) ON billing_period TO sa_app;
