// Pure data and helpers of the rich demo seed (demo-rich.mjs). No database, no clock: every date is a fixed
// string and "today" is DEMO_TODAY, so the overdue states do not depend on the machine's time. All synthetic
// (D-022): names end in "(demo)", logins/mails use example.test, ids are made-up 12-digit numbers.

/** The business day the data is written for (Vietnam, D-071). Overdue = due_date before this day. */
export const DEMO_TODAY = '2026-12-06';
export const MARKER_EMAIL = 'seed.demo-rich@example.test';
export const MARKER_NAME = 'Đánh dấu seed demo-rich (tổng hợp)';
export const LOCK_KEY = 'sa_demo_rich_seed';

// ---------- small pure helpers ----------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pad = (n, w = 2) => String(n).padStart(w, '0');
export const addDays = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** `at('2026-10-26', 9, 30)` → ISO instant at 09:30 Vietnam time (UTC+7). */
export const at = (date, h = 9, m = 0) =>
  new Date(`${date}T${pad(h)}:${pad(m)}:00+07:00`).toISOString();

// ---------- periods ----------
/** 13 billing periods: 2025-11 … 2026-11 (12 consumptions). Cutoff the 25th, period starts the 26th before. */
export function billingPeriods() {
  const out = [];
  for (let i = 0; i < 13; i++) {
    const y = 2025 + Math.floor((10 + i) / 12);
    const m = ((10 + i) % 12) + 1;
    const code = `${y}-${pad(m)}`;
    const cutoff = `${code}-25`;
    out.push({ code, cutoff, start: prevMonth26(y, m) });
  }
  return out;
}
function prevMonth26(y, m) {
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return `${py}-${pad(pm)}-26`;
}
/** Periods that get fee notices (the last three). */
export const NOTICE_PERIODS = ['2026-09', '2026-10', '2026-11'];
export const FEE_DUE_DAYS = 15;
export const MGMT_PRICE_PER_M2 = 9500;
export const PARKING_PRICE = { car: 1_200_000, motorbike: 120_000, bicycle: 50_000 };
export const WATER_TIERS = [
  { from: 0, to: 10, price: 6000 },
  { from: 10, to: 20, price: 7500 },
  { from: 20, to: null, price: 9000 },
];
/** Water amount (VND) of a consumption in m³×1000, through the tier table. */
export function waterAmount(milli) {
  let total = 0;
  for (const t of WATER_TIERS) {
    const hi = t.to === null ? Infinity : t.to * 1000;
    const part = Math.max(0, Math.min(milli, hi) - t.from * 1000);
    total += (part * t.price) / 1000;
  }
  return Math.round(total);
}

// ---------- households ----------
const LAST = [
  'Nguyễn',
  'Trần',
  'Lê',
  'Phạm',
  'Hoàng',
  'Vũ',
  'Đặng',
  'Bùi',
  'Đỗ',
  'Hồ',
  'Ngô',
  'Dương',
];
const MID_M = ['Văn', 'Minh', 'Quốc', 'Hữu', 'Thanh', 'Đức', 'Gia', 'Anh'];
const MID_F = ['Thị', 'Ngọc', 'Thu', 'Mai', 'Bảo', 'Khánh', 'Phương', 'Hoài'];
const GIVEN_M = [
  'An',
  'Bình',
  'Cường',
  'Dũng',
  'Hải',
  'Khoa',
  'Long',
  'Nam',
  'Phúc',
  'Sơn',
  'Tuấn',
  'Việt',
];
const GIVEN_F = [
  'Anh',
  'Châu',
  'Dung',
  'Hà',
  'Lan',
  'Linh',
  'Ngân',
  'Oanh',
  'Trang',
  'Uyên',
  'Vy',
  'Yến',
];
const HOMETOWNS = [
  'Hà Nội',
  'Nghệ An',
  'Thanh Hóa',
  'Đà Nẵng',
  'Cần Thơ',
  'Hải Phòng',
  'Quảng Nam',
  'Bình Định',
];

/** Person n (1-based, never reused): deterministic, labelled synthetic. */
export function makePerson(n, role) {
  const r = mulberry32(1000 + n);
  const female = r() < 0.5;
  const mid = (female ? MID_F : MID_M)[Math.floor(r() * 8)];
  const given = (female ? GIVEN_F : GIVEN_M)[Math.floor(r() * 12)];
  const last = LAST[Math.floor(r() * LAST.length)];
  const age = role === 'child' ? 3 + Math.floor(r() * 12) : 24 + Math.floor(r() * 40);
  return {
    fullName: `${last} ${mid} ${given} (demo)`,
    phone: `0912${pad(n, 6)}`,
    email: `nguoi.rich${pad(n, 3)}@example.test`,
    gender: female ? 'female' : 'male',
    birthDate: `${2026 - age}-${pad(1 + Math.floor(r() * 12))}-${pad(1 + Math.floor(r() * 28))}`,
    nationalId: `990${pad(n, 9)}`,
    hometown: HOMETOWNS[Math.floor(r() * HOMETOWNS.length)],
  };
}

