-- Up Migration
-- CR-004 (D-107): forced password change after an admin reset or on a new account.
-- DEFAULT false keeps every existing row (and the synthetic seed, Q6) unflagged.

ALTER TABLE user_account ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN user_account.must_change_password IS 'CR-004: bật khi Quản trị HT đặt lại mật khẩu hoặc tạo tài khoản; khi bật chỉ được đổi mật khẩu/đăng xuất/xem phiên';
