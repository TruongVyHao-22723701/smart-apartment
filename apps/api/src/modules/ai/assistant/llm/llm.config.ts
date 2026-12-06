/**
 * Settings of the external LLM (D-173): any OpenAI-compatible `/chat/completions` endpoint. Default provider is
 * Google Gemini through its official OpenAI-compatible endpoint. The key lives only in the environment
 * (GitHub Environments / `.env`), never in the repo, a log line or an error message.
 */
export abstract class LlmSettings {
  abstract readonly baseUrl: string;
  abstract readonly model: string;
  abstract readonly apiKey: string;
  abstract readonly timeoutMs: number;
  abstract readonly dailyCap: number;
  /** A key is set: only then can the external branch ever run. */
  get configured(): boolean {
    return this.apiKey.length > 0;
  }
}

export const DEFAULT_LLM_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
export const DEFAULT_LLM_MODEL = 'gemini-3.8-flash';

const positive = (raw: string | undefined, fallback: number, max: number): number => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
};

class EnvLlmSettings extends LlmSettings {
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey: string;
  readonly timeoutMs: number;
  readonly dailyCap: number;
  constructor(env: NodeJS.ProcessEnv) {
    super();
    const base = (env.LLM_BASE_URL ?? '').trim() || DEFAULT_LLM_BASE_URL;
    this.baseUrl = base.endsWith('/') ? base : `${base}/`;
    this.model = (env.LLM_MODEL ?? '').trim() || DEFAULT_LLM_MODEL;
    this.apiKey = (env.LLM_API_KEY ?? '').trim();
    this.timeoutMs = positive(env.LLM_TIMEOUT_MS, 15_000, 60_000);
    // 0 is a valid cap (no external call at all); an unreadable value falls back to the approved 200.
    const cap = Number(env.LLM_DAILY_CALL_CAP);
    this.dailyCap =
      env.LLM_DAILY_CALL_CAP === undefined || env.LLM_DAILY_CALL_CAP === ''
        ? 200
        : Number.isInteger(cap) && cap >= 0
          ? Math.min(cap, 100_000)
          : 200;
  }
}

export const llmSettingsFromEnv = (env: NodeJS.ProcessEnv = process.env): LlmSettings =>
  new EnvLlmSettings(env);
