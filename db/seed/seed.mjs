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
import { APPROVED_VALUES, EFFECTIVE_FROM, TECHNICAL_VALUES, WATER_TIERS } from './cfg-data.mjs';
import { AMENITIES, DEMO_BUILDING, KB_DOCUMENTS } from './demo-data.mjs';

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
// config_key and fee_type are filled by the CFG migration (catalogue), like role.
const REFERENCE_TABLES = ['role', 'pgmigrations', 'config_key', 'fee_type'];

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

/**
 * Amenities and approved FAQ documents of demo-data.mjs (QA-30, QA-31). Documents take the same shape as
 * in the application: written by Hành chính/CSKH, approved by the BQL head (maker != checker).
 */
async function seedDemo(client, { projectId, buildingId, sysadminId, authorId, approverId }) {
  for (const { name, rule } of AMENITIES) {
    const { rows } = await client.query(
      'INSERT INTO amenity (project_id, building_id, name, created_at) VALUES ($1, $2, $3, $4) RETURNING id',
      [projectId, buildingId, name, SEED_TIME],
    );
    await client.query(
      `INSERT INTO amenity_rule (amenity_id, effective_from, mode, open_time, close_time, slot_minutes, capacity,
                                 quota_count, quota_period, requires_approval, cancel_before_minutes, rules_text,
                                 created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        rows[0].id,
        SEED_DATE,
        rule.mode,
        rule.openTime,
        rule.closeTime,
        rule.slotMinutes,
        rule.capacity,
        rule.quotaCount,
        rule.quotaPeriod,
        rule.requiresApproval,
        rule.cancelBeforeMinutes,
        rule.rulesText,
        sysadminId,
        SEED_TIME,
      ],
    );
  }
  for (const doc of KB_DOCUMENTS) {
    const document = await client.query(
      `INSERT INTO kb_document (code, title, owner_user_id, scope_building_id, created_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [doc.code, doc.title, authorId, buildingId, SEED_TIME],
    );
    const version = await client.query(
      `INSERT INTO kb_document_version (document_id, version_no, body, effective_from, created_by)
       VALUES ($1, 1, $2, $3, $4) RETURNING id`,
      [document.rows[0].id, doc.body, SEED_DATE, authorId],
    );
    // A new request is always pending (trigger sa_approval_request_guard); decide it in a second step.
    const request = await client.query(
      `INSERT INTO approval_request (subject_type, subject_id, building_id, step, step_role, requested_by,
                                     created_at)
       VALUES ('kb_document_version', $1, $2, 1, 'BQL_HEAD', $3, $4) RETURNING id`,
      [version.rows[0].id, buildingId, authorId, SEED_TIME],
    );
    await client.query(
      `UPDATE approval_request SET status = 'approved', decided_by = $2, decided_at = $3 WHERE id = $1`,
      [request.rows[0].id, approverId, SEED_TIME],
    );
    await client.query(
      `UPDATE kb_document_version SET status = 'approved', approved_by = $2, approved_at = $3 WHERE id = $1`,
      [version.rows[0].id, approverId, SEED_TIME],
    );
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
    // Gate catalogue (S14-1, AF-026; G2 added in S14-2 so a resident has a gate to choose, D-130): a main gate and a
    // basement gate per building; guards and residents refer to them, no device is driven.
    for (const b of BUILDINGS) {
      for (const [code, label] of [
        ['G1', 'Cổng chính'],
        ['G2', 'Cổng hầm xe'],
      ]) {
        await client.query('INSERT INTO gate (building_id, code, name) VALUES ($1, $2, $3)', [
          buildingId[b.code],
          code,
          `${label} tòa ${b.code} (tổng hợp)`,
        ]);
      }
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
    // Water meters (S05, FR-MTR-05): one per unit and one master per building. Synthetic serials (D-022).
    await client.query(
      `INSERT INTO meter (building_id, unit_id, kind, serial_no)
       SELECT building_id, unit_id, kind::meter_kind, serial FROM unnest($1::bigint[], $2::bigint[], $3::varchar[], $4::varchar[])
       WITH ORDINALITY AS m(building_id, unit_id, kind, serial, n) ORDER BY n`,
      [
        [...BUILDINGS.map((b) => buildingId[b.code]), ...all.map((u) => buildingId[u.building])],
        [...BUILDINGS.map(() => null), ...all.map((u) => unitId[u.code])],
        [...BUILDINGS.map(() => 'master'), ...all.map(() => 'unit')],
        [...BUILDINGS.map((b) => `WM-${b.code}-MASTER`), ...all.map((u) => `WM-${u.code}`)],
      ],
    );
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
        `INSERT INTO user_account (person_id, login_id, password_hash, password_changed_at, created_by, created_at,
                                   must_change_password)
         VALUES ($1, $2, $3, $4, $5, $4, $6) RETURNING id`,
        [
          personIds[i],
          account.login,
          await hashPassword(password),
          SEED_TIME,
          sysadminId ?? null,
          account.mustChangePassword === true,
        ],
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
    // Configuration baseline: approved requests (accountant proposes, BQL head approves) + technical keys.
    const accountantId = userIdByLogin[ACCOUNTS.find((a) => a.role === 'ACCOUNTANT').login];
    const approve = async (changeRequestId) => {
      const { rows } = await client.query(
        `INSERT INTO approval_request (subject_type, subject_id, step, step_role, requested_by, created_at)
         VALUES ('config_change_request', $1, 1, 'BQL_HEAD', $2, $3) RETURNING id`,
        [changeRequestId, accountantId, SEED_TIME],
      );
      await client.query(
        `UPDATE approval_request SET status = 'approved', decided_by = $2, decided_at = $3 WHERE id = $1`,
        [rows[0].id, bqlId, SEED_TIME],
      );
      await client.query(`UPDATE config_change_request SET status = 'approved' WHERE id = $1`, [
        changeRequestId,
      ]);
    };
    const newRequest = async (key, text, type, basis) => {
      const { rows } = await client.query(
        `INSERT INTO config_change_request (param_key, value_text, value_type, effective_from, basis_type,
                                            requested_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [key, text, type, EFFECTIVE_FROM, basis, accountantId, SEED_TIME],
      );
      return rows[0].id;
    };
    for (const v of APPROVED_VALUES) {
      const id = await newRequest(v.key, v.text, v.type, v.basis);
      await approve(id);
      await client.query(
        `INSERT INTO config_value (param_key, value_text, value_type, effective_from, change_request_id,
                                   created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [v.key, v.text, v.type, EFFECTIVE_FROM, id, bqlId, SEED_TIME],
      );
    }
    for (const v of TECHNICAL_VALUES) {
      await client.query(
        `INSERT INTO config_value (param_key, value_text, value_type, effective_from, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [v.key, v.text, v.type, EFFECTIVE_FROM, sysadminId, SEED_TIME],
      );
    }
    const tierRequest = await newRequest('fee.water.tiers', null, 'water_tier', 'tariff_decision');
    for (const t of WATER_TIERS) {
      await client.query(
        `INSERT INTO water_tier_draft (change_request_id, tier_no, from_m3, to_m3, price_vnd_per_m3)
         VALUES ($1, $2, $3, $4, $5)`,
        [tierRequest, t.tier, t.from, t.to, t.price],
      );
    }
    await approve(tierRequest);
    for (const t of WATER_TIERS) {
      await client.query(
        `INSERT INTO water_tier (effective_from, tier_no, from_m3, to_m3, price_vnd_per_m3, change_request_id,
                                 created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [EFFECTIVE_FROM, t.tier, t.from, t.to, t.price, tierRequest, bqlId],
      );
    }
    await seedDemo(client, {
      projectId: project.rows[0].id,
      buildingId: buildingId[DEMO_BUILDING],
      sysadminId,
      authorId: userIdByLogin[ACCOUNTS.find((a) => a.role === 'ADMIN_CSKH').login],
      approverId: bqlId,
    });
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
    `Đã seed dữ liệu tổng hợp: 1 dự án, ${BUILDINGS.length} tòa, ${units().length} căn, ${PEOPLE.length} cá nhân, ${RESIDENCIES.length} quan hệ cư trú, ${accounts.length} tài khoản, ${AMENITIES.length} tiện ích, ${KB_DOCUMENTS.length} tài liệu hỏi đáp (tòa ${DEMO_BUILDING}).`,
  );
  if (quiet()) return;
  console.log('Tài khoản dev (mật khẩu ngẫu nhiên, chỉ hiện một lần):');
  console.table(
    accounts.map(({ login, role, scope, password }) => ({ login, role, scope, password })),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) printCredentials(await seed());
