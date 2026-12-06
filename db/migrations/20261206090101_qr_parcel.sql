-- G8 (D-175): parcels and deliveries held at the lobby. The guard or CSKH records them for a unit, the resident gets a
-- pickup code, the guard hands over against the code. No sender name is stored (D-022); the receiver name is entered
-- at hand-over only.
CREATE TABLE parcel (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  unit_id bigint NOT NULL REFERENCES unit (id),
  description varchar(200) NOT NULL,
  pickup_code char(6) NOT NULL CONSTRAINT parcel_code_check CHECK (pickup_code ~ '^[0-9]{6}$'),
  status varchar(12) NOT NULL DEFAULT 'waiting' CONSTRAINT parcel_status_check CHECK (status IN ('waiting', 'delivered')),
  received_by bigint NOT NULL REFERENCES user_account (id),
  received_at timestamptz NOT NULL,
  delivered_by bigint REFERENCES user_account (id),
  delivered_at timestamptz,
  receiver_name varchar(120),
  last_reminded_at timestamptz,
  CONSTRAINT parcel_unit_building_fkey FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT parcel_delivered_check CHECK ((status = 'delivered') = (delivered_at IS NOT NULL))
);
COMMENT ON TABLE parcel IS 'G8: bưu phẩm tại sảnh. waiting -> delivered (bảo vệ giao theo mã nhận). Không lưu tên người gửi.';
COMMENT ON COLUMN parcel.receiver_name IS 'G8: tên người đến nhận (PII trực tiếp), nhập lúc giao.';
CREATE INDEX parcel_building_status_idx ON parcel (building_id, status, id DESC);
CREATE INDEX parcel_unit_idx ON parcel (unit_id, id DESC);
CREATE UNIQUE INDEX parcel_open_code_key ON parcel (building_id, pickup_code) WHERE status = 'waiting';

GRANT SELECT, INSERT ON parcel TO sa_app;
GRANT UPDATE (status, delivered_by, delivered_at, receiver_name, last_reminded_at) ON parcel TO sa_app;

-- D-022: the receiver name is direct PII; sa_retention blanks it 12 months after hand-over (no other column, no delete).
GRANT SELECT (id, delivered_at, receiver_name) ON parcel TO sa_retention;
GRANT UPDATE (receiver_name) ON parcel TO sa_retention;
