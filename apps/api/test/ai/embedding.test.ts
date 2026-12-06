import { describe, expect, it } from 'vitest';
import { OnnxE5Embedding, cosine, e5ModelDir } from '../../src/modules/ai/embedding';

// P1-2: the in-process e5 embedding. Runs only where the model files were fetched (`node scripts/ml/fetch-e5.mjs`);
// the parity values come from `ml/embed.py` (onnxruntime + tokenizers in Python) on the same files.
const dir = e5ModelDir();

describe('embedding port without model files', () => {
  it('reports unavailable and refuses to embed', async () => {
    const none = new OnnxE5Embedding(null);
    expect(none.available()).toBe(false);
    await expect(none.embed(['mất điện'])).rejects.toThrow('embedding_model_missing');
  });
});

describe.skipIf(dir === undefined)('e5-small embedding (ONNX, local)', { timeout: 60_000 }, () => {
  const e5 = new OnnxE5Embedding(dir);

  it('returns unit vectors of 384 dimensions, same order as the input', async () => {
    const [a, b] = await e5.embed(['Thang máy bị kẹt giữa tầng 5', 'Hàng xóm hát karaoke ồn quá']);
    expect(a!.length).toBe(384);
    expect(Math.abs(cosine(a!, a!) - 1)).toBeLessThan(1e-4);
    expect(cosine(a!, b!)).toBeLessThan(0.99);
  });

  it('matches the Python pipeline used for training (cosine within 0.01)', async () => {
    const [a, b, c] = await e5.embed([
      'Thang máy bị kẹt giữa tầng 5',
      'thang may ket tang 5 roi',
      'Hàng xóm hát karaoke ồn quá',
    ]);
    expect(cosine(a!, b!)).toBeCloseTo(0.87, 2);
    expect(cosine(a!, c!)).toBeCloseTo(0.854, 2);
    expect(cosine(b!, c!)).toBeCloseTo(0.814, 2);
  });

  it('pads a batch without changing a vector', async () => {
    const [alone] = await e5.embed(['mất điện']);
    const [batched] = await e5.embed([
      'mất điện',
      'Nước rò rỉ từ trần nhà vệ sinh xuống căn hộ tầng dưới',
    ]);
    expect(cosine(alone!, batched!)).toBeGreaterThan(0.9999);
  });
});
