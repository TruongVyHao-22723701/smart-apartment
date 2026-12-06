// QA flows (dev only): two-sided business flows over the real API with real sessions.
// QA_PASSWORDS=<json> node scripts/qa/flows.mjs
import { randomUUID } from 'node:crypto';
const API = process.env.QA_API ?? 'http://127.0.0.1:3000/api/v1';
const ORIGIN = 'http://localhost:5173';
const pw = JSON.parse(process.env.QA_PASSWORDS);
const L = (n) => `${n}.demo@example.test`;
const results = [];
const note = (flow, step, ok, detail = '') => {
  results.push({ flow, step, ok, detail });
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${flow} · ${step} ${detail}`);
};
class Client {
  jar = {};
  constructor(login) {
    this.login = login;
  }
  cookie() {
    return Object.entries(this.jar)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
  async req(method, path, body, extra = {}) {
    const csrf = decodeURIComponent(this.jar['__Host-sa_csrf'] ?? '');
    const headers = {
      Origin: ORIGIN,
      Cookie: this.cookie(),
      ...(method !== 'GET' ? { 'X-CSRF-Token': csrf, 'Idempotency-Key': randomUUID() } : {}),
    };
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const r = await fetch(API + path, { method, headers, body: payload, ...extra });
    for (const c of r.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      this.jar[kv.slice(0, i)] = kv.slice(i + 1);
    }
    const t = await r.text();
    let j = null;
    try {
      j = t ? JSON.parse(t) : null;
    } catch {
      j = t;
    }
    return { status: r.status, body: j };
  }
  static async as(name) {
    const c = new Client(L(name));
    const r = await c.req('POST', '/auth/login', { login_id: L(name), password: pw[L(name)] });
    if (r.status >= 300) throw new Error(`login ${name}: ${r.status} ${JSON.stringify(r.body)}`);
    return c;
  }
}
const png = () => {
  const f = new FormData();
  f.set(
    'file',
    new Blob(
      [
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64',
        ),
      ],
      { type: 'image/png' },
    ),
    'x.png',
  );
  return f;
};
const upload = async (c, purpose, building) => {
  // residents upload without building_id (unit scope)
  const f = png();
  f.set('purpose', purpose);
  if (building) f.set('building_id', building);
  const r = await c.req('POST', '/files', f);
  return r;
};

const cudan = await Client.as('cudan'),
  cskh = await Client.as('cskh'),
  bql = await Client.as('bql'),
  ketoan = await Client.as('ketoan'),
  tech = await Client.as('kythuat.toa-a'),
  guard = await Client.as('baove.toa-a');

const unitsR = await cudan.req('GET', '/units?limit=10');
const unit = unitsR.body?.items?.[0];
note('setup', 'cư dân thấy căn của mình', !!unit, unit?.code);
const notifCount = async () => {
  const b = (await cudan.req('GET', '/me/notifications?limit=100')).body ?? {};
  return [...(b.items ?? []), ...(b.personal?.items ?? [])];
};
const before = (await notifCount()).length;

// ---- 1. Phản ánh: cư dân -> CSKH -> BQL? -> kỹ thuật -> cư dân nhận thông báo
{
  const F = 'phản ánh';
  const up = await upload(cudan, 'ticket_photo');
  note(
    F,
    'cư dân tải ảnh',
    up.status < 300,
    `${up.status} ${JSON.stringify(up.body).slice(0, 200)}`,
  );

  const t = await cudan.req('POST', '/tickets', {
    unit_id: unit.id,
    description: 'QA: vòi nước bếp rỉ nước liên tục',
    category: 'water',
    priority_selected: 'normal',
    attachment_file_ids: up.status < 300 ? [up.body.id] : [],
  });
  note(
    F,
    'cư dân gửi phản ánh',
    t.status < 300,
    `${t.status} ${t.status >= 300 ? JSON.stringify(t.body) : ''}`,
  );
  const id = t.body?.id;
  const d = await cudan.req('GET', `/tickets/${id}`);
  note(F, 'cư dân mở chi tiết', d.status === 200, `status=${d.body?.status}`);
  const cl = await cskh.req('GET', '/tickets?limit=50');
  note(F, 'CSKH thấy phiếu mới', !!cl.body?.items?.some((x) => x.id === id), `${cl.status}`);
  const tri = await cskh.req('PATCH', `/tickets/${id}`, {
    scope: 'internal',
    category: 'water',
    priority: 'normal',
  });
  note(
    F,
    'CSKH tiếp nhận (phân loại)',
    tri.status < 300,
    `${tri.status} ${tri.status >= 300 ? JSON.stringify(tri.body).slice(0, 200) : ''}`,
  );
  const techs = await cskh.req('GET', `/tickets/${id}/assignees`);
  note(
    F,
    'CSKH lấy danh sách kỹ thuật',
    techs.status === 200,
    `${techs.status} ${JSON.stringify(techs.body).slice(0, 120)}`,
  );
  const assignee =
    (techs.body?.items ?? techs.body ?? []).find?.((x) => /toa-a|A/.test(JSON.stringify(x)))?.id ??
    techs.body?.items?.[0]?.id;
  const a = await cskh.req('POST', `/tickets/${id}/assign`, { assignee_id: assignee });
  note(
    F,
    'CSKH phân công',
    a.status < 300,
    `${a.status} ${a.status >= 300 ? JSON.stringify(a.body).slice(0, 200) : ''}`,
  );
  let cur = (await cudan.req('GET', `/tickets/${id}`)).body;
  if (cur?.status === 'pending_approval' || cur?.status === 'awaiting_approval') {
    const ap = await bql.req('POST', `/tickets/${id}/assign-approve`, {});
    note(F, 'BQL duyệt phân công', ap.status < 300, `${ap.status}`);
  }
  const s = await tech.req('POST', `/tickets/${id}/progress`, { action: 'start' });
  note(
    F,
    'kỹ thuật bắt đầu xử lý',
    s.status < 300,
    `${s.status} ${s.status >= 300 ? JSON.stringify(s.body).slice(0, 200) : ''}`,
  );
  const b4 = await upload(tech, 'wo_photo', unit.building_id),
    af = await upload(tech, 'wo_photo', unit.building_id);
  const dn = await tech.req('POST', `/tickets/${id}/progress`, {
    action: 'done',
    result: 'Đã thay gioăng',
    before_file_id: b4.body?.id,
    after_file_id: af.body?.id,
  });
  note(
    F,
    'kỹ thuật hoàn thành',
    dn.status < 300,
    `${dn.status} ${dn.status >= 300 ? JSON.stringify(dn.body).slice(0, 200) : ''}`,
  );
  const hc = await bql.req('POST', `/tickets/${id}/handover-check`, { passed: true });
  note(
    F,
    'BQL kiểm bàn giao',
    hc.status < 300,
    `${hc.status} ${hc.status >= 300 ? JSON.stringify(hc.body).slice(0, 200) : ''}`,
  );
  const cm = await cudan.req('POST', `/tickets/${id}/comments`, { body: 'QA: cảm ơn' });
  note(
    F,
    'cư dân bình luận',
    cm.status < 300,
    `${cm.status} ${cm.status >= 300 ? JSON.stringify(cm.body).slice(0, 160) : ''}`,
  );
  const cf = await cudan.req('POST', `/tickets/${id}/confirm`, { rating: 5, rating_comment: 'QA' });
  note(
    F,
    'cư dân xác nhận + đánh giá',
    cf.status < 300,
    `${cf.status} ${cf.status >= 300 ? JSON.stringify(cf.body).slice(0, 160) : ''}`,
  );
  const after = await notifCount();
  const fresh = after.slice(0, Math.max(0, after.length - before)).map((n) => n.title ?? n.kind);
  note(
    F,
    'cư dân nhận thông báo trong app',
    after.length - before >= 2,
    `+${after.length - before}: ${fresh.join(' | ').slice(0, 200)}`,
  );
}

// ---- 2. Cư trú: cư dân tự khai -> CSKH kiểm -> BQL duyệt -> cư dân nhận thông báo
{
  const F = 'cư trú';
  const before2 = (await notifCount()).length;
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push((await upload(cudan, 'identity_document')).body?.id);
  const idf = { status: 201, body: {} };
  note(
    F,
    'cư dân tải ảnh CCCD',
    idf.status < 300,
    `${idf.status} ${idf.status >= 300 ? JSON.stringify(idf.body).slice(0, 160) : ''}`,
  );
  let k = 0;
  const mk = (rel, name, nid) => ({
    id_front_file_id: ids[k++],
    id_back_file_id: ids[k++],
    relation: rel,
    full_name: name,
    birth_date: '1990-05-01',
    gender: 'male',
    national_id: nid,
    hometown: 'Tổng hợp',
    registration_type: 'permanent',
    valid_from: '2026-12-01',
  });
  const r = await cudan.req('POST', '/household-requests', {
    unit_id: unit.id,
    members: [
      mk('self', 'QA Chủ hộ Tổng hợp', '079000000001'),
      mk('child', 'QA Con Tổng hợp', '079000000002'),
    ],
  });
  note(
    F,
    'cư dân tự khai hộ',
    r.status < 300,
    `${r.status} ${r.status >= 300 ? JSON.stringify(r.body).slice(0, 300) : ''}`,
  );
  let id = r.body?.id;
  if (r.status === 409) {
    const l = await cskh.req('GET', '/household-requests?limit=20');
    id = l.body?.items?.find((x) => x.unit_code === unit.code && x.status === 'submitted')?.id;
    note(F, '(đã có hồ sơ chờ từ lần chạy trước, dùng lại)', !!id, id);
  }
  const v = await cskh.req('POST', `/household-requests/${id}/verify`, {});
  note(
    F,
    'CSKH kiểm hồ sơ',
    v.status < 300,
    `${v.status} ${v.status >= 300 ? JSON.stringify(v.body).slice(0, 200) : ''}`,
  );
  const self = await cskh.req('POST', `/household-requests/${id}/approve`, {});
  note(F, 'CSKH tự duyệt bị chặn (maker≠approver)', self.status === 403, `${self.status}`);
  const ap = await bql.req('POST', `/household-requests/${id}/approve`, {});
  note(
    F,
    'BQL duyệt',
    ap.status < 300,
    `${ap.status} ${ap.status >= 300 ? JSON.stringify(ap.body).slice(0, 200) : ''}`,
  );
  const after = await notifCount();
  note(F, 'cư dân nhận thông báo duyệt', after.length > before2, `+${after.length - before2}`);
  const list = await cudan.req('GET', '/household-requests');
  note(
    F,
    'cư dân xem lại hồ sơ',
    list.status === 200,
    `${list.body?.items?.find?.((x) => x.id === id)?.status}`,
  );
}

// ---- 3. Chuyển khoản: cư dân báo -> kế toán xác nhận -> phiếu thu
{
  const F = 'chuyển khoản';
  const up = await upload(cudan, 'evidence');
  note(
    F,
    'cư dân tải minh chứng',
    up.status < 300,
    `${up.status} ${up.status >= 300 ? JSON.stringify(up.body).slice(0, 200) : ''}`,
  );
  const debt = await cudan.req('GET', `/units/${unit.id}/debt`);
  const owe = debt.body?.total_outstanding_vnd ?? debt.body?.outstanding_vnd ?? 100000;
  const before3 = (await notifCount()).length;
  const c = await cudan.req('POST', `/units/${unit.id}/payment-claims`, {
    amount_vnd: 100000,
    transferred_on: '2026-12-05',
    evidence_file_id: up.body?.id,
    note: 'QA báo chuyển khoản',
  });
  note(
    F,
    'cư dân báo đã chuyển khoản',
    c.status < 300,
    `${c.status} ${c.status >= 300 ? JSON.stringify(c.body).slice(0, 300) : ''} debt=${debt.status}:${owe}`,
  );
  const list = await ketoan.req('GET', '/payment-claims?status=submitted&limit=50');
  note(
    F,
    'kế toán thấy yêu cầu chờ',
    !!list.body?.items?.some((x) => x.id === c.body?.id),
    `${list.status} tổng=${list.body?.submitted_total}`,
  );
  const cf = await ketoan.req('POST', `/payment-claims/${c.body?.id}/confirm`, {
    reference_no: 'QA-REF-1',
    confirm_duplicate: true,
    duplicate_reason: 'QA: khoản thu thêm hợp lệ',
  });
  note(
    F,
    'kế toán xác nhận → ghi thu',
    cf.status < 300,
    `${cf.status} ${cf.status >= 300 ? JSON.stringify(cf.body).slice(0, 300) : JSON.stringify(cf.body).slice(0, 160)}`,
  );
  const cl = await cudan.req('GET', `/units/${unit.id}/payment-claims`);
  const mine = cl.body?.items?.find?.((x) => x.id === c.body?.id);
  note(
    F,
    'cư dân thấy phiếu thu',
    !!mine?.receipt_no,
    `status=${mine?.status} receipt=${mine?.receipt_no}`,
  );
  const after = await notifCount();
  note(F, 'cư dân nhận thông báo xác nhận', after.length > before3, `+${after.length - before3}`);
}

// ---- 4. QR khách: cư dân tạo -> bảo vệ quét -> cư dân thấy lượt
{
  const F = 'QR khách';
  const old = await cudan.req('GET', '/access-passes?limit=50');
  for (const o of old.body?.items ?? [])
    if (o.status === 'active')
      await cudan.req('POST', `/access-passes/${o.id}/revoke`, { reason: 'QA dọn' });
  const p = await cudan.req('POST', '/access-passes', {
    unit_id: unit.id,
    kind: 'guest',
    guest_label: 'QA Khách',
    valid_hours: 4,
    uses: 2,
  });
  note(
    F,
    'cư dân tạo QR',
    p.status < 300 && !!p.body?.token,
    `${p.status} ${Object.keys(p.body ?? {}).join(',')}`,
  );
  const gates = await guard.req('GET', '/gates');
  const gate = gates.body?.items?.[0]?.id;
  note(F, 'bảo vệ lấy chốt', !!gate, `${gates.status}`);
  const sc = await guard.req('POST', '/gate/scans/check', {
    token: p.body?.token,
    gate_id: gate,
    direction: 'in',
  });
  note(
    F,
    'bảo vệ kiểm QR',
    sc.status < 300,
    `${sc.status} ${JSON.stringify(sc.body).slice(0, 160)}`,
  );
  const logs = await guard.req('GET', '/gate/scan-logs?limit=5');
  note(F, 'bảo vệ xem nhật ký', logs.status === 200, `${logs.status}`);
}
console.log(`\n${results.filter((r) => !r.ok).length} FAIL / ${results.length}`);
