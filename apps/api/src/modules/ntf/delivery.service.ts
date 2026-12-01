import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import {
  Clock,
  JobQueuePort,
  JobScheduler,
  JobWorker,
  type ClaimedJob,
  type JobResult,
  type TxContext,
} from '../../platform';
import { MAX_DELIVERY_ATTEMPTS, RETRY_BACKOFF_MINUTES } from './ntf.common';

export const DELIVER_JOB = 'ntf.deliver';
export const RETRY_SWEEP_JOB = 'ntf.retry_sweep';
export const EXPIRE_SWEEP_JOB = 'ntf.expire_sweep';
const RETRY_SWEEP_OFFSET_MINUTES = 10;
const EXPIRE_SWEEP_OFFSET_MINUTES = 5;
const BATCH = 200;
const SWEEP_LIMIT = 100;
const INSERT_CHUNK = 400;

export interface Recipient {
  residencyId: string;
  personId: string;
  buildingId: string;
}

export type ChannelResult = { ok: true } | { ok: false; error: string };

/**
 * The external channel (FR-NTF-05). `PushChannel` (Web Push, D-135) is bound in `NtfModule` and falls
 * back to `SimulatedChannel` for what push does not cover; email and SMS are not approved. `error` is a
 * short code without personal data.
 */
export abstract class SimChannel {
  abstract send(
    delivery: { deliveryId: string; announcementId: string },
    tx: TxContext,
  ): Promise<ChannelResult>;
}

/** Fails a share of the sends so the "Gửi lỗi" and retry paths can be shown (`NTF_SIM_FAIL_PERCENT`). */
@Injectable()
export class SimulatedChannel extends SimChannel {
  private readonly failPercent = clampPercent(process.env.NTF_SIM_FAIL_PERCENT);

  send(): Promise<ChannelResult> {
    const failed = this.failPercent > 0 && Math.random() * 100 < this.failPercent;
    return Promise.resolve(failed ? { ok: false, error: 'SIM_CHANNEL_UNAVAILABLE' } : { ok: true });
  }
}