/** Units that get residents besides the four base ones (A-0101, A-0102, A-0103, B-0103 already have some). */
export function newResidentUnits() {
  const codes = [];
  for (const p of [4, 5, 6]) codes.push(`A-01${pad(p)}`);
  for (let f = 2; f <= 6; f++) for (let p = 1; p <= 6; p++) codes.push(`A-${pad(f)}${pad(p)}`);
  for (const p of [1, 2, 4, 5, 6]) codes.push(`B-01${pad(p)}`);
  for (let p = 1; p <= 6; p++) codes.push(`B-02${pad(p)}`);
  return codes;
}
export const BASE_RESIDENT_UNITS = ['A-0101', 'A-0102', 'A-0103', 'B-0103'];

/**
 * Household shape of the k-th new unit: who lives there. `tenant` = the owner lets it (BR-101).
 * Returns member roles in insert order; the first is the owner.
 */
export function householdShape(k) {
  const shape = [{ type: 'owner', role: 'adult' }];
  if (k % 4 === 0) shape.push({ type: 'tenant', role: 'adult' });
  if (k % 4 === 0 && k % 8 === 0) shape.push({ type: 'cohabitant', role: 'adult' });
  if (k % 4 !== 0 && k % 3 === 0) shape.push({ type: 'cohabitant', role: 'adult' });
  if (k % 4 !== 0 && k % 5 === 0) shape.push({ type: 'cohabitant', role: 'child' });
  return shape;
}

/** Vehicles of the unit index u: [{ type, plate }]. */
export function vehiclePlan(u) {
  const r = mulberry32(5000 + u);
  const out = [];
  const motos = u % 5 === 0 && u !== 0 ? 0 : 1 + (u % 2);
  for (let i = 0; i < motos; i++) out.push('motorbike');
  if (u % 4 === 1) out.push('car');
  if (u % 7 === 2) out.push('bicycle');
  return out.map((type, i) => ({
    type,
    plate: `${type === 'car' ? '51A' : '59X'}${1 + Math.floor(r() * 9)}-${pad(u, 3)}.${pad(10 + i * 7 + Math.floor(r() * 80))}`,
  }));
}

// ---------- water readings ----------
/** Per-unit consumption (m³×1000) for 13 periods; index 0 is only the baseline reading. */
export function consumptionSeries(u, periods, anomalies) {
  const r = mulberry32(9000 + u);
  const base = 6 + (u % 9);
  return periods.map((p, i) => {
    if (i === 0) return null;
    const month = Number(p.code.slice(5));
    const season = month >= 6 && month <= 8 ? 2 : 0;
    let m3 = base + season + (r() * 4 - 2);
    const hit = anomalies.find((a) => a.unitIdx === u && a.period === p.code);
    if (hit) m3 = hit.m3 ?? m3 * hit.factor;
    return Math.max(0, Math.round(m3 * 1000));
  });
}
/** Unit index (position in the demo unit list) → anomaly planted in its water history (FR-MTR / AI A3). */
export const ANOMALIES = [
  { unitIdx: 7, period: '2026-08', rule: 'jump', factor: 5, status: 'open' },
  { unitIdx: 12, period: '2026-10', rule: 'zero_streak', m3: 0, status: 'open' },
  { unitIdx: 12, period: '2026-11', rule: null, m3: 0 },
  { unitIdx: 21, period: '2026-06', rule: 'zscore', m3: 26, status: 'open' },
  {
    unitIdx: 30,
    period: '2026-09',
    rule: 'jump',
    factor: 4,
    status: 'closed',
    conclusion: 'false_alarm',
  },
];
export const MASTER_LOSS = [
  { building: 'A', period: '2026-07', status: 'open' },
  { building: 'B', period: '2026-10', status: 'closed', conclusion: 'confirmed' },
];

