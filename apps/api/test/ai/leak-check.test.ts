// F6 (flagship, D-176 amended 06/12/2026): one-tap leak-check ticket. The service re-checks the narrow action, the
// building scope, that the forecast runs and flags this unit, and that no open leak-check ticket exists. Policy and
// the ticket module are faked: the grant itself is covered by the NT-A fixture (tests/authz/fixtures/ticket.json).
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/platform';
import {
  LEAK_CHECK_ACTION,
  LEAK_CHECK_PREFIX,
} from '../../src/modules/ai/forecast/leak-check.service';
import { LeakCheckService } from '../../src/modules/ai/forecast/leak-check.service';

const actor = { userId: '7', assignments: [{ role: 'BQL_HEAD' }] } as never;
const req = { method: 'POST', url: '/ai/water-forecast/leak-check', requestId: 'r1' };
const unit = (over: Record<string, unknown> = {}) => ({
  unit_id: '11',
  actual_m3: 31.2,
  forecast_m3: 12.1,
  low_m3: 9,
  high_m3: 15.5,
  z: 4.21,
  check: true,
  reasons: ['Dùng gấp 2,6 lần dự báo'],
  ...over,
});

function make(opts: {
  denyAction?: boolean;
  scopeIds?: string[];
  status?: 'ok' | 'stopped' | 'disabled';
  items?: ReturnType<typeof unit>[];
  open?: string;
}) {
  const policy = {
    authorizeAction: vi.fn(async () => {
      if (opts.denyAction) throw new AppError(403, 'FORBIDDEN', 'Không có quyền');
    }),
    scopeFor: vi.fn(async () => ({ kind: 'buildings', ids: opts.scopeIds ?? ['1'] })),
  };
  const forecast = {
    building: vi.fn(async () => ({
      status: opts.status ?? 'ok',
      period_code: '2026-11',
      items: opts.items ?? [unit()],
    })),
  };
  const tickets = { create: vi.fn(async () => ({ id: '501' })) };
  const board = { openForUnitWithPrefix: vi.fn(async () => opts.open) };
  const audit = { record: vi.fn(async () => undefined) };
  const tx = { run: vi.fn(async (fn: (t: unknown) => unknown) => fn({})) };
  const svc = new LeakCheckService(
    tx as never,
    policy as never,
    forecast as never,
    tickets as never,
    board as never,
    audit as never,
  );
  return { svc, policy, forecast, tickets, board, audit };
}

const body = { building_id: '1', unit_id: '11' };
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof AppError ? `${e.status}` : 'other';
  }
};

describe('LeakCheckService (F6)', () => {
  it('files a high-priority water ticket under the narrow action and audits it', async () => {
    const m = make({});
    await expect(m.svc.create(actor, body, req)).resolves.toEqual({
      ticket_id: '501',
      created: true,
    });
    expect(m.policy.authorizeAction).toHaveBeenCalledWith(actor, LEAK_CHECK_ACTION, 'r1');
    const [, input, , o] = m.tickets.create.mock.calls[0] as unknown as [
      unknown,
      { unit_id: string; category: string; priority_selected: string; description: string },
      unknown,
      { action: string },
    ];
    expect(o).toEqual({ action: 'ticket.create_leak_check' });
    expect(input).toMatchObject({ unit_id: '11', category: 'water', priority_selected: 'high' });
    expect(input.description.startsWith(LEAK_CHECK_PREFIX)).toBe(true);
    expect(input.description).toContain('2026-11');
    expect(m.audit.record).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ action: 'ai.leak_check_ticket', objectId: '501', buildingId: '1' }),
    );
  });

  it('returns the open leak-check ticket instead of a second one', async () => {
    const m = make({ open: '42' });
    await expect(m.svc.create(actor, body, req)).resolves.toEqual({
      ticket_id: '42',
      created: false,
    });
    expect(m.tickets.create).not.toHaveBeenCalled();
    expect(m.audit.record).not.toHaveBeenCalled();
  });

  it('refuses a role without the action (403) before reading anything', async () => {
    const m = make({ denyAction: true });
    expect(await code(m.svc.create(actor, body, req))).toBe('403');
    expect(m.forecast.building).not.toHaveBeenCalled();
  });

  it('answers another building like a missing one (404)', async () => {
    const m = make({ scopeIds: ['2'] });
    expect(await code(m.svc.create(actor, body, req))).toBe('404');
    expect(m.forecast.building).not.toHaveBeenCalled();
  });

  it('refuses while the forecast is stopped by the Kill Switch or disabled (409)', async () => {
    for (const status of ['stopped', 'disabled'] as const) {
      const m = make({ status, items: [] });
      expect(await code(m.svc.create(actor, body, req))).toBe('409');
      expect(m.tickets.create).not.toHaveBeenCalled();
    }
  });

  it('refuses a unit the forecast does not flag now (409)', async () => {
    expect(await code(make({ items: [unit({ check: false })] }).svc.create(actor, body, req))).toBe(
      '409',
    );
    expect(
      await code(make({ items: [unit({ unit_id: '12' })] }).svc.create(actor, body, req)),
    ).toBe('409');
  });
});
