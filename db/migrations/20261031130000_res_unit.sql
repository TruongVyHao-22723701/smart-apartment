-- Up Migration
-- T08-S01-1: table unit (RES, space). Columns follow docs/design/dbml/smart-apartment.dbml (Table unit).
-- Values of area_type and occupancy_status are a PROPOSAL (D-107, Q4): the DBML lists none. A new
-- value needs a migration, so the rule holds for every writer, not only the service.

CREATE TABLE unit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  floor smallint NOT NULL,
  code varchar(20) NOT NULL,
  area_m2_x100 integer,
  area_type varchar(30),
  occupancy_status varchar(20) NOT NULL DEFAULT 'vacant',
  CONSTRAINT unit_building_code_key UNIQUE (building_id, code),
  CONSTRAINT unit_area_check CHECK (area_m2_x100 IS NULL OR area_m2_x100 > 0),
  CONSTRAINT unit_area_type_check CHECK (area_type IS NULL OR area_type IN ('thong_thuy', 'tim_tuong')),
  CONSTRAINT unit_occupancy_status_check
    CHECK (occupancy_status IN ('vacant', 'occupied', 'renovating'))
);
CREATE INDEX unit_building_floor_idx ON unit (building_id, floor);
COMMENT ON TABLE unit IS 'FR-RES-01, FR-RES-07: nợ gắn Căn hộ. building_id là cột phạm vi tòa.';
COMMENT ON COLUMN unit.area_m2_x100 IS 'diện tích nhân 100; null được lưu, bị chặn khi phát hành phí (EX-302)';
COMMENT ON COLUMN unit.area_type IS 'thong_thuy | tim_tuong (PROPOSAL, D-107); null bị chặn khi phát hành phí';
COMMENT ON COLUMN unit.occupancy_status IS 'vacant | occupied | renovating (PROPOSAL, D-107)';

-- The unit scope of a role now points at a real unit (auth_iam left it open until S01).
ALTER TABLE role_assignment
  ADD CONSTRAINT role_assignment_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES unit (id);
CREATE INDEX role_assignment_unit_idx ON role_assignment (unit_id) WHERE unit_id IS NOT NULL;

-- No DELETE for sa_app on business tables (data-model §7).
GRANT SELECT, INSERT, UPDATE ON unit TO sa_app;
