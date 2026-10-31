-- Up Migration
-- Stored files (T08-L0A-9, FR-MTR-01, FR-TKT-01, NFR-04, security-design §10). Columns, defaults and
-- the unique storage_key follow the DBML (Table file_object). Added on top of it (PROPOSAL, no new
-- column): foreign keys to building/user_account (Ref in the DBML for uploaded_by) and CHECKs on
-- sha256 and size. There is NO "attached" column (AF-014): whether a file is already used is decided
-- by the consuming modules (see apps/api/src/files, FileAttachPort).

CREATE TYPE data_origin AS ENUM ('real', 'synthetic', 'simulated');

CREATE TABLE file_object (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint REFERENCES building (id),
  storage_key varchar(300) NOT NULL UNIQUE,
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  mime_type varchar(100) NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  purpose varchar(40) NOT NULL,
  data_origin data_origin NOT NULL DEFAULT 'synthetic',
  uploaded_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  retention_until date,
  deleted_at timestamptz
);
COMMENT ON TABLE file_object IS 'FR-MTR-01, FR-TKT-01, NFR-04: siêu dữ liệu tệp; nội dung nằm ở volume theo storage_key. Ảnh có thể chứa PII (PII:image): không gửi ra ngoài (D-022, FR-AI-04).';
COMMENT ON COLUMN file_object.storage_key IS 'Khóa nội bộ ngẫu nhiên trong volume; không chứa tên tệp gốc hay tên người';
COMMENT ON COLUMN file_object.deleted_at IS 'Xóa mềm bởi job retention; tệp thật bị xóa khỏi volume';
CREATE INDEX file_object_uploaded_by_idx ON file_object (uploaded_by, created_at);

-- sa_app inserts and reads. UPDATE is limited to deleted_at (soft delete by the retention job,
-- FR-AUD-06); it is also what SELECT ... FOR UPDATE needs, which FileAttachPort.claim uses to
-- serialise two claims of one file (NT-B7). No DELETE (data-model §7), no change to any other column.
GRANT SELECT, INSERT ON file_object TO sa_app;
GRANT UPDATE (deleted_at) ON file_object TO sa_app;
