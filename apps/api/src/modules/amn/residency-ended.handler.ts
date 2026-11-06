import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  AuditService,
  Clock,
  EventBus,
  type ResidencyEndedPayload,
  type TxContext,
} from '../../platform';
import { addDays, lockUnitQuota, releaseSeats, startOfDay } from './amn.common';

/**
 * AMN subscriber of `ResidencyEnded` (T08-S12-3, FR-AMN-08, data-model §4.1). Runs in the publisher's
 * transaction (mechanism B). Bookings that start after the relation's last day are cancelled, their
 * seats go back and the quota stops counting them; a booking on the last day itself stays. Takes the
 * same per-unit lock as a new booking, so a booking made in parallel is either swept here or sees the
 * ended relation. Idempotent: a second run finds nothing left. Ids and statuses only in audit rows.
 */
@Injectable()
export class AmnResidencyEndedHandler implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('ResidencyEnded', (tx, payload) => this.handle(tx, payload));
  }

  async handle(tx: TxContext, p: ResidencyEndedPayload): Promise<void> {
    await lockUnitQuota(tx, p.unitId);
    const afterLastDay = startOfDay(addDays(p.validTo, 1));
    const now = this.clock.now();
    const from = afterLastDay > now ? afterLastDay : now;
    const rows = await tx.db
      .updateTable('amenity_booking')
      .set({
        status: 'cancelled',
        cancelled_at: now,
        quota_consumed: false,
        cancel_reason: 'residency_ended',
      })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('amenity_booking')
          .select('id')
          .where('residency_id', '=', p.residencyId)
          .where('start_at', '>=', from)
          .where('status', 'in', ['requested', 'confirmed'])
          .orderBy('id')
          .forUpdate(),
      )
      .where('status', 'in', ['requested', 'confirmed'])
      .returning(['id', 'building_id', 'amenity_id', 'guests', 'slot_exclusive', 'slot_start'])
      .execute();
    await releaseSeats(tx, rows);
    for (const r of rows) {
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'amenity.cancel',
        objectType: 'amenity_booking',
        objectId: r.id,
        buildingId: r.building_id,
        after: { status: 'cancelled' },
        reason: 'residency_ended',
      });
    }
  }
}
