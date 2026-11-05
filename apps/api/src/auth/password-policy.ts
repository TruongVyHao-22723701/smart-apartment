import { MAX_PASSWORD_LENGTH } from './auth.config';
import { normalizeText } from './password';

/**
 * Small hand-written list of passwords that people choose most often (security §6: "danh sách mật
 * khẩu phổ biến", no new package). Only entries that reach the minimum length matter, since shorter
 * ones fail the length rule first. Compared in lower case with spaces, dashes and underscores
 * removed, so `Mat Khau-123456` and `matkhau123456` are one entry. Synthetic: not a leaked list.
 */
const COMMON = new Set(
  [
    '123456789012',
    '1234567890123',
    '12345678901234',
    '123456789123',
    '111111111111',
    '000000000000',
    '121212121212',
    '123123123123',
    '112233445566',
    '147258369147',
    '987654321098',
    '101010101010',
    'password1234',
    'password12345',
    'password123456',
    'passw0rd1234',
    'p@ssw0rd1234',
    'qwertyuiop12',
    'qwertyuiop123',
    'qwerty123456',
    'qwertyuiopas',
    'asdfghjkl123',
    'asdfghjklzxc',
    'zxcvbnm12345',
    '1qaz2wsx3edc',
    '1q2w3e4r5t6y',
    'abcdefghijkl',
    'abcd12345678',
    'abc123456789',
    'iloveyou1234',
    'iloveyou12345',
    'letmein12345',
    'welcome12345',
    'administrator',
    'admin1234567',
    'admin12345678',
    'admin@1234567',
    'adminadmin12',
    'changeme1234',
    'changemenow1',
    'trustno1trustno1',
    'monkey123456',
    'dragon123456',
    'football1234',
    'sunshine1234',
    'princess1234',
    'baseball1234',
    'superman1234',
    'matkhau12345',
    'matkhau123456',
    'matkhau1234567',
    'matkhaumoi123',
    'mat khau 12345',
    'doimatkhau123',
    'taikhoan12345',
    'xinchao123456',
    'chungcu123456',
    'canho12345678',
    'quantri123456',
    'quantrivien12',
    'nguoidung1234',
    'vietnam123456',
    'vietnam2026',
    'hanoi12345678',
    'saigon12345678',
    'smartapartment',
    'smartapartment1',
    'smartapartment123',
    'smart@partment1',
    'apartment1234',
  ].map((entry) => entry.toLowerCase().replace(/[\s_-]/g, '')),
);

export type PasswordProblem = 'too_short' | 'too_long' | 'common' | 'same_as_current';

const key = (value: string) => value.toLowerCase().replace(/[\s_-]/g, '');

/** A string made of one character repeated (`aaaaaaaaaaaa`) is as weak as a listed one. */
const repeated = (value: string) => new Set(value).size === 1;

/**
 * Checks a new password against the CR-004 policy: length after NFC, the upper bound of
 * `LoginDto`, not on the common list. "Different from the current one" is checked by the caller
 * once the current password is known to be right.
 */
export function checkNewPassword(
  candidate: string,
  minLength: number,
): PasswordProblem | undefined {
  const plain = normalizeText(candidate);
  const length = [...plain].length;
  if (length < minLength) return 'too_short';
  if (length > MAX_PASSWORD_LENGTH) return 'too_long';
  if (COMMON.has(key(plain)) || repeated(plain)) return 'common';
  return undefined;
}

export const PASSWORD_PROBLEM_MESSAGE: Record<PasswordProblem, (minLength: number) => string> = {
  too_short: (min) => `Mật khẩu mới phải có ít nhất ${min} ký tự`,
  too_long: () => `Mật khẩu mới tối đa ${MAX_PASSWORD_LENGTH} ký tự`,
  common: () => 'Mật khẩu mới quá phổ biến hoặc quá dễ đoán, hãy chọn mật khẩu khác',
  same_as_current: () => 'Mật khẩu mới phải khác mật khẩu hiện tại',
};
