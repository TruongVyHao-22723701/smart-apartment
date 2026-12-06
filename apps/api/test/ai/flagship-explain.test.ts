// D-182: what the two "Giải thích bằng AI" endpoints send and when they refuse. The database is faked by table so
// the file runs without PostgreSQL.
import { describe, expect, it, vi } from 'vitest';
import { WaterForecastService } from '../../src/modules/ai/forecast/forecast.service';
import { clusterExplainFacts } from '../../src/modules/ai/triage/incident-center.logic';
import { IncidentCenterService } from '../../src/modules/ai/triage/incident-center.service';
import { AppError } from '../../src/platform';

const NOW = new Date('2026-12-06T10:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const actor = { userId: '7' } as never;

interface Cluster {
  id: string;
  building_id: string;
  category: string;
  title: string;
  status: string;
  origin: string;
  opened_at: Date;
}

function fakeTx(
  cluster: Cluster | undefined,
  members: { ticket_id: string; similarity: string | null }[],
) {
  const chain = (table: string) => {
    const self: unknown = new Proxy(
      {},
      {
        get: (_t, prop: string) =>
          prop === 'execute'
            ? async () => (table === 'ai_incident_cluster' ? (cluster ? [cluster] : []) : members)
            : () => self,
      },
    );
    return self;
  };
  const tx = { db: { selectFrom: (t: string) => chain(t) } };
  return { run: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
}

function ticket(id: string, unit: string, hours: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    buildingId: '1',
    unitId: `u${id}`,
    unitCode: unit,
    category: 'water',
    priority: 'normal',
    prioritySelected: null,
    status: 'new',
    createdAt: hoursAgo(hours),
    dueAt: null,
    description: 'Nhà anh Nguyễn Văn An mất nước, gọi 0901234567',
    emergency: false,
    ...extra,
  };
}

function incident(opts: {
  cluster?: Partial<Cluster>;
  tickets?: ReturnType<typeof ticket>[];
  scope?: { kind: string; ids?: string[] };
  gate?: () => Promise<void>;
}) {
  const cluster: Cluster | undefined =
    opts.cluster === undefined && 'cluster' in opts
      ? undefined
      : {
          id: '5',
          building_id: '1',
          category: 'water',
          title: 'Cấp thoát nước: 3 hộ cùng báo (tầng 2–3)',
          status: 'open',
          origin: 'ai',
          opened_at: hoursAgo(3),
          ...opts.cluster,
        };
  const tickets = opts.tickets ?? [
    ticket('11', 'A-0201', 3),
    ticket('12', 'A-0302', 2),
    ticket('13', 'A-0203', 1),
  ];
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const explain = vi.fn(async (_i: unknown) => ({
    text: 'LLM',
    source: 'llm',
    localReason: null,
  }));
  const enforcer = {
    authorizeAction: vi.fn(async () => undefined),
    scopeFor: vi.fn(async () => opts.scope ?? { kind: 'buildings', ids: ['1'] }),
  };
  const svc = new IncidentCenterService(
    fakeTx(
      cluster,
      tickets.map((t) => ({ ticket_id: t.id, similarity: '0.93' })),
    ) as never,
    enforcer as never,
    { byIds: async () => tickets, typicalHoursByCategory: async () => new Map() } as never,
    {} as never,
    { assertCanRun: opts.gate ?? (async () => undefined) } as never,
    { available: () => true } as never,
    {} as never,
    {} as never,
    { now: () => NOW } as never,
    {} as never,
    { explain } as never,
  );
  return { svc, explain, enforcer };
}

describe('GET /ai/incident-center/clusters/:id/summary', () => {
  it('sends counts and fixed labels only: no resident text, unit code, floor, title or name', async () => {
    const { svc, explain } = incident({});
    const out = await svc.clusterSummary(actor, '5');
    expect(out).toEqual({ text: 'LLM', explanation_source: 'llm', local_reason: null });
    const sent = (explain.mock.calls[0]![0] as unknown as { facts: [string, unknown][] }).facts
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
    expect(sent).toContain('Số phản ánh: 3');
    expect(sent).toContain('Cấp thoát nước');
    for (const bad of ['A-0201', 'tầng', 'Nguyễn', '0901234567', 'mất nước', '#11'])
      expect(sent).not.toContain(bad);
  });

  it('turns a free-text category into "Khác"', () => {
    const facts = clusterExplainFacts({
      category: 'Anh Nguyễn Văn A',
      reports: 2,
      households: 2,
      spanHours: 1,
      waitHours: 2,
      origin: 'staff',
      priority: 'normal',
      reasons: [],
      risk: { level: 'low', reason: 'Đã dùng 10% thời gian cho phép' },
      bestSimilarity: null,
    });
    const text = facts.map(([k, v]) => `${k}: ${v}`).join('\n');
    expect(text).toContain('Nhóm: Khác');
    expect(text).not.toContain('Nguyễn');
  });

  it('answers 404 out of scope, for a missing or a closed cluster', async () => {
    const out = incident({ scope: { kind: 'buildings', ids: ['2'] } });
    await expect(out.svc.clusterSummary(actor, '5')).rejects.toMatchObject({ status: 404 });
    const closed = incident({ cluster: { status: 'resolved' } });
    await expect(closed.svc.clusterSummary(actor, '5')).rejects.toMatchObject({ status: 404 });
    const missing = incident({ cluster: undefined });
    await expect(missing.svc.clusterSummary(actor, '5')).rejects.toMatchObject({ status: 404 });
    await expect(missing.svc.clusterSummary(actor, 'x')).rejects.toBeInstanceOf(AppError);
    expect(out.explain).not.toHaveBeenCalled();
  });

  it('propagates the Policy refusal before anything else', async () => {
    const { svc, enforcer, explain } = incident({});
    enforcer.authorizeAction.mockRejectedValueOnce(new AppError(403, 'FORBIDDEN', 'no'));
    await expect(svc.clusterSummary(actor, '5')).rejects.toMatchObject({ status: 403 });
    expect(explain).not.toHaveBeenCalled();
  });

  it('stays local for an emergency member, a stopped AI and closed reports', async () => {
    const urgent = incident({
      tickets: [ticket('11', 'A-0201', 3), ticket('12', 'A-0202', 2, { emergency: true })],
    });
    expect((await urgent.svc.clusterSummary(actor, '5')).local_reason).toBe('emergency');
    const stopped = incident({
      gate: async () => {
        throw new AppError(403, 'AI_STOPPED', 'stop');
      },
    });
    expect(await stopped.svc.clusterSummary(actor, '5')).toMatchObject({
      explanation_source: 'local',
      local_reason: 'off',
    });
    expect(urgent.explain).not.toHaveBeenCalled();
    expect(stopped.explain).not.toHaveBeenCalled();
    const closed = incident({ tickets: [ticket('11', 'A-0201', 3, { status: 'closed' })] });
    await expect(closed.svc.clusterSummary(actor, '5')).rejects.toMatchObject({ status: 404 });
  });
});

describe('POST /ai/water-forecast/explain', () => {
  const unit = (id: string, check: boolean) => ({
    unit_id: id,
    unit_code: 'A-0901',
    actual_m3: 40,
    forecast_m3: 12,
    low_m3: 8,
    high_m3: 18,
    z: 3.4,
    status: check ? 'high' : 'normal',
    a3_rules: [],
    check,
    building_shift_pct: 2,
    next_forecast_m3: 13,
    history: [12, 13, 40],
    reasons: ['Lý do cục bộ.'],
  });
  function water(result: unknown) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const explain = vi.fn(async (_i: unknown) => ({
      text: 'LLM',
      source: 'llm',
      localReason: null,
    }));
    const svc = new WaterForecastService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { explain } as never,
      {} as never,
    );
    const building = vi.spyOn(svc, 'building');
    if (result instanceof Error) building.mockRejectedValue(result);
    else building.mockResolvedValue(result as never);
    return { svc, explain };
  }
  const ok = (items: unknown[]) => ({ status: 'ok', model: { z_threshold: 3.3 }, items });

  it('explains a flagged unit with figures only', async () => {
    const { svc, explain } = water(ok([unit('901', true)]));
    const out = await svc.explain(actor, { building_id: '1', unit_id: '901' });
    expect(out.explanation_source).toBe('llm');
    const call = explain.mock.calls[0]![0] as unknown as {
      feature: string;
      local: string;
      facts: unknown[];
    };
    expect(call.feature).toBe('a3');
    expect(call.local).toBe('Lý do cục bộ.');
    expect(JSON.stringify(call.facts)).not.toContain('901');
    expect(JSON.stringify(call.facts)).not.toContain('A-0901');
  });

  it('refuses an unflagged or unknown unit, keeps the scope 404 and the stopped state', async () => {
    await expect(
      water(ok([unit('901', false)])).svc.explain(actor, { building_id: '1', unit_id: '901' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      water(ok([])).svc.explain(actor, { building_id: '1', unit_id: '901' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      water(new AppError(404, 'NOT_FOUND', 'x')).svc.explain(actor, {
        building_id: '9',
        unit_id: '1',
      }),
    ).rejects.toMatchObject({ status: 404 });
    const stopped = water({ status: 'stopped', model: { z_threshold: 3.3 }, items: [] });
    expect(await stopped.svc.explain(actor, { building_id: '1', unit_id: '901' })).toMatchObject({
      explanation_source: 'local',
      local_reason: 'off',
    });
    expect(stopped.explain).not.toHaveBeenCalled();
  });
});
