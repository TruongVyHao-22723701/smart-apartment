const n1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
// UX-11: a percentage and an amount in millions always carry one decimal, so a column of figures lines up.
const p1 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const fmt1 = (v: number | null | undefined) => (v == null ? '—' : n1.format(v));
export const fmt2 = (v: number | null | undefined) => (v == null ? '—' : n2.format(v));
export const fmt0 = (v: number | null | undefined) => (v == null ? '—' : n0.format(v));
/** A percentage with exactly one decimal: `91,4` (the `%` sign is written by the caller). */
export const fmtPct = (v: number | null | undefined) => (v == null ? '—' : p1.format(v));
/** An amount in dong written in millions with one decimal: `186,4`. */
export const fmtMillions = (vnd: number | null | undefined) =>
  vnd == null ? '—' : p1.format(vnd / 1_000_000);

export const UNIT_TEXT = { water: 'm³', elec: 'kWh' } as const;
export const UTILITY_TEXT = { water: 'Nước', elec: 'Điện' } as const;

/** `2026-11` → `11/26` for axes; `11/2026` for sentences. */
export function shortPeriod(code: string): string {
  const [y, m] = code.split('-');
  return y && m ? `${m}/${y.slice(2)}` : code;
}
export function longPeriod(code: string): string {
  const [y, m] = code.split('-');
  return y && m ? `${m}/${y}` : code;
}
/** The same month one year earlier (`2026-11` → `2025-11`). */
export function lastYear(code: string): string {
  const [y, m] = code.split('-');
  return `${Number(y) - 1}-${m}`;
}
export function previousPeriod(code: string): string {
  const [y, m] = code.split('-').map(Number);
  return m === 1 ? `${y! - 1}-12` : `${y}-${String(m! - 1).padStart(2, '0')}`;
}

/** Signed percentage with an arrow: the arrow and the sign carry direction, not colour. */
export function pctChange(v: number | null | undefined): { arrow: string; text: string } {
  if (v == null) return { arrow: '→', text: 'không so được' };
  const abs = n1.format(Math.abs(v));
  if (Math.abs(v) < 0.05) return { arrow: '→', text: `${abs}%` };
  return v > 0 ? { arrow: '▲', text: `+${abs}%` } : { arrow: '▼', text: `−${abs}%` };
}

export const BADGE_TEXT = { low: 'Thấp', mid: 'Trung bình', high: 'Cao' } as const;

/** Every rule written as the sentence a reader would say aloud (no rule codes, no jargon). */
export const RULE_TEXT: Record<string, string> = {
  zscore: 'Dùng nhiều bất thường so với chính căn này',
  jump: 'Tăng vọt so với tháng trước',
  zero_streak: 'Nhiều tháng liền không dùng nước, có thể đồng hồ bị kẹt',
  master_loss:
    'Đồng hồ tổng của tòa lệch với tổng các căn (có thể rò rỉ đường ống chung hoặc ghi sai chỉ số)',
  vacant_usage: 'Căn đang trống mà vẫn dùng nước',
  peer_outlier: 'Dùng nhiều hơn hẳn các căn tương tự',
  forecast: 'Khác nhiều so với dự báo',
  forecast_check: 'Khác nhiều so với dự báo',
};

/** The same rules in a few words, for badges and chart notes. */
export const RULE_SHORT: Record<string, string> = {
  zscore: 'Dùng nhiều bất thường',
  jump: 'Tăng vọt',
  zero_streak: 'Không dùng nước nhiều tháng',
  master_loss: 'Đồng hồ tổng lệch',
  vacant_usage: 'Căn trống vẫn dùng nước',
  peer_outlier: 'Cao hơn hẳn căn tương tự',
  forecast: 'Khác dự báo',
  forecast_check: 'Khác dự báo',
};

/** `2PN` → `2 phòng ngủ`; anything else is shown as it is. */
export function unitTypeText(code: string | null | undefined): string {
  if (!code) return '—';
  const m = /^(\d+)\s*PN$/i.exec(code.trim());
  return m ? `${m[1]} phòng ngủ` : code;
}

/** `+76,5` / `−8,3` / `0`: the number of a percentage with its sign (the unit is shown apart). */
export function signedNumber(v: number | null | undefined): string {
  if (v == null) return '—';
  if (Math.abs(v) < 0.05) return '0';
  return `${v > 0 ? '+' : '−'}${n1.format(Math.abs(v))}`;
}

/** `2026-11` → `tháng 11/2026`. */
export const monthText = (code: string) => `tháng ${longPeriod(code)}`;

/**
 * “Tăng 12% so với tháng 10/2026”: the sentence under every figure. The arrow and the word carry the
 * direction, never colour alone.
 */
export function changeLine(
  v: number | null | undefined,
  ref: string,
): { arrow: string; text: string; tone: 'up' | 'down' | 'flat' | 'none' } {
  if (v == null) return { arrow: '→', text: `Chưa có số liệu để so với ${ref}`, tone: 'none' };
  const abs = p1.format(Math.abs(v));
  if (Math.abs(v) < 0.05)
    return { arrow: '→', text: `Gần như không đổi so với ${ref}`, tone: 'flat' };
  return v > 0
    ? { arrow: '▲', text: `Tăng ${abs}% so với ${ref}`, tone: 'up' }
    : { arrow: '▼', text: `Giảm ${abs}% so với ${ref}`, tone: 'down' };
}

/** A rate (already a %) compared with its value one period ago: “Giảm từ 92,6% xuống 91,4% so với tháng 10/2026”. */
export function rateChangeLine(
  now: number | null | undefined,
  deltaPoints: number | null | undefined,
  ref: string,
): { arrow: string; text: string } {
  if (now == null || deltaPoints == null)
    return { arrow: '→', text: `Chưa có số liệu để so với ${ref}` };
  const before = now - deltaPoints;
  if (Math.abs(deltaPoints) < 0.05)
    return { arrow: '→', text: `Gần như không đổi so với ${ref} (${p1.format(now)}%)` };
  return deltaPoints > 0
    ? { arrow: '▲', text: `Tăng từ ${p1.format(before)}% lên ${p1.format(now)}% so với ${ref}` }
    : { arrow: '▼', text: `Giảm từ ${p1.format(before)}% xuống ${p1.format(now)}% so với ${ref}` };
}

/** “Gấp 1,6 lần các căn giống mình” / “Bằng 0,7 lần …”: a ratio read aloud. */
export function timesText(ratio: number | null | undefined, ref: string): string {
  if (ratio == null) return `Chưa có số liệu để so với ${ref}`;
  if (ratio >= 1.05) return `Gấp ${n1.format(ratio)} lần ${ref}`;
  if (ratio <= 0.95) return `Chỉ bằng ${n1.format(ratio)} lần ${ref}`;
  return `Gần bằng ${ref}`;
}

/** A business date `2026-12-15` → `15/12/2026`, without going through a time zone. */
export function dateOnly(value: string): string {
  const [y, m, d] = value.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : value;
}

/** `2PN, 3–4 người` → `2 phòng ngủ, 3–4 người`. */
export const peerText = (group: string | null | undefined): string | null =>
  group ? group.replace(/(\d+)\s*PN/gi, '$1 phòng ngủ') : null;

/** How the same month of last year is named in a comparison: “cùng tháng năm ngoái (tháng 11/2025)”. */
export const yearRef = (code: string): string =>
  `cùng tháng năm ngoái (${monthText(lastYear(code))})`;
