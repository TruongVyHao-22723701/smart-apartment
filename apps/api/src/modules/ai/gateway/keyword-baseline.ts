import { Injectable } from '@nestjs/common';

/**
 * Keyword baseline for A1 (FR-AI-02, BR-752, SC-301): always available, pure, no AI, no network, no
 * database. It is the fallback when AI is off, stopped or failing, and the comparison baseline of the
 * A1 evaluation (success-criteria §5.1).
 *
 * The category codes and phrase lists below are a PROPOSAL placeholder (the ticket category list is not
 * fixed by the SRS; ticket.category is free text) kept in one data table so it can be replaced by an
 * approved list without touching the matcher. The baseline never changes a ticket: it only suggests,
 * and `urgent_hint` is a warning, never an automatic priority raise (FR-AI-03, BR-753).
 */
export interface BaselineRule {
  category: string;
  phrases: readonly string[];
}

export const BASELINE_RULES: readonly BaselineRule[] = [
  {
    category: 'electric',
    phrases: ['mất điện', 'cúp điện', 'chập điện', 'ổ cắm', 'cầu dao', 'bóng đèn', 'điện giật'],
  },
  {
    category: 'water',
    phrases: [
      'rò nước',
      'mất nước',
      'nước yếu',
      'vòi nước',
      'tắc cống',
      'nghẹt',
      'bồn cầu',
      'ống nước',
      'thấm dột',
    ],
  },
  { category: 'elevator', phrases: ['thang máy', 'kẹt thang'] },
  { category: 'security', phrases: ['trộm', 'mất cắp', 'người lạ', 'an ninh', 'đánh nhau'] },
  { category: 'cleaning', phrases: ['rác', 'vệ sinh', 'mùi hôi', 'côn trùng', 'gián', 'chuột'] },
  { category: 'noise', phrases: ['tiếng ồn', 'ồn ào', 'karaoke', 'khoan tường'] },
  { category: 'parking', phrases: ['bãi xe', 'đậu xe', 'chỗ để xe', 'hầm xe'] },
];

/** Signs of an emergency in an ordinary ticket: a warning to the coordinator only (FR-AI-03). */
export const URGENT_PHRASES: readonly string[] = [
  'cháy',
  'khói',
  'nổ',
  'rò gas',
  'mùi gas',
  'ngập',
  'điện giật',
  'chập điện',
  'kẹt trong thang',
  'bị thương',
  'bất tỉnh',
  'cấp cứu',
  'ngạt',
  'đột quỵ',
];

export interface BaselineSuggestion {
  /** null when no phrase matched: the coordinator classifies by hand. */
  category: string | null;
  /** Distinct phrases that matched the chosen category. */
  matched_phrases: string[];
  /** FR-AI-03: urgent wording found; the priority is left as the person set it. */
  urgent_hint: boolean;
  source: 'keyword_baseline';
}

const COMBINING_MARKS = /[̀-ͯ]/g; // Unicode combining diacritics (after NFD)
const stripMarks = (s: string): string =>
  s.normalize('NFD').replace(COMBINING_MARKS, '').replace(/đ/g, 'd');

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches on accented text; also on stripped text for phrases of >= 5 letters (people type without marks). */
function has(text: string, stripped: string, phrase: string): boolean {
  const p = phrase.toLowerCase().normalize('NFC');
  if (new RegExp(`(?<![\\p{L}\\p{N}])${escape(p)}(?![\\p{L}\\p{N}])`, 'u').test(text)) return true;
  const sp = stripMarks(p);
  return sp.length >= 5 && new RegExp(`(?<![a-z0-9])${escape(sp)}(?![a-z0-9])`).test(stripped);
}

@Injectable()
export class KeywordBaseline {
  classify(text: string, rules: readonly BaselineRule[] = BASELINE_RULES): BaselineSuggestion {
    const lowered = text.normalize('NFC').toLowerCase().slice(0, 8_000);
    const stripped = stripMarks(lowered);
    let best: { category: string; matched: string[] } | undefined;
    for (const rule of rules) {
      const matched = rule.phrases.filter((p) => has(lowered, stripped, p));
      if (matched.length > (best?.matched.length ?? 0)) best = { category: rule.category, matched };
    }
    return {
      category: best?.category ?? null,
      matched_phrases: best?.matched ?? [],
      urgent_hint: URGENT_PHRASES.some((p) => has(lowered, stripped, p)),
      source: 'keyword_baseline',
    };
  }
}
