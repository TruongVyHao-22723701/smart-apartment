import { AppError } from '../errors/app-error';
import type { TxContext } from '../tx/tx-context';
import type { JobPayload } from './job-payload';

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'dead';

export interface EnqueueRequest {
  /** Handler key, for example `fee.generate` (DBML job_queue.kind, at most 50 characters). */
  kind: string;
  /** Ids only (D-022, no PII); validated by `assertIdOnlyPayload`. */
  payload: JobPayload;
  /**
   * Blocks a second job with the same key, also after the first is done (SEQ-F5). Include the slot
   * or period: `cronDedupeKey` for scheduled jobs, `fee.generate:{batch}:{version}:{chunk}` for chunks.
   */
  dedupeKey?: string;
  /** Default: now. */
  runAt?: Date;
  /** Makes this job a child; `getStatus` of the parent aggregates its children (SEQ-F1). */
  parentJobId?: string;
  /** Default 5. */
  maxAttempts?: number;
  /** The user who asked for the job; only that user may read it (api-contract §8.17). */
  requestedBy?: string;
}

export interface EnqueueResult {
  id: string;
  /**
   * false when `dedupeKey` matched an existing job (that job's id is returned). That job may belong
   * to another user, who alone can read it (§8.17): a use case seeing `created: false` answers with
   * the business state (or 409), never with this id (PROPOSAL, review L4-03).
   */
  created: boolean;
}

export interface ClaimRequest {
  /** Short name of this worker process (at most 20 characters), for diagnosis only. */
  workerId: string;
  /** Only these kinds are claimed. */
  kinds: readonly string[];
  limit: number;
  leaseMs: number;
}

/** A claimed job. `lease` is unique per claim and must be presented to complete or fail it. */
export interface ClaimedJob {
  id: string;
  kind: string;
  payload: JobPayload;
  parentJobId: string | null;
  /** 1 on the first run. */
  attempts: number;
  maxAttempts: number;
  lease: string;
}

/** Counters only, no PII (api-contract §8.17 `result`). */
export type JobResult = Record<string, number>;

export interface FailRequest {
  /** Sanitised message without PII; cut to 500 characters. */
  error: string;
  /**
   * false = business failure, never retried (`failed`). true = technical failure: retried with
   * backoff until `max_attempts`, then `dead`.
   */
  retryable: boolean;
}

export interface JobChildren {
  total: number;
  active: number;
  done: number;
  failed: number;
  dead: number;
}

/** What `GET /jobs/{id}` shows (PROPOSAL, api-contract §8.17 gives no body). */
export interface JobView {
  id: string;
  kind: string;
  /** For a parent: aggregate of its own state and its children. */
  status: JobStatus;
  result: JobResult | null;
  children: JobChildren;
  requestedBy: string | null;
  createdAt: Date;
  finishedAt: Date | null;
}

/** The lease no longer belongs to the caller: it expired and the job was reclaimed, or it ended. */
export class JobLeaseLostError extends AppError {
  constructor(readonly jobId: string) {
    super(409, 'JOB_LEASE_LOST', 'Job không còn thuộc worker này', `job ${jobId}`);
    this.name = 'JobLeaseLostError';
  }
}

/** A handler throws this for a business failure that must not be retried (status `failed`). */
export class JobFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JobFailedError';
  }
}

/**
 * Port of the background queue (sequence-detailed §3). Every method runs in the caller's
 * transaction, so enqueueing and finishing a job commit or roll back with the business change.
 * PoC-2 outcome: implemented on `job_queue` with SKIP LOCKED (`PgJobQueue`).
 */
export abstract class JobQueuePort {
  abstract enqueue(tx: TxContext, request: EnqueueRequest): Promise<EnqueueResult>;

  /** Moves due jobs to `running` for `leaseMs` and counts the attempt. Concurrent claims never overlap. */
  abstract claim(tx: TxContext, request: ClaimRequest): Promise<ClaimedJob[]>;

  /** Extends the lease. Throws `JobLeaseLostError` when the claim is no longer the current one. */
  abstract heartbeat(tx: TxContext, job: ClaimedJob, leaseMs: number): Promise<void>;

  /** Marks the job done. Throws `JobLeaseLostError` when the claim is stale: roll the transaction back. */
  abstract complete(tx: TxContext, job: ClaimedJob, result?: JobResult): Promise<void>;

  /** Records a failure. Throws `JobLeaseLostError` when the claim is stale. */
  abstract fail(tx: TxContext, job: ClaimedJob, request: FailRequest): Promise<void>;

  /** Gives jobs whose lease expired back to the queue, or marks them `dead` after the last attempt. */
  abstract reapExpired(tx: TxContext): Promise<{ requeued: number; dead: number }>;

  /** null when the job does not exist. */
  abstract getStatus(tx: TxContext, id: string): Promise<JobView | null>;
}
