import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KeywordBaseline, PayloadGuard } from '../../src/modules/ai/gateway';

// T08-S16-1 pure checks: NT-G4 (PayloadGuard), keyword baseline (FR-AI-02/03), no egress code (NT-G3). Synthetic data.
const guard = new PayloadGuard();
const APPROVED = new Set(['text', 'category']);

describe('NT-G4 PayloadGuard', () => {
  it('blocks every external payload while no approved schema exists (Payload Approval Policy not approved)', () => {
    const v = guard.inspect({ text: 'Đèn hành lang hỏng' });
    expect(v.ok).toBe(false);
    expect(v.reasons).toContain('no_approved_schema');
  });

  it('with a (future) approved schema, clean aggregate text passes; detection is not a licence otherwise', () => {
    expect(guard.inspect({ text: 'Đèn hành lang hỏng' }, APPROVED)).toMatchObject({
      ok: true,
      reasons: [],
    });
    expect(guard.inspect({ text: 'x', extra: 1 }, APPROVED).reasons).toContain('unapproved_field');
  });

  it.each([
    ['phone', 'Gọi 0912 345 678 giúp tôi', 'phone'],
    ['phone +84', 'liên hệ +84 912345678', 'phone'],
    ['email', 'gửi về someone@example.test', 'email'],
    ['CCCD', 'số 012345678901 của tôi', 'national_id'],
    ['unit code', 'căn A-0101 bị dột', 'unit_reference'],
    ['unit words', 'Căn hộ 502 mất nước', 'unit_reference'],
    ['data uri', 'data:image/png;base64,iVBORw0KGgo=', 'binary_or_image'],
  ])('blocks %s', (_name, text, reason) => {
    const v = guard.inspect({ text }, APPROVED);
    expect(v.ok).toBe(false);
    expect(v.reasons).toContain(reason);
  });

  it('blocks nested PII, PII in keys, binary and oversize payloads', () => {
    expect(guard.inspect({ text: { a: [{ b: 'a@b.test' }] } }, APPROVED).reasons).toContain(
      'email',
    );
    expect(guard.inspect({ '0912345678': 'x' }, new Set(['0912345678'])).reasons).toContain(
      'phone',
    );
    expect(guard.inspect({ text: Buffer.from('abc') }, APPROVED).reasons).toContain(
      'binary_or_image',
    );
    expect(guard.inspect({ text: 'a'.repeat(9_000) }, APPROVED).reasons).toContain('too_large');
    const deep = { text: { a: { a: { a: { a: { a: { a: { a: { a: { a: 1 } } } } } } } } } };
    expect(guard.inspect(deep, APPROVED).reasons).toContain('too_large');
  });

  it('RV-02: only plain data is inspectable: Map, Set, class instances and toJSON objects are blocked', () => {
    class Box {
      x = '0912345678';
    }
    for (const bad of [
      new Map([['p', '0912345678']]),
      new Set(['0912345678']),
      new Box(),
      { toJSON: () => ({ p: '0912345678' }) },
    ])
      expect(guard.inspect({ text: bad }, APPROVED).ok).toBe(false);
  });

  it('RV-03: no input stalls the guard (bounded patterns)', () => {
    for (const s of ['a'.repeat(8_000), '1'.repeat(8_000), '@'.repeat(8_000), 'a@'.repeat(4_000)]) {
      const t0 = performance.now();
      guard.inspect({ text: s }, APPROVED);
      expect(performance.now() - t0).toBeLessThan(100);
    }
  });

  it('RV-12: the verdict carries the JSON copy that was inspected; getters, Proxies and subclasses cannot differ from it', () => {
    const guard = new PayloadGuard();
    const keys = new Set(['text']);
    const ok = guard.inspect({ text: 'xin chào' }, keys);
    expect(ok).toMatchObject({ ok: true, payload: { text: 'xin chào' } });
    // A getter that changes its answer: the inspected (and returned) copy is what a caller must send.
    let n = 0;
    const flip = {
      get text() {
        return n++ === 0 ? 'xin chào' : '0912345678';
      },
    };
    // The structure walk read the first answer; the serialised copy (the one checked and returned) has the second.
    const v = guard.inspect(flip, keys);
    expect(v.ok).toBe(false);
    expect(v.reasons).toContain('phone');
    expect(v.payload).toBeUndefined();
    class Sub extends Array<string> {}
    expect(guard.inspect({ text: Sub.from(['0912345678']) }, keys).ok).toBe(false);
    const circular: Record<string, unknown> = { text: 'a' };
    circular.self = circular;
    expect(guard.inspect(circular, keys).ok).toBe(false);
    const thrower = {
      get text(): string {
        throw new Error('boom');
      },
    };
    expect(guard.inspect(thrower, keys).ok).toBe(false);
  });

  it('RV-13: a total character budget stops the scan (adversarial 2000 x 8 KB payload stays fast)', () => {
    const guard = new PayloadGuard();
    const nasty = ('a'.repeat(63) + '@').repeat(125); // 8 KB of near-matches for the e-mail pattern
    const t0 = performance.now();
    const v = guard.inspect(
      { items: Array.from({ length: 1_900 }, () => nasty) },
      new Set(['items']),
    );
    expect(performance.now() - t0).toBeLessThan(2_000);
    expect(v.ok).toBe(false);
    expect(v.reasons).toContain('too_large');
    expect(v.payload).toBeUndefined();
  });

  it('RV-07: NFD text, full-width digits, brackets, grouped CCCD and codes without dash are caught', () => {
    for (const [text, reason] of [
      ['căn hộ 502'.normalize('NFD'), 'unit_reference'],
      ['０９１２３４５６７８', 'phone'],
      ['(091) 234-5678', 'phone'],
      ['0012 0300 1234', 'national_id'],
      ['A0101', 'unit_reference'],
      ['P.1203', 'unit_reference'],
    ] as const)
      expect(guard.inspect({ text }, APPROVED).reasons, text).toContain(reason);
  });

  it('never returns the offending value', () => {
    const v = guard.inspect({ text: 'someone@example.test 0912345678' }, APPROVED);
    expect(JSON.stringify(v)).not.toMatch(/someone|0912/);
  });
});

