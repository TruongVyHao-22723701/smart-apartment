/**
 * Multinomial logistic regression on e5 vectors, trained and applied in this process (D-173/D-177).
 * Pure maths: no I/O, no Nest. The same code trains the shipped weights (offline script) and the weights an
 * administrator retrains from corrected questions at run time.
 */
export interface LrWeights {
  classes: string[];
  /** One row per class, one column per embedding dimension. */
  coef: number[][];
  intercept: number[];
  /**
   * Training mean of the vectors. e5 vectors share a large common direction (unrelated texts already have cosine
   * ~0.75); subtracting the mean and re-normalising lets a small linear model see the differences.
   */
  center?: number[];
}

export interface TrainOptions {
  /** L2 strength on the weights (not the intercept), per sample. */
  l2: number;
  epochs: number;
  learningRate: number;
  /** Centre and re-normalise the vectors (stored in the weights as `center`). */
  center: boolean;
}
export const DEFAULT_TRAIN: TrainOptions = {
  l2: 1e-3,
  epochs: 300,
  learningRate: 0.05,
  center: true,
};

/** Subtract the centre and scale to unit length (identity without a centre). */
export function centred(x: ArrayLike<number>, center?: readonly number[]): ArrayLike<number> {
  if (!center) return x;
  const out = new Float64Array(x.length);
  let norm = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]! - (center[i] ?? 0);
    out[i] = v;
    norm += v * v;
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / norm;
  return out;
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

export function softmax(logits: readonly number[]): number[] {
  const m = Math.max(...logits);
  const e = logits.map((l) => Math.exp(l - m));
  const z = e.reduce((s, v) => s + v, 0);
  return e.map((v) => v / z);
}

export function predictProbs(w: LrWeights, raw: ArrayLike<number>): number[] {
  const x = centred(raw, w.center);
  return softmax(w.coef.map((row, i) => dot(row, x) + (w.intercept[i] ?? 0)));
}

/**
 * Full-batch Adam on the softmax cross-entropy. Deterministic (zero start, no shuffling), so the same data always
 * gives the same weights.
 */
export function trainSoftmax(
  rawVectors: readonly ArrayLike<number>[],
  labels: readonly number[],
  classes: readonly string[],
  options: Partial<TrainOptions> = {},
): LrWeights {
  const steps = trainSteps(rawVectors, labels, classes, options);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/**
 * Same training, yielding the event loop after every epoch: the API retrains in its own process (D-177 step C) and
 * must keep answering other requests meanwhile.
 */
export async function trainSoftmaxAsync(
  rawVectors: readonly ArrayLike<number>[],
  labels: readonly number[],
  classes: readonly string[],
  options: Partial<TrainOptions> = {},
): Promise<LrWeights> {
  const steps = trainSteps(rawVectors, labels, classes, options);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function* trainSteps(
  rawVectors: readonly ArrayLike<number>[],
  labels: readonly number[],
  classes: readonly string[],
  options: Partial<TrainOptions>,
): Generator<number, LrWeights> {
  const o = { ...DEFAULT_TRAIN, ...options };
  const n = rawVectors.length;
  const k = classes.length;
  const d = rawVectors[0]?.length ?? 0;
  let center: number[] | undefined;
  if (o.center && n > 0) {
    center = new Array<number>(d).fill(0);
    for (const v of rawVectors) for (let j = 0; j < d; j++) center[j] = center[j]! + v[j]! / n;
  }
  const vectors = rawVectors.map((v) => centred(v, center));
  const coef = Array.from({ length: k }, () => new Float64Array(d));
  const intercept = new Float64Array(k);
  const m1 = Array.from({ length: k }, () => new Float64Array(d + 1));
  const m2 = Array.from({ length: k }, () => new Float64Array(d + 1));
  const [b1, b2, eps] = [0.9, 0.999, 1e-8];
  const grad = Array.from({ length: k }, () => new Float64Array(d + 1));
  for (let t = 1; t <= o.epochs; t++) {
    for (const g of grad) g.fill(0);
    for (let s = 0; s < n; s++) {
      const x = vectors[s]!;
      const p = softmax(coef.map((row, i) => dot(row, x) + intercept[i]!));
      for (let i = 0; i < k; i++) {
        const err = p[i]! - (labels[s] === i ? 1 : 0);
        const g = grad[i]!;
        for (let j = 0; j < d; j++) g[j] = g[j]! + (err * x[j]!) / n;
        g[d] = g[d]! + err / n;
      }
    }
    for (let i = 0; i < k; i++) {
      const g = grad[i]!;
      for (let j = 0; j <= d; j++) {
        const gj = j < d ? g[j]! + o.l2 * coef[i]![j]! : g[j]!;
        m1[i]![j] = b1 * m1[i]![j]! + (1 - b1) * gj;
        m2[i]![j] = b2 * m2[i]![j]! + (1 - b2) * gj * gj;
        const step =
          (o.learningRate * (m1[i]![j]! / (1 - b1 ** t))) /
          (Math.sqrt(m2[i]![j]! / (1 - b2 ** t)) + eps);
        if (j < d) coef[i]![j] = coef[i]![j]! - step;
        else intercept[i] = intercept[i]! - step;
      }
    }
    yield t;
  }
  return {
    classes: [...classes],
    coef: coef.map((r) => Array.from(r)),
    intercept: Array.from(intercept),
    ...(center ? { center: center.map((c) => Math.round(c * 1e6) / 1e6) } : {}),
  };
}

export interface ConfusionReport {
  n: number;
  accuracy: number;
  macro_f1: number;
  labels: string[];
  /** Rows = true label, columns = predicted label. */
  matrix: number[][];
  per_class_f1: Record<string, number>;
}

export function confusion(
  classes: readonly string[],
  truth: readonly number[],
  predicted: readonly number[],
): ConfusionReport {
  const k = classes.length;
  const matrix = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  truth.forEach((t, i) => (matrix[t]![predicted[i]!] = matrix[t]![predicted[i]!]! + 1));
  const f1s: number[] = [];
  const per: Record<string, number> = {};
  for (let c = 0; c < k; c++) {
    const tp = matrix[c]![c]!;
    const fp = matrix.reduce((s, r, i) => s + (i === c ? 0 : r[c]!), 0);
    const fn = matrix[c]!.reduce((s, v, j) => s + (j === c ? 0 : v), 0);
    const f1 = tp === 0 ? 0 : (2 * tp) / (2 * tp + fp + fn);
    per[classes[c]!] = round(f1);
    f1s.push(f1);
  }
  const correct = truth.filter((t, i) => t === predicted[i]).length;
  return {
    n: truth.length,
    accuracy: round(truth.length ? correct / truth.length : 0),
    macro_f1: round(f1s.reduce((s, v) => s + v, 0) / k),
    labels: [...classes],
    matrix,
    per_class_f1: per,
  };
}

const round = (v: number): number => Math.round(v * 10_000) / 10_000;
