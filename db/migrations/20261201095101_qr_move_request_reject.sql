-- Up Migration
-- QA-26 (FR-QR-05): staff reject a pending move/construction request with a reason. The reason has its own
-- column: `note` is the resident's text and is never overwritten. A rejected request never gets a pass.
ALTER TABLE move_request ADD COLUMN reject_reason varchar(300);
ALTER TABLE move_request ADD CONSTRAINT move_request_reject_reason_check CHECK (
  (status = 'rejected') = (reject_reason IS NOT NULL)
  AND (reject_reason IS NULL OR length(btrim(reject_reason)) > 0)
);
COMMENT ON COLUMN move_request.reject_reason IS 'Lý do từ chối do nhân sự nhập (văn bản tự do, có thể chứa PII gián tiếp).';

GRANT UPDATE (reject_reason) ON move_request TO sa_app;
