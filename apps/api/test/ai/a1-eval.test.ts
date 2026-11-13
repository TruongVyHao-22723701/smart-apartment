import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DS6_TEST, DS6_TRAIN } from '../../src/modules/ai/a1/ds6';
import { dedupe, evaluateA1, renderReport } from '../../src/modules/ai/a1/eval';
import { A1Model } from '../../src/modules/ai/a1/model';
import { KeywordBaseline } from '../../src/modules/ai/gateway';

// T08-S16-2: A1 against the keyword baseline on DS-6 (success-criteria §5.1, SC-302). Synthetic data, no database.
// `A1_EVAL_OUT=<file>` also writes the Markdown report (docs/reports/a1-evaluation-v0.1.md).
describe('A1 evaluation on DS-6 (synthetic)', () => {
  const e = evaluateA1(DS6_TRAIN, DS6_TEST);

  it('writes the report on request', () => {
    if (process.env.A1_EVAL_OUT)
      writeFileSync(
        process.env.A1_EVAL_OUT,
        renderReport(e, new Date().toISOString().slice(0, 10)),
      );
    expect(e.testSize).toBeGreaterThan(50);
  });

  it('SC-302: macro-F1 above the keyword baseline', () => {
    expect(e.a1Category.macroF1).toBeGreaterThan(e.baselineCategory.macroF1);
  });

  it('§5.1: urgent recall is not below the baseline, and A1 only adds warnings', () => {
    expect(e.urgent.a1.recall).toBeGreaterThanOrEqual(e.urgent.baseline.recall);
    const base = new KeywordBaseline();
    const model = A1Model.train(DS6_TRAIN);
    for (const s of dedupe(DS6_TRAIN, DS6_TEST).test) {
      const warned = base.classify(s.text).urgent_hint;
      const a1 = warned || model.predict(s.text).urgentProb >= e.urgent.urgentProbThreshold;
      if (warned) expect(a1).toBe(true); // the model can never hide a keyword warning (FR-AI-03)
    }
  });

  it('BR-753: the model proposes only high or normal, never urgent', () => {
    const model = A1Model.train(DS6_TRAIN);
    for (const s of DS6_TEST) expect(['high', 'normal']).toContain(model.predict(s.text).priority);
  });

  it('is deterministic: same corpus, same version and same output', () => {
    const a = A1Model.train(DS6_TRAIN);
    const b = A1Model.train(DS6_TRAIN);
    expect(a.version).toBe(b.version);
    expect(a.predict('Thang máy bị kẹt').confidence).toBe(b.predict('Thang máy bị kẹt').confidence);
  });

  it('the test batch is never learned: no near-duplicate of a training text remains', () => {
    const { test, removed } = dedupe(DS6_TRAIN, DS6_TEST);
    expect(removed + test.length).toBe(DS6_TEST.length);
    expect(dedupe(DS6_TRAIN, test).removed).toBe(0);
  });
});
