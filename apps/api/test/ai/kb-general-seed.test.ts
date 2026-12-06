import { describe, expect, it } from 'vitest';
import { findPii } from '../../src/modules/ai/assistant/llm/masker';
// @ts-expect-error plain .mjs seed data, no types
import { KB_GENERAL_DOCS } from '../../../../db/seed/kb-general-data.mjs';

// D-184: the general knowledge pack is pure synthetic data: unique codes, "(tổng hợp)" titles, paragraphs, no PII shapes.
describe('kb-general seed data', () => {
  const docs = KB_GENERAL_DOCS as { code: string; title: string; body: string }[];
  it('has about ten documents with unique GEN-NQ codes and titles ending "(tổng hợp)"', () => {
    expect(docs.length).toBeGreaterThanOrEqual(10);
    expect(new Set(docs.map((d) => d.code)).size).toBe(docs.length);
    for (const d of docs) {
      expect(d.code).toMatch(/^GEN-NQ-\d{2}$/);
      expect(d.title).toMatch(/\(tổng hợp\)$/);
      expect(d.body).toMatch(/^## /);
    }
  });
  it('contains nothing that looks like personal data', () => {
    for (const d of docs) expect(findPii(`${d.title}\n${d.body}`), d.code).toEqual([]);
  });
});
