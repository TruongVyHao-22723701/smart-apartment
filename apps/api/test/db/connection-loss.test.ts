import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedClock, JobQueuePort, PlatformModule, TxRunner } from '../../src/platform';
import { DbModule, PG_POOL } from '../../src/platform/db/db.module';
import { JobScheduler } from '../../src/platform/jobs/job-scheduler';
import type { TxContext } from '../../src/platform/tx/tx-context';
import { appUrl, hasDb, ownerUrl } from './db-urls';

// QA-09: the server drops connections while the API is running.
describe.skipIf(!hasDb)('database connection loss', { timeout: 30_000 }, () => {
  const kind = `test.${randomUUID().slice(0, 8)}.drop`;
  const lockKey = `test.connection-loss.${randomUUID()}`;
  let app: INestApplication;
  let pool: Pool;
  let runner: TxRunner;
  /** A role may terminate its own backends, so the killer logs in as sa_app too. */
  let killer: Pool;
  let owner: Pool;
  const warn = vi.spyOn(Logger.prototype, 'warn');

  const lost = () =>
    warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('database connection lost'));
  const backendPid = async (tx: TxContext) =>
    (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(tx.db)).rows[0]!.pid;
  /** Terminates a backend and waits until the application has seen the connection drop. */
  const kill = async (pid: number) => {
    const before = lost().length;
    await killer.query('select pg_terminate_backend($1)', [pid]);
    await vi.waitFor(() => expect(lost().length).toBeGreaterThan(before), { timeout: 5_000 });
  };

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    killer = new Pool({ connectionString: appUrl });
    const module = await Test.createTestingModule({
      imports: [DbModule.forRoot(appUrl!), PlatformModule],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.init();
    pool = app.get(PG_POOL);
    runner = app.get(TxRunner);
  });

  // Braces matter: `mockClear()` returns the spy, and Vitest runs a function returned by a hook as
  // its teardown, calling `Logger.warn` with no `this`.
  beforeEach(() => {
    warn.mockClear();
  });

  afterAll(async () => {
    warn.mockRestore();
    await owner?.query('DELETE FROM job_queue WHERE kind = $1', [kind]);
    await app?.close();
    await killer?.end();
    await owner?.end();
  });

  it('survives a connection cut inside a transaction, frees its lock and reconnects', async () => {
    let first = 0;
    await expect(
      runner.run(async (tx) => {
        first = await backendPid(tx);
        await sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`.execute(tx.db);
        await kill(first); // checked out, no query running
        await sql`select 1`.execute(tx.db);
      }),
    ).rejects.toThrow();

    await runner.run(async (tx) => {
      expect(await backendPid(tx)).not.toBe(first);
      const { rows } = await sql<{ free: boolean }>`
        select pg_try_advisory_xact_lock(hashtextextended(${lockKey}, 0)) as free`.execute(tx.db);
      expect(rows[0]!.free).toBe(true);
    });
    expect(lost()).toHaveLength(1);
  });

  it('survives an idle connection being cut and logs no connection settings', async () => {
    const first = (await pool.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!
      .pid;
    await kill(first);
    const next = (await pool.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
    expect(next).not.toBe(first);

    const url = new URL(appUrl!);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain('postgres://');
    expect(logged).not.toContain('postgresql://');
    expect(logged).not.toContain(url.username);
    if (url.password) expect(logged).not.toContain(decodeURIComponent(url.password));
  });

  it('the scheduler enqueues the slot once on the tick after its connection was cut', async () => {
    const queue = app.get(JobQueuePort);
    let cut = true;
    const cutting = {
      enqueue: async (tx: TxContext, job: Parameters<JobQueuePort['enqueue']>[1]) => {
        if (cut) {
          cut = false;
          await kill(await backendPid(tx));
        }
        return queue.enqueue(tx, job);
      },
    } as unknown as JobQueuePort;
    const scheduler = new JobScheduler(
      cutting,
      runner,
      new FixedClock(new Date('2026-11-02T03:00:10Z')),
    );
    scheduler.register({ kind, every: 'minute' });

    expect(await scheduler.tickOnce()).toEqual({ created: 0, failed: 1 });
    expect(await scheduler.tickOnce()).toEqual({ created: 1, failed: 0 });
    expect(await scheduler.tickOnce()).toEqual({ created: 0, failed: 0 });
    const { rows } = await owner.query('SELECT 1 FROM job_queue WHERE kind = $1', [kind]);
    expect(rows).toHaveLength(1);
  });
});
