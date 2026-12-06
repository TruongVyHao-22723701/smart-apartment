import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import {
  ApprovalPort,
  AppError,
  AuditService,
  Clock,
  DebtSummaryReader,
  EventBus,
  IdempotencyService,
  JobQueuePort,
  JobScheduler,
  JobWorker,
  type ClaimedJob,
  type JobResult,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../../platform';
import { type RequestInfo, badField, dateText, isRealDate } from './people.common';
import type { EndResidencyDto, ResidencyDto } from './people.dto';
import { ResidencyService, type Row, view } from './residency.service';

export const APPLY_END_JOB = 'residency.apply_end';
export const SWEEP_END_JOB = 'residency.sweep_end';
/** Relations one sweep run ends; a longer backlog is finished by the next daily slot. */
const SWEEP_LIMIT = 500;
/** The sweep runs shortly after 00:00 Vietnam time (the daily slot starts at midnight). */
const SWEEP_OFFSET_MINUTES = 5;

const conflict = (title: string, detail?: string) =>
  new AppError(409, 'STATE_CONFLICT', title, detail);

/** `YYYY-MM-DD` plus one calendar day (pure calendar arithmetic, no time zone). */
export const nextDay = (ymd: string): string =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Whole VND with dot thousands separators (`1.250.000`), no locale data needed. */
const vnd = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** First instant of a Vietnam business day (UTC+7, no daylight saving). */
const startOfDay = (ymd: string): Date => new Date(`${ymd}T00:00:00+07:00`);

/**
 * RES / ending a relation (FR-RES-04, 05, 10; T08-S01-3; data-model §4.1). Policy already stops rights
 * at 00:00 after `valid_to` on every request, so this service only moves the row to `ended` and
 * publishes `ResidencyEnded`: at once when the end date is past, by `residency.apply_end` when it is
 * today or later, and by the daily `residency.sweep_end` for any job that was lost. Every path goes
 * through `markEnded` on a locked, re-read row, so a second run changes nothing.
 */
@Injectable()
export class ResidencyEndService implements OnModuleInit {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly approvals: ApprovalPort,
    private readonly events: EventBus,
    private readonly queue: JobQueuePort,
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    private readonly residencies: ResidencyService,
    private readonly clock: Clock,
    private readonly debts: DebtSummaryReader,
  ) {}

  onModuleInit(): void {
    this.worker.register(APPLY_END_JOB, (tx, job) => this.applyEnd(tx, job));
    this.worker.register(SWEEP_END_JOB, (tx) => this.sweepEnd(tx));
    this.scheduler.register({
      kind: SWEEP_END_JOB,
      every: 'day',
      offsetMinutes: SWEEP_OFFSET_MINUTES,
    });
  }

  async end(
    actor: Actor,
    id: string,
    input: EndResidencyDto,
    req: RequestInfo,
  ): Promise<ResidencyDto> {
    if (!isRealDate(input.valid_to)) throw badField('valid_to', 'invalid');
    // 403 for a role that never ends relations; 404 for a missing one or one outside the building.
    await this.enforcer.authorizeObject(
      actor,
      'residency.end',
      () => this.residencies.residencyRef(id),
      req.requestId,
    );
    const reason = input.retro_end_reason?.trim() || null;
    const debtReason = input.debt_reason?.trim() || null;
    const row = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ valid_to: input.valid_to, reason, debtReason }),
        });
        if (claim.kind === 'replay') {
          return this.residencies.load(tx, (claim.body as { id: string }).id);
        }
      }
      const before = await this.residencies.load(tx, id, true);
      if (before.status !== 'active') {
        throw conflict(
          'Chỉ quan hệ đang hiệu lực mới kết thúc được',
          `trạng thái ${before.status}`,
        );
      }
      if (input.valid_to < before.valid_from) {
        throw new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ', undefined, [
          { field: 'valid_to', code: 'BEFORE_VALID_FROM' },
        ]);
      }
      const today = this.clock.today();
      if (before.valid_to !== null && before.valid_to < today && input.valid_to >= today) {
        // Past its end date but not yet closed by the job: rights already stopped, so a later date would revive them.
        throw conflict(
          'Quan hệ đã quá hạn, không thể kéo dài ngày kết thúc',
          `valid_to hiện tại ${before.valid_to}`,
        );
      }
      const retroactive = input.valid_to < today;
      if (retroactive && !reason) {
        throw new AppError(422, 'REASON_REQUIRED', 'Cần nhập lý do kết thúc hồi tố', undefined, [
          { field: 'retro_end_reason', code: 'REQUIRED' },
        ]);
      }
      // LC-05 (D-177): the debt stays with the unit, but ending a relation while it owes needs a stated reason.
      const debt = (await this.debts.summary(tx, [before.unit_id], today)).get(before.unit_id);
      const outstanding = debt?.outstandingVnd ?? 0;
      if (outstanding > 0 && !debtReason) {
        throw new AppError(
          422,
          'DEBT_OUTSTANDING',
          'Căn hộ còn công nợ, cần nhập lý do để kết thúc',
          `Căn còn nợ ${vnd(outstanding)} đ. Nhập lý do để vẫn kết thúc; nợ vẫn thuộc căn.`,
          [{ field: 'debt_reason', code: 'REQUIRED' }],
          { outstanding_vnd: outstanding, overdue_vnd: debt?.overdueVnd ?? 0 },
        );
      }
      await tx.db
        .updateTable('residency')
        .set({ valid_to: input.valid_to, retro_end_reason: retroactive ? reason : null })
        .where('id', '=', id)
        .execute();
      if (retroactive) {
        await this.markEnded(tx, { ...before, valid_to: input.valid_to }, true, actor.userId);
      } else {
        // The end date is today or later: stay `active`, the job closes the row after that day.
        await this.queue.enqueue(tx, {
          kind: APPLY_END_JOB,
          payload: { residency_id: id },
          dedupeKey: `${APPLY_END_JOB}:${id}:${input.valid_to}`,
          runAt: startOfDay(nextDay(input.valid_to)),
          requestedBy: actor.userId,
        });
      }
      const after = await this.residencies.load(tx, id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'residency.end',
        objectType: 'residency',
        objectId: id,
        buildingId: after.building_id,
        before: { status: before.status, valid_to: before.valid_to },
        after: {
          status: after.status,
          valid_to: after.valid_to,
          retroactive,
          ...(outstanding > 0 ? { outstanding_vnd: outstanding } : {}),
        },
        reason:
          [
            retroactive ? reason : null,
            outstanding > 0 ? `Còn nợ ${vnd(outstanding)} đ: ${debtReason}` : null,
          ]
            .filter((x) => x !== null)
            .join('; ') || undefined,
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return after;
    });
    return view(row, true);
  }

  /** Job `residency.apply_end`: closes one relation whose end date has passed; a no-op in every other state. */
  async applyEnd(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const id = String(job.payload.residency_id ?? '');
    if (!/^\d{1,18}$/.test(id)) return { noop: 1 };
    const row = await tx.db
      .selectFrom('residency')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) return { noop: 1 };
    return this.closeIfDue(tx, await this.residencies.load(tx, id, true));
  }

  /**
   * Job `residency.sweep_end`: safety net for `apply_end` jobs that were lost or late. It only queues one
   * `apply_end` job per overdue relation (own dedupe key per day), so a subscriber that keeps failing on one
   * relation retries that job alone and never rolls back the others.
   */
  async sweepEnd(tx: TxContext): Promise<JobResult> {
    const today = this.clock.today();
    const due = await tx.db
      .selectFrom('residency')
      .select(['id', dateText('valid_to').as('valid_to')])
      .where('status', '=', 'active')
      .where('valid_to', '<', today as unknown as Date)
      .orderBy('id')
      .limit(SWEEP_LIMIT)
      .execute();
    for (const { id, valid_to } of due) {
      await this.queue.enqueue(tx, {
        kind: APPLY_END_JOB,
        payload: { residency_id: id },
        dedupeKey: `${APPLY_END_JOB}:${id}:${valid_to}:sweep:${today}`,
        runAt: this.clock.now(),
      });
    }
    return { queued: due.length, scanned: due.length };
  }

  /** `row` is locked and freshly read; anything but "active and past its end date" is left alone. */
  private async closeIfDue(tx: TxContext, row: Row): Promise<JobResult> {
    if (row.status !== 'active' || row.valid_to === null || row.valid_to >= this.clock.today()) {
      return { noop: 1 }; // changed since the job was queued, or not due yet
    }
    await this.markEnded(tx, { ...row, valid_to: row.valid_to }, false, null);
    await this.audit.record(tx, {
      actorUserId: null,
      action: 'residency.end_applied',
      objectType: 'residency',
      objectId: row.id,
      buildingId: row.building_id,
      before: { status: 'active', valid_to: row.valid_to },
      after: { status: 'ended', valid_to: row.valid_to },
    });
    return { ended: 1 };
  }

  /**
   * Sets `ended`, withdraws any approval still waiting on the relation and publishes `ResidencyEnded`
   * in the caller's transaction: a failing subscriber rolls the whole request or job back (mechanism B).
   * `row` is locked and `active` with a `valid_to` (callers check).
   */
  private async markEnded(
    tx: TxContext,
    row: Row & { valid_to: string },
    retroactive: boolean,
    byUserId: string | null,
  ): Promise<void> {
    await tx.db
      .updateTable('residency')
      .set({ status: 'ended' })
      .where('id', '=', row.id)
      .execute();
    await this.approvals.cancelPending(
      tx,
      { subjectType: 'residency', subjectId: row.id },
      { userId: byUserId, reason: 'Quan hệ cư trú đã kết thúc' },
    );
    await this.residencies.syncOccupancy(tx, row.unit_id);
    await this.events.publish(tx, 'ResidencyEnded', {
      residencyId: row.id,
      personId: row.person_id,
      unitId: row.unit_id,
      buildingId: row.building_id,
      validTo: row.valid_to,
      retroactive,
    });
  }
}
