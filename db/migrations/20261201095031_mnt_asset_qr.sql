-- Up Migration
-- T08-S15-1: equipment QR inside MNT (FR-QR-01…03). The code is random (>= 128 bits) and only its SHA-256 is stored;
-- replacing a code deactivates the old one, at most one active code per asset.
CREATE TABLE asset_qr (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id bigint NOT NULL REFERENCES asset (id),
  token_hash char(64) NOT NULL,
  -- Who issued the code: a code never opens work for its own issuer (FR-QR-02).
  created_by bigint NOT NULL REFERENCES user_account (id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz,
  CONSTRAINT asset_qr_token_hash_key UNIQUE (token_hash),
  CONSTRAINT asset_qr_deactivated_check CHECK (active = (deactivated_at IS NULL))
);
COMMENT ON TABLE asset_qr IS 'FR-QR-01: thay QR = vô hiệu bản cũ, tạo bản mới. token_hash = SHA-256 của mã ngẫu nhiên >= 128 bit.';
CREATE INDEX asset_qr_asset_idx ON asset_qr (asset_id, active);
CREATE UNIQUE INDEX asset_qr_active_uq ON asset_qr (asset_id) WHERE active;

GRANT SELECT, INSERT ON asset_qr TO sa_app;
GRANT UPDATE (active, deactivated_at) ON asset_qr TO sa_app;

-- FR-QR-03: the columns exist since the TKT migration; MNT now writes them (through the TKT work order service).
GRANT UPDATE (qr_exception, qr_exception_confirmed_by) ON work_order TO sa_app;

-- AF-012: shift windows are configuration (value HH:MM-HH:MM, Vietnam time). Key list is a PROPOSAL.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('shift.morning', 'technical', false, false, 'building'),
  ('shift.afternoon', 'technical', false, false, 'building'),
  ('shift.night', 'technical', false, false, 'building');
