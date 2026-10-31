export type RateLimitClass = 'login' | 'qr_scan' | 'ai_ask' | 'write' | 'read';

export interface Rule {
  limit: number;
  windowMs: number;
}

export interface RateLimitConfig {
  /** Login attempts per client IP, and per normalized login id (both checked before argon2). */
  loginIp: Rule;
  loginAccount: Rule;
  qrScan: Rule;
  aiAsk: Rule;
  write: Rule;
  read: Rule;
  /** Every request that carries a session cookie, per IP: bounds floods with forged cookies that the
   * auth guard rejects before the per-user count runs. */
  cookieIp: Rule;
  /** Hard cap of keys in the in-process store (memory bound). */
  maxKeys: number;
  cleanupMs: number;
}

export const RATE_LIMIT_CONFIG = Symbol('RATE_LIMIT_CONFIG');

const SECOND = 1000;

function positive(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

const rule = (env: NodeJS.ProcessEnv, name: string, limit: number, windowSec: number): Rule => ({
  limit: positive(env, `RATE_LIMIT_${name}_MAX`, limit),
  windowMs: positive(env, `RATE_LIMIT_${name}_WINDOW_SECONDS`, windowSec) * SECOND,
});

/**
 * Defaults approved by the user (D-109, T08-L0B-3): login 20 per 5 min per IP and 10 per 5 min per account,
 * QR scan 30/min, A2 question 10/min, other writes 120/min, reads 600/min, any request with a session cookie 1200/min per IP. Read from the
 * environment so they can be tuned without code changes.
 */
export function rateLimitConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitConfig {
  return {
    loginIp: rule(env, 'LOGIN_IP', 20, 300),
    loginAccount: rule(env, 'LOGIN_ACCOUNT', 10, 300),
    qrScan: rule(env, 'QR_SCAN', 30, 60),
    aiAsk: rule(env, 'AI_ASK', 10, 60),
    write: rule(env, 'WRITE', 120, 60),
    read: rule(env, 'READ', 600, 60),
    cookieIp: rule(env, 'COOKIE_IP', 1200, 60),
    maxKeys: positive(env, 'RATE_LIMIT_MAX_KEYS', 10_000),
    cleanupMs: positive(env, 'RATE_LIMIT_CLEANUP_SECONDS', 60) * SECOND,
  };
}

/** `TRUST_PROXY`: unset/false = off; a number = hops; otherwise an Express list (`loopback, uniquelocal`). */
export function trustProxyFromEnv(env: NodeJS.ProcessEnv = process.env): boolean | number | string {
  const raw = (env.TRUST_PROXY ?? '').trim();
  if (raw === '' || raw.toLowerCase() === 'false') return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw.toLowerCase() === 'true') {
    throw new Error(
      'TRUST_PROXY=true trusts any client-supplied X-Forwarded-For; use a hop count or list',
    );
  }
  return raw;
}
