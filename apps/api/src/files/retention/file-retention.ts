import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  RetentionDatabase,
  RetentionRegistry,
  type RetentionCutoff,
  type RetentionCounts,
  type RetentionHandler,
} from '../../platform';
import { FileStorage } from '../file-storage';

const BATCH = 100;
/** The FILES owner supplies its queries. sa_retention only sees its column-level grants. */
@Injectable()
export class FileRetentionHandler implements RetentionHandler, OnModuleInit {
  readonly kind = 'files';
  constructor(
    private readonly database: RetentionDatabase,
    private readonly registry: RetentionRegistry,
    private readonly storage: FileStorage,
  ) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  async sweep(cutoff: RetentionCutoff): Promise<RetentionCounts> {
    let marked = 0;
    // retention_until is the FIRST permitted cleanup date, matching the current DB guard (RV-07).
    // A missing deadline is never inferred from created_at/purpose/attachment state (SR-06).
    for (;;) {
      const n = await this.database.run(cutoff, async (client) => {
        const rows = await client.query<{ id: string }>(
          'select id from file_object where deleted_at is null and retention_until <= $1::date order by id limit $2 for update skip locked',
          [cutoff.today, BATCH],
        );
        if (!rows.rowCount) return 0;
        const result = await client.query(
          'update file_object set deleted_at=$1 where id=any($2::bigint[]) and deleted_at is null',
          [cutoff.now, rows.rows.map((r) => r.id)],
        );
        return result.rowCount ?? 0;
      });
      marked += n;
      if (n < BATCH) break;
    }
    let removed = 0;
    let cursor = '0';
    // Retry all committed tombstones, including those left by a crash before unlink. Keyset
    // pagination must advance past already missing files or the first page would starve later ones.
    for (;;) {
      const files = await this.database.run(
        cutoff,
        async (client) =>
          (
            await client.query<{ id: string; storage_key: string }>(
              'select id, storage_key from file_object where id > $1::bigint and deleted_at is not null and deleted_at <= $2 and retention_until <= $3::date order by id limit $4',
              [cursor, cutoff.now, cutoff.today, BATCH],
            )
          ).rows,
      );
      for (const file of files) if (await this.storage.removeExpired(file.storage_key)) removed++;
      if (files.length < BATCH) break;
      cursor = files[files.length - 1]!.id;
    }
    return { marked, removed };
  }
}
