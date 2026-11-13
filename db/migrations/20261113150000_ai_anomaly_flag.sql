-- Up Migration
-- T08-S18-1: A3 anomaly flags (FR-AI-12…15, BR-771…775) and the water-loss report view (FR-AI-14, BR-774).
-- anomaly_flag follows docs/design/dbml/smart-apartment.dbml (Table anomaly_flag) without new columns; the
-- period of a building-level flag lives in params_snapshot (period_code) and in the dedupe index below.

CREATE TYPE flag_status AS ENUM ('open', 'closed');
CREATE TYPE flag_conclusion AS ENUM ('confirmed', 'false_alarm', 'unknown');

CREATE TABLE anomaly_flag (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  unit_id bigint REFERENCES unit (id),
  reading_id bigint REFERENCES meter_reading (id),
  rule_code varchar(40) NOT NULL CHECK (rule_code IN ('zero_streak', 'jump', 'zscore', 'master_loss')),
  params_snapshot jsonb NOT NULL,
  data_origin data_origin NOT NULL,
  status flag_status NOT NULL DEFAULT 'open',
  conclusion flag_conclusion,
  closed_by bigint REFERENCES user_account (id),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- BR-773: a flag is closed only with a conclusion, by a person, at a time.
  CONSTRAINT anomaly_flag_close_check CHECK (
    (status = 'open' AND conclusion IS NULL AND closed_by IS NULL AND closed_at IS NULL)
    OR (status = 'closed' AND conclusion IS NOT NULL AND closed_by IS NOT NULL AND closed_at IS NOT NULL)
  ),
  -- FR-AI-14: a building-level flag has no unit; a unit flag always points at its reading.
  CONSTRAINT anomaly_flag_level_check CHECK (
    (rule_code = 'master_loss') = (unit_id IS NULL)
    AND (rule_code = 'master_loss') = (reading_id IS NULL)
  )
);
CREATE INDEX anomaly_flag_building_status_idx ON anomaly_flag (building_id, status);
CREATE INDEX anomaly_flag_reading_idx ON anomaly_flag (reading_id);
-- A re-run never duplicates a flag: one per rule and subject and period (the number a rule saw may differ).
CREATE UNIQUE INDEX anomaly_flag_dedupe_uq ON anomaly_flag (
  building_id, rule_code, COALESCE(reading_id, 0), COALESCE(unit_id, 0), (params_snapshot ->> 'period_code')
);
COMMENT ON TABLE anomaly_flag IS 'FR-AI-12…15. Nhãn "cần kiểm tra", không phải kết luận rò rỉ (BR-773). Đóng cờ bắt buộc có kết luận; cờ đã đóng không sửa.';

-- Only the closing columns may change, once, from open to closed; no delete (the flag is evidence of a run).
CREATE FUNCTION sa_anomaly_flag_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION 'anomaly_flag %: cờ đã đóng, không sửa', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.id <> OLD.id OR NEW.building_id <> OLD.building_id OR NEW.unit_id IS DISTINCT FROM OLD.unit_id
     OR NEW.reading_id IS DISTINCT FROM OLD.reading_id OR NEW.rule_code <> OLD.rule_code
     OR NEW.params_snapshot <> OLD.params_snapshot OR NEW.data_origin <> OLD.data_origin
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'anomaly_flag %: chỉ phần đóng cờ được đổi', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION sa_anomaly_flag_guard() FROM PUBLIC;
CREATE TRIGGER sa_anomaly_flag_guard BEFORE UPDATE ON anomaly_flag
  FOR EACH ROW EXECUTE FUNCTION sa_anomaly_flag_guard();
CREATE TRIGGER sa_anomaly_flag_no_delete BEFORE DELETE OR TRUNCATE ON anomaly_flag
  FOR EACH STATEMENT EXECUTE FUNCTION sa_forbid_mutation();

GRANT SELECT, INSERT ON anomaly_flag TO sa_app;
GRANT UPDATE (status, conclusion, closed_by, closed_at) ON anomaly_flag TO sa_app;