// ---------- tickets ----------
/** Ticket flow of each status: the transitions walked from `new`. */
export const TICKET_PATH = {
  new: ['new'],
  triaged: ['new', 'triaged'],
  assigned: ['new', 'triaged', 'assigned'],
  in_progress: ['new', 'triaged', 'assigned', 'in_progress'],
  waiting_material: ['new', 'triaged', 'assigned', 'in_progress', 'waiting_material'],
  pending_confirm: ['new', 'triaged', 'assigned', 'in_progress', 'pending_confirm'],
  closed: ['new', 'triaged', 'assigned', 'in_progress', 'pending_confirm', 'closed'],
  reopened: ['new', 'triaged', 'assigned', 'in_progress', 'pending_confirm', 'closed', 'reopened'],
};
/** unitIdx 0 = A-0101 (the resident demo account); others are entered by Hành chính. */
export const TICKETS = [
  {
    s: 'new',
    c: 'water',
    p: 'normal',
    u: 0,
    d: 'Vòi nước bếp chảy yếu từ hôm qua, nghi nghẹt lọc.',
  },
  {
    s: 'triaged',
    c: 'electric',
    p: 'high',
    u: 0,
    d: 'Ổ cắm phòng ngủ nóng và có mùi khét khi sạc.',
    scope: 'internal',
  },
  {
    s: 'in_progress',
    c: 'elevator',
    p: 'normal',
    u: 0,
    d: 'Thang máy số 2 dừng chậm ở tầng 1, kêu to.',
    scope: 'common',
  },
  {
    s: 'pending_confirm',
    c: 'cleaning',
    p: 'normal',
    u: 0,
    d: 'Hành lang trước cửa căn hộ có vết ố, nhờ vệ sinh.',
    scope: 'common',
  },
  {
    s: 'closed',
    c: 'water',
    p: 'normal',
    u: 0,
    d: 'Rò rỉ nhẹ ở van xả bồn rửa mặt.',
    scope: 'internal',
    rating: 5,
    rc: 'Kỹ thuật đến đúng hẹn, xử lý gọn.',
  },
  {
    s: 'reopened',
    c: 'noise',
    p: 'normal',
    u: 0,
    d: 'Tiếng khoan từ căn tầng trên ngoài giờ cho phép.',
    scope: 'common',
  },
  { s: 'new', c: 'parking', p: 'normal', u: 3, d: 'Có xe lạ đỗ chiếm chỗ xe máy của tôi ở hầm.' },
  {
    s: 'new',
    c: 'security',
    p: 'urgent',
    u: 5,
    d: 'Cửa chính tầng 3 không khóa được, người lạ ra vào.',
  },
  {
    s: 'triaged',
    c: 'electric',
    p: 'normal',
    u: 6,
    d: 'Đèn hành lang tầng 4 hư mấy hôm nay.',
    scope: 'common',
  },
  {
    s: 'triaged',
    c: 'facility',
    p: 'normal',
    u: 9,
    d: 'Máy lạnh phòng khách chảy nước, còn bảo hành.',
    scope: 'warranty',
  },
  {
    s: 'assigned',
    c: 'water',
    p: 'high',
    u: 10,
    d: 'Ống thoát nước nhà tắm bị tắc, nước dâng.',
    scope: 'internal',
  },
  {
    s: 'assigned',
    c: 'elevator',
    p: 'normal',
    u: 14,
    d: 'Nút bấm thang máy tầng 5 liệt.',
    scope: 'common',
  },
  {
    s: 'in_progress',
    c: 'electric',
    p: 'high',
    u: 15,
    d: 'Cầu dao tổng nhảy liên tục khi bật máy lạnh.',
    scope: 'internal',
  },
  {
    s: 'in_progress',
    c: 'facility',
    p: 'normal',
    u: 17,
    d: 'Cửa kính ban công bị kẹt ray trượt.',
    scope: 'internal',
  },
  {
    s: 'waiting_material',
    c: 'water',
    p: 'normal',
    u: 18,
    d: 'Thay van áp lực nước, chờ linh kiện đặt hàng.',
    scope: 'internal',
    wait: 'Chờ van áp lực đặt từ nhà cung cấp, dự kiến 5 ngày.',
  },
  {
    s: 'waiting_material',
    c: 'electric',
    p: 'normal',
    u: 22,
    d: 'Thay bóng đèn LED hành lang đặc biệt.',
    scope: 'common',
    wait: 'Chờ bóng LED đúng công suất, đã báo mua.',
  },
  {
    s: 'pending_confirm',
    c: 'water',
    p: 'normal',
    u: 23,
    d: 'Sửa vòi sen bị rỉ.',
    scope: 'internal',
  },
  {
    s: 'pending_confirm',
    c: 'cleaning',
    p: 'normal',
    u: 25,
    d: 'Thu gom rác cồng kềnh tại phòng rác tầng 2.',
    scope: 'common',
  },
  {
    s: 'closed',
    c: 'electric',
    p: 'high',
    u: 26,
    d: 'Thay ổ cắm bị cháy xém trong bếp.',
    scope: 'internal',
    rating: 4,
    rc: 'Xong nhanh, nhưng để lại chút bụi.',
  },
  {
    s: 'closed',
    c: 'water',
    p: 'normal',
    u: 27,
    d: 'Vòi xịt vệ sinh bị gãy.',
    scope: 'internal',
    rating: 5,
    rc: 'Rất hài lòng.',
  },
  {
    s: 'closed',
    c: 'elevator',
    p: 'normal',
    u: 29,
    d: 'Thang máy dừng giữa tầng 3 buổi sáng.',
    scope: 'common',
    rating: 2,
    rc: 'Xử lý chậm, phải gọi nhiều lần.',
  },
  {
    s: 'closed',
    c: 'noise',
    p: 'normal',
    u: 31,
    d: 'Tiếng ồn từ máy bơm hầm B1 ban đêm.',
    scope: 'common',
    rating: 3,
    rc: 'Đã giảm nhưng vẫn còn nghe.',
  },
  {
    s: 'closed',
    c: 'facility',
    p: 'normal',
    u: 33,
    d: 'Cánh cửa chống cháy tầng 6 không tự đóng.',
    scope: 'common',
    rating: 1,
    rc: 'Chưa khắc phục triệt để.',
  },
  {
    s: 'reopened',
    c: 'water',
    p: 'high',
    u: 34,
    d: 'Trần nhà tắm thấm nước từ căn trên.',
    scope: 'outside',
  },
  {
    s: 'new',
    c: 'other',
    p: 'normal',
    u: 36,
    d: 'Xin hướng dẫn đăng ký thi công cải tạo nhà bếp.',
  },
  {
    s: 'triaged',
    c: 'security',
    p: 'normal',
    u: 38,
    d: 'Camera khu gửi xe tầng hầm bị lệch hướng.',
    scope: 'common',
  },
  {
    s: 'assigned',
    c: 'electric',
    p: 'normal',
    u: 41,
    d: 'Đèn cảm ứng cầu thang bộ khu B không sáng.',
    scope: 'common',
  },
  {
    s: 'in_progress',
    c: 'water',
    p: 'normal',
    u: 44,
    d: 'Bơm tăng áp nước tầng thượng kêu bất thường.',
    scope: 'common',
  },
];
export const COMMENT_BODIES = {
  ADMIN_CSKH: [
    'Đã tiếp nhận phản ánh, đang phân loại.',
    'Đã chuyển bộ phận kỹ thuật xử lý, sẽ báo lại khi có lịch.',
    'Chúng tôi đã liên hệ cư dân để hẹn giờ.',
  ],
  TECH: [
    'Đã kiểm tra tại chỗ, cần thêm thời gian xử lý.',
    'Đã xử lý xong, nhờ cư dân kiểm tra lại.',
    'Đang chờ vật tư, sẽ cập nhật ngay khi nhận được.',
  ],
  BQL_HEAD: [
    'Ưu tiên xử lý trong ngày vì ảnh hưởng nhiều căn.',
    'Đã duyệt phương án xử lý và chi phí.',
  ],
  RESIDENT: [
    'Cảm ơn Ban quản lý, tôi sẽ ở nhà vào chiều nay.',
    'Tôi đã kiểm tra, vẫn còn hiện tượng, nhờ xem lại.',
    'Đã ổn, cảm ơn kỹ thuật viên.',
  ],
};

