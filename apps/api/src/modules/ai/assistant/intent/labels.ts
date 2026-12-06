/** What a question is about (D-173/D-177). The classifier is learned (e5 + LR), not keyword rules. */
export const INTENT_LABELS = [
  'rule_question',
  'my_debt',
  'my_tickets',
  'my_fees',
  'legal',
  'other_people',
  'out_of_scope',
  'smalltalk',
] as const;
export type IntentLabel = (typeof INTENT_LABELS)[number];

/** The personal-data tools each label asks for (always the asker's own residency, never a unit from the text). */
export const TOOL_OF: Partial<Record<IntentLabel, 'debt' | 'tickets' | 'fees'>> = {
  my_debt: 'debt',
  my_tickets: 'tickets',
  my_fees: 'fees',
};
