// Inserts the synthetic base data. No guard and no command line here: the callers decide where it may
// run. seed.mjs is the dev/CI entry (guard.mjs); online.mjs is the one-time online entry (DEP-03).
import * as argon2 from 'argon2';
import {
  ACCOUNTS,
  BUILDINGS,
  PEOPLE,
  PROJECT,
  RESIDENCIES,
  RESIDENT_UNIT,
  SEED_DATE,
  SEED_TIME,
  units,
} from './data.mjs';
import { APPROVED_VALUES, EFFECTIVE_FROM, TECHNICAL_VALUES, WATER_TIERS } from './cfg-data.mjs';
import { AMENITIES, DEMO_BUILDING, KB_DOCUMENTS, LIVE_DEMO } from './demo-data.mjs';

// Same parameters as apps/api/src/auth/password.ts (ARGON2_OPTIONS); a test checks they agree.
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};
export const hashPassword = (password) => argon2.hash(password.normalize('NFC'), ARGON2_OPTIONS);

/** Login of the payment gateway's system account (no password, disabled). */
export const PAYMENT_GATEWAY_LOGIN = 'system.payment_gateway';

/** Reference data loaded by migrations; every other public table must be empty before seeding. */
// config_key and fee_type are filled by the CFG migration (catalogue), like role.
// payment_gateway_setting is the single Live-switch row of the PAY-01 migration.
const REFERENCE_TABLES = [
  'role',
  'pgmigrations',
  'config_key',
  'fee_type',
  'payment_gateway_setting',
];

/** A table that should be empty already holds rows. */
export class DatabaseNotEmptyError extends Error {
  constructor(table, advice) {
    super(`Bảng ${table} đã có dữ liệu: ${advice}`);
    this.name = 'DatabaseNotEmptyError';
  }
}