describe('keyword baseline (FR-AI-02, FR-AI-03; SC-301, SC-111)', () => {
  const b = new KeywordBaseline();
  it('suggests a category from keywords, with or without diacritics', () => {
    expect(b.classify('Thang máy bị kẹt ở tầng 5').category).toBe('elevator');
    expect(b.classify('mat dien tu sang nay').category).toBe('electric');
    expect(b.classify('Rò nước ở trần nhà tắm').category).toBe('water');
  });
  it('returns null category when nothing matches: the person classifies by hand', () => {
    expect(b.classify('Xin chào ban quản lý')).toMatchObject({
      category: null,
      matched_phrases: [],
    });
  });
  it('flags urgent wording as a hint only; the baseline carries no priority to change (FR-AI-03)', () => {
    const r = b.classify('Có khói và mùi gas ở hành lang');
    expect(r.urgent_hint).toBe(true);
    expect(r).not.toHaveProperty('priority');
    expect(b.classify('Đèn hành lang chớp').urgent_hint).toBe(false);
  });
  it('does not match inside longer words', () => {
    expect(b.classify('Các bạn trộmx').category).toBeNull();
    expect(b.classify('phản ánh về chuyện khác').urgent_hint).toBe(false);
  });
});

describe('NT-G3 structure: the Gateway module has no network client or SDK', () => {
  const dir = join(__dirname, '../../src/modules/ai/gateway');
  it('imports no http/https/net/tls/undici/axios/SDK and calls no fetch', () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(
        /from ['"](?:node:)?(?:https?|net|tls|dgram|undici|axios|got)['"]/,
      );
      expect(src, f).not.toMatch(/from ['"](?:@google|openai|@anthropic)/);
      expect(src, f).not.toMatch(/\bfetch\s*\(/);
    }
  });
});
