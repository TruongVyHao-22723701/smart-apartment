import { Injectable, Logger } from '@nestjs/common';
import { LlmSettings } from './llm.config';

/** A message in the OpenAI chat format. Assistant messages are kept AS RETURNED (extra fields included). */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  [extra: string]: unknown;
}
export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
  /** Gemini 3: `extra_content.google.thought_signature`; must be sent back untouched in the next turn. */
  [extra: string]: unknown;
}
export interface ToolDefinition {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}
export interface LlmRequest {
  messages: readonly ChatMessage[];
  tools?: readonly ToolDefinition[];
}
export interface LlmReply {
  message: ChatMessage;
  promptTokens?: number;
  completionTokens?: number;
}

export type LlmFailure = 'timeout' | 'http' | 'network' | 'bad_response' | 'not_configured';
export class LlmError extends Error {
  constructor(
    readonly kind: LlmFailure,
    readonly status?: number,
  ) {
    super(`llm_${kind}${status === undefined ? '' : `_${status}`}`);
  }
}

/** The port the assistant talks to; tests replace it, there is no SDK behind it. */
export abstract class LlmClient {
  abstract complete(request: LlmRequest): Promise<LlmReply>;
}

const MAX_BODY_BYTES = 200_000;

/**
 * Plain `fetch` to an OpenAI-compatible endpoint (no package). Errors carry a kind and an HTTP status only: never the
 * request, the response body or the key (D-022).
 */
@Injectable()
export class OpenAiCompatibleClient extends LlmClient {
  private readonly log = new Logger('llm');
  constructor(private readonly settings: LlmSettings) {
    super();
  }

  async complete(request: LlmRequest): Promise<LlmReply> {
    if (!this.settings.configured) throw new LlmError('not_configured');
    const body = JSON.stringify({
      model: this.settings.model,
      messages: request.messages,
      ...(request.tools?.length ? { tools: request.tools, tool_choice: 'auto' } : {}),
      temperature: 0.2,
    });
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) throw new LlmError('bad_response');
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), this.settings.timeoutMs);
    let response: Response;
    try {
      response = await fetch(`${this.settings.baseUrl}chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.settings.apiKey}`,
        },
        body,
        signal: ac.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      const aborted = e instanceof Error && e.name === 'AbortError';
      this.log.warn(`llm_${aborted ? 'timeout' : 'network'}`);
      throw new LlmError(aborted ? 'timeout' : 'network');
    }
    try {
      if (!response.ok) {
        this.log.warn(`llm_http_${response.status}`);
        throw new LlmError('http', response.status);
      }
      const json = (await response.json()) as {
        choices?: { message?: ChatMessage }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const message = json.choices?.[0]?.message;
      if (!message || message.role !== 'assistant') throw new LlmError('bad_response');
      return {
        message,
        promptTokens: json.usage?.prompt_tokens,
        completionTokens: json.usage?.completion_tokens,
      };
    } catch (e) {
      if (e instanceof LlmError) throw e;
      const aborted = e instanceof Error && e.name === 'AbortError';
      throw new LlmError(aborted ? 'timeout' : 'bad_response');
    } finally {
      clearTimeout(timer);
    }
  }
}
