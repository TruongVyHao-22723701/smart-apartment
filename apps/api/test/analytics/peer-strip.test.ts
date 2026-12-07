// K1: GET /analytics/units/:unit_id returns the intensity of the peer group as bare numbers (AC-07, D-022).
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/platform';
import { AnalyticsService } from '../../src/modules/analytics/analytics.service';
import { Snapshot, type UnitRow } from '../../src/modules/analytics/analytics.data';

const unit = (id: string, code: string, household: number, type = '2br'): UnitRow => ({
  unitId: id,
  code,
  buildingId: '1',
  buildingCode: 'A',
  floor: 1,
  areaM2: 50,
  occupancy: 'occupied',
  unitType: type,
  bedrooms: 2,
  bathrooms: 1,
  orientation: null,
  position: 1,
  corner: null,
  view: null,
  furnished: null,
  parkingSlots: null,
  petsAllowed: null,
  household,
  tenure: 'owner',
  refRent: null,
});
// Six flats of one type with 2 people each, one 3-bedroom flat alone, and one 2-bedroom flat nobody lives in.
const UNITS = [
  unit('11', 'A-0101', 2),
  unit('12', 'A-0102', 2),
  unit('13', 'A-0103', 2),
  unit('14', 'A-0104', 2),
  unit('15', 'A-0105', 2),
  unit('16', 'A-0106', 2),
  unit('17', 'A-0107', 3, '3br'),
  unit('18', 'A-0108', 0),
];
const WATER = new Map<string, (number | null)[]>([
  ['11', [8, 10]],
  ['12', [8, 12]],
  ['13', [8, 8]],
  ['14', [8, 16]],
  ['15', [8, 6]],
  ['16', [8, 14]],
  ['17', [8, 9]],
  ['18', [0, 0]],
]);

function service(scope: { kind: string; ids?: string[] }, units = UNITS, water = WATER) {
  const snap = new Snapshot(
    units,
    ['2026-09', '2026-10'],
    [true, true],
    [false, false],
    { units: water, masters: new Map() },
    { units: new Map(), masters: new Map() },
    { vacantM3: 1, peerRatio: 2.5 },
  );
  const db = {
    selectFrom: () => ({
      select: () => ({ where: () => ({ orderBy: () => ({ execute: async () => [] }) }) }),
    }),
  };
  const policy = {
    authorizeAction: vi.fn(async () => undefined),
    scopeFor: vi.fn(async () => scope),
  };
  return new AnalyticsService(
    { run: async (fn: (t: unknown) => unknown) => fn({ db }) } as never,
    policy as never,
    { load: async () => snap } as never,
    { today: () => '2026-12-07', now: () => new Date('2026-12-07T05:00:00Z') } as never,
    {} as never,
    { openForUnitWithPrefix: async () => undefined } as never,
    {} as never,
    {} as never,
  );
}
const actor = { userId: '5', assignments: [] } as never;

describe('GET /analytics/units/:unit_id: peer strip (K1)', () => {
  it('lists the m³ per person of the whole group, sorted, with the flat on screen and the middle', async () => {
    const d = await service({ kind: 'all' }).unitDetail(actor, '11', {});
    // 2 people each: 10, 12, 8, 16, 6, 14 m³ -> 5, 6, 4, 8, 3, 7 m³ per person, sorted.
    expect(d.peer_strip).toEqual({
      values: [3, 4, 5, 6, 7, 8],
      self: 5,
      median: 5.5,
      unit_label: 'm³/người',
    });
  });
  it('AC-07: only numbers, no flat code or id, and an order that does not follow the flats', async () => {
    const d = await service({ kind: 'all' }).unitDetail(actor, '11', {});
    const strip = JSON.stringify(d.peer_strip);
    for (const u of UNITS) expect(strip).not.toContain(u.code);
    expect(Object.keys(d.peer_strip!).sort()).toEqual(['median', 'self', 'unit_label', 'values']);
    expect(d.peer_strip!.values).toEqual([...d.peer_strip!.values].sort((a, b) => a - b));
  });
  it('a flat with no peer group (too few like it) gets no strip', async () => {
    expect((await service({ kind: 'all' }).unitDetail(actor, '17', {})).peer_strip).toBeNull();
  });
  it('a flat nobody lives in has no value of its own and is left out of the strip', async () => {
    const d = await service({ kind: 'all' }).unitDetail(actor, '18', {});
    expect(d.peer_strip?.self).toBeNull();
    expect(d.peer_strip?.values).toEqual([3, 4, 5, 6, 7, 8]);
  });
  it('no strip when dropping flats without a divisor leaves fewer than 5 values', async () => {
    // 5 flats of one type: 3 with people, 2 empty. The group is big enough (5) but only 3 have a value per person.
    const few = [
      unit('11', 'A-0101', 2),
      unit('12', 'A-0102', 2),
      unit('13', 'A-0103', 2),
      unit('14', 'A-0104', 0),
      unit('15', 'A-0105', 0),
    ];
    const water = new Map(
      ['11', '12', '13', '14', '15'].map((id): [string, (number | null)[]] => [id, [8, 10]]),
    );
    const d = await service({ kind: 'all' }, few, water).unitDetail(actor, '11', {});
    expect(d.u5).not.toBeNull(); // the peer group itself exists
    expect(d.peer_strip).toBeNull();
  });
  it('keeps the building scope: a flat outside it is a 404', async () => {
    const svc = service({ kind: 'buildings', ids: ['2'] });
    await expect(svc.unitDetail(actor, '11', {})).rejects.toBeInstanceOf(AppError);
  });
});
