// “Điều đáng chú ý tháng này”: conclusions written from fixed templates and the real figures. No LLM, nothing
// leaves the browser (D-022). Every sentence names the flat or the chart it is about and links to it.
import { fmt0, fmt1, monthText, previousPeriod, yearRef } from './format';
import type {
  AnomalyRowDto,
  BuildingSeriesDto,
  HeatCellDto,
  OverviewDto,
  UnitDetailDto,
} from './types';

export interface Insight {
  id: string;
  text: string;
  /** In-app route or `#anchor` of the card or chart behind the sentence. */
  to: string;
  /** `alert`: needs a check. `info`: context. Shown with an icon and a word, never colour alone. */
  kind: 'alert' | 'info';
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const millions = (v: number) => `${fmt1(v / 1_000_000)} triệu đồng`;

/** The measured value of an anomaly row, in words: “23,9 m³ (trung bình 12 tháng trước: 14,3 m³)”. */
export function describeRow(r: Pick<AnomalyRowDto, 'rule' | 'value' | 'reference'>): string {
  const v = r.value;
  const ref = r.reference;
  if (v == null) return '';
  switch (r.rule) {
    case 'master_loss':
      return `${fmt1(v)}%${ref != null ? ` (ngưỡng ${fmt0(ref)}%)` : ''}`;
    case 'peer_outlier':
      return `gấp ${fmt1(v)} lần các căn tương tự${ref != null ? ` (ngưỡng ${fmt1(ref)} lần)` : ''}`;
    case 'vacant_usage':
      return `${fmt1(v)} m³ khi căn đang trống${ref != null ? ` (mức cho phép ${fmt1(ref)} m³)` : ''}`;
    case 'forecast_check':
      return `${fmt1(v)} m³${ref != null ? ` (dự báo ${fmt1(ref)} m³)` : ''}`;
    case 'zero_streak':
      return `${fmt1(v)} m³`;
    default:
      return `${fmt1(v)} m³${ref != null ? ` (trung bình 12 tháng trước: ${fmt1(ref)} m³)` : ''}`;
  }
}

/** One sentence per flagged or suggested flat. Returns null for rules that are told at building level. */
export function rowSentence(r: AnomalyRowDto): string | null {
  const code = r.unit_code;
  if (!code) return null;
  const v = r.value;
  const ref = r.reference;
  const ratio = v != null && ref != null && ref > 0 ? v / ref : null;
  switch (r.rule) {
    case 'zscore':
      return v == null
        ? `Căn ${code} dùng nhiều bất thường so với chính căn này, cần kiểm tra rò rỉ.`
        : `Căn ${code} dùng ${fmt1(v)} m³${
            ratio != null && ref != null
              ? `, gấp ${fmt1(ratio)} lần mức trung bình ${fmt1(ref)} m³ của 12 tháng trước`
              : ''
          }, cần kiểm tra rò rỉ.`;
    case 'jump':
      return v == null
        ? `Căn ${code} tăng vọt so với tháng trước, cần kiểm tra.`
        : `Căn ${code} dùng ${fmt1(v)} m³${
            ratio != null && ref != null
              ? `, gấp ${fmt1(ratio)} lần mức trung bình ${fmt1(ref)} m³`
              : ', tăng vọt so với tháng trước'
          }; ${ratio != null && ratio >= 8 ? 'có thể nhập thừa một số 0 khi ghi chỉ số' : 'cần kiểm tra rò rỉ hoặc ghi sai chỉ số'}.`;
    case 'zero_streak':
      return `Căn ${code} ghi 0 m³ nhiều tháng liền, đồng hồ có thể bị kẹt, cần kiểm tra hoặc thay.`;
    case 'vacant_usage':
      return `Căn ${code} đang trống mà vẫn dùng ${v == null ? 'nước' : `${fmt1(v)} m³ nước`} trong tháng, cần kiểm tra rò rỉ hoặc có người ở chưa khai báo.`;
    case 'peer_outlier':
      return `Căn ${code} dùng nhiều hơn hẳn các căn tương tự${v == null ? '' : `, gấp ${fmt1(v)} lần`} trong 2 tháng liền.`;
    case 'forecast_check':
      return `Căn ${code} dùng ${v == null ? 'khác nhiều' : `${fmt1(v)} m³`}, khác nhiều so với dự báo${ref == null ? '' : ` ${fmt1(ref)} m³`}.`;
    default:
      return null;
  }
}

const RANK: Record<string, number> = {
  zscore: 0,
  jump: 1,
  zero_streak: 2,
  vacant_usage: 3,
  peer_outlier: 4,
  forecast_check: 5,
};

/** Sentence about the master meter, from the overview (the series gives the previous month for contrast). */
function lossSentence(d: OverviewDto): Insight | null {
  const loss = d.loss_pct;
  if (loss == null) return null;
  const prev = [...d.loss_series]
    .reverse()
    .find((p) => p.period_code < d.period_code && p.loss_pct != null);
  const prevText = prev?.loss_pct == null ? '' : `, tháng trước là ${fmt1(prev.loss_pct)}%`;
  if (loss > 20)
    return {
      id: 'loss',
      kind: 'alert',
      to: '#bieu-do-that-thoat',
      text: `Đồng hồ tổng của tòa lệch ${fmt1(loss)}% so với tổng các căn (quá mức 20%${prevText}): có thể rò rỉ đường ống chung hoặc ghi sai chỉ số.`,
    };
  if (loss < 0)
    return {
      id: 'loss',
      kind: 'alert',
      to: '#bieu-do-that-thoat',
      text: `Cộng các căn lại cao hơn đồng hồ tổng ${fmt1(Math.abs(loss))}%: không thể có thật, nhiều khả năng có căn bị ghi sai chỉ số, cần rà lại chỉ số các căn.`,
    };
  return null;
}

/**
 * Three to five sentences, most urgent first. Money sentences go first for the accountant (`financeFirst`),
 * otherwise last. Sentences about quiet figures (water, collection) fill the list so it never has fewer than
 * the facts available.
 */
export function buildInsights(
  d: OverviewDto,
  rows: readonly AnomalyRowDto[],
  opts: { financeFirst?: boolean; groupUnits?: boolean } = {},
): Insight[] {
  const out: Insight[] = [];
  const alerts: Insight[] = [];
  const loss = lossSentence(d);
  if (loss) alerts.push(loss);
  const flats = rows
    .filter((r) => r.unit_id && rowSentence(r) && (r.kind !== 'flag' || r.status !== 'closed'))
    .sort(
      (a, b) =>
        Number(b.kind === 'flag') - Number(a.kind === 'flag') ||
        (RANK[a.rule] ?? 9) - (RANK[b.rule] ?? 9),
    );
  if (opts.groupUnits && flats.length > 0) {
    // The viewer also has the table "Căn cần kiểm tra" on this page: one line points to it instead of repeating
    // its rows here (docs/analysis/ux-dashboard-data-lifecycle-v0.1.md T6).
    const codes = [...new Set(flats.map((r) => r.unit_code).filter((c): c is string => !!c))];
    const shown = codes.slice(0, 4).join(', ');
    alerts.push({
      id: 'units',
      kind: 'alert',
      to: '#bat-thuong',
      text: `${codes.length} căn cần kiểm tra: ${shown}${codes.length > 4 ? ' và các căn khác' : ''}. Lý do, số liệu và nút tạo phiếu ở bảng “Căn cần kiểm tra” ngay bên dưới.`,
    });
  }
  for (const r of opts.groupUnits ? [] : flats.slice(0, 4))
    alerts.push({
      id: `${r.rule}:${r.unit_id}`,
      kind: 'alert',
      to: `/analytics/units/${r.unit_id}`,
      text: rowSentence(r)!,
    });
  if (!opts.groupUnits && flats.length > 4)
    alerts.push({
      id: 'more',
      kind: 'info',
      to: '#bat-thuong',
      text: `Còn ${flats.length - 4} căn khác cần kiểm tra, xem bảng “Căn cần kiểm tra”.`,
    });

  const calm: Insight[] = [];
  if (d.water_m3 != null && d.water_mom_pct != null) {
    const up = d.water_mom_pct > 0.05;
    const down = d.water_mom_pct < -0.05;
    calm.push({
      id: 'water',
      kind: 'info',
      to: '#bieu-do-nuoc',
      text: `Cả tòa dùng ${fmt0(d.water_m3)} m³ nước trong ${monthText(d.period_code)}, ${
        up
          ? `tăng ${fmt1(d.water_mom_pct)}%`
          : down
            ? `giảm ${fmt1(Math.abs(d.water_mom_pct))}%`
            : 'gần như không đổi'
      } so với ${monthText(previousPeriod(d.period_code))}${
        d.water_yoy_pct == null
          ? ''
          : ` và ${d.water_yoy_pct > 0.05 ? `cao hơn ${fmt1(d.water_yoy_pct)}%` : d.water_yoy_pct < -0.05 ? `thấp hơn ${fmt1(Math.abs(d.water_yoy_pct))}%` : 'gần bằng'} so với ${yearRef(d.period_code)}`
      }.`,
    });
  }
  const finance: Insight[] = [];
  if (d.collection_pct != null) {
    const old = d.debt_aging?.find((b) => b.bucket === '90+')?.vnd ?? 0;
    finance.push({
      id: 'collection',
      kind: d.collection_pct < 80 ? 'alert' : 'info',
      to: '#tai-chinh',
      text: `Đã thu ${fmt1(d.collection_pct)}% số tiền thông báo của ${monthText(d.period_code)}${
        d.debt_total_vnd == null
          ? '.'
          : `; hiện còn nợ ${millions(d.debt_total_vnd)}${old > 0 ? `, trong đó ${millions(old)} đã quá hạn trên 90 ngày` : ''}.`
      }`,
    });
  }
  if ((d.tickets_overdue ?? 0) > 0)
    finance.push({
      id: 'tickets',
      kind: 'alert',
      to: '#chi-so-chinh',
      text: `Có ${fmt0(d.tickets_overdue)} phiếu phản ánh đang mở và đã quá hạn xử lý.`,
    });

  const trend = d.ticket_trend.filter((p) => p.created > 0 || p.closed > 0);
  const tNow = d.ticket_trend.find((p) => p.period_code === d.period_code) ?? trend.at(-1);
  if (tNow) {
    const before = d.ticket_trend[d.ticket_trend.indexOf(tNow) - 1];
    finance.push({
      id: 'ticket-trend',
      kind: tNow.closed < tNow.created ? 'alert' : 'info',
      to: '#xu-huong-phan-anh',
      text: `${cap(monthText(tNow.period_code))} có ${fmt0(tNow.created)} phiếu phản ánh mới và ${fmt0(tNow.closed)} phiếu đã đóng${
        before
          ? ` (${monthText(before.period_code)}: ${fmt0(before.created)} mới, ${fmt0(before.closed)} đã đóng)`
          : ''
      }${tNow.closed < tNow.created ? '; phiếu đang dồn lại.' : '.'}`,
    });
  }

  const ordered = opts.financeFirst
    ? [...finance, ...alerts, ...calm]
    : [...alerts, ...calm, ...finance];
  for (const i of ordered) if (out.length < 5) out.push(i);
  return out;
}

// ---- one-sentence readings under the charts ------------------------------------------------------

/** Under the 24-month chart: what the last point says. */
export function trendSentence(s: BuildingSeriesDto, unit: string): string | null {
  const items = s.items;
  const last = items[items.length - 1];
  if (!last || last.total == null) return null;
  const prev = items[items.length - 2];
  let text = `${cap(monthText(last.period_code))} cả tòa dùng ${fmt0(last.total)} ${unit}`;
  if (prev?.total != null && prev.total > 0) {
    const p = ((last.total - prev.total) / prev.total) * 100;
    text += `, ${Math.abs(p) < 0.05 ? 'gần như không đổi' : `${p > 0 ? 'tăng' : 'giảm'} ${fmt1(Math.abs(p))}%`} so với ${monthText(prev.period_code)} (${fmt0(prev.total)} ${unit})`;
  }
  if (last.same_period_last_year != null)
    text += `; cùng tháng năm ngoái là ${fmt0(last.same_period_last_year)} ${unit}`;
  text += '.';
  if (last.mean6 != null && last.sd6 != null) {
    const low = Math.max(0, last.mean6 - last.sd6);
    const high = last.mean6 + last.sd6;
    text +=
      last.total > high
        ? ' Cao hơn dải dao động bình thường.'
        : last.total < low
          ? ' Thấp hơn dải dao động bình thường.'
          : ' Nằm trong dải dao động bình thường.';
  }
  if (s.forecast_next)
    text += ` Dự báo ${monthText(s.forecast_next.period_code)}: khoảng ${fmt0(s.forecast_next.value)} ${unit}${
      s.forecast_next.low != null && s.forecast_next.high != null
        ? ` (từ ${fmt0(s.forecast_next.low)} đến ${fmt0(s.forecast_next.high)})`
        : ''
    }.`;
  return text;
}

/** Under the master-meter chart. */
export function lossLineSentence(p: {
  period_code: string;
  master_m3: number | null;
  units_m3: number | null;
  loss_pct: number | null;
}): string {
  if (p.loss_pct == null || p.master_m3 == null || p.units_m3 == null)
    return `${cap(monthText(p.period_code))}: chưa đủ chỉ số để tính thất thoát.`;
  const body = `đồng hồ tổng ${fmt1(p.master_m3)} m³, cộng các căn ${fmt1(p.units_m3)} m³`;
  if (p.loss_pct > 20)
    return `${cap(monthText(p.period_code))}: ${body}, thất thoát ${fmt1(p.loss_pct)}%, vượt mức 20% cần kiểm tra.`;
  if (p.loss_pct < 0)
    return `${cap(monthText(p.period_code))}: ${body}, ra −${fmt1(Math.abs(p.loss_pct))}%. Số âm vì các căn cộng lại cao hơn đồng hồ tổng, nên có căn bị ghi sai chỉ số.`;
  return `${cap(monthText(p.period_code))}: ${body}, thất thoát ${fmt1(p.loss_pct)}%, trong mức bình thường.`;
}

/** Under the heat map: how many flats are high or flagged and which is the highest. */
export function heatSentence(items: readonly HeatCellDto[], what: string): string | null {
  const real = items.filter((i) => i.value != null);
  if (real.length === 0) return null;
  const flagged = items.filter((i) => i.band === 'flag');
  const high = items.filter((i) => i.band === 'high');
  const top = [...real].sort((a, b) => b.value! - a.value!)[0]!;
  return `Trong ${items.length} căn: ${flagged.length} căn đang có cảnh báo (⚑), ${high.length} căn dùng ${what} ở mức cao (▲). Cao nhất là căn ${top.unit_code}, gấp ${fmt1(top.value)} lần mốc so sánh.`;
}

/** The one-sentence reading at the top of a flat's page. */
export function unitSentence(d: UnitDetailDto, name: string, unit: string): string | null {
  const now = d.series.find((s) => s.period_code === d.period_code)?.c ?? null;
  if (now == null) return null;
  const parts: string[] = [];
  const change = (v: number | null, ref: string) =>
    v == null
      ? null
      : Math.abs(v) < 0.05
        ? `gần như không đổi so với ${ref}`
        : `${v > 0 ? 'tăng' : 'giảm'} ${fmt1(Math.abs(v))}% so với ${ref}`;
  const mom = change(d.u2, monthText(previousPeriod(d.period_code)));
  const yoy = change(d.u3, yearRef(d.period_code));
  if (mom) parts.push(mom);
  if (yoy) parts.push(yoy);
  if (d.u5 != null)
    parts.push(
      `${d.u5 >= 1.05 ? `gấp ${fmt1(d.u5)} lần` : d.u5 <= 0.95 ? `chỉ bằng ${fmt1(d.u5)} lần` : 'gần bằng'} các căn giống mình${d.peer_group ? ` (${d.peer_group})` : ''}`,
    );
  const joined =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} và ${parts.at(-1)}` : (parts[0] ?? '');
  return `${cap(monthText(d.period_code))}, ${name} dùng ${fmt1(now)} ${unit}${joined ? `: ${joined}` : ''}.`;
}
