-- Up Migration
-- T08-S10-1…2: EMG (FR-EMG-01…05): incident, incident_responder (append-only), incident_log (append-only).
-- Follows DBML rev.4 (D-061, D-066, D-077). Added on top of it (PROPOSAL): `closed_by`, `downgraded_by`,
-- `requires_external_clearance` checks, FK from ticket.incident_id, final-state guard trigger.
CREATE TYPE incident_status AS ENUM (
  'open', 'in_progress', 'pending_downgrade', 'recovered', 'closed', 'downgraded'
);

CREATE TABLE incident (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  incident_type varchar(40) NOT NULL,
  location_text varchar(300),
  lead_user_id bigint NOT NULL REFERENCES user_account (id),
  status incident_status NOT NULL DEFAULT 'open',
  ticket_id bigint REFERENCES ticket (id),
  opened_by bigint NOT NULL REFERENCES user_account (id),
  recovery_confirmer_id bigint REFERENCES user_account (id),
  requires_external_clearance boolean NOT NULL DEFAULT false,
  clearance_file_id bigint REFERENCES file_object (id),
  downgrade_requested_by bigint REFERENCES user_account (id),
  downgrade_reason text,
  downgraded_by bigint REFERENCES user_account (id),
  recovery_confirmed_by bigint REFERENCES user_account (id),
  recovery_confirmed_at timestamptz,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_by bigint REFERENCES user_account (id),
  closed_at timestamptz,
  CONSTRAINT incident_closed_check CHECK (
    status <> 'closed' OR (
      recovery_confirmed_by IS NOT NULL
      AND closed_by IS NOT NULL
      AND closed_at IS NOT NULL
      AND closed_by <> recovery_confirmed_by
      AND (NOT requires_external_clearance OR clearance_file_id IS NOT NULL)
    )
  ),
  CONSTRAINT incident_downgraded_check CHECK (
    status <> 'downgraded' OR (
      ticket_id IS NOT NULL
      AND downgraded_by IS NOT NULL
      AND (NOT requires_external_clearance OR clearance_file_id IS NOT NULL)
    )
  ),
  CONSTRAINT incident_confirmer_check CHECK (
    recovery_confirmed_by IS NULL OR recovery_confirmed_by = recovery_confirmer_id
  )
);
COMMENT ON TABLE incident IS 'FR-EMG-01..05. Không tham chiếu AI (SC-111). Hạ mức tạo ticket (ticket_id), giữ hồ sơ gốc.';
COMMENT ON COLUMN incident.lead_user_id IS 'Người phụ trách ngay khi tạo (FR-EMG-01); thuộc nhân viên của tòa.';
COMMENT ON COLUMN incident.recovery_confirmer_id IS 'Người xác nhận phục hồi do Trưởng/phó BQL chỉ định trên từng sự cố (D-061); có thể từ xa.';
COMMENT ON COLUMN incident.requires_external_clearance IS 'Suy ra từ loại sự cố theo khóa incident.external_clearance_types lúc mở (D-077).';
COMMENT ON COLUMN incident.clearance_file_id IS 'Bằng chứng xác nhận an toàn bên ngoài; hệ thống chỉ ghi nhận, không kết luận an toàn (BR-717).';
-- A closed or downgraded file never moves again, even if a later code path is wrong (RV-10).
CREATE FUNCTION incident_final_state_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('closed', 'downgraded') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'incident % is final (%)', OLD.id, OLD.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER incident_final_state_trg BEFORE UPDATE ON incident
  FOR EACH ROW EXECUTE FUNCTION incident_final_state_guard();
CREATE INDEX incident_building_status_idx ON incident (building_id, status, opened_at DESC);
CREATE INDEX incident_lead_idx ON incident (lead_user_id);

CREATE TABLE incident_responder (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  incident_id bigint NOT NULL REFERENCES incident (id),
  user_id bigint NOT NULL REFERENCES user_account (id),
  assigned_by bigint NOT NULL REFERENCES user_account (id),
  assigned_reason text,
  assigned_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE incident_responder IS '[APPEND-ONLY] Người được phân công xử lý sự cố; quyền ghi diễn biến (FR-EMG-02, D-066).';
CREATE UNIQUE INDEX incident_responder_unique_idx ON incident_responder (incident_id, user_id);
SELECT sa_make_append_only('incident_responder');

CREATE TABLE incident_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  incident_id bigint NOT NULL REFERENCES incident (id),
  step_text text NOT NULL,
  evidence_file_id bigint REFERENCES file_object (id),
  actor_id bigint NOT NULL REFERENCES user_account (id),
  actual_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  is_backfill boolean NOT NULL DEFAULT false,
  CONSTRAINT incident_log_backfill_check CHECK (NOT is_backfill OR actual_at <= recorded_at)
);
COMMENT ON TABLE incident_log IS '[APPEND-ONLY] FR-EMG-02/03. step_text là văn bản tự do (có thể PII): không vào audit/log ứng dụng, không gửi AI ngoài (D-022).';
COMMENT ON COLUMN incident_log.actual_at IS 'Thời điểm thực tế (nhập bù khác recorded_at; NFR-13).';
CREATE INDEX incident_log_incident_idx ON incident_log (incident_id, actual_at);
SELECT sa_make_append_only('incident_log');

ALTER TABLE ticket
  ADD CONSTRAINT ticket_incident_fk FOREIGN KEY (incident_id) REFERENCES incident (id);
CREATE INDEX ticket_incident_idx ON ticket (incident_id) WHERE incident_id IS NOT NULL;

-- No DELETE (data-model §7). UPDATE only on the columns a flow changes.
GRANT SELECT, INSERT ON incident, incident_responder, incident_log TO sa_app;
GRANT UPDATE (status, ticket_id, recovery_confirmer_id, clearance_file_id, downgrade_requested_by,
  downgrade_reason, downgraded_by, recovery_confirmed_by, recovery_confirmed_at, closed_by, closed_at)
  ON incident TO sa_app;

-- Configuration (FR-EMG-02, FR-EMG-04, D-077): placeholders until the board answers; code falls back to them.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('incident.external_clearance_types', 'technical', true, false, 'project'),
  ('emergency.contact_phone', 'technical', true, false, 'building');
