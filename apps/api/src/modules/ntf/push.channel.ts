import { Injectable } from '@nestjs/common';
import type { TxContext } from '../../platform';
import { AudiencePort } from '../res';
import { SimChannel, SimulatedChannel, type ChannelResult } from './delivery.service';
import { noticeTopic, pushPayload, PushService } from './push.service';

/**
 * The external channel of a notice (FR-NTF-05, D-135). Web Push replaces the simulation for a fee, debt
 * or urgent notice to a person who turned push on; every other row keeps the simulation (no other real
 * channel is approved). A row that failed as a push stays a push: it is never reported sent by the
 * simulation after the device registration is gone.
 */
@Injectable()
export class PushChannel extends SimChannel {
  constructor(
    private readonly push: PushService,
    private readonly audience: AudiencePort,
    private readonly simulated: SimulatedChannel,
  ) {
    super();
  }

  async send(
    delivery: { deliveryId: string; announcementId: string },
    tx: TxContext,
  ): Promise<ChannelResult> {
    const row = await tx.db
      .selectFrom('notice_delivery as d')
      .innerJoin('announcement as a', 'a.id', 'd.announcement_id')
      .select(['d.person_id', 'd.residency_id', 'd.last_error', 'a.kind', 'a.push_topic'])
      .where('d.id', '=', delivery.deliveryId)
      .executeTakeFirstOrThrow();
    const failedAsPush = row.last_error?.startsWith('PUSH_') === true;
    if (!this.push.enabled) {
      return failedAsPush ? { ok: false, error: 'PUSH_DISABLED' } : this.simulated.send();
    }
    const topic = noticeTopic(row.kind, row.push_topic);
    if (topic === undefined) return this.simulated.send();
    const subscriptions = await this.push.subscriptionsOf(tx, String(row.person_id));
    if (subscriptions.length === 0) {
      return failedAsPush ? { ok: false, error: 'PUSH_NO_SUBSCRIPTION' } : this.simulated.send();
    }
    // The recipients are a snapshot: a relation that ended since publishing gets nothing on the device.
    if ((await this.audience.effectivePersonOf(tx, String(row.residency_id))) === undefined) {
      return { ok: false, error: 'PUSH_RESIDENCY_ENDED' };
    }
    return this.push.deliver(tx, subscriptions, pushPayload(topic, delivery.announcementId));
  }
}
