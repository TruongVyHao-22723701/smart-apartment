-- Up Migration
-- S2 (D-186/D-187, 07/12/2026): descriptive profiles and simulated electricity for the analytics dashboards.
-- Add-only: new tables, new views and two new config keys; no existing table, CHECK or grant is changed.
-- Spec: docs/plan/kpi-dashboard-spec-0712.md §1, §7; plan: docs/plan/pivot-data-analytics-0712.md §E.2.
-- Every row of the profile/simulation tables is synthetic (D-022): no real person, address or meter.

CREATE TABLE project_profile (
  project_id bigint PRIMARY KEY REFERENCES project (id),
  code varchar(20) NOT NULL,
  province varchar(100) NOT NULL,
  ward varchar(100) NOT NULL,
  street_address varchar(200) NOT NULL,
  latitude numeric(9, 6) NOT NULL,
  longitude numeric(9, 6) NOT NULL,
  common_amenities text[] NOT NULL DEFAULT '{}',
  data_origin data_origin NOT NULL DEFAULT 'synthetic'
);
COMMENT ON TABLE project_profile IS 'D-186: hồ sơ dự án (địa chỉ hai cấp tỉnh/thành - phường/xã, tiện ích chung). Dữ liệu giả lập.';

CREATE TABLE building_profile (
  building_id bigint PRIMARY KEY REFERENCES building (id),
  floors smallint NOT NULL CHECK (floors > 0),
  handover_year smallint NOT NULL CHECK (handover_year BETWEEN 1990 AND 2100),
  data_origin data_origin NOT NULL DEFAULT 'synthetic'
);
COMMENT ON TABLE building_profile IS 'D-186: số tầng, năm bàn giao của tòa. Dữ liệu giả lập.';

CREATE TABLE unit_profile (
  unit_id bigint PRIMARY KEY REFERENCES unit (id),
  unit_type varchar(12) NOT NULL CHECK (unit_type IN ('studio', '1PN', '2PN', '3PN', 'duplex', 'shophouse')),
  bedrooms smallint NOT NULL CHECK (bedrooms BETWEEN 0 AND 10),
  bathrooms smallint NOT NULL CHECK (bathrooms BETWEEN 0 AND 10),
  orientation varchar(4),
  position smallint NOT NULL CHECK (position > 0),
  corner boolean NOT NULL DEFAULT false,
  view varchar(20),
  furnished varchar(10) CHECK (furnished IN ('none', 'basic', 'full')),
  parking_slots smallint NOT NULL DEFAULT 0 CHECK (parking_slots >= 0),
  pets_allowed boolean NOT NULL DEFAULT false,
  household_size smallint NOT NULL CHECK (household_size BETWEEN 0 AND 12),
  tenure varchar(10) NOT NULL CHECK (tenure IN ('owner', 'tenant', 'vacant')),
  ref_rent_vnd bigint CHECK (ref_rent_vnd >= 0),
  data_origin data_origin NOT NULL DEFAULT 'synthetic'
);
COMMENT ON TABLE unit_profile IS 'D-186: thuộc tính căn (loại, hướng, view, số người...). Diện tích dùng unit.area_m2_x100, không lưu lại. ref_rent_vnd là công thức ASSUMPTION.';

CREATE TABLE elec_reading_sim (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL REFERENCES unit (id),
  building_id bigint NOT NULL REFERENCES building (id),
  period_id bigint NOT NULL REFERENCES billing_period (id),
  kwh_x1000 bigint NOT NULL CHECK (kwh_x1000 >= 0),
  source varchar(12) NOT NULL DEFAULT 'simulated',
  data_origin data_origin NOT NULL DEFAULT 'synthetic',
  CONSTRAINT elec_reading_sim_unit_period_key UNIQUE (unit_id, period_id)
);
CREATE INDEX elec_reading_sim_building_period_idx ON elec_reading_sim (building_id, period_id);
COMMENT ON TABLE elec_reading_sim IS 'Điện chỉ để phân tích, không tính phí (EVN thu trực tiếp). Không đi qua meter_reading.';

