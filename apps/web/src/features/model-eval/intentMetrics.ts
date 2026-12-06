import raw from './assistant-intent-metrics.json';

/** Confusion report of one classifier on one split (ml/out/assistant-intent-metrics.json, D-178). */
export interface IntentReport {
  n: number;
  accuracy: number;
  macro_f1: number;
  labels: string[];
  matrix: number[][];
  per_class_f1: Record<string, number>;
}
export interface IntentMetrics {
  meta: {
    train_n: number;
    dev_n: number;
    test_n: number;
    skewed_n: number;
    chosen_l2: number;
    model: string;
    warning?: string;
  };
  learned: { test: IntentReport; skewed: IntentReport };
  keyword_rules: { test: IntentReport; skewed: IntentReport };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isReport = (v: unknown): boolean =>
  isObj(v) &&
  isNum(v.n) &&
  isNum(v.accuracy) &&
  isNum(v.macro_f1) &&
  Array.isArray(v.labels) &&
  Array.isArray(v.matrix) &&
  v.matrix.length === v.labels.length &&
  v.matrix.every((r) => Array.isArray(r) && r.every(isNum));

/** Accepts the file only when every shown number is present; a half-written file hides the section. */
export function parseIntentMetrics(data: unknown): IntentMetrics | null {
  if (!isObj(data) || !isObj(data.meta) || !isObj(data.learned) || !isObj(data.keyword_rules))
    return null;
  if (![data.meta.train_n, data.meta.test_n, data.meta.skewed_n].every(isNum)) return null;
  const ok = [
    data.learned.test,
    data.learned.skewed,
    data.keyword_rules.test,
    data.keyword_rules.skewed,
  ].every(isReport);
  return ok ? (data as unknown as IntentMetrics) : null;
}

export const INTENT_METRICS: IntentMetrics | null = parseIntentMetrics(raw);
