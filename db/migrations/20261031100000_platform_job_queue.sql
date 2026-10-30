-- Up Migration
-- Background job queue in PostgreSQL (ADR-P07, sequence-detailed §3, PoC-2 of T08-L0A-4). pg-boss was
-- evaluated and not adopted, so the DBML table job_queue is built as designed: claim with
-- FOR UPDATE SKIP LOCKED, lease in locked_by/locked_until, enqueue in the business transaction.
-- Columns follow DBML Table job_queue (rev.3 PROPOSAL columns included).

CREATE TYPE job_status AS ENUM ('queued', 'running', 'done', 'failed', 'dead');

CREATE TABLE job_queue (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind varchar(50) NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  parent_job_id bigint REFERENCES job_queue (id),
  dedupe_key varchar(150) UNIQUE,
  run_at timestamptz NOT NULL DEFAULT now(),
  status job_status NOT NULL DEFAULT 'queued',
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts smallint NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  locked_by varchar(60),
  locked_until timestamptz,
  last_error varchar(500),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  -- A running job always carries its lease; a finished or waiting job never does.
  CHECK (
    (status = 'running' AND locked_by IS NOT NULL AND locked_until IS NOT NULL)
    OR (status <> 'running' AND locked_by IS NULL AND locked_until IS NULL)
  ),
  CHECK ((status IN ('done', 'failed', 'dead')) = (finished_at IS NOT NULL))
);
COMMENT ON TABLE job_queue IS 'ADR-P07: hàng đợi PostgreSQL; claim bằng FOR UPDATE SKIP LOCKED, enqueue cùng giao dịch nghiệp vụ. Payload chỉ chứa id (không PII).';
COMMENT ON COLUMN job_queue.dedupe_key IS 'Chặn việc trùng, kể cả sau khi job done; không xóa dòng done trước hạn khử trùng (SEQ-F5)';
COMMENT ON COLUMN job_queue.locked_by IS 'Duy nhất theo lần claim (<worker>:<uuid>); hoàn tất phải khớp để bị từ chối khi trễ (fencing)';
COMMENT ON COLUMN job_queue.status IS 'failed = lỗi nghiệp vụ, không thử lại; dead = hết max_attempts do lỗi kỹ thuật hoặc lease hết hạn (SEQ-F4)';

CREATE INDEX job_queue_claim_idx ON job_queue (status, run_at);
-- Reaper scan (SEQ-F3): only running jobs hold a lease.
CREATE INDEX ix_job_reaper ON job_queue (locked_until) WHERE status = 'running';
CREATE INDEX job_queue_parent_idx ON job_queue (parent_job_id, status);

-- No DELETE yet: done rows keep deduplicating until the retention job exists (data-model §7 allows
-- housekeeping deletes later, with its own migration).
GRANT SELECT, INSERT, UPDATE ON job_queue TO sa_app;
