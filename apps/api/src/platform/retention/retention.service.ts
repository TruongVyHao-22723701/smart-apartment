import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { IdempotencyService, requestHash } from '../idempotency/idempotency.service';
import { JobQueuePort } from '../jobs/job-queue.port';
import { JobScheduler } from '../jobs/job-scheduler';
import { JobWorker } from '../jobs/job-worker';
import { TxRunner } from '../tx/tx-context';
import { RetentionDatabase } from './retention.database';
import { RetentionRegistry } from './retention.registry';

@Injectable()
export class RetentionService implements OnModuleInit {
  constructor(
    private readonly database: RetentionDatabase,
    private readonly registry: RetentionRegistry,
    private readonly queue: JobQueuePort,
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    private readonly tx: TxRunner,
    private readonly audit: AuditService,
    private readonly idem: IdempotencyService,
  ) {}
  onModuleInit(): void {
    this.worker.register('retention.sweep', async (tx, job) => {
      this.database.requireConfigured();
      const view = await this.queue.getStatus(tx, job.id);
      const actorUserId = view?.requestedBy ?? null;
      // A durable attempt is recorded BEFORE crossing to the least-privilege connection. That
      // connection cannot write audit/job tables. On retry, handlers safely resume after marks
      // committed by a previous attempt; the completion audit and job done share the worker tx.
      await this.tx.run((auditTx) =>
        this.audit.record(auditTx, {
          actorUserId,
          action: 'retention.run',
          objectType: 'job_queue',
          objectId: job.id,
          after: { phase: 'started' },
        }),
      );
      const result = await this.registry.sweep(this.database.cutoff());
      await this.audit.record(tx, {
        actorUserId,
        action: 'retention.run',
        objectType: 'job_queue',
        objectId: job.id,
        after: { phase: 'completed', ...result },
      });
      return { ...result };
    });
    if (this.database.configured)
      this.scheduler.register({ kind: 'retention.sweep', every: 'day', offsetMinutes: 120 });
    else
      new Logger(RetentionService.name).warn(
        'Retention chưa cấu hình; lịch dọn dẹp chưa được đăng ký',
      );
  }
  async enqueue(userId: string, key: string): Promise<{ job_id: string }> {
    this.database.requireConfigured();
    return this.tx.run(async (tx) => {
      const claim = await this.idem.claim(tx, {
        key,
        userId,
        endpoint: 'POST /retention/run',
        requestHash: requestHash({}),
      });
      if (claim.kind === 'replay') return claim.body as { job_id: string };
      const job = await this.queue.enqueue(tx, {
        kind: 'retention.sweep',
        payload: { requested_by: userId },
        requestedBy: userId,
      });
      const result = { job_id: job.id };
      await this.idem.complete(tx, key, 202, result);
      return { ...result };
    });
  }
}
