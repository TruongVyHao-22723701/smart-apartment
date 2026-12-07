import type { Band } from './types';

const n1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

export const fmt1 = (v: number | null | undefined) => (v == null ? '—' : n1.format(v));
export const fmt2 = (v: number | null | undefined) => (v == null ? '—' : n2.format(v));
export const fmt0 = (v: number | null | undefined) => (v == null ? '—' : n0.format(v));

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

/** BR: “cao” needs ≥ 1,25 × the group median (spec §5.1 thresholds, shown in the legend). */
export function bandOfRatio(ratio: number | null | undefined): Band {
  if (ratio == null) return 'missing';
  if (ratio < 0.8) return 'low';
  if (ratio <= 1.25) return 'normal';
  return 'high';
}

export const BADGE_TEXT = { low: 'Thấp', mid: 'Trung bình', high: 'Cao' } as const;
export const RULE_TEXT: Record<string, string> = {
  zero_streak: 'Bằng 0 nhiều kỳ liền',
  jump: 'Tăng đột biến',
  zscore: 'Lệch xa mức thường dùng',
  master_loss: 'Chênh đồng hồ tổng và các căn',
  vacant_usage: 'Căn trống nhưng có tiêu thụ',
  peer_outlier: 'Cao hơn hẳn căn tương tự',
  forecast: 'Lệch xa dự báo',
};

/** A business date `2026-12-15` → `15/12/2026`, without going through a time zone. */
export function dateOnly(value: string): string {
  const [y, m, d] = value.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : value;
}
