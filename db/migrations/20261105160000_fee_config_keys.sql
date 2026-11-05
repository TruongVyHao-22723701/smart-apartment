-- Up Migration
-- T08-S06-2: configuration keys of the fee formulas (FR-FEE-10, BR-306): rounding and VAT. Defaults when no
-- value is in force: round to the đồng (half up), no VAT, no automatic late fee. Money keys need approval and a basis.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('fee.rounding', 'money', true, true, 'project'),
  ('fee.vat_percent', 'money', true, true, 'project');
