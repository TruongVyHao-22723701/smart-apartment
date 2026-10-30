import { Injectable } from '@nestjs/common';
import { AppError } from '../errors/app-error';
import { TxRunner, type TxContext } from '../tx/tx-context';
import {
  type ClaimedJob,
  JobFailedError,
  JobLeaseLostError,
  JobQueuePort,
  type JobResult,
} from './job-queue.port';

/** Runs inside the same transaction that completes the job, so business writes and `done` commit together. */
export type JobHandler = (tx: TxContext, job: ClaimedJob) => Promise<JobResult | void>;

export interface WorkerOptions {
  workerId: string;
  leaseMs: number;
  batch: number;
  pollMs: number;
  reapMs: number;
}

const DEFAULTS: WorkerOptions = {
  workerId: 'worker',
  leaseMs: 60_000,
  batch: 5,
  pollMs: 1_000,
  reapMs: 15_000,
};

/**
 * Polling worker and reaper (sequence-detailed §3). Handlers must be idempotent: a job can run
 * again after a crash. `runOnce`/`reap` are public so tests drive it without timers.
 */
@Injectable()
export class JobWorker {
  private readonly handlers = new Map<string, JobHandler>();
  private options: WorkerOptions = DEFAULTS;
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(
    private readonly queue: JobQueuePort,
    private readonly tx: TxRunner,
  ) {}

  register(kind: string, handler: JobHandler): void {
    this.handlers.set(kind, handler);
  }

  configure(options: Partial<WorkerOptions>): void {
    this.options = { ...this.options, ...options };
  }

  /** Claims due jobs of the registered kinds and runs them; returns how many were processed. */
  async runOnce(): Promise<number> {
    const { workerId, leaseMs, batch } = this.options;
    const jobs = await this.tx.run((tx) =>
      this.queue.claim(tx, { workerId, kinds: [...this.handlers.keys()], limit: batch, leaseMs }),
    );
    for (const job of jobs) await this.process(job);
    return jobs.length;
  }

  async reap(): Promise<{ requeued: number; dead: number }> {
    return this.tx.run((tx) => this.queue.reapExpired(tx));
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = (fn: () => Promise<unknown>, ms: number): void => {
      const tick = (): void => {
        if (!this.running) return;
        fn()
          .catch(() => undefined)
          .finally(() => {
            if (this.running) this.timers.push(setTimeout(tick, ms));
          });
      };
      tick();
    };
    loop(() => this.runOnce(), this.options.pollMs);
    loop(() => this.reap(), this.options.reapMs);
  }

  stop(): void {
    this.running = false;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  private async process(job: ClaimedJob): Promise<void> {
    const handler = this.handlers.get(job.kind);
    if (!handler) return;
    const beat = setInterval(
      () =>
        void this.tx
          .run((tx) => this.queue.heartbeat(tx, job, this.options.leaseMs))
          .catch(() => undefined),
      Math.max(this.options.leaseMs / 3, 1),
    );
    try {
      // Handler writes and the completion share one transaction; a stale lease makes complete()
      // throw and everything the handler wrote rolls back.
      await this.tx.run(async (tx) => {
        const result = await handler(tx, job);
        await this.queue.complete(tx, job, result ?? undefined);
      });
    } catch (err) {
      if (err instanceof JobLeaseLostError) return; // someone else owns the job now
      const retryable = !(err instanceof JobFailedError || err instanceof AppError);
      const error = err instanceof Error ? err.message : 'unknown error';
      await this.tx
        .run((tx) => this.queue.fail(tx, job, { error, retryable }))
        .catch((e: unknown) => {
          if (!(e instanceof JobLeaseLostError)) throw e;
        });
    } finally {
      clearInterval(beat);
    }
  }
}
