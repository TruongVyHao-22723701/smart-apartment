import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { StaffDirectoryPort } from '../../auth';
import {
  AuditService,
  Clock,
  JobScheduler,
  JobWorker,
  type JobResult,
  type TxContext,
} from '../../platform';
import { NotificationPort } from '../ntf';
import { WorkOrderService } from '../tkt';
import {
  CATCH_UP_DAYS,
  JOB_GENERATE,
  JOB_OVERDUE,
  addDays,
  dateText,
  daysBetween,
} from './mnt.common';

const BATCH = 500;

interface DuePlan {
  plan_id: string;
  asset_id: string;
  building_id: string;
  effective_from: string;
  interval_days: number;
  shift: string | null;
}

/** Due dates of a plan in `[from, to]`: `effective_from + k × interval_days` (S11 brief §4). */
export function dueDates(
  plan: Pick<DuePlan, 'effective_from' | 'interval_days'>,
  from: string,
  to: string,
): string[] {
  const start = from > plan.effective_from ? from : plan.effective_from;
  if (start > to) return [];
  const k0 = Math.ceil(daysBetween(plan.effective_from, start) / plan.interval_days);
  const out: string[] = [];
  for (
    let d = addDays(plan.effective_from, k0 * plan.interval_days);
    d <= to;
    d = addDays(d, plan.interval_days)
  ) {
    out.push(d);
  }
  return out;
}

/**
 * Daily work of MNT on the slot scheduler (L0B-b): `mnt.generate` makes the tasks that fell due and gives
 * each to a Kỹ thuật with a work order (FR-MNT-03); `mnt.overdue` flags tasks past their day and alerts the
 * BQL and the Kỹ thuật once per task (FR-MNT-07). Both select by state or rely on `UNIQUE(plan_id,
 * due_date)`, so a second run in the same slot changes nothing. An approval makes the task of its own day
 * the same way (`generateOnApproval`), so a plan approved after today's run does not wait for tomorrow.
 */
@Injectable()
export class MntJobsService implements OnModuleInit {
  constructor(
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    private readonly audit: AuditService,
    private readonly notify: NotificationPort,
    private readonly staff: StaffDirectoryPort,
    private readonly workOrders: WorkOrderService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(JOB_GENERATE, (tx) => this.generate(tx));
    this.worker.register(JOB_OVERDUE, (tx) => this.markOverdue(tx));
    this.scheduler.register({ kind: JOB_GENERATE, every: 'day', offsetMinutes: 5 });
    this.scheduler.register({ kind: JOB_OVERDUE, every: 'day', offsetMinutes: 15 });
  }

  /**
   * Only the version in force of each active asset: the approved plan with the latest `effective_from`
   * on or before today. A newer version that is still pending, or not yet in force, generates nothing.
   */
  async generate(tx: TxContext): Promise<JobResult> {
    const today = this.clock.today();
    const from = addDays(today, -CATCH_UP_DAYS);
    const plans = await this.plansInForce(tx, today);
    let created = 0;
    for (const plan of plans) {
      created += (await this.createTasks(tx, plan, from, today)).length;
    }
    const assigned = await this.assignWaiting(tx, from);
    await this.audit.record(tx, {
      actorUserId: null,
      action: 'maintenance.generate',
      objectType: 'maintenance_task',
      after: { plans: plans.length, created, assigned },
    });
    return { plans: plans.length, created, assigned };
  }

  /**
   * Called in the transaction that approves a plan: if the version now in force of its asset falls due
   * today, that task is made and assigned at once. Earlier days are never made up here.
   */
  async generateOnApproval(tx: TxContext, assetId: string): Promise<number> {
    const today = this.clock.today();
    const [plan] = await this.plansInForce(tx, today, assetId);
    if (!plan) return 0;
    const ids = await this.createTasks(tx, plan, today, today);
    if (ids.length > 0) await this.assignWaiting(tx, today, ids);
    return ids.length;
  }

