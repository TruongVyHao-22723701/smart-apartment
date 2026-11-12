import { type DynamicModule, Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { Kysely } from 'kysely';
import { Pool } from 'pg';
import { LockTimeoutDialect } from './lock-timeout-dialect';
import type { DB } from './schema';

export const PG_POOL = Symbol('PG_POOL');
/** Typed query builder over the same pool (ADR-P05, Gate 3 §3). */
export const KYSELY = Symbol('KYSELY');

@Global()
@Module({})
export class DbModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  static forRoot(connectionString: string): DynamicModule {
    return {
      module: DbModule,
      providers: [
        {
          provide: PG_POOL,
          useFactory: () => {
            const pool = new Pool({
              connectionString,
              connectionTimeoutMillis: 2000,
              query_timeout: 2000,
            });
            // An idle client dropped by the server must not crash the process.
            pool.on('error', () => undefined);
            return pool;
          },
        },
        {
          provide: KYSELY,
          inject: [PG_POOL],
          useFactory: (pool: Pool) => new Kysely<DB>({ dialect: new LockTimeoutDialect({ pool }) }),
        },
      ],
      exports: [PG_POOL, KYSELY],
    };
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
