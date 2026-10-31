import { describe, expect, it } from 'vitest';
import { formatVietnamDate, formatVnd } from './format';

describe('Vietnamese presentation', () => {
  it('formats integer dong, zero, negative and rounded amounts', () => {
    expect(formatVnd(1250000).replace(/\s/g, ' ')).toBe('1.250.000 ₫');
    expect(formatVnd(0)).toContain('0');
    expect(formatVnd(-1500)).toContain('-1.500');
    expect(formatVnd(1500.6)).toContain('1.501');
    expect(() => formatVnd(NaN)).toThrow(RangeError);
  });
  it('crosses midnight in Vietnam regardless of the device timezone', () => {
    expect(formatVietnamDate('2026-10-30T16:59:00Z')).toBe('30/10/2026');
    expect(formatVietnamDate('2026-10-30T17:00:00Z')).toBe('31/10/2026');
    expect(formatVietnamDate('2026-12-31T17:00:00Z', true)).toContain('01/01/2027');
    expect(formatVietnamDate('2026-10-31T00:05:00+07:00', true)).toContain('00:05');
  });
  it('rejects ambiguous and invalid dates instead of silently using device time', () => {
    expect(() => formatVietnamDate('2026-10-31')).toThrow(RangeError);
    expect(() => formatVietnamDate('not-a-dateZ')).toThrow(RangeError);
  });
});
