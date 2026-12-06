/**
 * Pair features of the learned duplicate classifier (I1). Mirror of `pair_features` in `ml/features.py`: the feature
 * order is `duplicate.features` of the exported weights, the stop-word list and the incident lexicon come from the same
 * export, so training and serving cannot drift apart. No I/O, no Nest.
 */
import { type SparseRow, sparseCosine } from './tfidf';

export interface DuplicateWeights {
  features: string[];
  weights: number[];
  bias: number;
  /** Decision threshold on the logit; chosen on validation pairs for the precision target. */
  threshold: number;
  precision_target: number;
  lexicon: string[];
  stopwords: string[];
  score?: string;
}

/** What is known about one report when it is compared. */
export interface PairSide {
  text: string;
  vector: Float32Array;
  /** Category probabilities of the report (no kNN), same class order as the weights. */
  probs: number[];
  tfidf: SparseRow;
}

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

const LOC_UNIT = /(?<![a-z0-9])[a-c]?(\d{3,4})(?![a-z0-9])/;
const LOC_FLOOR = /(?<![a-z0-9])tang (\d{1,2})(?![0-9])/;
const LOC_BLOCK = /(?<![a-z0-9])(?:block|toa|khu) ([a-c])(?![a-z0-9])/;
const LOC_LIFT = /(?<![a-z0-9])thang (?:may )?so (\d)(?![0-9])/;

/** unit number, floor, block letter and lift number found in the text (undefined when absent). */
function locationKeys(text: string): [string?, string?, string?, string?] {
  const n = normText(text);
  return [LOC_UNIT, LOC_FLOOR, LOC_BLOCK, LOC_LIFT].map((rx) => rx.exec(n)?.[1]) as [
    string?,
    string?,
    string?,
    string?,
  ];
}

const locMatch = (a?: string, b?: string): number =>
  a === undefined || b === undefined ? 0 : a === b ? 1 : -1;

function lexiconTerms(lexicon: string[], text: string): Set<string> {
  const n = ` ${normText(text)} `;
  return new Set(lexicon.filter((t) => n.includes(` ${t} `)));
}

function contentWords(stop: Set<string>, text: string): Set<string> {
  const out = new Set<string>();
  for (const w of normText(text).split(' ')) {
    if (w.length >= 3 && !/\d/.test(w) && !stop.has(w)) out.add(w);
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

const argmax = (v: number[]): number => v.reduce((bi, x, i) => (x > v[bi]! ? i : bi), 0);

const caches = new WeakMap<DuplicateWeights, { lex: string[]; stop: Set<string> }>();

/** Feature row in the order of `w.features`. `gapHours` = time between the two reports. */
export function pairFeatures(
  w: DuplicateWeights,
  a: PairSide,
  b: PairSide,
  gapHours: number,
): number[] {
  let c = caches.get(w);
  if (!c) {
    c = { lex: w.lexicon, stop: new Set(w.stopwords) };
    caches.set(w, c);
  }
  const la = locationKeys(a.text);
  const lb = locationKeys(b.text);
  const ta = lexiconTerms(c.lex, a.text);
  const tb = lexiconTerms(c.lex, b.text);
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  const diff = ta.size + tb.size - 2 * shared;
  const values: Record<string, number> = {
    cos_e5: dot(a.vector, b.vector),
    cos_tfidf: sparseCosine(a.tfidf, b.tfidf),
    cos_gram: gramCosine(a.text, b.text),
    cat_agree: dot(a.probs, b.probs),
    same_top: argmax(a.probs) === argmax(b.probs) ? 1 : 0,
    unit_m: locMatch(la[0], lb[0]),
    floor_m: locMatch(la[1], lb[1]),
    block_m: locMatch(la[2], lb[2]),
    lift_m: locMatch(la[3], lb[3]),
    log_gap_h: Math.log1p(Math.max(gapHours, 0)),
    content_jaccard: jaccard(contentWords(c.stop, a.text), contentWords(c.stop, b.text)),
    lex_shared: shared,
    lex_diff: diff,
  };
  return w.features.map((f) => values[f] ?? 0);
}

export interface DuplicateScore {
  logit: number;
  duplicate: boolean;
  /** 0..1, logistic of the logit: for display only. */
  similarity: number;
}

export function duplicateScore(w: DuplicateWeights, features: number[]): DuplicateScore {
  const logit = dot(w.weights, features) + w.bias;
  return { logit, duplicate: logit >= w.threshold, similarity: 1 / (1 + Math.exp(-logit)) };
}
