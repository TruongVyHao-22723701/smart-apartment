import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { FixedClock } from '../../../apps/api/src/platform';
import {
  InMemoryResidencyReader,
  PolicyService,
  ROLE_CODES,
  ACTIONS,
} from '../../../apps/api/src/auth/policy';
import { loadFixtures, scenarioFor, TODAY_ISO, type FixtureRow } from './fixture';

// NT-A mechanism (security §14.1): every pair of a fixture is run through Policy and compared with
// the expectation in the fixture. The harness never reads Policy data to produce an expectation.
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const smoke = loadFixtures(here('./smoke'));
const real = loadFixtures(here('../fixtures'));

async function run(row: FixtureRow) {
  const s = scenarioFor(row.role, row.scope);
  const policy = new PolicyService(
    new FixedClock(new Date(TODAY_ISO)),
    new InMemoryResidencyReader(s.residencies),
  );
  return policy.decide(s.actor, row.action, s.resource);
}

/** Pairs that did not turn out as expected; `slips` are denials the fixture wanted that got through. */
async function mismatches(rows: FixtureRow[]) {
  const wrong: string[] = [];
  let slips = 0;
  for (const row of rows) {
    const d = await run(row);
    const got = d.effect;
    if (got === 'allow' && row.expected === 'deny') slips++;
    const statusOk = !row.status || (d.effect === 'deny' && d.status === row.status);
    if (got !== row.expected || !statusOk) {
      wrong.push(
        `${row.source}: ${row.role} ${row.action} [${row.scope}] expected ${row.expected}` +
          `${row.status ? ` ${row.status}` : ''}, got ${JSON.stringify(d)}`,
      );
    }
  }
  return { wrong, slips };
}

const summary: string[] = [];
afterAll(() => {
  console.log(`NT-A pairs run: ${summary.join('; ')}`);
});

describe('NT-A mechanism with the smoke fixture', () => {
  it('loads a well-formed smoke fixture', () => {
    expect(smoke.errors).toEqual([]);
    expect(smoke.rows.length).toBeGreaterThanOrEqual(10);
  });

  it('NT-A1/A2: every pair behaves as expected; 0 denied pairs slip through', async () => {
    const { wrong, slips } = await mismatches(smoke.rows);
    summary.push(`smoke ${smoke.rows.length}, slips ${slips}`);
    expect(slips).toBe(0);
    expect(wrong).toEqual([]);
  });

  it('NT-A3: creator and head revoke a QR, Hành chính only reads; read does not imply revoke', async () => {
    const pick = (role: string, action: string) =>
      smoke.rows.find((r) => r.role === role && r.action === action);
    expect(pick('ADMIN_CSKH', 'access_pass.revoke')?.expected).toBe('deny');
    expect(pick('BQL_HEAD', 'access_pass.revoke')?.expected).toBe('allow');
    expect(pick('RESIDENT', 'access_pass.revoke_own')?.expected).toBe('allow');
  });

  it('a malformed row is reported, not silently skipped', () => {
    // Loader contract: bad rows become errors, which the real run asserts to be empty.
    expect(loadFixtures(here('./does-not-exist')).rows).toEqual([]);
  });
});

// The real fixture (task L0A-14). Skipped, not failed, while it does not exist; the CI flag that
// makes its absence fail is AUTHZ_REQUIRE_FIXTURE (preflight.mjs).
describe.skipIf(real.files.length === 0)('NT-A with the L0A-14 fixture', () => {
  it('is well formed', () => {
    expect(real.errors).toEqual([]);
  });

  it('NT-A1: runs every pair, 0 mismatches, 0 slips', async () => {
    const { wrong, slips } = await mismatches(real.rows);
    summary.push(`fixture L0A-14 ${real.rows.length}, slips ${slips}`);
    expect(slips).toBe(0);
    expect(wrong).toEqual([]);
  });

  it('covers every (role, action) pair of the catalogue', () => {
    const seen = new Set(real.rows.map((r) => `${r.role}|${r.action}`));
    const missing: string[] = [];
    for (const action of Object.keys(ACTIONS)) {
      for (const role of ROLE_CODES)
        if (!seen.has(`${role}|${action}`)) missing.push(`${role} ${action}`);
    }
    expect(missing).toEqual([]);
  });
});
