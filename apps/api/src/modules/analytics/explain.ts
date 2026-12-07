// Plain-language sentence for the resident screen (spec §4.3). A fixed template filled from the metrics: no LLM,
// nothing leaves the server (D-022). Numbers use the Vietnamese decimal comma.
import type { Rank } from './metrics';

export interface ExplainInput {
  utility: 'water' | 'elec';
  periodCode: string;
  value: number;
  /** Period and value U2 compared against (the nearest valid one of the last 3). */
  prev: { periodCode: string; value: number } | null;
  u2: number | null;
  u3: number | null;
  u5: number | null;
  rank: Rank | null;
  unitType: string | null;
  bedrooms: number | null;
  /** `1`, `2`, `3-4`, `5+` or null when the peer group ignored the household size. */
  household: string | null;
  /** A3 rules that fired for this unit in this period (water only). */
  rules: readonly string[];
}

const UNIT: Record<ExplainInput['utility'], string> = { water: 'm³', elec: 'kWh' };
const NAME: Record<ExplainInput['utility'], string> = { water: 'Nước', elec: 'Điện' };

export const fmt1 = (n: number): string => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
const pct = (n: number) => `${Math.round(Math.abs(n))}%`;
const monthOf = (code: string) => `${Number(code.slice(5, 7))}/${code.slice(0, 4)}`;
const HOUSEHOLD: Record<string, string> = {
  '1': '1 người',
  '2': '2 người',
  '3-4': '3–4 người',
  '5+': 'từ 5 người',
};

/** Peer description: "2 phòng ngủ 3–4 người"; studio has no bedroom count. */
function peerLabel(i: ExplainInput): string {
  const type =
    i.unitType === null
      ? 'tương tự'
      : i.unitType === 'studio'
        ? 'studio'
        : i.bedrooms !== null
          ? `${i.bedrooms} phòng ngủ`
          : i.unitType;
  return [type, i.household ? HOUSEHOLD[i.household] : null].filter(Boolean).join(' ');
}

export function explain(i: ExplainInput): string {
  const dir = (n: number) => (n >= 0 ? 'cao' : 'thấp');
  let s = `${NAME[i.utility]} tháng ${monthOf(i.periodCode)} của căn bạn là ${fmt1(i.value)} ${UNIT[i.utility]}`;
  if (i.u2 !== null && i.prev)
    s += `, ${dir(i.u2)} hơn ${pct(i.u2)} so với tháng ${Number(i.prev.periodCode.slice(5, 7))} (${fmt1(i.prev.value)} ${UNIT[i.utility]})`;
  if (i.u3 !== null)
    s += `${i.u2 !== null ? ', và' : ','} ${dir(i.u3)} hơn ${pct(i.u3)} so với tháng ${monthOf(i.periodCode.replace(/^\d{4}/, String(Number(i.periodCode.slice(0, 4)) - 1)))}`;
  if (i.u5 !== null)
    s += `, ${i.u5 >= 1 ? 'gấp' : 'bằng'} ${(Math.round(i.u5 * 10) / 10).toFixed(1).replace('.', ',')} lần căn ${peerLabel(i)} cùng dự án`;
  s += '.';
  if (i.rules.includes('zero_streak')) s += ' Đồng hồ có thể kẹt, BQL sẽ kiểm tra.';
  else if (i.rules.includes('zscore') || i.rules.includes('jump'))
    s += ' Nếu không có thêm người ở, hãy kiểm tra rò rỉ (bồn cầu, vòi, đường ống).';
  else if (i.rank === 'low') s += ' Nhà bạn dùng tiết kiệm hơn nhóm tương tự.';
  return s;
}

/** Short peer description for the screens: "2PN, 3–4 người"; the household part is absent when the group ignored it. */
export function peerGroupText(unitType: string | null, household: string | null): string | null {
  if (unitType === null) return null;
  return [unitType, household ? HOUSEHOLD[household] : null].filter(Boolean).join(', ');
}
