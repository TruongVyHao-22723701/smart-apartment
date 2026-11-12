import {
  CompiledQuery,
  type DatabaseConnection,
  PostgresDialect,
  type PostgresDialectConfig,
  PostgresDriver,
  type TransactionSettings,
} from 'kysely';

/** S84-05: the server stops lock waits before the existing 2000ms client query timer. */
export const TRANSACTION_LOCK_TIMEOUT_MS = 1500;

class LockTimeoutDriver extends PostgresDriver {
  override async beginTransaction(
    connection: DatabaseConnection,
    settings: TransactionSettings,
  ): Promise<void> {
    await super.beginTransaction(connection, settings);
    // Runs before the transaction callback, on its own connection. LOCAL is restored at
    // COMMIT/ROLLBACK: no session state leaks when the pool lends this connection again.
    try {
      await connection.executeQuery(
        CompiledQuery.raw(`set local lock_timeout = '${TRANSACTION_LOCK_TIMEOUT_MS}ms'`),
      );
    } catch (error) {
      // Kysely considers BEGIN incomplete until this method resolves, so it cannot roll
      // back a failure in our setup step. Never return an open transaction to the pool.
      await super.rollbackTransaction(connection).catch(() => undefined);
      throw error;
    }
  }
}

/** Keep the policy at the DB boundary without changing transaction consumers/TxRunner. */
export class LockTimeoutDialect extends PostgresDialect {
  constructor(private readonly pgConfig: PostgresDialectConfig) {
    super(pgConfig);
  }
  override createDriver(): PostgresDriver {
    return new LockTimeoutDriver(this.pgConfig);
  }
}
