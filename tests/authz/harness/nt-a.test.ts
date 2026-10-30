import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AppError, FixedClock } from '../../../apps/api/src/platform';
import {
  BqtStepFlag,
  InMemoryResidencyReader,
  PolicyEnforcer,
  PolicyService,
  ROLE_CODES,
  ACTIONS,
} from '../../../apps/api/src/auth/policy';
// @ts-expect-error plain .mjs without types
import { MATRIX_PATH, buildGrants } from './gen-grants.mjs';
import { loadFixtures, scenarioFor, TODAY_ISO, type FixtureRow } from './fixture';

// NT-A mechanism (security §14.1): every pair of a fixture is run through Policy and compared with
// the expectation in the fixture. The harness never reads Policy data to produce an expectation.
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// Action names come from the matrix file, not from Policy code (L6-12).
const known = new Set(
  Object.keys(buildGrants(JSON.parse(readFileSync(MATRIX_PATH as string, 'utf8')))),
);
const smoke = loadFixtures(here('./smoke'), known);
const real = loadFixtures(here('../fixtures'), known);

/** The BQT step is configuration (D-018); a pair "granted" in the matrix assumes it is on. */
const bqtOn: BqtStepFlag = { enabled: () => true };
const clock = () => new FixedClock(new Date(TODAY_ISO));

async function run(row: FixtureRow) {
  const s = scenarioFor(row.role, row.scope);
  const policy = new PolicyService(clock(), new InMemoryResidencyReader(s.residencies), bqtOn);
  return policy.decide(s.actor, row.action, s.resource);
}

/**
 * The same pair through PolicyEnforcer with a fake audit (window 0): a denied pair must raise the
 * HTTP error of the decision and leave exactly one authz.denied row; an allowed one leaves none
 * (NT-A1 "403/404 và có authz.denied").
 */
async function viaEnforcer(row: FixtureRow): Promise<string[]> {
  const s = scenarioFor(row.role, row.scope);
  const rows: { action: string }[] = [];
  const enforcer = new PolicyEnforcer(
    new PolicyService(clock(), new InMemoryResidencyReader(s.residencies), bqtOn),
    { run: (fn: (tx: unknown) => Promise<void>) => fn({}) } as never,
    { record: (_tx: unknown, e: { action: string }) => void rows.push(e) } as never,
    clock(),
    0,
  );
  const problems: string[] = [];
  let status: number | undefined;
  try {
    await enforcer.authorize(s.actor, row.action, s.resource);
  } catch (err) {
    status = err instanceof AppError ? err.status : -1;
  }
  const where = `${row.source} ${row.role} ${row.action} [${row.scope}]`;
  if (row.expected === 'deny') {
    if (status !== 403 && status !== 404) problems.push(`${where}: no 403/404 (got ${status})`);
    if (row.status && status !== row.status) problems.push(`${where}: status ${status}`);
    if (rows.length !== 1 || rows[0]?.action !== 'authz.denied') {
      problems.push(`${where}: ${rows.length} audit rows`);
    }
  } else if (status !== undefined || rows.length !== 0) {
    problems.push(`${where}: allowed pair raised ${status} / wrote ${rows.length} rows`);
  }
  return problems;
}

async function enforcerProblems(rows: FixtureRow[]): Promise<string[]> {
  const out: string[] = [];
  for (const r of rows) out.push(...(await viaEnforcer(r)));
  return out;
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

  it('NT-A1: a denied pair raises 403/404 and writes one authz.denied row (PolicyEnforcer)', async () => {
    expect(await enforcerProblems(smoke.rows)).toEqual([]);
  });

  it('NT-A3: creator and head revoke a QR, Hành chính only reads; read does not imply revoke', async () => {
    const pick = (role: string, action: string) =>
      smoke.rows.find((r) => r.role === role && r.action === action);
    expect(pick('ADMIN_CSKH', 'access_pass.revoke')?.expected).toBe('deny');
    expect(pick('BQL_HEAD', 'access_pass.revoke')?.expected).toBe('allow');
    expect(pick('RESIDENT', 'access_pass.revoke_own')?.expected).toBe('allow');
  });

  it('a row with an action outside permission-matrix.json is an error, not a passing deny (L6-12)', () => {
    const loaded = loadFixtures(here('./smoke'), new Set(['ticket.read']));
    expect(loaded.errors.length).toBeGreaterThan(0);
    expect(loaded.errors[0]).toContain('not in permission-matrix.json');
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
    expect(await enforcerProblems(real.rows)).toEqual([]);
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
