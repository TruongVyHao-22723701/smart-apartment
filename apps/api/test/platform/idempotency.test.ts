import { randomUUID } from 'node:crypto';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DB } from '../../src/platform/db/schema';
import { AppError } from '../../src/platform/errors/app-error';
import { FixedClock, SystemClock } from '../../src/platform/clock/clock';
import {
  IdempotencyService,
  normalizeEndpoint,
  requestHash,
  type IdempotencyRequest,
} from '../../src/platform/idempotency/idempotency.service';
import { TxRunner } from '../../src/platform/tx/tx-context';
import { appUrl, hasDb, sqlState } from '../db/db-urls';

const PREFIX = `test-idem-${randomUUID().slice(0, 8)}-`;
const newKey = () => PREFIX + randomUUID();

describe('endpoint and body normalisation', () => {
  it('keeps the concrete id, drops query string and stray slashes', () => {
    expect(normalizeEndpoint('post', '/api/v1/adjustments/42/approve/?x=1')).toBe(
      'POST /api/v1/adjustments/42/approve',
    );
    expect(normalizeEndpoint('POST', '/api/v1//payments')).toBe('POST /api/v1/payments');
  });

  it('hashes the same JSON body the same way whatever the key order', () => {
    expect(requestHash({ a: 1, b: [1, { d: 2, c: 3 }] })).toBe(
      requestHash({ b: [1, { c: 3, d: 2 }], a: 1 }),
    );
    expect(requestHash({ a: 1 })).not.toBe(requestHash({ a: 2 }));
    expect(requestHash(undefined)).toBe(requestHash(null));
  });
});

describe.skipIf(!hasDb)('Idempotency-Key binding (AF-023, security NT-J1…J6)', () => {
  let pool: Pool;
  let db: Kysely<DB>;
  let runner: TxRunner;
  const service = new IdempotencyService(new SystemClock());

  const request = (over: Partial<IdempotencyRequest> = {}): IdempotencyRequest => ({
    key: newKey(),
    userId: 101,
    endpoint: 'POST /api/v1/adjustments/1/approve',
    requestHash: requestHash({}),
    ...over,
  });

  /** One full successful request: claim, do the work, store the response, commit. */
  async function perform(req: IdempotencyRequest, body: unknown = { id: 'result-of-first' }) {
    return runner.run(async (tx) => {
      const claim = await service.claim(tx, req);
      if (claim.kind === 'new') await service.complete(tx, req.key, 201, body);
      return claim;
    });
  }

  const rows = async (key: string) =>
    (await db.selectFrom('idempotency_key').selectAll().where('key', '=', key).execute()).length;

  const mismatch = async (req: IdempotencyRequest) => {
    const err = await perform(req).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ status: 422, code: 'IDEMPOTENCY_MISMATCH' });
    // The stored response of the first request never leaks into the error.
    expect(JSON.stringify(err)).not.toContain('result-of-first');
    expect(String((err as Error).message)).not.toContain('result-of-first');
  };

  beforeAll(() => {
    pool = new Pool({ connectionString: appUrl, max: 4 });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    runner = new TxRunner(db);
  });
  afterAll(async () => {
    await db.deleteFrom('idempotency_key').where('key', 'like', `${PREFIX}%`).execute();
    await pool.end();
  });

  it('NT-J1: another user with the same key and body gets 422, not the first response', async () => {
    const first = request();
    await perform(first);
    await mismatch({ ...first, userId: 202 });
    expect(await rows(first.key)).toBe(1);
  });

  it('NT-J2: the same key on another object id gets 422', async () => {
    const first = request();
    await perform(first);
    await mismatch({ ...first, endpoint: 'POST /api/v1/adjustments/2/approve' });
  });

  it('NT-J3: the same key on another action gets 422', async () => {
    const first = request({ endpoint: 'POST /api/v1/meter-reading-corrections/7/approve' });
    await perform(first);
    await mismatch({ ...first, endpoint: 'POST /api/v1/fee-batches/7/issue' });
  });

  it('a changed body under the same key gets 422', async () => {
    const first = request({ requestHash: requestHash({ amount: 100 }) });
    await perform(first);
    await mismatch({ ...first, requestHash: requestHash({ amount: 200 }) });
  });

  it('NT-J4: a genuine retry replays the stored response and writes nothing new', async () => {
    const first = request();
    expect(await perform(first)).toEqual({ kind: 'new' });
    expect(await perform(first)).toEqual({
      kind: 'replay',
      status: 201,
      body: { id: 'result-of-first' },
    });
    expect(await rows(first.key)).toBe(1);
  });

  it('NT-J5: a concurrent duplicate waits, then replays the committed response', async () => {
    const req = request();
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    let claimed!: () => void;
    const firstClaimed = new Promise<void>((r) => (claimed = r));

    const first = runner.run(async (tx) => {
      await service.claim(tx, req);
      claimed();
      await hold;
      await service.complete(tx, req.key, 201, { id: 'committed' });
    });
    await firstClaimed;
    const second = perform(req);
    // The duplicate is blocked on the primary key while the first transaction is open.
    expect(await Promise.race([second.then(() => 'done'), delay(300).then(() => 'waiting')])).toBe(
      'waiting',
    );
    release();
    await first;
    expect(await second).toEqual({ kind: 'replay', status: 201, body: { id: 'committed' } });
  });

  it('NT-J5: if the first transaction rolls back, the duplicate takes the key', async () => {
    const req = request();
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    let claimed!: () => void;
    const firstClaimed = new Promise<void>((r) => (claimed = r));

    const first = runner
      .run(async (tx) => {
        await service.claim(tx, req);
        claimed();
        await hold;
        throw new Error('business step failed');
      })
      .catch(() => 'rolled back');
    await firstClaimed;
    const second = perform(req, { id: 'second' });
    release();
    expect(await first).toBe('rolled back');
    expect(await second).toEqual({ kind: 'new' });
    expect(await perform(req)).toEqual({ kind: 'replay', status: 201, body: { id: 'second' } });
  });

  it('NT-J6 (DB level): a second row with the same key violates the primary key', async () => {
    const key = newKey();
    const insert = (trx: Kysely<DB>) =>
      trx
        .insertInto('idempotency_key')
        .values({
          key,
          user_id: '1',
          endpoint: 'POST /api/v1/payments',
          request_hash: requestHash({}),
          expires_at: new Date(Date.now() + 60_000),
        })
        .execute();
    const state = await sqlState(() =>
      db.transaction().execute(async (trx) => {
        await insert(trx);
        await insert(trx);
      }),
    );
    expect(state).toBe('23505');
    expect(await rows(key)).toBe(0);
  });

  it('a key past its window is free again for anyone', async () => {
    const clock = new FixedClock(new Date());
    const timed = new IdempotencyService(clock);
    const req = request();
    await runner.run(async (tx) => {
      await timed.claim(tx, req, 1000);
      await timed.complete(tx, req.key, 201, { id: 'old' });
    });
    clock.advance(2000);
    const other = { ...req, userId: 303 };
    expect(await runner.run((tx) => timed.claim(tx, other, 1000))).toEqual({ kind: 'new' });
  });

  it('rejects a missing, too long or non-printable key with 400', async () => {
    for (const key of ['', 'k'.repeat(81), 'có dấu']) {
      await expect(runner.run((tx) => service.claim(tx, request({ key })))).rejects.toMatchObject({
        status: 400,
        code: 'BAD_REQUEST',
      });
    }
  });
});

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
