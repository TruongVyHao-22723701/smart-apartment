import { createHash } from 'node:crypto';
import { cosine, type EmbeddingPort } from '../../embedding/embedding.port';
import { Bm25Index, rrf, tokens } from './bm25';

export interface PassageDoc {
  /** `k:<id>` for a knowledge row, `kb:<versionId>:<n>` for a paragraph of an approved document. */
  key: string;
  source: 'knowledge' | 'kb';
  /** Row id (knowledge) or version id (kb). */
  refId: string;
  title: string;
  text: string;
  /** A vector already stored with the row (knowledge), if its model version is still current. */
  vector?: Float32Array;
  /** Extra label for the citation (kb: "mục 2 — Giờ đổ rác", version). */
  label?: string;
}

export interface Hit {
  doc: PassageDoc;
  /** Fused rank score (higher = better); only meaningful for ordering. */
  score: number;
  /** Cosine similarity with the question, when the embedding model ran. */
  cosine?: number;
  /** Share of the question's content words found in the passage (0..1). */
  coverage: number;
  /** Passage close enough to the question to answer from it (heuristic thresholds, calibrated on the eval set). */
  relevant: boolean;
}

/**
 * Cosine floor of multilingual-e5-small for "same topic": unrelated Vietnamese texts already score about 0.70–0.78 with
 * this model, so the floor sits above that. PROPOSAL heuristic, calibrated on `ml/out/assistant-metrics.json`.
 */
export const COSINE_MIN = 0.8;
export const COVERAGE_MIN = 0.6;

const unigrams = (text: string): Set<string> =>
  new Set(tokens(text).filter((t) => !t.includes('_')));
const sha = (text: string): string => createHash('sha1').update(text).digest('hex');

/**
 * Hybrid retrieval over a small corpus (hundreds of passages): BM25 on folded syllables + e5 cosine, fused by
 * reciprocal rank. Without an embedding model (files missing, or it failed) only BM25 runs. Document vectors are
 * cached by content hash, so editing a passage re-embeds only that passage.
 */
export class HybridIndex {
  private docs: PassageDoc[] = [];
  private bm25 = new Bm25Index([]);
  private readonly vectors = new Map<string, { hash: string; vector: Float32Array }>();
  private readonly terms = new Map<string, Set<string>>();

  constructor(private readonly embedding?: EmbeddingPort) {}

  get size(): number {
    return this.docs.length;
  }

  /** Replace the corpus. */
  set(docs: readonly PassageDoc[]): void {
    this.docs = [...docs];
    this.bm25 = new Bm25Index(
      this.docs.map((d) => ({ key: d.key, text: `${d.title}\n${d.text}` })),
    );
    this.terms.clear();
    for (const d of this.docs) this.terms.set(d.key, unigrams(`${d.title}\n${d.text}`));
    const live = new Set(this.docs.map((d) => d.key));
    for (const key of this.vectors.keys()) if (!live.has(key)) this.vectors.delete(key);
    for (const d of this.docs) {
      if (!d.vector) continue;
      this.vectors.set(d.key, { hash: sha(`${d.title}\n${d.text}`), vector: d.vector });
    }
  }

  /** Embed every passage that has no vector yet. Failures leave the index lexical-only for those passages. */
  async warm(signal?: AbortSignal): Promise<boolean> {
    const embedding = this.embedding;
    if (!embedding?.available()) return false;
    const missing = this.docs.filter((d) => {
      const have = this.vectors.get(d.key);
      return !have || have.hash !== sha(`${d.title}\n${d.text}`);
    });
    try {
      for (const d of missing) {
        const [vector] = await embedding.embed([`${d.title}\n${d.text}`], 'passage', signal);
        if (vector) this.vectors.set(d.key, { hash: sha(`${d.title}\n${d.text}`), vector });
      }
      return true;
    } catch {
      return false;
    }
  }

  vectorOf(key: string): Float32Array | undefined {
    return this.vectors.get(key)?.vector;
  }

  async search(
    question: string,
    options: { allow?: (doc: PassageDoc) => boolean; limit?: number; signal?: AbortSignal } = {},
  ): Promise<Hit[]> {
    const limit = options.limit ?? 5;
    const allowed = new Set(
      this.docs.filter((d) => !options.allow || options.allow(d)).map((d) => d.key),
    );
    if (!allowed.size) return [];
    const lexical = this.bm25.search(question).filter((r) => allowed.has(r.key));
    const cos = new Map<string, number>();
    if (this.embedding?.available()) {
      try {
        const warmed = await this.warm(options.signal);
        if (warmed) {
          const [q] = await this.embedding.embed([question], 'query', options.signal);
          if (q)
            for (const key of allowed) {
              const v = this.vectors.get(key)?.vector;
              if (v) cos.set(key, cosine(q, v));
            }
        }
      } catch {
        cos.clear();
      }
    }
    const vectorRank = [...cos.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key);
    const fused = rrf([lexical.slice(0, 20).map((r) => r.key), vectorRank.slice(0, 20)]);
    const q = unigrams(question);
    const byKey = new Map(this.docs.map((d) => [d.key, d]));
    const hits: Hit[] = [];
    for (const [key, score] of fused) {
      const doc = byKey.get(key);
      if (!doc) continue;
      const d = this.terms.get(key) ?? new Set<string>();
      const overlap = [...q].filter((t) => d.has(t)).length;
      const coverage = q.size ? overlap / q.size : 0;
      const c = cos.get(key);
      hits.push({
        doc,
        score,
        cosine: c,
        coverage,
        relevant:
          (c !== undefined && c >= COSINE_MIN) ||
          (coverage >= COVERAGE_MIN && overlap >= Math.min(2, q.size)),
      });
    }
    return hits
      .sort((a, b) => b.score - a.score || a.doc.key.localeCompare(b.doc.key))
      .slice(0, limit);
  }
}

export const toBytes = (v: Float32Array): Buffer =>
  Buffer.from(v.buffer, v.byteOffset, v.byteLength);
export const fromBytes = (b: Buffer): Float32Array => {
  const copy = Buffer.from(b);
  return new Float32Array(copy.buffer, copy.byteOffset, Math.floor(copy.byteLength / 4));
};