/** Throws if any public table (except reference data) already has rows. */
export async function assertEmpty(client, advice) {
  const { rows: tables } = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  for (const { tablename } of tables) {
    if (REFERENCE_TABLES.includes(tablename)) continue;
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM ${client.escapeIdentifier(tablename)}`,
    );
    if (rows[0].n > 0) throw new DatabaseNotEmptyError(tablename, advice);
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

/**
 * Inserts the base data inside the caller's transaction. `passwordFor(login)` gives the password of each
 * account. Returns [{ login, role, scope, password }].
 */
export async function insertSeedData(client, passwordFor) {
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
    const password = passwordFor(account.login);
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
  // FR-EMG-04: the duty phone of each seeded building (a made-up number, D-116).
  for (const id of Object.values(buildingId)) {
    await client.query(
      `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by, created_at)
       VALUES ('emergency.contact_phone', $1, '1900 0000', 'text', $2, $3, $4)`,
      [id, EFFECTIVE_FROM, sysadminId, SEED_TIME],
    );
    // G10: office phone and hours shown on the resident contact screen (synthetic).
    for (const [key, text] of [
      ['contact.office_phone', '028 0000 0000'],
      ['contact.office_hours', 'Thứ Hai đến Thứ Sáu 08:00-17:00; ngoài giờ gọi số trực 24/24'],
    ]) {
      await client.query(
        `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by, created_at)
         VALUES ($1, $2, $3, 'text', $4, $5, $6)`,
        [key, id, text, EFFECTIVE_FROM, sysadminId, SEED_TIME],
      );
    }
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
  await seedPaymentGateway(client);
  return result;
}

/**
 * The account VietQR receipts are recorded as (PAY-01, FR-PAY-21, actor PAYMENT_GATEWAY): disabled, a hash no
 * password matches, no role. Made last so the demo accounts keep their ids.
 */
async function seedPaymentGateway(client) {
  const person = await client.query(
    'INSERT INTO person (full_name, created_at) VALUES ($1, $2) RETURNING id',
    ['Cổng thanh toán (hệ thống)', SEED_TIME],
  );
  const user = await client.query(
    `INSERT INTO user_account (person_id, login_id, password_hash, status, password_changed_at, created_at)
     VALUES ($1, $2, $3, 'disabled', $4, $4) RETURNING id`,
    [person.rows[0].id, PAYMENT_GATEWAY_LOGIN, '!system-account-no-login', SEED_TIME],
  );
  // updated_at too: the migration row carries now(), and the seed must be deterministic (T08-L0A-11).
  await client.query(
    'UPDATE payment_gateway_setting SET system_user_id = $1, updated_at = $2 WHERE id = 1',
    [user.rows[0].id, SEED_TIME],
  );
}

/**
 * The Live payment demo debt (LIVE_DEMO, online seed only; the dev/CI seed and the e2e specs do not see it): period
 * LIVE_DEMO.period, one issued notice on the demo resident's unit with one manual line, its receivable and charge.
 * Made by the accountant, reviewed and issued by the BQL head (maker != checker), at LIVE_DEMO.issuedAt (the day after the cutoff): deterministic.
 */
export async function seedLiveDemo(client) {
  const one = async (text, params) => (await client.query(text, params)).rows[0];
  const project = await one('SELECT id FROM project ORDER BY id LIMIT 1');
  const unit = await one('SELECT id, building_id FROM unit WHERE code = $1', [RESIDENT_UNIT]);
  const roleUser = async (role) =>
    (
      await one(
        `SELECT u.id FROM user_account u JOIN role_assignment r ON r.user_id = u.id
          WHERE r.role_code = $1 ORDER BY u.id LIMIT 1`,
        [role],
      )
    ).id;
  const accountant = await roleUser('ACCOUNTANT');
  const head = await roleUser('BQL_HEAD');
  const fee = await one("SELECT id FROM fee_type WHERE code = 'manual'");
  const period = await one(
    `INSERT INTO billing_period (project_id, code, cutoff_date, period_start) VALUES ($1, $2, $3, $4) RETURNING id`,
    [project.id, LIVE_DEMO.period, LIVE_DEMO.cutoff, LIVE_DEMO.periodStart],
  );
  const notice = await one(
    `INSERT INTO fee_notice (unit_id, building_id, period_id, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [unit.id, unit.building_id, period.id, accountant, LIVE_DEMO.issuedAt],
  );
  const line = await one(
    `INSERT INTO fee_notice_line (notice_id, fee_type_id, amount_vnd, basis, manual_reason, created_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [
      notice.id,
      fee.id,
      LIVE_DEMO.amountVnd,
      JSON.stringify({ seed: 'live_demo' }),
      LIVE_DEMO.reason,
      accountant,
    ],
  );
  await client.query(
    `UPDATE fee_notice SET status = 'issued', total_vnd = $2, due_date = $3, submitted_by = $4, submitted_at = $5,
            reviewed_by = $6, reviewed_at = $5, issued_by = $6, issued_at = $5
      WHERE id = $1`,
    [notice.id, LIVE_DEMO.amountVnd, LIVE_DEMO.due, accountant, LIVE_DEMO.issuedAt, head],
  );
  const receivable = await one(
    `INSERT INTO receivable (unit_id, building_id, period_id, fee_type_id, notice_line_id, amount_vnd, due_date,
                             created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [
      unit.id,
      unit.building_id,
      period.id,
      fee.id,
      line.id,
      LIVE_DEMO.amountVnd,
      LIVE_DEMO.due,
      LIVE_DEMO.issuedAt,
    ],
  );
  await client.query(
    `INSERT INTO ledger_entry (unit_id, building_id, account, receivable_id, entry_type, amount_vnd, period_id,
                               posted_by, posted_at)
     VALUES ($1, $2, 'receivable', $3, 'charge', $4, $5, $6, $7)`,
    [
      unit.id,
      unit.building_id,
      receivable.id,
      LIVE_DEMO.amountVnd,
      period.id,
      accountant,
      LIVE_DEMO.issuedAt,
    ],
  );
}
