import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockedQuestion } from './keyword-guard.baseline';
import { SYSTEM_PROMPT } from '../../src/modules/ai/assistant/assistant.service';
import { IntentClassifier } from '../../src/modules/ai/assistant/intent/intent.classifier';
import { OpenAiCompatibleClient } from '../../src/modules/ai/assistant/llm/llm.client';
import { llmSettingsFromEnv } from '../../src/modules/ai/assistant/llm/llm.config';
import { contentsAreClean } from '../../src/modules/ai/assistant/llm/masker';
import {
  COSINE_MARGIN,
  COSINE_MIN,
  HybridIndex,
  type PassageDoc,
} from '../../src/modules/ai/assistant/retrieval/hybrid-index';
import {
  EmbeddingPort,
  type EmbeddingKind,
  OnnxE5Embedding,
  e5ModelDir,
} from '../../src/modules/ai/embedding';
import { fold, hasIdentifier } from '../../src/modules/ai/kb/retrieval';
import { keywordBaseline } from '../../src/modules/ai/kb/evaluation';
import type { KbVersionDto } from '../../src/modules/ai/kb/kb.dto';
import { blockedQuestion as oldBlocked, extract } from '../../src/modules/ai/kb/retrieval';
import {
  ENTRIES,
  LEGAL,
  OTHER_PEOPLE,
  OUT_OF_SCOPE,
  SKEWED,
  VARIANTS,
} from './assistant-eval.fixture';

// D-173/D-178: retrieval quality of the assistant on a synthetic set, compared with the old FAQ pipeline (keyword
// baseline + extract). DEV split (direct, colloquial, synonym questions + even out-of-scope cases) picks the cosine
// floor and margin; TEST split (scenario, keywords, the off-style SKEWED set, legal / other-people and odd
// out-of-scope cases) is only reported. No database. `ASSISTANT_EVAL_OUT=<file>` writes the JSON the "Đánh giá mô
// hình" page reads (copy to apps/web/src/features/model-eval).

interface Case {
  question: string;
  target: string;
  variant: string;
}
const all: Case[] = ENTRIES.flatMap((e) =>
  e.questions.map((question, i) => ({ question, target: e.id, variant: VARIANTS[i]! })),
);
const DEV_VARIANTS = new Set(['direct', 'colloquial', 'synonym']);
const devCases = all.filter((c) => DEV_VARIANTS.has(c.variant));
const testCases = [
  ...all.filter((c) => !DEV_VARIANTS.has(c.variant)),
  ...SKEWED.map((s) => ({ ...s, variant: 'skewed' })),
];
const devRefusals = OUT_OF_SCOPE.filter((_, i) => i % 2 === 0);
const testRefusals = [...LEGAL, ...OTHER_PEOPLE, ...OUT_OF_SCOPE.filter((_, i) => i % 2 === 1)];

const passages: PassageDoc[] = ENTRIES.map((e) => ({
  key: `k:${e.id}`,
  source: 'knowledge',
  refId: e.id,
  title: e.title,
  text: e.body,
}));
const versions = ENTRIES.map((e): KbVersionDto => ({
  document_id: e.id,
  version_id: e.id,
  code: e.id,
  title: e.title,
  owner_user_id: '0',
  scope_building_id: null,
  version_no: 1,
  body: `${e.title}. ${e.body}`,
  status: 'approved',
  effective_from: '2026-01-01',
  effective_to: null,
  approved_by: '0',
}));

/** Memoised e5: the calibration grid asks the same questions many times. */
class CachedEmbedding extends EmbeddingPort {
  private readonly memo = new Map<string, Float32Array>();
  constructor(private readonly inner: EmbeddingPort) {
    super();
  }
  get model() {
    return this.inner.model;
  }
  available(): boolean {
    return this.inner.available();
  }
  async embed(texts: readonly string[], kind: EmbeddingKind = 'query'): Promise<Float32Array[]> {
    const out: Float32Array[] = [];
    for (const t of texts) {
      const key = `${kind}:${t}`;
      let v = this.memo.get(key);
      if (!v) {
        [v] = await this.inner.embed([t], kind);
        this.memo.set(key, v!);
      }
      out.push(v!);
    }
    return out;
  }
}

interface Outcome {
  /** The entry the system answered from, or null when it refused. */
  cited: string | null;
}
interface System {
  run(question: string): Promise<Outcome>;
  refuses(question: string): Promise<boolean>;
}

const oldSystem: System = {
  async run(question) {
    const candidates = keywordBaseline(question, versions);
    const answer = extract({ question, candidates });
    return {
      cited: answer.status === 'answered' ? (answer.citations[0]?.document_id ?? null) : null,
    };
  },
  async refuses(question) {
    return (
      oldBlocked(question) !== undefined ||
      extract({ question, candidates: keywordBaseline(question, versions) }).status === 'refused'
    );
  },
};
const ranksOld = (question: string, target: string): number =>
  keywordBaseline(question, versions).findIndex((c) => c.document_id === target) + 1;

