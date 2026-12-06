-- Up Migration
-- D-171 (nhận xét GVHD): thông báo cá nhân trong ứng dụng khi có việc đổi trạng thái (cư trú, phản ánh, thanh toán,
-- khách ra vào). Chỉ THÊM bảng. Mỗi dòng thuộc đúng một tài khoản; `title`/`body` không chứa PII của người khác
-- (D-022) và không chứa số CCCD.

CREATE TABLE user_notification (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES user_account (id),
  kind varchar(40) NOT NULL CONSTRAINT user_notification_kind_check CHECK (kind ~ '^[a-z][a-z_]*$'),
  title varchar(200) NOT NULL,
  body varchar(1000) NOT NULL,
  -- Đường dẫn nội bộ của web (bắt đầu bằng một dấu "/"), không nhận URL ngoài.
  link varchar(300)
    CONSTRAINT user_notification_link_check CHECK (link ~ '^/([^/\\].*)?$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
COMMENT ON TABLE user_notification IS 'D-171: thông báo cá nhân trong ứng dụng; chỉ chủ tài khoản đọc; không xóa dòng.';
CREATE INDEX user_notification_user_idx ON user_notification (user_id, id DESC);
CREATE INDEX user_notification_unread_idx ON user_notification (user_id) WHERE read_at IS NULL;

GRANT SELECT, INSERT ON user_notification TO sa_app;
GRANT UPDATE (read_at) ON user_notification TO sa_app;
