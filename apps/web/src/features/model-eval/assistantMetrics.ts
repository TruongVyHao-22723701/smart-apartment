import raw from './assistant-metrics.json';

/** One scored retrieval system on the assistant set (ml/out/assistant-metrics.json, D-173). */
export interface AssistantScored {
  label: string;
  questions: number;
  recall_at_1: number;
  recall_at_5: number;
  mrr: number;
  answer_coverage: number;
  source_accuracy: number;
  refusal_accuracy: number;
  /** Per question style on the TEST split (`skewed` = written off-style on purpose). */
  by_variant?: Record<string, { n: number; recall_at_5: number; answer_coverage: number }>;
  /** Same figures on the DEV split, where the thresholds were chosen (not shown as the result). */
  dev?: { answer_coverage: number; refusal_accuracy: number };
  /** Only the LLM row: calls made and answers without a valid citation (fell back to the local answer). */
  llm_calls?: number;
  fallbacks_to_local?: number;
}
export interface AssistantNotRun {
  label: string;
  status: 'NOT RUN';
  reason: string;
}
export interface AssistantMetrics {
  meta: {
    corpus_entries: number;
    paraphrases_per_entry?: number;
    refusal_cases?: number;
    split?: { dev: string; test: string };
    warning?: string;
  };
  systems: Record<string, AssistantScored | AssistantNotRun>;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const isNotRun = (s: AssistantScored | AssistantNotRun): s is AssistantNotRun =>
  'status' in s;

/** Accepts the file only when every shown number is present; a half-written file hides the section. */
export function parseAssistantMetrics(data: unknown): AssistantMetrics | null {
  if (!isObj(data) || !isObj(data.meta) || !isObj(data.systems)) return null;
  if (!isNum(data.meta.corpus_entries)) return null;
  const rows = Object.values(data.systems);
  if (rows.length === 0) return null;
  const ok = rows.every(
    (s) =>
      isObj(s) &&
      typeof s.label === 'string' &&
      (s.status === 'NOT RUN'
        ? typeof s.reason === 'string'
        : [
            s.questions,
            s.recall_at_1,
            s.recall_at_5,
            s.mrr,
            s.answer_coverage,
            s.source_accuracy,
            s.refusal_accuracy,
          ].every(isNum)),
  );
  return ok ? (data as unknown as AssistantMetrics) : null;
}

export const ASSISTANT_METRICS: AssistantMetrics | null = parseAssistantMetrics(raw);
