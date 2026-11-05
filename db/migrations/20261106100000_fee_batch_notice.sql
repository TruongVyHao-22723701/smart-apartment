-- Up Migration
-- T08-S06-3: FEE batch and notices (FR-FEE-05…08, FR-FEE-11, D-075, INV-6). Columns follow
-- docs/design/dbml/smart-apartment.dbml (Table fee_batch, fee_notice, fee_notice_line). Added on top (PROPOSAL):
--  * fee_batch.status also takes 'approved' (approved by the BQL head and, when on, the BQT, not yet issued): the
--    shared notice_status has no such state; fee_notice never takes it.
--  * fee_batch.reviewed_by/reviewed_at, approved_by/approved_at (the "review" step and the final approval),
--    fee_batch.draft_job_id (parent job of the last draft run: one run at a time), UNIQUE (period_id, building_id)
--    (one batch row per period x building; `version` is bumped in place when content changes).
--  * foreign keys, CHECKs, INV-6 triggers and the FK receivable.notice_line_id -> fee_notice_line.

-- ---------------------------------------------------------------- fee_batch
CREATE TABLE fee_batch (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  period_id bigint NOT NULL REFERENCES billing_period (id),
  building_id bigint NOT NULL REFERENCES building (id),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  status text NOT NULL DEFAULT 'draft'
    CONSTRAINT fee_batch_status_check CHECK (
      status IN ('draft', 'pending_review', 'pending_bqt', 'approved', 'issued', 'cancelled')),
  content_hash char(64),
  submitted_by bigint REFERENCES user_account (id),
  submitted_at timestamptz,
  reviewed_by bigint REFERENCES user_account (id),
  reviewed_at timestamptz,
  approved_by bigint REFERENCES user_account (id),
  approved_at timestamptz,
  issued_at timestamptz,
  issue_state text NOT NULL DEFAULT 'not_started'
    CONSTRAINT fee_batch_issue_state_check CHECK (
      issue_state IN ('not_started', 'issuing', 'issued', 'partially_failed')),
  issue_job_id bigint REFERENCES job_queue (id),
  draft_job_id bigint REFERENCES job_queue (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fee_batch_period_building_version_key UNIQUE (period_id, building_id, version),
  CONSTRAINT fee_batch_period_building_key UNIQUE (period_id, building_id),
  CONSTRAINT fee_batch_hash_check CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT fee_batch_submitted_check CHECK (
    status = 'draft' OR (content_hash IS NOT NULL AND submitted_by IS NOT NULL AND submitted_at IS NOT NULL))
);
CREATE INDEX fee_batch_building_period_idx ON fee_batch (building_id, period_id);
COMMENT ON TABLE fee_batch IS 'Lô duyệt kỳ × tòa (FR-FEE-07, D-075). status = trạng thái duyệt; issue_state = trạng thái phát hành (SEQ-F2). Duyệt qua approval_request (subject_type=fee_batch, round).';

-- ---------------------------------------------------------------- fee_notice
CREATE TABLE fee_notice (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  period_id bigint NOT NULL REFERENCES billing_period (id),
  batch_id bigint REFERENCES fee_batch (id),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  replaces_notice_id bigint REFERENCES fee_notice (id),
  status text NOT NULL DEFAULT 'draft'
    CONSTRAINT fee_notice_status_check CHECK (
      status IN ('draft', 'pending_review', 'pending_bqt', 'issued', 'replaced', 'cancelled')),
  missing_reading boolean NOT NULL DEFAULT false,
  total_vnd bigint NOT NULL DEFAULT 0 CHECK (total_vnd >= 0),
  due_date date,
  issued_at timestamptz,
  issued_by bigint REFERENCES user_account (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fee_notice_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id)
);
-- One live notice per unit and period (replacement drafts are made only once the old one is replaced or cancelled).
-- An issued (or later replaced) notice carries who/when and the due date; the guards key on issued_at, so a
-- notice cancelled after issue stays frozen too.
ALTER TABLE fee_notice ADD CONSTRAINT fee_notice_issued_check CHECK (
  status NOT IN ('issued', 'replaced') OR (issued_at IS NOT NULL AND issued_by IS NOT NULL AND due_date IS NOT NULL));
CREATE UNIQUE INDEX fee_notice_unit_period_key ON fee_notice (unit_id, period_id)
  WHERE status IN ('draft', 'pending_review', 'pending_bqt', 'issued');
CREATE INDEX fee_notice_building_period_status_idx ON fee_notice (building_id, period_id, status);
CREATE INDEX fee_notice_batch_idx ON fee_notice (batch_id, unit_id);
COMMENT ON TABLE fee_notice IS 'FR-FEE-06…08, FR-FEE-11 (nhãn "không phải hóa đơn thuế" là hằng giao diện). Sau issued: trigger chặn sửa nội dung và xóa dòng (INV-6).';

-- ---------------------------------------------------------------- fee_notice_line
CREATE TABLE fee_notice_line (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  notice_id bigint NOT NULL REFERENCES fee_notice (id),
  fee_type_id bigint NOT NULL REFERENCES fee_type (id),
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0),
  basis jsonb NOT NULL,
  manual_reason text,
  adjust_origin_period_id bigint REFERENCES billing_period (id),
  -- No FK yet: meter_reading_correction does not exist (its slice adds the FK).
  source_correction_id bigint,
  consumption_from date,
  consumption_to date,
  tariff_change_request_id bigint REFERENCES config_change_request (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  CONSTRAINT fee_notice_line_manual_reason_check CHECK (manual_reason IS NULL OR length(btrim(manual_reason)) > 0)
);
CREATE INDEX fee_notice_line_notice_idx ON fee_notice_line (notice_id);
-- No double difference line for one correction (D-068).
CREATE UNIQUE INDEX fee_notice_line_correction_key
  ON fee_notice_line (source_correction_id, adjust_origin_period_id, fee_type_id)
  WHERE source_correction_id IS NOT NULL;
COMMENT ON TABLE fee_notice_line IS 'Mỗi khoản một dòng, không gộp nước vào phí quản lý (FR-FEE-06). Sửa được khi notice.status=draft.';

-- A receivable is made from exactly one notice line (the FK that S06-1 left open).
ALTER TABLE receivable
  ADD CONSTRAINT receivable_notice_line_fkey FOREIGN KEY (notice_line_id) REFERENCES fee_notice_line (id);

-- ---------------------------------------------------------------- INV-6: an issued notice is not edited
-- After issue only the status may move (issued -> replaced, FR-PAY-12, or cancelled); nothing else changes, no
-- line is added, changed or removed, the notice is not deleted (FR-FEE-08, D-069). Replacement is a new notice.
CREATE FUNCTION fee_notice_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.issued_at IS NOT NULL THEN
      RAISE EXCEPTION 'thông báo % đã phát hành, không được xóa', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.issued_at IS NOT NULL THEN
    IF OLD.status = 'replaced' AND NEW.status <> 'replaced' THEN
      RAISE EXCEPTION 'thông báo % đã được thay thế', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status NOT IN ('issued', 'replaced', 'cancelled')
       OR (NEW.unit_id, NEW.building_id, NEW.period_id, NEW.batch_id, NEW.version, NEW.replaces_notice_id,
           NEW.missing_reading, NEW.total_vnd, NEW.due_date, NEW.issued_at, NEW.issued_by, NEW.created_by,
           NEW.created_at)
          IS DISTINCT FROM
          (OLD.unit_id, OLD.building_id, OLD.period_id, OLD.batch_id, OLD.version, OLD.replaces_notice_id,
           OLD.missing_reading, OLD.total_vnd, OLD.due_date, OLD.issued_at, OLD.issued_by, OLD.created_by,
           OLD.created_at) THEN
      RAISE EXCEPTION 'thông báo % đã phát hành, nội dung không được sửa (INV-6)', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fee_notice_guard BEFORE UPDATE OR DELETE ON fee_notice
  FOR EACH ROW EXECUTE FUNCTION fee_notice_guard();

CREATE FUNCTION fee_notice_line_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent_issued timestamptz;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT issued_at INTO parent_issued FROM fee_notice WHERE id = OLD.notice_id;
    IF parent_issued IS NOT NULL THEN
      RAISE EXCEPTION 'thông báo % đã phát hành, dòng % không được sửa hoặc xóa (INV-6)', OLD.notice_id, OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT issued_at INTO parent_issued FROM fee_notice WHERE id = NEW.notice_id;
    IF parent_issued IS NOT NULL THEN
      RAISE EXCEPTION 'thông báo % đã phát hành, không thêm dòng (INV-6)', NEW.notice_id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER fee_notice_line_guard BEFORE INSERT OR UPDATE OR DELETE ON fee_notice_line
  FOR EACH ROW EXECUTE FUNCTION fee_notice_line_guard();

GRANT SELECT, INSERT, UPDATE ON fee_batch, fee_notice TO sa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON fee_notice_line TO sa_app;
