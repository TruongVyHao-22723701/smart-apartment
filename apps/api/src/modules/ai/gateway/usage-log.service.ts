import { Injectable, Logger } from '@nestjs/common';
import { Clock, TxRunner } from '../../../platform';
import type { AiBranch, AiFeature, UsageStatus } from './types';

export interface UsageEntry {
  feature: AiFeature;
  branch: AiBranch;
  status: UsageStatus;
  requestedBy?: string | null;
  modelName?: string;
  modelVersion?: string;
  latencyMs?: number;
  tokensIn?: number;
  tokensOut?: number;
}

/** Provider metadata is untrusted: clamp so a bad value cannot make the INSERT (and the NFR-11 row) fail. */
const count = (n: number | undefined): number | null =>
  n === undefined || !Number.isFinite(n)
    ? null
    : Math.min(2_000_000_000, Math.max(0, Math.round(n)));

/**
 * UsageLogger (ADR-P15 #11, NFR-11): one metadata row per AI run or refusal. No prompt, answer or payload.
 * It runs in its own short transaction and never throws into the caller: a failed log write must not turn
 * a refusal or a fallback into a different outcome (the safe error code is logged, nothing else).
 */
@Injectable()
export class AiUsageLogger {
  private readonly log = new Logger('ai-usage');
  constructor(
    private readonly tx: TxRunner,
    private readonly clock: Clock,
  ) {}

  async record(entry: UsageEntry): Promise<void> {
    try {
      await this.tx.run((tx) =>
        tx.db
          .insertInto('ai_usage_log')
          .values({
            feature: entry.feature,
            branch: entry.branch,
            status: entry.status,
            requested_by: entry.requestedBy ?? null,
            model_name: entry.modelName?.slice(0, 100) ?? null,
            model_version: entry.modelVersion?.slice(0, 50) ?? null,
            latency_ms: count(entry.latencyMs),
            tokens_in: count(entry.tokensIn),
            tokens_out: count(entry.tokensOut),
            at: this.clock.now(),
          })
          .execute(),
      );
    } catch (e) {
      this.log.error(`ai_usage_log_write_failed:${e instanceof Error ? e.name : 'unknown'}`);
    }
  }
}
