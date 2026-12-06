import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAiCompatibleClient } from '../../src/modules/ai/assistant/llm/llm.client';
import { llmSettingsFromEnv } from '../../src/modules/ai/assistant/llm/llm.config';

// D-179: any OpenAI-compatible endpoint (reseller base URL, model name with a slash); no Google-only assumption.
afterEach(() => vi.unstubAllGlobals());

describe('LLM settings and client with a custom provider', () => {
  it('joins the base URL and sends the model name verbatim', async () => {
    const s = llmSettingsFromEnv({
      LLM_BASE_URL: 'https://api.vilao.ai/v1',
      LLM_MODEL: 'acc/gemini-3.8-flash',
      LLM_API_KEY: ['fake', 'token'].join('-'),
    });
    expect(s.baseUrl).toBe('https://api.vilao.ai/v1/');
    expect(s.model).toBe('acc/gemini-3.8-flash');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok [1]' } }] }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const reply = await new OpenAiCompatibleClient(s).complete({
      messages: [{ role: 'user', content: 'Giờ đổ rác?' }],
    });
    expect(reply.message.content).toBe('ok [1]');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.vilao.ai/v1/chat/completions');
    expect(JSON.parse(init.body as string).model).toBe('acc/gemini-3.8-flash');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer fake-token');
  });
});
