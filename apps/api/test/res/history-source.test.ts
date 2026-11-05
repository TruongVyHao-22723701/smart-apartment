import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { type Actor, PolicyEnforcer, type Resource } from '../../src/auth';
import { PolicyService } from '../../src/auth/policy/policy.service';
import { AuditService, FixedClock, TxRunner, type TxContext } from '../../src/platform';
import { HistoryService } from '../../src/modules/res/history/history.module';
import type { HistorySource } from '../../src/modules/res/history/history-source';

describe('HistorySource integration contract', () => {
  it('re-checks verified person linkage, inclusive date boundary and retention for future sources', async () => {
    const clock = new FixedClock(new Date('2026-11-03T00:00:00Z'));
    const actor: Actor = { userId: '1', personId: '10', assignments: [] };
    const reader = {
      forPerson: async () => [
        {
          id: '1',
          personId: '10',
          unitId: '20',
          buildingId: '30',
          status: 'ended' as const,
          validFrom: '2026-01-01',
          validTo: '2026-11-02',
        },
      ],
    };
    const policy = new PolicyService(clock, reader);
    const base: Resource = {
      personId: '10',
      unitId: '20',
      recordDate: '2026-11-02',
      directlyVerified: true,
    };
    const resources = [
      base,
      { ...base, personId: '11' },
      { ...base, recordDate: '2026-11-03' },
      { ...base, directlyVerified: false },
      { ...base, withinRetention: false },
    ];
    const source: HistorySource = {
      key: 'test',
      list: async () => ({
        items: resources.map((resource, index) => ({
          resource,
          view: {
            id: String(index),
            source: 'test',
            unit_id: '20',
            unit_code: 'A-101',
            building_id: '30',
            title: 'Bản ghi tổng hợp',
            valid_from: resource.recordDate!,
            valid_to: '2026-11-02',
            effective: false,
          },
        })),
        next_cursor: null,
      }),
    };
    const tx = {
      run: async <T>(fn: (tx: TxContext) => Promise<T>) => fn({} as TxContext),
    } as TxRunner;
    const enforcer = new PolicyEnforcer(policy, tx, {} as AuditService, clock);
    const result = await new HistoryService(tx, enforcer, policy, [source]).list(actor, {
      source: 'test',
    });
    expect(result.items.map((i) => i.id)).toEqual(['0']);
    expect(result.active_unit_ids).toEqual([]);
  });
});