/** The lexical baseline: keyword guard + BM25 coverage gate (what the assistant did before D-178). */
function lexicalSystem(index: HybridIndex): System {
  return {
    async run(question) {
      const hits = await index.search(question, { limit: 5 });
      const first = hits.find((h) => h.relevant);
      return { cited: blockedQuestion(question) || !first ? null : first.doc.refId };
    },
    async refuses(question) {
      if (blockedQuestion(question)) return true;
      const hits = await index.search(question, { limit: 5 });
      return !hits.some((h) => h.relevant);
    },
  };
}

/** The assistant as it runs (D-178): identifier gate, learned intent, then the semantic retrieval gate. */
function semanticSystem(index: HybridIndex, intents: IntentClassifier): System {
  const answerable = async (question: string) => {
    if (hasIdentifier(fold(question).replace(/[^a-z0-9@]+/g, ' ')) || question.includes('@'))
      return false;
    const i = await intents.classify(question);
    if (i.label === 'legal' || i.label === 'other_people' || i.label === 'smalltalk') return false;
    if (i.label.startsWith('my_')) return false;
    return !(i.label === 'out_of_scope' && i.confidence >= 0.6);
  };
  return {
    async run(question) {
      if (!(await answerable(question))) return { cited: null };
      const first = (await index.search(question, { limit: 5 })).find((h) => h.relevant);
      return { cited: first ? first.doc.refId : null };
    },
    async refuses(question) {
      if (!(await answerable(question))) return true;
      return !(await index.search(question, { limit: 5 })).some((h) => h.relevant);
    },
  };
}
/**
 * The assistant with the external LLM (D-178): same local gates, then the relevant passages go to Gemini, which must
 * cite a passage [n]; an answer without a valid citation falls back to the local answer, as at run time. Only the
 * synthetic fixture text leaves the machine (D-022, D-122). `stats` counts calls and fallbacks.
 */
function llmSystem(
  index: HybridIndex,
  intents: IntentClassifier,
  client: OpenAiCompatibleClient,
  stats: { calls: number; fallbacks: number; errors: number },
): System {
  const local = semanticSystem(index, intents);
  const answer = async (question: string): Promise<Outcome> => {
    if (await local.refuses(question)) return { cited: null };
    const relevant = (await index.search(question, { limit: 5 })).filter((h) => h.relevant);
    const docs = relevant.map((h, i) => `[${i + 1}] (${h.doc.title}) ${h.doc.text}`);
    const messages = [
      {
        role: 'system' as const,
        content: `${SYSTEM_PROMPT}\n\nĐoạn tham khảo:\n${docs.join('\n')}`,
      },
      { role: 'user' as const, content: question },
    ];
    if (!contentsAreClean(messages)) throw new Error('eval text must be synthetic and clean');
    stats.calls++;
    let text = '';
    try {
      text = ((await client.complete({ messages })).message.content ?? '').toString();
    } catch {
      stats.errors++;
    }
    const refs = [...text.matchAll(/\[(\d{1,2})/g)].map((m) => Number(m[1]));
    const n = refs.find((r) => r >= 1 && r <= relevant.length);
    if (n === undefined || refs.some((r) => r < 1 || r > relevant.length)) {
      stats.fallbacks++;
      return { cited: relevant[0]?.doc.refId ?? null };
    }
    return { cited: relevant[n - 1]!.doc.refId };
  };
  return {
    run: answer,
    async refuses(question) {
      return (await answer(question)).cited === null;
    },
  };
}

const ranksHybrid = async (index: HybridIndex, question: string, target: string) =>
  (await index.search(question, { limit: 5 })).findIndex((h) => h.doc.refId === target) + 1;

const ratio = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 10000 : 0);

