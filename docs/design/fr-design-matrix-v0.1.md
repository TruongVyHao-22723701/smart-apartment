# Ma trận FR → thiết kế — v0.1 (Gate 3, sinh bằng script)

**Trạng thái:** DRAFT (chưa Gate 3) · **Sinh bởi:** `scripts/fr_matrix.py` (không sửa tay; chạy lại để cập nhật) · **Ngày:** 30/10/2026
**Nguồn:** SRS rev.1 (danh sách FR, đợt) · [data-model §11](data-model-v0.1.md) (bảng) · [api-contract §8](api-contract-v0.1.md) (endpoint) · [sequence-detailed §1](sequence-detailed-v0.1.md) · [ui-flows §4](ui-flows-v0.1.md) (màn hình).
**Nhãn:** PROPOSAL (tài liệu truy vết, không thêm yêu cầu). Cột *Bảng* là bảng chính **của nhóm** FR (độ mịn của data-model §11), không phải bảng riêng của từng FR; ghi chú trích từ ghi chú theo FR của §11.

## Tóm tắt

| Chỉ số | Giá trị |
|---|---|
| FR trong SRS | 146 |
| FR có bảng | 146 |
| FR có endpoint | 145 (còn 1 FR không có endpoint riêng) |
| FR có sequence (truy vết) | 39 |
| FR có màn hình | 143 (còn 3 FR không có màn hình riêng) |
| FR không có endpoint và không có màn hình | 0 |
| Endpoint đọc từ api-contract §8 | 200 |
| FR chưa có gì và chưa có lý do | 0 |

Liên kết sequence là truy vết (FR xuất hiện trong `' Trace:` của .puml), không chứng minh đạt toàn bộ AC của FR.

FR không có endpoint riêng: FR-AUTH-05

FR không có màn hình riêng: FR-AI-04, FR-SIM-01, FR-SIM-02

## Ma trận

