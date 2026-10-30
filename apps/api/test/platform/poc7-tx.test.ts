import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/platform/audit/audit.service';
import type { DB } from '../../src/platform/db/schema';
import { EventBus } from '../../src/platform/events/event-bus';
import { TxRunner, type TxContext } from '../../src/platform/tx/tx-context';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';

// PoC-7 (plan §5.3, data-model §6A): two modules calling each other through services that take the
// caller's TxContext, plus audit and a synchronous event, all commit or roll back together.

declare module '../../src/platform/events/event-bus' {
  interface DomainEvents {
    'poc7.alphaCreated': { marker: string };
  }
}

type Fail = 'none' | 'end' | 'handler';

/** Fake lower module: owns beta_item. */
class BetaService {
  async create(tx: TxContext, marker: string): Promise<void> {
    await sql`INSERT INTO poc7.beta_item (marker) VALUES (${marker})`.execute(tx.db);
  }
}

/** Fake upper module: owns alpha_item, calls Beta, audits, publishes an event. */
class AlphaService {
  constructor(
    private readonly beta: BetaService,
    private readonly audit: AuditService,
    private readonly events: EventBus,
  ) {}

  async create(tx: TxContext, marker: string, fail: Fail): Promise<void> {
    await sql`INSERT INTO poc7.alpha_item (marker) VALUES (${marker})`.execute(tx.db);
    await this.beta.create(tx, marker);
    await this.audit.record(tx, {
      actorUserId: null,
      action: 'poc7.alpha.create',
      objectType: 'poc7_alpha',
      correlationId: marker,
    });
    await this.events.publish(tx, 'poc7.alphaCreated', { marker });
    if (fail === 'end') throw new Error('injected failure at the end of the flow');
  }
}

describe.skipIf(!hasDb)('PoC-7: one transaction across modules, audit and events', () => {
  let owner: Pool;
  let pool: Pool;
  let txRunner: TxRunner;
  let alpha: AlphaService;
  let failHandler = false;

  const count = async (table: string, marker: string) => {
    const { rows } = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM ${table} WHERE ${table === 'audit_log' ? 'correlation_id' : 'marker'} = $1`,
      [marker],
    );
    return Number(rows[0]?.n);
  };
  const countAll = async (marker: string) =>
    Promise.all(
      ['poc7.alpha_item', 'poc7.beta_item', 'poc7.gamma_revoked', 'audit_log'].map((t) =>
        count(t, marker),
      ),
    );

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    await owner.query('DROP SCHEMA IF EXISTS poc7 CASCADE');
    await runner({
      databaseUrl: ownerUrl!,
      dir: join(__dirname, 'poc7-migrations'),
      migrationsTable: 'pgmigrations',
      schema: 'poc7',
      createSchema: true,
      direction: 'up',
      checkOrder: true,
      log: () => undefined,
    });
    pool = new Pool({ connectionString: appUrl });
    txRunner = new TxRunner(new Kysely<DB>({ dialect: new PostgresDialect({ pool }) }));
    const events = new EventBus();
    // Fake third module reacting to the event (mechanism B), in the same transaction.
    events.subscribe('poc7.alphaCreated', async (tx, { marker }) => {
      await sql`INSERT INTO poc7.gamma_revoked (marker) VALUES (${marker})`.execute(tx.db);
      if (failHandler) throw new Error('injected failure in the event handler');
    });
    alpha = new AlphaService(new BetaService(), new AuditService(), events);
  });

  afterAll(async () => {
    await owner.query('DROP SCHEMA IF EXISTS poc7 CASCADE');
    await Promise.all([owner.end(), pool.end()]);
  });

  it('commits every write of the flow together', async () => {
    const marker = randomUUID();
    await txRunner.run((tx) => alpha.create(tx, marker, 'none'));
    expect(await countAll(marker)).toEqual([1, 1, 1, 1]);
  });

  it('a failure at the end of the flow leaves no row in any module or in the audit log', async () => {
    const marker = randomUUID();
    await expect(txRunner.run((tx) => alpha.create(tx, marker, 'end'))).rejects.toThrow('injected');
    expect(await countAll(marker)).toEqual([0, 0, 0, 0]);
  });

  it('a failing event handler rolls back the publisher too', async () => {
    const marker = randomUUID();
    failHandler = true;
    try {
      await expect(txRunner.run((tx) => alpha.create(tx, marker, 'handler'))).rejects.toThrow(
        'event handler',
      );
    } finally {
      failHandler = false;
    }
    expect(await countAll(marker)).toEqual([0, 0, 0, 0]);
  });
});
