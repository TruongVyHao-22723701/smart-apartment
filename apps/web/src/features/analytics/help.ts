// The five answers behind every figure (“Số liệu này là gì?”): what it is, where it comes from, how it is
// computed, how to read it and what it shows. Written in everyday Vietnamese and filled with the real numbers
// on screen, so a presenter can point at a card and say each sentence. Pure functions: no I/O, no LLM.
import {
  fmt0,
  fmt1,
  fmt2,
  fmtMillions,
  fmtPct,
  lastYear,
  longPeriod,
  monthText,
  previousPeriod,
  UNIT_TEXT,
} from './format';
import type { MetricMeta, OverviewDto, Utility } from './types';

export interface Explain {
  /** Là gì */
  what: string;
  /** Lấy từ đâu */
  source: string;
  /** Cách tính */
  calc: string;
  /** Cách đọc */
  read: string;
  /** Cho thấy điều gì */
  shows: string;
}

/** The labels shown in front of the five answers, in reading order. */
export const EXPLAIN_LABELS: readonly (readonly [keyof Explain, string])[] = [
  ['what', 'Là gì'],
  ['source', 'Lấy từ đâu'],
  ['calc', 'Cách tính'],
  ['read', 'Cách đọc'],
  ['shows', 'Cho thấy điều gì'],
];

const SIM = 'dữ liệu giả lập';

const SOURCE_TEXT: Record<MetricMeta['sources'][number], string> = {
  water_reading: 'chỉ số đồng hồ nước ghi hằng tháng',
  elec_reading_sim: 'số điện mô phỏng hằng tháng',
  fee_bill: 'thông báo phí và các khoản thanh toán',
  service_ticket: 'danh sách phiếu phản ánh',
};

/**
 * “Lấy từ đâu” from the `meta` the API sends with each figure: which records, how many flats and meters were
 * counted, which month. Without `meta` the caller's fallback wording is used.
 */
export function sourceLine(m: MetricMeta | null | undefined, fallback: string): string {
  if (!m || m.sources.length === 0) return `${fallback}, ${SIM}.`;
  const what = m.sources.map((s) => SOURCE_TEXT[s]).join(' và ');
  const counted = m.units_counted;
  const total = m.units_total;
  const scope =
    counted == null
      ? ''
      : ` của ${fmt0(counted)}${total != null && total !== counted ? `/${fmt0(total)}` : ''} căn`;
  const meters = m.meters_counted == null ? '' : ` (${fmt0(m.meters_counted)} đồng hồ có chỉ số)`;
  const when = m.period_code ? `, ${monthText(m.period_code)}` : ', tính đến hôm nay';
  const gap =
    counted != null && total != null && total > counted
      ? ` ${fmt0(total - counted)} căn chưa có chỉ số nên chưa được tính.`
      : '';
  return `${what.charAt(0).toUpperCase()}${what.slice(1)}${scope}${meters}${when}, ${SIM}.${gap}`;
}

/** The month a comparison really used (`meta`), falling back to the calendar month before. */
export function prevRef(m: MetricMeta | null | undefined, code: string): string {
  return monthText(
    m?.compare_kind === 'previous_period' && m.compare_period_code
      ? m.compare_period_code
      : previousPeriod(code),
  );
}
/** “cùng tháng năm ngoái (tháng 11/2025)”, from `meta` when it names the month. */
export function yearRefOf(m: MetricMeta | null | undefined, code: string): string {
  const used =
    m?.compare_kind === 'same_period_last_year' && m.compare_period_code
      ? m.compare_period_code
      : lastYear(code);
  return `cùng tháng năm ngoái (${monthText(used)})`;
}

/** The month a figure is compared with, as a phrase: “tháng 10/2026”. */
export function prevMonth(code: string): string {
  return monthText(previousPeriod(code));
}

