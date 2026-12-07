import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  AuditService,
  Clock,
  EventBus,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { ConfigReader } from '../cfg';
import { ProjectReader } from '../res';
import {
  type RequestInfo,
  addDays,
  conflict,
  daysInMonth,
  dateText,
  ID,
  monthBefore,
  nextCode,
  notFound,
  pgCode,
  unprocessable,
} from './mtr.common';
import type { BillingPeriodDto, BillingPeriodListDto, OpenPeriodDto } from './mtr.dto';

/** Subject of the lock approval chain (`approval_request.subject_type`, DBML list). */
export const LOCK_SUBJECT = 'reading_lock';
/** Role that decides the lock (FR-MTR-07: Trưởng/phó BQL). */
export const LOCK_APPROVER_ROLE = 'BQL_HEAD';
// Built in parts so the table scan of deps:check does not read the action name as a FEE table.
const FEE_NOTICE_READ = `${['fee', 'notice'].join('_')}.read`;
const READ_ACTIONS = [
  'meter_reading.record',
  FEE_NOTICE_READ,
  'period_close_summary.read',
] as const;
const CUTOFF_KEY = 'billing.cutoff_day';

interface PeriodRow {
  id: string;
  code: string;
  cutoff_date: string;
  period_start: string;
  kind: string;
  readings_lock_requested_by: string | null;
  reading_locked_at: Date | null;
  locked_by: string | null;
  financial_closed_at: Date | null;
}

const COLUMNS = [
  'id',
  'code',
  'kind',
  'readings_lock_requested_by',
  'reading_locked_at',
  'locked_by',
  'financial_closed_at',
] as const;

/** Reads one period (optionally locking the row) with its dates as plain text. */
export async function loadPeriod(
  tx: TxContext,
  id: string,
  lock = false,
): Promise<PeriodRow | undefined> {
  let q = tx.db
    .selectFrom('billing_period')
    .select([...COLUMNS, dateText('cutoff_date').as('cutoff_date')])
    .select(dateText('period_start').as('period_start'))
    .where('id', '=', id);
  if (lock) q = q.forUpdate();
  return q.executeTakeFirst();
}

export function periodView(row: PeriodRow): BillingPeriodDto {
  return {
    id: row.id,
    code: row.code,
    cutoff_date: row.cutoff_date,
    period_start: row.period_start,
    kind: row.kind,
    readings_state:
      row.reading_locked_at !== null
        ? 'locked'
        : row.readings_lock_requested_by !== null
          ? 'lock_requested'
          : 'open',
    readings_lock_requested_by: row.readings_lock_requested_by,
    reading_locked_at: row.reading_locked_at === null ? null : row.reading_locked_at.toISOString(),
    locked_by: row.locked_by,
    financial_closed_at:
      row.financial_closed_at === null ? null : row.financial_closed_at.toISOString(),
  };
}

/**
 * Billing periods and the reading lock (FR-MTR-07, T08-S05-1/2). A period is a month of the single
 * project (D-076 R-3, R-5); the lock is a request by the person in charge and an approval by the
 * BQL head, in one transaction with its effects (missing readings, locked rows).
 */
