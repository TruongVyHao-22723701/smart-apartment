import { Injectable } from '@nestjs/common';
import { EmbeddingPort, EmbeddingUnavailableError } from '../../embedding';
import { INTENT_WEIGHTS } from './intent-weights';
import { INTENT_LABELS, type IntentLabel } from './labels';
import { type LrWeights, predictProbs } from './lr';

/** A question whose label an administrator corrected (C): masked text, its e5 query vector, the right label. */
export interface IntentExample {
  label: IntentLabel;
  vector: Float32Array;
}

export interface IntentResult {
  label: IntentLabel;
  confidence: number;
  /** Probabilities in `INTENT_LABELS` order. */
  probs: number[];
  /** e5 query vector of the question (reused by the caller, never stored unmasked). */
  vector: Float32Array;
  /** `lr` = the softmax weights alone; `lr_knn` = a corrected example close enough to steer the answer. */
  source: 'lr' | 'lr_knn';
}

/**
 * kNN blend over corrected examples, same shape as the ticket triage (`triage/semantic.ts`): the closer the nearest
 * corrected question, the more its neighbours outvote the softmax. PROPOSAL heuristic on e5 cosine.
 */
export const INTENT_KNN = { k: 5, temperature: 0.02, lo: 0.88, hi: 0.95 } as const;

const dot = (a: Float32Array, b: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

/** Pure: softmax probabilities, then the kNN blend. Exported for the trainer and the evaluation. */
export function classifyVector(
  weights: LrWeights,
  x: Float32Array,
  examples: readonly IntentExample[] = [],
): Omit<IntentResult, 'vector'> {
  const lr = predictProbs(weights, x);
  // Weights may name classes in another order: map back to INTENT_LABELS.
  let probs = INTENT_LABELS.map((l) => {
    const i = weights.classes.indexOf(l);
    return i >= 0 ? lr[i]! : 0;
  });
  let source: IntentResult['source'] = 'lr';
  const near = examples
    .filter((e) => e.vector.length === x.length)
    .map((e) => ({ e, sim: dot(e.vector, x) }))
    .sort((p, q) => q.sim - p.sim)
    .slice(0, INTENT_KNN.k);
  if (near.length) {
    const vote = INTENT_LABELS.map(() => 0);
    for (const { e, sim } of near) {
      const i = INTENT_LABELS.indexOf(e.label);
      vote[i] = vote[i]! + Math.exp((sim - 1) / INTENT_KNN.temperature);
    }
    const total = vote.reduce((s, v) => s + v, 0);
    const a = Math.min(
      1,
      Math.max(0, (near[0]!.sim - INTENT_KNN.lo) / (INTENT_KNN.hi - INTENT_KNN.lo)),
    );
    if (total > 0 && a > 0) {
      probs = probs.map((p, i) => (1 - a) * p + (a * vote[i]!) / total);
      if (a >= 0.5) source = 'lr_knn';
    }
  }
  let best = 0;
  for (let i = 1; i < probs.length; i++) if (probs[i]! > probs[best]!) best = i;
  return { label: INTENT_LABELS[best]!, confidence: probs[best]!, probs, source };
}

/**
 * What a question is about, learned from examples (e5 query vector -> softmax regression), not keyword rules
 * (D-173/D-178). Runs in this process on the shipped model file (D-022, no network). Without the model the assistant
 * is unavailable: it does not fall back to keywords silently.
 *
 * The weights start as the shipped `INTENT_WEIGHTS`; an administrator's retraining (C) replaces them through
 * `use()`, and corrected examples steer it through kNN.
 */
@Injectable()
export class IntentClassifier {
  private weights: LrWeights = INTENT_WEIGHTS;
  private examples: readonly IntentExample[] = [];

  constructor(private readonly embedding: EmbeddingPort) {}

  available(): boolean {
    return this.embedding.available();
  }

  /** Replace the weights and/or the corrected examples (C: loaded from the database). */
  use(state: { weights?: LrWeights; examples?: readonly IntentExample[] }): void {
    if (state.weights) this.weights = state.weights;
    if (state.examples) this.examples = state.examples;
  }

  get current(): { weights: LrWeights; examples: number } {
    return { weights: this.weights, examples: this.examples.length };
  }

  async classify(text: string, signal?: AbortSignal): Promise<IntentResult> {
    if (!this.embedding.available()) throw new EmbeddingUnavailableError();
    const [vector] = await this.embedding.embed([text], 'query', signal);
    if (!vector) throw new EmbeddingUnavailableError('embedding_empty');
    return { ...classifyVector(this.weights, vector, this.examples), vector };
  }
}
