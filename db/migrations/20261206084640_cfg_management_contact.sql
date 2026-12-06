-- G10 (D-175): contact numbers and hours a resident sees besides the duty phone. Configuration with an effective date
-- and approval, like emergency.contact_phone; the screen reads them, code falls back to "not configured".
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('contact.office_phone', 'technical', true, false, 'building'),
  ('contact.office_hours', 'technical', true, false, 'building');
