-- Up Migration
-- T08-S02-1: effective-dated configuration (CFG, FR-CFG-01, FR-CFG-02, NFR-09, D-062, D-067).
-- Columns, defaults and unique keys follow docs/design/dbml/smart-apartment.dbml (TableGroup config).
-- Added on top of it (PROPOSAL, no new column): foreign keys, CHECKs on value_type/basis_type/tiers, a
-- guard that makes a change request immutable except for its status, and append-only triggers.

CREATE TYPE config_category AS ENUM ('money', 'deadline', 'resident_rights', 'technical', 'unclassified');

-- ---------------------------------------------------------------- fee_type (FR-FEE-01)
CREATE TABLE fee_type (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code varchar(30) NOT NULL UNIQUE,
  name varchar(100) NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  alloc_priority smallint NOT NULL
);
COMMENT ON TABLE fee_type IS 'FR-FEE-01: loại phí. Dữ liệu tham chiếu nạp bởi migration; chỉ cột enabled đổi được.';
COMMENT ON COLUMN fee_type.alloc_priority IS 'thứ tự phân bổ nội bộ kỳ: nước, xe, quản lý, khác (cấu hình, FR-PAY-02); PROPOSAL';
INSERT INTO fee_type (code, name, enabled, alloc_priority) VALUES
  ('water', 'Phí nước', true, 1),
  ('parking', 'Phí gửi xe', true, 2),
  ('management', 'Phí quản lý', true, 3),
  ('electricity_unit', 'Điện căn hộ', false, 4),
  ('manual', 'Khoản thu thủ công', true, 5),
  ('other', 'Khoản khác', true, 6);

-- ---------------------------------------------------------------- config_key (SR-11, OPEN)
CREATE TABLE config_key (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  param_key varchar(80) NOT NULL UNIQUE,
  category config_category NOT NULL DEFAULT 'unclassified',
  requires_approval boolean NOT NULL DEFAULT true,
  basis_required boolean NOT NULL DEFAULT false,
  scope_level varchar(10) NOT NULL DEFAULT 'project' CHECK (scope_level IN ('project', 'building')),
  -- D-067: only a technical key skips approval; an unclassified one is treated as needing it.
  CONSTRAINT config_key_approval_check CHECK (
    requires_approval OR category = 'technical'
  ),
  -- money keys always carry a basis (DBML note).
  CONSTRAINT config_key_basis_check CHECK (category <> 'money' OR basis_required)
);
COMMENT ON TABLE config_key IS 'Danh mục khóa cấu hình (CR-001 D-062, D-067). Danh mục cụ thể là PROPOSAL chờ người dùng chốt (SR-11).';
COMMENT ON COLUMN config_key.scope_level IS 'project | building; ngày chốt chỉ cấp project (D-076 R-3)';

-- Catalogue (PROPOSAL). Later slices add their own keys by their own migrations.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('fee.mgmt.unit_price_vnd_per_m2', 'money', true, true, 'building'),
  ('fee.parking.car', 'money', true, true, 'building'),
  ('fee.parking.motorbike', 'money', true, true, 'building'),
  ('fee.parking.bicycle', 'money', true, true, 'building'),
  ('fee.water.tiers', 'money', true, true, 'project'),
  ('fee.due_days', 'deadline', true, false, 'project'),
  ('billing.cutoff_day', 'deadline', true, false, 'project'),
  ('qr.default_uses', 'resident_rights', true, false, 'project'),
  ('ai.a3.zscore', 'technical', false, false, 'project'),
  ('max_delivery_attempts', 'technical', false, false, 'project');

-- ---------------------------------------------------------------- config_change_request
CREATE TABLE config_change_request (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  param_key varchar(80) NOT NULL,
  building_id bigint REFERENCES building (id),
  value_text varchar(500),
  value_type varchar(20) NOT NULL,
  effective_from date NOT NULL,
  basis_type varchar(30),
  basis_file_id bigint REFERENCES file_object (id),
  status approval_status NOT NULL DEFAULT 'pending',
  requested_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT config_change_request_type_check
    CHECK (value_type IN ('int', 'decimal', 'bool', 'text', 'duration', 'water_tier')),
  -- a tier set carries its value in water_tier_draft, a single key carries value_text.
  CONSTRAINT config_change_request_value_check
    CHECK ((value_type = 'water_tier') = (value_text IS NULL)),
  CONSTRAINT config_change_request_basis_check
    CHECK (basis_type IS NULL OR basis_type IN ('contract', 'conference_resolution', 'tariff_decision', 'other'))
);
CREATE INDEX config_change_request_key_status_idx ON config_change_request (param_key, status);
COMMENT ON TABLE config_change_request IS 'CR-001 §4.2, D-062, D-067: đề nghị đổi cấu hình; duyệt qua approval_request (subject_type=config_change_request). Nội dung bất biến sau khi trình, chỉ status đổi (pending -> approved/rejected/cancelled).';

