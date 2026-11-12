-- Up Migration
-- FR-MTR-05 / D-077: catalogue writes only after a meter_change approval in MTR.
-- Scope anchors (building_id, unit_id, kind) remain immutable to sa_app.
GRANT INSERT ON meter TO sa_app;
GRANT UPDATE (serial_no, digits) ON meter TO sa_app;