/** Value one period earlier, recovered from today's value and the percentage change. */
function before(value: number | null, pct: number | null): number | null {
  return value == null || pct == null || pct <= -100 ? null : value / (1 + pct / 100);
}

export function occupancyHelp(d: OverviewDto): Explain {
  return {
    what: 'Tỷ lệ số căn đang có người ở trên tổng số căn của tòa.',
    source: sourceLine(
      d.meta.occupancy_pct,
      'Trạng thái từng căn (đang ở, cho thuê, trống) do Ban quản lý cập nhật trong hệ thống',
    ),
    calc: `Số căn đang có người ở chia cho tổng số căn${d.meta.occupancy_pct?.units_total ? ` (${fmt0(d.meta.occupancy_pct.units_total)} căn)` : ''}, nhân 100.${
      d.occupancy_pct == null ? '' : ` Kỳ này ra ${fmtPct(d.occupancy_pct)}%.`
    }`,
    read: 'Càng gần 100% thì càng ít căn bỏ trống. Thấp nghĩa là nhiều căn chưa có người ở.',
    shows:
      'Mức độ tòa nhà đang được sử dụng. Con số này không cho biết cư dân có đóng phí đầy đủ hay không (xem “Tỷ lệ đã thu”).',
  };
}

export function collectionHelp(d: OverviewDto): Explain {
  return {
    what: 'Trong số tiền đã thông báo phải đóng của kỳ, đã thu về được bao nhiêu phần trăm.',
    source: sourceLine(
      d.meta.collection_pct,
      'Thông báo phí và các khoản thanh toán đã ghi nhận trong hệ thống (phí quản lý, tiền nước)',
    ),
    calc: `(Tiền đã thông báo − tiền còn nợ) chia cho tiền đã thông báo, nhân 100.${
      d.collection_pct == null
        ? ''
        : ` Kỳ ${longPeriod(d.period_code)} ra ${fmtPct(d.collection_pct)}%.`
    }`,
    read: 'Gần 100% là gần như thu đủ. Càng thấp thì càng nhiều căn chưa đóng và nợ càng tăng.',
    shows: 'Dòng tiền của kỳ và mức độ đóng phí đúng hạn của cư dân.',
  };
}

export function debtHelp(d?: OverviewDto): Explain {
  return {
    what: 'Tổng số tiền cư dân còn nợ, chia theo số ngày đã quá hạn đóng.',
    source: `${sourceLine(d?.meta.debt_total_vnd, 'Số tiền còn lại của mọi thông báo phí chưa đóng đủ trong hệ thống, tính đến hôm nay')} Con số này không đổi khi bạn chọn tháng khác.`,
    calc: 'Cộng số tiền còn nợ của tất cả thông báo phí. Khoản nào đã quá hạn thì xếp vào nhóm 0–30, 31–60, 61–90 hoặc trên 90 ngày kể từ hạn đóng; khoản chưa đến hạn vẫn nằm trong tổng nhưng chưa vào nhóm nào.',
    read: 'Nợ nằm ở nhóm càng lâu (trên 90 ngày) thì càng khó thu và cần nhắc sớm hơn.',
    shows: 'Khoản tiền cần đòi và mức độ khẩn: nợ mới phát sinh hay nợ đã kéo dài.',
  };
}

export function oldDebtHelp(d?: OverviewDto): Explain {
  const old = d?.debt_aging?.find((b) => b.bucket === '90+')?.vnd;
  return {
    what: 'Phần tiền còn nợ đã quá hạn đóng hơn 90 ngày: khoản nợ cũ nhất, khó thu nhất.',
    source: `${sourceLine(d?.meta.debt_total_vnd, 'Số tiền còn lại của mọi thông báo phí chưa đóng đủ trong hệ thống, tính đến hôm nay')} Con số này không đổi khi bạn chọn tháng khác.`,
    calc: `Cộng số tiền còn nợ của các thông báo phí đã quá hạn đóng trên 90 ngày.${old == null ? '' : ` Hiện là ${fmtMillions(old)} triệu đồng.`}`,
    read: 'Càng gần 0 càng tốt. Số này tăng nghĩa là có khoản nợ bị bỏ quên, cần nhắc trực tiếp hoặc xem lại cách xử lý.',
    shows: 'Những khoản nợ đã kéo dài cần ưu tiên đòi trước.',
  };
}

