import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  AppError,
  AuditService,
  EventBus,
  JobQueuePort,
  JobWorker,
  type ClaimedJob,
  type JobResult,
  type ReadingsLockedPayload,
  type TxContext,
} from '../../../platform';
import { BillingPeriodReader } from '../../mtr';
import { AiRunGate } from '../control';
import { AiUsageLogger } from '../gateway';
import { AnomalyService } from './anomaly.service';

/** Job kind of the automatic A3 run after a reading lock (DATA-2). */
export const A3_PERIOD_JOB = 'ai.a3_period';
const MODEL = { name: 'a3-rules-stats', version: '1' };

/**
 * DATA-2: when the BQL head approves the lock of a period's water readings, A3 runs on that period without
 * anyone pressing "Chạy". MTR publishes `ReadingsLocked` inside the lock transaction; this subscriber only
 * queues a job there (`dedupe_key` = the period, so a replayed event adds nothing), and the worker runs the
 * same rules and thresholds as `POST /ai/a3/run` after the lock has committed. A failure of A3 therefore never
 * undoes a lock. The job passes the AI controls like a manual run: Kill Switch (`AI_STOPPED`) and the A3
 * feature flag both mean "nothing runs", logged as usage and audit; the flags can still be made by hand later.
 * Idempotent: the unique index on `anomaly_flag` ignores a flag that already exists.
 */
@Injectable()
export class AnomalyAutoRun implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly queue: JobQueuePort,
    private readonly worker: JobWorker,
    private readonly periods: BillingPeriodReader,
    private readonly gate: AiRunGate,
    private readonly usage: AiUsageLogger,
    private readonly anomaly: AnomalyService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('ReadingsLocked', (tx, p) => this.enqueue(tx, p));
    this.worker.register(A3_PERIOD_JOB, (tx, job) => this.handle(tx, job));
  }

  async enqueue(tx: TxContext, p: ReadingsLockedPayload): Promise<void> {
    await this.queue.enqueue(tx, {
      kind: A3_PERIOD_JOB,
      payload: { period_id: p.periodId },
      dedupeKey: `${A3_PERIOD_JOB}:${p.periodId}`,
      requestedBy: p.actorUserId,
    });
  }

  async handle(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const periodId = String(job.payload['period_id']);
    const period = await this.periods.get(tx, periodId);
    if (!period || !period.readingsLocked) return { skipped_not_locked: 1 };
    const skip = async (reason: 'kill_switch' | 'feature_off'): Promise<JobResult> => {
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'ai.a3_auto_skipped',
        objectType: 'anomaly_flag',
        after: { period_id: periodId, period_code: period.code, trigger: 'period_lock' },
        reason,
      });
      return reason === 'kill_switch' ? { skipped_kill_switch: 1 } : { skipped_feature_off: 1 };
    };
    try {
      await this.gate.assertCanRun('a3');
    } catch (e) {
      if (e instanceof AppError && e.code === 'AI_STOPPED') {
        await this.usage.record({ feature: 'a3', branch: 'local', status: 'refused_kill_switch' });
        return skip('kill_switch');
      }
      if (e instanceof AppError && e.code === 'AI_DISABLED') return skip('feature_off');
      throw e;
    }
    const t0 = performance.now();
    const out = await this.anomaly.runForPeriod(tx, period.code);
    await this.usage.record({
      feature: 'a3',
      branch: 'local',
      status: 'ok',
      modelName: MODEL.name,
      modelVersion: MODEL.version,
      latencyMs: performance.now() - t0,
    });
    return {
      units_checked: out.units_checked,
      units_skipped: out.units_skipped,
      flags_created: out.flags_created,
    };
  }
}
