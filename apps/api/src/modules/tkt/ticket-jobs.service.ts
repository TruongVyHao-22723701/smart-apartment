import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Clock, JobScheduler, JobWorker, type JobResult, type TxContext } from '../../platform';
import { NotificationPort } from '../ntf';
import { TicketService } from './ticket.service';

export const AUTOCLOSE_JOB = 'tkt.autoclose';
export const SLA_JOB = 'tkt.sla_check';
const BATCH = 200;

/**
 * Background work of TKT on the slot scheduler (L0B-b): auto-close of tickets the resident never
 * confirmed (FR-TKT-06, EX-703) and the overdue alert (FR-TKT-05, EX-702). Both handlers are
 * idempotent: they select by state, so a second run in the same slot finds nothing left to do.
 */
@Injectable()
export class TicketJobsService implements OnModuleInit {
  constructor(
    private readonly tickets: TicketService,
    private readonly notify: NotificationPort,
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(AUTOCLOSE_JOB, (tx) => this.autoClose(tx));
    this.worker.register(SLA_JOB, (tx) => this.slaCheck(tx));
    this.scheduler.register({ kind: AUTOCLOSE_JOB, every: 'hour' });
    this.scheduler.register({ kind: SLA_JOB, every: 'hour', offsetMinutes: 5 });
  }

  /** Tickets in Chờ xác nhận whose deadline passed close with "chưa có phản hồi"; they can be reopened. */
  async autoClose(tx: TxContext): Promise<JobResult> {
    const now = this.clock.now();
    const due = await tx.db
      .selectFrom('ticket')
      .select('id')
      .where('status', '=', 'pending_confirm')
      .where('confirm_deadline_at', '<=', now)
      .orderBy('id')
      .limit(BATCH)
      .execute();
    let closed = 0;
    for (const { id } of due) {
      const t = await this.tickets.load(tx, id, true);
      if (t.status !== 'pending_confirm') continue;
      await this.tickets.close(tx, t, null, 'no_response', 'Chưa có phản hồi của cư dân');
      closed += 1;
    }
    return { closed };
  }

  /**
   * One `ticket_overdue` alert per ticket and due time for the desk and the BQL head. A ticket in
   * Chờ vật tư is not counted (EX-702), nor one waiting for the resident.
   */
  async slaCheck(tx: TxContext): Promise<JobResult> {
    const now = this.clock.now();
    const overdue = await tx.db
      .selectFrom('ticket')
      .select(['id', 'building_id', 'due_at'])
      .where('due_at', '<', now)
      .where('status', 'in', ['triaged', 'assigned', 'in_progress', 'reopened'])
      .orderBy('id')
      .limit(BATCH)
      .execute();
    let raised = 0;
    for (const t of overdue) {
      raised += await this.notify.raiseStaffAlert(tx, {
        kind: 'ticket_overdue',
        objectType: 'ticket',
        objectId: t.id,
        buildingId: t.building_id,
        roles: ['ADMIN_CSKH', 'BQL_HEAD'],
        slot: (t.due_at as Date).toISOString(),
      });
    }
    return { overdue: overdue.length, raised };
  }
}
