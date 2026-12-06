// STANDOUT-01: one building, one period → forecast, normal range, residual score and plain reasons per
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
  /** Locked periods that have at least one usable unit reading, newest first (what the page can show). */
  periods: string[];
  /**
   * Newest locked period when it has no usable unit reading at all (locked before anyone entered readings: the
   * lock writes a `missing` row per meter). The default view skips it so the page does not show an empty period.
   */
  pendingPeriodCode: string | null;
  units: UnitInsight[];
}

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const m3 = (v: number) => `${fmt.format(v)} m³`;
/** Plain wording shown to staff (no rule codes, no statistics). */
const RULE_TEXT: Record<RuleCode, string> = {
  zero_streak: 'Không dùng nước nhiều kỳ liền (0 m³): có thể căn bỏ trống hoặc đồng hồ kẹt.',
  jump: 'Tăng đột biến so với trung bình các kỳ trước.',
  zscore: 'Lệch xa mức thường dùng của căn này.',
  master_loss: 'Tổng các căn chênh nhiều so với đồng hồ tổng của tòa.',
};

/** Natural order of unit codes ("A-0102" before "A-1001", "2" before "10"). */
const byCode = new Intl.Collator('vi', { numeric: true }).compare;

/**
 * `periods` oldest first (locked periods of one building). `periodCode` picks the judged period (default: the newest
 * period that has at least one usable unit reading). A unit is judged only with enough regular history (SR-05,
 * BR-772): otherwise `insufficient_history`. `codeOf` gives the printed unit code used for ordering.
 */
export function analyzeBuilding(
  periods: readonly WaterSeriesPeriod[],
  model: WaterModel,
  a3: A3Config,
  periodCode?: string,
  codeOf: (unitId: string) => string = (id) => id,
): BuildingInsight {
  const hasData = (p: WaterSeriesPeriod) => p.units.some((u) => u.consumptionM3x1000 !== null);
  const withData = periods.filter(hasData);
  const newest = periods[periods.length - 1];
  const pendingPeriodCode = newest && !hasData(newest) ? newest.code : null;
  const list = withData.map((p) => p.code).reverse();
  const fallback = withData.length > 0 ? withData[withData.length - 1]!.code : newest?.code;
  const wanted = periodCode ?? fallback;
  const at = wanted === undefined ? -1 : periods.findIndex((p) => p.code === wanted);
  if (at < 0) return { periodCode: null, periods: list, pendingPeriodCode, units: [] };
  const window = periods.slice(0, at + 1);
  const target = window[at]!;
  const unitIds = [...new Set(window.flatMap((p) => p.units.map((u) => u.unitId)))].sort((a, b) =>
    byCode(codeOf(a), codeOf(b)),
  );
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

    // Plain sentences for staff: m³ and the usual range only, no model, score or rule codes.
    const reasons: string[] = [];
    if (status === 'insufficient_history')
      reasons.push(`Cần ít nhất ${model.lags} kỳ có chỉ số trước đó để so sánh.`);
    if (status === 'irregular')
      reasons.push('Kỳ có thay đồng hồ hoặc là kỳ đặc biệt nên không so sánh.');
    if (status === 'no_reading') reasons.push('Kỳ này chưa ghi chỉ số nước cho căn này.');
    if (point && actual !== null && forecastM3 !== null && lowM3 !== null && highM3 !== null) {
      const ratio = forecastM3 > 0 ? actual / forecastM3 : null;
      const ratioText =
        ratio !== null && ratio >= 1.5 ? `, gấp ${fmt.format(ratio)} lần dự kiến` : '';
      if (status === 'high')
        reasons.push(
          `Dùng ${m3(actual)}, cao hơn mức thường (${m3(lowM3)}–${m3(highM3)})${ratioText}. Nên kiểm tra rò rỉ hoặc đồng hồ.`,
        );
      else if (status === 'low')
        reasons.push(
          `Dùng ${m3(actual)}, thấp hơn mức thường (${m3(lowM3)}–${m3(highM3)}). Có thể căn bỏ trống, đồng hồ kẹt hoặc ghi sai.`,
        );
      else reasons.push(`Dùng ${m3(actual)}, trong mức thường (${m3(lowM3)}–${m3(highM3)}).`);
    }
    if (buildingShiftPct !== null && Math.abs(buildingShiftPct) >= 10)
      reasons.push(
        `Cả tòa kỳ này dùng ${buildingShiftPct > 0 ? 'tăng' : 'giảm'} ${Math.abs(buildingShiftPct)}% so với thường lệ; đã tính phần này khi so sánh.`,
      );
    for (const r of a3Rules) reasons.push(RULE_TEXT[r]);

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
  // Units to check first (furthest from their usual level first), then the rest in unit-code order.
  units.sort(
    (a, b) =>
      Number(b.check) - Number(a.check) ||
      (a.check ? Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0) : 0) ||
      byCode(codeOf(a.unitId), codeOf(b.unitId)),
  );
  return { periodCode: target.code, periods: list, pendingPeriodCode, units };
}
