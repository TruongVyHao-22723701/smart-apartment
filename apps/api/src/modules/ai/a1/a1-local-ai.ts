import { Injectable } from '@nestjs/common';
import {
  type AiFeature,
  LocalAiProvider,
  type LocalAiResult,
  LocalAiUnavailableError,
} from '../gateway';
import { DS6_TRAIN } from './ds6';
import { A1Model } from './model';

export const A1_MODEL_NAME = 'a1-tfidf-lr';

/** What the local A1 model returns through the Gateway; untrusted until `validateA1Output` accepts it. */
export interface A1Output {
  category: string;
  confidence: number;
  priority: 'high' | 'normal';
  urgentProb: number;
}

let trained: A1Model | undefined;
/**
 * The shipped model is trained on the TRAINING batch of DS-6 only, so the evaluation report describes exactly
 * this model (the test batch is never learned). Deterministic and cached per process: about a second of CPU once.
 */
export function a1Model(): A1Model {
  trained ??= A1Model.train(DS6_TRAIN);
  return trained;
}

/** ADR-P06: the in-process local model. Only A1 is served; every other feature stays "unavailable". */
@Injectable()
export class A1LocalAi extends LocalAiProvider {
  infer(feature: AiFeature, input: unknown): Promise<LocalAiResult> {
    if (feature !== 'a1') return Promise.reject(new LocalAiUnavailableError());
    const text = (input as { text?: unknown } | null)?.text;
    if (typeof text !== 'string') return Promise.reject(new Error('a1_bad_input'));
    const model = a1Model();
    const p = model.predict(text);
    const output: A1Output = {
      category: p.category,
      confidence: p.confidence,
      priority: p.priority,
      urgentProb: p.urgentProb,
    };
    return Promise.resolve({
      output,
      modelName: A1_MODEL_NAME,
      modelVersion: model.version.slice(0, 50),
    });
  }
}

/** Accepts only a well-formed A1 output whose category is one the model knows (ADR-P15 #9). */
export function validateA1Output(raw: unknown): A1Output | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Partial<A1Output>;
  const prob = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
  if (typeof r.category !== 'string' || !a1Model().categories.includes(r.category))
    return undefined;
  if (!prob(r.confidence) || !prob(r.urgentProb)) return undefined;
  if (r.priority !== 'high' && r.priority !== 'normal') return undefined;
  return {
    category: r.category,
    confidence: r.confidence,
    priority: r.priority,
    urgentProb: r.urgentProb,
  };
}