export function overdueHelp(d?: OverviewDto): Explain {
  return {
    what: 'Số phiếu (phản ánh, yêu cầu sửa chữa) đang mở mà đã quá hạn xử lý.',
    source: sourceLine(
      d?.meta.tickets_overdue,
      'Danh sách phiếu đang mở của hệ thống phản ánh, tính đến hôm nay',
    ),
    calc: 'Đếm các phiếu chưa đóng có hạn xử lý đã qua.',
    read: 'Càng ít càng tốt. Nhiều phiếu quá hạn nghĩa là cư dân đang phải chờ lâu.',
    shows: 'Tốc độ xử lý yêu cầu của Ban quản lý.',
  };
}

export function utilityHelp(d: OverviewDto, utility: Utility): Explain {
  const unit = UNIT_TEXT[utility];
  const value = utility === 'water' ? d.water_m3 : d.elec_kwh;
  const mom = utility === 'water' ? d.water_mom_pct : d.elec_mom_pct;
  const prev = before(value, mom);
  const compare =
    value != null && prev != null && mom != null
      ? ` Ví dụ kỳ này: ${fmt1(value)} ${unit}, ${prevMonth(d.period_code)} là ${fmt1(prev)} ${unit}, nên ${mom >= 0 ? 'tăng' : 'giảm'} ${fmtPct(Math.abs(mom))}%.`
      : '';
  if (utility === 'water')
    return {
      what: 'Tổng lượng nước tất cả các căn của tòa đã dùng trong kỳ (không tính phần thất thoát ở đường ống chung).',
      source: sourceLine(d.meta.water_m3, 'Chỉ số đồng hồ nước ghi hằng tháng của các căn'),
      calc: `Với mỗi căn lấy chỉ số cuối kỳ trừ chỉ số đầu kỳ, rồi cộng các căn lại. “So với tháng trước” = (kỳ này − kỳ trước) chia kỳ trước.${compare} “So với cùng tháng năm ngoái” làm tương tự với cùng tháng của năm trước.`,
      read: 'Số tăng hoặc giảm vài phần trăm là bình thường. Nước còn thay đổi theo mùa (mùa khô dùng nhiều, dịp Tết dùng ít).',
      shows:
        'Nhu cầu nước của cả tòa. Một căn rò rỉ thường quá nhỏ so với cả tòa nên không làm tổng đổi nhiều: muốn tìm căn cần xem bản đồ các căn bên dưới.',
    };
  return {
    what: 'Tổng điện các căn của tòa đã dùng trong kỳ.',
    source: `${sourceLine(d.meta.elec_kwh, 'Số điện mô phỏng cho từng căn theo tháng')} Hệ thống chưa nối công tơ điện thật và không tính phí điện.`,
    calc: `Cộng số kWh của từng căn.${compare}`,
    read: 'Dùng để xem xu hướng, không dùng để thu tiền.',
    shows: 'Cho thấy điện tăng giảm theo mùa (nắng nóng dùng máy lạnh nhiều).',
  };
}

export function attentionHelp(d: OverviewDto): Explain {
  return {
    what: 'Số cảnh báo đang mở: những chỗ hệ thống thấy khác thường và đề nghị kiểm tra.',
    source: sourceLine(
      d.meta.flags_open,
      'Kết quả của các luật kiểm tra chạy trên chỉ số nước từng căn và đồng hồ tổng của tòa',
    ),
    calc: 'Mỗi tháng hệ thống so số nước của từng căn với chính căn đó và với đồng hồ tổng. Chỗ nào vượt ngưỡng thì bật một cảnh báo và giữ ở trạng thái “đang mở” đến khi kỹ thuật kiểm tra xong.',
    read: `Cảnh báo chỉ có nghĩa “cần kiểm tra”, không phải kết luận rò rỉ hay gian lận. ${d.flags_open === 0 ? 'Hiện không có cảnh báo nào.' : ''}`.trim(),
    shows: 'Danh sách việc nên làm trước. Bảng “Căn cần kiểm tra” bên dưới liệt kê từng căn.',
  };
}

