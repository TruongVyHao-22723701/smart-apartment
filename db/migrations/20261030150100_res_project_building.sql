-- Up Migration
-- Scope anchors needed before any business table (DN-2, plan §2.3): role scope (AUTH, L1) and
-- every building-scoped table reference them. The RES module owns these tables from S01.
-- Columns follow docs/design/dbml/smart-apartment.dbml (Table project, Table building).

CREATE TABLE project (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(200) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE project IS 'FR-RES-01. Một dự án = một BQL.';

CREATE TABLE building (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES project (id),
  code varchar(20) NOT NULL,
  name varchar(200) NOT NULL,
  CONSTRAINT building_project_code_key UNIQUE (project_id, code)
);
COMMENT ON TABLE building IS 'FR-RES-01. building_id là cột phạm vi tòa ở mọi bảng có phạm vi.';

-- No DELETE for sa_app on business tables (data-model §7).
GRANT SELECT, INSERT, UPDATE ON project, building TO sa_app;
