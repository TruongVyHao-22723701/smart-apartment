import { describe, expect, it } from 'vitest';
import { EventBus, type TxContext } from '../../src/platform';

// T08-S01-3: contract of the L0 event registry for `ResidencyEnded` (data-model §6A, mechanism B).
const tx = {} as TxContext;
const payload = {
  residencyId: '1',
  personId: '2',
  unitId: '3',
  buildingId: '4',
  validTo: '2026-11-01',
  retroactive: false,
};

describe('EventBus / ResidencyEnded', () => {
  it('publishing with no subscriber is fine (the registry starts empty)', async () => {
    await expect(new EventBus().publish(tx, 'ResidencyEnded', payload)).resolves.toBeUndefined();
  });

  it('runs subscribers one after another in the publisher transaction', async () => {
    const bus = new EventBus();
    const order: string[] = [];
    bus.subscribe('ResidencyEnded', async (t) => {
      expect(t).toBe(tx);
      order.push('qr');
    });
    bus.subscribe('ResidencyEnded', async (_t, p) => {
      order.push(`amn:${p.residencyId}`);
    });
    await bus.publish(tx, 'ResidencyEnded', payload);
    expect(order).toEqual(['qr', 'amn:1']);
  });

  it('a failing subscriber rejects publish, so the caller rolls back, and later subscribers do not run', async () => {
    const bus = new EventBus();
    let later = false;
    bus.subscribe('ResidencyEnded', async () => {
      throw new Error('subscriber failed');
    });
    bus.subscribe('ResidencyEnded', async () => {
      later = true;
    });
    await expect(bus.publish(tx, 'ResidencyEnded', payload)).rejects.toThrow('subscriber failed');
    expect(later).toBe(false);
  });
});
