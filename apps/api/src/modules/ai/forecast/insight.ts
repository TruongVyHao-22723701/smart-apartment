// STANDOUT-01 (PROPOSAL): one building, one period → forecast, normal range, residual score and plain reasons per
// unit. Pure: the service feeds it the MTR series and the A3 configuration. The ML layer is added NEXT TO the A3
// rules (FR-AI-12 stays the baseline and the fallback); the label stays "cần kiểm tra", never a verdict (FR-AI-13).
import type { WaterSeriesPeriod } from '../../mtr';
import { type A3Config, type RuleCode, type SeriesPoint, evaluatePoint } from '../anomaly';
import { type WaterModel, forecastNext, fromLog, peerDevs, scoreSeries, toLog } from './model';

export type UnitStatus =
  'high' | 'low' | 'normal' | 'insufficient_history' | 'no_reading' | 'irregular';

export interface UnitInsight {
  unitId: string;
  actualM3: number | null;
  forecastM3: number | null;
  lowM3: number | null;
  highM3: number | null;
  /** Standardized residual (log scale); positive = more than expected. */
  z: number | null;
  status: UnitStatus;
  a3Rules: RuleCode[];
  /** ML or A3 says "cần kiểm tra". */
  check: boolean;
  /** Building-wide change of this period vs each unit's own base, in percent (what neighbours did). */
  buildingShiftPct: number | null;
  nextForecastM3: number | null;
  history: (number | null)[];
  reasons: string[];
}

export interface BuildingInsight {
  periodCode: string | null;
  units: UnitInsight[];
}

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const m3 = (v: number) => `${fmt.format(v)} m³`;
const RULE_TEXT: Record<RuleCode, string> = {
  zero_streak: 'luật A3: bằng 0 nhiều kỳ liền',
  jump: 'luật A3: tăng đột biến so với trung bình',
  zscore: 'luật A3: lệch xa mức thường dùng',
  master_loss: 'luật A3: chênh đồng hồ tổng',
};

/**
 * `periods` oldest first (locked periods of one building). `periodCode` picks the judged period (default newest).
 * A unit is judged only with enough regular history (SR-05, BR-772): otherwise `insufficient_history`.
 */
export function analyzeBuilding(
  periods: readonly WaterSeriesPeriod[],
  model: WaterModel,
  a3: A3Config,
  periodCode?: string,
): BuildingInsight {
  const at = periodCode ? periods.findIndex((p) => p.code === periodCode) : periods.length - 1;
  if (at < 0) return { periodCode: null, units: [] };
  const window = periods.slice(0, at + 1);
  const target = window[at]!;
  const unitIds = [...new Set(window.flatMap((p) => p.units.map((u) => u.unitId)))].sort();
  const raw = unitIds.map((id) =>
    window.map((p) => {
      const v = p.units.find((u) => u.unitId === id)?.consumptionM3x1000 ?? null;
      return p.irregular || v === null ? null : v / 1000;
    }),
  );
  const logs = raw.map((xs) => xs.map(toLog));
  const peers = peerDevs(logs, model);

  const units = unitIds.map((unitId, j): UnitInsight => {
    const xs = raw[j]!;
    const L = logs[j]!;
    const scored = scoreSeries(L, model, peers[j]);
    const point = scored[at] ?? null;
    const actual = xs[at] ?? null;
    const shift = peers[j]![at]!;
    const buildingShiftPct = Number.isNaN(shift) ? null : Math.round((Math.exp(shift) - 1) * 100);

    // A3 on the same unit and period, so the page shows both layers side by side.
    const history: SeriesPoint[] = window.slice(0, at).map((p) => ({
      value: p.units.find((u) => u.unitId === unitId)?.consumptionM3x1000 ?? null,
      irregular: p.irregular,
    }));
    const current: SeriesPoint = {
      value: target.units.find((u) => u.unitId === unitId)?.consumptionM3x1000 ?? null,
      irregular: target.irregular,
    };
    const a3Rules = evaluatePoint(history, current, a3);

    let status: UnitStatus;
    if (target.irregular) status = 'irregular';
    else if (actual === null) status = 'no_reading';
    else if (point === null || point.z === null) status = 'insufficient_history';
    else if (point.z >= model.z_threshold) status = 'high';
    else if (point.z <= -model.z_threshold) status = 'low';
    else status = 'normal';

    const forecastM3 = point ? fromLog(point.forecastLog) : null;
    const lowM3 = point ? fromLog(point.forecastLog - model.interval_z * point.sigma) : null;
    const highM3 = point ? fromLog(point.forecastLog + model.interval_z * point.sigma) : null;
    const next = forecastNext(L, model);

    const reasons: string[] = [];
    if (status === 'insufficient_history')
      reasons.push(`Chưa đủ ${model.lags} kỳ có chỉ số để dự báo: chưa đánh giá.`);
    if (status === 'irregular')
      reasons.push('Kỳ không thường lệ (thay đồng hồ hoặc kỳ đặc biệt): không đánh giá.');
    if (status === 'no_reading') reasons.push('Kỳ này chưa có chỉ số dùng được.');
    if (point && actual !== null && forecastM3 !== null && lowM3 !== null && highM3 !== null) {
      const ratio = forecastM3 > 0 ? actual / forecastM3 : null;
      const ratioText = ratio !== null && ratio >= 1.5 ? `, gấp ${fmt.format(ratio)} lần` : '';
      reasons.push(
        `Dùng ${m3(actual)}; mô hình dự báo ${m3(forecastM3)} (khoảng thường ${m3(lowM3)}–${m3(highM3)})${ratioText}.`,
      );
      if (status === 'high')
        reasons.push(
          'Cao hơn hẳn khoảng thường của chính căn này: nên kiểm tra rò rỉ hoặc đồng hồ.',
        );
      if (status === 'low')
        reasons.push('Thấp hơn hẳn khoảng thường: có thể căn bỏ trống, đồng hồ kẹt hoặc ghi sai.');
    }
    if (buildingShiftPct !== null && Math.abs(buildingShiftPct) >= 10)
      reasons.push(
        `Các căn khác cùng tòa kỳ này ${buildingShiftPct > 0 ? 'tăng' : 'giảm'} ${Math.abs(buildingShiftPct)}% so với thường lệ; mô hình đã tính phần này.`,
      );
    for (const r of a3Rules) reasons.push(`Theo ${RULE_TEXT[r]}.`);

    return {
      unitId,
      actualM3: actual,
      forecastM3,
      lowM3,
      highM3,
      z: point?.z === null || point === null ? null : Math.round(point.z * 100) / 100,
      status,
      a3Rules,
      check: status === 'high' || status === 'low' || a3Rules.length > 0,
      buildingShiftPct,
      nextForecastM3: next === null ? null : fromLog(next),
      history: xs.slice(-12),
      reasons,
    };
  });
  // Units to check first, then by how far they are from their forecast.
  units.sort(
    (a, b) => Number(b.check) - Number(a.check) || Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0),
  );
  return { periodCode: target.code, units };
}
