-- Up Migration
-- D-127: the only additional privilege is updating the retention deadline.
-- Keep sa_retention and its row guard unchanged; never grant table-level UPDATE.
GRANT UPDATE (retention_until) ON file_object TO sa_app;

COMMENT ON COLUMN file_object.retention_until IS
  'Ngày đầu tiên được dọn (<= ngày Việt Nam hiện tại); NULL = giữ. Tệp chưa gắn: ceil tới đầu ngày Việt Nam của thời điểm upload + 24 giờ. Claim reset NULL trong cùng transaction với chứng từ.';
