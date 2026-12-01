// npm run seed — base seed on a freshly migrated database (T08-L0A-11). Run by db:reset right after
// migrate. It refuses a database that already holds data: tests write append-only rows (audit_log)
// that cannot be removed, so seeding on top would break determinism (queue-l0a §3.5).
// Dev/CI only; an online environment uses online.mjs (DEP-03).
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ownerUrl } from '../tools/db-env.mjs';
import { ACCOUNTS, BUILDINGS, PEOPLE, RESIDENCIES, units } from './data.mjs';
import { AMENITIES, DEMO_BUILDING, KB_DOCUMENTS } from './demo-data.mjs';
import { assertDevOrCi, quiet } from './guard.mjs';
import { assertEmpty, insertSeedData } from './insert.mjs';

export { ARGON2_OPTIONS, hashPassword } from './insert.mjs';

export const newPassword = () => randomBytes(12).toString('base64url');

/** Inserts the base data and returns [{ login, role, scope, password }] (passwords in clear, once). */
export async function seed() {
  assertDevOrCi([new URL(ownerUrl())], 'seed'); // before any connection
  const client = new pg.Client({ connectionString: ownerUrl() });
  await client.connect();
  try {
    await assertEmpty(client, 'chạy npm run db:reset thay vì seed chồng lên DB cũ.');
    await client.query('BEGIN');
    const result = await insertSeedData(client, () => newPassword());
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
