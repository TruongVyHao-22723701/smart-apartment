-- Up Migration
-- Append-only audit trail (FR-AUD-01/02, ADR-P03/P10), written in the same transaction as the
-- business change. Columns follow DBML Table audit_log. actor_user_id gets its foreign key when
-- user_account exists (T08-L0A-5).

CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id bigint,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  action varchar(60) NOT NULL,
  object_type varchar(40) NOT NULL,
  object_id bigint,
  building_id bigint REFERENCES building (id),
  before_data jsonb,
  after_data jsonb,
  reason text,
  corrects_audit_id bigint REFERENCES audit_log (id),
  correlation_id varchar(40)
);
COMMENT ON TABLE audit_log IS '[APPEND-ONLY] FR-AUD-01/02. PII ghi {"changed":true}, không ghi giá trị.';
COMMENT ON COLUMN audit_log.actor_user_id IS 'null = hệ thống (job)';
COMMENT ON COLUMN audit_log.corrects_audit_id IS 'bản ghi đính chính (FR-AUD-07)';

CREATE INDEX audit_log_object_idx ON audit_log (object_type, object_id);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_user_id, occurred_at);
CREATE INDEX audit_log_building_idx ON audit_log (building_id, occurred_at);
CREATE INDEX audit_log_action_idx ON audit_log (action, occurred_at);

GRANT SELECT, INSERT ON audit_log TO sa_app;
SELECT sa_make_append_only('audit_log');
