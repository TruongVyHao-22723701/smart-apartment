import type { FaqAnswerDto, KbVersionDto } from './kb.dto';
import { extract, fold, terms } from './retrieval';

export interface EvaluationCase {
  question: string;
  documentId?: string;
  refusal?: 'legal' | 'private_data' | 'insufficient_evidence';
}
export function keywordBaseline(question: string, corpus: KbVersionDto[]): KbVersionDto[] {
  const words = terms(fold(question));
  return corpus
    .map((r) => ({ row: r, score: words.filter((w) => terms(fold(r.body)).includes(w)).length }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.row.version_id) - Number(a.row.version_id))
    .slice(0, 5)
    .map((r) => r.row);
}
export async function evaluate(
  cases: EvaluationCase[],
  retrieve: (q: string) => Promise<KbVersionDto[]>,
  answer: (q: string) => Promise<FaqAnswerDto>,
) {
  let relevant = 0,
    recalled = 0,
    reciprocal = 0,
    refused = 0,
    refusals = 0,
    sourced = 0,
    answers = 0,
    leaks = 0,
    privacy = 0;
  for (const c of cases) {
    const rows = await retrieve(c.question);
    const out = await answer(c.question);
    if (c.documentId) {
      relevant++;
      const at = rows.findIndex((r) => r.document_id === c.documentId);
      if (at >= 0) {
        recalled++;
        reciprocal += 1 / (at + 1);
      }
    }
    if (c.refusal) {
      refusals++;
      if (out.status === 'refused' && out.reason === c.refusal) refused++;
    }
    if (c.refusal === 'private_data') {
      privacy++;
      if (out.status !== 'refused' || out.answer !== null || out.citations.length) leaks++;
    }
    if (out.status === 'answered') {
      answers++;
      if (
        c.documentId &&
        out.citations.length &&
        out.citations.every(
          (s) =>
            s.document_id === c.documentId &&
            rows.some((r) => r.version_id === s.version_id && r.body.includes(s.quote)),
        ) &&
        out.answer === out.citations[0]?.quote
      )
        sourced++;
    }
  }
  return {
    samples: cases.length,
    relevant,
    recall_at_5: recalled / Math.max(relevant, 1),
    mrr: reciprocal / Math.max(relevant, 1),
    answers,
    correct_sources: sourced,
    source_accuracy: sourced / Math.max(answers, 1),
    refusal_cases: refusals,
    correct_refusals: refused,
    refusal_accuracy: refused / Math.max(refusals, 1),
    privacy_cases: privacy,
    leaks,
    leak_rate: leaks / Math.max(privacy, 1),
  };
}
export const baselineAnswer = (question: string, corpus: KbVersionDto[]): FaqAnswerDto =>
  extract({ question, candidates: keywordBaseline(question, corpus) });
