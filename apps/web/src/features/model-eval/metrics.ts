import raw from './metrics.json';

/** One scored run: counts and F1 of one model on one test set (ml/out/metrics.json, ml/README.md). */
export interface Scored {
  n: number;
  accuracy: number;
  macro_f1: number;
  per_class_f1?: Record<string, number>;
  confusion_matrix?: { labels: string[]; rows_true_cols_pred: number[][] };
}
export interface Binary {
  positives: number;
  precision: number;
  recall: number;
  f1: number;
}
/** Numbers of I1 as first merged (ml/out/metrics_v1.json), kept so the page can show before / after. */
export interface Before {
  note: string;
  meta: { test_n: number; train_n: number; val_n: number };
  category: Record<string, { test_all: Scored; synthetic_val_macro_f1: number }>;
  urgent: Record<string, { test_all: Binary }>;
  duplicate: Record<
    string,
    {
      threshold: number;
      test: Binary;
      test_roc_auc: number;
      negatives_by_kind?: Record<string, { n: number; false_positive_rate: number }>;
    }
  >;
}
export interface Metrics {
  meta: { test_n: number; train_n: number; warning?: string };
  /** Model choice on the hard validation set (ml/train.py). */
  category_selection?: {
    val_n: number;
    chosen_w_tfidf: number;
    val_macro_f1_at_chosen: Record<string, number>;
  };
  before?: Before;
  human_test?: { n: number; status: string };
  category: Record<string, { test_all: Scored }>;
  urgent: Record<string, { test_all: Binary }>;
  high: Record<string, { test_all: Binary }>;
  duplicate: Record<
    string,
    {
      threshold: number;
      test_pairs: number;
      test: Binary;
      test_roc_auc: number;
      negatives_by_kind?: Record<string, { n: number; false_positive_rate: number }>;
    }
  >;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Accepts the file only when every number the page shows is present: a missing or half-written file
 * hides the page body, never shows a made-up figure.
 */
export function parseMetrics(data: unknown): Metrics | null {
  if (!isObj(data) || !isObj(data.meta) || !isNum(data.meta.test_n)) return null;
  const cat = data.category;
  const dup = data.duplicate;
  if (!isObj(cat) || !isObj(dup) || !isObj(data.urgent) || !isObj(data.high)) return null;
  const scored = Object.values(cat).every(
    (m) =>
      isObj(m) &&
      isObj(m.test_all) &&
      isNum(m.test_all.n) &&
      isNum(m.test_all.accuracy) &&
      isNum(m.test_all.macro_f1),
  );
  const binary = (m: unknown): boolean =>
    isObj(m) &&
    isObj(m.test_all) &&
    isNum(m.test_all.f1) &&
    isNum(m.test_all.precision) &&
    isNum(m.test_all.recall);
  const dupOk = Object.values(dup).every(
    (m) => isObj(m) && isObj(m.test) && isNum(m.test.f1) && isNum(m.test_roc_auc),
  );
  if (!scored || !dupOk || Object.keys(cat).length === 0 || Object.keys(dup).length === 0)
    return null;
  if (!Object.values(data.urgent).every(binary) || !Object.values(data.high).every(binary))
    return null;
  return data as unknown as Metrics;
}

export const METRICS: Metrics | null = parseMetrics(raw);
