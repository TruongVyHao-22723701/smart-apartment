-- Up Migration
-- T08-S01-2: tables person and residency (RES). Columns follow docs/design/dbml/smart-apartment.dbml
-- (Table person, Table residency; Enum residency_type, residency_status). Added on top of the DBML
-- (PROPOSAL, no new column): foreign keys, CHECKs that tie status to its decision fields, and the
-- maker-checker rule in the database (D-072, D-108 Q5: separation is always on for residencies).

CREATE TYPE residency_type AS ENUM ('owner', 'tenant', 'cohabitant');
CREATE TYPE residency_status AS ENUM ('pending', 'active', 'ended', 'rejected');

CREATE TABLE person (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name varchar(200) NOT NULL,
  phone varchar(30),
  email varchar(200),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint REFERENCES user_account (id)
);
COMMENT ON COLUMN person.created_by IS 'Người lập (null cho seed). Dùng giới hạn phạm vi xem của nhân viên theo tòa với người chưa có quan hệ cư trú (D-113, RV-03).';
COMMENT ON TABLE person IS 'BR-103. Tách khỏi tài khoản và quan hệ cư trú. Dữ liệu tổng hợp (D-022). Cấp dự án, không có building_id.';
COMMENT ON COLUMN person.full_name IS 'PII:direct';
COMMENT ON COLUMN person.phone IS 'PII:direct';
COMMENT ON COLUMN person.email IS 'PII:direct';

-- user_account.person_id left open in auth_iam until person exists.
ALTER TABLE user_account
  ADD CONSTRAINT user_account_person_id_fkey FOREIGN KEY (person_id) REFERENCES person (id);

-- A foreign key (unit_id, building_id) needs a unique key on exactly that pair.
ALTER TABLE unit ADD CONSTRAINT unit_id_building_key UNIQUE (id, building_id);

CREATE TABLE residency (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id bigint NOT NULL REFERENCES person (id),
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  type residency_type NOT NULL,
  status residency_status NOT NULL DEFAULT 'pending',
  valid_from date NOT NULL,
  valid_to date,
  co_ownership_note text,
  replaces_residency_id bigint REFERENCES residency (id),
  reject_reason text,
  tenancy_registration_note text,
  retro_end_reason text,
  approved_by bigint REFERENCES user_account (id),
  approved_at timestamptz,
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- building_id is a copy of unit.building_id and the pair is checked, so a wrong building cannot be stored.
  CONSTRAINT residency_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT residency_valid_range_check CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT residency_rejected_reason_check
    CHECK (status <> 'rejected' OR (reject_reason IS NOT NULL AND length(btrim(reject_reason)) > 0)),
  CONSTRAINT residency_active_approved_check CHECK (status <> 'active' OR approved_by IS NOT NULL),
  -- D-072: the maker never approves; no configuration switch for this one (D-108 Q5).
  CONSTRAINT residency_maker_checker_check CHECK (approved_by IS NULL OR approved_by <> created_by),
  -- FR-RES-06 / EX-102, EX-103: two owners overlap in time only with a co-ownership note (btree_gist).
  CONSTRAINT residency_owner_overlap_excl EXCLUDE USING gist (
    unit_id WITH =,
    daterange(valid_from, valid_to, '[]') WITH &&
  ) WHERE (type = 'owner' AND co_ownership_note IS NULL AND status IN ('pending', 'active'))
);
CREATE INDEX residency_unit_status_idx ON residency (unit_id, status, valid_from);
CREATE INDEX residency_person_status_idx ON residency (person_id, status);
CREATE INDEX residency_building_status_idx ON residency (building_id, status);
COMMENT ON TABLE residency IS 'FR-RES-02…06, 09, 10. Không xóa (không có DELETE). Quyền cư dân theo status=active và hôm nay trong [valid_from, valid_to] (FR-AUTH-03).';
COMMENT ON COLUMN residency.valid_to IS 'ngày kết thúc (gồm), null = còn hiệu lực';
COMMENT ON COLUMN residency.building_id IS 'sao chép từ unit để lọc phạm vi; ràng buộc tổng hợp (unit_id, building_id)';

-- No DELETE for sa_app on business tables (data-model §7).
GRANT SELECT, INSERT, UPDATE ON person, residency TO sa_app;
