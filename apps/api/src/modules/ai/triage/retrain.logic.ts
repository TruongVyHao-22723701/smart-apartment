import { type E5Weights, type Example, predictCategory } from './semantic';

export interface LabelledExample extends Example {
  /** PII-masked text of the corrected ticket (the TF-IDF half of the model reads it). */
  text: string;
}

export interface RetrainScore {
  examples: number;
  /** Share of corrected tickets the shipped model (LR only, no memory) gets right. */
  accuracyBefore: number | null;
  /** The same tickets, each predicted with every other correction as kNN memory (leave-one-out). */
  accuracyAfter: number | null;
  /** Tickets the memory fixed and broke, for the before/after line shown to staff. */
  fixed: number;
  broken: number;
}

/**
 * F4 (flagship, D-176): "learn from corrections" measured honestly. Each correction is held out in turn and
 * predicted twice: by the LR model alone and by LR + kNN over the other corrections. Nothing is trained online: the
 * memory is the stored corrections, so "học lại" = reload them and report what they change.
 */
export function leaveOneOut(w: E5Weights, examples: readonly LabelledExample[]): RetrainScore {
  let before = 0;
  let after = 0;
  let fixed = 0;
  let broken = 0;
  for (const ex of examples) {
    const others = examples.filter((o) => o.ticketId !== ex.ticketId);
    const lr = predictCategory(w, ex.vector, ex.text, []).category === ex.category;
    const knn = predictCategory(w, ex.vector, ex.text, others).category === ex.category;
    if (lr) before++;
    if (knn) after++;
    if (knn && !lr) fixed++;
    if (lr && !knn) broken++;
  }
  const n = examples.length;
  return {
    examples: n,
    accuracyBefore: n === 0 ? null : before / n,
    accuracyAfter: n === 0 ? null : after / n,
    fixed,
    broken,
  };
}
