// General knowledge pack, ADD-ONLY (D-184): ~11 project-wide approved documents (scope_building_id NULL) that the
// resident assistant can read. Synthetic text only (D-022).
//   local : node db/seed/kb-general.mjs                                  (dev/CI database only)
//   online: ops/deploy/seed-online.sh <env> --confirm-synthetic-data=<host> kb-general   (by hand, README §7.2)
// Idempotent: a document whose code already exists is skipped; an advisory lock serialises two runs. Each document
// gets maker (ADMIN_CSKH) != approver (BQL_HEAD), like the base seed. Nothing is edited or deleted.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ACCOUNTS } from './data.mjs';
import { checkConfirmation, checkDatabaseUrl } from './online-guard.mjs';
import * as D from './kb-general-data.mjs';

/** Adds the missing documents inside the caller's transaction. Returns { added, skipped }. */
export async function insertKbGeneral(client) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [D.LOCK_KEY]);
  const login = (role) => {
    const a = ACCOUNTS.find((x) => x.role === role);
    if (!a) throw new Error(`Thiếu tài khoản ${role} trong data.mjs`);
    return a.login;
  };
  const users = (
    await client.query('SELECT id, login_id FROM user_account WHERE login_id = ANY($1)', [
      [login('ADMIN_CSKH'), login('BQL_HEAD')],
    ])
  ).rows;
  const idOf = (l) => {
    const u = users.find((x) => x.login_id === l);
    if (!u) throw new Error(`Thiếu tài khoản ${l}: cần seed nền trước.`);
    return u.id;
  };
  const authorId = idOf(login('ADMIN_CSKH'));
  const approverId = idOf(login('BQL_HEAD'));
  let added = 0;
  let skipped = 0;
  for (const doc of D.KB_GENERAL_DOCS) {
    const exists = await client.query('SELECT 1 FROM kb_document WHERE code = $1', [doc.code]);
    if (exists.rowCount > 0) {
      skipped++;
      continue;
    }
    const document = await client.query(
      `INSERT INTO kb_document (code, title, owner_user_id, scope_building_id, created_at)
       VALUES ($1, $2, $3, NULL, $4) RETURNING id`,
      [doc.code, doc.title, authorId, D.CREATED_AT],
    );
    const version = await client.query(
      `INSERT INTO kb_document_version (document_id, version_no, body, effective_from, created_by)
       VALUES ($1, 1, $2, $3, $4) RETURNING id`,
      [document.rows[0].id, doc.body, D.EFFECTIVE_FROM, authorId],
    );
    // A new request is always pending (trigger sa_approval_request_guard); decide it in a second step.
    const request = await client.query(
      `INSERT INTO approval_request (subject_type, subject_id, building_id, step, step_role, requested_by,
                                     created_at)
       VALUES ('kb_document_version', $1, NULL, 1, 'BQL_HEAD', $2, $3) RETURNING id`,
      [version.rows[0].id, authorId, D.CREATED_AT],
    );
    await client.query(
      `UPDATE approval_request SET status = 'approved', decided_by = $2, decided_at = $3 WHERE id = $1`,
      [request.rows[0].id, approverId, D.CREATED_AT],
    );
    await client.query(
      `UPDATE kb_document_version SET status = 'approved', approved_by = $2, approved_at = $3 WHERE id = $1`,
      [version.rows[0].id, approverId, D.CREATED_AT],
    );
    added++;
  }
  return { added, skipped };
}

/** Entry used by the CLI: checks, connection, one transaction. */
export async function seedKbGeneral(argv, env) {
  const online = Boolean(env.APP_ORIGINS);
  let databaseUrl;
  if (online) {
    checkConfirmation(argv, env);
    databaseUrl = checkDatabaseUrl(env);
  } else {
    const envFile = new URL('../../.env', import.meta.url);
    if (existsSync(envFile)) process.loadEnvFile(envFile);
    databaseUrl = process.env.OWNER_DATABASE_URL;
    if (!databaseUrl) throw new Error('thiếu OWNER_DATABASE_URL (npm run env:init)');
    const { assertDevOrCi } = await import('./guard.mjs');
    assertDevOrCi([new URL(databaseUrl)], 'seed:kb-general');
  }
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    const result = await insertKbGeneral(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const r = await seedKbGeneral(process.argv.slice(2), process.env);
    console.log(`Gói tri thức chung (tổng hợp, D-022): thêm ${r.added}, đã có ${r.skipped}.`);
  } catch (err) {
    console.error(`Seed kb-general không chạy, cơ sở dữ liệu không đổi: ${err.message}`);
    process.exitCode = 1;
  }
}
