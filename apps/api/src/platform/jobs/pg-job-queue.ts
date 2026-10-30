import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { Clock } from '../clock/clock';
import { AppError } from '../errors/app-error';
import type { TxContext } from '../tx/tx-context';
import { assertIdOnlyPayload, type JobPayload } from './job-payload';
import {
  type ClaimRequest,
  type ClaimedJob,
  type EnqueueRequest,
  type EnqueueResult,
  type FailRequest,
  type JobChildren,
  JobLeaseLostError,
  JobQueuePort,
  type JobResult,
  type JobStatus,
  type JobView,
} from './job-queue.port';
import { backoffMs } from './retry';

const DEFAULT_MAX_ATTEMPTS = 5;
const MAX_ERROR = 500;
const ID = /^[0-9]{1,18}$/;

/** Parent status from its own row and its children (api-contract §8.17, SEQ-F1). One level deep. */
export function aggregateStatus(own: JobStatus, children: JobChildren): JobStatus {
  if (own !== 'done' || children.total === 0) return own;
  if (children.active > 0) return 'running';
  if (children.dead > 0) return 'dead';
  if (children.failed > 0) return 'failed';
  return 'done';
}

function sumResults(results: readonly (JobResult | null)[]): JobResult | null {
  const sum: JobResult = {};
  let any = false;
  for (const result of results) {
    if (!result) continue;
    any = true;
    for (const [key, value] of Object.entries(result)) {
      if (typeof value === 'number') sum[key] = (sum[key] ?? 0) + value;
    }
  }
  return any ? sum : null;
}

/**
 * `job_queue` implementation of the port (sequence-detailed §3): claim with FOR UPDATE SKIP LOCKED,
 * a lease per claim in `locked_by`/`locked_until`, finish only while the lease is still ours.
 * Time comes from the Clock, never from the database, so tests can move it.
 */
@Injectable()
export class PgJobQueue extends JobQueuePort {
  constructor(private readonly clock: Clock) {
    super();
  }

  async enqueue(tx: TxContext, request: EnqueueRequest): Promise<EnqueueResult> {
    if (request.kind.length === 0 || request.kind.length > 50) {
      throw new AppError(500, 'JOB_REQUEST_INVALID', 'Job không hợp lệ', 'kind length');
    }
    if (request.dedupeKey !== undefined && request.dedupeKey.length > 150) {
      throw new AppError(500, 'JOB_REQUEST_INVALID', 'Job không hợp lệ', 'dedupeKey length');
    }
    const maxAttempts = request.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 20) {
      throw new AppError(500, 'JOB_REQUEST_INVALID', 'Job không hợp lệ', 'maxAttempts');
    }
    if (request.parentJobId !== undefined && !ID.test(request.parentJobId)) {
      throw new AppError(500, 'JOB_REQUEST_INVALID', 'Job không hợp lệ', 'parentJobId');
    }

    const payload: Record<string, unknown> = { ...request.payload };
    let requestedBy = request.requestedBy;
    if (requestedBy === undefined && request.parentJobId !== undefined) {
      // A child belongs to whoever asked for the parent, so that user can poll it too.
      const parent = await tx.db
        .selectFrom('job_queue')
        .select('payload')
        .where('id', '=', request.parentJobId)
        .executeTakeFirst();
      const inherited = (parent?.payload as { requested_by?: unknown } | undefined)?.requested_by;
      if (typeof inherited === 'string') requestedBy = inherited;
    }
    if (requestedBy !== undefined) payload.requested_by = requestedBy;
    assertIdOnlyPayload(payload);

    const now = this.clock.now();
    const inserted = await tx.db
      .insertInto('job_queue')
      .values({
        kind: request.kind,
        payload: JSON.stringify(payload),
        parent_job_id: request.parentJobId ?? null,
        dedupe_key: request.dedupeKey ?? null,
        run_at: request.runAt ?? now,
        max_attempts: maxAttempts,
        created_at: now,
        updated_at: now,
      })
      // Waits for a concurrent transaction holding the same key, then does nothing if it committed.
      .onConflict((oc) => oc.column('dedupe_key').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (inserted) return { id: inserted.id, created: true };

    const existing = await tx.db
      .selectFrom('job_queue')
      .select(['id', 'kind', 'parent_job_id'])
      .where('dedupe_key', '=', request.dedupeKey ?? '')
      .executeTakeFirstOrThrow();
    // A key reused for other work is a programming error, not a duplicate to swallow.
    if (
      existing.kind !== request.kind ||
      existing.parent_job_id !== (request.parentJobId ?? null)
    ) {
      throw new AppError(500, 'JOB_DEDUPE_CONFLICT', 'Job không hợp lệ', 'dedupe key reused');
    }
    return { id: existing.id, created: false };
  }

