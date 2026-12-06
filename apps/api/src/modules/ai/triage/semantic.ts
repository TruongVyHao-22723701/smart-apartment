/**
 * Pure maths of the semantic triage (P1-2): category = mix of an e5-vector LR and a TF-IDF LR, kNN over corrected
 * examples, the learned duplicate classifier (pair.ts) and the PII mask. Mirrors `ml/train.py` / `ml/features.py`
 * (Served, blend): change both together. No I/O, no Nest.
 */
import { type DuplicateWeights, normText } from './pair';
import { type TfidfWeights, tfidfRow } from './tfidf';

export { gramCosine, normText } from './pair';
export { type DuplicateScore, duplicateScore, pairFeatures } from './pair';

export interface E5Weights {
  model: string;
  embedding_dim: number;
  category: {
    classes: string[];
    /** Weight of the TF-IDF head in the probability mix `(1-w)*e5 + w*tfidf`; chosen on the validation set. */
    w_tfidf: number;
    e5: { coef: number[][]; intercept: number[] };
    tfidf: TfidfWeights & { coef: number[][]; intercept: number[] };
  };
  duplicate: DuplicateWeights;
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

function softmax(logits: number[]): number[] {
  const m = Math.max(...logits);
  const e = logits.map((l) => Math.exp(l - m));
  const z = e.reduce((s, v) => s + v, 0);
  return e.map((v) => v / z);
}

/** Probabilities of the two heads mixed: `(1-w)*softmax(e5 LR) + w*softmax(TF-IDF LR)`. `text` feeds the TF-IDF head. */
export function categoryProbabilities(w: E5Weights, x: Float32Array, text: string): number[] {
  const c = w.category;
  const pe = softmax(c.e5.coef.map((row, i) => dot(row, x) + (c.e5.intercept[i] ?? 0)));
  if (c.w_tfidf <= 0) return pe;
  const row = tfidfRow(c.tfidf, text);
  const pt = softmax(
    c.tfidf.coef.map((coefs, k) => {
      let s = c.tfidf.intercept[k] ?? 0;
      for (const [j, v] of row) s += coefs[j]! * v;
      return s;
    }),
  );
  return pe.map((p, i) => (1 - c.w_tfidf) * p + c.w_tfidf * pt[i]!);
}

/** Category probabilities mixed with a similarity-weighted vote of the nearest corrected examples (see ml/README). */
export function predictCategory(
  w: E5Weights,
  x: Float32Array,
  text: string,
  examples: readonly Example[],
): CategoryPrediction {
  const lr = categoryProbabilities(w, x, text);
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

/**
 * Why the TF-IDF head leans to `category` (F1, "lý do"): the readable word terms (1-2 grams, not the char n-grams)
 * of `text` that push this class above the average class, strongest first. A bigram hides its own words. Pure
 * arithmetic on the exported weights: no language model writes the explanation.
 */
export function explainCategory(w: E5Weights, text: string, category: string, max = 3): string[] {
  const c = w.category;
  const k = c.classes.indexOf(category);
  if (k < 0 || c.w_tfidf <= 0) return [];
  const words = c.tfidf.word_vocab.length;
  const stop = new Set(w.duplicate.stopwords);
  const filler = (term: string): boolean =>
    normText(term)
      .split(' ')
      .every((p) => p.length < 2 || stop.has(p));
  const scored: Array<{ term: string; score: number }> = [];
  for (const [j, v] of tfidfRow(c.tfidf, text)) {
    if (j >= words) continue;
    let mean = 0;
    for (const row of c.tfidf.coef) mean += row[j]!;
    mean /= c.tfidf.coef.length;
    const score = (c.tfidf.coef[k]![j]! - mean) * v;
    if (score > 0.05 && !filler(c.tfidf.word_vocab[j]!))
      scored.push({ term: c.tfidf.word_vocab[j]!, score });
  }
  scored.sort((a, b) => b.score - a.score);
  let out: string[] = [];
  for (const { term } of scored) {
    if (out.length >= max) break;
    const parts = term.split(' ');
    if (parts.length === 1) {
      if (!out.some((o) => o.split(' ').includes(term))) out.push(term);
    } else if (!out.includes(term)) {
      out = [...out.filter((o) => !parts.includes(o)), term];
    }
  }
  return out;
}
