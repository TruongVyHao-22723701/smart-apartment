/**
 * TF-IDF block of the I1 category model (word 1-2 grams + char_wb 2-5 grams, sublinear tf, one L2 norm per block).
 * Line-by-line mirror of `ml/features.py` (word_terms, char_wb_terms, tfidf_vector, sparse_cos), which `ml/train.py`
 * checks against scikit-learn: change both together. The vocabulary and idf come from the exported weights.
 * No I/O, no Nest.
 */
export interface TfidfWeights {
  word_vocab: string[];
  word_idf: number[];
  char_vocab: string[];
  char_idf: number[];
}

/** Sparse row over [word features | char features]; char indices are offset by the word vocabulary size. */
export type SparseRow = Map<number, number>;

interface Compiled {
  wv: Map<string, number>;
  cv: Map<string, number>;
  widf: number[];
  cidf: number[];
}

const compiled = new WeakMap<TfidfWeights, Compiled>();

function compile(w: TfidfWeights): Compiled {
  let c = compiled.get(w);
  if (!c) {
    c = {
      wv: new Map(w.word_vocab.map((t, i) => [t, i])),
      cv: new Map(w.char_vocab.map((t, i) => [t, i])),
      widf: w.word_idf,
      cidf: w.char_idf,
    };
    compiled.set(w, c);
  }
  return c;
}

/** Python `\b\w\w+\b` on the lower-cased NFC text: runs of 2+ letters/digits/underscore. */
const WORD_RE = /[\p{L}\p{N}_]{2,}/gu;

export function wordTerms(text: string): string[] {
  const toks = text.normalize('NFC').toLowerCase().match(WORD_RE) ?? [];
  const out = [...toks];
  for (let i = 0; i + 1 < toks.length; i++) out.push(`${toks[i]} ${toks[i + 1]}`);
  return out;
}

export function charWbTerms(text: string, lo = 2, hi = 5): string[] {
  const out: string[] = [];
  const t = text.normalize('NFC').toLowerCase().replace(/\s\s+/g, ' ');
  for (const word of t.split(/\s+/)) {
    if (word === '') continue;
    const w = Array.from(` ${word} `); // code points, like Python str
    for (let n = lo; n <= hi; n++) {
      let off = 0;
      out.push(w.slice(off, off + n).join(''));
      while (off + n < w.length) {
        off += 1;
        out.push(w.slice(off, off + n).join(''));
      }
      if (off === 0) break; // a word shorter than n counts once (scikit-learn)
    }
  }
  return out;
}

function block(
  terms: string[],
  vocab: Map<string, number>,
  idf: number[],
  offset: number,
  into: SparseRow,
): void {
  const counts = new Map<number, number>();
  for (const t of terms) {
    const i = vocab.get(t);
    if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  let norm = 0;
  const vals = new Map<number, number>();
  for (const [i, c] of counts) {
    const v = (1 + Math.log(c)) * idf[i]!;
    vals.set(i, v);
    norm += v * v;
  }
  if (norm === 0) return;
  const n = Math.sqrt(norm);
  for (const [i, v] of vals) into.set(offset + i, v / n);
}

export function tfidfRow(w: TfidfWeights, text: string): SparseRow {
  const c = compile(w);
  const row: SparseRow = new Map();
  block(wordTerms(text), c.wv, c.widf, 0, row);
  block(charWbTerms(text), c.cv, c.cidf, c.wv.size, row);
  return row;
}

export function sparseCosine(a: SparseRow, b: SparseRow): number {
  let num = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of a) {
    num += v * (b.get(k) ?? 0);
    na += v * v;
  }
  for (const v of b.values()) nb += v * v;
  return na === 0 || nb === 0 ? 0 : num / (Math.sqrt(na) * Math.sqrt(nb));
}
