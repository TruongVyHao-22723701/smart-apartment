-- Up Migration
-- D-135: Web Push, opt-in, as the external channel of FR-NTF-05. Only three topics (own ticket update, fee/debt
-- reminder, urgent alert). Additive on the DBML: `announcement.push_topic`, `push_subscription`, `push_message`.
-- No notice text, name or amount is stored here (D-022).

-- A fee or urgent notice is pushed by its kind; the debt reminder of PAY is a `general` notice, so it says so.
ALTER TABLE announcement
  ADD COLUMN push_topic varchar(20)
    CONSTRAINT announcement_push_topic_check CHECK (push_topic IN ('debt'));
COMMENT ON COLUMN announcement.push_topic IS 'D-135: đánh dấu thông báo nhắc nợ (kind general) được gửi Web Push; phí/khẩn xác định theo kind.';

CREATE TABLE push_subscription (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES user_account (id),
  person_id bigint NOT NULL REFERENCES person (id),
  endpoint varchar(1000) NOT NULL
    CONSTRAINT push_subscription_endpoint_check CHECK (endpoint LIKE 'https://%'),
  p256dh varchar(100) NOT NULL,
  auth varchar(50) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT push_subscription_endpoint_key UNIQUE (endpoint)
);
COMMENT ON TABLE push_subscription IS 'D-135: đăng ký Web Push do người dùng tự bật; thu hồi (revoked_at, không xóa dòng) khi tắt, khi dịch vụ push báo hết hạn hoặc khi hết quan hệ cư trú.';
COMMENT ON COLUMN push_subscription.endpoint IS 'SECRET: URL năng lực của dịch vụ push; không ghi log';
CREATE INDEX push_subscription_person_idx ON push_subscription (person_id);
CREATE INDEX push_subscription_user_idx ON push_subscription (user_id);

-- Outbox of ticket updates (a notice uses `notice_delivery`): "Gửi lỗi" is `failed`, retried by `ntf.push`.
CREATE TABLE push_message (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id bigint NOT NULL REFERENCES person (id),
  ticket_id bigint NOT NULL REFERENCES ticket (id),
  status delivery_status NOT NULL DEFAULT 'queued',
  attempts smallint NOT NULL DEFAULT 0 CONSTRAINT push_message_attempts_check CHECK (attempts >= 0),
  last_error varchar(300),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  CONSTRAINT push_message_status_check CHECK (status IN ('queued', 'sent', 'failed')),
  CONSTRAINT push_message_sent_check CHECK (status <> 'sent' OR sent_at IS NOT NULL)
);
COMMENT ON TABLE push_message IS 'D-135, FR-NTF-05: bản gửi Web Push cho cập nhật ticket của người báo; chỉ id và trạng thái.';
COMMENT ON COLUMN push_message.last_error IS 'Mã lỗi ngắn của kênh, không chứa PII hay endpoint';

-- No DELETE (data-model §7): a revoked row stays and may be turned on again by its device.
GRANT SELECT, INSERT ON push_subscription TO sa_app;
GRANT UPDATE (user_id, person_id, p256dh, auth, created_at, revoked_at) ON push_subscription TO sa_app;
GRANT SELECT, INSERT ON push_message TO sa_app;
GRANT UPDATE (status, attempts, last_error, sent_at) ON push_message TO sa_app;
