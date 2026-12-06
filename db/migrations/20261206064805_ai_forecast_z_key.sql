-- STANDOUT-01: z threshold of the water forecast is configuration (FR-AI-15), technical key, project scope.
-- Default 3.327 is chosen on the training folds (ml/water_forecast/out/model.json) and seeded in db/seed/cfg-data.mjs.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('ai.forecast.z_threshold', 'technical', false, false, 'project');
