-- Up Migration
-- D-171 (user decision 06/12/2026): CCCD images of a REJECTED household request are deleted 30 days after
-- the rejection; the row, the reason and the audit trail stay. Only ADDS one nullable column.
-- The content is removed by the FILES retention sweep (retention_until is set at rejection); this column
-- records that the images are gone ("ảnh đã xóa theo thời hạn lưu"). No new grant: sa_app already
-- holds table-level UPDATE on household_request_member.

ALTER TABLE household_request_member
  ADD COLUMN id_images_deleted_at timestamptz;
COMMENT ON COLUMN household_request_member.id_images_deleted_at IS
  'Thời điểm ảnh CCCD bị xóa theo thời hạn lưu (30 ngày sau khi hồ sơ bị từ chối); NULL = chưa xóa hoặc không có ảnh.';
-- Requests rejected before this change keep no deadline (claimed files have retention_until NULL): start
-- the same 30-day period from their rejection, so no rejected request keeps its images for ever.
UPDATE file_object f
   SET retention_until = ((r.decided_at AT TIME ZONE 'Asia/Ho_Chi_Minh' + interval '30 days'
                           - interval '1 microsecond')::date + 1)
  FROM household_request_member m
  JOIN household_request r ON r.id = m.request_id
 WHERE r.status = 'rejected'
   AND r.decided_at IS NOT NULL
   AND f.id IN (m.id_front_file_id, m.id_back_file_id)
   AND f.deleted_at IS NULL
   AND f.retention_until IS NULL;

CREATE INDEX household_member_pending_purge_idx ON household_request_member (request_id)
  WHERE id_images_deleted_at IS NULL AND (id_front_file_id IS NOT NULL OR id_back_file_id IS NOT NULL);
