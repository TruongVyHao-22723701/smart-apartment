import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { JobScheduler } from './platform/jobs/job-scheduler';
import { JobWorker } from './platform/jobs/job-worker';

// Outside a container, read the git-ignored repo .env; variables already set win.
const envFile = resolve(__dirname, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function bootstrap(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required (run npm run env:init)');

  const app = await NestFactory.create(AppModule.forRoot({ databaseUrl }), {
    bufferLogs: true,
    // The SePay webhook HMAC is computed over the exact bytes received (PAY-01).
    rawBody: true,
  });
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1');

  // Background jobs share the HTTP pool until S06-4 (L4-18). Both stop on shutdown before the pool closes.
  const worker = app.get(JobWorker);
  worker.configure({ workerId: `api-${process.pid}`.slice(0, 20) });
  worker.start();
  app.get(JobScheduler).start();
}

void bootstrap();
