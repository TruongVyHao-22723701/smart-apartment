import { Injectable, Logger } from '@nestjs/common';
import { AiRunGate } from '../../control';
import { type AiFeature, AiUsageLogger } from '../../gateway';
import { LlmBudget } from './llm.budget';
import { type ChatMessage, LlmClient, LlmError } from './llm.client';
import { LlmSettings } from './llm.config';
import { contentsAreClean } from './masker';

export type ExplanationSource = 'llm' | 'local';
/**
 * Why the local text was returned: L0 or Kill Switch (or the feature flag), no key, daily cap, call failed, payload
 * looked personal, or an emergency report (handled outside AI; decided by the caller).
 */
export type LocalReason = 'off' | 'no_key' | 'cap' | 'error' | 'unsafe' | 'emergency';
export interface Explanation {
  text: string;
  source: ExplanationSource;
  localReason: LocalReason | null;
}

const SYSTEM_PROMPT =
  'Bạn hỗ trợ ban quản lý một chung cư. Bạn nhận một bảng số liệu tổng hợp do hệ thống tính sẵn (không có tên, mã căn ' +
  'hay nội dung phản ánh). Hãy viết 2 đến 4 câu tiếng Việt, giọng trung tính, giải thích các con số đó nói gì và nên ' +
  'kiểm tra gì trước. Chỉ dùng số liệu được cho, không bịa thêm, không kết luận chắc chắn về nguyên nhân, không dùng ' +
  'markdown hay gạch đầu dòng.';
const MAX_ANSWER = 900;
/** Same figures within this window get the same answer without a new call (repeated clicks do not spend the cap). */
const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 200;

/**
 * D-182: a short plain-language explanation of figures the local AI already computed (incident cluster, water
 * forecast), written by the external LLM only on demand. The payload is AGGREGATE FIGURES ONLY, built by the caller
 * from numbers and fixed labels (no resident text, unit code or name, D-022); `contentsAreClean` re-checks it and keeps
 * the call at home if anything looks personal. Any refusal or failure returns `local`, the existing local sentence.
 * Same gates as the assistant: Kill Switch / L0 (re-read right before the call), key set, shared daily cap.
 */
@Injectable()
export class LlmExplainer {
  private readonly log = new Logger('llm-explainer');
  /** Per process, keyed by feature + the exact payload (aggregate figures only, nothing personal). */
  private readonly cache = new Map<string, { text: string; at: number }>();
  constructor(
    private readonly gate: AiRunGate,
    private readonly settings: LlmSettings,
    private readonly budget: LlmBudget,
    private readonly llm: LlmClient,
    private readonly usage: AiUsageLogger,
  ) {}

  async explain(input: {
    feature: AiFeature;
    requestedBy: string;
    /** Label → value lines; values are numbers or fixed system labels. */
    facts: ReadonlyArray<readonly [string, string | number]>;
    local: string;
  }): Promise<Explanation> {
    const local = (localReason: LocalReason): Explanation => ({
      text: input.local,
      source: 'local',
      localReason,
    });
    if (!(await this.gate.externalLlmOn())) return local('off');
    if (!this.settings.configured) return local('no_key');
    const messages: ChatMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: input.facts.map(([k, v]) => `- ${k}: ${v}`).join('\n') },
    ];
    if (!contentsAreClean(messages)) return local('unsafe');
    const key = `${input.feature}
${messages[1]!.content}`;
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS)
      return { text: hit.text, source: 'llm', localReason: null };
    if (!(await this.budget.take())) return local('cap');
    const t0 = performance.now();
    try {
      const reply = await this.llm.complete({ messages });
      const text = typeof reply.message.content === 'string' ? reply.message.content.trim() : '';
      if (text === '') throw new LlmError('bad_response');
      await this.record(input, 'ok', t0);
      const answer = text.length > MAX_ANSWER ? `${text.slice(0, MAX_ANSWER - 1)}…` : text;
      this.remember(key, answer);
      return { text: answer, source: 'llm', localReason: null };
    } catch (e) {
      this.log.warn(`llm_failed ${e instanceof Error ? e.message : 'error'}`);
      await this.record(
        input,
        e instanceof LlmError && e.kind === 'timeout' ? 'timeout' : 'error',
        t0,
      );
      return local('error');
    }
  }

  private remember(key: string, text: string): void {
    this.cache.delete(key);
    this.cache.set(key, { text, at: Date.now() });
    for (const k of this.cache.keys()) {
      if (this.cache.size <= CACHE_MAX) break;
      this.cache.delete(k);
    }
  }

  private async record(
    input: { feature: AiFeature; requestedBy: string },
    status: 'ok' | 'error' | 'timeout',
    t0: number,
  ): Promise<void> {
    // `record` swallows its own failures: the usage log never turns an answer into an error.
    await this.usage.record({
      feature: input.feature,
      branch: 'external',
      status,
      requestedBy: input.requestedBy,
      modelName: this.settings.model,
      latencyMs: Math.round(performance.now() - t0),
    });
  }
}
