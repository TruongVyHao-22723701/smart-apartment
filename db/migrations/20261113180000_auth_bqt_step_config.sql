-- Up Migration
-- D-018, D-134 (5): the optional BQT approval step is a configuration switch (bool, project level). No value in force
-- means off: no BQT step is created until a value is approved (fail closed); steps already created stay decidable. Needs approval, no basis.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level)
VALUES ('approval.bqt_step_enabled', 'unclassified', true, false, 'project');
