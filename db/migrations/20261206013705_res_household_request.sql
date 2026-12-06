-- Up Migration
-- D-171 (nhận xét GVHD): cư dân chủ hộ khai báo cư trú cả hộ → CSKH kiểm → BQL duyệt/từ chối.
-- Chỉ THÊM bảng và cột nullable. Dữ liệu tổng hợp (D-022); số CCCD và ảnh CCCD không rời hệ thống.

ALTER TABLE person
  ADD COLUMN birth_date date,
  ADD COLUMN gender varchar(10)
    CONSTRAINT person_gender_check CHECK (gender IN ('male', 'female', 'other')),
  ADD COLUMN national_id varchar(12)
    CONSTRAINT person_national_id_check CHECK (national_id ~ '^[0-9]{12}$'),
  ADD COLUMN hometown varchar(200);
CREATE UNIQUE INDEX person_national_id_key ON person (national_id) WHERE national_id IS NOT NULL;
COMMENT ON COLUMN person.birth_date IS 'PII:direct';
COMMENT ON COLUMN person.gender IS 'PII:indirect';
COMMENT ON COLUMN person.national_id IS 'PII:direct. Số định danh 12 chữ số; API chỉ trả dạng che.';
COMMENT ON COLUMN person.hometown IS 'PII:indirect';

CREATE TABLE household_request (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  requester_person_id bigint NOT NULL REFERENCES person (id),
  status varchar(10) NOT NULL DEFAULT 'submitted'
    CONSTRAINT household_request_status_check
    CHECK (status IN ('submitted', 'verified', 'approved', 'rejected')),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  verified_by bigint REFERENCES user_account (id),
  verified_at timestamptz,
  decided_by bigint REFERENCES user_account (id),
  decided_at timestamptz,
  reject_reason varchar(500),
  CONSTRAINT household_request_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT household_request_reason_check
    CHECK (status <> 'rejected' OR (reject_reason IS NOT NULL AND length(btrim(reject_reason)) > 0)),
  CONSTRAINT household_request_approved_check
    CHECK (status <> 'approved' OR (verified_by IS NOT NULL AND decided_by IS NOT NULL)),
  -- Người khai không tự kiểm/duyệt; người kiểm không tự duyệt (D-072).
  CONSTRAINT household_request_maker_checker_check CHECK (
    (verified_by IS NULL OR verified_by <> created_by)
    AND (decided_by IS NULL OR decided_by <> created_by)
    AND (status <> 'approved' OR decided_by <> verified_by)
  )
);
-- Mỗi căn chỉ một hồ sơ đang chờ.
CREATE UNIQUE INDEX household_request_open_key ON household_request (unit_id)
  WHERE status IN ('submitted', 'verified');
CREATE INDEX household_request_building_status_idx ON household_request (building_id, status, id DESC);
CREATE INDEX household_request_created_by_idx ON household_request (created_by, id DESC);
COMMENT ON TABLE household_request IS 'D-171: hồ sơ khai báo cư trú cả hộ; không xóa dòng.';

CREATE TABLE household_request_member (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id bigint NOT NULL REFERENCES household_request (id),
  relation varchar(10) NOT NULL
    CONSTRAINT household_member_relation_check
    CHECK (relation IN ('self', 'spouse', 'child', 'parent', 'sibling', 'relative', 'tenant', 'other')),
  full_name varchar(200) NOT NULL,
  birth_date date NOT NULL,
  gender varchar(10) NOT NULL
    CONSTRAINT household_member_gender_check CHECK (gender IN ('male', 'female', 'other')),
  national_id varchar(12) NOT NULL
    CONSTRAINT household_member_national_id_check CHECK (national_id ~ '^[0-9]{12}$'),
  hometown varchar(200) NOT NULL,
  registration_type varchar(10) NOT NULL
    CONSTRAINT household_member_registration_check CHECK (registration_type IN ('permanent', 'temporary')),
  valid_from date NOT NULL,
  valid_to date,
  id_front_file_id bigint REFERENCES file_object (id),
  id_back_file_id bigint REFERENCES file_object (id),
  -- Điền khi duyệt: người và quan hệ cư trú tương ứng.
  person_id bigint REFERENCES person (id),
  residency_id bigint REFERENCES residency (id),
  CONSTRAINT household_member_range_check CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT household_member_temporary_check
    CHECK (registration_type <> 'temporary' OR valid_to IS NOT NULL),
  CONSTRAINT household_member_national_id_key UNIQUE (request_id, national_id)
);
CREATE UNIQUE INDEX household_member_self_key ON household_request_member (request_id)
  WHERE relation = 'self';
CREATE UNIQUE INDEX household_member_front_key ON household_request_member (id_front_file_id)
  WHERE id_front_file_id IS NOT NULL;
CREATE UNIQUE INDEX household_member_back_key ON household_request_member (id_back_file_id)
  WHERE id_back_file_id IS NOT NULL;
CREATE INDEX household_member_person_idx ON household_request_member (person_id);
COMMENT ON TABLE household_request_member IS 'D-171: thành viên trong hồ sơ khai báo hộ; không xóa dòng.';
COMMENT ON COLUMN household_request_member.full_name IS 'PII:direct';
COMMENT ON COLUMN household_request_member.birth_date IS 'PII:direct';
COMMENT ON COLUMN household_request_member.national_id IS 'PII:direct';
COMMENT ON COLUMN household_request_member.hometown IS 'PII:indirect';

-- No DELETE for sa_app on business tables (data-model §7).
GRANT SELECT, INSERT, UPDATE ON household_request, household_request_member TO sa_app;
