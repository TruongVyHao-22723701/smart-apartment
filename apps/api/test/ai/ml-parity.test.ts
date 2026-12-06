import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { E5_WEIGHTS } from '../../src/modules/ai/triage/e5-lr-weights';
import {
  categoryProbabilities,
  duplicateScore,
  pairFeatures,
} from '../../src/modules/ai/triage/semantic';
import { tfidfRow } from '../../src/modules/ai/triage/tfidf';

// The Node port must give what `ml/train.py` computed from the same exported weights (ml/out/golden.json: TF-IDF mirror,
// category mix, pair features and duplicate logit). e5 vectors are part of the golden file, so no model files are needed.
interface Golden {
  category: Array<{ text: string; e5: number[]; probs: number[] }>;
  pairs: Array<{
    a: string;
    b: string;
    ea: number[];
    eb: number[];
    gap_h: number;
    features: number[];
    logit: number;
    duplicate: boolean;
  }>;
  threshold: number;
}
const golden = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../ml/out/golden.json'), 'utf8'),
) as Golden;

const side = (text: string, e5: number[]) => {
  const vector = Float32Array.from(e5);
  return {
    text,
    vector,
    probs: categoryProbabilities(E5_WEIGHTS, vector, text),
    tfidf: tfidfRow(E5_WEIGHTS.category.tfidf, text),
  };
};

describe('Python ↔ Node parity of the I1 models', () => {
  it('category probabilities (TF-IDF head + e5 head) match', () => {
    expect(golden.category.length).toBeGreaterThan(0);
    for (const c of golden.category) {
      const p = categoryProbabilities(E5_WEIGHTS, Float32Array.from(c.e5), c.text);
      p.forEach((v, i) => expect(Math.abs(v - c.probs[i]!)).toBeLessThan(2e-4));
    }
  });

  it('pair features, logit and decision match', () => {
    expect(golden.pairs.length).toBeGreaterThan(0);
    expect(golden.threshold).toBe(E5_WEIGHTS.duplicate.threshold);
    for (const p of golden.pairs) {
      const f = pairFeatures(E5_WEIGHTS.duplicate, side(p.a, p.ea), side(p.b, p.eb), p.gap_h);
      f.forEach((v, i) =>
        expect(Math.abs(v - p.features[i]!), E5_WEIGHTS.duplicate.features[i]).toBeLessThan(2e-4),
      );
      const s = duplicateScore(E5_WEIGHTS.duplicate, f);
      expect(Math.abs(s.logit - p.logit)).toBeLessThan(2e-3);
      expect(s.duplicate).toBe(p.duplicate);
    }
  });
});