  async claim(tx: TxContext, request: ClaimRequest): Promise<ClaimedJob[]> {
    if (request.kinds.length === 0 || request.limit < 1) return [];
    if (request.workerId.length === 0 || request.workerId.length > 20) {
      throw new AppError(500, 'JOB_REQUEST_INVALID', 'Job không hợp lệ', 'workerId length');
    }
    const now = this.clock.now();
    const rows = await tx.db
      .updateTable('job_queue')
      .set({
        status: 'running',
        attempts: sql<number>`attempts + 1`,
        // One token per row and per claim: a later claim of the same job gets another one.
        locked_by: sql<string>`${request.workerId} || ':' || gen_random_uuid()::text`,
        locked_until: new Date(now.getTime() + request.leaseMs),
        updated_at: now,
      })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('job_queue')
          .select('id')
          .where('status', '=', 'queued')
          .where('run_at', '<=', now)
          .where('kind', 'in', [...request.kinds])
          .orderBy('run_at')
          .orderBy('id')
          .limit(request.limit)
          .forUpdate()
          .skipLocked(),
      )
      .returning([
        'id',
        'kind',
        'payload',
        'parent_job_id',
        'attempts',
        'max_attempts',
        'locked_by',
      ])
      .execute();
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      payload: row.payload as JobPayload,
      parentJobId: row.parent_job_id,
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
      lease: row.locked_by!,
    }));
  }

  async heartbeat(tx: TxContext, job: ClaimedJob, leaseMs: number): Promise<void> {
    const now = this.clock.now();
    const result = await tx.db
      .updateTable('job_queue')
      .set({ locked_until: new Date(now.getTime() + leaseMs), updated_at: now })
      .where('id', '=', job.id)
      .where('status', '=', 'running')
      .where('locked_by', '=', job.lease)
      .executeTakeFirst();
    if (result.numUpdatedRows === 0n) throw new JobLeaseLostError(job.id);
  }

  async complete(tx: TxContext, job: ClaimedJob, result?: JobResult): Promise<void> {
    const now = this.clock.now();
    const updated = await tx.db
      .updateTable('job_queue')
      .set({
        status: 'done',
        result: result === undefined ? null : JSON.stringify(result),
        last_error: null,
        locked_by: null,
        locked_until: null,
        finished_at: now,
        updated_at: now,
      })
      .where('id', '=', job.id)
      .where('status', '=', 'running')
      .where('locked_by', '=', job.lease)
      .executeTakeFirst();
    // 0 rows = the lease expired and the job was reclaimed (or finished): the caller's transaction,
    // which holds the business writes of this run, must roll back.
    if (updated.numUpdatedRows === 0n) throw new JobLeaseLostError(job.id);
  }

  async fail(tx: TxContext, job: ClaimedJob, request: FailRequest): Promise<void> {
    const now = this.clock.now();
    const exhausted = job.attempts >= job.maxAttempts;
    const status: JobStatus = !request.retryable ? 'failed' : exhausted ? 'dead' : 'queued';
    const finished = status !== 'queued';
    const updated = await tx.db
      .updateTable('job_queue')
      .set({
        status,
        last_error: request.error.slice(0, MAX_ERROR),
        locked_by: null,
        locked_until: null,
        finished_at: finished ? now : null,
        updated_at: now,
        ...(finished ? {} : { run_at: new Date(now.getTime() + backoffMs(job.attempts)) }),
      })
      .where('id', '=', job.id)
      .where('status', '=', 'running')
      .where('locked_by', '=', job.lease)
      .executeTakeFirst();
    if (updated.numUpdatedRows === 0n) throw new JobLeaseLostError(job.id);
  }

  async reapExpired(tx: TxContext): Promise<{ requeued: number; dead: number }> {
    const now = this.clock.now();
    const expired = (
      eb: import('kysely').ExpressionBuilder<import('../db/schema').DB, 'job_queue'>,
    ) => eb.and([eb('status', '=', 'running'), eb('locked_until', '<', now)]);

    // Out of attempts: dead. attempts counts claims, so a job that keeps killing its worker ends here.
    const dead = await tx.db
      .updateTable('job_queue')
      .set({
        status: 'dead',
        last_error: 'lease expired',
        locked_by: null,
        locked_until: null,
        finished_at: now,
        updated_at: now,
      })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('job_queue')
          .select('id')
          .where(expired)
          .where('attempts', '>=', sql<number>`max_attempts`)
          .forUpdate()
          .skipLocked(),
      )
      .where(expired)
      .executeTakeFirst();

    // Otherwise queued again after min(30 s * 2^(attempts-1), 1 h) (no jitter in SQL).
    const requeued = await tx.db
      .updateTable('job_queue')
      .set({
        status: 'queued',
        last_error: 'lease expired',
        locked_by: null,
        locked_until: null,
        run_at: sql<Date>`${now}::timestamptz + LEAST(30 * power(2, LEAST(attempts - 1, 20)), 3600) * interval '1 second'`,
        updated_at: now,
      })
      .where('id', 'in', (eb) =>
        eb.selectFrom('job_queue').select('id').where(expired).forUpdate().skipLocked(),
      )
      .where(expired)
      .executeTakeFirst();
    return { requeued: Number(requeued.numUpdatedRows), dead: Number(dead.numUpdatedRows) };
  }

  async getStatus(tx: TxContext, id: string): Promise<JobView | null> {
    if (!ID.test(id)) return null;
    const job = await tx.db
      .selectFrom('job_queue')
      .select(['id', 'kind', 'status', 'payload', 'result', 'created_at', 'finished_at'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (!job) return null;

    const children: JobChildren = { total: 0, active: 0, done: 0, failed: 0, dead: 0 };
    const counts = await tx.db
      .selectFrom('job_queue')
      .select(['status', (eb) => eb.fn.countAll<string>().as('n')])
      .where('parent_job_id', '=', id)
      .groupBy('status')
      .execute();
    for (const { status, n } of counts) {
      const count = Number(n);
      children.total += count;
      if (status === 'queued' || status === 'running') children.active += count;
      else children[status] += count;
    }
    const childResults =
      children.total === 0
        ? []
        : await tx.db
            .selectFrom('job_queue')
            .select('result')
            .where('parent_job_id', '=', id)
            .where('result', 'is not', null)
            .execute();

    const requestedBy = (job.payload as { requested_by?: unknown }).requested_by;
    return {
      id: job.id,
      kind: job.kind,
      status: aggregateStatus(job.status, children),
      result: sumResults([
        job.result as JobResult | null,
        ...childResults.map((r) => r.result as JobResult),
      ]),
      children,
      requestedBy: typeof requestedBy === 'string' ? requestedBy : null,
      createdAt: job.created_at,
      finishedAt: job.finished_at,
    };
  }
}
