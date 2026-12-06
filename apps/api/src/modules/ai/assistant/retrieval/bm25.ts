import { fold } from '../../kb/retrieval';

/** Words that carry no topic in a question (accent-folded). The list is a retrieval heuristic, not a business rule. */
const STOP = new Set(
  'toi em minh chung ta la co duoc khong thi va cua ve cho o bao nhieu nao khi lam cach the gi xin hoi muon can hay may vay nhi nhe oi dau sao nen phai chua ban biet giup voi a ah u tai nha minh nay kia do day roi se dang da cung nhung hoac neu thay vi de tu den trong ngoai tren duoi mot cac nhung moi'.split(
    ' ',
  ),
);

/** Folded syllables of `text` without stop words. Vietnamese words are syllable groups, so bigrams are added. */
export function tokens(text: string): string[] {
  const syllables = (fold(text).match(/[a-z0-9]+/g) ?? []).filter((t) => t.length > 0);
  const content = syllables.filter((t) => !STOP.has(t));
  const out = [...content];
  for (let i = 0; i + 1 < syllables.length; i++) {
    const a = syllables[i]!;
    const b = syllables[i + 1]!;
    if (!STOP.has(a) && !STOP.has(b)) out.push(`${a}_${b}`);
  }
  return out;
}

export interface Bm25Doc {
  key: string;
  text: string;
}

/** Okapi BM25 over a small in-memory corpus (k1 = 1.5, b = 0.75). Rebuilt whole; the corpus is a few hundred rows. */
export class Bm25Index {
  private readonly docs: { key: string; tf: Map<string, number>; length: number }[] = [];
  private readonly df = new Map<string, number>();
  private avg = 0;

  constructor(docs: readonly Bm25Doc[]) {
    let total = 0;
    for (const d of docs) {
      const tf = new Map<string, number>();
      const toks = tokens(d.text);
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      this.docs.push({ key: d.key, tf, length: toks.length });
      total += toks.length;
    }
    this.avg = docs.length ? total / docs.length : 0;
  }

  /** Scores for every document that shares at least one query token, best first. */
  search(
    query: string,
  ): { key: string; score: number; matched: number; queryTerms: number }[] {
    const q = [...new Set(tokens(query))];
    const n = this.docs.length;
    const out: { key: string; score: number; matched: number; queryTerms: number }[] = [];
    for (const d of this.docs) {
      let score = 0;
      let matched = 0;
      for (const t of q) {
        const f = d.tf.get(t);
        if (!f) continue;
        matched++;
        const df = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += (idf * (f * 2.5)) / (f + 1.5 * (0.25 + (0.75 * d.length) / (this.avg || 1)));
      }
      if (matched > 0) out.push({ key: d.key, score, matched, queryTerms: q.length });
    }
    return out.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  }
}

/** Reciprocal rank fusion of several ranked key lists (k = 60). */
export function rrf(lists: readonly (readonly string[])[], k = 60): Map<string, number> {
  const out = new Map<string, number>();
  for (const list of lists)
    list.forEach((key, i) => out.set(key, (out.get(key) ?? 0) + 1 / (k + i + 1)));
  return out;
}
