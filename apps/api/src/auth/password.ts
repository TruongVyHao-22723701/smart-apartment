import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';

/**
 * argon2id with the OWASP Password Storage Cheat Sheet minimum (19 MiB, 2 iterations, 1 lane).
 * The parameters are stored in each hash; a hash made with older ones is redone at the next
 * successful login (see needsRehash).
 */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * Vietnamese text can arrive precomposed or combining depending on the keyboard; NFC makes both
 * spellings of one password (or login id) the same bytes.
 */
export const normalizeText = (value: string): string => value.normalize('NFC');

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(normalizeText(password), ARGON2_OPTIONS);
}

export function needsRehash(hash: string): boolean {
  return argon2.needsRehash(hash, ARGON2_OPTIONS);
}

// Made at load time, so the first unknown-name login is not slower than the next ones (NT-F3).
const dummy = hashPassword(randomBytes(16).toString('hex'));

/**
 * Verifies `password` against `hash`. Without a hash (unknown login id) it still verifies against a
 * dummy hash, so an unknown name and a wrong password take about the same time (NT-F3).
 */
export async function verifyPassword(hash: string | undefined, password: string): Promise<boolean> {
  const plain = normalizeText(password);
  if (hash === undefined) {
    await argon2.verify(await dummy, plain).catch(() => false);
    return false;
  }
  return argon2.verify(hash, plain).catch(() => false);
}
