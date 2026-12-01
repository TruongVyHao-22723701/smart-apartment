import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
// @ts-expect-error plain .mjs tool without type declarations
import { applyRoles } from '../../../../db/roles/apply-roles.mjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertPerson } from '../fixtures/person';
import { appUrl, hasDb, ownerUrl, sqlState } from './db-urls';

// T08-L0B-5, FR-AUD-06: sa_retention may only mark expired file_object rows (set deleted_at) and delete
// old gate_scan_log rows (age limit: trigger, tested in test/retention). Without
// RETENTION_DATABASE_URL the block is skipped locally; CI sets it.
const retentionUrl = process.env.RETENTION_DATABASE_URL;
const adminUrl = process.env.ADMIN_DATABASE_URL;
if (process.env.CI && !retentionUrl) throw new Error('RETENTION_DATABASE_URL must be set in CI');

const INSUFFICIENT_PRIVILEGE = '42501';
const ROLE = 'sa_retention';
const TODAY_VN = `(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
const FORBIDDEN_TABLES = ['audit_log', 'ledger_entry', 'payment_txn', 'payment_assignment'];
const FORBIDDEN_CASES = FORBIDDEN_TABLES.flatMap((t) =>
  ['SELECT', 'UPDATE', 'DELETE'].map((op) => [op, t] as const),
);

describe.skipIf(!hasDb || !retentionUrl)('sa_retention least privilege (T08-L0B-5)', () => {
  let ret: Pool;
  let owner: Pool;
  let app: Pool;
  let uploader: string;
  beforeAll(async () => {
    ret = new Pool({ connectionString: retentionUrl });
    owner = new Pool({ connectionString: ownerUrl });
    app = new Pool({ connectionString: appUrl });
    const personId = await insertPerson(owner);
    const { rows } = await owner.query(
      `INSERT INTO user_account (person_id, login_id, password_hash) VALUES ($1, $2, 'x') RETURNING id`,
      [personId, `Ret.${randomUUID().slice(0, 12)}`],
    );
    uploader = String(rows[0].id);
  });
  afterAll(async () => {
    await Promise.all([ret.end(), owner.end(), app.end()]);
  });

  /** A file_object row; `retention` is a SQL date expression (or NULL), `deleted` marks it already deleted. */
  async function file(retention: string, deleted = false): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO file_object (storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by, retention_until, deleted_at)
       VALUES ($1, $2, 'image/jpeg', 10, 'meter_photo', $3, ${retention}, ${deleted ? 'now()' : 'NULL'}) RETURNING id`,
      [`k-${randomUUID()}`, '0'.repeat(64), uploader],
    );
    return String(rows[0].id);
  }
  const mark = (id: string) =>
    ret.query('UPDATE file_object SET deleted_at = now() WHERE id = $1', [id]);

  it('connects as sa_retention', async () => {
    const { rows } = await ret.query('SELECT current_user AS u');
    expect(rows[0].u).toBe(ROLE);
  });

  it('reads the retention columns', async () => {
    await ret.query(
      'SELECT id, storage_key, purpose, retention_until, deleted_at FROM file_object',
    );
  });

  it('sa_app can update only deleted_at and retention_until, without table UPDATE', async () => {
    const { rows } = await owner.query(`select
      has_table_privilege('sa_app', 'file_object', 'UPDATE') as tbl,
      (select array_agg(attname::text order by attnum) from pg_attribute
       where attrelid='file_object'::regclass and attnum>0 and not attisdropped
       and has_column_privilege('sa_app','file_object',attname,'UPDATE')) as upd`);
    expect(rows[0]).toEqual({ tbl: false, upd: ['retention_until', 'deleted_at'] });
    const id = await file(`${TODAY_VN} + 1`);
    expect(
      (await app.query('update file_object set retention_until=NULL where id=$1', [id])).rowCount,
    ).toBe(1);
    expect(
      await sqlState(() =>
        app.query("update file_object set purpose='statement' where id=$1", [id]),
      ),
    ).toBe(INSUFFICIENT_PRIVILEGE);
  });

  describe('row guard on deleted_at (RV-01)', () => {
    it.each([
      ['expired yesterday', `${TODAY_VN} - 1`],
      ['expiring today', TODAY_VN],
    ])('marks a file %s', async (_label, retention) => {
      const id = await file(retention);
      const res = await mark(id);
      expect(res.rowCount).toBe(1);
    });

    it('refuses a file that has not expired yet', async () => {
      const id = await file(`${TODAY_VN} + 1`);
      expect(await sqlState(() => mark(id))).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it('refuses a file without retention_until', async () => {
      const id = await file('NULL');
      expect(await sqlState(() => mark(id))).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it('refuses setting deleted_at back to NULL', async () => {
      const id = await file(`${TODAY_VN} - 1`, true);
      expect(
        await sqlState(() =>
          ret.query('UPDATE file_object SET deleted_at = NULL WHERE id = $1', [id]),
        ),
      ).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it('refuses marking an already deleted file again', async () => {
      const id = await file(`${TODAY_VN} - 1`, true);
      expect(await sqlState(() => mark(id))).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it('does not change sa_app: it may still set deleted_at before expiry', async () => {
      const id = await file(`${TODAY_VN} + 30`);
      const res = await app.query('UPDATE file_object SET deleted_at = now() WHERE id = $1', [id]);
      expect(res.rowCount).toBe(1);
    });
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

  it.each([
    ['UPDATE', 'UPDATE gate_scan_log SET occurred_at = occurred_at WHERE false'],
    ['INSERT', 'INSERT INTO gate_scan_log (occurred_at) VALUES (now())'],
    ['SELECT of another column', 'SELECT building_id FROM gate_scan_log'],
    ['SELECT of all columns', 'SELECT * FROM gate_scan_log'],
    ['TRUNCATE', 'TRUNCATE gate_scan_log'],
  ])('gate_scan_log %s is refused', async (_op, sql) => {
    expect(await sqlState(() => ret.query(sql))).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it('holds only DELETE and SELECT (id, occurred_at) on gate_scan_log', async () => {
    const { rows } = await owner.query(
      `SELECT has_table_privilege($1, 'gate_scan_log', 'DELETE') AS del,
              has_table_privilege($1, 'gate_scan_log', 'SELECT,INSERT,UPDATE,TRUNCATE,REFERENCES,TRIGGER') AS other_tbl,
              (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
                WHERE attrelid = 'gate_scan_log'::regclass AND attnum > 0 AND NOT attisdropped
                  AND has_column_privilege($1, 'gate_scan_log', attname, 'SELECT')) AS sel,
              (SELECT count(*)::int FROM pg_attribute
                WHERE attrelid = 'gate_scan_log'::regclass AND attnum > 0 AND NOT attisdropped
                  AND has_column_privilege($1, 'gate_scan_log', attname, 'INSERT,UPDATE,REFERENCES')) AS other`,
      [ROLE],
    );
    expect(rows[0]).toEqual({ del: true, other_tbl: false, sel: ['id', 'occurred_at'], other: 0 });
  });

  // Effective privileges (PUBLIC and inherited ones included), not only grants naming the role.
  it('holds no effective privilege on any relation other than the two retention tables', async () => {
    const { rows } = await owner.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname NOT IN ('file_object', 'gate_scan_log') AND c.relkind IN ('r','p','v','m','f','S')
          AND (CASE WHEN c.relkind = 'S'
                    THEN has_sequence_privilege($1, c.oid, 'USAGE,SELECT,UPDATE')
                    ELSE has_table_privilege($1, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                      OR has_any_column_privilege($1, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES') END)
        ORDER BY 1`,
      [ROLE],
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it('holds only the intended column privileges on file_object', async () => {
    const { rows } = await owner.query(
      `SELECT has_table_privilege($1, 'file_object', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS tbl,
              (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
                WHERE attrelid = 'file_object'::regclass AND attnum > 0 AND NOT attisdropped
                  AND has_column_privilege($1, 'file_object', attname, 'SELECT')) AS sel,
              (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
                WHERE attrelid = 'file_object'::regclass AND attnum > 0 AND NOT attisdropped
                  AND has_column_privilege($1, 'file_object', attname, 'UPDATE')) AS upd,
              (SELECT count(*) FROM pg_attribute
                WHERE attrelid = 'file_object'::regclass AND attnum > 0 AND NOT attisdropped
                  AND has_column_privilege($1, 'file_object', attname, 'INSERT,REFERENCES')) AS other`,
      [ROLE],
    );
    // A table-level privilege makes has_column_privilege true for every column, so check it first.
    expect(rows[0].tbl).toBe(false);
    expect(rows[0].sel).toEqual(['id', 'storage_key', 'purpose', 'retention_until', 'deleted_at']);
    expect(rows[0].upd).toEqual(['deleted_at']);
    expect(Number(rows[0].other)).toBe(0);
  });

  it('is in no role and has no member, and can run no non-extension function', async () => {
    const members = await owner.query(
      `SELECT 1 FROM pg_auth_members WHERE member = $1::regrole OR roleid = $1::regrole`,
      [ROLE],
    );
    expect(members.rowCount).toBe(0);
    const fns = await owner.query(
      `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND has_function_privilege($1, p.oid, 'EXECUTE')
          AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
        ORDER BY 1`,
      [ROLE],
    );
    expect(fns.rows.map((r) => r.proname)).toEqual([]);
  });

  // applyRoles must never reset LOGIN of sa_retention when no password is supplied.
  describe.skipIf(!adminUrl)('applyRoles keeps the LOGIN state of sa_retention', () => {
    const loginState = async (admin: { query: Pool['query'] }) =>
      (await admin.query('SELECT rolcanlogin FROM pg_roles WHERE rolname = $1', [ROLE])).rows[0]
        .rolcanlogin;
    const cred = (url: string) => {
      const u = new URL(url);
      return decodeURIComponent(u.password);
    };

    it('leaves LOGIN as it is without a password, in both states', async () => {
      const admin = new Pool({ connectionString: adminUrl, max: 1 });
      const db = decodeURIComponent(new URL(ownerUrl as string).pathname.slice(1));
      const base = {
        sa_owner: cred(ownerUrl as string),
        sa_app: cred(appUrl as string),
      };
      const client = await admin.connect();
      try {
        await client.query("select pg_advisory_lock(hashtext('retention_role_tests'))");
        expect(await loginState(client)).toBe(true);
        await applyRoles(client, db, base);
        expect(await loginState(client)).toBe(true);
        await client.query(`ALTER ROLE ${ROLE} NOLOGIN`);
        await applyRoles(client, db, base);
        expect(await loginState(client)).toBe(false);
      } finally {
        // Restore LOGIN with the password from the URL (what migrate does).
        await applyRoles(client, db, { ...base, [ROLE]: cred(retentionUrl as string) });
        await client.query("select pg_advisory_unlock(hashtext('retention_role_tests'))");
        client.release();
        await admin.end();
      }
      expect(await sqlState(() => ret.query('SELECT 1'))).toBeUndefined();
    }, 60_000);
  });
});
