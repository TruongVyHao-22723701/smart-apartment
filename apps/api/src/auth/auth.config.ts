/**
 * Settings of the auth module. Session lifetimes, the failure threshold and the lock time are
 * PLACEHOLDERS of security §6 (30 min idle, 12 h absolute, 5 failures, 15 min lock): they are read
 * from the environment, never fixed in code.
 */
export interface AuthConfig {
  sessionIdleMs: number;
  sessionAbsoluteMs: number;
  maxFailedLogins: number;
  lockMs: number;
  /** HMAC key for login-id and IP hashes (data-model §9: "băm có muối"). */
  hashKey: Buffer;
  /** Origins allowed to send state-changing requests (CSRF defence in depth). */
  allowedOrigins: readonly string[];
  /** Shortest new password in code points after NFC (CR-004 C5, security §6); default 12. */
  minPasswordLength?: number;
}

export const DEFAULT_MIN_PASSWORD_LENGTH = 12;
/** Same upper bound as LoginDto: the verifier never hashes an unbounded string. */
export const MAX_PASSWORD_LENGTH = 1024;

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

const MINUTE = 60_000;

function positive(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number`);
  return value;
}

export function authConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const key = env.AUTH_HASH_KEY ?? '';
  if (!/^(?:[0-9a-f]{2}){32,}$/i.test(key)) {
    throw new Error('AUTH_HASH_KEY must be at least 32 bytes in hex (run npm run env:init)');
  }
  if (env.NODE_ENV === 'production' && !env.APP_ORIGINS) {
    throw new Error('APP_ORIGINS must be set in production');
  }
  return {
    sessionIdleMs: positive(env, 'AUTH_SESSION_IDLE_MINUTES', 30) * MINUTE,
    sessionAbsoluteMs: positive(env, 'AUTH_SESSION_ABSOLUTE_HOURS', 12) * 60 * MINUTE,
    maxFailedLogins: positive(env, 'AUTH_MAX_FAILED_LOGINS', 5),
    lockMs: positive(env, 'AUTH_LOCK_MINUTES', 15) * MINUTE,
    minPasswordLength: positive(env, 'AUTH_MIN_PASSWORD_LENGTH', DEFAULT_MIN_PASSWORD_LENGTH),
    hashKey: Buffer.from(key, 'hex'),
    allowedOrigins: (env.APP_ORIGINS ?? 'http://localhost:5173')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  };
}
