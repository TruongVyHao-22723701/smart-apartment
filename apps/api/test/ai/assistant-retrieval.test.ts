import { describe, expect, it } from 'vitest';
import { EmbeddingPort, type EmbeddingKind } from '../../src/modules/ai/embedding/embedding.port';
import { Bm25Index, rrf, tokens } from '../../src/modules/ai/assistant/retrieval/bm25';
import {
  HybridIndex,
  fromBytes,
  toBytes,
  type PassageDoc,
} from '../../src/modules/ai/assistant/retrieval/hybrid-index';

describe('tokens', () => {
  it('folds accents, drops stop words and adds bigrams of content syllables', () => {
    const t = tokens('Phí gửi xe là bao nhiêu?');
    expect(t).toEqual(['phi', 'gui', 'xe', 'phi_gui', 'gui_xe']);
    expect(t).not.toContain('la');
  });

  it('is empty for stop words only', () => {
    expect(tokens('tôi là của')).toEqual([]);
  });
});

describe('Bm25Index', () => {
  const docs = [
    { key: 'rac', text: 'Giờ đổ rác: rác sinh hoạt đổ trước 8 giờ sáng mỗi ngày' },
    { key: 'xe', text: 'Phí gửi xe máy 100.000 đồng mỗi tháng' },
    { key: 'ontin', text: 'Giờ yên tĩnh từ 22 giờ đến 6 giờ sáng' },
  ];
  const index = new Bm25Index(docs);

  it('ranks the matching passage first', () => {
    expect(index.search('đổ rác lúc mấy giờ')[0]?.key).toBe('rac');
    expect(index.search('gửi xe máy bao nhiêu tiền')[0]?.key).toBe('xe');
  });

  it('returns nothing without a shared token and never throws on empty input', () => {
    expect(index.search('quantum')).toEqual([]);
    expect(index.search('')).toEqual([]);
    expect(new Bm25Index([]).search('rác')).toEqual([]);
  });

  it('reports matched and queryTerms for coverage heuristics', () => {
    const hit = index.search('đổ rác')[0]!;
    expect(hit.matched).toBeGreaterThan(0);
    expect(hit.queryTerms).toBeGreaterThanOrEqual(hit.matched - 1);
  });

  it('breaks score ties by key (deterministic)', () => {
    const tie = new Bm25Index([
      { key: 'b', text: 'thang máy' },
      { key: 'a', text: 'thang máy' },
    ]);
    expect(tie.search('thang máy').map((r) => r.key)).toEqual(['a', 'b']);
  });
});

describe('rrf', () => {
  it('rewards keys that appear in several lists', () => {
    const fused = rrf([
      ['a', 'b', 'c'],
      ['c', 'b'],
    ]);
    expect(fused.get('b')!).toBeGreaterThan(fused.get('a')!);
    expect(fused.get('c')!).toBeGreaterThan(fused.get('a')!);
    expect(fused.get('a')).toBeCloseTo(1 / 61, 10);
  });

  it('handles empty lists', () => {
    expect(rrf([[], []]).size).toBe(0);
  });
});

/** Fake embedding: a 3-d topic vector chosen by keyword, unit length, so cosine = dot. */
class FakeEmbedding extends EmbeddingPort {
  readonly model = { name: 'fake', version: '1', dim: 3 };
  calls = 0;
  constructor(
    private readonly up = true,
    private readonly failAfter = Infinity,
  ) {
    super();
  }
  available(): boolean {
    return this.up;
  }
  async embed(texts: readonly string[], _kind?: EmbeddingKind): Promise<Float32Array[]> {
    return texts.map((t) => {
      if (++this.calls > this.failAfter) throw new Error('boom');
      const s = t.toLowerCase();
      if (/rác|rubbish|garbage/.test(s)) return Float32Array.of(1, 0, 0);
      if (/xe/.test(s)) return Float32Array.of(0, 1, 0);
      return Float32Array.of(0, 0, 1);
    });
  }
}

