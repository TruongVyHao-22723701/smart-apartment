import { Injectable } from '@nestjs/common';
import { LocalAiProvider, type AiFeature, type LocalAiResult } from '../gateway';
import type { FaqAnswerDto, KbVersionDto } from './kb.dto';

// Technical retrieval heuristic, not an approved business threshold. No learned model/LLM.
const STOP = new Set(
  'tôi toi em mình minh chúng chung ta là la có co được duoc không khong thì thi và va của cua về ve cho ở o bao nhiêu nhieu nào nao khi làm lam cách cach thế the gì gi xin hỏi hoi muốn muon cần can hãy hay please what how the is to'.split(
    ' ',
  ),
);
// Question words and particles, accented only: they carry no topic (QA-33).
for (const word of 'mấy vậy nhỉ nhé ơi đâu sao nên phải chưa bạn biết giúp với'.split(' '))
  STOP.add(word);

/**
 * How many of the question's words one paragraph must hold (QA-33). Up to four words: all of them,
 * because one other word there usually changes the topic ("thẻ xe" / "thẻ bơi"). Longer questions:
 * three quarters, rounded up. PROPOSAL heuristic, not a business rule.
 */
export const requiredMatches = (words: number): number =>
  words <= 4 ? words : Math.ceil(words * 0.75);
export const fold = (s: string): string =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
// Phrases found all over house rules; counted, they would lift an off-topic question over the bar.
const GENERIC = /(?<!\p{L})(?:cư dân|ban quản lý)(?!\p{L})/gu;
export function terms(s: string): string[] {
  return [
    ...new Set(
      s
        .toLowerCase()
        .normalize('NFC')
        .replace(GENERIC, ' ')
        .match(/[\p{L}\p{N}]+/gu) ?? [],
    ),
  ].filter((t) => t.length > 1 && !STOP.has(t));
}

/** Specific identifiers only: unit code, phone, 12-digit ID, email. Generic words ("căn hộ", "cư dân")
 * and prices are public-rule vocabulary (RV-03, PROPOSAL pending user confirmation). `q` is folded text. */
export function hasIdentifier(q: string): boolean {
  const digits = q.replace(/(?<=\d) (?=\d)/g, '');
  return (
    /\b[a-z]\s*\d{2,}\b|\bcan ho\s*[a-z]?\s*\d+\b|\bphong\s*\d{3,}\b/.test(q) ||
    /\b(?:0|84)\d{9}\b|\b\d{12}\b/.test(digits) ||
    q.includes('@')
  );
}

/** Fail closed on apartment-specific/personal questions, including own-flat questions.
 * A2 is a public-regulations assistant; it has no debt/person/unit data source. */
export function blockedQuestion(s: string): 'legal' | 'private_data' | undefined {
  const q = fold(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (
    /\b(luat|phap ly|phap luat|dieu khoan|dieu \d+|nghi dinh|thong tu|khoi kien|kien tung|toa an|legal|law|lawsuit|attorney|quyen so huu|tranh chap|boi thuong)\b/.test(
      q,
    )
  )
    return 'legal';
  if (
    /\b(can (?:khac|minh|ben|[a-z]|\d+)|neighbor|neighbour|hang xom|ho khac|nha ben|nguoi khac|cong no|du no|so du|con no|dang no|tien no|no bao|no khong|so dien thoai|sdt|cccd|cmnd|email|thu dien tu|ho ten|danh tinh|debt|phone|personal)\b/.test(
      q,
    ) ||
    hasIdentifier(q) ||
    s.includes('@')
  )
    return 'private_data';
  return undefined;
}

export const refuse = (reason: string): FaqAnswerDto => ({
  status: 'refused',
  answer: null,
  citations: [],
  reason,
  handoff: 'Vui lòng liên hệ Ban quản lý để được hỗ trợ.',
  method: 'fts-extractive-v1',
});
const identifierIn = (text: string): boolean =>
  hasIdentifier(fold(text).replace(/[^a-z0-9@]+/g, ' '));
export interface FaqContext {
  question: string;
  candidates: KbVersionDto[];
}

export function extract(context: FaqContext): FaqAnswerDto {
  const blocked = blockedQuestion(context.question);
  if (blocked) return refuse(blocked);
  const query = terms(context.question);
  if (!query.length) return refuse('insufficient_evidence');
  const required = requiredMatches(query.length);
  // The paragraph holding most of the question wins; on a tie the better ranked source stays.
  let best: { score: number; answer: FaqAnswerDto } | undefined;
  for (const row of context.candidates) {
    // A paragraph/heading forms the citation unit; no concatenated claims across unrelated sections.
    const parts = row.body
      .split(/\n\s*\n|\n(?=#{1,6}\s)/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const [index, part] of parts.entries()) {
      const words = new Set(terms(part));
      const score = query.filter((t) => words.has(t)).length;
      if (score < required || score <= (best?.score ?? 0)) continue;
      if (part.length > 3000 || identifierIn(part)) continue;
      const heading = /^#{1,6}\s+([^\n]+)/.exec(part)?.[1];
      best = {
        score,
        answer: {
          status: 'answered',
          answer: part,
          citations: [
            {
              document_id: row.document_id,
              version_id: row.version_id,
              code: row.code,
              title: row.title,
              version_no: row.version_no,
              section: `${index + 1}${heading ? ` — ${heading}` : ''}`,
              quote: part,
            },
          ],
          reason: null,
          handoff: '',
          method: 'fts-extractive-v1',
        },
      };
    }
  }
  return best?.answer ?? refuse('insufficient_evidence');
}

/** Bound only in KbModule's private Gateway instance; never replaces A1/A3 providers. */
@Injectable()
export class LocalFaq extends LocalAiProvider {
  infer(feature: AiFeature, input: unknown, signal: AbortSignal): Promise<LocalAiResult> {
    if (feature !== 'a2' || signal.aborted) return Promise.reject(new Error('unsupported_faq_run'));
    return Promise.resolve({
      output: extract(input as FaqContext),
      modelName: 'fts-extractive',
      modelVersion: '1',
    });
  }
}
