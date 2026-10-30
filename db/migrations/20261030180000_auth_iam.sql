-- Up Migration
-- Accounts, roles and server-side sessions (FR-AUTH-01/02, NFR-01, ADR-P04, security §6).
-- Columns follow the DBML TableGroup iam. user_account.person_id gets its foreign key when person
-- exists (S01); role_assignment.building_id/unit_id get theirs with unit.

CREATE TYPE account_status AS ENUM ('active', 'locked', 'disabled');
CREATE TYPE scope_type AS ENUM ('global', 'building', 'unit');

CREATE TABLE user_account (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id bigint NOT NULL UNIQUE,
  login_id varchar(100) NOT NULL,
  password_hash varchar(255) NOT NULL,
  status account_status NOT NULL DEFAULT 'active',
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  locked_until timestamptz,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Login ids match case-insensitively (DBML note on login_id).
CREATE UNIQUE INDEX user_account_login_id_key ON user_account (lower(login_id));
COMMENT ON COLUMN user_account.login_id IS 'PII:indirect; khớp không phân biệt hoa thường';
COMMENT ON COLUMN user_account.password_hash IS 'SECRET: argon2id; không bao giờ log';
COMMENT ON COLUMN user_account.failed_count IS 'khóa tạm lưu DB (ADR-P04, NFR-01)';

-- Fixed catalogue of SRS §3; reference data, not changed through the UI.
CREATE TABLE role (
  code varchar(30) PRIMARY KEY,
  name varchar(100) NOT NULL
);
INSERT INTO role (code, name) VALUES
  ('RESIDENT', 'Cư dân'),
  ('ADMIN_CSKH', 'Hành chính - CSKH'),
  ('BQL_HEAD', 'Trưởng/phó Ban quản lý'),
  ('ACCOUNTANT', 'Kế toán'),
  ('TREASURER', 'Thủ quỹ'),
  ('TECH', 'Kỹ thuật'),
  ('GUARD', 'Bảo vệ'),
  ('SYSADMIN', 'Quản trị hệ thống'),
  ('BQT_REP', 'Đại diện Ban quản trị');

CREATE TABLE role_assignment (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES user_account (id),
  role_code varchar(30) NOT NULL REFERENCES role (code),
  scope scope_type NOT NULL DEFAULT 'global',
  building_id bigint REFERENCES building (id),
  unit_id bigint,
  valid_from date NOT NULL,
  valid_to date,
  granted_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Exactly one shape per scope, so Policy never meets an ambiguous assignment.
  CHECK (
    (scope = 'global' AND building_id IS NULL AND unit_id IS NULL)
    OR (scope = 'building' AND building_id IS NOT NULL AND unit_id IS NULL)
    OR (scope = 'unit' AND unit_id IS NOT NULL)
  ),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);
COMMENT ON COLUMN role_assignment.valid_to IS 'ngày kết thúc, có tính (hiệu lực [valid_from, valid_to], như residency; D-093)';
CREATE INDEX role_assignment_user_idx ON role_assignment (user_id, valid_to);
CREATE INDEX role_assignment_role_idx ON role_assignment (role_code, building_id);

CREATE TABLE auth_session (
  id_hash char(64) PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES user_account (id),
  csrf_secret_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL,
  idle_expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_reason varchar(50),
  ip_hash char(64),
  user_agent varchar(300)
);
COMMENT ON COLUMN auth_session.id_hash IS 'SHA-256 của mã phiên; mã gốc chỉ ở cookie';
CREATE INDEX auth_session_user_idx ON auth_session (user_id, revoked_at);
CREATE INDEX auth_session_expires_idx ON auth_session (absolute_expires_at);

CREATE TABLE login_attempt (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  login_id_hash char(64) NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  success boolean NOT NULL,
  ip_hash char(64)
);
COMMENT ON TABLE login_attempt IS '[APPEND-ONLY] Hỗ trợ điều tra; ngưỡng khóa dựa user_account.failed_count.';
CREATE INDEX login_attempt_login_idx ON login_attempt (login_id_hash, occurred_at);

-- Foreign key deferred from L0A-2 (DBML Ref audit_log.actor_user_id > user_account.id).
ALTER TABLE audit_log
  ADD CONSTRAINT audit_log_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES user_account (id);

GRANT SELECT, INSERT, UPDATE ON user_account, role_assignment TO sa_app;
GRANT SELECT ON role TO sa_app;
-- Housekeeping may delete expired sessions (data-model §7).
GRANT SELECT, INSERT, UPDATE, DELETE ON auth_session TO sa_app;
GRANT SELECT, INSERT ON login_attempt TO sa_app;
SELECT sa_make_append_only('login_attempt');
