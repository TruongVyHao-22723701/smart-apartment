import { features } from './text';

/**
 * Local A1 model (ADR-P06, D-133 "no new package needed"): TF-IDF features + L2-regularised logistic
 * regression, written by hand. Deterministic: zero initialisation, full-batch gradient descent, fixed
 * epochs, no randomness, so the same corpus always yields the same weights (and the same `version`).
 *
 * Three heads over one shared TF-IDF space:
 *  - category  : multinomial (softmax) over the corpus categories;
 *  - priority  : binary, high vs normal (the model never proposes `urgent`: FR-AI-03, an emergency is not
 *                raised by AI);
 *  - urgent    : binary urgent-wording detector, used only as a WARNING signal (BR-753).
 */
export interface Sample {
  text: string;
  category: string;
  /** `high` or `normal` (urgent cases are labelled `high` + `urgent`). */
  priority: 'high' | 'normal';
  /** The text shows signs of an emergency (an ordinary ticket that should raise a warning). */
  urgent: boolean;
}

export interface Prediction {
  category: string;
  /** Softmax probability of `category`, 0..1: the confidence compared with the configured threshold. */
  confidence: number;
  /** Probabilities of every category, same order as `categories`. */
  probs: number[];
  priority: 'high' | 'normal';
  priorityProb: number;
  urgentProb: number;
}

export interface TrainOptions {
  epochs: number;
  learningRate: number;
  /** L2 strength on weights (not bias). */
  l2: number;
}

/** Picked by 5-fold cross-validation on the TRAINING batch only (log-loss); the test batch was never used. */
export const DEFAULT_TRAIN: TrainOptions = { epochs: 600, learningRate: 12, l2: 0.0001 };

/** Sparse vector: parallel index/value arrays (typed arrays keep training fast). */
interface Sparse {
  idx: Int32Array;
  val: Float64Array;
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

/** FNV-1a 32-bit, to label a trained model with the corpus it came from. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Weights of one head: `rows` output vectors (1 for binary) over `dim` features, plus biases. */
class Head {
  readonly w: Float64Array[];
  readonly b: Float64Array;
  constructor(rows: number, dim: number) {
    this.w = Array.from({ length: rows }, () => new Float64Array(dim));
    this.b = new Float64Array(rows);
  }
  scores(x: Sparse): number[] {
    return this.w.map((row, r) => {
      let z = this.b[r]!;
      for (let k = 0; k < x.idx.length; k++) z += row[x.idx[k]!]! * x.val[k]!;
      return z;
    });
  }
}

export class A1Model {
  static readonly ALGORITHM = 'tfidf-lr-1';

  private constructor(
    readonly categories: readonly string[],
    private readonly vocab: ReadonlyMap<string, number>,
    private readonly idf: Float64Array,
    private readonly cat: Head,
    private readonly pri: Head,
    private readonly urg: Head,
    /** Algorithm id + hash of the training corpus: what `ai_suggestion.model_version` records. */
    readonly version: string,
  ) {}

