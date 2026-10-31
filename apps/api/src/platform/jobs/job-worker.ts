import { Injectable, type OnModuleDestroy } from '@nestjs/common';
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

const MAX_TIMER_MS = 2_147_483_647;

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
export class JobWorker implements OnModuleDestroy {
  private readonly handlers = new Map<string, JobHandler>();
  private options: WorkerOptions = DEFAULTS;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly inFlight = new Set<Promise<unknown>>();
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
    if (this.handlers.size === 0) return 0; // nothing to claim: spare the pool a transaction
    const jobs = await this.tx.run((tx) =>
      this.queue.claim(tx, { workerId, kinds: [...this.handlers.keys()], limit: batch, leaseMs }),
    );
    if (jobs.length === 0) return 0;
    // Jobs run one after another, so the whole batch keeps its leases alive until each one ends;
    // otherwise a job still waiting its turn could expire and run twice.
    const pending = new Set(jobs);
    const beat = setInterval(
      () => {
        for (const job of pending) {
          void this.tx.run((tx) => this.queue.heartbeat(tx, job, leaseMs)).catch(() => undefined);
        }
      },
      // Node turns a delay above 2^31 - 1 ms into 1 ms; clamp so a long lease never beats every millisecond.
      Math.min(Math.max(leaseMs / 3, 1), MAX_TIMER_MS),
    );
    try {
      for (const job of jobs) {
        await this.process(job);
        pending.delete(job);
      }
    } finally {
      clearInterval(beat);
    }
    return jobs.length;
  }

  async reap(): Promise<{ requeued: number; dead: number }> {
    return this.tx.run((tx) => this.queue.reapExpired(tx));
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = (name: string, fn: () => Promise<unknown>, ms: number): void => {
      const tick = (): void => {
        if (!this.running) return;
        const pass = fn()
          .catch(() => undefined)
          .finally(() => {
            this.inFlight.delete(pass);
            if (this.running) this.timers.set(name, setTimeout(tick, ms));
          });
        this.inFlight.add(pass);
      };
      tick();
    };
    loop('poll', () => this.runOnce(), this.options.pollMs);
    loop('reap', () => this.reap(), this.options.reapMs);
  }

  /**
   * Stops polling and waits for the batch in progress, so its jobs end (done, failed or rolled back)
   * before the connection pool closes; nothing is left `running` until the lease expires.
   */
  async stop(): Promise<void> {
    this.running = false;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    await Promise.all(this.inFlight);
  }

  async onModuleDestroy(): Promise<void> {
    await this.stop();
  }

  private async process(job: ClaimedJob): Promise<void> {
    const handler = this.handlers.get(job.kind);
    if (!handler) return;
    try {
      // Handler writes and the completion share one transaction; a stale lease makes complete()
      // throw and everything the handler wrote rolls back.
      await this.tx.run(async (tx) => {
        const result = await handler(tx, job);
        await this.queue.complete(tx, job, result ?? undefined);
      });
    } catch (err) {
      if (err instanceof JobLeaseLostError) return; // someone else owns the job now
      const retryable = !(
        err instanceof JobFailedError ||
        (err instanceof AppError && err.status < 500)
      );
      await this.tx
        .run((tx) => this.queue.fail(tx, job, { error: safeError(err), retryable }))
        .catch((e: unknown) => {
          if (!(e instanceof JobLeaseLostError)) throw e;
        });
    }
  }
}

/**
 * `last_error` must stay free of data (DBML: sanitised, no PII). Driver and library messages can
 * quote row values, so only the error class and code are kept; a `JobFailedError` message is
 * written by the handler author for this column and is kept as is.
 */
export const safeError = (err: unknown): string => {
  if (err instanceof JobFailedError) return err.message.slice(0, 500);
  if (err instanceof AppError) return `AppError ${err.code}`;
  if (!(err instanceof Error)) return 'unknown error';
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && /^[0-9A-Z_]{1,40}$/.test(code)
    ? `${err.name} ${code}`
    : err.name;
};
