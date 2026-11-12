import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Controller, Get, type INestApplication, Param, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type CompiledQuery, type DatabaseConnection, sql } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DbModule, PG_POOL } from '../../src/platform/db/db.module';
import {
  LockTimeoutDialect,
  TRANSACTION_LOCK_TIMEOUT_MS,
} from '../../src/platform/db/lock-timeout-dialect';
import { ProblemFilter } from '../../src/platform/errors/problem.filter';
import { TxRunner, type TxContext } from '../../src/platform/tx/tx-context';
import { appUrl, hasDb, ownerUrl } from './db-urls';

const table = `test_locks_${randomUUID().replaceAll('-', '')}`;
const update = (tx: TxContext, id: number) =>
  sql`update ${sql.table(table)} set value = value + 1 where id=${id}`.execute(tx.db);
function barrier() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
let deadlockGate = barrier();
let arrivals = 0;

/** Only mounted in the test module; exercises the real TxRunner, pg driver and HTTP filter. */
@Controller('test-locks')
class LockController {
  constructor(private readonly tx: TxRunner) {}
  @Post('wait')
  wait() {
    return this.tx.run(async (tx) => {
      await update(tx, 2); // This write must roll back when the next statement times out.
      await update(tx, 1);
      return { ok: true };
    });
  }
  @Post('deadlock/:first')
  deadlock(@Param('first') text: string) {
    const first = Number(text);
    return this.tx.run(async (tx) => {
      // Let PG's default 1s deadlock detector choose a victim, instead of a 1.5s lock timeout.
      await sql`set local lock_timeout = '5s'`.execute(tx.db);
      await update(tx, first);
      if (++arrivals === 2) deadlockGate.resolve();
      await deadlockGate.promise;
      await update(tx, first === 1 ? 2 : 1);
      return { ok: true };
    });
  }
  @Get('server-timeout')
  serverTimeout() {
    return this.tx.run(async (tx) => {
      await sql`set local statement_timeout = '30ms'`.execute(tx.db);
      await sql`select pg_sleep(0.1)`.execute(tx.db);
    });
  }
  @Get('client-timeout')
  async clientTimeout() {
    // Use the real node-pg timer, not a synthetic exception with a guessed message.
    const pool = new Pool({ connectionString: appUrl, query_timeout: 20 });
    try {
      await pool.query('select pg_sleep(0.1)');
    } finally {
      await pool.end();
    }
  }
}

describe('transaction timeout setup failure', () => {
  it('rolls BEGIN back if SET LOCAL fails before Kysely can mark the transaction begun', async () => {
    const commands: string[] = [];
    const failure = new Error('synthetic setup failure');
    const connection = {
      executeQuery: async (query: CompiledQuery) => {
        commands.push(query.sql);
        if (query.sql.startsWith('set local')) throw failure;
        return { rows: [] };
      },
    } as unknown as DatabaseConnection;
    const pool = new Pool(); // Never initialised/connected by this driver test.
    try {
      await expect(
        new LockTimeoutDialect({ pool }).createDriver().beginTransaction(connection, {}),
      ).rejects.toBe(failure);
      expect(commands[0]).toBe('begin');
      expect(commands.at(-1)).toBe('rollback');
    } finally {
      await pool.end();
    }
  });
});

