// One-time synthetic seed of an online environment (DEP-03, D-022, D-116). Run by hand on the VPS
// through ops/deploy/seed-online.sh, after `prepare` and before the first deploy:
//   node db/seed/online.mjs --confirm-synthetic-data=<host of APP_ORIGINS>
// Passwords come from SEED_PASSWORD_* variables; none is generated, printed or written anywhere.
// Refuses a database that already holds data. The dev/CI seed (seed.mjs, guard.mjs) is untouched.
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ACCOUNTS } from './data.mjs';
import { assertEmpty, hashPassword, insertSeedData, seedLiveDemo } from './insert.mjs';
import { checkOnlineSeed, passwordVariable } from './online-guard.mjs';

// H5 (07/12/2026): two more synthetic residents, online only so the dev/CI seed (and the e2e that count
// people and flats) stay unchanged. Optional: an account is created only when its SEED_PASSWORD_* variable
// is set on the VPS; the repo holds no password.
export const EXTRA_RESIDENTS = [
  {
    login: 'cudan.a0703.demo@example.test',
    unit: 'A-0703',
    name: 'Hoàng Văn Demo-A0703',
    phone: '0900000021',
  },
  {
    login: 'cudan.b0201.demo@example.test',
    unit: 'B-0201',
    name: 'Võ Thị Demo-B0201',
    phone: '0900000022',
  },
];

async function seedExtraResidents(client, extras, passwords) {
  const at = new Date();
  const { rows: admin } = await client.query(
    "SELECT u.id FROM user_account u JOIN role_assignment r ON r.user_id = u.id WHERE r.role_code = 'SYSADMIN' LIMIT 1",
  );
  const { rows: bql } = await client.query(
    "SELECT u.id FROM user_account u JOIN role_assignment r ON r.user_id = u.id WHERE r.role_code = 'BQL_HEAD' LIMIT 1",
  );
  for (const x of extras) {
    const { rows: unit } = await client.query('SELECT id, building_id FROM unit WHERE code = $1', [
      x.unit,
    ]);
    if (!unit.length) throw new Error(`không có căn ${x.unit}`);
    const person = await client.query(
      'INSERT INTO person (full_name, phone, email, created_at) VALUES ($1, $2, $3, $4) RETURNING id',
      [x.name, x.phone, `nguoi.${x.unit.toLowerCase().replace('-', '')}@example.test`, at],
    );
    const user = await client.query(
      `INSERT INTO user_account (person_id, login_id, password_hash, password_changed_at, created_by, created_at)
       VALUES ($1, $2, $3, $4::timestamptz, $5, $4::timestamptz) RETURNING id`,
      [person.rows[0].id, x.login, await hashPassword(passwords.get(x.login)), at, admin[0].id],
    );
    await client.query(
      `INSERT INTO role_assignment (user_id, role_code, scope, building_id, unit_id, valid_from, granted_by, created_at)
       VALUES ($1, 'RESIDENT', 'unit', $2, $3, $4::timestamptz::date, $5, $4::timestamptz)`,
      [user.rows[0].id, unit[0].building_id, unit[0].id, at, admin[0].id],
    );
    await client.query(
      `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, valid_to,
                              approved_by, approved_at, created_by, created_at)
       VALUES ($1, $2, $3, 'owner', 'active', $4::timestamptz::date, NULL, $5, $4::timestamptz, $6, $4::timestamptz)`,
      [person.rows[0].id, unit[0].id, unit[0].building_id, at, bql[0].id, admin[0].id],
    );
  }
}

/** Seeds the database named by env and returns [{ login, role, scope }], without passwords. */
export async function seedOnline(argv, env) {
  const { databaseUrl, passwords } = checkOnlineSeed(argv, env, ACCOUNTS); // before any connection
  const extras = EXTRA_RESIDENTS.filter((x) => env[passwordVariable(x.login)]);
  const extraPasswords = extras.length ? checkOnlineSeed(argv, env, extras).passwords : new Map();
  for (const pw of extraPasswords.values())
    if ([...passwords.values()].includes(pw)) throw new Error('mật khẩu trùng tài khoản khác');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    // Two runs at once: the second waits here and then finds the data of the first.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('sa_online_seed'))");
    await assertEmpty(
      client,
      'seed online chỉ chạy một lần, trên cơ sở dữ liệu mới (trước lần deploy đầu tiên).',
    );
    const accounts = await insertSeedData(client, (login) => passwords.get(login));
    await seedExtraResidents(client, extras, extraPasswords);
    await seedLiveDemo(client); // PAY-01 Live demo debt (D-166), online only
    await client.query('COMMIT');
    return [
      ...accounts.map(({ login, role, scope }) => ({ login, role, scope })),
      ...extras.map((x) => ({ login: x.login, role: 'RESIDENT', scope: `căn ${x.unit}` })),
    ];
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const accounts = await seedOnline(process.argv.slice(2), process.env);
    console.log(`Đã seed dữ liệu tổng hợp: ${accounts.length} tài khoản. Mật khẩu không được in.`);
    console.table(accounts);
  } catch (err) {
    // The message only: an error object may carry query details.
    console.error(`Seed online không chạy, cơ sở dữ liệu không đổi: ${err.message}`);
    process.exitCode = 1;
  }
}
