import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Observable } from 'rxjs';
import {
  RATE_LIMIT_KEY,
  type RateLimitMeta,
  RateLimitService,
  type RlRequest,
  type RlResponse,
} from './rate-limit.service';

/**
 * Per-user limits (write, read, qr_scan, ai_ask). An interceptor always runs after every guard,
 * so `req.session` is already set by the auth guard whatever the module registration order is.
 */
@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() === 'http') {
      const http = context.switchToHttp();
      const req = http.getRequest<RlRequest>();
      if (!this.limiter.isExempt(req) && this.limiter.hasSessionCookie(req)) {
        const meta = this.reflector.getAllAndOverride<RateLimitMeta | undefined>(RATE_LIMIT_KEY, [
          context.getHandler(),
          context.getClass(),
        ]);
        if (meta?.cls !== 'login') {
          this.limiter.checkUser(req, http.getResponse<RlResponse>(), meta);
        }
      }
    }
    return next.handle();
  }
}
