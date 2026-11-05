-- Up Migration
-- T08-S09-1…4: TKT (FR-TKT-01…10): ticket, status history (append-only), work order, contractor record.
-- `attachment` already exists (files). WO status holds only approved values: on_hold/cancelled wait for CR-002.
CREATE TYPE ticket_status AS ENUM (
  'new', 'triaged', 'assigned', 'in_progress', 'waiting_material', 'pending_confirm', 'closed', 'reopened'
);
CREATE TYPE ticket_scope AS ENUM ('internal', 'warranty', 'common', 'outside');
CREATE TYPE wo_status AS ENUM ('assigned', 'in_progress', 'submitted', 'confirmed');

CREATE TABLE ticket (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  unit_id bigint REFERENCES unit (id),
  location_text varchar(300),
  reporter_residency_id bigint REFERENCES residency (id),
  entered_by bigint REFERENCES user_account (id),
  description text NOT NULL,
  category varchar(40),
  priority_selected varchar(20)
    CONSTRAINT ticket_priority_selected_check CHECK (priority_selected IN ('urgent', 'high', 'normal')),
  priority varchar(20)
    CONSTRAINT ticket_priority_check CHECK (priority IN ('urgent', 'high', 'normal')),
  scope ticket_scope,
  status ticket_status NOT NULL DEFAULT 'new',
  parent_ticket_id bigint REFERENCES ticket (id),
  incident_id bigint,
  external_party text,
  due_at timestamptz,
  waiting_reason text,
  waiting_until timestamptz,
  confirm_deadline_at timestamptz,
  reopen_until timestamptz,
  closed_reason varchar(50),
  handover_checked_by bigint REFERENCES user_account (id),
  handover_checked_at timestamptz,
  assign_approved_by bigint REFERENCES user_account (id),
  row_version integer NOT NULL DEFAULT 1,
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_reporter_check CHECK (reporter_residency_id IS NOT NULL OR entered_by IS NOT NULL),
  CONSTRAINT ticket_parent_check CHECK (parent_ticket_id IS NULL OR parent_ticket_id <> id),
  CONSTRAINT ticket_waiting_check CHECK (status <> 'waiting_material' OR waiting_reason IS NOT NULL),
  CONSTRAINT ticket_closed_check CHECK (status <> 'closed' OR closed_reason IS NOT NULL)
);
COMMENT ON TABLE ticket IS 'FR-TKT-01..09. description là văn bản tự do, có thể chứa PII (không ghi vào audit/log). Lịch sử trạng thái ở ticket_status_history.';
COMMENT ON COLUMN ticket.waiting_until IS 'Ngày dự kiến có vật tư (EX-702)';
COMMENT ON COLUMN ticket.row_version IS 'ETag của PATCH (API-05, PROPOSAL)';
CREATE INDEX ticket_building_status_due_idx ON ticket (building_id, status, due_at);
CREATE INDEX ticket_unit_idx ON ticket (unit_id);
CREATE INDEX ticket_parent_idx ON ticket (parent_ticket_id);
CREATE INDEX ticket_confirm_deadline_idx ON ticket (confirm_deadline_at) WHERE status = 'pending_confirm';

CREATE TABLE ticket_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id bigint NOT NULL REFERENCES ticket (id),
  from_status ticket_status,
  to_status ticket_status NOT NULL,
  actor_id bigint REFERENCES user_account (id),
  reason text,
  at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE ticket_status_history IS '[APPEND-ONLY] FR-TKT-04..06. actor_id null = hệ thống (tự đóng).';
CREATE INDEX ticket_status_history_ticket_idx ON ticket_status_history (ticket_id, at);
SELECT sa_make_append_only('ticket_status_history');

CREATE TABLE work_order (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  ticket_id bigint REFERENCES ticket (id),
  maintenance_task_id bigint,
  assignee_id bigint NOT NULL REFERENCES user_account (id),
  shift varchar(20),
  status wo_status NOT NULL DEFAULT 'assigned',
  result text,
  before_file_id bigint REFERENCES file_object (id),
  after_file_id bigint REFERENCES file_object (id),
  qr_exception boolean NOT NULL DEFAULT false,
  qr_exception_confirmed_by bigint REFERENCES user_account (id),
  confirmed_by bigint REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT work_order_target_check CHECK (ticket_id IS NOT NULL OR maintenance_task_id IS NOT NULL)
);
COMMENT ON TABLE work_order IS 'FR-TKT-03, FR-MNT-03..05. on_hold/cancelled và cột hủy chờ CR-002 (không có ở đây).';
CREATE INDEX work_order_assignee_idx ON work_order (assignee_id, status);
CREATE INDEX work_order_ticket_idx ON work_order (ticket_id);
CREATE INDEX work_order_task_idx ON work_order (maintenance_task_id);

CREATE TABLE contractor_record (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  work_order_id bigint REFERENCES work_order (id),
  ticket_id bigint REFERENCES ticket (id),
  contractor_name varchar(200) NOT NULL,
  report_file_id bigint NOT NULL REFERENCES file_object (id),
  entered_by bigint NOT NULL REFERENCES user_account (id),
  entered_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contractor_record_target_check CHECK (work_order_id IS NOT NULL OR ticket_id IS NOT NULL)
);
COMMENT ON TABLE contractor_record IS 'FR-MNT-09, FR-TKT-03: nhà thầu không có tài khoản, BQL nhập hộ. contractor_name: PII business.';
CREATE INDEX contractor_record_ticket_idx ON contractor_record (ticket_id);

-- No DELETE anywhere (data-model §7). UPDATE only on the columns a flow changes.
GRANT SELECT, INSERT ON ticket, ticket_status_history, work_order, contractor_record TO sa_app;
GRANT UPDATE (location_text, category, priority, scope, status, parent_ticket_id, external_party, due_at,
  waiting_reason, waiting_until, confirm_deadline_at, reopen_until, closed_reason, handover_checked_by,
  handover_checked_at, assign_approved_by, incident_id, row_version) ON ticket TO sa_app;
GRANT UPDATE (status, result, before_file_id, after_file_id, confirmed_by, assignee_id, shift) ON work_order TO sa_app;

-- Deadline keys (FR-TKT-04/05/06, BR-706/707, EX-703): placeholders until O-11 is answered; code falls back to them.
INSERT INTO config_key (param_key, category, requires_approval, basis_required, scope_level) VALUES
  ('ticket.sla_urgent', 'deadline', true, false, 'project'),
  ('ticket.sla_high', 'deadline', true, false, 'project'),
  ('ticket.sla_normal', 'deadline', true, false, 'project'),
  ('ticket.reopen_window', 'deadline', true, false, 'project'),
  ('ticket.autoclose_after', 'deadline', true, false, 'project');
