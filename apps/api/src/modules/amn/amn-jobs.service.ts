import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  AuditService,
  Clock,
  JobScheduler,
  JobWorker,
  type JobResult,
  type TxContext,
} from '../../platform';
import { NotificationPort } from '../ntf';
import { releaseSeats } from './amn.common';

export const COMPLETE_JOB = 'amn.complete';
const BATCH = 500;

/**
 * Hourly housekeeping of bookings on the slot scheduler (L0B-b). There is no door or device (FR-AMN-09),
 * so use is not observed: a confirmed booking whose end has passed becomes `completed`. A booking nobody
 * approved before it started is cancelled and its seats and quota go back. Both statements select by
 * state, so a second run in the same slot changes nothing.
 */
@Injectable()
export class AmnJobsService implements OnModuleInit {
  constructor(
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    private readonly audit: AuditService,
    private readonly notify: NotificationPort,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(COMPLETE_JOB, (tx) => this.complete(tx));
    this.scheduler.register({ kind: COMPLETE_JOB, every: 'hour', offsetMinutes: 10 });
  }

  async complete(tx: TxContext): Promise<JobResult> {
    const now = this.clock.now();
    const done = await tx.db
      .updateTable('amenity_booking')
      .set({ status: 'completed' })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('amenity_booking')
          .select('id')
          .where('status', '=', 'confirmed')
          .where('end_at', '<=', now)
          .orderBy('id')
          .limit(BATCH)
          .forUpdate()
          .skipLocked(),
      )
      .where('status', '=', 'confirmed')
      .returning('id')
      .execute();
    const lapsed = await tx.db
      .updateTable('amenity_booking')
      .set({
        status: 'cancelled',
        cancelled_at: now,
        quota_consumed: false,
        cancel_reason: 'not_approved',
      })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('amenity_booking')
          .select('id')
          .where('status', '=', 'requested')
          .where('start_at', '<=', now)
          .orderBy('id')
          .limit(BATCH)
          .forUpdate()
          .skipLocked(),
      )
      .where('status', '=', 'requested')
      .returning([
        'id',
        'building_id',
        'residency_id',
        'amenity_id',
        'guests',
        'slot_exclusive',
        'slot_start',
      ])
      .execute();
    await releaseSeats(tx, lapsed);
    for (const r of lapsed) {
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'amenity.cancel',
        objectType: 'amenity_booking',
        objectId: r.id,
        buildingId: r.building_id,
        after: { status: 'cancelled' },
        reason: 'not_approved',
      });
      await this.notify.notifyUser(tx, {
        residencyId: String(r.residency_id),
        kind: 'amenity_booking_decision',
        title: 'Lượt đặt tiện ích đã bị hủy',
        body: 'Lượt đặt chưa được duyệt trước giờ bắt đầu nên đã tự hủy.',
        link: '/amenities',
        actorUserId: null,
      });
    }
    return { completed: done.length, lapsed: lapsed.length };
  }
}
