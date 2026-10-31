import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  Clock,
  FixedClock,
  JobQueuePort,
  JobWorker,
  PlatformModule,
  TxRunner,
} from '../../../src/platform';
import { DbModule } from '../../../src/platform/db/db.module';
import { JobScheduler } from '../../../src/platform/jobs/job-scheduler';
import { appUrl, hasDb, ownerUrl } from '../../db/db-urls';

// T08-L0B-2: slot scheduler on JobQueuePort, acceptance SEQ-F5 (sequence-detailed §3).
const HOUR = 60 * 60_000;
const START = new Date('2026-11-02T03:00:10Z'); // 10:00 in Vietnam

async function makeApp(clock: Clock): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [DbModule.forRoot(appUrl!), PlatformModule],
  })
    .overrideProvider(Clock)
    .useValue(clock)
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.init();
  return app;
}

describe.skipIf(!hasDb)('job scheduler (SEQ-F5)', { timeout: 30_000 }, () => {
  const run = randomUUID().slice(0, 8);
  const kind = (name: string): string => `test.${run}.${name}`;
  const clock = new FixedClock(START);
  let app: INestApplication;
  let owner: Pool;

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    app = await makeApp(clock);
  });

  beforeEach(() => clock.set(START));

  afterAll(async () => {
    await owner.query(`DELETE FROM job_queue WHERE kind LIKE $1`, [`test.${run}.%`]);
    await app.close();
    await owner.end();
  });

  /** A scheduler of its own, as each process has one; it shares the app's queue and clock. */
  const scheduler = (target = app, c: Clock = clock): JobScheduler =>
    new JobScheduler(target.get(JobQueuePort), target.get(TxRunner), c);
  const slots = async (k: string): Promise<string[]> =>
    (
      await owner.query<{ slot: string }>(
        `SELECT payload->>'slot' AS slot FROM job_queue WHERE kind = $1 ORDER BY id`,
        [k],
      )
    ).rows.map((r) => r.slot);

  it('two processes ticking the same slot enqueue one job', async () => {
    const k = kind('race');
    const otherClock = new FixedClock(clock.now());
    const other = await makeApp(otherClock);
    try {
      const a = scheduler(app);
      const b = scheduler(other, otherClock);
      a.register({ kind: k, every: 'minute' });
      b.register({ kind: k, every: 'minute' });
      for (let i = 0; i < 5; i++) {
        const [ra, rb] = await Promise.all([a.tickOnce(), b.tickOnce()]);
        expect(ra.created + rb.created).toBe(1);
        expect(ra.failed + rb.failed).toBe(0);
        clock.advance(60_000);
        otherClock.advance(60_000);
      }
      const rows = await owner.query<{ dedupe_key: string }>(
        `SELECT dedupe_key FROM job_queue WHERE kind = $1 ORDER BY id`,
        [k],
      );
      expect(rows.rows.map((r) => r.dedupe_key)).toEqual([
        `cron:${k}:2026-11-02T10:00`,
        `cron:${k}:2026-11-02T10:01`,
        `cron:${k}:2026-11-02T10:02`,
        `cron:${k}:2026-11-02T10:03`,
        `cron:${k}:2026-11-02T10:04`,
      ]);
    } finally {
      await other.close();
    }
  });

  it('a slot already done is not enqueued again', async () => {
    const k = kind('done');
    const s = scheduler();
    s.register({ kind: k, every: 'hour' });
    expect(await s.tickOnce()).toEqual({ created: 1, failed: 0 });
    const queue = app.get(JobQueuePort);
    const txr = app.get(TxRunner);
    const job = (
      await txr.run((tx) =>
        queue.claim(tx, { workerId: 'w1', kinds: [k], limit: 1, leaseMs: 60_000 }),
      )
    )[0]!;
    expect(job.payload).toEqual({ slot: '2026-11-02T10:00' });
    await txr.run((tx) => queue.complete(tx, job));
    clock.advance(30 * 60_000); // 10:30, same hour slot
    expect(await s.tickOnce()).toEqual({ created: 0, failed: 0 });
    expect(await slots(k)).toEqual(['2026-11-02T10:00']);
  });

  it('a daily slot changes at 00:00 Vietnam time, and an offset keeps it on the previous day', async () => {
    const midnight = kind('midnight');
    const twoAm = kind('two-am');
    const s = scheduler();
    s.register({ kind: midnight, every: 'day' });
    s.register({ kind: twoAm, every: 'day', offsetMinutes: 120 });
    clock.set(new Date('2026-11-02T16:59:30Z')); // 23:59:30 on 02/11 in Vietnam
    await s.tickOnce();
    clock.advance(60_000); // 00:00:30 on 03/11
    await s.tickOnce();
    expect(await slots(midnight)).toEqual(['2026-11-02', '2026-11-03']);
    // Before 02:00 the 02:00 job still serves 02/11; it moves to 03/11 at 02:00 exactly.
    expect(await slots(twoAm)).toEqual(['2026-11-02']);
    clock.set(new Date('2026-11-02T18:59:59Z')); // 01:59:59 on 03/11
    expect(await s.tickOnce()).toEqual({ created: 0, failed: 0 });
    clock.set(new Date('2026-11-02T19:00:00Z')); // 02:00 on 03/11
    expect(await s.tickOnce()).toEqual({ created: 1, failed: 0 });
    expect(await slots(twoAm)).toEqual(['2026-11-02', '2026-11-03']);
  });

  it('after three missed slots only the latest one is caught up', async () => {
    const k = kind('catch-up');
    const s = scheduler();
    s.register({ kind: k, every: 'hour' });
    await s.tickOnce(); // 10:00
    clock.advance(3 * HOUR + 20 * 60_000); // stopped through 11:00 and 12:00, back at 13:20
    expect(await s.tickOnce()).toEqual({ created: 1, failed: 0 });
    expect(await slots(k)).toEqual(['2026-11-02T10:00', '2026-11-02T13:00']);
  });

  it('rejects a bad schedule', () => {
    const s = scheduler();
    expect(() => s.register({ kind: kind('bad'), every: 'hour', offsetMinutes: 60 })).toThrow();
    expect(() => s.register({ kind: '', every: 'hour' })).toThrow();
    s.register({ kind: kind('twice'), every: 'day' });
    expect(() => s.register({ kind: kind('twice'), every: 'hour' })).toThrow();
  });

  it('a failed enqueue is counted, logged without data and retried next tick', async () => {
    const k = kind('dup');
    const txr = app.get(TxRunner);
    // The same key taken by another kind is a programming error (JOB_DEDUPE_CONFLICT).
    await txr.run((tx) =>
      app.get(JobQueuePort).enqueue(tx, {
        kind: kind('squatter'),
        payload: {},
        dedupeKey: `cron:${k}:2026-11-02T10:00`,
      }),
    );
    const s = scheduler();
    s.register({ kind: k, every: 'minute' });
    expect(await s.tickOnce()).toEqual({ created: 0, failed: 1 });
    clock.advance(60_000);
    expect(await s.tickOnce()).toEqual({ created: 1, failed: 0 });
  });

  it('closing the app stops the worker and the scheduler cleanly', async () => {
    const k = kind('shutdown');
    const ownClock = new FixedClock(clock.now());
    const own = await makeApp(ownClock);
    const worker = own.get(JobWorker);
    const sched = own.get(JobScheduler);
    let entered!: () => void;
    const started = new Promise<void>((resolve) => (entered = resolve));
    worker.register(k, async () => {
      entered();
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { handled: 1 };
    });
    // Other test files run reapers on their own fake clocks in parallel: a long lease keeps them off this job.
    worker.configure({
      workerId: 'shutdown',
      pollMs: 20,
      reapMs: 60_000,
      leaseMs: 365 * 24 * HOUR,
    });
    sched.configure({ tickMs: 20 });
    sched.register({ kind: k, every: 'minute' });
    worker.start();
    sched.start();
    await started; // the job is running when the app closes
    await own.close();

    const after = await owner.query<{ status: string; locked_by: string | null }>(
      `SELECT status, locked_by FROM job_queue WHERE kind = $1`,
      [k],
    );
    expect(after.rows).toEqual([{ status: 'done', locked_by: null }]);
    // No loop survives the close: a job due now stays queued.
    await owner.query(
      `INSERT INTO job_queue (kind, payload, run_at, max_attempts, created_at, updated_at)
       VALUES ($1, '{}', now(), 1, now(), now())`,
      [k],
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    const queued = await owner.query(
      `SELECT 1 FROM job_queue WHERE kind = $1 AND status = 'queued'`,
      [k],
    );
    expect(queued.rowCount).toBe(1);
  });
});
