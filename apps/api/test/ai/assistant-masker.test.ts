import { describe, expect, it } from 'vitest';
import { contentsAreClean, findPii, maskText } from '../../src/modules/ai/assistant/llm/masker';

// D-022 / D-173: nothing identifying leaves for the external LLM. Pure unit tests, no database.
describe('maskText', () => {
  it('masks Vietnamese phone numbers in common spellings', () => {
    for (const p of [
      '0912345678',
      '0912 345 678',
      '+84 912 345 678',
      '091.234.5678',
      '84912345678',
    ]) {
      const out = maskText(`Gọi tôi theo số ${p} nhé`);
      expect(out, p).toContain('[SĐT]');
      expect(out, p).not.toMatch(/\d{4}/);
    }
  });

  it('masks e-mail addresses', () => {
    const out = maskText('gửi về nguyen.van-a+x@example.test giúp');
    expect(out).toContain('[EMAIL]');
    expect(out).not.toContain('@');
  });

  it('masks citizen ids (9, 12 digits, grouped)', () => {
    expect(maskText('CCCD 079123456789 của tôi')).toContain('[SỐ ĐỊNH DANH]');
    expect(maskText('CMND 123456789')).toContain('[SỐ ĐỊNH DANH]');
    expect(maskText('số 079 123 456 789')).not.toMatch(/\d{3}/);
  });

  it('masks flat codes and "căn hộ 502" style references', () => {
    expect(maskText('căn A-0101 bị dột')).toBe('[CĂN] bị dột');
    expect(maskText('phòng 1203 mất nước')).toContain('[CĂN]');
    expect(maskText('Căn hộ 502 ồn')).not.toMatch(/502/);
    expect(maskText('P.1203 hỏng đèn')).not.toMatch(/1203/);
    expect(maskText('B 1203 hỏng đèn')).not.toMatch(/1203/);
  });

  it('masks honorific + name and self-introductions', () => {
    const a = maskText('Anh Nguyễn Văn Bình đã báo hỏng thang máy');
    expect(a).toContain('[TÊN]');
    expect(a).not.toContain('Bình');
    const b = maskText('Tôi là Trần Thị Mai, ở tòa A');
    expect(b).not.toContain('Mai');
    expect(b).toContain('[TÊN]');
  });

  it('masks known names case-insensitively and only whole words', () => {
    const out = maskText('trần thị mai nợ phí; Mailing list', ['Trần Thị Mai', 'Mai']);
    expect(out).not.toMatch(/mai nợ/i);
    expect(out).toContain('Mailing');
  });

  it('ignores names shorter than 3 characters', () => {
    expect(maskText('ab cd', ['ab'])).toBe('ab cd');
  });

  it('leaves ordinary rule questions untouched', () => {
    const q = 'Quy định đổ rác và giờ yên tĩnh của tòa nhà là gì?';
    expect(maskText(q)).toBe(q);
  });

  it('is idempotent', () => {
    const once = maskText('Anh Nguyễn Văn A, 0912345678, a@b.test, căn A-0101');
    expect(maskText(once)).toBe(once);
  });
});

describe('findPii (last gate)', () => {
  it('reports each kind that is still present', () => {
    expect(findPii('0912345678')).toContain('phone');
    expect(findPii('a@b.test')).toContain('email');
    expect(findPii('079123456789')).toContain('national_id');
    expect(findPii('A-0101')).toContain('flat');
    expect(findPii('căn hộ 502')).toContain('flat');
  });

  it('is empty for masked text and for plain questions', () => {
    expect(
      findPii(maskText('Anh Lê Văn C, 0912345678, a@b.test, căn A-0101, CCCD 079123456789')),
    ).toEqual([]);
    expect(findPii('Phí quản lý tháng này là bao nhiêu?')).toEqual([]);
  });

  it('sees through full-width digits (NFKC)', () => {
    expect(findPii('０９１２３４５６７８')).toContain('phone');
  });

  it('does not keep state between calls (global regexes)', () => {
    for (let i = 0; i < 4; i++) expect(findPii('0912345678')).toContain('phone');
  });
});

describe('contentsAreClean', () => {
  it("rejects the asker's known name even without an honorific (opus RV-02)", () => {
    const names = ['Nguyễn Văn An'];
    expect(contentsAreClean([{ content: 'nguyễn văn an hỏi giờ hồ bơi' }], names)).toBe(false);
    expect(contentsAreClean([{ content: 'Nguyễn Văn Anh hỏi giờ hồ bơi' }], names)).toBe(true);
    expect(maskText('Nguyễn Văn An tầng 5 ồn quá', names)).toBe('[TÊN] tầng 5 ồn quá');
    expect(contentsAreClean([{ content: maskText('Nguyễn Văn An hỏi', names) }], names)).toBe(true);
  });

  it('accepts clean messages and rejects PII in content', () => {
    expect(contentsAreClean([{ content: 'Phí tháng này?' }])).toBe(true);
    expect(contentsAreClean([{ content: 'gọi 0912345678' }])).toBe(false);
  });

  it('checks tool-call arguments but ignores ids and provider fields', () => {
    expect(
      contentsAreClean([
        {
          content: null,
          tool_calls: [{ id: 'call_0912345678', function: { name: 'x', arguments: '{}' } }],
        },
      ]),
    ).toBe(true);
    expect(
      contentsAreClean([
        { tool_calls: [{ function: { name: 'x', arguments: '{"mail":"a@b.test"}' } }] },
      ]),
    ).toBe(false);
  });
});

describe('maskText self-introduction (review 285)', () => {
  it('masks a lowercase self-introduced name', () => {
    const out = maskText('tôi là nguyễn văn an, nợ của tôi bao nhiêu?');
    expect(out).not.toMatch(/nguyễn|văn an/i);
  });
});
