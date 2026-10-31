import { Module } from '@nestjs/common';
import { JobScheduler } from './job-scheduler';
import { JobWorker } from './job-worker';
import { JobQueuePort } from './job-queue.port';
import { JobsController } from './jobs.controller';
import { PgJobQueue } from './pg-job-queue';

/**
 * Job queue behind `JobQueuePort` (PoC-2: SKIP LOCKED on job_queue). The worker and the scheduler
 * are started by `main.ts` only, so tests and scripts that build the app run no background loop.
 * Keep this module non-global: Nest destroys global modules last, so the worker and the scheduler
 * stop before `DbModule` ends the pool (review L2-05, asserted in job-scheduler.test).
 */
@Module({
  controllers: [JobsController],
  providers: [{ provide: JobQueuePort, useClass: PgJobQueue }, JobWorker, JobScheduler],
  exports: [JobQueuePort, JobWorker, JobScheduler],
})
export class JobsModule {}
