-- Up Migration
-- T08-S04-1..3: announcement, notice_delivery, staff_alert (NTF). Columns, defaults and the unique
-- indexes follow docs/design/dbml/smart-apartment.dbml (Table announcement / notice_delivery /
-- staff_alert; Enum announcement_scope, delivery_status). Added on top of it (PROPOSAL, no new column):
-- foreign keys, CHECKs that tie scope and status to their fields, and column-level UPDATE grants.
-- staff_alert.kind also accepts notice_unread (D-118 brief S04 Q6; the column is varchar).

CREATE TYPE announcement_scope AS ENUM ('project', 'building', 'floor', 'unit');
CREATE TYPE delivery_status AS ENUM ('queued', 'sent', 'delivered', 'read', 'failed');

CREATE TABLE announcement (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind varchar(20) NOT NULL
    CONSTRAINT announcement_kind_check CHECK (kind IN ('general', 'urgent', 'fee', 'adjustment', 'correction')),
  scope announcement_scope NOT NULL,
  building_id bigint REFERENCES building (id),
  floor smallint,
  unit_id bigint,
  title varchar(200) NOT NULL,
  body text NOT NULL,
  fee_notice_id bigint,
  corrects_announcement_id bigint REFERENCES announcement (id),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz,
  status varchar(20) NOT NULL DEFAULT 'draft'
    CONSTRAINT announcement_status_check
    CHECK (status IN ('draft', 'pending_approval', 'published', 'expired', 'withdrawn')),
  paper_posted_at timestamptz,
  paper_posted_by bigint REFERENCES user_account (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- A unit-scope notice also stores the unit's building, and the pair must exist in unit.
  CONSTRAINT announcement_unit_building_fkey
    FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT announcement_scope_check CHECK (
    (scope = 'project' AND building_id IS NULL AND floor IS NULL AND unit_id IS NULL)
    OR (scope = 'building' AND building_id IS NOT NULL AND floor IS NULL AND unit_id IS NULL)
    OR (scope = 'floor' AND building_id IS NOT NULL AND floor IS NOT NULL AND unit_id IS NULL)
    OR (scope = 'unit' AND building_id IS NOT NULL AND unit_id IS NOT NULL AND floor IS NULL)
  ),
  CONSTRAINT announcement_valid_range_check CHECK (valid_until IS NULL OR valid_until > valid_from),
  CONSTRAINT announcement_published_check
    CHECK (status NOT IN ('published', 'expired') OR published_at IS NOT NULL),
  CONSTRAINT announcement_correction_check
    CHECK ((kind = 'correction') = (corrects_announcement_id IS NOT NULL))
);
COMMENT ON TABLE announcement IS 'FR-NTF-01..08. Thông báo phí qua duyệt FR-FEE-07; thông báo chung duyệt BQL (approval_request, subject announcement).';
COMMENT ON COLUMN announcement.building_id IS 'null = cấp dự án (AF-013); với phạm vi căn là tòa của căn';
CREATE INDEX announcement_building_status_idx ON announcement (building_id, status, valid_from);
CREATE INDEX announcement_corrects_idx ON announcement (corrects_announcement_id)
  WHERE corrects_announcement_id IS NOT NULL;

CREATE TABLE notice_delivery (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  announcement_id bigint NOT NULL REFERENCES announcement (id),
  residency_id bigint NOT NULL REFERENCES residency (id),
  person_id bigint NOT NULL REFERENCES person (id),
  building_id bigint NOT NULL REFERENCES building (id),
  channel varchar(20) NOT NULL
    CONSTRAINT notice_delivery_channel_check CHECK (channel IN ('in_app', 'sim_external')),
  status delivery_status NOT NULL DEFAULT 'queued',
  attempts smallint NOT NULL DEFAULT 0 CONSTRAINT notice_delivery_attempts_check CHECK (attempts >= 0),
  last_error varchar(300),
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  CONSTRAINT notice_delivery_read_check CHECK (status <> 'read' OR read_at IS NOT NULL),
  CONSTRAINT notice_delivery_sent_check
    CHECK (status NOT IN ('sent', 'delivered', 'read') OR sent_at IS NOT NULL)
);
COMMENT ON TABLE notice_delivery IS 'FR-NTF-03..05: Đã gửi khác Đã đọc, theo từng người nhận (BR-732). Người nhận chụp lúc phát hành. Thử lại: status IN (queued, failed) AND attempts < max_delivery_attempts (mặc định 5, brief S04 Q2).';
COMMENT ON COLUMN notice_delivery.last_error IS 'Mã lỗi ngắn của kênh, không chứa PII';
CREATE UNIQUE INDEX notice_delivery_recipient_uq ON notice_delivery (announcement_id, residency_id, channel);
CREATE INDEX notice_delivery_person_idx ON notice_delivery (person_id, status);
CREATE INDEX notice_delivery_retry_idx ON notice_delivery (status, attempts)
  WHERE status IN ('queued', 'failed');

CREATE TABLE staff_alert (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES user_account (id),
  building_id bigint REFERENCES building (id),
  kind varchar(40) NOT NULL
    CONSTRAINT staff_alert_kind_check CHECK (kind IN (
      'ticket_overdue', 'urgent_report', 'ai_urgent_hint', 'maintenance_overdue',
      'residency_review_due', 'booking_debt_warning', 'notice_unread'
    )),
  object_type varchar(40) NOT NULL,
  object_id bigint NOT NULL,
  dedupe_key varchar(150) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
COMMENT ON TABLE staff_alert IS 'AF-011 (PROPOSAL): cảnh báo cho nhân viên. Chỉ id + loại, không PII/nội dung. Đọc qua GET /me/alerts (chỉ dòng của người gọi). Cho phép UPDATE read_at.';
COMMENT ON COLUMN staff_alert.building_id IS 'null = cấp dự án (chỉ người nhận vai trò global, AF-013)';
COMMENT ON COLUMN staff_alert.dedupe_key IS 'kind:object_type:object_id:slot:user_id';
CREATE INDEX staff_alert_user_idx ON staff_alert (user_id, read_at, created_at);
CREATE INDEX staff_alert_object_idx ON staff_alert (object_type, object_id);

-- No DELETE anywhere (data-model §7). UPDATE only on the columns a flow changes.
GRANT SELECT, INSERT ON announcement, notice_delivery, staff_alert TO sa_app;
GRANT UPDATE (status, published_at, paper_posted_at, paper_posted_by) ON announcement TO sa_app;
GRANT UPDATE (status, attempts, last_error, sent_at, delivered_at, read_at) ON notice_delivery TO sa_app;
GRANT UPDATE (read_at) ON staff_alert TO sa_app;