describe.skipIf(!hasDb)(
  'S84-05: transaction lock timeout and retryable failures',
  { timeout: 60_000 },
  () => {
    let app: INestApplication;
    let owner: Pool;
    let runner: TxRunner;
    let pool: Pool;
    const logger = { error: vi.fn(), warn: vi.fn(), log: vi.fn() };
    const values = async () =>
      (await owner.query(`select value from ${table} order by id`)).rows.map((r) => r.value);
    beforeAll(async () => {
      owner = new Pool({ connectionString: ownerUrl });
      await owner.query(`create table ${table}(id integer primary key, value integer not null)`);
      await owner.query(`insert into ${table} values(1,0),(2,0)`);
      await owner.query(`grant select, update on ${table} to sa_app`);
      const module = await Test.createTestingModule({
        imports: [DbModule.forRoot(appUrl!)],
        providers: [TxRunner],
        controllers: [LockController],
      }).compile();
      app = module.createNestApplication({ logger: false });
      app.useGlobalFilters(new ProblemFilter(logger));
      await app.init();
      runner = app.get(TxRunner);
      pool = app.get(PG_POOL);
    }, 60_000);
    beforeEach(async () => {
      await owner.query(`update ${table} set value=0`);
    });
    afterAll(async () => {
      await app?.close();
      if (owner) {
        try {
          await owner.query(`drop table if exists ${table}`);
        } finally {
          await owner.end();
        }
      }
    }, 60_000);

    it('sets the timeout before callbacks and restores pool session state after commit/rollback', async () => {
      const read = async (tx: TxContext) =>
        (await sql<{ ms: string }>`select current_setting('lock_timeout') as ms`.execute(tx.db))
          .rows[0]!.ms;
      const baseline = (await pool.query("select current_setting('lock_timeout') as ms")).rows[0]
        .ms;
      await runner.run(async (tx) => {
        expect(await read(tx)).toBe(`${TRANSACTION_LOCK_TIMEOUT_MS}ms`);
        await sql`set local lock_timeout='25ms'`.execute(tx.db);
      });
      expect((await pool.query("select current_setting('lock_timeout') as ms")).rows[0].ms).toBe(
        baseline,
      );
      await expect(
        runner.run(async (tx) => {
          expect(await read(tx)).toBe(`${TRANSACTION_LOCK_TIMEOUT_MS}ms`);
          throw new Error('synthetic rollback');
        }),
      ).rejects.toThrow('synthetic rollback');
      expect((await pool.query("select current_setting('lock_timeout') as ms")).rows[0].ms).toBe(
        baseline,
      );
    });

    it('two transactions competing for one row return 409 with Retry-After and roll back earlier writes', async () => {
      const blocker = await owner.connect();
      try {
        await blocker.query('begin');
        await blocker.query(`update ${table} set value=value where id=1`);
        const res = await request(app.getHttpServer()).post('/test-locks/wait').expect(409);
        expect(res.body).toMatchObject({ status: 409, code: 'DB_BUSY' });
        expect(res.headers['retry-after']).toBe('1');
        expect(JSON.stringify(res.body)).not.toContain(table);
        expect(await values()).toEqual([0, 0]);
        expect(logger.warn).toHaveBeenCalledWith(
          { err: { code: '55P03' } },
          'retryable database error',
        );
      } finally {
        await blocker.query('rollback');
        blocker.release();
      }
      // The failed transaction must not poison the connection or leave a background write.
      await runner.run((tx) => update(tx, 1));
      expect(await values()).toEqual([1, 0]);
    });

    it('maps a real deadlock to 409: one transaction succeeds and the victim rolls back', async () => {
      arrivals = 0;
      deadlockGate = barrier();
      const responses = await Promise.all(
        [1, 2].map((first) => request(app.getHttpServer()).post(`/test-locks/deadlock/${first}`)),
      );
      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      const failed = responses.find((r) => r.status === 409)!;
      expect(failed.body.code).toBe('DB_BUSY');
      expect(failed.headers['retry-after']).toBe('1');
      expect(await values()).toEqual([1, 1]);
      expect(logger.warn).toHaveBeenCalledWith(
        { err: { code: '40P01' } },
        'retryable database error',
      );
    });

    it.each(['server-timeout', 'client-timeout'])(
      'maps a real %s to sanitized 503 with Retry-After',
      async (path) => {
        const res = await request(app.getHttpServer()).get(`/test-locks/${path}`).expect(503);
        expect(res.body).toMatchObject({ status: 503, code: 'DB_TIMEOUT' });
        expect(res.headers['retry-after']).toBe('1');
        expect(res.body.detail).toBeUndefined();
        expect(JSON.stringify(res.body)).not.toMatch(/pg_sleep|Query read timeout|57014/);
        expect((await pool.query('select 1 as n')).rows[0].n).toBe(1);
      },
    );
  },
);