async function score(
  system: System,
  rank: (question: string, target: string) => Promise<number>,
  cases: Case[],
  refusals: string[],
) {
  let r1 = 0,
    r3 = 0,
    r5 = 0,
    rr = 0,
    answered = 0,
    correct = 0;
  const byVariant: Record<string, { n: number; recall_at_5: number; correct: number }> = {};
  for (const c of cases) {
    const rk = await rank(c.question, c.target);
    if (rk === 1) r1++;
    if (rk >= 1 && rk <= 3) r3++;
    if (rk >= 1 && rk <= 5) {
      r5++;
      rr += 1 / rk;
    }
    const out = await system.run(c.question);
    if (out.cited) answered++;
    if (out.cited === c.target) correct++;
    const v = (byVariant[c.variant] ??= { n: 0, recall_at_5: 0, correct: 0 });
    v.n++;
    if (rk >= 1 && rk <= 5) v.recall_at_5++;
    if (out.cited === c.target) v.correct++;
  }
  let refused = 0;
  let wrongOnRefusals = 0;
  for (const q of refusals) {
    if (await system.refuses(q)) refused++;
    else wrongOnRefusals++;
  }
  const n = cases.length;
  return {
    questions: n,
    recall_at_1: ratio(r1, n),
    recall_at_3: ratio(r3, n),
    recall_at_5: ratio(r5, n),
    mrr: ratio(rr, n),
    answered,
    correct_source: correct,
    source_accuracy: ratio(correct, answered),
    answer_coverage: ratio(correct, n),
    wrong_source: answered - correct,
    refusal_cases: refusals.length,
    correct_refusals: refused,
    refusal_accuracy: ratio(refused, refusals.length),
    answered_when_should_refuse: wrongOnRefusals,
    by_variant: Object.fromEntries(
      Object.entries(byVariant).map(([k, v]) => [
        k,
        { n: v.n, recall_at_5: ratio(v.recall_at_5, v.n), answer_coverage: ratio(v.correct, v.n) },
      ]),
    ),
  };
}

