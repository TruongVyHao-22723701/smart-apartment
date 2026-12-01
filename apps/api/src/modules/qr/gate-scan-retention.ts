import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  RetentionDatabase,
  RetentionRegistry,
  type RetentionCutoff,
  type RetentionCounts,
  type RetentionHandler,
} from '../../platform';

const BATCH = 500;
/** Oldest instant that is still kept: 12 calendar months before `instant`, Vietnam time. */
const keptFrom = (instant: string) =>
  `((${instant} at time zone 'Asia/Ho_Chi_Minh') - interval '12 months') at time zone 'Asia/Ho_Chi_Minh'`;

/**
 * FR-AUD-06, FR-QR-11: removes gate scan rows older than 12 months. sa_retention may only DELETE and read
 * (id, occurred_at), so no FOR UPDATE and no other column.
 */
@Injectable()
export class GateScanRetentionHandler implements RetentionHandler, OnModuleInit {
  readonly kind = 'gate_scan_log';
  constructor(
    private readonly database: RetentionDatabase,
    private readonly registry: RetentionRegistry,
  ) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  async sweep(cutoff: RetentionCutoff): Promise<RetentionCounts> {
    let removed = 0;
    for (;;) {
      const n = await this.database.run(cutoff, async (client) => {
        // The Clock instant selects the rows. The second condition mirrors the DB guard (same
        // transaction now()), so an app clock slightly ahead cannot make the whole batch fail.
        const result = await client.query(
          `delete from gate_scan_log where id in (
             select id from gate_scan_log
              where occurred_at < ${keptFrom('$1::timestamptz')}
                and occurred_at < ${keptFrom('now()')}
              order by id limit $2)`,
          [cutoff.now, BATCH],
        );
        return result.rowCount ?? 0;
      });
      removed += n;
      if (n < BATCH) break;
    }
    return { marked: 0, removed };
  }
}
