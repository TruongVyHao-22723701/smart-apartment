import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  AuditService,
  Clock,
  EventBus,
  type ResidencyEndedPayload,
  type TxContext,
} from '../../platform';
import { lockUnitPasses } from './qr.common';

/**
 * QR subscriber of `ResidencyEnded` (T08-S14-1, completes FR-RES-05, data-model §4.1). Runs in the publisher's
 * transaction (mechanism B). Every pass still `pending`/`active` that the relation created is revoked with
 * `revoke_reason = 'residency_ended'`. Takes the same per-unit lock as a new pass, so a pass created in parallel is
 * either swept here or sees the ended relation. Idempotent: a second run finds nothing left. Ids and statuses only
 * in the audit rows. Pending move requests of the relation are cancelled too (S14-2).
 */
@Injectable()
export class QrResidencyEndedHandler implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('ResidencyEnded', (tx, payload) => this.handle(tx, payload));
  }

  async handle(tx: TxContext, p: ResidencyEndedPayload): Promise<void> {
    await lockUnitPasses(tx, p.unitId);
    const rows = await tx.db
      .updateTable('access_pass')
      .set({
        status: 'revoked',
        revoked_at: this.clock.now(),
        revoke_reason: 'residency_ended',
      })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('access_pass')
          .select('id')
          .where('creator_residency_id', '=', p.residencyId)
          .where('status', 'in', ['pending', 'active'])
          .orderBy('id')
          .forUpdate(),
      )
      .where('status', 'in', ['pending', 'active'])
      .returning(['id', 'building_id'])
      .execute();
    for (const r of rows) {
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'access_pass.revoke',
        objectType: 'access_pass',
        objectId: r.id,
        buildingId: r.building_id,
        after: { status: 'revoked' },
        reason: 'residency_ended',
      });
    }
    // A request still waiting for approval would get a pass later; it is cancelled instead (FR-QR-05).
    const cancelled = await tx.db
      .updateTable('move_request')
      .set({ status: 'cancelled' })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('move_request')
          .select('id')
          .where('residency_id', '=', p.residencyId)
          .where('status', '=', 'pending')
          .orderBy('id')
          .forUpdate(),
      )
      .where('status', '=', 'pending')
      .returning(['id', 'building_id'])
      .execute();
    for (const r of cancelled) {
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'move_request.cancel',
        objectType: 'move_request',
        objectId: r.id,
        buildingId: r.building_id,
        after: { status: 'cancelled' },
        reason: 'residency_ended',
      });
    }
  }
}
