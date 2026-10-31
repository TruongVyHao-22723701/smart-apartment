import { createHash } from 'node:crypto';
import { Inject, Injectable, SetMetadata } from '@nestjs/common';
import { AppError } from '../errors/app-error';
import { Clock } from '../clock/clock';
import {
  RATE_LIMIT_CONFIG,
  type RateLimitClass,
  type RateLimitConfig,
  type Rule,
} from './rate-limit.config';
import { RateLimitStore } from './rate-limit.store';

/** The parts of the Express request/response used here (no @types/express needed). */
export interface RlRequest {
  method: string;
  originalUrl?: string;
  url?: string;
  ip?: string;
  cookies?: Record<string, unknown>;
  body?: unknown;
  /** Set by the auth guard; only the user id matters here. */
  session?: { userId?: string };
}
export interface RlResponse {
  setHeader(name: string, value: string | number): unknown;
}

export const RATE_LIMIT_KEY = 'sa:rate-limit';

export interface RateLimitMeta {
  cls: RateLimitClass;
  /** Extra key part, e.g. the gate id of a QR scan (limit is per user + this value). */
  extra?: (req: RlRequest) => string | undefined;
}

/**
 * Overrides the default class of a route (GET/HEAD = read, others = write).
 * `@RateLimit('login')` is handled before authentication (IP + account); the other classes count
 * per user after the session is known, per IP when there is none.
 */
export const RateLimit = (cls: RateLimitClass, extra?: RateLimitMeta['extra']) =>
  SetMetadata(RATE_LIMIT_KEY, { cls, extra } satisfies RateLimitMeta);

/** Cookie that carries the session (auth/auth.guard.ts SESSION_COOKIE; platform cannot import auth). */
export const SESSION_COOKIE_NAME = '__Host-sa_sid';
/** Probes are never limited (ADR-P14). Matched on the path without the query string. */
const EXEMPT = /^\/api\/v1\/(?:health|ready)\/?$/;
const READ_METHODS = new Set(['GET', 'HEAD']);

export const sha256Hex = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

/** Same normalization as the login lookup, so `Alice ` and `alice` share one counter. */
export const normalizeLoginId = (value: string): string =>
  value.trim().normalize('NFC').toLowerCase();

@Injectable()
export class RateLimitService {
  constructor(
    private readonly store: RateLimitStore,
    @Inject(RATE_LIMIT_CONFIG) private readonly config: RateLimitConfig,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  isExempt(req: RlRequest): boolean {
    const path = (req.originalUrl ?? req.url ?? '').split('?')[0] ?? '';
    return req.method.toUpperCase() === 'OPTIONS' || EXEMPT.test(path);
  }

  hasSessionCookie(req: RlRequest): boolean {
    const value = req.cookies?.[SESSION_COOKIE_NAME];
    return typeof value === 'string' && value.length > 0;
  }

  classOf(req: RlRequest, meta: RateLimitMeta | undefined): RateLimitClass {
    return meta?.cls ?? (READ_METHODS.has(req.method.toUpperCase()) ? 'read' : 'write');
  }

  /** Login: per client IP, then per normalized login id; runs before the password is verified. */
  checkLogin(req: RlRequest, res: RlResponse): void {
    const ip = clientIp(req.ip);
    this.enforce(res, `login:ip:${ip}`, this.config.loginIp);
    const body = req.body as { login_id?: unknown } | undefined;
    if (typeof body?.login_id === 'string' && body.login_id.length > 0) {
      // Only a digest stays in memory, never the typed login id.
      const digest = sha256Hex(normalizeLoginId(body.login_id));
      this.enforce(res, `login:acct:${digest}`, this.config.loginAccount);
    }
  }

  /** Requests without a session cookie are counted per IP before authentication. */
  checkAnonymous(req: RlRequest, res: RlResponse, meta: RateLimitMeta | undefined): void {
    const cls = this.classOf(req, meta);
    this.enforce(res, `${cls}:ip:${clientIp(req.ip)}`, this.ruleOf(cls));
  }

  /** Requests with a session cookie, per IP, before the cookie is checked (forged-cookie floods). */
  checkCookieIp(req: RlRequest, res: RlResponse): void {
    this.enforce(res, `cookie:ip:${clientIp(req.ip)}`, this.config.cookieIp);
  }

  /** After the auth guard: per user (+ extra part), per IP if the cookie did not give a session. */
  checkUser(req: RlRequest, res: RlResponse, meta: RateLimitMeta | undefined): void {
    const cls = this.classOf(req, meta);
    const userId = req.session?.userId;
    const extra = meta?.extra?.(req);
    const who = userId === undefined ? `ip:${clientIp(req.ip)}` : `u:${userId}`;
    this.enforce(res, `${cls}:${who}${extra === undefined ? '' : `:${extra}`}`, this.ruleOf(cls));
  }

  private ruleOf(cls: RateLimitClass): Rule {
    switch (cls) {
      case 'login':
        return this.config.loginIp;
      case 'qr_scan':
        return this.config.qrScan;
      case 'ai_ask':
        return this.config.aiAsk;
      case 'write':
        return this.config.write;
      case 'read':
        return this.config.read;
    }
  }

  /** One answer for every key, so the client cannot tell whether the IP or the account tripped. */
  private enforce(res: RlResponse, key: string, rule: Rule): void {
    const result = this.store.hit(key, rule.limit, rule.windowMs, this.clock.now().getTime());
    if (result.allowed) return;
    res.setHeader('Retry-After', Math.max(1, Math.ceil(result.retryAfterMs / 1000)));
    throw new AppError(429, 'RATE_LIMITED', 'Quá nhiều yêu cầu, hãy thử lại sau');
  }
}

/**
 * One client address for the counters. An IPv6 user owns a whole /64, so the prefix is the key:
 * otherwise a client rotating addresses inside its /64 would get a fresh counter every time
 * (review R3-01). A missing address shares one key (fail closed).
 */
export function clientIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const v4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.split('::', 2);
  const front = head === '' ? [] : head.split(':');
  const back = ip.includes('::') && tail !== '' ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back]
    : front;
  return `${groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}
