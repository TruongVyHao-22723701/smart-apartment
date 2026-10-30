import type { INestApplication } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { ProblemFilter } from './platform/errors/problem.filter';

export const API_PREFIX = 'api/v1';

/** Settings shared by main.ts and the integration tests. */
export function configureApp(app: INestApplication): void {
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new ProblemFilter(app.get(Logger)));
}
