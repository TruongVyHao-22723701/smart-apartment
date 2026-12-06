-- Flagship (incident coordination center, docs/plan/flagship-ai-0612.md): ADD-ONLY tables, no change to existing data.
--  * ai_incident_cluster: one incident that several resident reports belong to (e.g. "no water in block A").
--    Not the EMG `incident` (ticket.incident_id): this is a grouping of ordinary tickets made by the local pair
--    classifier (D-171) or by staff, always editable by staff.
--  * ai_incident_cluster_member: a ticket belongs to at most one cluster.
--  * ai_incident_cluster_notice: once-only marker so residents in a cluster are told once per stage (no spam).
--  * ai_triage_retrain_run: audit of "learn from corrections" runs with the before/after numbers shown to staff.
-- No resident text is stored here: titles are templated from category + building, similarity is a number.
CREATE TABLE ai_incident_cluster (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  category varchar(40) NOT NULL,
  title varchar(200) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'open',
  origin varchar(10) NOT NULL DEFAULT 'ai',
  headline_ticket_id bigint REFERENCES ticket (id),
  opened_at timestamptz NOT NULL,
  resolved_at timestamptz,
  created_by bigint REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_incident_cluster_status_check CHECK (status IN ('open', 'resolved', 'dismissed')),
  CONSTRAINT ai_incident_cluster_origin_check CHECK (origin IN ('ai', 'staff')),
  CONSTRAINT ai_incident_cluster_cat_check CHECK (category IN
    ('electric', 'water', 'elevator', 'security', 'cleaning', 'noise', 'parking', 'facility', 'other'))
);
COMMENT ON TABLE ai_incident_cluster IS 'Trung tâm điều phối: một sự cố gộp nhiều phản ánh cùng tòa. Khác incident khẩn cấp (EMG).';
CREATE INDEX ai_incident_cluster_open_idx ON ai_incident_cluster (building_id, status);

CREATE TABLE ai_incident_cluster_member (
  cluster_id bigint NOT NULL REFERENCES ai_incident_cluster (id),
  ticket_id bigint NOT NULL UNIQUE REFERENCES ticket (id),
  similarity numeric(5, 4),
  added_by varchar(10) NOT NULL DEFAULT 'ai',
  added_at timestamptz NOT NULL DEFAULT now(),
  -- Staff took the ticket out of the cluster: kept as a row so the next run does not put it back.
  detached_by bigint REFERENCES user_account (id),
  detached_at timestamptz,
  PRIMARY KEY (cluster_id, ticket_id),
  CONSTRAINT ai_incident_cluster_member_by_check CHECK (added_by IN ('ai', 'staff')),
  CONSTRAINT ai_incident_cluster_member_sim_check CHECK (similarity IS NULL OR (similarity >= 0 AND similarity <= 1))
);
COMMENT ON TABLE ai_incident_cluster_member IS 'Mỗi phản ánh thuộc tối đa một cụm (UNIQUE ticket_id); tách thủ công = ghi detached_by/detached_at (không xóa, để lần chạy sau không gộp lại).';

CREATE TABLE ai_incident_cluster_notice (
  cluster_id bigint NOT NULL REFERENCES ai_incident_cluster (id),
  stage varchar(30) NOT NULL,
  recipients integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cluster_id, stage)
);
COMMENT ON TABLE ai_incident_cluster_notice IS 'Đánh dấu đã báo cư dân trong cụm ở giai đoạn này (một lần, không spam).';

CREATE TABLE ai_triage_retrain_run (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_by bigint NOT NULL REFERENCES user_account (id),
  run_at timestamptz NOT NULL,
  examples integer NOT NULL,
  accuracy_before numeric(5, 4),
  accuracy_after numeric(5, 4),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
COMMENT ON TABLE ai_triage_retrain_run IS 'Nhật ký "học lại từ lần sửa" của CSKH: số ví dụ, độ chính xác trước/sau (leave-one-out).';

GRANT SELECT, INSERT ON ai_incident_cluster, ai_incident_cluster_member, ai_incident_cluster_notice, ai_triage_retrain_run TO sa_app;
GRANT UPDATE (title, status, headline_ticket_id, resolved_at, category) ON ai_incident_cluster TO sa_app;
GRANT UPDATE (cluster_id, similarity, added_by, added_at, detached_by, detached_at) ON ai_incident_cluster_member TO sa_app;