function clampPercent(value: string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

/**
 * Outbox of notices (seq-07, FR-NTF-04/05): `notice_delivery` rows are written in the transaction
 * that publishes, so a notice and its recipients commit together; the job only works through rows.
 * The in-app channel needs no sending (the row is `sent` when published). The external channel
 * (`sim_external`, Web Push or the simulation) is sent by `ntf.deliver`, retried up to `MAX_DELIVERY_ATTEMPTS`, and a row is never
 * `sent` after a failure.
 */
@Injectable()
export class DeliveryService implements OnModuleInit {
  constructor(
    private readonly queue: JobQueuePort,
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    @Inject(Clock) private readonly clock: Clock,
    private readonly channel: SimChannel,
  ) {}

  onModuleInit(): void {
    this.worker.register(DELIVER_JOB, (tx, job) => this.deliver(tx, job));
    this.worker.register(RETRY_SWEEP_JOB, (tx) => this.retrySweep(tx));
    this.worker.register(EXPIRE_SWEEP_JOB, (tx) => this.expireSweep(tx));
    this.scheduler.register({
      kind: RETRY_SWEEP_JOB,
      every: 'hour',
      offsetMinutes: RETRY_SWEEP_OFFSET_MINUTES,
    });
    this.scheduler.register({
      kind: EXPIRE_SWEEP_JOB,
      every: 'day',
      offsetMinutes: EXPIRE_SWEEP_OFFSET_MINUTES,
    });
  }

  /**
   * One in-app row (`sent`) and one simulated-external row (`queued`) per recipient, then the
   * `ntf.deliver` job, all in the caller's transaction. Returns the number of recipients.
   */
  async open(
    tx: TxContext,
    announcementId: string,
    recipients: readonly Recipient[],
  ): Promise<number> {
    const now = this.clock.now();
    for (let i = 0; i < recipients.length; i += INSERT_CHUNK) {
      const rows = recipients.slice(i, i + INSERT_CHUNK).flatMap((r) => [
        {
          announcement_id: announcementId,
          residency_id: r.residencyId,
          person_id: r.personId,
          building_id: r.buildingId,
          channel: 'in_app',
          status: 'sent' as const,
          sent_at: now,
        },
        {
          announcement_id: announcementId,
          residency_id: r.residencyId,
          person_id: r.personId,
          building_id: r.buildingId,
          channel: 'sim_external',
          status: 'queued' as const,
        },
      ]);
      await tx.db.insertInto('notice_delivery').values(rows).execute();
    }
    if (recipients.length > 0) await this.enqueue(tx, announcementId, 0);
    return recipients.length;
  }

  private async enqueue(
    tx: TxContext,
    announcementId: string,
    round: number,
    runAt?: Date,
  ): Promise<void> {
    await this.queue.enqueue(tx, {
      kind: DELIVER_JOB,
      payload: { announcement_id: announcementId },
      // One job per (announcement, retry round): a second run of the same round adds nothing.
      dedupeKey: `${DELIVER_JOB}:${announcementId}:a${round}`,
      runAt,
    });
  }

  /** Handler of `ntf.deliver`: sends the queued and failed rows of one announcement. */
  async deliver(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const announcementId = String(job.payload.announcement_id);
    const notice = await tx.db
      .selectFrom('announcement')
      .select('status')
      .where('id', '=', announcementId)
      .executeTakeFirst();
    // A withdrawn or expired notice is not sent any more.
    if (notice?.status !== 'published') return { sent: 0, failed: 0, skipped: 1 };
    let sent = 0;
    let failed = 0;
    let lastId = '0';
    for (;;) {
      const rows = await tx.db
        .selectFrom('notice_delivery')
        .select(['id', 'attempts'])
        .where('announcement_id', '=', announcementId)
        .where('channel', '=', 'sim_external')
        .where('status', 'in', ['queued', 'failed'])
        .where('attempts', '<', MAX_DELIVERY_ATTEMPTS)
        .where('id', '>', lastId)
        .orderBy('id')
        .limit(BATCH)
        .forUpdate()
        .skipLocked()
        .execute();
      if (rows.length === 0) break;
      for (const row of rows) {
        const id = String(row.id);
        lastId = id;
        const outcome = await this.channel.send({ deliveryId: id, announcementId }, tx);
        const now = this.clock.now();
        if (outcome.ok) {
          sent += 1;
          await tx.db
            .updateTable('notice_delivery')
            .set({ status: 'sent', attempts: row.attempts + 1, sent_at: now, last_error: null })
            .where('id', '=', id)
            .execute();
        } else {
          failed += 1;
          await tx.db
            .updateTable('notice_delivery')
            .set({
              status: 'failed',
              attempts: row.attempts + 1,
              last_error: outcome.error.slice(0, 300),
            })
            .where('id', '=', id)
            .execute();
        }
      }
    }
    const left = await this.nextRetry(tx, announcementId);
    if (left !== undefined) {
      const wait =
        RETRY_BACKOFF_MINUTES[Math.min(left - 1, RETRY_BACKOFF_MINUTES.length - 1)] ?? 120;
      await this.enqueue(
        tx,
        announcementId,
        left,
        new Date(this.clock.now().getTime() + wait * 60_000),
      );
    }
    return { sent, failed };
  }

  /** Smallest attempt count among the rows that can still be retried, or `undefined`. */
  private async nextRetry(tx: TxContext, announcementId: string): Promise<number | undefined> {
    const row = await tx.db
      .selectFrom('notice_delivery')
      .select(sql<number | null>`min(attempts)`.as('min_attempts'))
      .where('announcement_id', '=', announcementId)
      .where('channel', '=', 'sim_external')
      .where('status', 'in', ['queued', 'failed'])
      .where('attempts', '<', MAX_DELIVERY_ATTEMPTS)
      .executeTakeFirst();
    const min = row?.min_attempts;
    return min === null || min === undefined ? undefined : Number(min);
  }

  /**
   * Hourly: a published notice with rows still waiting (the job died, or a retry was never queued)
   * gets its `ntf.deliver` job again. The key carries the retry round, so a healthy notice is not
   * enqueued twice.
   */
  async retrySweep(tx: TxContext): Promise<JobResult> {
    const rows = await tx.db
      .selectFrom('notice_delivery as d')
      .innerJoin('announcement as a', 'a.id', 'd.announcement_id')
      .select(['d.announcement_id', sql<number>`min(d.attempts)`.as('min_attempts')])
      .where('a.status', '=', 'published')
      .where('d.channel', '=', 'sim_external')
      .where('d.status', 'in', ['queued', 'failed'])
      .where('d.attempts', '<', MAX_DELIVERY_ATTEMPTS)
      .groupBy('d.announcement_id')
      .orderBy('d.announcement_id')
      .limit(SWEEP_LIMIT)
      .execute();
    let enqueued = 0;
    for (const r of rows) {
      const result = await this.queue.enqueue(tx, {
        kind: DELIVER_JOB,
        payload: { announcement_id: String(r.announcement_id) },
        dedupeKey: `${DELIVER_JOB}:${r.announcement_id}:a${Number(r.min_attempts)}`,
      });
      if (result.created) enqueued += 1;
    }
    return { enqueued };
  }

  /** Daily: a published notice past `valid_until` goes to the history (FR-NTF-07). */
  async expireSweep(tx: TxContext): Promise<JobResult> {
    const rows = await tx.db
      .updateTable('announcement')
      .set({ status: 'expired' })
      .where('status', '=', 'published')
      .where('valid_until', 'is not', null)
      .where('valid_until', '<=', this.clock.now())
      .returning('id')
      .execute();
    return { expired: rows.length };
  }
}
