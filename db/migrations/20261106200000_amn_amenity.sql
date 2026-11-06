-- Up Migration
-- T08-S12-1…3: AMN (FR-AMN-01…09): amenity catalogue, rule versions (append-only), bookings, slot load.
-- No fee/deposit column on purpose (FR-AMN-06). Slot mode is guarded by EXCLUDE (INV-11); capacity mode by a
-- conditional UPDATE on amenity_slot_load (seq-02).
CREATE TYPE booking_mode AS ENUM ('slot', 'capacity', 'none');
CREATE TYPE booking_status AS ENUM ('requested', 'confirmed', 'cancelled', 'rejected', 'completed', 'no_show');

CREATE TABLE amenity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES project (id),
  building_id bigint REFERENCES building (id),
  name varchar(200) NOT NULL,
  open_state varchar(20) NOT NULL DEFAULT 'open'
    CONSTRAINT amenity_open_state_check CHECK (open_state IN ('open', 'maintenance')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amenity_project_name_key UNIQUE (project_id, name)
);
COMMENT ON TABLE amenity IS 'FR-AMN-01, 08. Danh mục ban đầu rỗng (SR-08). building_id null = dùng chung toàn dự án.';

CREATE TABLE amenity_rule (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  amenity_id bigint NOT NULL REFERENCES amenity (id),
  effective_from date NOT NULL,
  mode booking_mode NOT NULL,
  open_time time,
  close_time time,
  slot_minutes smallint CONSTRAINT amenity_rule_slot_minutes_check CHECK (slot_minutes IS NULL OR slot_minutes > 0),
  capacity integer CONSTRAINT amenity_rule_capacity_check CHECK (capacity IS NULL OR capacity > 0),
  quota_count integer CONSTRAINT amenity_rule_quota_count_check CHECK (quota_count IS NULL OR quota_count > 0),
  quota_period varchar(10) CONSTRAINT amenity_rule_quota_period_check CHECK (quota_period IS NULL OR quota_period IN ('week', 'month')),
  buffer_minutes smallint NOT NULL DEFAULT 0 CONSTRAINT amenity_rule_buffer_check CHECK (buffer_minutes >= 0),
  requires_approval boolean NOT NULL DEFAULT false,
  cancel_before_minutes integer CONSTRAINT amenity_rule_cancel_check CHECK (cancel_before_minutes IS NULL OR cancel_before_minutes >= 0),
  noshow_threshold integer CONSTRAINT amenity_rule_noshow_check CHECK (noshow_threshold IS NULL OR noshow_threshold > 0),
  rules_text text,
  created_by bigint REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amenity_rule_effective_key UNIQUE (amenity_id, effective_from),
  CONSTRAINT amenity_rule_bookable_check CHECK (
    mode = 'none' OR (open_time IS NOT NULL AND close_time IS NOT NULL AND slot_minutes IS NOT NULL AND close_time > open_time)
  ),
  CONSTRAINT amenity_rule_capacity_mode_check CHECK (mode <> 'capacity' OR capacity IS NOT NULL),
  CONSTRAINT amenity_rule_quota_pair_check CHECK ((quota_count IS NULL) = (quota_period IS NULL))
);
COMMENT ON TABLE amenity_rule IS '[APPEND-ONLY] Cấu hình có ngày hiệu lực (FR-AMN-01, FR-CFG-01).';
SELECT sa_make_append_only('amenity_rule');

CREATE TABLE amenity_booking (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  amenity_id bigint NOT NULL REFERENCES amenity (id),
  residency_id bigint NOT NULL REFERENCES residency (id),
  unit_id bigint NOT NULL REFERENCES unit (id),
  building_id bigint NOT NULL REFERENCES building (id),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  slot_exclusive boolean NOT NULL,
  blocked_range tstzrange NOT NULL,
  guests smallint NOT NULL DEFAULT 0 CONSTRAINT amenity_booking_guests_check CHECK (guests >= 0),
  status booking_status NOT NULL DEFAULT 'requested',
  quota_consumed boolean NOT NULL DEFAULT true,
  rule_id bigint NOT NULL REFERENCES amenity_rule (id),
  slot_start timestamptz NOT NULL,
  cancelled_at timestamptz,
  cancel_reason varchar(40),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amenity_booking_unit_building_fkey FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT amenity_booking_time_check CHECK (end_at > start_at),
  CONSTRAINT amenity_booking_no_overlap EXCLUDE USING gist (amenity_id WITH =, blocked_range WITH &&)
    WHERE (slot_exclusive AND status IN ('requested', 'confirmed'))
);
COMMENT ON TABLE amenity_booking IS 'FR-AMN-02…07. Không có cột phí/cọc (FR-AMN-06). slot_start = đầu ô giờ (khóa của amenity_slot_load).';
CREATE INDEX amenity_booking_amenity_start_idx ON amenity_booking (amenity_id, start_at);
CREATE INDEX amenity_booking_residency_start_idx ON amenity_booking (residency_id, start_at);
CREATE INDEX amenity_booking_unit_start_idx ON amenity_booking (unit_id, start_at);
CREATE INDEX amenity_booking_open_end_idx ON amenity_booking (end_at) WHERE status IN ('requested', 'confirmed');

CREATE TABLE amenity_slot_load (
  amenity_id bigint NOT NULL REFERENCES amenity (id),
  slot_start timestamptz NOT NULL,
  booked integer NOT NULL DEFAULT 0,
  capacity integer NOT NULL,
  PRIMARY KEY (amenity_id, slot_start),
  CONSTRAINT amenity_slot_load_range_check CHECK (booked >= 0 AND booked <= capacity)
);
COMMENT ON TABLE amenity_slot_load IS 'Chế độ sức chứa: UPDATE … SET booked = booked + n WHERE booked + n <= capacity RETURNING; 0 hàng = hết chỗ.';

GRANT SELECT, INSERT ON amenity_rule TO sa_app;
GRANT SELECT, INSERT ON amenity, amenity_booking, amenity_slot_load TO sa_app;
GRANT UPDATE (open_state) ON amenity TO sa_app;
GRANT UPDATE (status, quota_consumed, cancelled_at, cancel_reason) ON amenity_booking TO sa_app;
GRANT UPDATE (booked) ON amenity_slot_load TO sa_app;
