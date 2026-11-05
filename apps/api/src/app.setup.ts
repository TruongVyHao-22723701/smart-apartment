import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { Logger } from 'nestjs-pino';
import { trustProxyFromEnv } from './platform/ratelimit/rate-limit.config';
import { createValidationPipe } from './platform/errors/validation';
import { ProblemFilter } from './platform/errors/problem.filter';

export const API_PREFIX = 'api/v1';

/** Settings shared by main.ts and the integration tests. */
export function configureApp(app: INestApplication, env: NodeJS.ProcessEnv = process.env): void {
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);
  // `req.ip` is the socket address unless TRUST_PROXY names the proxy hops (Caddy in the demo):
  // rate limits and login-attempt hashes depend on it. Default off, so a spoofed X-Forwarded-For is ignored.
  (app.getHttpAdapter().getInstance() as { set(key: string, value: unknown): void }).set(
    'trust proxy',
    trustProxyFromEnv(env),
  );
  // Baseline security headers (nosniff, frame-ancestors, HSTS, …) on every response.
  app.use(helmet());
  // API responses (including validation/guard errors) must never persist in a browser cache.
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Reads the session cookie (__Host-sa_sid); unsigned, the value is a random token.
  app.use(cookieParser());
  app.useGlobalFilters(new ProblemFilter(app.get(Logger)));
  app.useGlobalPipes(createValidationPipe());
}
