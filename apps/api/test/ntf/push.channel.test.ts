import { describe, expect, it, vi } from 'vitest';
import { SimulatedChannel } from '../../src/modules/ntf/delivery.service';
import { PushChannel } from '../../src/modules/ntf/push.channel';
import type { PushService } from '../../src/modules/ntf/push.service';
import type { AudiencePort } from '../../src/modules/res';
import type { TxContext } from '../../src/platform';

// D-135 / FR-NTF-05: with the push flag off nothing is pushed, and a row that already failed as a push is
// never reported sent by the simulation. No database: the one query is answered by a stub.
function txWith(lastError: string | null): TxContext {
  const row = {
    person_id: '1',
    residency_id: '1',
    last_error: lastError,
    kind: 'urgent',
    push_topic: null,
  };
  const query = {
    innerJoin: () => query,
    select: () => query,
    where: () => query,
    executeTakeFirstOrThrow: () => Promise.resolve(row),
  };
  return { db: { selectFrom: () => query } } as unknown as TxContext;
}

describe('PushChannel with the push flag off', () => {
  const deliver = vi.fn();
  const channel = new PushChannel(
    { enabled: false, deliver } as unknown as PushService,
    {} as AudiencePort,
    new SimulatedChannel(),
  );
  const delivery = { deliveryId: '1', announcementId: '1' };

  it('keeps the simulation for a row that was never a push', async () => {
    await expect(channel.send(delivery, txWith(null))).resolves.toEqual({ ok: true });
    expect(deliver).not.toHaveBeenCalled();
  });

  it('keeps a row that failed as a push failed', async () => {
    await expect(channel.send(delivery, txWith('PUSH_HTTP_500'))).resolves.toEqual({
      ok: false,
      error: 'PUSH_DISABLED',
    });
    expect(deliver).not.toHaveBeenCalled();
  });
});
