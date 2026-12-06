import { describe, expect, it } from 'vitest';
import { BASE_TEST, BASE_TRAIN } from '../../src/modules/ai/assistant/intent/base-set';
// @ts-expect-error plain data modules (.mjs)
import train from '../../../../ml/assistant-intent/train.mjs';
// @ts-expect-error plain data modules (.mjs)
import { main as test } from '../../../../ml/assistant-intent/test.mjs';

// D-177 C: the API retrains from a generated copy of the synthetic sentences (the release image has no ml/).
// Regenerate with `node ml/assistant-intent/export-base-set.mjs` when this fails.
describe('assistant intent base set', () => {
  it('is the same as ml/assistant-intent/{train,test}.mjs', () => {
    expect(BASE_TRAIN).toEqual(train);
    expect(BASE_TEST).toEqual(test);
  });
});
