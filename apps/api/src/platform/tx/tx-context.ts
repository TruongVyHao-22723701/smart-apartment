import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { KYSELY } from '../db/db.module';
import type { DB } from '../db/schema';

/**
 * One database transaction shared by every service a use case calls (data-model §6A, mechanism A).
 * Services take it as an explicit parameter and never open a transaction themselves.
 */
export interface TxContext {
  readonly db: Transaction<DB>;
}

@Injectable()
export class TxRunner {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  /** Runs `work` in one transaction: it commits when `work` resolves and rolls back when it throws. */
  run<T>(work: (tx: TxContext) => Promise<T>): Promise<T> {
    return this.db.transaction().execute((trx) => work({ db: trx }));
  }
}
