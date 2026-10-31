import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Clock } from '../clock/clock';
import { TxRunner } from '../tx/tx-context';
import { cronDedupeKey, cronSlot, type SlotUnit } from './cron-slot';
import { JobQueuePort } from './job-queue.port';
import { safeError } from './job-worker';

/** A schedule declared in code (sequence-detailed §3: no cron expressions, Vietnam time). */
export interface Schedule {
  /** Handler key of the job to enqueue, at most 50 characters; one schedule per kind. */
  kind: string;
  /** One job per minute, hour or day of Vietnam time. */
  every: SlotUnit;
  /**
   * Minutes after the start of the slot when the job becomes due, for example 120 with `day` for
   * 02:00. Must be shorter than the slot. Default 0.
   */
  offsetMinutes?: number;
  /** Default 5 (JobQueuePort). */
  maxAttempts?: number;
}

export interface SchedulerOptions {
  /** How often the scheduler looks for due slots. Shorter than a minute, so no minute slot is skipped. */
  tickMs: number;
}

export interface TickResult {
  /** Jobs enqueued by this tick. */
  created: number;
  /** Schedules whose enqueue failed; the next tick tries again. */
  failed: number;
}

const SLOT_MINUTES: Record<SlotUnit, number> = { minute: 1, hour: 60, day: 1440 };
const MINUTE_MS = 60_000;

/**
 * Slot scheduler on `JobQueuePort` (T08-L0B-2, SEQ-F5). Each tick enqueues the latest due slot of
 * every schedule with `dedupe_key = cron:<kind>:<slot>`, so a second tick, a second process or a
 * slot already `done` adds nothing, and a machine that was stopped catches up on the latest slot
 * only. The job payload carries the slot, so the handler knows which period it serves.
 */
@Injectable()
export class JobScheduler implements OnModuleDestroy {
  private readonly logger = new Logger(JobScheduler.name);
  private readonly schedules = new Map<string, Schedule>();
  private options: SchedulerOptions = { tickMs: 15_000 };
  private timer: NodeJS.Timeout | undefined;
  private inFlight: Promise<unknown> | undefined;
  private running = false;

  constructor(
    private readonly queue: JobQueuePort,
    private readonly tx: TxRunner,
    private readonly clock: Clock,
  ) {}

  /** Call from a module's `onModuleInit`; `main.ts` starts the scheduler after init. */
  register(schedule: Schedule): void {
    const offset = schedule.offsetMinutes ?? 0;
    if (schedule.kind.length === 0 || schedule.kind.length > 50) {
      throw new Error(`schedule kind length: ${schedule.kind}`);
    }
    if (!Number.isInteger(offset) || offset < 0 || offset >= SLOT_MINUTES[schedule.every]) {
      throw new Error(`schedule ${schedule.kind}: offsetMinutes must lie inside the slot`);
    }
    if (this.schedules.has(schedule.kind)) {
      throw new Error(`schedule ${schedule.kind} is already registered`);
    }
    this.schedules.set(schedule.kind, { ...schedule, offsetMinutes: offset });
  }

  configure(options: Partial<SchedulerOptions>): void {
    this.options = { ...this.options, ...options };
  }

  /** The slot due now: the slot of `now - offset`, so a daily 02:00 job still belongs to yesterday at 01:00. */
  dueSlot(schedule: Schedule, now: Date): { slot: string; dedupeKey: string } {
    const shifted = new Date(now.getTime() - (schedule.offsetMinutes ?? 0) * MINUTE_MS);
    return {
      slot: cronSlot(shifted, schedule.every),
      dedupeKey: cronDedupeKey(schedule.kind, shifted, schedule.every),
    };
  }

  /** Enqueues the due slot of every schedule, one transaction each. Public so tests drive it without timers. */
  async tickOnce(): Promise<TickResult> {
    const now = this.clock.now();
    const result: TickResult = { created: 0, failed: 0 };
    for (const schedule of this.schedules.values()) {
      const { slot, dedupeKey } = this.dueSlot(schedule, now);
      try {
        const { created } = await this.tx.run((tx) =>
          this.queue.enqueue(tx, {
            kind: schedule.kind,
            payload: { slot },
            dedupeKey,
            maxAttempts: schedule.maxAttempts,
          }),
        );
        if (created) result.created++;
      } catch (err) {
        result.failed++;
        this.logger.warn(`schedule ${schedule.kind} slot ${slot} not enqueued: ${safeError(err)}`);
      }
    }
    return result;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const tick = (): void => {
      if (!this.running) return;
      this.inFlight = this.tickOnce()
        .catch(() => undefined)
        .finally(() => {
          this.inFlight = undefined;
          if (this.running) this.timer = setTimeout(tick, this.options.tickMs);
        });
    };
    tick();
  }

  /** Stops ticking and waits for a tick in progress, so no enqueue outlives the connection pool. */
  async stop(): Promise<void> {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.inFlight;
  }

  async onModuleDestroy(): Promise<void> {
    await this.stop();
  }
}
