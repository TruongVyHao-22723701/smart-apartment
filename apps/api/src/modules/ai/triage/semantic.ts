/**
 * Pure maths of the semantic triage (P1-2): LR on e5 vectors, kNN over corrected examples, duplicate score and the
 * PII mask. Mirrors `ml/train.py` (blend, norm_text, gram_cos): change both together. No I/O, no Nest.
 */
export interface E5Weights {
  model: string;
  embedding_dim: number;
  category: { classes: string[]; coef: number[][]; intercept: number[] };
  urgent: { coef: number[]; intercept: number };
  high: { coef: number[]; intercept: number };
  duplicate: {
    score?: string;
    e5_cosine_only_threshold?: number;
    w_e5: number;
    w_gram: number;
    bias: number;
    /** Decision threshold on the logit `w_e5*cos + w_gram*gram + bias`. */
    threshold: number;
  };
}

export const KNN = { k: 3, lo: 0.88, hi: 0.96, temperature: 0.02 } as const;

export interface Example {
  ticketId: string;
  category: string;
  vector: Float32Array;
}

export interface CategoryPrediction {
  category: string;
  confidence: number;
  /** All classes, highest first. */
  ranked: Array<{ category: string; confidence: number }>;
  /** `lr_knn` when a corrected example pulled the answer (a >= 0.5), else `lr`. */
  source: 'lr' | 'lr_knn';
  /** Ticket whose correction mattered most (nearest neighbour), when source is lr_knn. */
  neighbourTicketId?: string;
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

export function lrProbabilities(w: E5Weights, x: Float32Array): number[] {
  const logits = w.category.coef.map((row, i) => dot(row, x) + (w.category.intercept[i] ?? 0));
  const m = Math.max(...logits);
  const e = logits.map((l) => Math.exp(l - m));
  const z = e.reduce((s, v) => s + v, 0);
  return e.map((v) => v / z);
}

/** LR probabilities mixed with a similarity-weighted vote of the nearest corrected examples (see ml/README). */
export function predictCategory(
  w: E5Weights,
  x: Float32Array,
  examples: readonly Example[],
): CategoryPrediction {
  const lr = lrProbabilities(w, x);
  let probs = lr;
  let source: CategoryPrediction['source'] = 'lr';
  let neighbourTicketId: string | undefined;
  if (examples.length > 0) {
    const sims = examples
      .map((ex) => ({ ex, sim: dot(ex.vector, x) }))
      .sort((p, q) => q.sim - p.sim)
      .slice(0, KNN.k);
    const vote = new Array<number>(lr.length).fill(0);
    for (const { ex, sim } of sims) {
      const i = w.category.classes.indexOf(ex.category);
      if (i >= 0) vote[i] = vote[i]! + Math.exp((sim - 1) / KNN.temperature);
    }
    const total = vote.reduce((s, v) => s + v, 0);
    if (total > 0) {
      const a = Math.min(1, Math.max(0, (sims[0]!.sim - KNN.lo) / (KNN.hi - KNN.lo)));
      probs = lr.map((p, i) => (1 - a) * p + (a * vote[i]!) / total);
      if (a >= 0.5) {
        source = 'lr_knn';
        neighbourTicketId = sims[0]!.ex.ticketId;
      }
    }
  }
  const ranked = probs
    .map((p, i) => ({ category: w.category.classes[i]!, confidence: p }))
    .sort((p, q) => q.confidence - p.confidence);
  const top = ranked[0]!;
  return {
    category: top.category,
    confidence: top.confidence,
    ranked,
    source,
    ...(neighbourTicketId === undefined ? {} : { neighbourTicketId }),
  };
}

/** Lower-case, accent-stripped, single-spaced text (same as `norm_text` in ml/train.py). */
export function normText(t: string): string {
  return t
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function grams(t: string): Map<string, number> {
  const n = normText(t);
  const m = new Map<string, number>();
  for (let i = 0; i + 3 <= n.length; i++) {
    const g = n.slice(i, i + 3);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

export function gramCosine(a: string, b: string): number {
  const ga = grams(a);
  const gb = grams(b);
  let num = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of ga) {
    num += v * (gb.get(k) ?? 0);
    na += v * v;
  }
  for (const v of gb.values()) nb += v * v;
  return na === 0 || nb === 0 ? 0 : num / (Math.sqrt(na) * Math.sqrt(nb));
}

export interface DuplicateScore {
  logit: number;
  duplicate: boolean;
  /** 0..1, for display only (logistic of the logit). */
  similarity: number;
}

export function duplicateScore(
  w: E5Weights,
  cosE5: number,
  textA: string,
  textB: string,
): DuplicateScore {
  const d = w.duplicate;
  const logit = d.w_e5 * cosE5 + d.w_gram * gramCosine(textA, textB) + d.bias;
  return { logit, duplicate: logit >= d.threshold, similarity: 1 / (1 + Math.exp(-logit)) };
}

/**
 * Replaces phone numbers, e-mails, id numbers and unit references before a text is stored as a training example
 * (D-022). Over-masking is fine; the vector is computed from the masked text so nothing else is kept.
 */
export function maskPii(text: string): string {
  return text
    .replace(/[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{1,63}/g, '[email]')
    .replace(/(?<!\d)(?:\+?84|0)[\s.\-()]{0,2}(?:\d[\s.\-()]{0,2}){8,10}(?!\d)/g, '[sdt]')
    .replace(/(?<!\d)(?:\d{12}|\d{9})(?!\d)/g, '[so]')
    .replace(
      /(?<![\p{L}\d])(?:căn hộ|căn|can ho|can|phòng|phong|unit|p\.?)\s*[a-z]?-?\d{1,4}(?![\p{L}\d])/giu,
      '[can]',
    )
    .replace(/(?<![\p{L}\d])[a-z]{1,2}[.-]?\d{3,4}(?![\p{L}\d])/giu, '[can]')
    .replace(/\s+/g, ' ')
    .trim();
}
