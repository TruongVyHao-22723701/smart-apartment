// One-time synthetic seed of an online environment (DEP-03, D-022, D-116). Run by hand on the VPS
// through ops/deploy/seed-online.sh, after `prepare` and before the first deploy:
//   node db/seed/online.mjs --confirm-synthetic-data=<host of APP_ORIGINS>
// Passwords come from SEED_PASSWORD_* variables; none is generated, printed or written anywhere.
// Refuses a database that already holds data. The dev/CI seed (seed.mjs, guard.mjs) is untouched.
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ACCOUNTS } from './data.mjs';
import { assertEmpty, insertSeedData, seedLiveDemo } from './insert.mjs';
import { checkOnlineSeed } from './online-guard.mjs';

/** Seeds the database named by env and returns [{ login, role, scope }], without passwords. */
export async function seedOnline(argv, env) {
  const { databaseUrl, passwords } = checkOnlineSeed(argv, env, ACCOUNTS); // before any connection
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
    await seedLiveDemo(client); // PAY-01 Live demo debt (D-166), online only
    await client.query('COMMIT');
    return accounts.map(({ login, role, scope }) => ({ login, role, scope }));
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
