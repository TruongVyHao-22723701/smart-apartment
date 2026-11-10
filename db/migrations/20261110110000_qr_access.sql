-- Up Migration
-- T08-S14-1: QR module (TableGroup access, FR-QR-04…12). gate (catalogue, seeded, AF-026), access_pass (guest/shipper pass
-- with expiry, uses, gate; token stored only as SHA-256, BR-741) and gate_scan_log (append-only; written from S14-3).
-- move_request comes with S14-2, which also adds the foreign key of access_pass.move_request_id.
CREATE TYPE pass_kind AS ENUM ('guest', 'shipper', 'move', 'construction');
CREATE TYPE pass_status AS ENUM ('pending', 'active', 'exhausted', 'revoked', 'expired');
CREATE TYPE scan_direction AS ENUM ('in', 'out');
CREATE TYPE scan_result AS ENUM (
  'allowed', 'denied_expired', 'denied_no_uses', 'denied_gate', 'denied_revoked', 'denied_unknown',
  'denied_by_guard', 'recorded_out'
);

CREATE TABLE gate (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  code varchar(20) NOT NULL,
  name varchar(100) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  ended_on date,
  CONSTRAINT gate_building_code_key UNIQUE (building_id, code),
  CONSTRAINT gate_building_id_key UNIQUE (id, building_id)
);
COMMENT ON TABLE gate IS 'Cổng/chốt bảo vệ (FR-QR-07): chỉ định danh, không điều khiển thiết bị. Danh mục ban đầu từ seed (AF-026).';

CREATE TABLE access_pass (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL REFERENCES unit (id),
  building_id bigint NOT NULL REFERENCES building (id),
  creator_residency_id bigint NOT NULL REFERENCES residency (id),
  move_request_id bigint,
  kind pass_kind NOT NULL,
  token_hash char(64) NOT NULL,
  guest_label varchar(200),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  max_uses integer NOT NULL CONSTRAINT access_pass_max_uses_check CHECK (max_uses > 0),
  remaining_uses integer NOT NULL CONSTRAINT access_pass_remaining_check CHECK (remaining_uses >= 0),
  gate_id bigint,
  status pass_status NOT NULL DEFAULT 'active',
  revoked_at timestamptz,
  revoked_by bigint REFERENCES user_account (id),
  revoke_reason varchar(100),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT access_pass_token_hash_key UNIQUE (token_hash),
  CONSTRAINT access_pass_unit_building_fkey FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT access_pass_gate_fkey FOREIGN KEY (gate_id, building_id) REFERENCES gate (id, building_id),
  CONSTRAINT access_pass_window_check CHECK (valid_until > valid_from),
  CONSTRAINT access_pass_uses_check CHECK (remaining_uses <= max_uses),
  CONSTRAINT access_pass_revoked_check CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);
COMMENT ON TABLE access_pass IS 'FR-QR-04…08. token_hash = SHA-256 của mã ngẫu nhiên >= 128 bit (không lưu mã gốc). guest_label là PII:direct. Giảm lượt nguyên tử ở S14-3 (INV-10).';
CREATE INDEX access_pass_unit_status_idx ON access_pass (unit_id, status);
CREATE INDEX access_pass_valid_until_idx ON access_pass (valid_until);
CREATE INDEX access_pass_creator_idx ON access_pass (creator_residency_id) WHERE status IN ('pending', 'active');

CREATE TABLE gate_scan_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pass_id bigint REFERENCES access_pass (id),
  gate_id bigint NOT NULL REFERENCES gate (id),
  building_id bigint NOT NULL REFERENCES building (id),
  guard_user_id bigint NOT NULL REFERENCES user_account (id),
  direction scan_direction NOT NULL,
  result scan_result NOT NULL,
  deny_reason text,
  presented_hash char(64),
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  is_backfill boolean NOT NULL DEFAULT false
);
COMMENT ON TABLE gate_scan_log IS '[APPEND-ONLY] FR-QR-07…11. Dùng từ S14-3; retention 12 tháng (FR-AUD-06) chỉ qua sa_retention.';
CREATE INDEX gate_scan_log_pass_idx ON gate_scan_log (pass_id);
CREATE INDEX gate_scan_log_building_time_idx ON gate_scan_log (building_id, occurred_at);
CREATE INDEX gate_scan_log_guard_time_idx ON gate_scan_log (guard_user_id, occurred_at);
SELECT sa_make_append_only('gate_scan_log');

GRANT SELECT ON gate TO sa_app;
GRANT SELECT, INSERT ON access_pass, gate_scan_log TO sa_app;
GRANT UPDATE (remaining_uses, status, revoked_at, revoked_by, revoke_reason) ON access_pass TO sa_app;
