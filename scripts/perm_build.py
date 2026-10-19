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
("building",{'HC':['residency.approve','residency.reject','residency.end'],'BQL':['residency.approve','residency.reject','residency.end']}),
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
("project",{'QT':['account.manage','role.assign','config.system']}),
]
assert len(A)==len(rows)==27
bad=[]
for r,(sc,d) in zip(rows,A):
    for k,role in enumerate(R):
        has=r[k+1]!='–'
        if has!=bool(d.get(role)):bad.append((r[0],role,r[k+1],d.get(role)))
print('inconsistent with SRS letters:',bad)
extra={'meter_replacement.approve':['BQL'],'meter_replacement.read_pending':['BQL'],'contractor_record.write':['BQL'],'ai.control.killswitch_activate':['QT','BQL'],'ai.control.killswitch_release':['QT'],'ai.control.flags_write':['QT']}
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
s=s[:a]+'### 5.2. Action được cấp theo vai trò'+chr(10)*2+chr(10).join(t2)+chr(10)*2+s[b:]
import re
s=re.sub(r'\*\*Quy mô:\*\*[^\n]*','**Quy mô:** %d action × 9 vai trò = %d cặp (vai trò, action) trong ma trận; %d cặp được cấp, %d cặp bị từ chối.'%(len(acts),total,allow,total-allow),s)
SEC.write_text(s,encoding='utf8')
json.dump({'A':A,'extra':extra},open('docs/design/permission-matrix.json','w',encoding='utf8'),ensure_ascii=False,indent=1)
print(len(acts),'action x 9 vai trò =',total,'cặp;',allow,'được cấp')
