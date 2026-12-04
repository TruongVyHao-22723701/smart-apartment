-- Up Migration
-- PAY-01: VietQR payment through SePay (CR-006, FR-PAY-19…23; D-123, D-165, D-166; kickoff-review §C.5).
-- payment_intent: what the resident is asked to transfer (unit, period, amount, a short unique code, expiry).
-- provider_event: every incoming transfer the provider reported, stored before any matching (UNIQUE per provider
-- transaction id, so a repeated webhook does nothing). payment_gateway_setting: the Live switch (system admin only,
-- audited). Matching and resolution write payment_txn through the normal ledger path; nothing here is money by itself.

CREATE TABLE payment_intent (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id bigint NOT NULL,
  building_id bigint NOT NULL,
  period_id bigint NOT NULL REFERENCES billing_period (id),
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0),
  code varchar(20) NOT NULL,
  provider varchar(20) NOT NULL CHECK (provider IN ('mock', 'sepay_sandbox', 'sepay_live')),
  status varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'superseded')),
  expires_at timestamptz NOT NULL,
  marked_sent_at timestamptz,
  paid_txn_id bigint REFERENCES payment_txn (id),
  paid_at timestamptz,
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_intent_code_key UNIQUE (code),
  CONSTRAINT payment_intent_unit_building_fkey FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT payment_intent_paid_check CHECK ((status = 'paid') = (paid_txn_id IS NOT NULL))
);
-- One open intent per unit and period: a new amount supersedes the old one.
CREATE UNIQUE INDEX payment_intent_open_key ON payment_intent (unit_id, period_id) WHERE status = 'pending';
CREATE INDEX payment_intent_unit_idx ON payment_intent (unit_id, created_at);
COMMENT ON TABLE payment_intent IS 'FR-PAY-19 (CR-006): yêu cầu chuyển khoản VietQR theo thông báo phí của một kỳ. code = nội dung chuyển khoản duy nhất. marked_sent_at chỉ là hiển thị "đang chờ xác nhận", không ghi thu.';
COMMENT ON COLUMN payment_intent.code IS 'Mã chuyển khoản: tiền tố + 8 ký tự chữ/số, không gồm ký tự dễ nhầm';

CREATE TABLE provider_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider varchar(20) NOT NULL CHECK (provider IN ('mock', 'sepay_sandbox', 'sepay_live')),
  provider_txn_id varchar(64) NOT NULL,
  amount_vnd bigint NOT NULL CHECK (amount_vnd > 0),
  account_tail varchar(4) NOT NULL,
  code varchar(40),
  reference_code varchar(100),
  transaction_date varchar(30),
  payload jsonb NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'matched', 'exception', 'resolved', 'dismissed')),
  exception_reason varchar(30),
  intent_id bigint REFERENCES payment_intent (id),
  building_id bigint REFERENCES building (id),
  txn_id bigint REFERENCES payment_txn (id),
  resolved_by bigint REFERENCES user_account (id),
  resolved_at timestamptz,
  resolve_note text,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_event_txn_key UNIQUE (provider, provider_txn_id),
  CONSTRAINT provider_event_txn_once_key UNIQUE (txn_id),
  CONSTRAINT provider_event_exception_check CHECK ((status = 'exception') <= (exception_reason IS NOT NULL))
);
CREATE INDEX provider_event_status_idx ON provider_event (status, building_id, id);
COMMENT ON TABLE provider_event IS 'FR-PAY-20 (CR-006): giao dịch tiền vào do nhà cung cấp báo, ghi thô trước khi khớp. Không lưu số tài khoản đầy đủ; nội dung chuyển khoản không có mã thanh toán bị che (D-022).';
COMMENT ON COLUMN provider_event.payload IS 'PII:indirect; payload đã bỏ số tài khoản, nội dung chỉ giữ khi có mã thanh toán';

-- Only the matching/resolution columns change, and only away from 'received' or 'exception'.
CREATE FUNCTION provider_event_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status NOT IN ('received', 'exception') THEN
    RAISE EXCEPTION 'provider_event % is final (%)', OLD.id, OLD.status USING ERRCODE = '23514';
  END IF;
  IF NEW.provider <> OLD.provider OR NEW.provider_txn_id <> OLD.provider_txn_id
     OR NEW.amount_vnd <> OLD.amount_vnd OR NEW.payload <> OLD.payload THEN
    RAISE EXCEPTION 'provider_event % raw data is append-only', OLD.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER provider_event_guard BEFORE UPDATE ON provider_event
  FOR EACH ROW EXECUTE FUNCTION provider_event_guard();

CREATE TABLE payment_gateway_setting (
  id smallint PRIMARY KEY CHECK (id = 1),
  live_enabled boolean NOT NULL DEFAULT false,
  system_user_id bigint NOT NULL REFERENCES user_account (id),
  updated_by bigint REFERENCES user_account (id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- The account automatic receipts are recorded as (FR-PAY-21, actor PAYMENT_GATEWAY): disabled, with a hash no
-- password matches, so it can never log in; it holds no role.
WITH p AS (
  INSERT INTO person (full_name) VALUES ('Cổng thanh toán (hệ thống)') RETURNING id
), u AS (
  INSERT INTO user_account (person_id, login_id, password_hash, status)
  SELECT id, 'system.payment_gateway', '!system-account-no-login', 'disabled' FROM p RETURNING id
)
INSERT INTO payment_gateway_setting (id, live_enabled, system_user_id) SELECT 1, false, id FROM u;
COMMENT ON TABLE payment_gateway_setting IS 'D-166: công tắc Live (tiền thật) của cổng thanh toán; mặc định tắt, chỉ Quản trị HT đổi, có audit.';

GRANT SELECT, INSERT ON payment_intent, provider_event TO sa_app;
GRANT UPDATE (status, marked_sent_at, paid_txn_id, paid_at) ON payment_intent TO sa_app;
GRANT UPDATE (status, exception_reason, intent_id, building_id, txn_id, resolved_by, resolved_at, resolve_note)
  ON provider_event TO sa_app;
GRANT SELECT ON payment_gateway_setting TO sa_app;
GRANT UPDATE (live_enabled, updated_by, updated_at) ON payment_gateway_setting TO sa_app;

