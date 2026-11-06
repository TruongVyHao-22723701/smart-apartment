-- Up Migration
-- T08-S06-4: FR-FEE-09 "phát hành phần còn lại hoặc chờ theo cấu hình" as a config key (PROPOSAL, default
-- issue_rest when no value is in force): issue_rest = issue the notice without the water line (BR-206);
-- hold = leave notices with a missing reading unissued until a supplementary reading is handled.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('fee.missing_reading_policy', 'deadline', true, false, 'building');
