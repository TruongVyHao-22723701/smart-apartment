import { type MiddlewareConsumer, type NestModule, Module, RequestMethod } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { RATE_LIMIT_CONFIG, rateLimitConfigFromEnv } from './rate-limit.config';
import { PreAuthRateLimitMiddleware } from './rate-limit.middleware';
import { RateLimitInterceptor } from './rate-limit.interceptor';
import { RateLimitService } from './rate-limit.service';
import { InProcessRateLimitStore, RateLimitStore } from './rate-limit.store';

/** Rate limiting (ADR-P13, T08-L0B-3). Needs the global `Clock` (PlatformModule). */
@Module({
  providers: [
    { provide: RATE_LIMIT_CONFIG, useFactory: () => rateLimitConfigFromEnv() },
    { provide: RateLimitStore, useClass: InProcessRateLimitStore },
    RateLimitService,
    PreAuthRateLimitMiddleware,
    { provide: APP_INTERCEPTOR, useClass: RateLimitInterceptor },
  ],
  exports: [RateLimitService, RateLimitStore, RATE_LIMIT_CONFIG],
})
export class RateLimitModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Middleware always runs before guards: the IP / login-id limits come first by construction.
    consumer
      .apply(PreAuthRateLimitMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
