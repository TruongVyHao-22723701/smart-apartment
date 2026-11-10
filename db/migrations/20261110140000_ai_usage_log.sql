-- Up Migration
-- T08-S16-1: AI usage log (FR-AI-06, FR-AI-02; ADR-P15 #11, NFR-11). Follows DBML v6 `ai_usage_log`.
-- Added on top of it (PROPOSAL): value CHECKs, FK requested_by -> user_account, non-negative counters.
-- Metadata only: no prompt, no answer, no payload, no PII is ever stored here.
CREATE TABLE ai_usage_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  feature varchar(20) NOT NULL,
  branch varchar(20) NOT NULL,
  model_name varchar(100),
  model_version varchar(50),
  status varchar(30) NOT NULL,
  latency_ms integer,
  tokens_in integer,
  tokens_out integer,
  cost_micro_vnd bigint,
  requested_by bigint REFERENCES user_account (id),
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_usage_log_feature_check CHECK (feature IN ('a1', 'a2', 'a3', 'ocr')),
  CONSTRAINT ai_usage_log_branch_check CHECK (branch IN ('local', 'external', 'ml_worker')),
  CONSTRAINT ai_usage_log_status_check CHECK (status IN (
    'ok', 'error', 'timeout', 'blocked_by_guard', 'refused_kill_switch', 'below_threshold'
  )),
  CONSTRAINT ai_usage_log_counters_check CHECK (
    coalesce(latency_ms, 0) >= 0 AND coalesce(tokens_in, 0) >= 0
    AND coalesce(tokens_out, 0) >= 0 AND coalesce(cost_micro_vnd, 0) >= 0
  )
);
COMMENT ON TABLE ai_usage_log IS '[APPEND-ONLY] Siêu dữ liệu mỗi lần chạy/từ chối AI qua Gateway (ADR-P15 #11, NFR-11). Không lưu nội dung yêu cầu hay câu trả lời.';
CREATE INDEX ai_usage_log_feature_at_idx ON ai_usage_log (feature, at);
SELECT sa_make_append_only('ai_usage_log');

-- No UPDATE and no DELETE for sa_app (data-model §7).
GRANT SELECT, INSERT ON ai_usage_log TO sa_app;
