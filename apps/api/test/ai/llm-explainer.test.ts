import { describe, expect, it, vi } from 'vitest';
import { LlmExplainer } from '../../src/modules/ai/assistant/llm/llm-explainer';
import { LlmError, type LlmRequest } from '../../src/modules/ai/assistant/llm/llm.client';
import { contentsAreClean } from '../../src/modules/ai/assistant/llm/masker';
import { waterExplainFacts } from '../../src/modules/ai/forecast';

// D-182: on-demand LLM explanations of local AI figures; every refusal falls back to the local sentence.
const FACTS = [
  ['Nhóm', 'Cấp thoát nước'],
  ['Số phản ánh', 4],
  ['Số hộ báo', 4],
] as const;

function build(opts: {
  on?: boolean;
  configured?: boolean;
  budget?: boolean;
  reply?: () => Promise<string>;
}) {
  const calls: LlmRequest[] = [];
  const record = vi.fn().mockResolvedValue(undefined);
  const take = vi.fn().mockResolvedValue(opts.budget ?? true);
  const explainer = new LlmExplainer(
    { externalLlmOn: async () => opts.on ?? true } as never,
    { configured: opts.configured ?? true, model: 'fake-model' } as never,
    { take } as never,
    {
      complete: async (r: LlmRequest) => {
        calls.push(r);
        return {
          message: {
            role: 'assistant',
            content: await (opts.reply ?? (async () => ' Giải thích. '))(),
          },
        };
      },
    } as never,
    { record } as never,
  );
  return { explainer, calls, record, take };
}
const run = (e: LlmExplainer, facts: ReadonlyArray<readonly [string, string | number]> = FACTS) =>
  e.explain({ feature: 'a1', requestedBy: '7', facts, local: 'Câu cục bộ.' });

describe('LlmExplainer', () => {
  it('asks the LLM with the figures only and marks the answer as llm', async () => {
    const { explainer, calls, record } = build({});
    const out = await run(explainer);
    expect(out).toEqual({ text: 'Giải thích.', source: 'llm', localReason: null });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.tools).toBeUndefined();
    expect(calls[0]!.messages[1]!.content).toBe(
      '- Nhóm: Cấp thoát nước\n- Số phản ánh: 4\n- Số hộ báo: 4',
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ feature: 'a1', branch: 'external', status: 'ok' }),
    );
  });

  it.each([
    ['off', { on: false }],
    ['no_key', { configured: false }],
    ['cap', { budget: false }],
  ] as const)('answers locally without a call when %s', async (reason, opts) => {
    const { explainer, calls } = build(opts);
    expect(await run(explainer)).toEqual({
      text: 'Câu cục bộ.',
      source: 'local',
      localReason: reason,
    });
    expect(calls).toHaveLength(0);
  });

  it('never spends the cap when the payload looks personal', async () => {
    const { explainer, calls, take } = build({});
    const out = await run(explainer, [['Liên hệ', '0901 234 567']]);
    expect(out.localReason).toBe('unsafe');
    expect(take).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('falls back on a failed or empty call and logs it', async () => {
    const failed = build({ reply: () => Promise.reject(new LlmError('timeout')) });
    expect((await run(failed.explainer)).localReason).toBe('error');
    expect(failed.record).toHaveBeenCalledWith(expect.objectContaining({ status: 'timeout' }));
    const empty = build({ reply: async () => '   ' });
    expect(await run(empty.explainer)).toMatchObject({ source: 'local', localReason: 'error' });
  });
});

it('reuses an answer for the same figures without spending the cap again', async () => {
  const { explainer, calls, take } = build({});
  await run(explainer);
  const again = await run(explainer);
  expect(again.source).toBe('llm');
  expect(calls).toHaveLength(1);
  expect(take).toHaveBeenCalledTimes(1);
});

describe('waterExplainFacts', () => {
  it('sends figures and labels, never the unit id, and passes the PII gate', () => {
    const facts = waterExplainFacts({
      unit_id: '987654',
      unit_code: 'A-0909',
      actual_m3: 41.27,
      forecast_m3: 12.4,
      low_m3: 8.1,
      high_m3: 18.9,
      z: 3.42,
      status: 'high',
      a3_rules: ['jump'],
      check: true,
      building_shift_pct: 4,
      next_forecast_m3: 13,
      history: [11.2, null, 12.8, 13.1, 10.9, 12, 12.4, 11.7, 12.9, 13.3, 12.1, 41.27],
      reasons: ['Dùng 41,3 m³'],
    });
    const text = facts.map(([k, v]) => `- ${k}: ${v}`).join('\n');
    expect(text).not.toContain('987654');
    expect(text).not.toContain('A-0909');
    expect(text).toContain('41.3');
    expect(text).toContain('tăng đột biến');
    expect(contentsAreClean([{ content: text }])).toBe(true);
  });
});
