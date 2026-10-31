import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AppError,
  AuditService,
  Clock,
  FixedClock,
  JobFailedError,
  JobLeaseLostError,
  JobQueuePort,
  JobWorker,
  PlatformModule,
  TxRunner,
  assertIdOnlyPayload,
  cronDedupeKey,
} from '../../../src/platform';
import { DbModule } from '../../../src/platform/db/db.module';
import { ProblemFilter } from '../../../src/platform/errors/problem.filter';
import { aggregateStatus } from '../../../src/platform/jobs/pg-job-queue';
import { backoffMs } from '../../../src/platform/jobs/retry';
import { runChunkBenchmark } from './chunk-bench';
import { appUrl, hasDb, ownerUrl, sqlState } from '../../db/db-urls';

// PoC-2 (plan §5.3, T08-L0A-4): the job queue behind JobQueuePort, against a real PostgreSQL.
// Decision: pg-boss 12.38.0 was evaluated and not adopted; this is the SKIP LOCKED fallback.
const INSUFFICIENT_PRIVILEGE = '42501';
const LEASE = 60_000;
const BACKOFF_PAST = 2 * 60 * 60_000; // beyond any retry delay

describe.skipIf(!hasDb)('job queue (PoC-2)', { timeout: 30_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  const run = randomUUID().slice(0, 8);
  const kind = (name: string): string => `test.${run}.${name}`;
  let app: INestApplication;
  let owner: Pool;
  let queue: JobQueuePort;
  let worker: JobWorker;
  let txr: TxRunner;
  let audit: AuditService;

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    const moduleRef = await Test.createTestingModule({
      imports: [DbModule.forRoot(appUrl!), PlatformModule],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    // Stand-in for AuthGuard: the caller is named by a test header.
    app.use(
      (
        req: { headers: Record<string, string>; session?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        const userId = req.headers['x-test-user'];
        if (userId) req.session = { userId };
        next();
      },
    );
    app.useGlobalFilters(new ProblemFilter({ log() {}, error() {}, warn() {} }));
    await app.init();
    queue = app.get(JobQueuePort);
    worker = app.get(JobWorker);
    txr = app.get(TxRunner);
    audit = app.get(AuditService);
  });

  afterAll(async () => {
    await worker.stop();
    await owner.query(`DELETE FROM job_queue WHERE kind LIKE $1 AND parent_job_id IS NOT NULL`, [
      `test.${run}.%`,
    ]);
    await owner.query(`DELETE FROM job_queue WHERE kind LIKE $1`, [`test.${run}.%`]);
    await owner
      .query(`DELETE FROM audit_log WHERE correlation_id LIKE $1`, [`jq${run}%`])
      .catch(() => undefined);
    await app.close();
    await owner.end();
  });

  const enqueue = (k: string, extra: Record<string, unknown> = {}) =>
    txr.run((tx) => queue.enqueue(tx, { kind: k, payload: { order_id: 1 }, ...extra }));
  const claim = (k: string, workerId = 'w1', limit = 5) =>
    txr.run((tx) => queue.claim(tx, { workerId, kinds: [k], limit, leaseMs: LEASE }));
  const row = async (id: string) =>
    (await owner.query('SELECT * FROM job_queue WHERE id = $1', [id])).rows[0];

  it('1: the table belongs to sa_owner; sa_app runs the queue with DML only', async () => {
    const { rows } = await owner.query(
      `SELECT r.rolname FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE c.relname = 'job_queue'`,
    );
    expect(rows[0].rolname).toBe('sa_owner');
    const app_ = new Pool({ connectionString: appUrl });
    try {
      expect((await app_.query('SELECT current_user AS u')).rows[0].u).toBe('sa_app');
      expect(await sqlState(() => app_.query('ALTER TABLE job_queue ADD COLUMN x int'))).toBe(
        INSUFFICIENT_PRIVILEGE,
      );
      expect(await sqlState(() => app_.query('DELETE FROM job_queue'))).toBe(
        INSUFFICIENT_PRIVILEGE,
      );
    } finally {
      await app_.end();
    }
    const job = await enqueue(kind('dml'));
    const claimed = (await claim(kind('dml')))[0]!;
    expect(claimed.id).toBe(job.id);
    await txr.run((tx) => queue.complete(tx, claimed));
  });

  describe('2: enqueue and complete share the business transaction', () => {
    it('rollback leaves no job', async () => {
      const k = kind('rb-enqueue');
      await expect(
        txr.run(async (tx) => {
          await queue.enqueue(tx, { kind: k, payload: { order_id: 1 } });
          throw new Error('business failure');
        }),
      ).rejects.toThrow('business failure');
      expect((await owner.query('SELECT 1 FROM job_queue WHERE kind = $1', [k])).rowCount).toBe(0);
    });

    it('rollback leaves the job running and its business write absent', async () => {
      const k = kind('rb-complete');
      const marker = `jq${run}a`;
      await enqueue(k);
      const job = (await claim(k))[0]!;
      await expect(
        txr.run(async (tx) => {
          await audit.record(tx, {
            actorUserId: null,
            action: 'test.job',
            objectType: 'test',
            correlationId: marker,
          });
          await queue.complete(tx, job);
          throw new Error('fail after complete');
        }),
      ).rejects.toThrow();
      expect((await row(job.id)).status).toBe('running');
      expect(
        (await owner.query('SELECT 1 FROM audit_log WHERE correlation_id = $1', [marker])).rowCount,
      ).toBe(0);
    });

    it('the worker commits handler writes and done together, or neither', async () => {
      const ok = kind('w-ok');
      const bad = kind('w-bad');
      const biz = kind('w-biz');
      const mOk = `jq${run}ok`;
      const mBad = `jq${run}bad`;
      const mBiz = `jq${run}biz`;
      const idOk = (await enqueue(ok)).id;
      const idBad = (await enqueue(bad)).id;
      const idBiz = (await enqueue(biz)).id;
      const write =
        (marker: string) => async (tx: Parameters<Parameters<typeof worker.register>[1]>[0]) =>
          audit.record(tx, {
            actorUserId: null,
            action: 'test.job',
            objectType: 'test',
            correlationId: marker,
          });
      worker.register(ok, async (tx) => {
        await write(mOk)(tx);
        return { issued: 3 };
      });
      worker.register(bad, async (tx) => {
        await write(mBad)(tx);
        throw new Error('technical failure');
      });
      worker.register(biz, async (tx) => {
        await write(mBiz)(tx);
        throw new JobFailedError('BATCH_REVOKED');
      });
      await worker.runOnce();

      expect(await row(idOk)).toMatchObject({ status: 'done', result: { issued: 3 } });
      expect(await row(idBad)).toMatchObject({
        status: 'queued',
        attempts: 1,
        last_error: 'Error', // raw messages are not stored (review L4-02)
      });
      expect(await row(idBiz)).toMatchObject({ status: 'failed', attempts: 1 });
      const count = async (m: string) =>
        (await owner.query('SELECT 1 FROM audit_log WHERE correlation_id = $1', [m])).rowCount;
      expect([await count(mOk), await count(mBad), await count(mBiz)]).toEqual([1, 0, 0]);
    });
  });

  describe('3 and 4: lease, reaper, late completion', () => {
    it('a killed worker loses the job after the lease; its late completion is rejected', async () => {
      const k = kind('lease');
      const { id } = await enqueue(k, { maxAttempts: 3 });
      const a = (await claim(k, 'workerA'))[0]!;
      expect(a.attempts).toBe(1);
      // Worker A is "killed": it never completes or heartbeats. Nothing to reap before the lease ends.
      expect(await txr.run((tx) => queue.reapExpired(tx))).toEqual({ requeued: 0, dead: 0 });

      clock.advance(LEASE + 1);
      const reaped = await txr.run((tx) => queue.reapExpired(tx));
      expect(reaped.requeued).toBeGreaterThanOrEqual(1);
      expect(await row(id)).toMatchObject({ status: 'queued', last_error: 'lease expired' });

      clock.advance(BACKOFF_PAST);
      const b = (await claim(k, 'workerB'))[0]!;
      expect(b.id).toBe(id);
      expect(b.attempts).toBe(2);
      expect(b.lease).not.toBe(a.lease);

      // A wakes up and tries to finish: refused, and its business write rolls back with it.
      const marker = `jq${run}late`;
      await expect(
        txr.run(async (tx) => {
          await audit.record(tx, {
            actorUserId: null,
            action: 'test.job',
            objectType: 'test',
            correlationId: marker,
          });
          await queue.complete(tx, a);
        }),
      ).rejects.toBeInstanceOf(JobLeaseLostError);
      expect(
        (await owner.query('SELECT 1 FROM audit_log WHERE correlation_id = $1', [marker])).rowCount,
      ).toBe(0);
      await expect(
        txr.run((tx) => queue.fail(tx, a, { error: 'late', retryable: true })),
      ).rejects.toBeInstanceOf(JobLeaseLostError);
      expect((await row(id)).status).toBe('running');

      await txr.run((tx) => queue.complete(tx, b));
      expect((await row(id)).status).toBe('done');
    });

    it('a heartbeat extends the lease; attempts are capped and the job ends dead', async () => {
      const k = kind('dead');
      const { id } = await enqueue(k, { maxAttempts: 1 });
      const a = (await claim(k))[0]!;
      clock.advance(LEASE - 1);
      await txr.run((tx) => queue.heartbeat(tx, a, LEASE));
      clock.advance(LEASE - 1);
      await txr.run((tx) => queue.reapExpired(tx));
      expect((await row(id)).status).toBe('running');
      clock.advance(10);
      await txr.run((tx) => queue.reapExpired(tx));
      expect(await row(id)).toMatchObject({ status: 'dead', last_error: 'lease expired' });
      await expect(txr.run((tx) => queue.heartbeat(tx, a, LEASE))).rejects.toBeInstanceOf(
        JobLeaseLostError,
      );
    });

    it('concurrent claims never overlap (SKIP LOCKED)', async () => {
      const k = kind('skip');
      for (let i = 0; i < 20; i++) await enqueue(k);
      const [x, y] = await Promise.all([claim(k, 'wx', 12), claim(k, 'wy', 12)]);
      const ids = [...x, ...y].map((j) => j.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBe(20);
    });
  });

  describe('5 and 6: dedupe_key', () => {
    it('blocks a duplicate after the job is done, and sa_app cannot delete the row', async () => {
      const k = kind('dedupe');
      const dedupeKey = `${k}:${run}`;
      const first = await enqueue(k, { dedupeKey });
      expect(first.created).toBe(true);
      const job = (await claim(k))[0]!;
      await txr.run((tx) => queue.complete(tx, job));
      expect((await row(first.id)).status).toBe('done');
      const again = await enqueue(k, { dedupeKey });
      expect(again).toEqual({ id: first.id, created: false });
    });

    it('a race on one key creates exactly one job', async () => {
      const k = kind('race');
      const results = await Promise.all(
        Array.from({ length: 6 }, () => enqueue(k, { dedupeKey: `${k}:${run}` })),
      );
      expect(results.filter((r) => r.created)).toHaveLength(1);
      expect(new Set(results.map((r) => r.id)).size).toBe(1);
    });

    it('is per cron slot', async () => {
      const k = kind('cron');
      const t = new Date('2026-11-02T03:00:10Z'); // 10:00 in Vietnam
      const key = (d: Date, unit: 'minute' | 'hour' | 'day' = 'minute') =>
        `${cronDedupeKey(k, d, unit)}:${run}`;
      expect(cronDedupeKey('ticket.overdue', t, 'minute')).toBe(
        'cron:ticket.overdue:2026-11-02T10:00',
      );
      expect(cronDedupeKey('ticket.overdue', new Date('2026-11-02T17:30:00Z'), 'day')).toBe(
        'cron:ticket.overdue:2026-11-03', // past 00:00 Vietnam time
      );
      const a = await enqueue(k, { dedupeKey: key(t) });
      const sameSlot = await enqueue(k, { dedupeKey: key(new Date('2026-11-02T03:00:50Z')) });
      const nextSlot = await enqueue(k, { dedupeKey: key(new Date('2026-11-02T03:01:00Z')) });
      expect(sameSlot).toEqual({ id: a.id, created: false });
      expect(nextSlot.created).toBe(true);
      expect(nextSlot.id).not.toBe(a.id);
    });
  });

  describe('7: parent and children', () => {
    it('the parent is done only when every child is done', async () => {
      const kp = kind('parent');
      const kc = kind('child');
      const parent = await enqueue(kp, { requestedBy: '42' });
      const claimedParent = (await claim(kp))[0]!;
      // Fan-out and completion of the parent in one transaction.
      const children = await txr.run(async (tx) => {
        const ids: string[] = [];
        for (let chunk = 0; chunk < 3; chunk++) {
          const c = await queue.enqueue(tx, {
            kind: kc,
            payload: { batch_id: 7, chunk },
            parentJobId: parent.id,
            dedupeKey: `${kc}:${chunk}`,
          });
          ids.push(c.id);
        }
        await queue.complete(tx, claimedParent);
        return ids;
      });
      const status = async () => (await txr.run((tx) => queue.getStatus(tx, parent.id)))!;
      expect((await status()).status).toBe('running');
      expect((await status()).requestedBy).toBe('42');

      const jobs = await claim(kc, 'w1', 10);
      expect(jobs.map((j) => j.id).sort()).toEqual([...children].sort());
      await txr.run((tx) => queue.complete(tx, jobs[0]!, { issued: 50, missing_reading: 1 }));
      await txr.run((tx) => queue.complete(tx, jobs[1]!, { issued: 50 }));
      expect((await status()).status).toBe('running');
      await txr.run((tx) => queue.complete(tx, jobs[2]!, { issued: 20 }));
      const done = await status();
      expect(done.status).toBe('done');
      expect(done.result).toEqual({ issued: 120, missing_reading: 1 });
      expect(done.children).toEqual({ total: 3, active: 0, done: 3, failed: 0, dead: 0 });
    });

    it('aggregates errors', () => {
      const c = (o: Partial<Record<'total' | 'active' | 'done' | 'failed' | 'dead', number>>) => ({
        total: 3,
        active: 0,
        done: 0,
        failed: 0,
        dead: 0,
        ...o,
      });
      expect(aggregateStatus('done', c({ done: 2, failed: 1 }))).toBe('failed');
      expect(aggregateStatus('done', c({ done: 2, dead: 1 }))).toBe('dead');
      expect(aggregateStatus('done', c({ done: 1, active: 1, failed: 1 }))).toBe('running');
      expect(aggregateStatus('running', c({ done: 3 }))).toBe('running');
      expect(aggregateStatus('done', c({ total: 0 }))).toBe('done');
    });
  });

  describe('8: payload holds ids only', () => {
    it.each([
      ['a name', { customer_name: 'Nguyen Van A' }],
      ['free text under an id key', { unit_id: 'Nguyen Van A' }],
      ['a phone number as text key', { phone: '0900000000' }],
      ['a nested object', { unit_id: { a: 1 } }],
      ['a non-id array', { unit_ids: ['a@b.c'] }],
      ['a negative id', { unit_id: -1 }],
    ])('rejects %s', async (_name, payload) => {
      expect(() => assertIdOnlyPayload(payload)).toThrow();
      await expect(
        txr.run((tx) => queue.enqueue(tx, { kind: kind('pii'), payload: payload as never })),
      ).rejects.toMatchObject({ code: 'JOB_PAYLOAD_INVALID' });
    });

    it('accepts ids, counters and slots', () => {
      expect(() =>
        assertIdOnlyPayload({
          batch_id: '9007199254740993',
          unit_ids: [1, 2],
          version: 2,
          chunk: 0,
          slot: '2026-11-02T10:00',
        }),
      ).not.toThrow();
    });
  });

  it('backoff follows min(30 s * 2^(n-1), 1 h)', () => {
    const zero = () => 0;
    expect([1, 2, 3, 8].map((n) => backoffMs(n, zero))).toEqual([
      30_000, 60_000, 120_000, 3_600_000,
    ]);
  });

  it('benchmark skeleton: splits units into chunks and drains them (no timing asserted)', async () => {
    const result = await runChunkBenchmark(queue, txr, {
      kind: kind('bench'),
      units: 120,
      chunkSize: 50,
      work: async () => undefined,
    });
    expect(result).toMatchObject({ chunks: 3, processed: 3 });
  });

  describe('review L4: worker batch, failures, dedupe misuse', () => {
    it('keeps the leases of jobs still waiting in the batch alive', async () => {
      const k = kind('batch');
      const first = await enqueue(k);
      const second = await enqueue(k);
      worker.configure({ leaseMs: 90 });
      let waitingLease: Date | undefined;
      worker.register(k, async (_tx, job) => {
        if (job.id !== first.id) return;
        clock.advance(LEASE);
        // Heartbeats run every 30 ms; wait (up to 5 s on a busy machine) until one has landed.
        for (let i = 0; i < 100; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          waitingLease = (await row(second.id)).locked_until;
          if (waitingLease!.getTime() > clock.now().getTime()) break;
        }
      });
      try {
        expect(await worker.runOnce()).toBeGreaterThanOrEqual(2); // earlier kinds may be due too
      } finally {
        worker.configure({ leaseMs: LEASE });
      }
      expect(waitingLease!.getTime()).toBeGreaterThan(clock.now().getTime());
      expect(await row(second.id)).toMatchObject({ status: 'done', attempts: 1 });
    });

    it('a failure on the last attempt ends dead, with a sanitised last_error', async () => {
      const k = kind('fail-dead');
      const { id } = await enqueue(k, { maxAttempts: 1 });
      worker.register(k, async () => {
        throw Object.assign(new Error('value "Nguyen Van A" violates check'), { code: '23514' });
      });
      await worker.runOnce();
      expect(await row(id)).toMatchObject({ status: 'dead', last_error: 'Error 23514' });
    });

    it('a 5xx AppError is retried; a JobFailedError is not', async () => {
      const retry = kind('retry-5xx');
      const stop = kind('no-retry');
      const a = await enqueue(retry);
      const b = await enqueue(stop);
      worker.register(retry, async () => {
        throw new AppError(503, 'DEPENDENCY_DOWN', 'tạm ngưng');
      });
      worker.register(stop, async () => {
        throw new JobFailedError('chunk rejected');
      });
      await worker.runOnce();
      expect(await row(a.id)).toMatchObject({
        status: 'queued',
        last_error: 'AppError DEPENDENCY_DOWN',
      });
      expect(await row(b.id)).toMatchObject({ status: 'failed', last_error: 'chunk rejected' });
    });

    it('rejects a dedupe key reused for another kind', async () => {
      const key = `jq${run}:reuse`;
      await enqueue(kind('reuse-a'), { dedupeKey: key });
      await expect(enqueue(kind('reuse-b'), { dedupeKey: key })).rejects.toMatchObject({
        code: 'JOB_DEDUPE_CONFLICT',
      });
    });
  });

  describe('GET /api/v1/jobs/{id} (PROPOSAL: requester only)', () => {
    it('shows the requester their job and hides it from others', async () => {
      const { id } = await enqueue(kind('http'), { requestedBy: '77' });
      const own = await request(app.getHttpServer())
        .get(`/api/v1/jobs/${id}`)
        .set('x-test-user', '77');
      expect(own.status).toBe(200);
      expect(own.body).toMatchObject({ id, status: 'queued', children: { total: 0 } });
      for (const user of ['78', undefined]) {
        const req = request(app.getHttpServer()).get(`/api/v1/jobs/${id}`);
        expect((await (user ? req.set('x-test-user', user) : req)).status).toBe(404);
      }
      expect(
        (await request(app.getHttpServer()).get('/api/v1/jobs/abc').set('x-test-user', '77'))
          .status,
      ).toBe(404);
      const system = await enqueue(kind('http-cron'));
      expect(
        (
          await request(app.getHttpServer())
            .get(`/api/v1/jobs/${system.id}`)
            .set('x-test-user', '77')
        ).status,
      ).toBe(404);
    });
  });
});
