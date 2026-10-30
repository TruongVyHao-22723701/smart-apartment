"""Kiểm tính nhất quán ma trận action với SRS §3 và sinh docs/design/permission-matrix.json (nguồn máy đọc được cho Policy/test)."""
import re,json
R=['RES','HC','BQL','KT','TQ','KY','BV','QT','BQT']
srs=open('docs/requirements/srs-v0.1.md',encoding='utf8').read().split('\n')
i=[k for k,l in enumerate(srs) if l.startswith('| Chức năng | Cư dân')][0]
rows=[]
for l in srs[i+2:]:
    if not l.startswith('|'):break
    rows.append([c.strip() for c in l.strip().strip('|').split('|')])
A=[ # (phạm vi, {role:[actions]})
("building; cư dân: unit",{'RES':['unit.read_own','person.read_own'],'HC':['unit.read','person.read','unit.write','person.write','residency.create'],'BQL':['unit.read','person.read','unit.write','person.write','residency.create','profile.approve'],'KT':['unit.read','person.read_min']}),
("building",{'HC':['residency.end'],'BQL':['residency.approve','residency.reject','residency.end']}),  # CR-001 D-072: HC lập/kết thúc, BQL duyệt
("unit (cư dân); building (staff)",{'RES':['vehicle.register','card.request','vehicle.read_own'],'HC':['vehicle.read','vehicle.approve','card.issue'],'BQL':['vehicle.read','vehicle.approve','card.issue'],'KT':['vehicle.read'],'BV':['vehicle.lookup']}),
("project/building",{'BQL':['config.fee.read','config.fee.approve'],'KT':['config.fee.write'],'QT':['config.fee.write'],'BQT':['config.fee.read','config.fee.approve_bqt']}),
("building",{'KT':['meter_reading.record'],'TQ':['meter_reading.record'],'KY':['meter_reading.record']}),
("building",{'KY':['meter_reading.verify']}),
("building",{'KT':['fee_notice.draft','fee_notice.submit'],'TQ':['fee_notice.draft','fee_notice.submit']}),
("building",{'BQL':['fee_notice.review','fee_notice.approve'],'KT':['fee_notice.review'],'BQT':['fee_notice.read_for_approval','fee_notice.approve_bqt']}),
("unit (cư dân); building (staff)",{'RES':['fee_notice.read_own','receivable.read_own'],'HC':['fee_notice.read','receivable.read'],'BQL':['fee_notice.read','receivable.read'],'KT':['fee_notice.read','receivable.read'],'TQ':['fee_notice.read','receivable.read'],'BQT':['fee_summary.read']}),
("building",{'KT':['payment.record','payment.assign'],'TQ':['payment.record','payment.assign']}),
("building",{'KT':['adjustment.request'],'TQ':['adjustment.request']}),
("building",{'BQL':['adjustment.approve'],'BQT':['adjustment.read_for_approval','adjustment.approve_bqt']}),
("unit (cư dân); building (staff)",{'RES':['ticket.create','ticket.read_own','ticket.confirm','ticket.reopen'],'HC':['ticket.create_on_behalf','ticket.read','ticket.update'],'BQL':['ticket.read','ticket.confirm_handover'],'KY':['ticket.read_assigned','ticket.update_progress'],'BQT':['ticket_summary.read']}),
("building",{'HC':['ticket.triage','ticket.assign'],'BQL':['ticket.assign_approve']}),
("building; assignee",{'BQL':['work_order.read'],'KY':['work_order.read','work_order.execute','checklist.submit']}),
("building",{'BQL':['maintenance_plan.write','maintenance_plan.approve'],'KY':['maintenance_plan.write'],'BQT':['maintenance_plan.read_for_approval','maintenance_plan.approve_bqt']}),
("building; assignee + ca",{'KY':['asset_qr.scan']}),
("unit (cư dân); building (staff)",{'RES':['access_pass.create','access_pass.read_own','access_pass.revoke_own'],'HC':['access_pass.read'],'BQL':['access_pass.read','access_pass.revoke'],'BV':['access_pass.read_at_gate']}),
("unit; building",{'RES':['move_request.create'],'HC':['move_request.approve'],'BQL':['move_request.approve'],'BV':['move_request.read']}),
("gate/building",{'BV':['gate.scan','gate.deny']}),
("building/project",{'RES':['announcement.read_own'],'HC':['announcement.write','announcement.publish'],'BQL':['announcement.read_pending','announcement.approve']}),
("unit; project",{'RES':['amenity_booking.create','amenity_booking.cancel_own','amenity_booking.read_own'],'HC':['amenity_booking.read_pending','amenity_booking.approve'],'BQL':['amenity_booking.read'],'QT':['amenity.configure']}),
("unit; project",{'RES':['ai.faq.ask'],'HC':['kb.manage'],'BQL':['kb.read','kb.approve'],'QT':['ai.faq.configure']}),
("building",{'BQL':['anomaly_flag.read'],'KT':['anomaly_flag.read'],'KY':['anomaly_flag.read','anomaly_flag.close'],'BQT':['anomaly_summary.read']}),
("building/project",{'BQL':['audit.read'],'QT':['audit.read'],'BQT':['audit_summary.read']}),
("building/project",{'BQL':['report.read'],'KT':['report.read'],'TQ':['report.read'],'KY':['report.read_technical'],'QT':['report.read'],'BQT':['report.read_summary']}),
# ---- CR-001 (D-060, D-061, D-064…D-077): mỗi hàng một hành động ----
("building",{'BQL':['meter_replacement.approve','meter_replacement.read_pending'],'KT':['meter_replacement.request'],'TQ':['meter_replacement.request'],'KY':['meter_replacement.request']}),
("building",{'BQL':['meter_reading_correction.read','meter_reading_correction.approve'],'KT':['meter_reading_correction.read','meter_reading_correction.request'],'TQ':['meter_reading_correction.read','meter_reading_correction.request'],'KY':['meter_reading_correction.read','meter_reading_correction.request']}),
("building",{'BQL':['billing_period.lock_readings_approve'],'KT':['billing_period.lock_readings_request'],'TQ':['billing_period.lock_readings_request'],'KY':['billing_period.lock_readings_request']}),
("project",{'BQL':['billing_period.close'],'KT':['billing_period.reconciliation_prepare'],'BQT':['period_close_summary.read']}),
("building",{'BQL':['payment.payer_link_read','payment.payer_verify'],'KT':['payment.payer_link_read','payment.payer_link_request'],'TQ':['payment.payer_link_read','payment.payer_link_request']}),
("building",{'BQL':['contractor_record.write']}),
("unit (cư dân); building (staff)",{'RES':['incident.report'],'HC':['incident.report'],'BQL':['incident.report'],'KY':['incident.report'],'BV':['incident.report']}),
("building",{'HC':['incident.open'],'BQL':['incident.open'],'KY':['incident.open'],'BV':['incident.open']}),
("building; người được phân công",{'HC':['incident.log_assigned'],'BQL':['incident.log'],'KY':['incident.log_assigned'],'BV':['incident.log_assigned']}),
("building; người mở khi BQL vắng",{'HC':['incident.assign_when_bql_absent'],'BQL':['incident.assign'],'KY':['incident.assign_when_bql_absent'],'BV':['incident.assign_when_bql_absent']}),
("building",{'BQL':['incident.designate_confirmer']}),
("building; người được chỉ định",{'BQL':['incident.confirm_recovery'],'KY':['incident.confirm_recovery']}),
("building",{'HC':['incident.downgrade_request'],'BQL':['incident.downgrade_request']}),
("building",{'BQL':['incident.downgrade_decide','incident.close'],'BQT':['incident_summary.read']}),
("building",{'BQL':['asset.change_read','asset.approve'],'KY':['asset.change_read','asset.request']}),
("building",{'BQL':['meter.change_read','meter.approve'],'KT':['meter.change_read','meter.request'],'TQ':['meter.change_read','meter.request'],'KY':['meter.change_read','meter.request']}),
("building",{'BQL':['gate.change_read','gate.approve_change'],'BV':['gate.change_read','gate.request_change']}),
("project/building",{'BQL':['amenity.close_for_maintenance']}),
("building/project",{'BQL':['audit.correct']}),
("project",{'BQL':['ai.control.killswitch_activate'],'QT':['ai.control.killswitch_activate']}),
("project",{'QT':['ai.control.killswitch_release','ai.control.flags_write']}),
("own records",{'RES':['history.read_own']}),
("project",{'QT':['account.manage','role.assign','config.system']}),
]
assert len(A)==len(rows)==49, (len(A),len(rows))
bad=[]
for r,(sc,d) in zip(rows,A):
    for k,role in enumerate(R):
        has=r[k+1]!='–'
        if has!=bool(d.get(role)):bad.append((r[0],role,r[k+1],d.get(role)))