CREATE TABLE sim_anomaly_label (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint REFERENCES unit (id),
  building_id bigint NOT NULL REFERENCES building (id),
  period_from char(7) NOT NULL CHECK (period_from ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  period_to char(7) NOT NULL CHECK (period_to ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  kind varchar(20) NOT NULL,
  magnitude numeric(12, 3),
  expected_rule varchar(20) NOT NULL,
  data_origin data_origin NOT NULL DEFAULT 'synthetic'
);
COMMENT ON TABLE sim_anomaly_label IS 'Nhãn bất thường chèn vào dữ liệu giả lập, để chấm luật; không hiện cho người vận hành.';

CREATE TABLE anomaly_flag_ticket (
  flag_id bigint PRIMARY KEY REFERENCES anomaly_flag (id),
  ticket_id bigint NOT NULL REFERENCES ticket (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX anomaly_flag_ticket_ticket_idx ON anomaly_flag_ticket (ticket_id);
COMMENT ON TABLE anomaly_flag_ticket IS 'Một cờ chỉ có một phiếu kiểm tra (AC-06): bấm lần hai trả lại phiếu cũ.';

GRANT SELECT ON project_profile, building_profile, unit_profile, elec_reading_sim, sim_anomaly_label TO sa_app;
GRANT SELECT, INSERT ON anomaly_flag_ticket TO sa_app;

-- ---------------------------------------------------------------- views for the analytics module
-- The module may not read other modules' tables (data-model §6A); these views are its window. Counts and codes only:
-- no person name, contact or free text (AC-07).
CREATE VIEW v_analytics_unit AS
SELECT u.id AS unit_id, u.code AS unit_code, u.building_id, b.code AS building_code, u.floor,
       u.area_m2_x100, u.occupancy_status,
       p.unit_type, p.bedrooms, p.bathrooms, p.orientation, p.position, p.corner, p.view, p.furnished,
       p.parking_slots, p.pets_allowed, p.household_size, p.tenure, p.ref_rent_vnd
  FROM unit u
  JOIN building b ON b.id = u.building_id
  LEFT JOIN unit_profile p ON p.unit_id = u.id;
COMMENT ON VIEW v_analytics_unit IS 'Căn + tòa + hồ sơ căn cho /analytics. Không có thông tin cư dân.';

CREATE VIEW v_analytics_receivable_period AS
SELECT rb.receivable_id, rb.unit_id, rb.building_id, rb.period_id, bp.code AS period_code, rb.due_date,
       rb.original_vnd, rb.balance_vnd
  FROM v_receivable_balance rb
  JOIN billing_period bp ON bp.id = rb.period_id;
COMMENT ON VIEW v_analytics_receivable_period IS 'Phải thu và còn nợ theo kỳ (F1, F3, phí kỳ này của cư dân).';

CREATE VIEW v_analytics_flag AS
SELECT f.id AS flag_id, f.building_id, f.unit_id, u.code AS unit_code, f.reading_id, f.rule_code, f.status::text AS status,
       f.conclusion::text AS conclusion, f.params_snapshot,
       COALESCE(f.params_snapshot ->> 'period_code', f.params_snapshot ->> 'period') AS period_code,
       f.created_at, f.closed_at, t.ticket_id
  FROM anomaly_flag f
  LEFT JOIN unit u ON u.id = f.unit_id
  LEFT JOIN anomaly_flag_ticket t ON t.flag_id = f.id;
COMMENT ON VIEW v_analytics_flag IS 'Cờ A3 kèm mã căn, kỳ và phiếu kiểm tra (nếu có).';

CREATE VIEW v_analytics_elec AS
SELECT e.unit_id, e.building_id, bp.code AS period_code, e.kwh_x1000
  FROM elec_reading_sim e
  JOIN billing_period bp ON bp.id = e.period_id;
COMMENT ON VIEW v_analytics_elec IS 'Điện giả lập theo căn và kỳ (chỉ phân tích, không tính phí).';

GRANT SELECT ON v_analytics_unit, v_analytics_receivable_period, v_analytics_flag, v_analytics_elec TO sa_app;

-- ---------------------------------------------------------------- thresholds of the two hints (not stored as flags)
-- `anomaly_flag.rule_code` is unchanged: vacant_usage and peer_outlier are hints computed by the API.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('ai.a3.vacant_m3', 'technical', false, false, 'project'),
  ('ai.a3.peer_ratio', 'technical', false, false, 'project');
