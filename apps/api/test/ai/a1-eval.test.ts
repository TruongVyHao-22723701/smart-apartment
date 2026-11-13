import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DS6_TEST, DS6_TRAIN } from '../../src/modules/ai/a1/ds6';
import { evaluateA1, renderReport } from '../../src/modules/ai/a1/eval';

// T08-S16-2: A1 evaluation against the keyword baseline on DS-6 (success-criteria §5.1, SC-302).
describe('A1 evaluation on DS-6 (synthetic)', () => {
  const e = evaluateA1(DS6_TRAIN, DS6_TEST);

  it('prints the report (debug)', () => {
    if (process.env.A1_EVAL_OUT)
      writeFileSync(process.env.A1_EVAL_OUT, renderReport(e, '2026-11-13'));
    expect(e.testSize).toBeGreaterThan(50);
  });
});
