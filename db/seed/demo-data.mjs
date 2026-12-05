// Demo content for DEMO-05 and DEMO-08 (QA-30, QA-31): amenities with one rule version each, and approved
// house-rule documents the FAQ assistant can quote. Synthetic (D-022): the names say so and no value is a
// fact about a real building; the real amenity catalogue is still to be supplied (SR-08).
// Everything belongs to one building (the demo resident's), so suites that build their own buildings do not
// see it.

export const DEMO_BUILDING = 'A';

/** Rules are effective from the seed date; times are local (Vietnam). */
export const AMENITIES = [
  {
    name: 'Sân cầu lông (tổng hợp)',
    rule: {
      mode: 'slot',
      openTime: '06:00',
      closeTime: '22:00',
      slotMinutes: 60,
      capacity: null,
      quotaCount: 2,
      quotaPeriod: 'week',
      requiresApproval: false,
      cancelBeforeMinutes: 120,
      rulesText:
        'Đi giày đế mềm, dọn sạch sân sau khi chơi. Hủy lượt trước giờ chơi ít nhất 2 giờ.',
    },
  },
  {
    name: 'Phòng sinh hoạt cộng đồng (tổng hợp)',
    rule: {
      mode: 'slot',
      openTime: '08:00',
      closeTime: '20:00',
      slotMinutes: 120,
      capacity: null,
      quotaCount: 2,
      quotaPeriod: 'month',
      requiresApproval: true,
      cancelBeforeMinutes: 1440,
      rulesText: 'Lượt đặt cần Hành chính duyệt. Trả phòng đúng giờ và dọn vệ sinh sau khi dùng.',
    },
  },
  {
    name: 'Phòng tập thể dục (tổng hợp)',
    rule: {
      mode: 'capacity',
      openTime: '05:00',
      closeTime: '21:00',
      slotMinutes: 60,
      capacity: 10,
      quotaCount: null,
      quotaPeriod: null,
      requiresApproval: false,
      cancelBeforeMinutes: 60,
      rulesText: 'Mỗi khung giờ tối đa 10 người. Mang khăn riêng, trả tạ về đúng chỗ.',
    },
  },
];

/**
 * Approved documents. The FAQ assistant quotes one paragraph that holds all words of a short question
 * or most words of a longer one (QA-33); `questions` lists wordings that are known to be answered. A paragraph must not hold a flat
 * code, a phone number or an e-mail address: the assistant never quotes such a paragraph.
 */
export const KB_DOCUMENTS = [
  {
    code: 'DEMO-NQ-GUI-XE',
    title: 'Nội quy gửi xe (tổng hợp)',
    body: [
      '## Đăng ký thẻ xe\nCư dân đăng ký thẻ xe tại quầy Hành chính, mang theo giấy đăng ký xe. Thẻ xe được cấp trong 3 ngày làm việc.',
      '## Tốc độ trong hầm xe\nXe chạy trong hầm xe với tốc độ tối đa 5 km một giờ và phải bật đèn.',
    ].join('\n\n'),
    questions: ['Đăng ký thẻ xe', 'Tốc độ trong hầm xe'],
  },
  {
    code: 'DEMO-NQ-DO-RAC',
    title: 'Quy định đổ rác (tổng hợp)',
    body: [
      '## Giờ đổ rác\nCư dân đổ rác sinh hoạt từ 6 giờ đến 8 giờ và từ 18 giờ đến 20 giờ hằng ngày, tại phòng rác của mỗi tầng.',
      '## Rác cồng kềnh\nĐồ nội thất cũ và rác cồng kềnh phải đăng ký với Ban quản lý trước khi chuyển đi.',
    ].join('\n\n'),
    questions: ['Giờ đổ rác', 'Rác cồng kềnh'],
  },
  {
    code: 'DEMO-NQ-THI-CONG',
    title: 'Quy định thi công sửa chữa (tổng hợp)',
    body: [
      '## Đăng ký thi công\nCư dân đăng ký thi công sửa chữa với Ban quản lý trước ngày bắt đầu, kèm nội dung công việc và danh sách thợ.',
      '## Giờ thi công sửa chữa\nThi công sửa chữa trong giờ từ 8 giờ đến 11 giờ 30 và từ 14 giờ đến 17 giờ, từ thứ Hai đến thứ Sáu. Không thi công ngày lễ.',
    ].join('\n\n'),
    questions: ['Đăng ký thi công', 'Giờ thi công sửa chữa'],
  },
];

/**
 * Live payment demo (PAY-01, D-166, online seed only): one issued notice of an old period on the demo resident's
 * unit, small enough for the Live cap (50.000 đ per intent). The resident pays it by VietQR with real money; the
 * intent of this period covers only this line (FR-PAY-19 takes the debt due through the period). Fixed values only.
 */
export const LIVE_DEMO = {
  period: '2026-10',
  periodStart: '2026-09-26',
  cutoff: '2026-10-25',
  due: '2026-11-05',
  issuedAt: '2026-10-26T02:00:00Z',
  amountVnd: 20_000,
  reason: 'Khoản demo thanh toán thật qua VietQR (D-166, dữ liệu tổng hợp)',
};