print('inconsistent with SRS letters:',bad)
extra={}  # CR-001: các quyền trước đây ngoài ma trận đã thành hàng SRS §3
acts=sorted({a for _,d in A for l in d.values() for a in l}|set(extra))
allow=sum(len(l) for _,d in A for l in d.values())+sum(len(v) for v in extra.values())
total=len(acts)*9
hdr="| Chức năng (SRS §3) | "+" | ".join(R)+" |\n|"+"---|"*10
t1=[hdr]
for r in rows: t1.append('| '+r[0]+' | '+' | '.join(r[1:])+' |')
t2=["| Chức năng | Vai trò → action được cấp (còn lại **từ chối**) | Phạm vi |","|---|---|---|"]
for r,(sc,d) in zip(rows,A):
    t2.append('| '+r[0]+' | '+'<br>'.join('**%s**: %s'%(k,', '.join('`'+a+'`' for a in v)) for k,v in d.items())+' | '+sc+' |')
import pathlib
SEC=pathlib.Path('docs/design/security-design-v0.1.md')
s=SEC.read_text(encoding='utf8')
a=s.index('### 5.2.'); b=s.index('Vai trò viết tắt')
a1=s.index('### 5.1.'); s=s[:a1]+'### 5.1. Ô gốc SRS §3'+chr(10)*2+chr(10).join(t1)+chr(10)*2+s[s.index('### 5.2.'):]
a=s.index('### 5.2.'); b=s.index('Vai trò viết tắt')
s=s[:a]+'### 5.2. Action được cấp theo vai trò'+chr(10)*2+chr(10).join(t2)+chr(10)*2+s[b:]
import re
s=re.sub(r'\*\*Quy mô:\*\*[^\n]*','**Quy mô:** %d action × 9 vai trò = %d cặp (vai trò, action) trong ma trận; %d cặp được cấp, %d cặp bị từ chối.'%(len(acts),total,allow,total-allow),s)
SEC.write_text(s,encoding='utf8')
json.dump({'A':A,'extra':extra},open('docs/design/permission-matrix.json','w',encoding='utf8'),ensure_ascii=False,indent=1)
print(len(acts),'action x 9 vai trò =',total,'cặp;',allow,'được cấp')
