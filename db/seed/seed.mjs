// npm run seed — base seed on a freshly migrated database (T08-L0A-11). Run by db:reset right after
// migrate. It refuses a database that already holds data: tests write append-only rows (audit_log)
// that cannot be removed, so seeding on top would break determinism (queue-l0a §3.5).
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as argon2 from 'argon2';
import pg from 'pg';
import { ownerUrl } from '../tools/db-env.mjs';
import { assertDevOrCi, quiet } from './guard.mjs';
import {
  ACCOUNTS,
  BUILDINGS,
  PEOPLE,
  PROJECT,
  RESIDENCIES,
  SEED_DATE,
  SEED_TIME,
  units,
} from './data.mjs';

// Same parameters as apps/api/src/auth/password.ts (ARGON2_OPTIONS); a test checks they agree.
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};
export const hashPassword = (password) => argon2.hash(password.normalize('NFC'), ARGON2_OPTIONS);

export const newPassword = () => randomBytes(12).toString('base64url');

/** Reference data loaded by migrations; every other public table must be empty before seeding. */
const REFERENCE_TABLES = ['role', 'pgmigrations'];

/** Throws if any public table (except reference data) already has rows. */
async function assertEmpty(client) {
  const { rows: tables } = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  for (const { tablename } of tables) {
    if (REFERENCE_TABLES.includes(tablename)) continue;
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM ${client.escapeIdentifier(tablename)}`,
    );
    if (rows[0].n > 0) {
      throw new Error(
        `Bảng ${tablename} đã có dữ liệu: chạy npm run db:reset thay vì seed chồng lên DB cũ.`,
      );
    }
  }
}

/** Inserts the base data and returns [{ login, role, scope, password }] (passwords in clear, once). */
export async function seed() {
  assertDevOrCi([new URL(ownerUrl())], 'seed'); // before any connection
  const client = new pg.Client({ connectionString: ownerUrl() });
  await client.connect();
  try {
    await assertEmpty(client);
    await client.query('BEGIN');
    const project = await client.query(
      'INSERT INTO project (name, created_at) VALUES ($1, $2) RETURNING id',
      [PROJECT.name, SEED_TIME],
    );
    const buildingId = {};
    for (const b of BUILDINGS) {
      const { rows } = await client.query(
        'INSERT INTO building (project_id, code, name) VALUES ($1, $2, $3) RETURNING id',
        [project.rows[0].id, b.code, b.name],
      );
      buildingId[b.code] = rows[0].id;
    }
    // DS-1 units in one statement, in a fixed order: two resets give the same ids.
    const all = units();
    const unitRows = await client.query(
      `INSERT INTO unit (building_id, floor, code, area_m2_x100, area_type, occupancy_status)
       SELECT building_id, floor, code, area, area_type, status FROM unnest($1::bigint[], $2::smallint[], $3::varchar[], $4::int[], $5::varchar[], $6::varchar[])
       WITH ORDINALITY AS u(building_id, floor, code, area, area_type, status, n)
       ORDER BY n
       RETURNING id, code`,
      [
        all.map((u) => buildingId[u.building]),
        all.map((u) => u.floor),
        all.map((u) => u.code),
        all.map((u) => u.areaM2x100),
        all.map((u) => u.areaType),
        all.map((u) => u.occupancyStatus),
      ],
    );
    const unitId = Object.fromEntries(unitRows.rows.map((r) => [r.code, r.id]));
    const unitBuilding = Object.fromEntries(all.map((u) => [u.code, buildingId[u.building]]));
    // Synthetic people (D-022), one by one in a fixed order: two resets give the same ids.
    const personIds = [];
    for (const p of PEOPLE) {
      const { rows } = await client.query(
        'INSERT INTO person (full_name, phone, email, created_at) VALUES ($1, $2, $3, $4) RETURNING id',
        [p.fullName, p.phone, p.email, SEED_TIME],
      );
      personIds.push(rows[0].id);
    }
    const result = [];
    let sysadminId;
    const userIdByLogin = {};
    for (const [i, account] of ACCOUNTS.entries()) {
      const password = newPassword();
      const { rows } = await client.query(
        `INSERT INTO user_account (person_id, login_id, password_hash, password_changed_at, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $4) RETURNING id`,
        [personIds[i], account.login, await hashPassword(password), SEED_TIME, sysadminId ?? null],
      );
      const userId = rows[0].id;
      userIdByLogin[account.login] = userId;
      sysadminId ??= userId; // the first account (system admin) grants every role, itself included
      await client.query(
        `INSERT INTO role_assignment (user_id, role_code, scope, building_id, unit_id, valid_from, granted_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          userId,
          account.role,
          account.unit ? 'unit' : account.building ? 'building' : 'global',
          account.building ? buildingId[account.building] : null,
          account.unit ? unitId[account.unit] : null,
          SEED_DATE,
          sysadminId,
          SEED_TIME,
        ],
      );
      result.push({
        login: account.login,
        role: account.role,
        scope: account.unit
          ? `căn ${account.unit}`
          : account.building
            ? `tòa ${account.building}`
            : 'toàn dự án',
        password,
      });
    }
    // Active relations: made by the system admin, approved by the BQL head (maker != checker).
    const bqlId = userIdByLogin[ACCOUNTS.find((a) => a.role === 'BQL_HEAD').login];
    for (const r of RESIDENCIES) {
      await client.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, valid_to,
                                approved_by, approved_at, created_by, created_at)
         VALUES ($1, $2, $3, $4, 'active', $5, $6, $7, $8, $9, $8)`,
        [
          personIds[r.person - 1],
          unitId[r.unit],
          unitBuilding[r.unit],
          r.type,
          r.validFrom,
          r.validTo,
          bqlId,
          SEED_TIME,
          sysadminId,
        ],
      );
    }
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

/** Prints the login → password table once; nothing is printed in CI and nothing is written to disk. */
export function printCredentials(accounts) {
  console.log(
    `Đã seed dữ liệu tổng hợp: 1 dự án, ${BUILDINGS.length} tòa, ${units().length} căn, ${PEOPLE.length} cá nhân, ${RESIDENCIES.length} quan hệ cư trú, ${accounts.length} tài khoản.`,
  );
  if (quiet()) return;
  console.log('Tài khoản dev (mật khẩu ngẫu nhiên, chỉ hiện một lần):');
  console.table(
    accounts.map(({ login, role, scope, password }) => ({ login, role, scope, password })),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) printCredentials(await seed());
