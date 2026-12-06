import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { Clock, TxRunner } from '../../../../platform';
import { LlmSettings } from './llm.config';

/**
 * Daily cap on external calls (D-173, default 200). The counter is one row per Vietnam business day, bumped by a
 * single atomic upsert that refuses to pass the cap, so concurrent requests cannot overshoot it.
 */
@Injectable()
export class LlmBudget {
  constructor(
    private readonly settings: LlmSettings,
    private readonly tx: TxRunner,
    private readonly clock: Clock,
  ) {}

  /** Reserves one call; false = the cap is reached (the caller answers locally). */
  async take(): Promise<boolean> {
    const cap = this.settings.dailyCap;
    if (cap <= 0) return false;
    const day = this.clock.today();
    return this.tx.run(async (tx) => {
      const res = await sql<{ calls: number }>`
        INSERT INTO ai_llm_call_day (day, calls) VALUES (${day}::date, 1)
        ON CONFLICT (day) DO UPDATE SET calls = ai_llm_call_day.calls + 1
          WHERE ai_llm_call_day.calls < ${cap}
        RETURNING calls`.execute(tx.db);
      return res.rows.length === 1;
    });
  }

  async usedToday(): Promise<number> {
    const day = this.clock.today();
    return this.tx.run(async (tx) => {
      const row = await tx.db
        .selectFrom('ai_llm_call_day')
        .select('calls')
        .where('day', '=', sql<Date>`${day}::date`)
        .executeTakeFirst();
      return row?.calls ?? 0;
    });
  }
}
