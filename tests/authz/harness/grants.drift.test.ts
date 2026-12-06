import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTIONS, ROLE_CODES } from '../../../apps/api/src/auth/policy';
// @ts-expect-error plain .mjs without types
import { buildGrants, MATRIX_PATH } from './gen-grants.mjs';

// The in-code action catalogue must equal docs/design/permission-matrix.json (security §5.2).
// This is a drift guard for the Policy data, not an NT-A expectation: those come from L0A-14.
describe('grants.ts matches permission-matrix.json', () => {
  const expected = buildGrants(JSON.parse(readFileSync(MATRIX_PATH as string, 'utf8')));

  it('has the same actions, roles and project-level flags', () => {
    const actual = Object.fromEntries(
      Object.entries(ACTIONS).map(([a, r]) => [
        a,
        { roles: [...r.roles], projectOnly: r.projectOnly === true },
      ]),
    );
    expect(actual).toEqual(expected);
  });

  it('counts 163 actions and 243 granted pairs of 1467 (security §5.2 "Quy mô" + D-171, D-177 + G8, D-180)', () => {
    const granted = Object.values(ACTIONS).reduce((n, r) => n + r.roles.length, 0);
    expect(Object.keys(ACTIONS)).toHaveLength(163);
    expect(granted).toBe(243);
    expect(Object.keys(ACTIONS).length * ROLE_CODES.length).toBe(1467);
  });
});
