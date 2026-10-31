import { describe, expect, it } from 'vitest';
import { redact } from '../../src/platform/audit/audit.service';
import { FixedClock, businessDate } from '../../src/platform/clock/clock';

describe('Clock (Asia/Ho_Chi_Minh)', () => {
  it('turns the business date over at 00:00 Vietnam time, which is 17:00 UTC', () => {
    const clock = new FixedClock(new Date('2026-10-31T16:59:59Z'));
    expect(clock.today()).toBe('2026-10-31');
    clock.advance(1000);
    expect(clock.today()).toBe('2026-11-01');
    expect(clock.now().toISOString()).toBe('2026-10-31T17:00:00.000Z');
  });

  it('crosses a year boundary the same way', () => {
    expect(businessDate(new Date('2026-12-31T16:59:59.999Z'))).toBe('2026-12-31');
    expect(businessDate(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
  });

  it('a fixed clock does not move on its own and returns copies', () => {
    const clock = new FixedClock(new Date('2026-11-01T00:00:00Z'));
    const t = clock.now();
    t.setUTCFullYear(2000);
    expect(clock.now().toISOString()).toBe('2026-11-01T00:00:00.000Z');
  });
});

describe('audit PII redaction (data-model §9)', () => {
  it('logs only {"changed": true} for a changed PII field and drops the old value', () => {
    expect(
      redact({ phone: '0900000001', status: 'a' }, { phone: '0900000002', status: 'b' }, ['phone']),
    ).toEqual({ before: { status: 'a' }, after: { phone: { changed: true }, status: 'b' } });
  });

  it('leaves an unchanged PII field out of both sides', () => {
    expect(redact({ phone: 'x', n: 1 }, { phone: 'x', n: 2 }, ['phone'])).toEqual({
      before: { n: 1 },
      after: { n: 2 },
    });
  });

  it('marks a PII field set on create as changed without its value', () => {
    expect(redact(undefined, { full_name: 'Nguyễn Văn Tổng Hợp' }, ['full_name'])).toEqual({
      before: undefined,
      after: { full_name: { changed: true } },
    });
  });
});
