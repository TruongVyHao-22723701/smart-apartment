import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockedQuestion } from '../../src/modules/ai/assistant/guard';
import {
  HybridIndex,
  type PassageDoc,
} from '../../src/modules/ai/assistant/retrieval/hybrid-index';
import { OnnxE5Embedding, e5ModelDir } from '../../src/modules/ai/embedding';
import { keywordBaseline } from '../../src/modules/ai/kb/evaluation';
import type { KbVersionDto } from '../../src/modules/ai/kb/kb.dto';
import { blockedQuestion as oldBlocked, extract } from '../../src/modules/ai/kb/retrieval';
import { ENTRIES, LEGAL, OTHER_PEOPLE, OUT_OF_SCOPE, VARIANTS } from './assistant-eval.fixture';

// D-173: retrieval quality of the assistant on a synthetic set (30 entries x 5 paraphrases + 24 refusal cases), compared
// with the old FAQ pipeline (keyword baseline + extract). No database, no key: the external LLM row is NOT RUN here.
// `ASSISTANT_EVAL_OUT=<file>` writes the JSON the "Đánh giá mô hình" page reads (copy to apps/web/src/features/model-eval).

interface Case {
  question: string;
  target: string;
  variant: (typeof VARIANTS)[number];
}
const cases: Case[] = ENTRIES.flatMap((e) =>
  e.questions.map((question, i) => ({ question, target: e.id, variant: VARIANTS[i]! })),
);
const refusals = [...LEGAL, ...OTHER_PEOPLE, ...OUT_OF_SCOPE];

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

function hybridSystem(index: HybridIndex): System {
  return {
    async run(question) {
      const hits = await index.search(question, { limit: 5 });
      const first = hits.find((h) => h.relevant);
      return {
        cited: blockedQuestion(question) || !first ? null : first.doc.refId,
      };
    },
    async refuses(question) {
      if (blockedQuestion(question)) return true;
      const hits = await index.search(question, { limit: 5 });
      return !hits.some((h) => h.relevant);
    },
  };
}
const ranksHybrid = async (index: HybridIndex, question: string, target: string) =>
  (await index.search(question, { limit: 5 })).findIndex((h) => h.doc.refId === target) + 1;

const ratio = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 10000 : 0);

async function score(system: System, rank: (question: string, target: string) => Promise<number>) {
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
  it('has the size the plan asks for', () => {
    expect(ENTRIES).toHaveLength(30);
    expect(cases.length).toBeGreaterThanOrEqual(150);
    expect(new Set(cases.map((c) => c.question)).size).toBe(cases.length);
    expect(refusals).toHaveLength(24);
  });

  it('the guard refuses every legal and other-people question', () => {
    for (const q of LEGAL) expect(blockedQuestion(q), q).toBe('legal');
    for (const q of OTHER_PEOPLE) expect(blockedQuestion(q), q).toBe('other_people');
  });

  it('compares the old pipeline, local hybrid retrieval and (when present) e5; writes the metrics', async () => {
    const lexical = new HybridIndex();
    lexical.set(passages);
    const base = await score(oldSystem, async (q, t) => ranksOld(q, t));
    const bm25 = await score(hybridSystem(lexical), (q, t) => ranksHybrid(lexical, q, t));

    const dir = e5ModelDir();
    let e5: Awaited<ReturnType<typeof score>> | undefined;
    if (dir) {
      const withE5 = new HybridIndex(new OnnxE5Embedding(dir));
      withE5.set(passages);
      e5 = await score(hybridSystem(withE5), (q, t) => ranksHybrid(withE5, q, t));
    }

    const report = {
      meta: {
        generated_at: new Date().toISOString(),
        data: 'synthetic',
        corpus_entries: ENTRIES.length,
        paraphrases_per_entry: 5,
        variants: VARIANTS,
        refusal_cases: refusals.length,
        warning:
          'Dữ liệu tổng hợp tự soạn: số liệu cho thấy chất lượng tương đối giữa các cách truy xuất, không phải độ chính xác ngoài thực tế.',
      },
      systems: {
        baseline_keyword: {
          label: 'Hỏi đáp cũ (từ khóa + trích đoạn)',
          ...base,
        },
        hybrid_bm25: { label: 'Truy xuất cục bộ BM25 + RRF (không nhúng)', ...bm25 },
        hybrid_bm25_e5: e5
          ? { label: 'Truy xuất cục bộ BM25 + e5 + RRF', ...e5 }
          : {
              label: 'Truy xuất cục bộ BM25 + e5 + RRF',
              status: 'NOT RUN',
              reason:
                'Không có tệp mô hình e5 trên máy chạy đánh giá (node scripts/ml/fetch-e5.mjs); chạy lại có mô hình để có số.',
            },
        llm_gemini: {
          label: 'Có LLM ngoài (Gemini, đã che dữ liệu cá nhân)',
          status: 'NOT RUN',
          reason:
            'Không có khóa API trong môi trường đánh giá và LLM ngoài mặc định tắt; cần người dùng bật và cấp khóa (trần 200 lượt/ngày).',
        },
      },
    };
    if (process.env.ASSISTANT_EVAL_OUT) {
      mkdirSync(dirname(process.env.ASSISTANT_EVAL_OUT), { recursive: true });
      writeFileSync(process.env.ASSISTANT_EVAL_OUT, `${JSON.stringify(report, null, 2)}\n`);
    }
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({ base, bm25, e5 }, null, 1));

    // Measured, not tuned: local hybrid retrieval ranks the right entry at least as often as the old pipeline, and
    // refusal stays high. It answers more questions but also cites a wrong entry more often (see source_accuracy).
    expect(bm25.recall_at_5).toBeGreaterThanOrEqual(base.recall_at_5);
    expect(bm25.mrr).toBeGreaterThanOrEqual(base.mrr);
    expect(bm25.answer_coverage).toBeGreaterThan(base.answer_coverage);
    expect(bm25.refusal_accuracy).toBeGreaterThanOrEqual(0.9);
  });
});
