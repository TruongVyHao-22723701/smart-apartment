import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Actor, Resource, ResidencyView, RoleCode } from '../../../apps/api/src/auth/policy';
import { parseRole } from '../../../apps/api/src/auth/policy';

/**
 * Expectation fixture format (NT-A2). A fixture file is a JSON array of rows
 *   { "role": "BQL_HEAD" | "BQL", "action": "ticket.read", "scope": "building",
 *     "expected": "allow" | "deny", "status"?: 403 | 404, "note"?: "…" }
 * `role` is a role code or the short name of security §5.2. `scope` is the situation of the call:
 *   project         role held with a global assignment; object in building B1
 *   building        role held for building B1; object in B1
 *   other-building  role held for building B1; object in building B2
 *   unit            resident with an effective residency on unit U1; object on U1
 *   other-unit      resident with a residency on U1; object on another unit U2
 * For a resident role `building`/`project` mean "own unit". `status` is checked only when given.
 * Fixtures are written independently of the Policy code (task L0A-14); this loader reads data only.
 */
export const SCOPES = ['project', 'building', 'other-building', 'unit', 'other-unit'] as const;
export type FixtureScope = (typeof SCOPES)[number];

export interface FixtureRow {
  role: RoleCode;
  action: string;
  scope: FixtureScope;
  expected: 'allow' | 'deny';
  status?: 403 | 404;
  source: string;
}

export interface LoadedFixtures {
  rows: FixtureRow[];
  /** Malformed rows; a non-empty list must fail the run. */
  errors: string[];
  files: string[];
}

function* jsonFiles(dir: string): Generator<string> {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return; // no such directory = no fixture yet
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) yield* jsonFiles(full);
    else if (e.name.endsWith('.json')) yield full;
  }
}

/**
 * `known` = action names of permission-matrix.json. A row naming any other action is an error: a
 * typo would otherwise count as a passing "deny" (L6-12).
 */
export function loadFixtures(dir: string, known?: ReadonlySet<string>): LoadedFixtures {
  const out: LoadedFixtures = { rows: [], errors: [], files: [] };
  for (const file of jsonFiles(dir)) {
    out.files.push(file);
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      out.errors.push(`${file}: not valid JSON (${(err as Error).message})`);
      continue;
    }
    if (!Array.isArray(data)) {
      out.errors.push(`${file}: expected a JSON array of rows`);
      continue;
    }
    data.forEach((raw: Record<string, unknown>, i) => {
      const where = `${file}#${i}`;
      const role = typeof raw.role === 'string' ? parseRole(raw.role) : undefined;
      const scope = SCOPES.find((s) => s === raw.scope);
      const expected =
        raw.expected === 'allow' || raw.expected === 'deny' ? raw.expected : undefined;
      const status = raw.status === 403 || raw.status === 404 ? raw.status : undefined;
      if (!role || typeof raw.action !== 'string' || !scope || !expected) {
        out.errors.push(`${where}: bad row ${JSON.stringify(raw)}`);
        return;
      }
      if (raw.status !== undefined && !status) out.errors.push(`${where}: bad status`);
      if (known && !known.has(raw.action)) {
        out.errors.push(`${where}: action ${raw.action} is not in permission-matrix.json`);
        return;
      }
      out.rows.push({ role, action: raw.action, scope, expected, status, source: where });
    });
  }
  return out;
}

/** Fixed business date of every scenario. */
export const TODAY_ISO = '2026-11-02T03:00:00Z';
const TODAY = '2026-11-02';

export const B1 = '1';
export const B2 = '2';
export const U1 = '101';
export const U2 = '202';
export const PERSON = '9001';

export interface Scenario {
  actor: Actor;
  resource: Resource;
  residencies: ResidencyView[];
}

/** Builds the caller, the object and the stub residency data for one fixture row. */
export function scenarioFor(role: RoleCode, scope: FixtureScope): Scenario {
  const other = scope === 'other-building' || scope === 'other-unit';
  if (role === 'RESIDENT') {
    return {
      actor: { userId: '1', personId: PERSON, assignments: [] },
      resource: {
        type: 'fake',
        id: '5',
        buildingId: other ? B2 : B1,
        unitId: other ? U2 : U1,
        personId: other ? '9002' : PERSON,
        recordDate: TODAY,
        directlyVerified: true,
        withinRetention: true,
      },
      residencies: [
        {
          id: '1',
          personId: PERSON,
          unitId: U1,
          buildingId: B1,
          status: 'active',
          validFrom: '2026-01-01',
          validTo: null,
        },
      ],
    };
  }
  const global = scope === 'project';
  return {
    actor: {
      userId: '1',
      personId: PERSON,
      assignments: [
        {
          role,
          scope: global ? 'global' : 'building',
          buildingId: global ? undefined : B1,
          validFrom: '2026-01-01',
          validTo: null,
        },
      ],
    },
    resource: {
      type: 'fake',
      id: '5',
      buildingId: other ? B2 : B1,
      unitId: other ? U2 : U1,
    },
    residencies: [],
  };
}
