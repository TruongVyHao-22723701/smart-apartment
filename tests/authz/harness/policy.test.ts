import { describe, expect, it } from 'vitest';
import {
  type Actor,
  DEFAULT_AUTHZ_DENIED_WINDOW_MS,
  InMemoryResidencyReader,
  PolicyEnforcer,
  PolicyService,
  type Resource,
  type ResidencyView,
  type RoleGrant,
  maskValue,
  presentPii,
  visibility,
} from '../../../apps/api/src/auth/policy';
import { AppError, FixedClock } from '../../../apps/api/src/platform';

// Policy mechanism tests with fake resources (no database): NT-B3, NT-B5, NT-D4, the day rules of
// D-093/FR-RES-05 and PII per role (security §9). Dates: Vietnam is UTC+7.
const at = (iso: string) => new FixedClock(new Date(iso));
const grant = (g: Partial<RoleGrant> & Pick<RoleGrant, 'role'>): RoleGrant => ({
  scope: 'global',
  validFrom: '2026-01-01',
  validTo: null,
  ...g,
});
const staff = (...assignments: RoleGrant[]): Actor => ({
  userId: '7',
  personId: '70',
  assignments,
});
const resident = (): Actor => ({ userId: '8', personId: '80', assignments: [] });
const relation = (r: Partial<ResidencyView> = {}): ResidencyView => ({
  id: '1',
  personId: '80',
  unitId: '101',
  buildingId: '1',
  status: 'active',
  validFrom: '2026-01-01',
  validTo: null,
  ...r,
});
const policy = (clock: FixedClock, ...rows: ResidencyView[]) =>
  new PolicyService(clock, new InMemoryResidencyReader(rows));

describe('NT-B3/B4: building scope', () => {
  const p = policy(at('2026-11-02T03:00:00Z'));
  const b1 = staff(grant({ role: 'BQL_HEAD', scope: 'building', buildingId: '1' }));

  it('staff of building 1 reaching an object of building 2 gets 404', async () => {
    expect(await p.decide(b1, 'ticket.read', { buildingId: '2' })).toEqual({
      effect: 'deny',
      reason: 'out_of_scope',
      status: 404,
    });
  });
  it('same building is allowed; an object without building is not (project level)', async () => {
    expect((await p.decide(b1, 'ticket.read', { buildingId: '1' })).effect).toBe('allow');
    expect((await p.decide(b1, 'ticket.read', {})).effect).toBe('deny');
  });
  it('a global assignment reaches every building (NT-B4)', async () => {
    const g = staff(grant({ role: 'BQL_HEAD' }));
    expect((await p.decide(g, 'ticket.read', { buildingId: '2' })).effect).toBe('allow');
    expect((await p.decide(g, 'ticket.read', {})).effect).toBe('allow');
  });
  it('project-only actions need a global assignment even inside the building (AF-013)', async () => {
    expect(await p.decide(b1, 'billing_period.close', { buildingId: '1' })).toMatchObject({
      effect: 'deny',
      status: 403,
    });
  });
  it('no grant for the action is 403, not 404 (no hint about the object)', async () => {
    expect(await p.decide(b1, 'account.manage', { buildingId: '2' })).toMatchObject({
      status: 403,
    });
  });
  it('unknown and prototype-like action names are denied', async () => {
    for (const a of ['', 'x.y', 'constructor', '__proto__', 'toString'])
      expect(await p.decide(staff(grant({ role: 'SYSADMIN' })), a)).toMatchObject({
        effect: 'deny',
        reason: 'unknown_action',
      });
  });
  it('actor with no assignment at all is denied everything', async () => {
    expect((await p.decide(staff(), 'ticket.read')).effect).toBe('deny');
  });
});

