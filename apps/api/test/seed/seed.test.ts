import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLE_CODES } from '../../src/auth/policy/roles';
import { ARGON2_OPTIONS, needsRehash, verifyPassword } from '../../src/auth/password';
import { ownerUrl, hasDb } from '../db/db-urls';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as seedData from '../../../../db/seed/data.mjs';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as seedTool from '../../../../db/seed/seed.mjs';

// T08-L0A-11: base seed (DS-1, partial). Data checks read the rows db:reset seeded; other tests add
// their own `Test.*` rows beside them, so every query here targets the seed's example.test logins.
interface Account {
  login: string;
  role: string;
  building?: string;
}
const ACCOUNTS: Account[] = seedData.ACCOUNTS;
// RESIDENT needs a unit (table unit does not exist yet), so the seed has no resident account.
const SEEDED_ROLES = ROLE_CODES.filter((r) => r !== 'RESIDENT');

describe('seed definition', () => {
  it('has an account for every role except the unit-scoped RESIDENT', () => {
    expect(new Set(ACCOUNTS.map((a) => a.role))).toEqual(new Set(SEEDED_ROLES));
  });

  it('uses only the reserved domain example.test and synthetic names', () => {
    for (const a of ACCOUNTS) expect(a.login).toMatch(/^[a-z0-9.-]+@example\.test$/);
    expect(new Set(ACCOUNTS.map((a) => a.login)).size).toBe(ACCOUNTS.length);
    for (const b of seedData.BUILDINGS) expect(b.name).toContain('tổng hợp');
    expect(seedData.PROJECT.name).toContain('tổng hợp');
  });

  it('has staff of one building only, in both buildings', () => {
    const scoped = ACCOUNTS.filter((a) => a.building);
    expect(new Set(scoped.map((a) => a.building))).toEqual(new Set(['A', 'B']));
  });

  it('hashes with the same argon2id parameters as the auth module', async () => {
    expect(seedTool.ARGON2_OPTIONS).toEqual(ARGON2_OPTIONS);
    const password = seedTool.newPassword();
    const hash: string = await seedTool.hashPassword(password);
    expect(needsRehash(hash)).toBe(false);
    expect(await verifyPassword(hash, password)).toBe(true);
    expect(seedTool.newPassword()).not.toBe(password);
  });
});

describe.skipIf(!hasDb)('seeded database', () => {
  let pool: Pool;
  beforeAll(() => {
    pool = new Pool({ connectionString: ownerUrl });
  });
  afterAll(() => pool.end());

  it('has the seeded accounts with the right scope (needs npm run db:reset first)', async () => {
    const { rows } = await pool.query<{
      login_id: string;
      role_code: string;
      scope: string;
      code: string | null;
    }>(
      `SELECT u.login_id, ra.role_code, ra.scope, b.code
         FROM user_account u
         JOIN role_assignment ra ON ra.user_id = u.id
         LEFT JOIN building b ON b.id = ra.building_id
        WHERE u.login_id LIKE '%@example.test'
        ORDER BY u.id`,
    );
    expect(rows.map((r) => [r.login_id, r.role_code, r.scope, r.code])).toEqual(
      ACCOUNTS.map((a) => [
        a.login,
        a.role,
        a.building ? 'building' : 'global',
        a.building ?? null,
      ]),
    );
    const buildings = await pool.query(
      `SELECT b.code FROM building b JOIN project p ON p.id = b.project_id
        WHERE p.name = $1 ORDER BY b.code`,
      [seedData.PROJECT.name],
    );
    expect(buildings.rows.map((r) => r.code)).toEqual(['A', 'B']);
  });
});
