-- Up Migration
-- T08-S14-2: move_request (FR-QR-05) and the foreign key of access_pass.move_request_id.
-- A resident asks for a move/construction slot; staff approve in one transaction that also issues the pass.
CREATE TABLE move_request (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  residency_id bigint NOT NULL REFERENCES residency (id),
  unit_id bigint NOT NULL REFERENCES unit (id),
  building_id bigint NOT NULL REFERENCES building (id),
  kind pass_kind NOT NULL CONSTRAINT move_request_kind_check CHECK (kind IN ('move', 'construction')),
  planned_date date NOT NULL,
  shift varchar(20) NOT NULL DEFAULT 'all_day' CONSTRAINT move_request_shift_check CHECK (shift IN ('morning', 'afternoon', 'all_day')),
  gate_id bigint,
  status approval_status NOT NULL DEFAULT 'pending',
  note text,
  decided_by bigint REFERENCES user_account (id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT move_request_unit_building_fkey FOREIGN KEY (unit_id, building_id) REFERENCES unit (id, building_id),
  CONSTRAINT move_request_gate_fkey FOREIGN KEY (gate_id, building_id) REFERENCES gate (id, building_id),
  CONSTRAINT move_request_decided_check CHECK ((status IN ('approved', 'rejected')) = (decided_at IS NOT NULL))
);
COMMENT ON TABLE move_request IS 'FR-QR-05. pending -> approved (BQL/Hành chính, cấp access_pass cùng giao dịch) hoặc cancelled (ResidencyEnded). Chưa duyệt không có QR.';
COMMENT ON COLUMN move_request.note IS 'Nội dung yêu cầu (văn bản tự do, có thể chứa PII gián tiếp).';
CREATE INDEX move_request_unit_idx ON move_request (unit_id, status);
CREATE INDEX move_request_building_date_idx ON move_request (building_id, planned_date) WHERE status IN ('pending', 'approved');
CREATE INDEX move_request_residency_idx ON move_request (residency_id) WHERE status = 'pending';

ALTER TABLE access_pass
  ADD CONSTRAINT access_pass_move_request_fkey FOREIGN KEY (move_request_id) REFERENCES move_request (id);
-- At most one pass per request (a repeated approve cannot issue a second).
CREATE UNIQUE INDEX access_pass_move_request_key ON access_pass (move_request_id) WHERE move_request_id IS NOT NULL;

GRANT SELECT, INSERT ON move_request TO sa_app;
GRANT UPDATE (status, gate_id, decided_by, decided_at) ON move_request TO sa_app;
