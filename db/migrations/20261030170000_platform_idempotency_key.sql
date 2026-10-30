-- Up Migration
-- Technical replay store (api-contract §5, data-model §5.5, AF-023). Columns follow DBML Table
-- idempotency_key. user_id gets its foreign key when user_account exists (T08-L0A-5).

CREATE TABLE idempotency_key (
  key varchar(80) PRIMARY KEY,
  user_id bigint NOT NULL,
  endpoint varchar(100) NOT NULL,
  request_hash char(64) NOT NULL,
  response_status smallint,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
COMMENT ON TABLE idempotency_key IS 'Replay chỉ khi cùng user_id + endpoint chuẩn hóa + request_hash (AF-023); kiểm ở IdempotencyService.';

CREATE INDEX idempotency_key_expires_idx ON idempotency_key (expires_at);

-- Housekeeping may delete expired keys (data-model §7).
GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_key TO sa_app;
