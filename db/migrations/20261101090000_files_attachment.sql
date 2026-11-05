-- Up Migration
-- T08-S04-1 (FR-NTF-07): table attachment (nhóm FILES). Columns follow the DBML (Table attachment).
-- Added on top of it (PROPOSAL, no new column): the foreign key to file_object and a UNIQUE index on
-- file_id, so one file belongs to exactly one owner (AF-014). owner_type/owner_id are polymorphic
-- (no foreign key to the owner); the owning module checks the owner in its own service.

CREATE TABLE attachment (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_type varchar(40) NOT NULL,
  owner_id bigint NOT NULL,
  file_id bigint NOT NULL UNIQUE REFERENCES file_object (id),
  role varchar(30)
);
COMMENT ON TABLE attachment IS 'FR-NTF-07, FR-TKT-01: liên kết đa hình tới tệp; không FK tới chủ, chủ kiểm ở service. Chỉ thêm, không sửa/xóa.';
CREATE INDEX attachment_owner_idx ON attachment (owner_type, owner_id);

GRANT SELECT, INSERT ON attachment TO sa_app;
