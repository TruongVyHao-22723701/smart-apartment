import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockedQuestion, detectIntents } from './keyword-guard.baseline';
import { INTENT_LABELS } from '../../src/modules/ai/assistant/intent/labels';
import {
  confusion,
  predictProbs,
  trainSoftmax,
  type LrWeights,
} from '../../src/modules/ai/assistant/intent/lr';
import { OnnxE5Embedding, e5ModelDir } from '../../src/modules/ai/embedding';
// @ts-expect-error plain data modules (.mjs)
import train from '../../../../ml/assistant-intent/train.mjs';
// @ts-expect-error plain data modules (.mjs)
import dev from '../../../../ml/assistant-intent/dev.mjs';
// @ts-expect-error plain data modules (.mjs)
import { main as testMain, skewed } from '../../../../ml/assistant-intent/test.mjs';

// D-173/D-176: the learned intent classifier (e5 + LR). Train on `train` (+ an accent-stripped copy of each sentence),
// choose the L2 strength on `dev`, report on `test` and `skewed` only. `INTENT_OUT=<file>` writes the metrics JSON and
// `INTENT_WEIGHTS_OUT=<file>` the weights module the API ships.
const dir = e5ModelDir();
const strip = (t: string): string =>
  t.replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/\p{M}/gu, '');
type Sets = Record<string, string[]>;
type Pair = [string, string];
const flat = (s: Sets): Pair[] =>
  INTENT_LABELS.flatMap((l) => (s[l] ?? []).map((t): Pair => [l, t]));
const idx = (l: string): number => INTENT_LABELS.indexOf(l as (typeof INTENT_LABELS)[number]);

describe.skipIf(dir === undefined)('assistant intent classifier (e5 + LR)', () => {
  it('trains on train, picks L2 on dev, reports test, skewed and the old keyword rules', async () => {
    const emb = new OnnxE5Embedding();
    const vec = async (pairs: Pair[]) =>
      emb.embed(
        pairs.map(([, t]) => t),
        'query',
      );
    const trainPairs = flat(train as Sets);
    const trainAug: Pair[] = [...trainPairs, ...trainPairs.map(([l, t]): Pair => [l, strip(t)])];
    const devPairs = flat(dev as Sets);
    const testPairs = flat(testMain as Sets);
    const skewPairs = (skewed as Pair[]).map(([l, t]): Pair => [l, t]);
    const [xTrain, xDev, xTest, xSkew] = [
      await vec(trainAug),
      await vec(devPairs),
      await vec(testPairs),
      await vec(skewPairs),
    ];
    const yOf = (pairs: Pair[]) => pairs.map(([l]) => idx(l));
    const predict = (w: LrWeights, x: Float32Array[]) =>
      x.map((v) => predictProbs(w, v).reduce((b, p, i, a) => (p > a[b]! ? i : b), 0));

    let best: { l2: number; w: LrWeights; f1: number } | undefined;
    const grid: Record<string, number> = {};
    for (const l2 of [1e-5, 1e-4, 1e-3, 1e-2]) {
      const w = trainSoftmax(xTrain, yOf(trainAug), INTENT_LABELS, { l2, epochs: 400 });
      const f1 = confusion(INTENT_LABELS, yOf(devPairs), predict(w, xDev)).macro_f1;
      grid[String(l2)] = f1;
      if (!best || f1 > best.f1) best = { l2, w, f1 };
    }
    const { w, l2 } = best!;
    const report = (pairs: Pair[], x: Float32Array[]) =>
      confusion(INTENT_LABELS, yOf(pairs), predict(w, x));
    const test = report(testPairs, xTest);
    const skew = report(skewPairs, xSkew);

    // The old runtime: keyword rules for blocked questions and personal-data tools, else a rule question.
    const oldLabel = (t: string): number => {
      const b = blockedQuestion(t);
      if (b) return idx(b);
      const i = detectIntents(t)[0];
      if (i) return idx(i === 'debt' ? 'my_debt' : i === 'tickets' ? 'my_tickets' : 'my_fees');
      return idx('rule_question');
    };
    const old = (pairs: Pair[]) =>
      confusion(
        INTENT_LABELS,
        yOf(pairs),
        pairs.map(([, t]) => oldLabel(t)),
      );
    const oldTest = old(testPairs);
    const oldSkew = old(skewPairs);

    const out = {
      meta: {
        generated_at: new Date().toISOString(),
        data: 'synthetic',
        model: 'multilingual-e5-small + softmax regression',
        labels: [...INTENT_LABELS],
        train_n: trainAug.length,
        dev_n: devPairs.length,
        test_n: testPairs.length,
        skewed_n: skewPairs.length,
        chosen_l2: l2,
        dev_macro_f1_by_l2: grid,
        warning:
          'Dữ liệu tổng hợp tự soạn: số liệu cho thấy chất lượng tương đối, không phải độ chính xác ngoài thực tế.',
      },
      learned: { test, skewed: skew },
      keyword_rules: { test: oldTest, skewed: oldSkew },
    };
    if (process.env.INTENT_OUT) {
      mkdirSync(dirname(process.env.INTENT_OUT), { recursive: true });
      writeFileSync(process.env.INTENT_OUT, `${JSON.stringify(out, null, 2)}\n`);
    }
    if (process.env.INTENT_WEIGHTS_OUT) {
      const r = (v: number) => Math.round(v * 1e5) / 1e5;
      const body = JSON.stringify({
        classes: w.classes,
        coef: w.coef.map((row) => row.map(r)),
        intercept: w.intercept.map(r),
        ...(w.center ? { center: w.center.map((v) => Math.round(v * 1e6) / 1e6) } : {}),
      });
      writeFileSync(
        process.env.INTENT_WEIGHTS_OUT,
        `// GENERATED by apps/api/test/ai/assistant-intent.test.ts (INTENT_WEIGHTS_OUT): do not edit.\nimport type { LrWeights } from './lr';\n\n// prettier-ignore\nexport const INTENT_WEIGHTS: LrWeights = ${body};\n`,
      );
    }
    console.log(
      JSON.stringify({
        l2,
        grid,
        test: test.accuracy,
        skewed: skew.accuracy,
        oldTest: oldTest.accuracy,
        oldSkew: oldSkew.accuracy,
      }),
    );
    expect(test.accuracy).toBeGreaterThanOrEqual(0.85);
    expect(test.accuracy).toBeGreaterThan(oldTest.accuracy);
  }, 600_000);
});