  static train(samples: readonly Sample[], opts: TrainOptions = DEFAULT_TRAIN): A1Model {
    if (samples.length === 0) throw new Error('a1_empty_corpus');
    const categories = [...new Set(samples.map((s) => s.category))].sort();
    const docs = samples.map((s) => features(s.text));
    const df = new Map<string, number>();
    for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
    const terms = [...df.keys()].sort();
    const vocab = new Map(terms.map((t, i) => [t, i] as const));
    const n = samples.length;
    const idf = Float64Array.from(terms, (t) => Math.log((1 + n) / (1 + df.get(t)!)) + 1);
    const model = new A1Model(
      categories,
      vocab,
      idf,
      new Head(categories.length, terms.length),
      new Head(1, terms.length),
      new Head(1, terms.length),
      `${A1Model.ALGORITHM}:${fnv(JSON.stringify(samples))}`,
    );
    const xs = docs.map((d) => model.vectorize(d));
    const catIdx = samples.map((s) => categories.indexOf(s.category));
    const priY = samples.map((s) => (s.priority === 'high' ? 1 : 0));
    const urgY = samples.map((s) => (s.urgent ? 1 : 0));
    // Class weights keep the rare "high" and "urgent" labels from being ignored (recall matters most).
    const posWeight = (ys: number[]): number => {
      const pos = ys.reduce((a, b) => a + b, 0);
      return pos === 0 ? 1 : Math.min(8, (ys.length - pos) / pos);
    };
    fit(model.cat, xs, opts, (i, z) => {
      const p = softmax(z);
      return p.map((v, c) => v - (c === catIdx[i] ? 1 : 0));
    });
    const wp = posWeight(priY);
    fit(model.pri, xs, opts, (i, z) => [(sigmoid(z[0]!) - priY[i]!) * (priY[i] === 1 ? wp : 1)]);
    const wu = posWeight(urgY);
    fit(model.urg, xs, opts, (i, z) => [(sigmoid(z[0]!) - urgY[i]!) * (urgY[i] === 1 ? wu : 1)]);
    return model;
  }

  /** TF-IDF (sublinear tf), L2-normalised, over the training vocabulary only. */
  private vectorize(tokens: string[]): Sparse {
    const tf = new Map<number, number>();
    for (const t of tokens) {
      const i = this.vocab.get(t);
      if (i !== undefined) tf.set(i, (tf.get(i) ?? 0) + 1);
    }
    const idx = Int32Array.from([...tf.keys()].sort((a, b) => a - b));
    const val = new Float64Array(idx.length);
    let norm = 0;
    idx.forEach((i, k) => {
      const v = (1 + Math.log(tf.get(i)!)) * this.idf[i]!;
      val[k] = v;
      norm += v * v;
    });
    norm = Math.sqrt(norm) || 1;
    for (let k = 0; k < val.length; k++) val[k]! /= norm;
    return { idx, val };
  }

  predict(text: string): Prediction {
    const x = this.vectorize(features(text));
    const probs = softmax(this.cat.scores(x));
    let best = 0;
    for (let c = 1; c < probs.length; c++) if (probs[c]! > probs[best]!) best = c;
    const priorityProb = sigmoid(this.pri.scores(x)[0]!);
    return {
      category: this.categories[best]!,
      confidence: probs[best]!,
      probs,
      priority: priorityProb >= 0.5 ? 'high' : 'normal',
      priorityProb,
      urgentProb: sigmoid(this.urg.scores(x)[0]!),
    };
  }
}

/** Full-batch gradient descent on cross-entropy + L2; `grad(i, scores)` returns dLoss/dScore per output row. */
function fit(
  head: Head,
  xs: Sparse[],
  opts: TrainOptions,
  grad: (i: number, scores: number[]) => number[],
): void {
  const n = xs.length;
  const rows = head.w.length;
  const gw = head.w.map((row) => new Float64Array(row.length));
  const gb = new Float64Array(rows);
  for (let epoch = 0; epoch < opts.epochs; epoch++) {
    for (const g of gw) g.fill(0);
    gb.fill(0);
    for (let i = 0; i < n; i++) {
      const d = grad(i, head.scores(xs[i]!));
      for (let r = 0; r < rows; r++) {
        gb[r]! += d[r]!;
        const x = xs[i]!;
        const g = gw[r]!;
        for (let k = 0; k < x.idx.length; k++) g[x.idx[k]!]! += d[r]! * x.val[k]!;
      }
    }
    for (let r = 0; r < rows; r++) {
      head.b[r]! -= (opts.learningRate * gb[r]!) / n;
      const w = head.w[r]!;
      const g = gw[r]!;
      for (let j = 0; j < w.length; j++) w[j]! -= opts.learningRate * (g[j]! / n + opts.l2 * w[j]!);
    }
  }
}