export function lossHelp(d: OverviewDto): Explain {
  const last = [...d.loss_series].reverse().find((p) => p.loss_pct != null);
  return {
    what: 'Phần nước đồng hồ tổng của tòa đã đo được nhưng cộng đồng hồ các căn lại không thấy.',
    source: sourceLine(
      d.meta.loss_pct,
      'Đồng hồ tổng của tòa và đồng hồ nước của từng căn, ghi cùng tháng',
    ),
    calc: `(Đồng hồ tổng − tổng các căn) chia đồng hồ tổng, nhân 100.${
      last?.master_m3 != null && last.units_m3 != null && last.loss_pct != null
        ? ` Kỳ ${longPeriod(last.period_code)}: (${fmt1(last.master_m3)} − ${fmt1(last.units_m3)}) / ${fmt1(last.master_m3)} = ${fmtPct(last.loss_pct)}%.`
        : ''
    }`,
    read: 'Trong dữ liệu giả lập này, mức nền khoảng 7–8% (ống cũ, súc xả). Trên 20% là mức cần kiểm tra. Số âm nghĩa là cộng các căn lại cao hơn đồng hồ tổng: không thể có thật, nên thường là có căn bị ghi nhầm chỉ số (ví dụ thừa một số 0).',
    shows: 'Nước chảy mất ở đường ống chung (rò rỉ, đấu nối trái phép) hoặc đồng hồ bị đọc sai.',
  };
}

export function ticketTrendHelp(d: OverviewDto): Explain {
  return {
    what: 'Mỗi tháng cư dân gửi bao nhiêu phiếu phản ánh mới và Ban quản lý đóng được bao nhiêu phiếu.',
    source: sourceLine(d.meta.ticket_trend, 'Danh sách phiếu phản ánh và yêu cầu sửa chữa'),
    calc: 'Đếm phiếu có ngày tạo nằm trong tháng (phiếu mới) và phiếu có ngày đóng nằm trong tháng (phiếu đã đóng), cho 12 tháng gần nhất.',
    read: 'Đường “phiếu đã đóng” nằm dưới đường “phiếu mới” nhiều tháng liền nghĩa là phiếu đang dồn lại chưa xử lý kịp.',
    shows: 'Khối lượng phản ánh và tốc độ xử lý của Ban quản lý theo thời gian.',
  };
}

export function trendHelp(d: { unit: string; utility: Utility; forecast: boolean }): Explain {
  const name = d.utility === 'water' ? 'nước' : 'điện';
  return {
    what: `Mức ${name} cả tòa dùng mỗi tháng trong 24 tháng gần nhất, đặt cạnh cùng tháng của năm trước.`,
    source: `${d.utility === 'water' ? 'Chỉ số đồng hồ nước hằng tháng của các căn' : 'Số điện mô phỏng hằng tháng của các căn'}, ${SIM}.`,
    calc: `Mỗi điểm là tổng ${d.unit} của mọi căn trong tháng đó. Đường nét đứt là cùng tháng năm trước. Dải xám là mức dao động bình thường: trung bình 6 tháng liền trước, cộng và trừ độ lệch thường thấy giữa các tháng. ${d.forecast ? 'Điểm dự báo là số tháng tới do mô hình dự báo ước lượng.' : ''}`.trim(),
    read: 'Đường nằm trong dải xám là bình thường. Vọt ra ngoài dải là bất thường so với 6 tháng trước đó. Đường cao hơn nét đứt là tháng này dùng nhiều hơn cùng tháng năm ngoái.',
    shows: 'Mùa vụ (khô cao, Tết thấp) và những tháng có biến động bất thường của cả tòa.',
  };
}

