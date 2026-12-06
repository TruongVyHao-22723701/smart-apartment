// F5 (flagship, D-176): residents of an incident cluster are told once per stage. The database is faked by table so
// the file runs without PostgreSQL; the ON CONFLICT claim is modelled by the `claimed` set.
import { describe, expect, it, vi } from 'vitest';
import {
  ClusterNoticeService,
  STAGE_TEXT,
} from '../../src/modules/ai/triage/cluster-notice.service';
import { TicketHooks } from '../../src/modules/tkt';

interface World {
  cluster?: { title: string; status: string };
  members: { ticket_id: string; cluster_id: string }[];
  claimed: Set<string>;
  inserts: unknown[];
}

/** A chain whose every builder method returns itself; the terminal calls answer from `world` by table. */
function fakeDb(world: World) {
  const chain = (table: string, kind: 'select' | 'insert') => {
    let values: { cluster_id: string; stage: string } | undefined;
    const c: Record<string, unknown> = {};
    const self = new Proxy(c, {
      get(_t, prop: string) {
        if (prop === 'values')
          return (v: { cluster_id: string; stage: string }) => ((values = v), self);
        if (prop === 'execute')
          return async () => (table.startsWith('ai_incident_cluster_member') ? world.members : []);
        if (prop === 'executeTakeFirst')
          return async () => {
            if (kind === 'insert') {
              world.inserts.push(values);
              const key = `${values!.cluster_id}|${values!.stage}`;
              if (world.claimed.has(key)) return undefined;
              world.claimed.add(key);
              return { cluster_id: values!.cluster_id };
            }
            if (table === 'ai_incident_cluster') return world.cluster;
            if (table.startsWith('ai_incident_cluster_member'))
              return world.cluster?.status === 'open' ? world.members[0] : undefined;
            return undefined;
          };
        if (prop === 'onConflict') return () => self;
        return () => self;
      },
    });
    return self;
  };
  return {
    selectFrom: (t: string) => chain(t, 'select'),
    insertInto: (t: string) => chain(t, 'insert'),
  };
}

function make(world: World, residencies = ['r1', 'r2']) {
  const tx = { db: fakeDb(world) };
  const runner = { run: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const reader = { reporterResidencies: vi.fn(async () => residencies) };
  const notify = { notifyUser: vi.fn(async () => 1) };
  const hooks = new TicketHooks();
  const svc = new ClusterNoticeService(runner as never, reader as never, hooks, notify as never);
  svc.onModuleInit();
  return { svc, tx, reader, notify, hooks };
}

const world = (): World => ({
  cluster: { title: 'Mất nước · Tòa A', status: 'open' },
  members: [
    { ticket_id: '1', cluster_id: '9' },
    { ticket_id: '2', cluster_id: '9' },
  ],
  claimed: new Set(),
  inserts: [],
});

describe('ClusterNoticeService (F5)', () => {
  it('tells every reporting resident once per stage, with templated text only', async () => {
    const w = world();
    const m = make(w);
    expect(await m.svc.tell(m.tx as never, '9', 'resolved', '5')).toBe(2);
    expect(m.reader.reporterResidencies).toHaveBeenCalledWith(m.tx, ['1', '2']);
    expect(m.notify.notifyUser).toHaveBeenCalledWith(m.tx, {
      residencyId: 'r1',
      kind: 'incident_cluster',
      ...STAGE_TEXT.resolved('Mất nước · Tòa A'),
      link: '/tickets',
      actorUserId: '5',
    });
    expect(w.inserts).toEqual([{ cluster_id: '9', stage: 'resolved', recipients: 2 }]);
    // Second call of the same stage: the claim fails, nobody is told again.
    expect(await m.svc.tell(m.tx as never, '9', 'resolved', '5')).toBe(0);
    expect(m.notify.notifyUser).toHaveBeenCalledTimes(2);
  });

  it('reacts to an assignment of a ticket in an open cluster, once', async () => {
    const w = world();
    const m = make(w);
    await m.hooks.statusChanged({ ticketId: '1', status: 'assigned', actorUserId: '5' });
    await m.hooks.statusChanged({ ticketId: '2', status: 'assigned', actorUserId: '5' });
    expect(m.notify.notifyUser).toHaveBeenCalledTimes(2);
    expect([...w.claimed]).toEqual(['9|assigned']);
  });

  it('ignores a ticket outside any open cluster and never fails the ticket request', async () => {
    const w = world();
    w.cluster = { title: 'x', status: 'resolved' };
    const m = make(w);
    await m.hooks.statusChanged({ ticketId: '1', status: 'assigned', actorUserId: '5' });
    expect(m.notify.notifyUser).not.toHaveBeenCalled();
    m.notify.notifyUser.mockRejectedValue(new Error('down'));
    const open = make(world());
    open.notify.notifyUser.mockRejectedValue(new Error('down'));
    await expect(
      open.hooks.statusChanged({ ticketId: '1', status: 'assigned', actorUserId: '5' }),
    ).resolves.toBeUndefined();
  });
});
