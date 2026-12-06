import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  RetentionDatabase,
  RetentionRegistry,
  type RetentionCutoff,
  type RetentionCounts,
  type RetentionHandler,
} from '../../platform';

const BATCH = 500;
const keptFrom = (instant: string) =>
  `((${instant} at time zone 'Asia/Ho_Chi_Minh') - interval '12 months') at time zone 'Asia/Ho_Chi_Minh'`;

/** D-022: blanks parcel.receiver_name (direct PII) 12 months after hand-over. The parcel row itself stays. */
@Injectable()
export class ParcelRetentionHandler implements RetentionHandler, OnModuleInit {
  readonly kind = 'parcel_receiver_name';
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
        const result = await client.query(
          `update parcel set receiver_name = null where id in (
             select id from parcel
              where receiver_name is not null
                and delivered_at < ${keptFrom('$1::timestamptz')}
                and delivered_at < ${keptFrom('now()')}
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