export function heatmapHelp(metric: 'u4' | 'u5', utility: Utility, units: string): Explain {
  const name = utility === 'water' ? 'nước' : 'điện';
  const peer = metric === 'u5';
  return {
    what: `Mỗi ô là một căn, ô càng đậm thì căn đó dùng ${name} càng nhiều so với mốc so sánh.`,
    source: `Số ${name} tháng này của ${units} và hồ sơ từng căn (loại căn, số người ở, tình trạng ở hay trống), ${SIM}.`,
    calc: peer
      ? 'Lấy mức dùng của căn chia cho mức dùng ở giữa của các căn giống mình (cùng loại căn, cùng số người; nếu ít hơn 5 căn giống thì chỉ xét cùng loại căn). Ví dụ 1,6 nghĩa là căn dùng gấp 1,6 lần.'
      : 'Lấy mức dùng tháng này của căn chia cho mức dùng trung bình của chính căn đó trong 6 tháng liền trước. Ví dụ 1,6 nghĩa là tháng này dùng gấp 1,6 lần mọi khi.',
    read: 'Số trong ô là số lần so với mốc. Dưới 0,7: thấp (▼). Từ 0,7 đến 1,3: bình thường. Trên 1,3: cao (▲). Ô có cờ (⚑) là căn đã bị hệ thống cảnh báo. Ô gạch chéo (✕) là thiếu chỉ số.',
    shows: peer
      ? 'Căn nào dùng nhiều hơn hẳn những nhà giống mình, kể cả khi mức đó vẫn như mọi tháng.'
      : 'Căn nào tháng này khác thường so với thói quen của chính căn đó.',
  };
}

export function anomalyTableHelp(): Explain {
  return {
    what: 'Danh sách các căn (và cả tòa) mà hệ thống đề nghị kiểm tra.',
    source: `Cảnh báo do các luật kiểm tra tạo ra mỗi tháng, ${SIM}. “Gợi ý” là dấu hiệu tham khảo được tính khi mở trang, chưa thành cảnh báo.`,
    calc: 'Cảnh báo: dùng nhiều bất thường so với chính căn (vượt mức trung bình 12 tháng trước hơn 3 lần độ dao động thường ngày), tăng vọt (từ 3 lần mức trung bình trở lên), không dùng nước từ 2 tháng liền, hoặc đồng hồ tổng lệch trên 20%. Gợi ý: căn trống mà vẫn dùng nước, hoặc dùng nhiều hơn hẳn các căn tương tự 2 tháng liền. Các ngưỡng này là mặc định và chỉnh được trong cấu hình.',
    read: 'Cột “Số liệu” cho biết mức đo được và, trong ngoặc, mốc để so sánh. “Tạo phiếu kiểm tra” giao việc cho kỹ thuật đi kiểm tra tại chỗ.',
    shows:
      'Việc cần làm trước. Mỗi cảnh báo chỉ nói “cần kiểm tra”; kết luận đúng hay sai do kỹ thuật ghi lại sau khi kiểm tra.',
  };
}

// ---- one flat ---------------------------------------------------------------------------------