  private async plansInForce(tx: TxContext, today: string, assetId?: string): Promise<DuePlan[]> {
    const only = assetId === undefined ? sql`` : sql`AND p.asset_id = ${assetId}`;
    const result = await sql<DuePlan>`
      SELECT DISTINCT ON (p.asset_id)
        p.id AS plan_id, p.asset_id, a.building_id, to_char(p.effective_from, 'YYYY-MM-DD') AS effective_from,
        p.interval_days, p.shift
      FROM maintenance_plan p JOIN asset a ON a.id = p.asset_id
      WHERE p.status = 'approved' AND a.active AND p.effective_from <= ${today}::date ${only}
      ORDER BY p.asset_id, p.effective_from DESC, p.id DESC
      LIMIT ${BATCH}`.execute(tx.db);
    return result.rows;
  }

  /** The ids of the tasks that did not exist yet for the due dates of `plan` in `[from, to]`. */
  private async createTasks(
    tx: TxContext,
    plan: DuePlan,
    from: string,
    to: string,
  ): Promise<string[]> {
    const ids: string[] = [];
    for (const due of dueDates(plan, from, to)) {
      const row = await tx.db
        .insertInto('maintenance_task')
        .values({
          asset_id: plan.asset_id,
          plan_id: plan.plan_id,
          building_id: plan.building_id,
          due_date: due,
          shift: plan.shift,
        })
        .onConflict((oc) => oc.columns(['plan_id', 'due_date']).doNothing())
        .returning('id')
        .executeTakeFirst();
      if (row) ids.push(row.id);
    }
    return ids;
  }

  /** Tasks with no Kỹ thuật yet (none in the building at creation) get one, least loaded first. */
  private async assignWaiting(tx: TxContext, since: string, only?: string[]): Promise<number> {
    let query = tx.db
      .selectFrom('maintenance_task')
      .select(['id', 'building_id', 'shift', 'status'])
      .where('status', 'in', ['due', 'overdue'])
      .where('assignee_id', 'is', null)
      .where('due_date', '>=', since as never);
    if (only !== undefined) query = query.where('id', 'in', only);
    const waiting = await query.orderBy('id').limit(BATCH).forUpdate().skipLocked().execute();
    let assigned = 0;
    const techs = new Map<string, string[]>();
    for (const t of waiting) {
      if (!techs.has(t.building_id)) {
        techs.set(t.building_id, await this.staff.userIdsWithRole(tx, ['TECH'], t.building_id));
      }
      const pool = techs.get(t.building_id) as string[];
      if (pool.length === 0) continue;
      const counts = await this.workOrders.openCounts(tx, t.building_id, pool);
      const pick = [...pool].sort(
        (a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0) || Number(BigInt(a) - BigInt(b)),
      )[0] as string;
      await this.workOrders.createForTask(tx, {
        buildingId: t.building_id,
        maintenanceTaskId: t.id,
        assigneeId: pick,
        shift: t.shift,
      });
      // An overdue task keeps its flag (S11-01); only the assignee is filled in.
      await tx.db
        .updateTable('maintenance_task')
        .set({ ...(t.status === 'due' ? { status: 'assigned' as const } : {}), assignee_id: pick })
        .where('id', '=', t.id)
        .execute();
      assigned += 1;
    }
    return assigned;
  }

  /** Not handed in by the end of its day: flag once (`overdue_at`) and alert; handing in later still works. */
  async markOverdue(tx: TxContext): Promise<JobResult> {
    const today = this.clock.today();
    const now = this.clock.now();
    const late = await tx.db
      .updateTable('maintenance_task')
      .set({ status: 'overdue', overdue_at: now })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('maintenance_task')
          .select('id')
          .where('status', 'in', ['due', 'assigned'])
          .where('due_date', '<', today as never)
          .orderBy('id')
          .limit(BATCH)
          .forUpdate()
          .skipLocked(),
      )
      .returning(['id', 'building_id', dateText('due_date').as('due_date')])
      .execute();
    let raised = 0;
    for (const t of late) {
      raised += await this.notify.raiseStaffAlert(tx, {
        kind: 'maintenance_overdue',
        objectType: 'maintenance_task',
        objectId: t.id,
        buildingId: t.building_id,
        roles: ['BQL_HEAD', 'TECH'],
        slot: t.due_date,
      });
    }
    return { overdue: late.length, raised };
  }
}