describe('NT-B5: scope comes from the stored object, not the request', () => {
  it('a building/unit forged in the body does not widen access', async () => {
    const clock = at('2026-11-02T03:00:00Z');
    const enforcer = new PolicyEnforcer(
      policy(clock),
      { run: () => Promise.resolve() } as never,
      { record: () => Promise.resolve() } as never,
      clock,
    );
    const actor = staff(grant({ role: 'BQL_HEAD', scope: 'building', buildingId: '1' }));
    const forgedBody = { building_id: '1', unit_id: '101' };
    const stored: Resource = { type: 'ticket', id: '5', buildingId: '2', unitId: '202' };
    // The service passes what it loaded; the body is never read as scope.
    const load = () => Promise.resolve(stored);
    await expect(enforcer.authorizeObject(actor, 'ticket.read', load)).rejects.toMatchObject({
      status: 404,
    });
    expect(forgedBody.building_id).toBe('1'); // untouched, and irrelevant
  });
  it('a resident-related building that disagrees with the unit is refused', async () => {
    const p = policy(at('2026-11-02T03:00:00Z'), relation());
    expect(
      await p.decide(resident(), 'ticket.read_own', { unitId: '101', buildingId: '2' }),
    ).toMatchObject({ effect: 'deny', status: 404 });
  });
  it('a missing object and a hidden one answer the same 404', async () => {
    const clock = at('2026-11-02T03:00:00Z');
    const enforcer = new PolicyEnforcer(
      policy(clock),
      { run: () => Promise.resolve() } as never,
      { record: () => Promise.resolve() } as never,
      clock,
    );
    const actor = staff(grant({ role: 'BQL_HEAD', scope: 'building', buildingId: '1' }));
    const missing = enforcer.authorizeObject(actor, 'ticket.read', () =>
      Promise.resolve(undefined),
    );
    await expect(missing).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('NT-D4: BQT_REP', () => {
  const p = policy(at('2026-11-02T03:00:00Z'));
  const bqt = staff(grant({ role: 'BQT_REP' }));
  it('cannot edit meter readings, transactions or tickets', async () => {
    for (const a of ['meter_reading.record', 'payment.record', 'ticket.update', 'ticket.assign'])
      expect(await p.decide(bqt, a, { buildingId: '1' })).toMatchObject({ effect: 'deny' });
  });
  it('holds its own approval and summary actions (the config switch is L0A-7)', async () => {
    for (const a of ['fee_notice.approve_bqt', 'adjustment.approve_bqt', 'ticket_summary.read'])
      expect((await p.decide(bqt, a, { buildingId: '1' })).effect).toBe('allow');
  });
});

describe('role_assignment validity is day-based and inclusive (D-093)', () => {
  const run = async (iso: string, validTo: string | null, validFrom = '2026-01-01') =>
    (
      await policy(at(iso)).decide(
        staff(grant({ role: 'ACCOUNTANT', validFrom, validTo })),
        'payment.record',
        { buildingId: '1' },
      )
    ).effect;
  it('still valid all of valid_to day, gone at 00:00 the next day (Vietnam)', async () => {
    expect(await run('2026-11-02T16:59:59Z', '2026-11-02')).toBe('allow'); // 23:59:59 on the 2nd
    expect(await run('2026-11-02T17:00:00Z', '2026-11-02')).toBe('deny'); // 00:00 on the 3rd
  });
  it('starts on valid_from, not before', async () => {
    expect(await run('2026-11-02T16:59:59Z', null, '2026-11-03')).toBe('deny');
    expect(await run('2026-11-02T17:00:00Z', null, '2026-11-03')).toBe('allow');
  });
});

describe('residency by day through the stub ResidencyReader (PoC-3)', () => {
  const decide = (iso: string, r: Partial<ResidencyView>) =>
    policy(at(iso), relation(r)).decide(resident(), 'fee_notice.read_own', { unitId: '101' });

  it('rights end at 00:00 the day after valid_to', async () => {
    const r = { validTo: '2026-11-02' };
    expect((await decide('2026-11-02T16:59:59Z', r)).effect).toBe('allow');
    expect(await decide('2026-11-02T17:00:00Z', r)).toMatchObject({
      effect: 'deny',
      reason: 'no_residency_relation',
      status: 404,
    });
  });
  it('pending, rejected and ended relations give nothing', async () => {
    for (const status of ['pending', 'rejected', 'ended'] as const)
      expect((await decide('2026-11-02T03:00:00Z', { status })).effect).toBe('deny');
  });
  it('another unit of the same person is not the object (NT-B1)', async () => {
    const p = policy(at('2026-11-02T03:00:00Z'), relation());
    expect((await p.decide(resident(), 'fee_notice.read_own', { unitId: '202' })).effect).toBe(
      'deny',
    );
  });
  it('a relation of another person is ignored even if the reader returns it', async () => {
    const p = policy(at('2026-11-02T03:00:00Z'), relation({ personId: '999' }));
    expect((await p.decide(resident(), 'fee_notice.read_own', { unitId: '101' })).effect).toBe(
      'deny',
    );
  });
  it('a resident without any effective relation is refused at route level too', async () => {
    const p = policy(at('2026-11-02T03:00:00Z'));
    expect(await p.decide(resident(), 'ticket.create')).toMatchObject({ status: 403 });
  });
  it('announcement.read_own rests on the person, ai.faq.ask needs no object', async () => {
    const p = policy(at('2026-11-02T03:00:00Z'), relation());
    expect((await p.decide(resident(), 'announcement.read_own', { personId: '80' })).effect).toBe(
      'allow',
    );
    expect((await p.decide(resident(), 'announcement.read_own', { personId: '81' })).effect).toBe(
      'deny',
    );
    expect((await p.decide(resident(), 'ai.faq.ask', {})).effect).toBe('allow');
  });
});

describe('history.read_own after the relation ended (security §3 step 6, REV1-04)', () => {
  const ended = relation({ status: 'ended', validTo: '2026-06-30' });
  const p = policy(at('2026-11-02T03:00:00Z'), ended);
  const rec = (r: Partial<Resource>): Resource => ({
    unitId: '101',
    recordDate: '2026-06-30',
    directlyVerified: true,
    ...r,
  });
  it('allows a verified record up to valid_to, inclusive', async () => {
    expect((await p.decide(resident(), 'history.read_own', rec({}))).effect).toBe('allow');
  });
  it('refuses a record after valid_to, an unverified one, an expired retention, another unit', async () => {
    for (const r of [
      rec({ recordDate: '2026-07-01' }),
      rec({ directlyVerified: false }),
      rec({ withinRetention: false }),
      rec({ unitId: '202' }),
      rec({ recordDate: undefined }),
    ])
      expect(await p.decide(resident(), 'history.read_own', r)).toMatchObject({
        effect: 'deny',
        status: 404,
      });
  });
  it('other actions still need an active relation', async () => {
    expect((await p.decide(resident(), 'fee_notice.read_own', { unitId: '101' })).effect).toBe(
      'deny',
    );
  });
});

describe('PII per role (security §9)', () => {
  it('Hành chính and BQL see the phone, accountants a masked one, others nothing', () => {
    expect(presentPii(['ADMIN_CSKH'], 'phone', '0901234567')).toBe('0901234567');
    expect(presentPii(['BQL_HEAD'], 'phone', '0901234567')).toBe('0901234567');
    expect(presentPii(['ACCOUNTANT'], 'phone', '0901234567')).toBe('*******567');
    for (const r of ['BQT_REP', 'GUARD', 'TECH', 'SYSADMIN'] as const)
      expect(presentPii([r], 'phone', '0901234567')).toBeNull();
  });
  it('the guard sees the plate (and nothing of the person); BQT sees neither', () => {
    expect(presentPii(['GUARD'], 'plate_no', '59A-12345')).toBe('59A-12345');
    expect(presentPii(['GUARD'], 'full_name', 'Nguyen Test')).toBeNull();
    expect(presentPii(['BQT_REP'], 'plate_no', '59A-12345')).toBeNull();
    expect(presentPii(['BQT_REP'], 'full_name', 'Nguyen Test')).toBeNull();
  });
  it('a resident sees only their own data', () => {
    expect(presentPii(['RESIDENT'], 'email', 'a@example.test')).toBeNull();
    expect(presentPii(['RESIDENT'], 'email', 'a@example.test', { self: true })).toBe(
      'a@example.test',
    );
  });
  it('several roles give the most permissive view; missing values stay null', () => {
    expect(visibility(['GUARD', 'ADMIN_CSKH'], 'phone')).toBe('full');
    expect(presentPii(['BQL_HEAD'], 'phone', null)).toBeNull();
    expect(visibility([], 'phone')).toBe('hidden');
  });
  it('masking hides a part and never grows the value', () => {
    expect(maskValue('email', 'abc@example.test')).toBe('a***@example.test');
    expect(maskValue('plate_no', '59A-12345')).toBe('*******45');
    expect(maskValue('phone', '123')).toBe('***');
  });
});

describe('authz.denied recording (AF-024)', () => {
  function rig(windowMs = DEFAULT_AUTHZ_DENIED_WINDOW_MS) {
    const clock = at('2026-11-02T03:00:00Z');
    const rows: Record<string, unknown>[] = [];
    const enforcer = new PolicyEnforcer(
      policy(clock),
      { run: (fn: (tx: unknown) => Promise<void>) => fn({}) } as never,
      { record: (_tx: unknown, e: Record<string, unknown>) => void rows.push(e) } as never,
      clock,
      windowMs,
    );
    return { clock, rows, enforcer };
  }
  const bqt = staff(grant({ role: 'BQT_REP' }));

  it('writes the role/action/object pair and reason, no content', async () => {
    const { rows, enforcer } = rig();
    await expect(
      enforcer.authorize(bqt, 'ticket.update', { type: 'ticket', id: '5', buildingId: '1' }),
    ).rejects.toBeInstanceOf(AppError);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: 'authz.denied',
      objectType: 'ticket',
      objectId: '5',
      after: {
        attempted_action: 'ticket.update',
        roles: ['BQT_REP'],
        reason: 'action_not_granted',
      },
    });
  });
  it('writes one row per user/action/object type per window, not one per guess', async () => {
    const { rows, enforcer, clock } = rig(60_000);
    for (const id of ['1', '2', '3', '4'])
      await enforcer.authorize(bqt, 'ticket.update', { type: 'ticket', id }).catch(() => undefined);
    expect(rows).toHaveLength(1);
    clock.advance(61_000);
    await enforcer
      .authorize(bqt, 'ticket.update', { type: 'ticket', id: '9' })
      .catch(() => undefined);
    expect(rows).toHaveLength(2);
  });
  it('still denies when the audit write fails', async () => {
    const clock = at('2026-11-02T03:00:00Z');
    const enforcer = new PolicyEnforcer(
      policy(clock),
      { run: () => Promise.reject(new Error('db down')) } as never,
      {} as never,
      clock,
    );
    await expect(enforcer.authorizeAction(bqt, 'ticket.update')).rejects.toMatchObject({
      status: 403,
    });
  });
});
