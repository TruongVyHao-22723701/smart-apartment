import { Injectable, type NestMiddleware, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import {
  RATE_LIMIT_KEY,
  type RateLimitMeta,
  RateLimitService,
  type RlRequest,
  type RlResponse,
} from './rate-limit.service';

const join = (...parts: string[]): string =>
  '/' +
  parts
    .map((p) => p.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');

/**
 * Pre-authentication limits. Nest runs middleware before every guard, so the order against the
 * auth guard does not depend on how modules are registered. It counts
 *  - `@RateLimit('login')` handlers by client IP and by normalized login id (before argon2 runs),
 *  - every other request that carries no session cookie, by IP (class by method: read/write),
 *  - every request that carries one, by IP in a looser bucket (a forged cookie is rejected by the
 *    auth guard before the per-user count, so it would otherwise not be counted at all).
 * Requests with a session are counted per user afterwards by the interceptor (needs `req.session`).
 * A 429 thrown here goes through the same exception filter as any other error.
 */
@Injectable()
export class PreAuthRateLimitMiddleware implements NestMiddleware {
  private loginRoutes?: Map<string, string[]>;

  constructor(
    private readonly limiter: RateLimitService,
    private readonly modules: ModulesContainer,
  ) {}

  use(req: RlRequest, res: RlResponse, next: (error?: unknown) => void): void {
    try {
      if (!this.limiter.isExempt(req)) {
        if (this.isLoginRoute(req)) this.limiter.checkLogin(req, res);
        else if (!this.limiter.hasSessionCookie(req)) {
          this.limiter.checkAnonymous(req, res, undefined);
        } else this.limiter.checkCookieIp(req, res);
      }
      next();
    } catch (error) {
      next(error);
    }
  }

  private isLoginRoute(req: RlRequest): boolean {
    this.loginRoutes ??= this.discover();
    const suffixes = this.loginRoutes.get(req.method.toUpperCase());
    if (!suffixes) return false;
    // Express matches routes case-insensitively, so `/Auth/Login` must not skip the login limit.
    const path = join((req.originalUrl ?? req.url ?? '').split('?')[0] ?? '').toLowerCase();
    return suffixes.some((suffix) => path.endsWith(suffix));
  }

  /** Handlers marked `@RateLimit('login')`, as `METHOD -> route suffixes` (controller + method path). */
  private discover(): Map<string, string[]> {
    const found = new Map<string, string[]>();
    for (const mod of this.modules.values()) {
      for (const controller of mod.controllers.values()) {
        const type = controller.metatype as (new () => object) | null;
        if (!type) continue;
        const base = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
        for (const name of Object.getOwnPropertyNames(type.prototype)) {
          // Read the descriptor, never the property: a getter on the prototype would run here.
          const handler: unknown = Object.getOwnPropertyDescriptor(type.prototype, name)?.value;
          if (typeof handler !== 'function') continue;
          const meta = Reflect.getMetadata(RATE_LIMIT_KEY, handler) as RateLimitMeta | undefined;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
          if (meta?.cls !== 'login' || method === undefined) continue;
          const path = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
          const verb = RequestMethod[method] ?? 'GET';
          found.set(verb, [...(found.get(verb) ?? []), join(base, path).toLowerCase()]);
        }
      }
    }
    return found;
  }
}
