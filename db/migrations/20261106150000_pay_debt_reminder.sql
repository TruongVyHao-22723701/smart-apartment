-- Up Migration
-- T08-S07-3: scheduled debt reminders (FR-PAY-09, BR-408, BR-737). One configuration key and a log that makes a
-- reminder once-only per unit, oldest overdue due date and stage. Nothing here cuts a service (C06).

-- Days after the due date of the oldest overdue receivable at which a reminder goes out, for example '1,7,14'.
-- Default when no value is in force: '1,7,14' (PROPOSAL, written in the PR; the user may change it by CFG).
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('pay.reminder_days', 'deadline', true, false, 'project');

-- ---------------------------------------------------------------- debt_reminder (append-only)
CREATE TABLE debt_reminder (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL REFERENCES unit (id),
  building_id bigint NOT NULL REFERENCES building (id),
  -- The due date of the oldest receivable that was overdue when the reminder went out, and the stage reached.
  anchor_due_date date NOT NULL,
  stage_days integer NOT NULL CHECK (stage_days >= 0),
  overdue_vnd bigint NOT NULL CHECK (overdue_vnd > 0),
  outstanding_vnd bigint NOT NULL CHECK (outstanding_vnd >= overdue_vnd),
  announcement_id bigint,
  sent_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT debt_reminder_once_key UNIQUE (unit_id, anchor_due_date, stage_days)
);
CREATE INDEX debt_reminder_building_idx ON debt_reminder (building_id, sent_on DESC);
COMMENT ON TABLE debt_reminder IS '[APPEND-ONLY] FR-PAY-09: nhắc nợ đã gửi; duy nhất theo (căn, hạn của khoản quá hạn cũ nhất, mốc ngày). Không tự cắt dịch vụ.';

SELECT sa_make_append_only('debt_reminder');
GRANT SELECT, INSERT ON debt_reminder TO sa_app;