// ---------- notifications (personal) ----------
export const NOTIFICATIONS = {
  resident: [
    [
      'fee_notice',
      'Thông báo phí kỳ 2026-11',
      'Thông báo phí kỳ 2026-11 đã phát hành, hạn thanh toán 10/12/2026.',
      '/notices',
      '2026-11-26',
    ],
    [
      'fee_notice',
      'Thông báo phí kỳ 2026-09',
      'Thông báo phí kỳ 2026-09 đã phát hành.',
      '/notices',
      '2026-09-26',
    ],
    [
      'payment',
      'Đã ghi nhận thanh toán',
      'Ban quản lý đã nhận khoản thanh toán kỳ 2026-09 của căn hộ.',
      '/notices',
      '2026-10-04',
    ],
    [
      'payment_claim',
      'Đã nhận báo chuyển khoản',
      'Kế toán sẽ đối chiếu và xác nhận báo chuyển khoản kỳ 2026-11 của bạn.',
      '/notices',
      '2026-12-04',
    ],
    [
      'ticket_update',
      'Phản ánh đang được xử lý',
      'Phản ánh về thang máy đã chuyển cho kỹ thuật.',
      '/tickets',
      '2026-12-01',
    ],
    [
      'ticket_update',
      'Phản ánh chờ bạn xác nhận',
      'Phản ánh về vệ sinh hành lang đã xử lý xong, vui lòng xác nhận.',
      '/tickets',
      '2026-12-03',
    ],
    [
      'debt_reminder',
      'Nhắc khoản phí quá hạn',
      'Căn hộ còn khoản phí kỳ 2026-10 quá hạn, vui lòng thanh toán.',
      '/notices',
      '2026-11-16',
    ],
    [
      'qr_pass',
      'Mã khách sắp hết hạn',
      'Mã QR khách “Khách thăm cuối tuần” hết hạn ngày 08/12/2026.',
      '/access-passes',
      '2026-12-05',
    ],
    [
      'amenity',
      'Đặt chỗ được xác nhận',
      'Lượt đặt sân cầu lông ngày 07/12/2026 đã được xác nhận.',
      '/amenities',
      '2026-12-04',
    ],
    [
      'household',
      'Khai báo cư trú đang chờ duyệt',
      'Hồ sơ khai báo thành viên hộ đang chờ Ban quản lý xác minh.',
      '/households',
      '2026-12-05',
    ],
  ],
  staff: {
    ADMIN_CSKH: [
      ['ticket_new', 'Phản ánh mới', 'Có 3 phản ánh mới chưa phân loại.', '/tickets'],
      [
        'household',
        'Hồ sơ khai báo cư trú',
        'Có 4 hồ sơ khai báo cư trú chờ xác minh.',
        '/households',
      ],
    ],
    BQL_HEAD: [
      [
        'household',
        'Hồ sơ chờ duyệt',
        'Có 2 hồ sơ khai báo cư trú đã xác minh, chờ duyệt.',
        '/households',
      ],
      [
        'anomaly',
        'Cảnh báo bất thường nước',
        'Có 3 cảnh báo bất thường chỉ số nước đang mở.',
        '/anomalies',
      ],
    ],
    ACCOUNTANT: [
      ['debt', 'Công nợ quá hạn', 'Có nhiều căn quá hạn kỳ 2026-09 và 2026-10.', '/debts'],
      [
        'payment_claim',
        'Báo chuyển khoản chờ đối chiếu',
        'Có báo chuyển khoản kỳ 2026-11 đang chờ xác nhận.',
        '/debts',
      ],
    ],
    TREASURER: [
      [
        'payment_claim',
        'Báo chuyển khoản chờ xác nhận',
        'Có báo chuyển khoản cần đối chiếu sao kê.',
        '/debts',
      ],
    ],
    TECH: [
      [
        'ticket_assigned',
        'Việc mới được giao',
        'Bạn có việc mới trong danh sách phản ánh.',
        '/tickets',
      ],
    ],
    GUARD: [['gate', 'Mã khách mới', 'Có mã QR khách mới đăng ký cho hôm nay.', '/gate/logs']],
    SYSADMIN: [
      [
        'system',
        'Dữ liệu demo đã nạp',
        'Bộ dữ liệu demo phong phú đã được nạp (tổng hợp, D-022).',
        '/audit-logs',
      ],
    ],
    BQT_REP: [
      ['report', 'Báo cáo quý', 'Báo cáo thu chi và phản ánh quý 4 đã sẵn sàng.', '/reports'],
    ],
  },
};

// ---------- household declarations pending approval ----------
export const HOUSEHOLD_REQUESTS = [
  {
    unitIdx: 0,
    status: 'submitted',
    members: [
      ['spouse', 'permanent'],
      ['child', 'permanent'],
    ],
  },
  { unitIdx: 3, status: 'submitted', members: [['parent', 'temporary']] },
  {
    unitIdx: 8,
    status: 'submitted',
    members: [
      ['sibling', 'temporary'],
      ['other', 'temporary'],
    ],
  },
  { unitIdx: 11, status: 'submitted', members: [['spouse', 'permanent']] },
  { unitIdx: 16, status: 'verified', members: [['child', 'permanent']] },
  {
    unitIdx: 20,
    status: 'verified',
    members: [
      ['parent', 'permanent'],
      ['spouse', 'permanent'],
    ],
  },
  {
    unitIdx: 24,
    status: 'rejected',
    members: [['other', 'temporary']],
    reason: 'Thiếu ảnh giấy tờ tùy thân, vui lòng khai lại.',
  },
];
