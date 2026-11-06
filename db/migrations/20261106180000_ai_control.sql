-- Up Migration
-- T08-L0B-6: AI control state (FR-AI-02, FR-AI-16; ADR-P06, ADR-P15; D-050). Follows DBML v6 `ai_control_event`.
-- Added on top of it (PROPOSAL): FK changed_by -> user_account, non-empty `reason`, key whitelist CHECK.
CREATE TABLE ai_control_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  control_key varchar(40) NOT NULL,
  new_value varchar(100) NOT NULL,
  old_value varchar(100),
  changed_by bigint NOT NULL REFERENCES user_account (id),
  reason text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_control_event_key_check CHECK (control_key IN (
    'kill_switch', 'local_ai', 'external_llm', 'feature_a1', 'feature_a2', 'feature_a3', 'feature_ocr',
    'provider', 'monthly_budget'
  )),
  CONSTRAINT ai_control_event_reason_check CHECK (length(btrim(reason)) > 0)
);
COMMENT ON TABLE ai_control_event IS '[APPEND-ONLY] FR-AI-16, D-050. Trạng thái hiện tại = dòng mới nhất mỗi control_key (v_ai_control_state); mặc định khi chưa có dòng: kill_switch=off, local_ai=on, external_llm=off (L0). provider/monthly_budget chỉ là chỗ chừa (chưa duyệt).';
COMMENT ON COLUMN ai_control_event.reason IS 'Bắt buộc ở cả hai chiều (security-design §11.1). Không chứa PII.';
CREATE INDEX ai_control_event_key_at_idx ON ai_control_event (control_key, at);
SELECT sa_make_append_only('ai_control_event');

-- Latest row per key; keys with no row are absent (the application applies the L0 defaults).
CREATE VIEW v_ai_control_state AS
SELECT DISTINCT ON (control_key)
       control_key, new_value AS value, old_value, changed_by, reason, at, id AS event_id
  FROM ai_control_event
 ORDER BY control_key, at DESC, id DESC;

-- No UPDATE and no DELETE for sa_app (data-model §7).
GRANT SELECT, INSERT ON ai_control_event TO sa_app;
GRANT SELECT ON v_ai_control_state TO sa_app;
