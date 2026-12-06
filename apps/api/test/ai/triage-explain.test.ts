import { describe, expect, it } from 'vitest';
import { E5_WEIGHTS } from '../../src/modules/ai/triage/e5-lr-weights';
import { explainCategory } from '../../src/modules/ai/triage/semantic';

describe('F1 explanation of the category guess (weights only, no LLM)', () => {
  it('names the words that push the text towards the class, a bigram in place of its words', () => {
    const r = explainCategory(
      E5_WEIGHTS,
      'Nhà mình mất nước từ sáng, vòi không ra giọt nào.',
      'water',
    );
    expect(r[0]).toBe('mất nước');
    expect(r).not.toContain('mất');
    expect(
      explainCategory(E5_WEIGHTS, 'mat nuoc roi, khong co nuoc dung ca nha', 'water'),
    ).toContain('mat nuoc');
    expect(
      explainCategory(E5_WEIGHTS, 'Thang máy kêu to và rung khi lên tầng 5.', 'elevator')[0],
    ).toBe('thang máy');
  });
  it('skips filler words, caps the list and knows nothing about unknown classes', () => {
    const r = explainCategory(E5_WEIGHTS, 'tran nha tam ri nuoc, chac nha tren vo ong', 'water');
    expect(r.length).toBeLessThanOrEqual(3);
    expect(r).not.toContain('nha');
    expect(explainCategory(E5_WEIGHTS, 'mất nước', 'nope')).toEqual([]);
  });
});
