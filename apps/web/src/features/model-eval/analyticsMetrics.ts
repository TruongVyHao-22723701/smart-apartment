import raw from './analytics-metrics.json';

/**
 * Figures of the data-analysis notebook (`ml/sim/analysis.ipynb`, cells D2 and D3), written by the
 * notebook itself to `ml/sim/out/analysis_summary.json` and copied here. Simulated data only (D-022).
 */
export interface AlertScore {
  true_positive: number;
  false_positive: number;
  missed: number;
  precision: number;
  recall: number;
  f1: number;
  events_caught: number;
  event_recall: number;
}
export interface KindRecall {
  events: number;
  rules_recall: number;
  baseline_recall: number;
}
export interface AnalyticsMetrics {
  source: string;
  split: { train_to: string; test_from: string; test_to: string; test_periods: number };
  simulation: { water_noise_sd_pct: number; units: number; periods: number };
  anomaly: {
    scored_from: string;
    unit_periods: number;
    positive_unit_periods: number;
    events: number;
    rules: AlertScore;
    baseline: AlertScore;
    by_kind: Record<string, KindRecall>;
  };
  water_forecast: {
    units: number;
    unit_months: number;
    mean_actual_m3: number;
    mean_abs_error_m3: {
      last_month: number;
      same_month_last_year: number;
      learned: number;
      forecast_service: number;
    };
    ratio_to_last_month: {
      same_month_last_year: number;
      learned: number;
      forecast_service: number;
    };
  };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isPeriod = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
const numbers = (o: unknown, keys: string[]) => isObj(o) && keys.every((k) => isNum(o[k]));

const SCORE_KEYS = [
  'true_positive',
  'false_positive',
  'missed',
  'precision',
  'recall',
  'f1',
  'events_caught',
  'event_recall',
];

/** Accepts the file only when every shown number is present; a half-written file hides the section. */
export function parseAnalyticsMetrics(data: unknown): AnalyticsMetrics | null {
  if (!isObj(data) || typeof data.source !== 'string') return null;
  const { split, simulation, anomaly, water_forecast: wf } = data;
  if (!isObj(split) || !isPeriod(split.train_to) || !isPeriod(split.test_from)) return null;
  if (!isPeriod(split.test_to) || !isNum(split.test_periods)) return null;
  if (!numbers(simulation, ['water_noise_sd_pct', 'units'])) return null;
  if (!isObj(anomaly) || !isPeriod(anomaly.scored_from)) return null;
  if (!numbers(anomaly, ['unit_periods', 'positive_unit_periods', 'events'])) return null;
  if (!numbers(anomaly.rules, SCORE_KEYS) || !numbers(anomaly.baseline, SCORE_KEYS)) return null;
  if (!isObj(anomaly.by_kind)) return null;
  if (
    !Object.values(anomaly.by_kind).every((k) =>
      numbers(k, ['events', 'rules_recall', 'baseline_recall']),
    )
  )
    return null;
  if (!isObj(wf) || !numbers(wf, ['units', 'unit_months', 'mean_actual_m3'])) return null;
  if (
    !numbers(wf.mean_abs_error_m3, [
      'last_month',
      'same_month_last_year',
      'learned',
      'forecast_service',
    ])
  )
    return null;
  if (!numbers(wf.ratio_to_last_month, ['same_month_last_year', 'learned', 'forecast_service']))
    return null;
  return data as unknown as AnalyticsMetrics;
}

export const ANALYTICS_METRICS: AnalyticsMetrics | null = parseAnalyticsMetrics(raw);