CREATE FUNCTION sa_config_change_request_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.param_key <> OLD.param_key
     OR NEW.building_id IS DISTINCT FROM OLD.building_id
     OR NEW.value_text IS DISTINCT FROM OLD.value_text OR NEW.value_type <> OLD.value_type
     OR NEW.effective_from <> OLD.effective_from OR NEW.basis_type IS DISTINCT FROM OLD.basis_type
     OR NEW.basis_file_id IS DISTINCT FROM OLD.basis_file_id
     OR NEW.requested_by <> OLD.requested_by OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'config_change_request %: nội dung đề nghị bất biến, chỉ trạng thái đổi được', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status <> 'pending' OR NEW.status = 'pending' THEN
    RAISE EXCEPTION 'config_change_request %: chỉ chuyển từ pending sang trạng thái quyết định', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION sa_config_change_request_guard() FROM PUBLIC;
CREATE TRIGGER sa_config_change_request_guard BEFORE UPDATE ON config_change_request
  FOR EACH ROW EXECUTE FUNCTION sa_config_change_request_guard();
CREATE TRIGGER sa_config_change_request_no_delete BEFORE DELETE OR TRUNCATE ON config_change_request
  FOR EACH STATEMENT EXECUTE FUNCTION sa_forbid_mutation();

-- ---------------------------------------------------------------- water_tier_draft
CREATE TABLE water_tier_draft (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  change_request_id bigint NOT NULL REFERENCES config_change_request (id),
  tier_no smallint NOT NULL CHECK (tier_no >= 1),
  from_m3 integer NOT NULL CHECK (from_m3 >= 0),
  to_m3 integer,
  price_vnd_per_m3 bigint NOT NULL CHECK (price_vnd_per_m3 >= 0),
  CONSTRAINT water_tier_draft_range_check CHECK (to_m3 IS NULL OR to_m3 > from_m3),
  CONSTRAINT water_tier_draft_tier_key UNIQUE (change_request_id, tier_no)
);
COMMENT ON TABLE water_tier_draft IS '[APPEND-ONLY] Bộ bậc nước đề nghị, chưa có hiệu lực, không dùng để tính phí (REV1-02, AF-002).';
SELECT sa_make_append_only('water_tier_draft');

-- ---------------------------------------------------------------- config_value (FR-CFG-01)
CREATE TABLE config_value (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  param_key varchar(80) NOT NULL,
  building_id bigint REFERENCES building (id),
  value_text varchar(500) NOT NULL,
  value_type varchar(20) NOT NULL CHECK (value_type IN ('int', 'decimal', 'bool', 'text', 'duration')),
  effective_from date NOT NULL,
  change_request_id bigint REFERENCES config_change_request (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX config_value_key_uq
  ON config_value (param_key, COALESCE(building_id, 0), effective_from);
COMMENT ON TABLE config_value IS '[APPEND-ONLY] Chỉ chứa phiên bản đã duyệt cuối (hoặc khóa technical, change_request_id null). Giá trị tại ngày D: dòng có effective_from lớn nhất <= D (FR-CFG-01).';
SELECT sa_make_append_only('config_value');

-- ---------------------------------------------------------------- water_tier (FR-FEE-04, FR-CFG-01)
CREATE TABLE water_tier (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  effective_from date NOT NULL,
  tier_no smallint NOT NULL CHECK (tier_no >= 1),
  from_m3 integer NOT NULL CHECK (from_m3 >= 0),
  to_m3 integer,
  price_vnd_per_m3 bigint NOT NULL CHECK (price_vnd_per_m3 >= 0),
  change_request_id bigint NOT NULL REFERENCES config_change_request (id),
  norm_basis varchar(12) NOT NULL DEFAULT 'per_meter' CHECK (norm_basis IN ('per_meter', 'per_person')),
  created_by bigint NOT NULL REFERENCES user_account (id),
  CONSTRAINT water_tier_range_check CHECK (to_m3 IS NULL OR to_m3 > from_m3),
  CONSTRAINT water_tier_effective_tier_key UNIQUE (effective_from, tier_no)
);
COMMENT ON TABLE water_tier IS '[APPEND-ONLY] Bậc nước theo ngày hiệu lực (FR-FEE-04, FR-CFG-01); mỗi bộ được duyệt nguyên bộ.';
SELECT sa_make_append_only('water_tier');

-- ---------------------------------------------------------------- privileges (data-model §7, NT-E1)
GRANT SELECT ON config_key TO sa_app;
GRANT SELECT, INSERT ON config_value, water_tier, water_tier_draft TO sa_app;
GRANT SELECT, INSERT ON config_change_request TO sa_app;
GRANT UPDATE (status) ON config_change_request TO sa_app;
GRANT SELECT ON fee_type TO sa_app;
GRANT UPDATE (enabled) ON fee_type TO sa_app;
