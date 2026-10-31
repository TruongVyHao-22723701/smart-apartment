import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { createValidationPipe } from './platform/errors/validation';
import { ProblemFilter } from './platform/errors/problem.filter';

export const API_PREFIX = 'api/v1';

/** Settings shared by main.ts and the integration tests. */
export function configureApp(app: INestApplication): void {
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);
  // Baseline security headers (nosniff, frame-ancestors, HSTS, …) on every response.
  app.use(helmet());
  // Reads the session cookie (__Host-sa_sid); unsigned, the value is a random token.
  app.use(cookieParser());
  app.useGlobalFilters(new ProblemFilter(app.get(Logger)));
  app.useGlobalPipes(createValidationPipe());
}
