-- Up Migration
-- T08-S11-1/2: MNT (FR-MNT-01…09): asset catalogue, checklist templates, maintenance plans (BQL then BQT approval),
-- generated tasks, checklist results. `master_data_change` (platform) holds the asset change requests (CR-001, D-077).
-- `asset_qr` is S15. `work_order` and `contractor_record` already exist (TKT); only the missing FK is added here.
CREATE TYPE task_status AS ENUM ('due', 'assigned', 'submitted', 'done', 'overdue');

CREATE TABLE master_data_change (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  object_type varchar(20) NOT NULL CONSTRAINT master_data_change_type_check CHECK (object_type IN ('asset', 'meter', 'gate')),
  object_id bigint,
  building_id bigint NOT NULL REFERENCES building (id),
  action varchar(10) NOT NULL CONSTRAINT master_data_change_action_check CHECK (action IN ('create', 'update', 'end')),
  proposed jsonb NOT NULL,
  status approval_status NOT NULL DEFAULT 'pending',
  requested_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT master_data_change_object_check CHECK (action = 'create' OR object_id IS NOT NULL)
);
COMMENT ON TABLE master_data_change IS 'CR-001, D-073, D-077: đề nghị đổi danh mục thiết bị/đồng hồ/cổng; duyệt qua approval_request (asset_change, meter_change, gate_change). object_id null khi tạo mới đến khi được duyệt.';
CREATE INDEX master_data_change_type_status_idx ON master_data_change (object_type, status);
GRANT SELECT, INSERT ON master_data_change TO sa_app;
GRANT UPDATE (status, object_id) ON master_data_change TO sa_app;

CREATE TABLE asset (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  area varchar(100),
  code varchar(40) NOT NULL,
  name varchar(200) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  ended_on date,
  CONSTRAINT asset_building_code_key UNIQUE (building_id, code),
  CONSTRAINT asset_ended_check CHECK ((active AND ended_on IS NULL) OR (NOT active AND ended_on IS NOT NULL))
);
COMMENT ON TABLE asset IS 'FR-MNT-01. Ngừng thay vì xóa (D-077); thêm/sửa/ngừng qua master_data_change.';

CREATE TABLE checklist_template (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id bigint NOT NULL REFERENCES asset (id),
  name varchar(200) NOT NULL,
  effective_from date NOT NULL
);
COMMENT ON TABLE checklist_template IS 'FR-MNT-02: cấu hình có ngày hiệu lực; chỉ ghi qua POST /maintenance-plans (AF-026). Bất biến sau khi tạo.';
CREATE INDEX checklist_template_asset_idx ON checklist_template (asset_id);

CREATE TABLE checklist_item (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  template_id bigint NOT NULL REFERENCES checklist_template (id),
  seq smallint NOT NULL CONSTRAINT checklist_item_seq_check CHECK (seq > 0),
  text varchar(300) NOT NULL,
  photo_required boolean NOT NULL DEFAULT false,
  CONSTRAINT checklist_item_template_seq_key UNIQUE (template_id, seq)
);

CREATE TABLE maintenance_plan (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id bigint NOT NULL REFERENCES asset (id),
  template_id bigint NOT NULL REFERENCES checklist_template (id),
  interval_days integer NOT NULL CONSTRAINT maintenance_plan_interval_check CHECK (interval_days > 0),
  effective_from date NOT NULL,
  shift varchar(20),
  status approval_status NOT NULL DEFAULT 'pending',
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE maintenance_plan IS 'FR-MNT-02, 06. Duyệt BQL rồi BQT nếu bật (approval_request, subject maintenance_plan). shift (PROPOSAL, S11): mã ca giao việc, cột thêm so với DBML.';
CREATE INDEX maintenance_plan_asset_idx ON maintenance_plan (asset_id, effective_from);

CREATE TABLE maintenance_task (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id bigint NOT NULL REFERENCES asset (id),
  plan_id bigint NOT NULL REFERENCES maintenance_plan (id),
  building_id bigint NOT NULL REFERENCES building (id),
  due_date date NOT NULL,
  shift varchar(20),
  status task_status NOT NULL DEFAULT 'due',
  assignee_id bigint REFERENCES user_account (id),
  overdue_at timestamptz,
  CONSTRAINT maintenance_task_plan_due_key UNIQUE (plan_id, due_date)
);
COMMENT ON TABLE maintenance_task IS 'FR-MNT-03, 07. Sinh bởi job nền; UNIQUE(plan_id, due_date) giữ job idempotent. overdue_at (PROPOSAL, S11): lúc job đánh dấu quá hạn, giữ lại sau khi nộp để báo cáo tỷ lệ quá hạn (FR-MNT-07).';
CREATE INDEX maintenance_task_building_idx ON maintenance_task (building_id, status, due_date);

ALTER TABLE work_order
  ADD CONSTRAINT work_order_maintenance_task_fk FOREIGN KEY (maintenance_task_id) REFERENCES maintenance_task (id);
CREATE UNIQUE INDEX work_order_task_uq ON work_order (maintenance_task_id) WHERE maintenance_task_id IS NOT NULL;

CREATE TABLE checklist_result (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  work_order_id bigint NOT NULL REFERENCES work_order (id),
  item_id bigint NOT NULL REFERENCES checklist_item (id),
  passed boolean NOT NULL,
  photo_file_id bigint REFERENCES file_object (id),
  linked_ticket_id bigint REFERENCES ticket (id),
  note text,
  CONSTRAINT checklist_result_wo_item_key UNIQUE (work_order_id, item_id)
);
COMMENT ON TABLE checklist_result IS 'FR-MNT-04, 08. Ảnh bắt buộc theo mục (trigger + service). Ghi một lần cùng lần nộp.';

CREATE FUNCTION sa_checklist_result_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.photo_file_id IS NULL AND EXISTS (
    SELECT 1 FROM checklist_item i WHERE i.id = NEW.item_id AND i.photo_required
  ) THEN
    RAISE EXCEPTION 'checklist_result: mục % bắt buộc có ảnh', NEW.item_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION sa_checklist_result_guard() FROM PUBLIC;
CREATE TRIGGER sa_checklist_result_guard BEFORE INSERT ON checklist_result
  FOR EACH ROW EXECUTE FUNCTION sa_checklist_result_guard();

-- No DELETE anywhere (data-model §7); templates, items, results and plan content are immutable once written.
GRANT SELECT, INSERT ON asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, checklist_result TO sa_app;
GRANT UPDATE (area, name, active, ended_on) ON asset TO sa_app;
GRANT UPDATE (status) ON maintenance_plan TO sa_app;
GRANT UPDATE (status, assignee_id, shift, overdue_at) ON maintenance_task TO sa_app;
