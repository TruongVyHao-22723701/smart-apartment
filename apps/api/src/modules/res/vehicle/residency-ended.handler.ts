import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ApprovalPort, AuditService, EventBus, type TxContext } from '../../../platform';
import type { ResidencyEndedPayload } from '../../../platform';
import { dateText } from './vehicle.common';

/**
 * RES / vehicle subscriber of `ResidencyEnded` (T08-S03-1, data-model §4.1, FR-RES-05). Runs in the
 * publisher's transaction (mechanism B), so a failure rolls the relation's end back too. For the relation:
 * an `active` vehicle becomes `ended` on the relation's last day (so the fee count keeps the days it was in
 * use), a `pending` one becomes `rejected` (never `ended`: only `active`/`ended` rows are counted for the
 * fee) and its approval is withdrawn, an `issued` card becomes `expired`. Idempotent: a second run finds
 * nothing left to change. Ids and statuses only in the audit rows (no plate).
 */
@Injectable()
export class ResidencyEndedHandler implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly approvals: ApprovalPort,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('ResidencyEnded', (tx, payload) => this.handle(tx, payload));
  }

  async handle(tx: TxContext, p: ResidencyEndedPayload): Promise<void> {
    const vehicles = await tx.db
      .selectFrom('vehicle')
      .select(['id', 'building_id', 'status', dateText('valid_from').as('valid_from')])
      .where('residency_id', '=', p.residencyId)
      .where('status', 'in', ['pending', 'active'])
      .orderBy('id')
      .forUpdate()
      .execute();
    for (const v of vehicles) {
      if (v.status === 'pending') {
        await tx.db
          .updateTable('vehicle')
          .set({ status: 'rejected' })
          .where('id', '=', v.id)
          .execute();
        await this.approvals.cancelPending(
          tx,
          { subjectType: 'vehicle', subjectId: v.id },
          { userId: null, reason: 'Quan hệ cư trú đã kết thúc' },
        );
      } else {
        // The last day of use is the relation's last day, never before the vehicle started.
        const validTo = p.validTo < v.valid_from ? v.valid_from : p.validTo;
        await tx.db
          .updateTable('vehicle')
          .set({ status: 'ended', valid_to: validTo })
          .where('id', '=', v.id)
          .execute();
      }
      await this.audit.record(tx, {
        actorUserId: null,
        action: v.status === 'pending' ? 'vehicle.reject' : 'vehicle.end',
        objectType: 'vehicle',
        objectId: v.id,
        buildingId: v.building_id,
        before: { status: v.status },
        after: { status: v.status === 'pending' ? 'rejected' : 'ended' },
        reason: 'residency_ended',
      });
    }
    const cards = await tx.db
      .updateTable('card')
      .set({ status: 'expired' })
      .where('residency_id', '=', p.residencyId)
      .where('status', '=', 'issued')
      .returning(['id', 'building_id'])
      .execute();
    for (const c of cards) {
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'card.expire',
        objectType: 'card',
        objectId: c.id,
        buildingId: c.building_id,
        before: { status: 'issued' },
        after: { status: 'expired' },
        reason: 'residency_ended',
      });
    }
  }
}