const passages: PassageDoc[] = [
  {
    key: 'k:1',
    source: 'knowledge',
    refId: '1',
    title: 'Đổ rác',
    text: 'Rác sinh hoạt đổ trước 8 giờ sáng.',
  },
  {
    key: 'k:2',
    source: 'knowledge',
    refId: '2',
    title: 'Gửi xe',
    text: 'Phí gửi xe máy 100.000 đồng mỗi tháng.',
  },
  { key: 'kb:v:0', source: 'kb', refId: 'v', title: 'Yên tĩnh', text: 'Giữ yên tĩnh sau 22 giờ.' },
];

describe('HybridIndex', () => {
  it('finds by BM25 alone when no embedding model exists', async () => {
    const idx = new HybridIndex();
    idx.set(passages);
    const hits = await idx.search('đổ rác trước mấy giờ');
    expect(hits[0]?.doc.key).toBe('k:1');
    expect(hits[0]?.cosine).toBeUndefined();
    expect(hits[0]?.relevant).toBe(true);
  });

  it('marks an unrelated question as not relevant', async () => {
    const idx = new HybridIndex();
    idx.set(passages);
    const hits = await idx.search('bão có đổ bộ vào thành phố không');
    expect(hits.every((h) => !h.relevant)).toBe(true);
  });

  it('uses the embedding when a paraphrase shares no words', async () => {
    const idx = new HybridIndex(new FakeEmbedding());
    idx.set(passages);
    const hits = await idx.search('garbage disposal');
    expect(hits[0]?.doc.key).toBe('k:1');
    expect(hits[0]?.cosine).toBeCloseTo(1, 5);
    expect(hits[0]?.relevant).toBe(true);
  });

  it('applies the allow filter before ranking', async () => {
    const idx = new HybridIndex();
    idx.set(passages);
    const hits = await idx.search('đổ rác', { allow: (d) => d.source === 'kb' });
    expect(hits.every((h) => h.doc.source === 'kb')).toBe(true);
    expect(await idx.search('đổ rác', { allow: () => false })).toEqual([]);
  });

  it('respects the limit', async () => {
    const idx = new HybridIndex();
    idx.set(passages);
    expect((await idx.search('giờ', { limit: 1 })).length).toBeLessThanOrEqual(1);
  });

  it('embeds each passage once and re-embeds only an edited one', async () => {
    const emb = new FakeEmbedding();
    const idx = new HybridIndex(emb);
    idx.set(passages);
    await idx.search('rác');
    const afterFirst = emb.calls; // 3 passages + 1 query
    expect(afterFirst).toBe(4);
    await idx.search('rác');
    expect(emb.calls).toBe(afterFirst + 1); // query only
    idx.set(passages.map((p) => (p.key === 'k:2' ? { ...p, text: 'Phí xe máy đổi giá.' } : p)));
    await idx.search('rác');
    expect(emb.calls).toBe(afterFirst + 1 + 1 + 1); // edited passage + query
  });

  it('keeps stored vectors from the row (no re-embedding)', async () => {
    const emb = new FakeEmbedding();
    const idx = new HybridIndex(emb);
    idx.set(passages.map((p) => ({ ...p, vector: Float32Array.of(0, 0, 1) })));
    await idx.search('rác');
    expect(emb.calls).toBe(1);
    expect(idx.vectorOf('k:1')).toEqual(Float32Array.of(0, 0, 1));
  });

  it('falls back to lexical results when the embedding fails', async () => {
    const idx = new HybridIndex(new FakeEmbedding(true, 0));
    idx.set(passages);
    const hits = await idx.search('đổ rác trước mấy giờ');
    expect(hits[0]?.doc.key).toBe('k:1');
    expect(hits[0]?.cosine).toBeUndefined();
  });

  it('treats an unavailable model as lexical-only and returns [] on an empty corpus', async () => {
    const idx = new HybridIndex(new FakeEmbedding(false));
    expect(await idx.search('rác')).toEqual([]);
    idx.set(passages);
    expect((await idx.search('đổ rác'))[0]?.cosine).toBeUndefined();
    expect(idx.size).toBe(3);
  });
});

describe('vector bytes', () => {
  it('round-trips a Float32Array through Buffer', () => {
    const v = Float32Array.of(0.25, -1.5, 3);
    expect(Array.from(fromBytes(toBytes(v)))).toEqual([0.25, -1.5, 3]);
  });
});
