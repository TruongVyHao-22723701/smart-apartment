import { describe, expect, it } from 'vitest';
import { checkNewPassword } from '../../src/auth/password-policy';

describe('checkNewPassword (CR-004)', () => {
  it('counts code points after NFC against the minimum', () => {
    expect(checkNewPassword('ngan-qua', 12)).toBe('too_short');
    // 11 precomposed letters plus one combining mark that composes into the 11th: still 11.
    expect(checkNewPassword('abcdefghij' + 'e\u0301', 12)).toBe('too_short');
    expect(checkNewPassword('mat khau rieng 2026', 12)).toBeUndefined();
  });

  it('refuses a password above the upper bound', () => {
    expect(checkNewPassword('x1'.repeat(600), 12)).toBe('too_long');
  });

  it('refuses listed and repeated passwords, whatever the case and separators', () => {
    expect(checkNewPassword('Password123456', 12)).toBe('common');
    expect(checkNewPassword('mat-khau_12345', 12)).toBe('common');
    expect(checkNewPassword('aaaaaaaaaaaa', 12)).toBe('common');
  });

  it('accepts the configured minimum and a longer passphrase', () => {
    expect(checkNewPassword('hoa-sen-xanh-nho', 16)).toBeUndefined();
    expect(checkNewPassword('hoa-sen-xanh-nho', 17)).toBe('too_short');
  });
});