export function unitMetricHelp(
  key: 'u2' | 'u3' | 'u4' | 'u5' | 'u6' | 'z',
  utility: Utility,
  v: {
    c?: number | null;
    period: string;
    peerGroup?: string | null;
    mean?: number | null;
    sd?: number | null;
    units: number;
  },
): Explain {
  const unit = UNIT_TEXT[utility];
  const name = utility === 'water' ? 'nước' : 'điện';
  const src = `Số ${name} từng tháng của căn này${key === 'u5' ? ' và của các căn giống mình' : ''}, ${SIM}.`;
  switch (key) {
    case 'u2':
      return {
        what: `Tháng này căn dùng nhiều hơn hay ít hơn tháng trước bao nhiêu phần trăm.`,
        source: src,
        calc: `(Tháng này − tháng trước) chia tháng trước, nhân 100. Tháng so sánh: ${prevMonth(v.period)}.`,
        read: 'Dương là tăng, âm là giảm. Tăng vài chục phần trăm mà không có thêm người ở là đáng để hỏi lại.',
        shows: 'Biến động ngắn hạn, nhìn ra rò rỉ mới xuất hiện.',
      };
    case 'u3':
      return {
        what: 'Tháng này căn dùng nhiều hơn hay ít hơn cùng tháng năm ngoái bao nhiêu phần trăm.',
        source: src,
        calc: '(Tháng này − cùng tháng năm ngoái) chia cùng tháng năm ngoái, nhân 100.',
        read: 'So cùng tháng giúp loại ảnh hưởng của mùa: mùa khô nào cũng dùng nhiều hơn mùa mưa.',
        shows: 'Căn có thật sự dùng nhiều hơn hay chỉ là do mùa.',
      };
    case 'u4':
      return {
        what: 'Tháng này gấp bao nhiêu lần mức dùng trung bình của chính căn này.',
        source: src,
        calc: 'Mức dùng tháng này chia cho trung bình 6 tháng liền trước.',
        read: 'Gần 1 là như mọi khi. Từ 1,3 trở lên là cao; từ 3 trở lên là tăng vọt.',
        shows: 'Căn có đang lệch khỏi thói quen của chính nó hay không.',
      };
    case 'u5':
      return {
        what: `Căn này dùng gấp bao nhiêu lần các căn giống mình${v.peerGroup ? ` (${v.peerGroup})` : ''}.`,
        source: src,
        calc: 'Mức dùng của căn chia cho mức dùng ở giữa (trung vị) của nhóm các căn cùng loại, cùng số người, cùng tình trạng ở. Nếu nhóm có dưới 5 căn thì chỉ xét cùng loại căn.',
        read: 'Gần 1 là giống hàng xóm tương tự. “Cao” nghĩa là thuộc một phần ba nhóm dùng nhiều nhất, không có nghĩa là bất thường nếu số lần chỉ hơn 1 một chút.',
        shows: 'Căn dùng nhiều thật hay chỉ vì nhà đông người hơn, căn lớn hơn.',
      };
    case 'u6':
      return {
        what:
          utility === 'water'
            ? 'Mức nước mỗi người dùng trong tháng.'
            : 'Mức điện dùng trên mỗi mét vuông.',
        source: `${src} Số người ở hoặc diện tích lấy từ hồ sơ căn.`,
        calc: `Mức dùng tháng này chia cho ${utility === 'water' ? 'số người đang ở' : 'diện tích căn'}.`,
        read: `So với ${fmt1(v.c ?? null)} ${unit} cả căn, số này cho biết một người dùng bao nhiêu.`,
        shows:
          'Căn đông người dùng nhiều là hợp lý, nhưng mỗi người dùng quá nhiều thì đáng xem lại.',
      };
    case 'z':
      return {
        what: 'Tháng này lệch bao nhiêu lần so với mức dao động thường ngày của căn.',
        source: src,
        calc: `Lấy trung bình ${v.mean != null ? `(${fmt1(v.mean)} ${unit})` : ''} và độ dao động thường ngày ${v.sd != null ? `(${fmt2(v.sd)} ${unit})` : ''} của 12 tháng trước. Mức lệch = (tháng này − trung bình) chia độ dao động.`,
        read: 'Dưới 2 là bình thường. Từ 3 trở lên là cao hơn hẳn mức dao động và sẽ bật cảnh báo.',
        shows: 'Một tháng cao có phải là chuyện ngẫu nhiên hay thật sự khác thường.',
      };
  }
}

