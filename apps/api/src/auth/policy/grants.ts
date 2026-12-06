// GENERATED from docs/design/permission-matrix.json (security-design §5.2) by
// tests/authz/harness/gen-grants.mjs. Do not edit by hand; grants.drift.test.ts fails on drift.
import type { RoleCode } from './roles';

export interface ActionRule {
  /** Roles that hold the action. Every other role is denied (security §3 step 4). */
  readonly roles: readonly RoleCode[];
  /**
   * Matrix scope is exactly "project": only a role assignment with scope=global qualifies
   * (PROPOSAL). So BQL_HEAD must be seeded with a global assignment to activate the Kill Switch
   * (D-050) or close a period; a building-scoped BQL_HEAD cannot (L6-10).
   */
  readonly projectOnly?: true;
}

// One block of text, not object keys: scripts/deps/check-tables.mjs reads "word.word" string
// literals as table.column names, and action names such as access_pass.create look the same.
// Line format: action|roles|P   (P = project-level action)
const RAW = `
access_pass.create|RESIDENT|
access_pass.read|ADMIN_CSKH,BQL_HEAD|
access_pass.read_at_gate|GUARD|
access_pass.read_own|RESIDENT|
access_pass.revoke|BQL_HEAD|
access_pass.revoke_own|RESIDENT|
account.manage|SYSADMIN|P
account.provision_resident|BQL_HEAD|
adjustment.approve|BQL_HEAD|
adjustment.approve_bqt|BQT_REP|
adjustment.read_for_approval|BQT_REP|
adjustment.request|ACCOUNTANT,TREASURER|
ai.assistant.ask|RESIDENT,ADMIN_CSKH,BQL_HEAD|
ai.assistant.manage|ADMIN_CSKH,BQL_HEAD|
ai.control.flags_write|SYSADMIN|P
ai.control.killswitch_activate|BQL_HEAD,SYSADMIN|P
ai.control.killswitch_release|SYSADMIN|P
ai.faq.ask|RESIDENT|
ai.faq.configure|SYSADMIN|
amenity.close_for_maintenance|BQL_HEAD|
amenity.configure|SYSADMIN|
amenity.read|BQL_HEAD|
amenity_booking.approve|ADMIN_CSKH|
amenity_booking.cancel_own|RESIDENT|
amenity_booking.create|RESIDENT|
amenity_booking.mark_no_show|ADMIN_CSKH|
amenity_booking.read|BQL_HEAD|
amenity_booking.read_own|RESIDENT|
amenity_booking.read_pending|ADMIN_CSKH|
amenity_booking.reject|ADMIN_CSKH|
announcement.approve|BQL_HEAD|
announcement.publish|ADMIN_CSKH|
announcement.read_own|RESIDENT|
announcement.read_pending|BQL_HEAD|
announcement.write|ADMIN_CSKH|
anomaly_flag.close|TECH|
anomaly_flag.read|BQL_HEAD,ACCOUNTANT,TECH|
anomaly_summary.read|BQT_REP|
asset.approve|BQL_HEAD|
asset.change_read|BQL_HEAD,TECH|
asset.request|TECH|
asset_qr.scan|TECH|
audit.correct|BQL_HEAD|
audit.read|BQL_HEAD,SYSADMIN|
audit_summary.read|BQT_REP|
billing_period.close|BQL_HEAD|P
billing_period.lock_readings_approve|BQL_HEAD|
billing_period.lock_readings_request|ACCOUNTANT,TREASURER,TECH|
billing_period.reconciliation_prepare|ACCOUNTANT|P
card.issue|ADMIN_CSKH,BQL_HEAD|
card.request|RESIDENT|
checklist.submit|TECH|
config.fee.approve|BQL_HEAD|
config.fee.approve_bqt|BQT_REP|
config.fee.read|BQL_HEAD,BQT_REP|
config.fee.write|ACCOUNTANT,SYSADMIN|
config.system|SYSADMIN|P
contractor_record.write|BQL_HEAD|
fee_notice.approve|BQL_HEAD|
fee_notice.approve_bqt|BQT_REP|
fee_notice.draft|ACCOUNTANT,TREASURER|
fee_notice.read|ADMIN_CSKH,BQL_HEAD,ACCOUNTANT,TREASURER|
fee_notice.read_for_approval|BQT_REP|
fee_notice.read_own|RESIDENT|
fee_notice.review|BQL_HEAD,ACCOUNTANT|
fee_notice.submit|ACCOUNTANT,TREASURER|
fee_summary.read|BQT_REP|
gate.approve_change|BQL_HEAD|
gate.change_read|BQL_HEAD,GUARD|
gate.deny|GUARD|
gate.list_own|RESIDENT|
gate.request_change|GUARD|
gate.scan|GUARD|
history.read_own|RESIDENT|
household_request.approve|BQL_HEAD|
household_request.create|RESIDENT|
household_request.read|ADMIN_CSKH,BQL_HEAD|
household_request.read_own|RESIDENT|
household_request.reject|ADMIN_CSKH,BQL_HEAD|
household_request.verify|ADMIN_CSKH|
incident.assign|BQL_HEAD|
incident.assign_when_bql_absent|ADMIN_CSKH,TECH,GUARD|
incident.close|BQL_HEAD|
incident.confirm_recovery|BQL_HEAD,TECH|
incident.designate_confirmer|BQL_HEAD|
incident.downgrade_decide|BQL_HEAD|
incident.downgrade_request|ADMIN_CSKH,BQL_HEAD|
incident.log|BQL_HEAD|
incident.log_assigned|ADMIN_CSKH,TECH,GUARD|
incident.open|ADMIN_CSKH,BQL_HEAD,TECH,GUARD|
incident.report|RESIDENT,ADMIN_CSKH,BQL_HEAD,TECH,GUARD|
incident_summary.read|BQT_REP|
kb.approve|BQL_HEAD|
kb.manage|ADMIN_CSKH|
kb.read|BQL_HEAD|
maintenance_plan.approve|BQL_HEAD|
maintenance_plan.approve_bqt|BQT_REP|
maintenance_plan.read_for_approval|BQT_REP|
maintenance_plan.write|BQL_HEAD,TECH|
meter.approve|BQL_HEAD|
meter.change_read|BQL_HEAD,ACCOUNTANT,TREASURER,TECH|
meter.request|ACCOUNTANT,TREASURER,TECH|
meter_reading.record|ACCOUNTANT,TREASURER,TECH|
meter_reading.verify|TECH|
meter_reading_correction.approve|BQL_HEAD|
meter_reading_correction.read|BQL_HEAD,ACCOUNTANT,TREASURER,TECH|
meter_reading_correction.request|ACCOUNTANT,TREASURER,TECH|
meter_replacement.approve|BQL_HEAD|
meter_replacement.read_pending|BQL_HEAD|
meter_replacement.request|ACCOUNTANT,TREASURER,TECH|
move_request.approve|ADMIN_CSKH,BQL_HEAD|
move_request.create|RESIDENT|
move_request.read|GUARD|
parcel.deliver|ADMIN_CSKH,GUARD|
parcel.read|ADMIN_CSKH,GUARD,BQL_HEAD|
parcel.read_own|RESIDENT|
parcel.record|ADMIN_CSKH,GUARD|
payment.assign|ACCOUNTANT,TREASURER|
payment.payer_link_read|BQL_HEAD,ACCOUNTANT,TREASURER|
payment.payer_link_request|ACCOUNTANT,TREASURER|
payment.payer_verify|BQL_HEAD|
payment.record|ACCOUNTANT,TREASURER|
period_close_summary.read|BQT_REP|P
person.read|ADMIN_CSKH,BQL_HEAD|
person.read_min|ACCOUNTANT|
person.read_own|RESIDENT|
person.write|ADMIN_CSKH,BQL_HEAD|
profile.approve|BQL_HEAD|
receivable.read|ADMIN_CSKH,BQL_HEAD,ACCOUNTANT,TREASURER|
receivable.read_own|RESIDENT|
report.read|BQL_HEAD,ACCOUNTANT,TREASURER,SYSADMIN|
report.read_summary|BQT_REP|
report.read_technical|TECH|
residency.approve|BQL_HEAD|
residency.create|ADMIN_CSKH,BQL_HEAD|
residency.end|ADMIN_CSKH,BQL_HEAD|
residency.reject|BQL_HEAD|
role.assign|SYSADMIN|P
ticket.assign|ADMIN_CSKH|
ticket.assign_approve|BQL_HEAD|
ticket.confirm|RESIDENT|
ticket.confirm_handover|BQL_HEAD|
ticket.create|RESIDENT|
ticket.create_leak_check|BQL_HEAD|
ticket.create_on_behalf|ADMIN_CSKH|
ticket.read|ADMIN_CSKH,BQL_HEAD|
ticket.read_assigned|TECH|
ticket.read_own|RESIDENT|
ticket.reopen|RESIDENT|
ticket.triage|ADMIN_CSKH|
ticket.update|ADMIN_CSKH|
ticket.update_progress|TECH|
ticket_summary.read|BQT_REP|
unit.read|ADMIN_CSKH,BQL_HEAD,ACCOUNTANT|
unit.read_own|RESIDENT|
unit.write|ADMIN_CSKH,BQL_HEAD|
vehicle.approve|ADMIN_CSKH,BQL_HEAD|
vehicle.lookup|GUARD|
vehicle.read|ADMIN_CSKH,BQL_HEAD,ACCOUNTANT|
vehicle.read_own|RESIDENT|
vehicle.register|RESIDENT|
work_order.execute|TECH|
work_order.read|BQL_HEAD,TECH|
`;

export const ACTIONS: Readonly<Record<string, ActionRule>> = Object.fromEntries(
  RAW.trim()
    .split('\n')
    .map((line): [string, ActionRule] => {
      const [action = '', roles = '', flag = ''] = line.split('|');
      const rule = { roles: roles.split(',') as RoleCode[] };
      return [action, flag === 'P' ? { ...rule, projectOnly: true } : rule];
    }),
);
