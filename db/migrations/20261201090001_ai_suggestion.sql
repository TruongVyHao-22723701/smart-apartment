-- Up Migration
-- T08-S16-2: A1 suggestions and the person's decision (FR-AI-01, FR-AI-03, FR-AI-05, FR-AI-06, BR-751, BR-753,
-- BR-756). Follows DBML `ai_suggestion`. Added on top of it (PROPOSAL, additive): `urgent_hint` (FR-AI-03 warning
-- kept with the row), value CHECKs, FK decided_by -> user_account, one row per (ticket, engine), decide-once
-- trigger. The table holds ids, labels and numbers only: no ticket text, no PII.
CREATE TABLE ai_suggestion (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id bigint NOT NULL REFERENCES ticket (id),
  engine varchar(20) NOT NULL,
  model_name varchar(100) NOT NULL,
  model_version varchar(50) NOT NULL,
  suggested_category varchar(40),
  suggested_priority varchar(20),
  confidence numeric(5, 4),
  shown boolean NOT NULL DEFAULT true,
  urgent_hint boolean NOT NULL DEFAULT false,
  human_category varchar(40),
  human_priority varchar(20),
  decided_by bigint REFERENCES user_account (id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_suggestion_engine_check CHECK (engine IN ('baseline_rules', 'ml_local', 'external_llm')),
  -- BR-753: AI never proposes `urgent`; an emergency is raised by people (the warning is `urgent_hint`).
  CONSTRAINT ai_suggestion_priority_check CHECK (suggested_priority IS NULL OR suggested_priority IN ('high', 'normal')),
  CONSTRAINT ai_suggestion_human_priority_check CHECK (human_priority IS NULL OR human_priority IN ('urgent', 'high', 'normal')),
  CONSTRAINT ai_suggestion_confidence_check CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  CONSTRAINT ai_suggestion_decision_check CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
  -- One row per ticket and engine: a repeated GET reads it instead of running the model again.
  CONSTRAINT ai_suggestion_one_per_engine UNIQUE (ticket_id, engine)
);
COMMENT ON TABLE ai_suggestion IS 'FR-AI-01..06. Gợi ý A1 chỉ gợi ý: ticket chỉ đổi khi người xác nhận (PATCH /tickets/{id}). Không chứa nội dung ticket.';
COMMENT ON COLUMN ai_suggestion.shown IS 'false khi độ tin cậy dưới ngưỡng cấu hình (FR-AI-05): có dòng để đánh giá, không hiển thị gợi ý.';
COMMENT ON COLUMN ai_suggestion.urgent_hint IS 'FR-AI-03: có dấu hiệu khẩn trong ticket thường (cảnh báo, không đổi ưu tiên).';
CREATE INDEX ai_suggestion_created_at_idx ON ai_suggestion (created_at);

-- A decision is final: once `decided_at` is set no decision column may change (FR-AI-06, evaluation pairs stay stable).
CREATE FUNCTION sa_ai_suggestion_decide_once() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.decided_at IS NOT NULL THEN
    RAISE EXCEPTION 'ai_suggestion % already decided', OLD.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER sa_ai_suggestion_decide_once BEFORE UPDATE ON ai_suggestion
  FOR EACH ROW EXECUTE FUNCTION sa_ai_suggestion_decide_once();

-- No DELETE; UPDATE only on the decision columns (data-model §7).
GRANT SELECT, INSERT ON ai_suggestion TO sa_app;
GRANT UPDATE (human_category, human_priority, decided_by, decided_at) ON ai_suggestion TO sa_app;

-- Confidence threshold (FR-AI-05, BR-756, FR-AI-15 style): a technical parameter; code falls back to a placeholder.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('ai.a1.confidence_threshold', 'technical', false, false, 'project');
