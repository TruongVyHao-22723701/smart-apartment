import { describe, expect, it } from 'vitest';
import { isValidValue, parseDuration } from '../../src/modules/cfg/config.values';

describe('CFG value helpers (T08-S02-1)', () => {
  it('parses the ISO-8601 duration subset to seconds', () => {
    expect(parseDuration('P7D')).toBe(7 * 86_400);
    expect(parseDuration('PT30M')).toBe(1_800);
    expect(parseDuration('P1DT12H')).toBe(129_600);
    expect(parseDuration('PT90S')).toBe(90);
    for (const bad of ['', 'P', 'PT', 'P1DT', '7D', 'P1Y', 'PT-5M', 'p7d']) {
      expect(parseDuration(bad), bad).toBeUndefined();
    }
  });

  it('validates each value type by its text form', () => {
    expect(isValidValue('int', '9500')).toBe(true);
    expect(isValidValue('int', '95.5')).toBe(false);
    expect(isValidValue('int', '')).toBe(false);
    expect(isValidValue('int', '9007199254740993')).toBe(false);
    expect(isValidValue('decimal', '3.0')).toBe(true);
    expect(isValidValue('decimal', '3.')).toBe(false);
    expect(isValidValue('bool', 'true')).toBe(true);
    expect(isValidValue('bool', 'yes')).toBe(false);
    expect(isValidValue('text', '  ')).toBe(false);
    expect(isValidValue('text', 'a'.repeat(501))).toBe(false);
    expect(isValidValue('duration', 'P7D')).toBe(true);
  });
});
