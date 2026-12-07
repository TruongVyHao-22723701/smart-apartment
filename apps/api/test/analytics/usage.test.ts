// AC-14: a resident cannot read another flat through /me/usage. Policy is faked: the grant itself is covered by the
// NT-A fixtures; this checks the service uses the effective-residency scope and refuses before reading any data.
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/platform';
import { UsageService } from '../../src/modules/analytics/usage.service';

const actor = { userId: '9', assignments: [{ role: 'RESIDENT' }] } as never;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof AppError ? `${e.status}` : 'other';
  }
};

function make(scope: unknown, deny = false) {
  const policy = {
    authorizeAction: vi.fn(async () => {
      if (deny) throw new AppError(403, 'FORBIDDEN', 'Không có quyền');
    }),
    scopeFor: vi.fn(async () => scope),
  };
  const tx = { run: vi.fn(async () => Promise.reject(new Error('data must not be read'))) };
  const data = { load: vi.fn() };
  return {
    svc: new UsageService(tx as never, policy as never, data as never, {} as never),
    policy,
    tx,
    data,
  };
}

describe('GET /me/usage (UsageService)', () => {
  it('another flat is 403 and nothing is read', async () => {
    const m = make({ kind: 'units', ids: ['11'] });
    expect(await code(m.svc.mine(actor, { unit_id: '12' }))).toBe('403');
    expect(m.tx.run).not.toHaveBeenCalled();
    expect(m.data.load).not.toHaveBeenCalled();
  });
  it('a role without the grant is 403 before anything else', async () => {
    const m = make({ kind: 'none' }, true);
    expect(await code(m.svc.mine(actor, {}))).toBe('403');
    expect(m.policy.scopeFor).not.toHaveBeenCalled();
  });
  it('a resident with no current flat gets 404, and a non-unit scope never exposes a flat', async () => {
    expect(await code(make({ kind: 'units', ids: [] }).svc.mine(actor, {}))).toBe('404');
    expect(await code(make({ kind: 'all' }).svc.mine(actor, { unit_id: '11' }))).toBe('403');
  });
  it('asks Policy for the receivable.read_own scope', async () => {
    const m = make({ kind: 'units', ids: ['11'] });
    await code(m.svc.mine(actor, { unit_id: '11' }));
    expect(m.policy.scopeFor).toHaveBeenCalledWith(actor, 'receivable.read_own');
    expect(m.tx.run).toHaveBeenCalledTimes(1); // own flat: the data is read
  });
});
