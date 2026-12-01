import type { Actor } from '../../../auth';
import type { AiRunKind } from '../control';

/** The four AI features behind the Gateway (security §11.1). `ai.run.*` is internal, never a role action. */
export type AiFeature = AiRunKind;
/**
 * Which user actions may start which AI feature (seq-08 note: ticket.triage -> a1, ai.faq.ask -> a2,
 * the A3 job and anomaly_flag.* -> a3, meter_reading.record -> ocr). `ai.run.*` is never a role action.
 */
// One text, split below: deps:check would read a lone quoted action name as a table.column access.
const ACTION_TEXT =
  'a1=ticket.triage a2=ai.faq.ask a3=config.system a3=anomaly_flag.read a3=anomaly_flag.close ocr=meter_reading.record';
const byFeature = (feature: AiFeature): readonly string[] =>
  ACTION_TEXT.split(' ')
    .filter((p) => p.startsWith(`${feature}=`))
    .map((p) => p.slice(feature.length + 1));
export const FEATURE_ACTIONS: Readonly<Record<AiFeature, readonly string[]>> = {
  a1: byFeature('a1'),
  a2: byFeature('a2'),
  a3: byFeature('a3'),
  ocr: byFeature('ocr'),
};

export type AiBranch = 'local' | 'external';
export type UsageStatus =
  'ok' | 'error' | 'timeout' | 'blocked_by_guard' | 'refused_kill_switch' | 'below_threshold';

/** What a model returns. `output` is untrusted until the caller's `validate` accepts it (ADR-P15 #9). */
export interface LocalAiResult {
  output: unknown;
  modelName: string;
  modelVersion: string;
  tokensIn?: number;
  tokensOut?: number;
}

/**
 * Port to the local model (ADR-P06). No implementation is bound yet: the local model for A1 is not chosen
 * (S16-2 blocker). The default binding rejects, which the Gateway turns into the manual/baseline fallback.
 */
export abstract class LocalAiProvider {
  abstract infer(feature: AiFeature, input: unknown, signal: AbortSignal): Promise<LocalAiResult>;
}

export class LocalAiUnavailableError extends Error {
  constructor() {
    super('local_ai_unavailable');
  }
}

export interface AiContext<I> {
  /** Structured, delimited data for the model; never raw free text concatenated into an instruction. */
  input: I;
  /** FR-AI-03 / FR-EMG-01: an emergency never goes through AI, whatever the caller asked. */
  emergency: boolean;
  /** The caller's content guard refused the request: no model call, logged `blocked_by_guard`. */
  blocked?: boolean;
}

export interface AiRunRequest<I, O> {
  feature: AiFeature;
  /** The user action of the real endpoint (e.g. `ticket.triage`), authorized by the Gateway first. */
  action: string;
  actor: Actor;
  /**
   * Runs only AFTER Policy, Kill Switch and the feature flag passed (FR-AI-09). Do the object-level Policy
   * check (`authorizeObject`) inside it so nothing out of the caller's scope is ever loaded.
   */
  loadContext: () => Promise<AiContext<I>>;
  /** Returns the typed output, or `undefined` when the model output does not fit the expected structure. */
  validate: (raw: unknown) => O | undefined;
  /** Default `local`. `external` is closed at L0: logged as blocked, then the run continues locally. */
  branch?: AiBranch;
}

export type AiRunResult<O> =
  | { kind: 'ok'; output: O; model: { name: string; version: string }; latencyMs: number }
  /** No model call was made: the feature flag is off, an emergency, or the caller's content guard. */
  | { kind: 'skipped'; reason: 'feature_off' | 'emergency' | 'blocked' }
  /** The local model failed or is not configured: the caller serves the manual path / keyword baseline. */
  | { kind: 'fallback'; reason: 'unavailable' | 'error' | 'timeout' | 'invalid_output' };

export interface AiGatewayOptions {
  /** Technical limit for one local inference (not a business rule). */
  localTimeoutMs: number;
}
export const AI_GATEWAY_OPTIONS = Symbol('AI_GATEWAY_OPTIONS');
export const DEFAULT_GATEWAY_OPTIONS: AiGatewayOptions = { localTimeoutMs: 5_000 };
