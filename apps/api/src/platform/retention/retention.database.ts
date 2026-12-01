import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';
import { businessDate, Clock } from '../clock/clock';
import { guardPool } from '../db/guard-pool';
import { AppError } from '../errors/app-error';

export const RETENTION_URL = Symbol('RETENTION_URL');
export interface RetentionCutoff {
  now: Date;
  today: string;
}

/** Separate login/pool, never SET ROLE from sa_app. The owning data module supplies its SQL. */
@Injectable()
export class RetentionDatabase implements OnModuleDestroy {
  private readonly pool?: Pool;
  constructor(
    @Inject(RETENTION_URL) url: string | undefined,
    private readonly clock: Clock,
  ) {
    if (!url) return;
    if (decodeURIComponent(new URL(url).username) !== 'sa_retention')
      throw new Error('RETENTION_DATABASE_URL must use sa_retention');
    this.pool = guardPool(
      new Pool({
        connectionString: url,
        max: 2,
        connectionTimeoutMillis: 2000,
        query_timeout: 10_000,
      }),
    );
  }
  get configured(): boolean {
    return this.pool !== undefined;
  }
  requireConfigured(): void {
    if (!this.pool)
      throw new AppError(503, 'RETENTION_NOT_CONFIGURED', 'Chưa cấu hình kết nối retention');
  }
  cutoff(): RetentionCutoff {
    const now = this.clock.now();
    return { now, today: businessDate(now) };
  }
  async run<T>(cutoff: RetentionCutoff, work: (client: PoolClient) => Promise<T>): Promise<T> {
    this.requireConfigured();
    const client = await this.pool!.connect();
    try {
      await client.query('BEGIN');
      // DB time is a safety check against the DB trigger, not the business cutoff. No data is
      // selected by DB now(): handlers always use the injected Clock's date and instant.
      const { rows } = await client.query<{ role: string; today: string }>(
        "select current_user as role, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text as today",
      );
      if (rows[0]?.role !== 'sa_retention')
        throw new AppError(503, 'RETENTION_ROLE_INVALID', 'Kết nối retention không hợp lệ');
      if (cutoff.today > rows[0]!.today)
        throw new AppError(
          503,
          'RETENTION_CLOCK_AHEAD',
          'Đồng hồ ứng dụng đi trước ngày cơ sở dữ liệu',
        );
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }
}
