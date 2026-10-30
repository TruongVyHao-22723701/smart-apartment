import { Module } from '@nestjs/common';
import { JobWorker } from './job-worker';
import { JobQueuePort } from './job-queue.port';
import { JobsController } from './jobs.controller';
import { PgJobQueue } from './pg-job-queue';

/** Job queue behind `JobQueuePort` (PoC-2: SKIP LOCKED on job_queue). The worker is not started here. */
@Module({
  controllers: [JobsController],
  providers: [{ provide: JobQueuePort, useClass: PgJobQueue }, JobWorker],
  exports: [JobQueuePort, JobWorker],
})
export class JobsModule {}
