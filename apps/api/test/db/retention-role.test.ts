import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasDb, ownerUrl, sqlState } from './db-urls';

// T08-L0B-5, FR-AUD-06: sa_retention may only set file_object.deleted_at. Without RETENTION_DATABASE_URL
// the block is skipped locally; CI sets it.
const retentionUrl = process.env.RETENTION_DATABASE_URL;
if (process.env.CI && !retentionUrl) throw new Error('RETENTION_DATABASE_URL must be set in CI');

const INSUFFICIENT_PRIVILEGE = '42501';
const FORBIDDEN_TABLES = [
  'audit_log',
  'ledger_entry',
  'payment_txn',
  'payment_assignment',
  'gate_scan_log',
];
const FORBIDDEN_CASES = FORBIDDEN_TABLES.flatMap((t) =>
  ['SELECT', 'UPDATE', 'DELETE'].map((op) => [op, t] as const),
);

describe.skipIf(!hasDb || !retentionUrl)('sa_retention least privilege (T08-L0B-5)', () => {
  let ret: Pool;
  let owner: Pool;
  beforeAll(() => {
    ret = new Pool({ connectionString: retentionUrl });
    owner = new Pool({ connectionString: ownerUrl });
  });
  afterAll(async () => {
    await Promise.all([ret.end(), owner.end()]);
  });

  it('connects as sa_retention', async () => {
    const { rows } = await ret.query('SELECT current_user AS u');
    expect(rows[0].u).toBe('sa_retention');
  });

  it('may read the retention columns and set deleted_at on file_object', async () => {
    await ret.query(
      'SELECT id, storage_key, purpose, retention_until, deleted_at FROM file_object',
    );
    await ret.query(
      'UPDATE file_object SET deleted_at = now() WHERE id = -1 AND retention_until < now()',
    );
  });

  it.each([
    ['DELETE', 'DELETE FROM file_object WHERE id = -1'],
    ['UPDATE of another column', `UPDATE file_object SET mime_type = 'x' WHERE id = -1`],
    ['UPDATE of retention_until', `UPDATE file_object SET retention_until = NULL WHERE id = -1`],
    ['SELECT of sha256', 'SELECT sha256 FROM file_object'],
    ['INSERT', `INSERT INTO file_object (storage_key) VALUES ('x')`],
    ['TRUNCATE', 'TRUNCATE file_object'],
  ])('file_object %s is refused', async (_op, sql) => {
    expect(await sqlState(() => ret.query(sql))).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it.each(FORBIDDEN_CASES)('%s on %s is refused', async (op, table) => {
    // gate_scan_log arrives with S14; a table that does not exist yet is picked up once it does.
    const { rows } = await owner.query('SELECT to_regclass($1) AS t', [table]);
    if (!rows[0].t) return;
    const col = await owner.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1 AND is_identity = 'NO' AND is_generated = 'NEVER'
        ORDER BY ordinal_position LIMIT 1`,
      [table],
    );
    const c = col.rows[0].column_name;
    const sql =
      op === 'SELECT'
        ? `SELECT 1 FROM ${table} LIMIT 1`
        : op === 'UPDATE'
          ? `UPDATE ${table} SET ${c} = ${c} WHERE false`
          : `DELETE FROM ${table} WHERE false`;
    expect(await sqlState(() => ret.query(sql))).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it('holds no table privilege outside file_object', async () => {
    const { rows } = await owner.query(
      `SELECT table_name FROM information_schema.role_table_grants
        WHERE grantee = 'sa_retention' AND table_schema = 'public'
       UNION
       SELECT table_name FROM information_schema.column_privileges
        WHERE grantee = 'sa_retention' AND table_schema = 'public'
       ORDER BY 1`,
    );
    expect(rows.map((r) => r.table_name)).toEqual(['file_object']);
  });
});