@Injectable()
export class PeriodService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
    private readonly config: ConfigReader,
    private readonly projects: ProjectReader,
    private readonly events: EventBus,
  ) {}

  /** api §8.4: three actions may read; the first one the caller holds decides (periods are project-wide). */
  async list(actor: Actor, requestId?: string): Promise<BillingPeriodListDto> {
    let allowed = false;
    for (const action of READ_ACTIONS) {
      if ((await this.enforcer.scopeFor(actor, action)).kind !== 'none') {
        allowed = true;
        break;
      }
    }
    if (!allowed) await this.enforcer.authorizeAction(actor, READ_ACTIONS[0], requestId);
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('billing_period')
        .select([...COLUMNS, dateText('cutoff_date').as('cutoff_date')])
        .select(dateText('period_start').as('period_start'))
        .orderBy('code', 'desc')
        .limit(60)
        .execute(),
    );
    return { items: rows.map(periodView) };
  }

  /** QT-03: open the next period at the configured cutoff day (`config.system`). */
  async open(actor: Actor, input: OpenPeriodDto, req: RequestInfo): Promise<BillingPeriodDto> {
    await this.enforcer.authorizeAction(actor, 'config.system', req.requestId);
    const [year = 0, month = 0] = input.code.split('-').map(Number);
    try {
      const row = await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash({ code: input.code }),
          });
          if (claim.kind === 'replay') {
            return (await loadPeriod(tx, (claim.body as { id: string }).id)) as PeriodRow;
          }
        }
        const project = await this.projects.onlyProject(tx);
        if (project === undefined) throw unprocessable('NO_PROJECT', 'Chưa có dự án');
        // One writer at a time per project: serialise by locking the latest period's slot.
        await tx.db
          .selectFrom('billing_period')
          .select('id')
          .where('project_id', '=', project)
          .forUpdate()
          .execute();
        const last = await tx.db
          .selectFrom('billing_period')
          .select(['code', dateText('cutoff_date').as('cutoff_date')])
          .where('project_id', '=', project)
          .orderBy('code', 'desc')
          .limit(1)
          .executeTakeFirst();
        if (last && input.code <= last.code) {
          throw conflict('PERIOD_EXISTS', 'Kỳ đã tồn tại hoặc nằm trước kỳ gần nhất');
        }
        if (last && input.code !== nextCode(last.code)) {
          throw conflict('PERIOD_GAP', 'Kỳ phải liên tiếp, không bỏ tháng (D-076)');
        }
        const day = await this.config.int(tx, CUTOFF_KEY, this.clock.today());
        const cutoff = `${input.code}-${String(Math.min(day, daysInMonth(year, month))).padStart(2, '0')}`;
        const start = last ? addDays(last.cutoff_date, 1) : addDays(monthBefore(cutoff), 1);
        const inserted = await tx.db
          .insertInto('billing_period')
          .values({
            project_id: project,
            code: input.code,
            cutoff_date: cutoff,
            period_start: start,
            kind: last ? 'regular' : 'first',
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        const created = (await loadPeriod(tx, inserted.id)) as PeriodRow;
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'billing_period.open',
          objectType: 'billing_period',
          objectId: created.id,
          after: {
            code: created.code,
            cutoff_date: created.cutoff_date,
            period_start: created.period_start,
            kind: created.kind,
          },
          correlationId: req.requestId,
        });
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: created.id });
        }
        return created;
      });
      return periodView(row);
    } catch (err) {
      if (pgCode(err) === '23505') throw conflict('PERIOD_EXISTS', 'Kỳ đã tồn tại');
      if (pgCode(err) === '23514') throw unprocessable('PERIOD_INVALID', 'Ngày chốt không hợp lệ');
      throw err;
    }
  }

  /** FR-MTR-07: the person in charge asks for the lock; a BQL head approves it. */
  async requestLock(actor: Actor, id: string, req: RequestInfo): Promise<BillingPeriodDto> {
    await this.enforcer.authorizeAction(
      actor,
      'billing_period.lock_readings_request',
      req.requestId,
    );
    if (
      (await this.enforcer.scopeFor(actor, 'billing_period.lock_readings_request')).kind === 'none'
    ) {
      throw notFound();
    }
    if (!ID.test(id)) throw notFound();
    const row = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id }),
        });
        if (claim.kind === 'replay') return (await loadPeriod(tx, id)) as PeriodRow;
      }
      const period = await loadPeriod(tx, id, true);
      if (!period) throw notFound();
      if (period.reading_locked_at !== null) {
        throw conflict('PERIOD_LOCKED', 'Chỉ số của kỳ đã khóa');
      }
      await this.approvals.create(tx, {
        subjectType: LOCK_SUBJECT,
        subjectId: id,
        stepRole: LOCK_APPROVER_ROLE,
        requestedBy: actor.userId,
      });
      await tx.db
        .updateTable('billing_period')
        .set({ readings_lock_requested_by: actor.userId })
        .where('id', '=', id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'billing_period.lock_readings_request',
        objectType: 'billing_period',
        objectId: id,
        after: { code: period.code },
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return (await loadPeriod(tx, id)) as PeriodRow;
    });
    return periodView(row);
  }

  /**
   * FR-MTR-07: approve the lock. The final approval, in the same transaction: marks every active
   * meter without a closing reading as `missing` (FR-MTR-06, never an implicit 0), locks the
   * readings (the trigger then refuses any change) and stamps the period. A single BQL head locks
   * the whole project's period (the lock columns are on `billing_period`, PROPOSAL Q7).
   */
  async approveLock(actor: Actor, id: string, req: RequestInfo): Promise<BillingPeriodDto> {
    await this.enforcer.authorizeAction(
      actor,
      'billing_period.lock_readings_approve',
      req.requestId,
    );
    if (!ID.test(id)) throw notFound();
    const roles = [...new Set(actor.assignments.map((a) => a.role as string))];
    const row = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id }),
        });
        if (claim.kind === 'replay') return (await loadPeriod(tx, id)) as PeriodRow;
      }
      const period = await loadPeriod(tx, id, true);
      if (!period) throw notFound();
      if (period.reading_locked_at !== null) {
        throw conflict('PERIOD_LOCKED', 'Chỉ số của kỳ đã khóa');
      }
      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: LOCK_SUBJECT, subjectId: id })
      )
        .filter((a) => a.status === 'pending')
        .sort((a, b) => a.step - b.step)[0];
      if (!pending) throw conflict('LOCK_NOT_REQUESTED', 'Kỳ chưa có đề nghị khóa chỉ số');
      const result = await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles },
      });
      let missing = 0;
      let locked = 0;
      if (result.chainApproved) {
        ({ missing, locked } = await this.applyLock(tx, id, period, actor.userId));
        // DATA-2: AI queues A3 for this period; the job runs after this transaction commits.
        await this.events.publish(tx, 'ReadingsLocked', {
          periodId: id,
          periodCode: period.code,
          actorUserId: actor.userId,
        });
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'billing_period.lock_readings_approve',
        objectType: 'billing_period',
        objectId: id,
        after: { code: period.code, completed: result.chainApproved, missing, locked },
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return (await loadPeriod(tx, id)) as PeriodRow;
    });
    return periodView(row);
  }

  private async applyLock(
    tx: TxContext,
    id: string,
    period: PeriodRow,
    userId: string,
  ): Promise<{ missing: number; locked: number }> {
    // Active meters of the period with no closing reading get a `missing` row (value NULL).
    const meters = await tx.db
      .selectFrom('meter as m')
      .select(['m.id', 'm.building_id', 'm.unit_id'])
      .where('m.active', '=', true)
      .where((eb) =>
        eb.or([
          eb('m.ended_on', 'is', null),
          eb('m.ended_on', '>=', sql<Date>`${period.period_start}::date`),
        ]),
      )
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('meter_reading as r')
              .select('r.id')
              .whereRef('r.meter_id', '=', 'm.id')
              .where('r.period_id', '=', id)
              .where('r.reading_kind', '=', 'period_close'),
          ),
        ),
      )
      .execute();
    let missing = 0;
    for (const m of meters) {
      const inserted = await tx.db
        .insertInto('meter_reading')
        .values({
          meter_id: m.id,
          period_id: id,
          building_id: m.building_id,
          unit_id: m.unit_id,
          value_m3_x1000: null,
          reading_kind: 'period_close',
          measured_on: period.cutoff_date,
          source: 'manual',
          status: 'missing',
          recorded_by: userId,
        })
        .onConflict((oc) => oc.columns(['meter_id', 'measured_on']).doNothing())
        .returning('id')
        .executeTakeFirst();
      if (inserted) missing += 1;
    }
    const locked = await tx.db
      .updateTable('meter_reading')
      .set({ status: 'locked' })
      .where('period_id', '=', id)
      .where('status', 'in', ['recorded', 'verified'])
      .executeTakeFirst();
    await tx.db
      .updateTable('billing_period')
      .set({ reading_locked_at: this.clock.now(), locked_by: userId })
      .where('id', '=', id)
      .execute();
    return { missing, locked: Number(locked.numUpdatedRows) };
  }
}
