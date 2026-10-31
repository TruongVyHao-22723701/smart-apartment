import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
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
  unit?: string;
}
const ACCOUNTS: Account[] = seedData.ACCOUNTS;

describe('seed guards', () => {
  const run = (script: string, env: Record<string, string>) =>
    spawnSync(process.execPath, [join(__dirname, '../../../../db', script)], {
      env: { ...process.env, ...env },
      encoding: 'utf8',
    });

  it('refuses seed and reset when NODE_ENV=production, before any connection', () => {
    for (const script of ['seed/seed.mjs', 'tools/reset.mjs']) {
      // Unreachable URLs: if the guard ever broke, the script fails to connect instead of dropping
      // the test database (opus L11-09).
      const dead = 'postgres://u:p@127.0.0.1:1/x';
      const out = run(script, {
        NODE_ENV: 'production',
        ADMIN_DATABASE_URL: dead,
        OWNER_DATABASE_URL: dead,
        DATABASE_URL: dead,
      });
      expect(out.status).not.toBe(0);
      expect(out.stderr).toContain('NODE_ENV=production');
    }
  });

  it('refuses a non-local host before connecting, even when SEED_QUIET is set', () => {
    const out = run('seed/seed.mjs', {
      CI: '',
      SEED_QUIET: '1',
      OWNER_DATABASE_URL: 'postgres://u:p@prod.example.test:5432/x',
    });
    expect(out.status).not.toBe(0);
    expect(out.stderr).toContain('not prod.example.test');
  });
});

describe('seed definition', () => {
  it('has an account for every role (RESIDENT with a placeholder unit)', () => {
    expect(new Set(ACCOUNTS.map((a) => a.role))).toEqual(new Set(ROLE_CODES));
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
        WHERE u.login_id = ANY($1)
        ORDER BY u.id`,
      [ACCOUNTS.map((a) => a.login)],
    );
    expect(rows.map((r) => [r.login_id, r.role_code, r.scope, r.code])).toEqual(
      ACCOUNTS.map((a) => [
        a.login,
        a.role,
        a.unit ? 'unit' : a.building ? 'building' : 'global',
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