-- FR-AI-15: thresholds are configuration (technical keys: the system admin writes them without a request, D-062/D-067).
-- ai.a3.zscore already exists (S02). Defaults are PROPOSAL (SR-05), seeded in db/seed/cfg-data.mjs.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('ai.a3.min_periods', 'technical', false, false, 'project'),
  ('ai.a3.window_periods', 'technical', false, false, 'project'),
  ('ai.a3.zero_periods', 'technical', false, false, 'project'),
  ('ai.a3.jump_factor', 'technical', false, false, 'project'),
  ('ai.a3.loss_pct', 'technical', false, false, 'project');

-- ---------------------------------------------------------------- water loss (FR-AI-14, BR-774, BR-729)
-- Effective consumption of a reading = stored consumption + δ(reading) − δ(previous), δ = newest approved
-- correction − original value (FR-MTR-07, the same rule as ConsumptionReader). Locked periods only.
CREATE VIEW v_report_water_loss AS
WITH delta AS (
  SELECT DISTINCT ON (c.reading_id) c.reading_id, c.corrected_value_x1000 - r.value_m3_x1000 AS d
    FROM meter_reading_correction c
    JOIN meter_reading r ON r.id = c.reading_id
   WHERE c.status = 'approved'
   ORDER BY c.reading_id, c.id DESC
), eff AS (
  SELECT r.building_id, r.period_id, m.kind AS meter_kind, r.unit_id,
         r.consumption_m3_x1000 + COALESCE(d1.d, 0) - COALESCE(d2.d, 0) AS consumption
    FROM meter_reading r
    JOIN meter m ON m.id = r.meter_id
    JOIN billing_period bp ON bp.id = r.period_id AND bp.reading_locked_at IS NOT NULL
    LEFT JOIN delta d1 ON d1.reading_id = r.id
    LEFT JOIN delta d2 ON d2.reading_id = r.prev_reading_id
   WHERE r.status <> 'missing' AND r.consumption_m3_x1000 IS NOT NULL
), missing AS (
  SELECT r.building_id, r.period_id, count(*) AS n
    FROM meter_reading r JOIN meter m ON m.id = r.meter_id
   WHERE r.status = 'missing' AND m.kind = 'unit'
   GROUP BY r.building_id, r.period_id
), agg AS (
  SELECT building_id, period_id,
         SUM(consumption) FILTER (WHERE meter_kind = 'master') AS master_x1000,
         SUM(consumption) FILTER (WHERE meter_kind = 'unit') AS units_x1000,
         count(DISTINCT unit_id) FILTER (WHERE meter_kind = 'unit') AS unit_count,
         count(*) FILTER (WHERE meter_kind = 'master') AS master_readings
    FROM eff GROUP BY building_id, period_id
)
SELECT a.building_id, a.period_id, bp.code AS period_code,
       a.master_x1000 AS master_m3_x1000, a.units_x1000 AS units_m3_x1000,
       a.unit_count, COALESCE(m.n, 0) AS missing_units,
       -- loss is meaningful only with a master reading and no missing unit reading (a gap would inflate it).
       CASE WHEN a.master_readings > 0 AND a.master_x1000 > 0 AND COALESCE(m.n, 0) = 0
            THEN a.master_x1000 - COALESCE(a.units_x1000, 0) END AS loss_m3_x1000,
       CASE WHEN a.master_readings > 0 AND a.master_x1000 > 0 AND COALESCE(m.n, 0) = 0
            THEN round((a.master_x1000 - COALESCE(a.units_x1000, 0))::numeric * 100 / a.master_x1000, 2) END AS loss_pct
  FROM agg a
  JOIN billing_period bp ON bp.id = a.period_id
  LEFT JOIN missing m ON m.building_id = a.building_id AND m.period_id = a.period_id;
COMMENT ON VIEW v_report_water_loss IS 'FR-AI-14, BR-774: đồng hồ tổng so tổng nhánh theo tòa/kỳ đã khóa; không có căn hộ, cư dân. loss_* NULL khi thiếu đồng hồ tổng hoặc thiếu chỉ số căn.';

GRANT SELECT ON v_report_water_loss TO sa_app, sa_report;