export function unitChartHelp(utility: Utility, group: string | null): Explain {
  const name = utility === 'water' ? 'nước' : 'điện';
  return {
    what: `Mức ${name} của căn này trong 24 tháng, đặt cạnh cùng tháng năm ngoái và mức ở giữa của các căn giống mình.`,
    source: `Số ${name} từng tháng của căn và của nhóm căn tương tự${group ? ` (${group})` : ''}, ${SIM}.`,
    calc: 'Mỗi điểm là mức dùng một tháng. Đường nét đứt là cùng tháng năm trước, đường chấm là trung vị của nhóm căn tương tự. Dấu “!” đánh dấu tháng căn bị cảnh báo.',
    read: 'Đường của căn bám sát đường nhóm là bình thường. Tách lên cao hẳn là dùng nhiều hơn hàng xóm tương tự.',
    shows: 'Căn dùng nhiều từ bao giờ, và là dùng nhiều đột ngột hay tăng dần.',
  };
}

// ---- resident ---------------------------------------------------------------------------------

export function myUsageHelp(v: {
  utility: Utility;
  period: string;
  group: string | null;
  c: number | null;
  u5: number | null;
}): Explain {
  const name = v.utility === 'water' ? 'nước' : 'điện';
  const unit = UNIT_TEXT[v.utility];
  return {
    what: `Lượng ${name} căn hộ của bạn đã dùng trong ${monthText(v.period)}.`,
    source: `${v.utility === 'water' ? 'Chỉ số đồng hồ nước ghi hằng tháng của căn hộ bạn' : 'Số điện mô phỏng của căn hộ bạn'}, ${SIM}.`,
    calc: `Chỉ số cuối tháng trừ chỉ số đầu tháng${v.c != null ? ` = ${fmt1(v.c)} ${unit}` : ''}. So với tháng trước và cùng tháng năm ngoái là phần trăm tăng hoặc giảm.${
      v.u5 != null
        ? ` “Các căn giống mình” là những căn cùng loại${v.group ? ` (${v.group})` : ''}; số lần = mức của bạn chia mức ở giữa của nhóm đó (${fmt1(v.u5)} lần).`
        : ''
    }`,
    read: 'Mức “Thấp / Trung bình / Cao” là bạn nằm ở một phần ba nào trong nhóm: thấp là một phần ba dùng ít nhất, cao là một phần ba dùng nhiều nhất. Cao chưa chắc là có lỗi, nhưng nếu tăng mạnh so với tháng trước thì nên kiểm tra rò rỉ.',
    shows:
      'Nhà bạn dùng nhiều hay ít so với chính mình và so với những nhà tương tự. Không hiện tên hay số liệu của căn khác.',
  };
}

// ---- Guide page glossary ---------------------------------------------------------------------

export interface GlossaryEntry {
  term: string;
  meaning: string;
}

