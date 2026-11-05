-- Up Migration
-- T08-S03-1…2: tables vehicle and card (RES / vehicle, FR-RES-11…15, BR-601…609). Columns follow
-- docs/design/dbml/smart-apartment.dbml (Table vehicle, Table card; Enum vehicle_status, card_kind,
-- card_status). Added on top (PROPOSAL, no new column): foreign keys, CHECKs that tie a card to its
-- kind, a normalised-plate index for the duplicate warning, and the configuration key for the
-- per-unit vehicle limit (FR-RES-14; the value comes from ConfigReader, never from code, NFR-09).

CREATE TYPE vehicle_status AS ENUM ('pending', 'active', 'ended', 'rejected');
CREATE TYPE card_kind AS ENUM ('vehicle_card', 'resident_card');
CREATE TYPE card_status AS ENUM ('issued', 'locked', 'lost', 'expired');

CREATE TABLE vehicle (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  residency_id bigint NOT NULL REFERENCES residency (id),
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  vehicle_type varchar(20) NOT NULL,
  plate_no varchar(20) NOT NULL,
  status vehicle_status NOT NULL DEFAULT 'pending',
  valid_from date NOT NULL,
  valid_to date,
  warning_note text,
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vehicle_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT vehicle_valid_range_check CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT vehicle_type_check CHECK (vehicle_type ~ '^[a-z_]{1,20}$'),
  CONSTRAINT vehicle_plate_check CHECK (length(btrim(plate_no)) > 0)
);
CREATE INDEX vehicle_unit_status_idx ON vehicle (unit_id, status);
CREATE INDEX vehicle_plate_idx ON vehicle (plate_no);
CREATE INDEX vehicle_building_type_status_idx ON vehicle (building_id, vehicle_type, status);
-- Duplicate-plate warning compares plates without spaces, dots and dashes (FR-RES-14, EX-602).
CREATE INDEX vehicle_plate_norm_idx ON vehicle ((regexp_replace(upper(plate_no), '[^A-Z0-9]', '', 'g')));
COMMENT ON TABLE vehicle IS 'FR-RES-11, 13, 14. Đếm xe tại ngày chốt kỳ = valid_from <= cutoff AND (valid_to IS NULL OR valid_to >= cutoff) AND status IN (active, ended). Không xóa.';
COMMENT ON COLUMN vehicle.plate_no IS 'PII:direct (biển số)';
COMMENT ON COLUMN vehicle.warning_note IS 'cảnh báo trùng biển số / vượt giới hạn xe (FR-RES-14); chỉ cảnh báo, không chặn';
COMMENT ON COLUMN vehicle.vehicle_type IS 'car, motorbike, bicycle (khớp khóa fee.parking.<loại>)';

CREATE TABLE card (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  residency_id bigint NOT NULL REFERENCES residency (id),
  vehicle_id bigint REFERENCES vehicle (id),
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  kind card_kind NOT NULL,
  status card_status NOT NULL DEFAULT 'issued',
  card_no varchar(40) NOT NULL,
  replaces_card_id bigint REFERENCES card (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT card_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT card_building_no_key UNIQUE (building_id, card_no),
  CONSTRAINT card_kind_vehicle_check CHECK ((kind = 'vehicle_card') = (vehicle_id IS NOT NULL)),
  CONSTRAINT card_no_check CHECK (length(btrim(card_no)) > 0),
  -- One replacement per old card (FR-RES-12).
  CONSTRAINT card_replaces_key UNIQUE (replaces_card_id)
);
CREATE INDEX card_residency_status_idx ON card (residency_id, status);
CREATE INDEX card_vehicle_idx ON card (vehicle_id);
COMMENT ON TABLE card IS 'FR-RES-12; BR-604: chỉ là bản ghi, không điều khiển thiết bị. Không xóa.';

-- No DELETE for sa_app on business tables (data-model §7).
GRANT SELECT, INSERT, UPDATE ON vehicle, card TO sa_app;

-- Key for the per-unit limit (FR-RES-14). Later slices add their own keys by their own migrations.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level)
VALUES ('res.max_vehicles_per_unit', 'resident_rights', true, false, 'building');