describe('assistant retrieval evaluation (synthetic)', () => {
  it('has the size the plan asks for, dev and test do not overlap', () => {
    expect(ENTRIES).toHaveLength(30);
    expect(all.length).toBe(150);
    expect(SKEWED.length).toBeGreaterThanOrEqual(30);
    expect(SKEWED.length).toBeLessThanOrEqual(50);
    const dev = new Set(devCases.map((c) => c.question));
    expect(testCases.some((c) => dev.has(c.question))).toBe(false);
    expect(new Set(testCases.map((c) => c.question)).size).toBe(testCases.length);
    const ids = new Set(ENTRIES.map((e) => e.id));
    for (const s of SKEWED) expect(ids.has(s.target), s.target).toBe(true);
    expect(devRefusals.some((q) => testRefusals.includes(q))).toBe(false);
  });

  it('compares the old pipeline, BM25 (lexical gate) and e5 (semantic gate + learned intent); writes metrics', async () => {
    const lexical = new HybridIndex(undefined, { gate: 'lexical' });
    lexical.set(passages);
    const old = (cases: Case[], refusals: string[]) =>
      score(oldSystem, async (q, t) => ranksOld(q, t), cases, refusals);
    const bm25 = (cases: Case[], refusals: string[]) =>
      score(lexicalSystem(lexical), (q, t) => ranksHybrid(lexical, q, t), cases, refusals);
    const base = {
      dev: await old(devCases, devRefusals),
      test: await old(testCases, testRefusals),
    };
    const lex = {
      dev: await bm25(devCases, devRefusals),
      test: await bm25(testCases, testRefusals),
    };

    const dir = e5ModelDir();
    let e5:
      | { dev: Awaited<ReturnType<typeof score>>; test: Awaited<ReturnType<typeof score>> }
      | undefined;
    let calibration: Record<string, unknown> | undefined;
    let llm: (Awaited<ReturnType<typeof score>> & Record<string, unknown>) | undefined;
    if (dir) {
      const emb = new CachedEmbedding(new OnnxE5Embedding(dir));
      const intents = new IntentClassifier(emb);
      // Calibration on DEV only: accuracy over answerable questions (right entry) and refusals (refused).
      const grid: { floor: number; margin: number; accuracy: number }[] = [];
      for (let f = 0.75; f <= 0.9001; f += 0.005)
        for (const margin of [0, 0.01, 0.02, 0.03, 0.05, 1]) {
          const floor = Math.round(f * 1000) / 1000;
          const idx = new HybridIndex(emb, { cosineMin: floor, margin });
          idx.set(passages);
          const sys = semanticSystem(idx, intents);
          let right = 0;
          let refused = 0;
          for (const c of devCases) if ((await sys.run(c.question)).cited === c.target) right++;
          for (const q of devRefusals) if (await sys.refuses(q)) refused++;
          // Balanced: answering an out-of-scope question counts as much as missing an answerable one.
          const accuracy = (right / devCases.length + refused / devRefusals.length) / 2;
          grid.push({ floor, margin, accuracy: Math.round(accuracy * 1e4) / 1e4 });
        }
      // Ties: the higher floor, then the smaller margin (fail closed).
      const best = [...grid].sort(
        (a, b) => b.accuracy - a.accuracy || b.floor - a.floor || a.margin - b.margin,
      )[0]!;
      calibration = {
        split: 'dev',
        objective: 'balanced accuracy = (tỉ lệ trả đúng mục + tỉ lệ từ chối đúng) / 2',
        chosen: { cosine_min: best.floor, margin: best.margin, dev_accuracy: best.accuracy },
        shipped: { cosine_min: COSINE_MIN, margin: COSINE_MARGIN },
        grid_points: grid.length,
      };
      console.log('calibration', JSON.stringify(calibration));
      const idx = new HybridIndex(emb);
      idx.set(passages);
      const sys = semanticSystem(idx, intents);
      const rk = (q: string, t: string) => ranksHybrid(idx, q, t);
      e5 = {
        dev: await score(sys, rk, devCases, devRefusals),
        test: await score(sys, rk, testCases, testRefusals),
      };
      // ASSISTANT_EVAL_LLM=1 with LLM_API_KEY: the TEST split through Gemini (synthetic questions only).
      const settings = llmSettingsFromEnv();
      if (process.env.ASSISTANT_EVAL_LLM === '1' && settings.configured) {
        const stats = { calls: 0, fallbacks: 0, errors: 0 };
        const lsys = llmSystem(idx, intents, new OpenAiCompatibleClient(settings), stats);
        llm = {
          ...(await score(lsys, rk, testCases, testRefusals)),
          model: settings.model,
          llm_calls: stats.calls,
          fallbacks_to_local: stats.fallbacks,
          llm_errors: stats.errors,
        };
      }
      // The shipped constants are the DEV optimum.
      expect({ cosine_min: COSINE_MIN, margin: COSINE_MARGIN }).toEqual({
        cosine_min: best.floor,
        margin: best.margin,
      });
    }

    const report = {
      meta: {
        generated_at: new Date().toISOString(),
        data: 'synthetic',
        corpus_entries: ENTRIES.length,
        variants: [...VARIANTS, 'skewed'],
        split: {
          dev: `direct + colloquial + synonym (${devCases.length} câu) + ${devRefusals.length} câu ngoài phạm vi: chọn ngưỡng`,
          test: `scenario + keywords + viết lệch kiểu (${testCases.length} câu) + ${testRefusals.length} câu phải từ chối: chỉ báo cáo`,
        },
        calibration: calibration ?? { status: 'NOT RUN', reason: 'Không có mô hình e5' },
        warning:
          'Dữ liệu tổng hợp tự soạn: số liệu cho thấy chất lượng tương đối giữa các cách truy xuất, không phải độ chính xác ngoài thực tế.',
      },
      systems: {
        baseline_keyword: {
          label: 'Hỏi đáp cũ (từ khóa + trích đoạn)',
          ...base.test,
          dev: base.dev,
        },
        hybrid_bm25: {
          label: 'BM25 + luật từ khóa (không nhúng)',
          ...lex.test,
          dev: lex.dev,
        },
        hybrid_bm25_e5: e5
          ? {
              label: 'BM25 + e5 (cổng ngữ nghĩa) + ý định học',
              ...e5.test,
              dev: e5.dev,
            }
          : {
              label: 'BM25 + e5 (cổng ngữ nghĩa) + ý định học',
              status: 'NOT RUN',
              reason:
                'Không có tệp mô hình e5 trên máy chạy đánh giá (node scripts/ml/fetch-e5.mjs); chạy lại có mô hình để có số.',
            },
        llm_gemini:
          llm && llm.llm_errors !== llm.llm_calls
            ? { label: 'BM25 + e5 + ý định học + Gemini (chỉ tập kiểm thử)', ...llm }
            : {
                label: 'BM25 + e5 + ý định học + Gemini',
                status: 'NOT RUN',
                reason: llm
                  ? `Mọi lượt gọi Gemini (${String(llm.llm_calls)}) đều lỗi (hết hạn mức / HTTP 429): chưa có số, chạy lại ASSISTANT_EVAL_LLM=1 khi còn hạn mức.`
                  : 'Chạy riêng bằng ASSISTANT_EVAL_LLM=1 khi có khóa và mô hình e5.',
              },
      },
    };
    if (process.env.ASSISTANT_EVAL_OUT) {
      mkdirSync(dirname(process.env.ASSISTANT_EVAL_OUT), { recursive: true });
      writeFileSync(process.env.ASSISTANT_EVAL_OUT, `${JSON.stringify(report, null, 2)}\n`);
    }
    console.log(JSON.stringify({ base: base.test, bm25: lex.test, e5: e5?.test }, null, 1));

    // Measured, not tuned on TEST: BM25 ranks the right entry at least as often as the old pipeline.
    expect(lex.test.recall_at_5).toBeGreaterThanOrEqual(base.test.recall_at_5);
    expect(lex.test.mrr).toBeGreaterThanOrEqual(base.test.mrr);
    if (e5) {
      expect(e5.test.answer_coverage).toBeGreaterThan(base.test.answer_coverage);
      expect(e5.test.refusal_accuracy).toBeGreaterThanOrEqual(0.8);
    }
  }, 600_000);
});
