import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLE_CODES } from '../../src/auth/policy/roles';
import { ARGON2_OPTIONS, needsRehash, verifyPassword } from '../../src/auth/password';
import type { KbVersionDto } from '../../src/modules/ai/kb/kb.dto';
import { extract } from '../../src/modules/ai/kb/retrieval';
import { ownerUrl, hasDb } from '../db/db-urls';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as seedData from '../../../../db/seed/data.mjs';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as seedTool from '../../../../db/seed/seed.mjs';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as demoData from '../../../../db/seed/demo-data.mjs';

// T08-L0A-11: base seed (DS-1, partial). Data checks read the rows db:reset seeded; other tests add
// their own `Test.*` rows beside them, so every query here targets the seed's example.test logins.
interface Account {
  login: string;
  role: string;
  building?: string;
  unit?: string;
  mustChangePassword?: boolean;
}
const ACCOUNTS: Account[] = seedData.ACCOUNTS;
const KB_DOCUMENTS: { code: string; title: string; body: string; questions: string[] }[] =
  demoData.KB_DOCUMENTS;
const AMENITIES: { name: string; rule: { mode: string } }[] = demoData.AMENITIES;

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
  it('has an account for every role (RESIDENT on a real unit since S01-1)', () => {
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

describe('demo content (QA-30, QA-31)', () => {
  const corpus: KbVersionDto[] = KB_DOCUMENTS.map((d, i) => ({
    document_id: String(i + 1),
    version_id: String(i + 1),
    code: d.code,
    title: d.title,
    owner_user_id: '1',
    scope_building_id: '1',
    version_no: 1,
    body: d.body,
    status: 'approved',
    effective_from: seedData.SEED_DATE,
    effective_to: null,
    approved_by: '2',
  }));

  it('answers every listed question from its own document', () => {
    for (const d of KB_DOCUMENTS) {
      for (const question of d.questions) {
        const out = extract({ question, candidates: corpus });
        expect([question, out.status, out.citations[0]?.code]).toEqual([
          question,
          'answered',
          d.code,
        ]);
      }
    }
  });

  it('labels every amenity and document as synthetic', () => {
    for (const name of [...AMENITIES.map((a) => a.name), ...KB_DOCUMENTS.map((d) => d.title)]) {
      expect(name).toContain('tổng hợp');
    }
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
    // CR-004: only the e2e account carries the forced-change flag; the others stay unflagged (Q6).
    const flagged = await pool.query<{ login_id: string }>(
      'SELECT login_id FROM user_account WHERE must_change_password AND login_id = ANY($1) ORDER BY login_id',
      [ACCOUNTS.map((a) => a.login)],
    );
    expect(flagged.rows.map((r) => r.login_id)).toEqual(
      ACCOUNTS.filter((a: Account) => a.mustChangePassword).map((a: Account) => a.login),
    );
    expect(flagged.rows).toHaveLength(1);
    const buildings = await pool.query(
      `SELECT b.code FROM building b JOIN project p ON p.id = b.project_id
        WHERE p.name = $1 ORDER BY b.code`,
      [seedData.PROJECT.name],
    );
    expect(buildings.rows.map((r) => r.code)).toEqual(['A', 'B']);
  });

  it('has the DS-1 units, the resident on a real unit and one unit without area (S01-1)', async () => {
    const expected: { code: string; areaM2x100: number | null }[] = seedData.units();
    const { rows } = await pool.query<{ code: string; area_m2_x100: number | null }>(
      `SELECT u.code, u.area_m2_x100 FROM unit u
         JOIN building b ON b.id = u.building_id JOIN project p ON p.id = b.project_id
        WHERE p.name = $1 ORDER BY u.id`,
      [seedData.PROJECT.name],
    );
    expect(rows.map((r) => [r.code, r.area_m2_x100])).toEqual(
      expected.map((u) => [u.code, u.areaM2x100]),
    );
    expect(rows.length).toBe(
      seedData.BUILDINGS.length * seedData.FLOORS * seedData.UNITS_PER_FLOOR,
    );
    expect(rows.filter((r) => r.area_m2_x100 === null).map((r) => r.code)).toEqual([
      seedData.UNIT_WITHOUT_AREA,
    ]);
    const home = await pool.query(
      `SELECT un.code FROM user_account u
         JOIN role_assignment ra ON ra.user_id = u.id JOIN unit un ON un.id = ra.unit_id
        WHERE u.login_id = 'cudan.demo@example.test'`,
    );
    expect(home.rows).toEqual([{ code: seedData.RESIDENT_UNIT }]);
  });

  it('has a person per account and active relations, incl. an owner with a tenant and a person with two flats (S01-2)', async () => {
    const people = await pool.query(
      `SELECT p.full_name, p.phone, p.email FROM person p WHERE p.email LIKE 'nguoi.demo%@example.test' ORDER BY p.id`,
    );
    expect(people.rows).toHaveLength(seedData.PEOPLE.length);
    for (const r of people.rows) expect(r.full_name).toContain('Demo-');
    const accounts = await pool.query(
      `SELECT u.login_id, p.email FROM user_account u JOIN person p ON p.id = u.person_id
        WHERE u.login_id = ANY($1) ORDER BY u.id`,
      [ACCOUNTS.map((a) => a.login)],
    );
    expect(accounts.rows.map((r) => r.email)).toEqual(
      seedData.PEOPLE.slice(0, ACCOUNTS.length).map((p: { email: string }) => p.email),
    );
    const rel = await pool.query(
      `SELECT p.email, un.code, r.type, r.status, to_char(r.valid_from, 'YYYY-MM-DD') AS valid_from, r.valid_to,
              r.approved_by <> r.created_by AS checked
         FROM residency r JOIN person p ON p.id = r.person_id JOIN unit un ON un.id = r.unit_id
        WHERE p.email LIKE 'nguoi.demo%@example.test' ORDER BY r.id`,
    );
    expect(rel.rows.map((r) => [r.email, r.code, r.type, r.valid_from, r.valid_to])).toEqual(
      seedData.RESIDENCIES.map(
        (r: {
          person: number;
          unit: string;
          type: string;
          validFrom: string;
          validTo: string | null;
        }) => [seedData.PEOPLE[r.person - 1].email, r.unit, r.type, r.validFrom, r.validTo],
      ),
    );
    expect(rel.rows.every((r) => r.status === 'active' && r.checked)).toBe(true);
    const resident = rel.rows.filter((r) => r.code === seedData.RESIDENT_UNIT);
    expect(resident).toHaveLength(1); // the demo resident, owner of A-0101
  });

  it('has demo amenities with a rule and approved FAQ documents in one building', async () => {
    const amenities = await pool.query(
      `SELECT a.name, r.mode::text AS mode, b.code
         FROM amenity a
         JOIN amenity_rule r ON r.amenity_id = a.id
         JOIN building b ON b.id = a.building_id
        WHERE a.name = ANY($1)
          AND a.project_id IN (SELECT id FROM project WHERE name = $2)
        ORDER BY a.id`,
      [AMENITIES.map((a) => a.name), seedData.PROJECT.name],
    );
    expect(amenities.rows).toEqual(
      AMENITIES.map((a) => ({ name: a.name, mode: a.rule.mode, code: demoData.DEMO_BUILDING })),
    );
    const documents = await pool.query(
      `SELECT d.code, v.status::text AS status, v.approved_by <> v.created_by AS checked
         FROM kb_document d JOIN kb_document_version v ON v.document_id = d.id
        WHERE d.code = ANY($1) ORDER BY d.id`,
      [KB_DOCUMENTS.map((d) => d.code)],
    );
    expect(documents.rows).toEqual(
      KB_DOCUMENTS.map((d) => ({ code: d.code, status: 'approved', checked: true })),
    );
  });
});