| Yêu cầu | Đợt | Bảng (nhóm) | Endpoint | Sequence | Màn hình (luồng: mã) | Ghi chú |
|---|---|---|---|---|---|---|
| Yêu cầu: FR-AI-01 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `GET /tickets/{id}`; `GET /tickets/{id}/ai-suggestions`; `POST /ai-suggestions/{id}/decision` | — | UF-H3: HC-09, HC-10, HC-11 |  |
| Yêu cầu: FR-AI-02 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `GET /tickets/{id}/ai-suggestions`; `GET /ai/status`; `POST /ai/control/killswitch`; `DELETE /ai/control/killswitch`; `PUT /ai/control/flags/{key}` | SQ-08 | UF-R10: RS-22; UF-B11: BL-18; UF-Q4: QT-09 | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng) |
| Yêu cầu: FR-AI-03 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `GET /me/alerts`; `GET /tickets/{id}/ai-suggestions` | SQ-08 | UF-R4: RS-10 | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng); FR-AI-03 → `staff_alert` |
| Yêu cầu: FR-AI-04 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai/faq/ask` | — | — | Hành vi AI Gateway (không gửi PII/ảnh ra ngoài, D-022); không màn hình riêng |
| Yêu cầu: FR-AI-05 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `GET /tickets/{id}/ai-suggestions` | — | UF-H3: HC-09, HC-10, HC-11 | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng) |
| Yêu cầu: FR-AI-06 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai-suggestions/{id}/decision` | — | UF-H3: HC-09, HC-10, HC-11 |  |
| Yêu cầu: FR-AI-07 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai/faq/ask` | — | UF-R10: RS-22 |  |
| Yêu cầu: FR-AI-08 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai/faq/ask` | SQ-08 | UF-R10: RS-22 | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng) |
| Yêu cầu: FR-AI-09 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai/faq/ask` | SQ-08 | UF-R10: RS-22 | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng) |
| Yêu cầu: FR-AI-10 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `GET /kb/documents`; `POST /kb/documents`; `POST /kb/documents/{id}/approve` | — | UF-H6: HC-16 |  |
| Yêu cầu: FR-AI-11 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai/faq/ask` | — | UF-R10: RS-22 | FR-AI-02/03/04/05/08/09/11 là hành vi Gateway (không bảng riêng) |
| Yêu cầu: FR-AI-12 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `GET /anomaly-flags`; `POST /ai/a3/run` | — | UF-Y4: KY-08 |  |
| Yêu cầu: FR-AI-13 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /anomaly-flags/{id}/close` | — | UF-Y4: KY-08 |  |
| Yêu cầu: FR-AI-14 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `GET /anomaly-flags`; `POST /ai/a3/run` | — | UF-B10: BL-16, BL-17; UF-Y4: KY-08 | FR-AI-14 → `anomaly_flag.unit_id NULL` |
| Yêu cầu: FR-AI-15 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai/a3/run` | — | UF-Q2: QT-03, QT-04, QT-05, QT-06, QT-07 |  |
| Yêu cầu: FR-AI-16 | 3 | `ai_suggestion, kb_document, kb_document_version, anomaly_flag, ai_control_event, ai_usage_log, config_value` | `POST /ai/control/killswitch`; `DELETE /ai/control/killswitch`; `PUT /ai/control/flags/{key}` | — | UF-B11: BL-18; UF-Q4: QT-09 | FR-AI-16 → `ai_control_event` (+ `audit_log` |
| Yêu cầu: FR-AMN-01 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `GET /amenities`; `POST /amenities`; `POST /amenities/{id}/rules` | — | UF-R7: RS-15, RS-16, RS-17, RS-18; UF-Q3: QT-08 |  |
| Yêu cầu: FR-AMN-02 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `GET /amenities/{id}/availability`; `POST /amenity-bookings` | SQ-02 | UF-R7: RS-15, RS-16, RS-17, RS-18 |  |
| Yêu cầu: FR-AMN-03 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `POST /amenity-bookings`; `POST /amenity-bookings/{id}/approve`; `POST /amenity-bookings/{id}/reject` | SQ-02 | UF-R7: RS-15, RS-16, RS-17, RS-18; UF-H5: HC-14, HC-15 |  |
| Yêu cầu: FR-AMN-04 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `POST /amenity-bookings` | SQ-02 | UF-R7: RS-15, RS-16, RS-17, RS-18 |  |
| Yêu cầu: FR-AMN-05 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `POST /amenity-bookings/{id}/cancel`; `POST /amenity-bookings/{id}/no-show` | SQ-02 | UF-R7: RS-15, RS-16, RS-17, RS-18 |  |
| Yêu cầu: FR-AMN-06 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `GET /me/alerts`; `POST /amenity-bookings`; `GET /amenity-bookings` | SQ-02 | UF-R7: RS-15, RS-16, RS-17, RS-18; UF-B9: BL-15 | FR-AMN-06 cảnh báo nợ → `staff_alert` |
| Yêu cầu: FR-AMN-07 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `POST /amenity-bookings` | SQ-02 | UF-R7: RS-15, RS-16, RS-17, RS-18 |  |
| Yêu cầu: FR-AMN-08 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `POST /amenities/{id}/maintenance-close` | — | UF-B9: BL-15 |  |
| Yêu cầu: FR-AMN-09 | 1 | `amenity, amenity_rule, amenity_booking, amenity_slot_load` | `GET /amenity-bookings` | — | UF-R7: RS-15, RS-16, RS-17, RS-18 | FR-AMN-09 là quy tắc (không cột điều khiển thiết bị) |
| Yêu cầu: FR-AUD-01 | 1 | `audit_log, file_object.retention_until, job_queue` | `GET /audit-logs` | — | UF-B10: BL-16, BL-17 |  |
| Yêu cầu: FR-AUD-02 | 1 | `audit_log, file_object.retention_until, job_queue` | `GET /audit-logs` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06; UF-B10: BL-16, BL-17 |  |
| Yêu cầu: FR-AUD-03 | 1 | `audit_log, file_object.retention_until, job_queue` | `GET /reports/debt-aging`; `GET /reports/maintenance`; `GET /reports/{name}` | — | UF-B10: BL-16, BL-17 | FR-AUD-03/04/05 → view báo cáo + vai trò `sa_report` |
| Yêu cầu: FR-AUD-04 | 1 | `audit_log, file_object.retention_until, job_queue` | `GET /reports/{name}` | — | UF-B10: BL-16, BL-17; UF-T1: BT-01 | FR-AUD-03/04/05 → view báo cáo + vai trò `sa_report` |
| Yêu cầu: FR-AUD-05 | 1 | `audit_log, file_object.retention_until, job_queue` | `POST /reports/{name}/export` | — | UF-B10: BL-16, BL-17 | FR-AUD-03/04/05 → view báo cáo + vai trò `sa_report` |
| Yêu cầu: FR-AUD-06 | 1 | `audit_log, file_object.retention_until, job_queue` | `POST /retention/run` | — | UF-Q2: QT-03, QT-04, QT-05, QT-06, QT-07 |  |
| Yêu cầu: FR-AUD-07 | 1 | `audit_log, file_object.retention_until, job_queue` | `POST /audit-logs/{id}/corrections` | — | UF-B10: BL-16, BL-17 |  |
| Yêu cầu: FR-AUTH-01 | 1 | `user_account, role, role_assignment, approval_request, auth_session` | `GET /auth/me`; `POST /accounts` | — | UF-R1: RS-01, RS-02, RS-03; UF-Q1: QT-01, QT-02 |  |
| Yêu cầu: FR-AUTH-02 | 1 | `user_account, role, role_assignment, approval_request, auth_session` | `GET /accounts/{id}/roles`; `POST /accounts/{id}/roles` | — | UF-B1: BL-01; UF-Q1: QT-01, QT-02 | FR-AUTH-02/03/05/06 chủ yếu là Policy (security-design) |
| Yêu cầu: FR-AUTH-03 | 1 | `user_account, role, role_assignment, approval_request, auth_session` | `GET /auth/me` | — | UF-R1: RS-01, RS-02, RS-03; UF-R2: RS-04, RS-05, RS-06 | FR-AUTH-02/03/05/06 chủ yếu là Policy (security-design) |
| Yêu cầu: FR-AUTH-04 | 1 | `user_account, role, role_assignment, approval_request, auth_session` | `POST /payer-links/{id}/verify`; `POST /config/change-requests/{id}/approve`; `POST /billing-periods/{id}/lock-readings/approve`; `POST /meter-changes/{id}/approve`; `POST /asset-changes/{id}/approve`; `POST /gate-changes/{id}/approve` | — | UF-B1: BL-01; UF-B3: BL-05, BL-06, BL-07; UF-B6: BL-12 |  |
| Yêu cầu: FR-AUTH-05 | 1 | `user_account, role, role_assignment, approval_request, auth_session` | — | — | UF-T1: BT-01; UF-T2: BT-02 | Quy tắc Policy (security §3, §5.2): BQT chỉ xem tổng hợp và bước duyệt BQT; không endpoint riêng (api §11) |
| Yêu cầu: FR-AUTH-06 | 1 | `user_account, role, role_assignment, approval_request, auth_session` | `GET /persons`; `GET /persons/{id}`; `GET /vehicles` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06; UF-G4: GD-07 | FR-AUTH-02/03/05/06 chủ yếu là Policy (security-design) |
| Yêu cầu: FR-AUTH-07 | 1 | `user_account, role, role_assignment, approval_request, auth_session` | `GET /accounts`; `POST /accounts`; `PATCH /accounts/{id}`; `POST /accounts/{id}/roles`; `DELETE /accounts/{id}/roles/{rid}` | — | UF-Q1: QT-01, QT-02 |  |
| Yêu cầu: FR-CFG-01 | 1 | `config_value, water_tier, audit_log` | `GET /config/values`; `POST /config/change-requests`; `POST /config/change-requests/{id}/approve` | — | UF-B6: BL-12; UF-K6: KE-11, KE-12; UF-Q2: QT-03, QT-04, QT-05, QT-06, QT-07 |  |
| Yêu cầu: FR-CFG-02 | 1 | `config_value, water_tier, audit_log` | `GET /config/values`; `POST /config/change-requests`; `POST /config/change-requests/{id}/approve`; `GET /config/change-requests` | — | UF-B6: BL-12; UF-T2: BT-02; UF-K6: KE-11, KE-12; UF-Q2: QT-03, QT-04, QT-05, QT-06, QT-07 |  |
| Yêu cầu: FR-EMG-01 | 1 | `incident, incident_log` | `POST /incidents`; `POST /incident-reports` | — | UF-R4: RS-10; UF-X1: XS-01, XS-02 |  |
| Yêu cầu: FR-EMG-02 | 1 | `incident, incident_log` | `GET /incidents`; `POST /incidents/{id}/log`; `POST /incidents/{id}/confirm-recovery`; `POST /incidents/{id}/close`; `POST /incidents/{id}/responders`; `POST /incidents/{id}/recovery-confirmer` | — | UF-X1: XS-01, XS-02; UF-X2: XS-03; UF-X3: XS-04, XS-05, XS-06 |  |
| Yêu cầu: FR-EMG-03 | 1 | `incident, incident_log` | `POST /incidents/{id}/log` | — | UF-X2: XS-03 |  |
| Yêu cầu: FR-EMG-04 | 1 | `incident, incident_log` | `GET /emergency-contact` | — | UF-R1: RS-01, RS-02, RS-03; UF-R4: RS-10 | FR-EMG-04: số điện thoại trực lưu `config_value` |
| Yêu cầu: FR-EMG-05 | 1 | `incident, incident_log` | `POST /incidents/{id}/links`; `POST /incidents/{id}/downgrade-request`; `POST /incidents/{id}/downgrade` | — | UF-X2: XS-03; UF-X3: XS-04, XS-05, XS-06 | FR-EMG-05 → `incident` (hạ mức: trường đề nghị/quyết định), `incident_log`, `ticket.incident_id`, `approval_request` |
| Yêu cầu: FR-FEE-01 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `GET /fee-types`; `PATCH /fee-types/{id}` | — | UF-K1: KE-01, KE-02, KE-03; UF-Q2: QT-03, QT-04, QT-05, QT-06, QT-07 |  |
| Yêu cầu: FR-FEE-02 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /fee-notices/draft-batch` | — | UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-03 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /fee-notices/draft-batch` | — | UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-04 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `GET /config/water-tiers`; `POST /fee-notices/draft-batch` | — | UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-05 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /fee-notices/{id}/lines` | — | UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-06 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /fee-notices/draft-batch`; `GET /fee-notices`; `PATCH /fee-notices/{id}`; `GET /jobs/{id}` | — | UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-07 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /fee-batches/{id}/submit`; `POST /fee-batches/{id}/review`; `POST /fee-batches/{id}/approve`; `POST /fee-batches/{id}/approve-bqt`; `POST /fee-batches/{id}/reject`; `POST /fee-notices/{id}/submit`; `POST /fee-notices/{id}/review`; `POST /fee-notices/{id}/approve` … (+2) | SQ-06 | UF-B2: BL-02, BL-03, BL-04; UF-T2: BT-02; UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-08 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /fee-batches/{id}/issue`; `POST /fee-notices/{id}/issue`; `GET /jobs/{id}` | SQ-06 | UF-B2: BL-02, BL-03, BL-04 |  |
| Yêu cầu: FR-FEE-09 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /meter-reading-corrections/{id}/approve`; `POST /fee-batches/{id}/issue` | SQ-06 | UF-B2: BL-02, BL-03, BL-04; UF-B4: BL-08, BL-09, BL-10; UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-10 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `POST /fee-batches/{id}/issue` | — | UF-B2: BL-02, BL-03, BL-04; UF-K1: KE-01, KE-02, KE-03 |  |
| Yêu cầu: FR-FEE-11 | 1 | `fee_type, fee_notice, fee_notice_line, receivable, config_value, water_tier` | `GET /fee-notices`; `GET /fee-notices/{id}` | — | UF-R2: RS-04, RS-05, RS-06 | FR-FEE-11 là nhãn giao diện (không cột) |
| Yêu cầu: FR-MNT-01 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `GET /assets`; `POST /asset-changes`; `GET /asset-changes`; `POST /asset-changes/{id}/approve` | — | UF-B8: BL-14; UF-Y5: KY-09, KY-10, KY-11 |  |
| Yêu cầu: FR-MNT-02 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `GET /maintenance-plans`; `POST /maintenance-plans` | — | UF-Y5: KY-09, KY-10, KY-11 |  |
| Yêu cầu: FR-MNT-03 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `GET /maintenance-tasks`; `GET /work-orders/{id}` | — | UF-Y1: KY-01, KY-02, KY-03 | FR-MNT-03 → ca = `config_value` `shift.*` (AF-012) |
| Yêu cầu: FR-MNT-04 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `POST /work-orders/{id}/checklist` | — | UF-Y1: KY-01, KY-02, KY-03 |  |
| Yêu cầu: FR-MNT-05 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `POST /work-orders/{id}/confirm` | — | UF-B8: BL-14 |  |
| Yêu cầu: FR-MNT-06 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `POST /maintenance-plans/{id}/approve` | — | UF-B8: BL-14; UF-T2: BT-02 |  |
| Yêu cầu: FR-MNT-07 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `GET /maintenance-tasks`; `GET /reports/maintenance`; `GET /me/alerts` | — | UF-B10: BL-16, BL-17; UF-Y1: KY-01, KY-02, KY-03 | FR-MNT-07 → view/job + `staff_alert` |
| Yêu cầu: FR-MNT-08 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `POST /work-orders/{id}/checklist` | — | UF-Y1: KY-01, KY-02, KY-03 |  |
| Yêu cầu: FR-MNT-09 | 1 | `asset, checklist_template, checklist_item, maintenance_plan, maintenance_task, work_order, checklist_result, contractor_record` | `POST /tickets/{id}/contractor-records`; `POST /work-orders/{id}/contractor-records` | — | UF-B8: BL-14 |  |
| Yêu cầu: FR-MTR-01 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `GET /meter-readings`; `POST /meter-readings`; `POST /files` | SQ-05 | UF-Y3: KY-05, KY-06, KY-07 |  |
| Yêu cầu: FR-MTR-02 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `POST /meter-readings` | SQ-05 | UF-Y3: KY-05, KY-06, KY-07 |  |
| Yêu cầu: FR-MTR-03 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `POST /meter-replacements`; `GET /meter-replacements`; `POST /meter-replacements/{id}/approve` | — | UF-B4: BL-08, BL-09, BL-10 |  |
| Yêu cầu: FR-MTR-04 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `POST /meter-readings/{id}/verify` | — | UF-Y3: KY-05, KY-06, KY-07 |  |
| Yêu cầu: FR-MTR-05 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `GET /meters`; `POST /meter-changes`; `GET /meter-changes`; `POST /meter-changes/{id}/approve`; `POST /meter-readings` | — | UF-B8: BL-14; UF-Y3: KY-05, KY-06, KY-07 |  |
| Yêu cầu: FR-MTR-06 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `POST /meter-readings` | — | UF-Y3: KY-05, KY-06, KY-07 |  |
| Yêu cầu: FR-MTR-07 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `GET /billing-periods`; `POST /billing-periods`; `POST /billing-periods/{id}/lock-readings`; `POST /billing-periods/{id}/lock-readings/approve`; `POST /meter-reading-corrections`; `POST /meter-reading-corrections/{id}/approve` | SQ-05 | UF-B4: BL-08, BL-09, BL-10; UF-Y3: KY-05, KY-06, KY-07; UF-Q2: QT-03, QT-04, QT-05, QT-06, QT-07 |  |
| Yêu cầu: FR-MTR-08 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `POST /meter-readings` | SQ-05 | UF-Y3: KY-05, KY-06, KY-07 | FR-MTR-08 → `meter_reading.reading_kind='mid_period'` + `measured_on` |
| Yêu cầu: FR-MTR-09 | 1 | `meter, meter_reading, meter_replacement, billing_period, file_object` | `POST /meter-reading-corrections`; `GET /meter-reading-corrections`; `GET /meter-reading-corrections/{id}`; `POST /meter-reading-corrections/{id}/approve` | SQ-05 | UF-B4: BL-08, BL-09, BL-10; UF-Y3: KY-05, KY-06, KY-07 | FR-MTR-09 → `meter_reading_correction`, `fee_notice_line.source_correction_id/consumption_from/to` (§15 D-063/068) |
| Yêu cầu: FR-NTF-01 | 1 | `announcement, notice_delivery, attachment, job_queue` | `POST /announcements` | — | UF-H4: HC-12, HC-13 |  |
| Yêu cầu: FR-NTF-02 | 1 | `announcement, notice_delivery, attachment, job_queue` | `POST /announcements/{id}/approve`; `POST /announcements/{id}/publish` | SQ-07 | UF-H4: HC-12, HC-13 |  |
| Yêu cầu: FR-NTF-03 | 1 | `announcement, notice_delivery, attachment, job_queue` | `GET /announcements/{id}/deliveries`; `POST /announcements/{id}/read`; `GET /me/notifications` | SQ-07 | UF-R9: RS-21 |  |
| Yêu cầu: FR-NTF-04 | 1 | `announcement, notice_delivery, attachment, job_queue` | `POST /announcements/{id}/publish` | SQ-07 | UF-H4: HC-12, HC-13 |  |
| Yêu cầu: FR-NTF-05 | 1 | `announcement, notice_delivery, attachment, job_queue` | `POST /announcements/{id}/publish`; `GET /me/notifications` | SQ-07 | UF-R9: RS-21; UF-H4: HC-12, HC-13 |  |
| Yêu cầu: FR-NTF-06 | 1 | `announcement, notice_delivery, attachment, job_queue` | `GET /announcements/{id}/deliveries`; `POST /announcements/{id}/paper-posted` | — | UF-H4: HC-12, HC-13 |  |
| Yêu cầu: FR-NTF-07 | 1 | `announcement, notice_delivery, attachment, job_queue` | `POST /announcements`; `GET /announcements` | — | UF-R9: RS-21; UF-H4: HC-12, HC-13 |  |
| Yêu cầu: FR-NTF-08 | 1 | `announcement, notice_delivery, attachment, job_queue` | `POST /announcements/{id}/correct` | — | UF-R9: RS-21; UF-H4: HC-12, HC-13 |  |
| Yêu cầu: FR-OCR-01 | 4 | `ocr_attempt, meter_reading.source` | `POST /ocr/attempts`; `POST /ocr/attempts/{id}/confirm` | — | UF-Y3: KY-05, KY-06, KY-07 |  |
| Yêu cầu: FR-OCR-02 | 4 | `ocr_attempt, meter_reading.source` | `POST /ocr/attempts/{id}/confirm` | — | UF-Y3: KY-05, KY-06, KY-07 |  |
| Yêu cầu: FR-OCR-03 | 4 | `ocr_attempt, meter_reading.source` | `POST /ocr/attempts/{id}/confirm` | — | UF-Y3: KY-05, KY-06, KY-07 | FR-OCR-03 là điều kiện bật (R) |
| Yêu cầu: FR-PAY-01 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /payments` | SQ-03 | UF-K2: KE-04, KE-05 |  |
| Yêu cầu: FR-PAY-02 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /payments` | SQ-03 | UF-K2: KE-04, KE-05 |  |
| Yêu cầu: FR-PAY-03 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /payments`; `GET /units/{id}/credit`; `POST /units/{id}/refund-requests` | SQ-03 | UF-R2: RS-04, RS-05, RS-06; UF-K2: KE-04, KE-05 | FR-PAY-03 hoàn tiền → `adjustment.kind=refund` (AF-010) |
| Yêu cầu: FR-PAY-04 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /payments/{id}/assign`; `GET /payments` | SQ-03 | UF-K3: KE-06, KE-07 |  |
| Yêu cầu: FR-PAY-05 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `GET /payments` | SQ-03 | UF-K2: KE-04, KE-05 |  |
| Yêu cầu: FR-PAY-06 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /payments` | SQ-03 | UF-K2: KE-04, KE-05 |  |
| Yêu cầu: FR-PAY-07 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /statement-imports`; `POST /statement-lines/{id}/confirm` | — | UF-K3: KE-06, KE-07 |  |
| Yêu cầu: FR-PAY-08 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `GET /payments/{id}/receipt` | — | UF-K2: KE-04, KE-05 |  |
| Yêu cầu: FR-PAY-09 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /debt-reminders/run`; `GET /jobs/{id}` | — | UF-K4: KE-08 | FR-PAY-09 → `job_queue` |
| Yêu cầu: FR-PAY-10 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `GET /receivables`; `GET /reports/debt-aging` | — | UF-B10: BL-16, BL-17; UF-K4: KE-08 | FR-PAY-10 → view báo cáo |
| Yêu cầu: FR-PAY-11 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /adjustments`; `GET /adjustments` | SQ-04 | UF-B3: BL-05, BL-06, BL-07; UF-K5: KE-09, KE-10 |  |
| Yêu cầu: FR-PAY-12 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /fee-notices/{id}/issue`; `POST /fee-notices/{id}/replacement`; `POST /adjustments` | SQ-04, SQ-05 | UF-B2: BL-02, BL-03, BL-04; UF-B3: BL-05, BL-06, BL-07; UF-K5: KE-09, KE-10 |  |
| Yêu cầu: FR-PAY-13 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /adjustments/{id}/approve`; `POST /adjustments/{id}/reject` | SQ-04 | UF-B3: BL-05, BL-06, BL-07; UF-T2: BT-02 |  |
| Yêu cầu: FR-PAY-14 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /billing-periods/{id}/close`; `POST /adjustments/{id}/approve` | SQ-04 | UF-B3: BL-05, BL-06, BL-07; UF-B5: BL-11 |  |
| Yêu cầu: FR-PAY-15 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /adjustments`; `POST /adjustments/{id}/approve` | SQ-04 | UF-B3: BL-05, BL-06, BL-07; UF-K5: KE-09, KE-10 |  |
| Yêu cầu: FR-PAY-16 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /adjustments/{id}/approve` | SQ-04 | UF-R2: RS-04, RS-05, RS-06; UF-B3: BL-05, BL-06, BL-07 | FR-PAY-16 → `announcement` |
| Yêu cầu: FR-PAY-17 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `GET /units/{id}/credit`; `POST /adjustments` | SQ-04 | UF-R2: RS-04, RS-05, RS-06; UF-B3: BL-05, BL-06, BL-07; UF-K5: KE-09, KE-10 |  |
| Yêu cầu: FR-PAY-18 | 1 | `payment_txn, payment_assignment, adjustment, ledger_entry, receivable, approval_request, statement_import, statement_line, idempotency_key` | `POST /billing-periods/{id}/reconciliation`; `POST /billing-periods/{id}/close` | — | UF-B5: BL-11; UF-K6: KE-11, KE-12 | FR-PAY-18 → `billing_period.financial_closed_at/by`, `reconciliation_file_id`, `approval_request` |
| Yêu cầu: FR-QR-01 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /assets/{id}/qr` | — | UF-Y2: KY-04; UF-Y5: KY-09, KY-10, KY-11 |  |
| Yêu cầu: FR-QR-02 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /asset-scans` | — | UF-Y2: KY-04 | FR-QR-02 → `work_order.assignee_id/shift` + `config_value` `shift.*` |
| Yêu cầu: FR-QR-03 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /asset-scans/manual` | — | UF-Y2: KY-04 |  |
| Yêu cầu: FR-QR-04 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `GET /access-passes`; `POST /access-passes`; `GET /gates` (cư dân chọn cổng, CR-008) | — | UF-R5: RS-11, RS-12, RS-13 |  |
| Yêu cầu: FR-QR-05 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /move-requests`; `POST /move-requests/{id}/approve`; `GET /move-requests` | — | UF-R6: RS-14; UF-H5: HC-14, HC-15; UF-G5: GD-08, GD-09 |  |
| Yêu cầu: FR-QR-06 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /access-passes/{id}/revoke` | — | UF-R5: RS-11, RS-12, RS-13 |  |
| Yêu cầu: FR-QR-07 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /gate/scans/check`; `POST /gate/scans`; `GET /gates`; `POST /gate-changes`; `GET /gate-changes`; `POST /gate-changes/{id}/approve` | SQ-01 | UF-B8: BL-14; UF-G1: GD-01; UF-G2: GD-02, GD-03, GD-04, GD-05; UF-G6: GD-10 |  |
| Yêu cầu: FR-QR-08 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /gate/scans` | SQ-01 | UF-G2: GD-02, GD-03, GD-04, GD-05 |  |
| Yêu cầu: FR-QR-09 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /gate/scans/check`; `POST /gate/scans` | SQ-01 | UF-G2: GD-02, GD-03, GD-04, GD-05 |  |
| Yêu cầu: FR-QR-10 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `POST /gate/backfill` | — | UF-G3: GD-06 |  |
| Yêu cầu: FR-QR-11 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `GET /gate/scan-logs` | SQ-01 | UF-G5: GD-08, GD-09 |  |
| Yêu cầu: FR-QR-12 | 2 | `asset_qr, access_pass, move_request, gate, gate_scan_log` | `GET /gate/scan-logs` | — | UF-R5: RS-11, RS-12, RS-13; UF-G2: GD-02, GD-03, GD-04, GD-05 | FR-QR-12 là nội dung luận văn (R), không bảng |
| Yêu cầu: FR-RES-01 | 1 | `project, building, unit, residency, person, vehicle, card` | `GET /buildings`; `GET /units`; `POST /units`; `PATCH /units/{id}` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 |  |
| Yêu cầu: FR-RES-02 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /persons`; `PATCH /persons/{id}`; `GET /residencies`; `POST /residencies` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 |  |
| Yêu cầu: FR-RES-03 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /residencies/{id}/approve`; `POST /residencies/{id}/reject` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06; UF-B7: BL-13 |  |
| Yêu cầu: FR-RES-04 | 1 | `project, building, unit, residency, person, vehicle, card` | `GET /residencies`; `POST /residencies/{id}/end` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 |  |
| Yêu cầu: FR-RES-05 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /residencies/{id}/end` | — | UF-R11: RS-23; UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 |  |
| Yêu cầu: FR-RES-06 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /residencies` | — | UF-R1: RS-01, RS-02, RS-03; UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 |  |
| Yêu cầu: FR-RES-07 | 1 | `project, building, unit, residency, person, vehicle, card` | `GET /units/{id}/debt-history`; `GET /receivables` | — | UF-R2: RS-04, RS-05, RS-06; UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06; UF-K4: KE-08 |  |
| Yêu cầu: FR-RES-08 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /residency-reviews`; `GET /me/alerts` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 | FR-RES-08 → `job_queue`+`config_value`+`staff_alert` |
| Yêu cầu: FR-RES-09 | 1 | `project, building, unit, residency, person, vehicle, card` | `PATCH /residencies/{id}/tenancy-note` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 | FR-RES-09 → `residency.tenancy_registration_note` |
| Yêu cầu: FR-RES-10 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /residencies/{id}/end` | — | UF-H1: HC-01, HC-02, HC-03, HC-04, HC-05, HC-06 |  |
| Yêu cầu: FR-RES-11 | 1 | `project, building, unit, residency, person, vehicle, card` | `GET /vehicles`; `POST /vehicles`; `POST /vehicles/{id}/approve`; `POST /vehicles/{id}/end` | — | UF-R8: RS-19, RS-20; UF-H2: HC-07, HC-08 |  |
| Yêu cầu: FR-RES-12 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /cards`; `PATCH /cards/{id}` | — | UF-R8: RS-19, RS-20; UF-H2: HC-07, HC-08 |  |
| Yêu cầu: FR-RES-13 | 1 | `project, building, unit, residency, person, vehicle, card` | `GET /units/{id}/vehicle-counts` | — | UF-H2: HC-07, HC-08 |  |
| Yêu cầu: FR-RES-14 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /vehicles` | — | UF-R8: RS-19, RS-20; UF-H2: HC-07, HC-08 |  |
| Yêu cầu: FR-RES-15 | 1 | `project, building, unit, residency, person, vehicle, card` | `GET /vehicles` | — | UF-G4: GD-07 | FR-RES-15 chỉ là quy tắc Policy/cột hiển thị (không bảng) |
| Yêu cầu: FR-RES-16 | 1 | `project, building, unit, residency, person, vehicle, card` | `POST /payments/{id}/payer-links`; `GET /payer-links`; `GET /payer-links/{id}`; `POST /payer-links/{id}/verify`; `GET /me/history` | — | UF-R11: RS-23; UF-B3: BL-05, BL-06, BL-07; UF-K5: KE-09, KE-10 | FR-RES-16 → `payment_payer_link` (liên kết đã xác minh) + `residency` hết hiệu lực, đọc giới hạn bằng Policy (§15 D-070) |
| Yêu cầu: FR-SIM-01 | 5 | `iot_device, iot_event` | `POST /iot/events` | — | — | Simulator phát sự kiện qua khóa dịch vụ (`POST /iot/events`); không màn hình riêng (Đợt 5) |
| Yêu cầu: FR-SIM-02 | 5 | `iot_device, iot_event` | `POST /iot/events` | — | — | Chống trùng theo `event_id` ở ingest; không màn hình riêng (Đợt 5) |
| Yêu cầu: FR-SIM-03 | 5 | `iot_device, iot_event` | `POST /iot/events` | — | UF-Y5: KY-09, KY-10, KY-11 |  |
| Yêu cầu: FR-SIM-04 | 5 | `iot_device, iot_event` | `GET /iot/devices` | — | UF-Y5: KY-09, KY-10, KY-11 |  |
| Yêu cầu: FR-TKT-01 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `POST /tickets`; `GET /tickets`; `POST /files` | — | UF-R3: RS-07, RS-08, RS-09; UF-H3: HC-09, HC-10, HC-11 |  |
| Yêu cầu: FR-TKT-02 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `PATCH /tickets/{id}` | — | UF-H3: HC-09, HC-10, HC-11 |  |
| Yêu cầu: FR-TKT-03 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `POST /tickets/{id}/assign`; `POST /tickets/{id}/assign-approve`; `POST /tickets/{id}/contractor-records` | — | UF-H3: HC-09, HC-10, HC-11; UF-B8: BL-14 |  |
| Yêu cầu: FR-TKT-04 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `GET /tickets/{id}`; `POST /tickets/{id}/progress`; `POST /tickets/{id}/reopen` | — | UF-R3: RS-07, RS-08, RS-09; UF-Y1: KY-01, KY-02, KY-03 |  |
| Yêu cầu: FR-TKT-05 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `GET /tickets`; `GET /me/alerts`; `POST /me/alerts/{id}/read` | — | UF-H3: HC-09, HC-10, HC-11 | FR-TKT-05 → `staff_alert` |
| Yêu cầu: FR-TKT-06 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `POST /tickets/{id}/progress`; `POST /tickets/{id}/confirm` | — | UF-R3: RS-07, RS-08, RS-09; UF-Y1: KY-01, KY-02, KY-03 |  |
| Yêu cầu: FR-TKT-07 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `POST /tickets/{id}/handover-check` | — | UF-B8: BL-14 |  |
| Yêu cầu: FR-TKT-08 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `POST /tickets/{id}/merge` | — | UF-R3: RS-07, RS-08, RS-09; UF-H3: HC-09, HC-10, HC-11 |  |
| Yêu cầu: FR-TKT-09 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `PATCH /tickets/{id}` | — | UF-H3: HC-09, HC-10, HC-11 | FR-TKT-09 là quy tắc (không tạo khoản thu tự động) |
| Yêu cầu: FR-TKT-10 | 1 | `ticket, ticket_status_history, work_order, contractor_record, attachment` | `GET /reports/tickets` | — | UF-B10: BL-16, BL-17 | FR-TKT-10 → view báo cáo |
