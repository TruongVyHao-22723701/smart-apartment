/**
 * Sentence embedding port (P1-2, D-171): text -> unit-length vector, computed in this process from a model file
 * shipped in the image. No network call, no external service (D-022, ADR-P06 local AI).
 *
 * Contract for callers:
 *  - call it only inside an AI Gateway run (a `LocalAiProvider.infer`) or, for a background job such as indexing,
 *    after `AiRunGate.assertCanRun(feature)`, so the Kill Switch and the feature flag still apply;
 *  - `EmbeddingUnavailableError` (model files missing) means "serve the non-AI fallback", like the Gateway does;
 *  - vectors are L2-normalised, so cosine similarity is the dot product (`cosine`).
 */
export type EmbeddingKind = 'query' | 'passage';

export interface EmbeddingModelInfo {
  name: string;
  /** Recorded with any stored vector or suggestion: a different version means re-embedding. */
  version: string;
  dim: number;
  /** Cosine at or above which two texts count as the same topic for this model (retrieval gate); e5 uses the default. */
  cosineFloor?: number;
}

export abstract class EmbeddingPort {
  abstract readonly model: EmbeddingModelInfo;
  /** The model files are present (it does not load them). */
  abstract available(): boolean;
  /**
   * `query` for a short user text (a ticket, a question), `passage` for a stored document to search in
   * (the e5 prefixes). Same order as `texts`.
   */
  abstract embed(
    texts: readonly string[],
    kind?: EmbeddingKind,
    signal?: AbortSignal,
  ): Promise<Float32Array[]>;
}

export class EmbeddingUnavailableError extends Error {
  constructor(detail = 'embedding_model_missing') {
    super(detail);
  }
}

/** Cosine similarity of two L2-normalised vectors (the dot product). */
export function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) throw new Error('embedding_dim_mismatch');
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}