export const GLOSSARY: readonly GlossaryEntry[] = [
  {
    term: 'Kỳ',
    meaning: 'Một tháng chốt số liệu. Kỳ “đã khóa” là kỳ đã chốt chỉ số nước nên số không đổi nữa.',
  },
  {
    term: 'Tạm tính',
    meaning: 'Kỳ chưa khóa chỉ số: các số vẫn có thể thay đổi khi nhập thêm hoặc sửa chỉ số.',
  },
  {
    term: 'So với tháng trước',
    meaning: '(Tháng này − tháng trước) chia tháng trước. Dương là tăng, âm là giảm.',
  },
  {
    term: 'So với cùng tháng năm ngoái',
    meaning: 'Như trên nhưng so với cùng tháng của năm trước, để loại ảnh hưởng của mùa.',
  },
  {
    term: 'Các căn giống mình',
    meaning:
      'Nhóm căn cùng loại (2 phòng ngủ, 3 phòng ngủ...), cùng tình trạng ở hay trống và cùng số người. Nếu nhóm quá ít (dưới 5 căn) thì chỉ xét cùng loại căn.',
  },
  {
    term: 'Mức ở giữa của nhóm',
    meaning:
      'Xếp các căn trong nhóm từ ít đến nhiều: căn đứng giữa là mức ở giữa. Ít bị kéo lệch bởi một căn dùng quá nhiều hoặc quá ít.',
  },
  {
    term: 'Mức dao động bình thường',
    meaning:
      'Khoảng thường thấy của số liệu: trung bình của vài tháng trước, cộng và trừ độ lệch giữa các tháng đó. Nằm trong khoảng này là bình thường.',
  },
  {
    term: 'Dự báo',
    meaning:
      'Số tháng tới do mô hình học từ số liệu các tháng trước ước lượng, kèm khoảng thấp–cao. Là ước lượng, không phải số chắc chắn.',
  },
  {
    term: 'Thất thoát',
    meaning:
      'Phần nước đồng hồ tổng đo được mà tổng đồng hồ các căn không thấy. Số âm nghĩa là các căn cộng lại cao hơn đồng hồ tổng, thường do ghi nhầm chỉ số.',
  },
  {
    term: 'Cảnh báo (cờ)',
    meaning:
      'Hệ thống phát hiện số liệu khác thường và đề nghị kiểm tra. Không phải kết luận rò rỉ. Kỹ thuật ghi lại kết quả kiểm tra là đúng hay sai.',
  },
  {
    term: 'Gợi ý',
    meaning:
      'Dấu hiệu tham khảo tính ngay khi mở trang, chưa thành cảnh báo và không lưu kết luận.',
  },
  { term: 'Tỷ lệ đã thu', meaning: 'Phần trăm số tiền đã thông báo mà đã thu được.' },
  { term: 'Tuổi nợ', meaning: 'Khoản nợ đã quá hạn bao lâu: 0–30, 31–60, 61–90, trên 90 ngày.' },
];

export const RULE_GUIDE: readonly GlossaryEntry[] = [
  {
    term: 'Dùng nhiều bất thường so với chính căn này',
    meaning:
      'Mức dùng tháng này vượt mức trung bình 12 tháng trước của căn hơn 3 lần độ dao động thường ngày của căn đó.',
  },
  {
    term: 'Tăng vọt so với tháng trước',
    meaning:
      'Mức dùng tháng này từ 3 lần mức trung bình gần đây của căn trở lên (dấu hiệu nhập sai số hoặc vỡ ống).',
  },
  {
    term: 'Nhiều tháng liền không dùng nước',
    meaning: 'Căn ghi 0 m³ từ 2 tháng liền: thường là đồng hồ bị kẹt hoặc hỏng.',
  },
  {
    term: 'Đồng hồ tổng của tòa lệch với tổng các căn',
    meaning:
      'Thất thoát vượt 20% đồng hồ tổng: có thể rò rỉ đường ống chung hoặc có căn ghi sai chỉ số.',
  },
  {
    term: 'Căn đang trống mà vẫn dùng nước (gợi ý)',
    meaning: 'Căn có tình trạng “trống” nhưng dùng trên 1 m³ trong tháng.',
  },
  {
    term: 'Dùng nhiều hơn hẳn các căn tương tự (gợi ý)',
    meaning: 'Dùng gấp trên 2,5 lần mức ở giữa của nhóm căn tương tự trong 2 tháng liền.',
  },
];

/** What the “Dữ liệu giả lập” badge means, in one sentence (shown next to the badge on every analytics screen). */
export const SIM_SENTENCE =
  'Số liệu do nhóm tự tạo theo mô hình để minh họa, không phải của cư dân thật nên không chứa thông tin cá nhân.';
/** What the “Tạm tính” badge means, in one sentence. */
export const PROVISIONAL_SENTENCE = 'Kỳ này chưa khóa chỉ số nước nên các số còn có thể thay đổi.';
