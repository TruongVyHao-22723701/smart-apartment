import { randomUUID } from 'node:crypto';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from './db-urls';

// data-model §7: sa_app may only SELECT, INSERT on these. Tables not created yet are skipped by the
// grant audit and picked up automatically once their migration lands.
const APPEND_ONLY = [
  'audit_log',
  'ledger_entry',
  'payment_txn',
  'payment_assignment',
  'receivable',
  'login_attempt',
  'ticket_status_history',
  'incident_log',
  'gate_scan_log',
  'config_value',
  'water_tier',
  'amenity_rule',
  'ai_control_event',
  'ai_usage_log',
  'iot_event',
  'incident_responder',
];
// Housekeeping deletes allowed to sa_app (data-model §7). fee_notice_line (S06-3): draft lines are replaced when a
// draft is rerun or a manual line is removed; the trigger fee_notice_line_guard refuses any delete once issued (INV-6).
const SA_APP_MAY_DELETE = ['auth_session', 'idempotency_key', 'job_queue', 'fee_notice_line'];

const INSUFFICIENT_PRIVILEGE = '42501';
const RESTRICT_VIOLATION = '23001';

describe.skipIf(!hasDb)('DB roles and append-only tables (T08-L0A-2)', () => {
  let app: Pool;
  let owner: Pool;
  beforeAll(() => {
    app = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
  });
  afterAll(async () => {
    await Promise.all([app.end(), owner.end()]);
  });

  it('the app connects as sa_app, which has no DDL', async () => {
    const { rows } = await app.query('SELECT current_user AS u');
    expect(rows[0].u).toBe('sa_app');
    expect(await sqlState(() => app.query('CREATE TABLE sa_app_ddl_probe (id int)'))).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
  });

  describe('NT-E1: sa_app cannot change audit_log', () => {
    it('INSERT is allowed', async () => {
      const marker = randomUUID();
      await app.query(
        `INSERT INTO audit_log (action, object_type, correlation_id) VALUES ('test.probe', 'test', $1)`,
        [marker.slice(0, 36)],
      );
      const { rowCount } = await app.query('SELECT 1 FROM audit_log WHERE correlation_id = $1', [
        marker.slice(0, 36),
      ]);
      expect(rowCount).toBe(1);
    });

    it.each([
      ['UPDATE', `UPDATE audit_log SET reason = 'x'`],
      ['DELETE', 'DELETE FROM audit_log'],
      ['TRUNCATE', 'TRUNCATE audit_log'],
    ])('%s is refused by privileges', async (_op, sql) => {
      expect(await sqlState(() => app.query(sql))).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });

  describe('NT-E3: the trigger stops even the table owner', () => {
    // Row triggers fire only when a row matches, so make sure one exists.
    beforeAll(async () => {
      await app.query(
        `INSERT INTO audit_log (action, object_type, correlation_id) VALUES ('test.probe', 'test', $1)`,
        [randomUUID()],
      );
    });

    it.each([
      ['UPDATE', `UPDATE audit_log SET reason = 'x'`],
      ['DELETE', 'DELETE FROM audit_log'],
      ['TRUNCATE', 'TRUNCATE audit_log'],
    ])('%s by sa_owner raises restrict_violation', async (_op, sql) => {
      expect(await sqlState(() => owner.query(sql))).toBe(RESTRICT_VIOLATION);
    });
  });

  it('grant audit: no DELETE/TRUNCATE for sa_app, no UPDATE on append-only tables', async () => {
    // Effective privileges (direct, via PUBLIC or role membership) on every non-system schema.
    const { rows } = await owner.query<{ table_name: string; privilege_type: string }>(
      `SELECT c.relname AS table_name, p.priv AS privilege_type
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         CROSS JOIN unnest(ARRAY['UPDATE', 'DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES']) AS p(priv)
        WHERE c.relkind IN ('r', 'p')
          AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'
          AND has_table_privilege('sa_app', c.oid, p.priv)`,
    );
    const bad = rows.filter(
      (r) =>
        ['TRUNCATE', 'TRIGGER', 'REFERENCES'].includes(r.privilege_type) ||
        (r.privilege_type === 'DELETE' && !SA_APP_MAY_DELETE.includes(r.table_name)) ||
        (r.privilege_type === 'UPDATE' && APPEND_ONLY.includes(r.table_name)),
    );
    expect(bad).toEqual([]);
  });

  it('sa_backup can read every table and sequence (pg_dump, data-model §7)', async () => {
    const { rows } = await owner.query<{ name: string }>(
      `SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'S')
          AND NOT has_table_privilege('sa_backup', c.oid, 'SELECT')`,
    );
    expect(rows).toEqual([]);
  });

  it('sa_app is a member of no other role', async () => {
    const { rowCount } = await owner.query(
      `SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'sa_app'`,
    );
    expect(rowCount).toBe(0);
  });

  // sa_owner owns the tables, so it could still DISABLE or DROP the trigger: a known limit of NT-E3,
  // which this test catches if a migration ever does it.
  it('every existing append-only table has both append-only triggers enabled', async () => {
    const { rows } = await owner.query<{ table_name: string; triggers: string[] }>(
      `SELECT c.relname AS table_name,
              array(SELECT t.tgname::text FROM pg_trigger t
                     WHERE t.tgrelid = c.oid AND t.tgenabled = 'O' ORDER BY 1) AS triggers
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = ANY($1)`,
      [APPEND_ONLY],
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.triggers, r.table_name).toEqual(
        expect.arrayContaining(['sa_append_only_row', 'sa_append_only_truncate']),
      );
    }
  });

  it('the typed query layer reads and writes as sa_app (PoC-1)', async () => {
    const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: app }) });
    const code = `T${randomUUID().slice(0, 8)}`;
    const project = await db
      .insertInto('project')
      .values({ name: 'Dự án tổng hợp (test)' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('building')
      .values({ project_id: project.id, code, name: 'Tòa tổng hợp' })
      .execute();
    const row = await db
      .selectFrom('building')
      .innerJoin('project', 'project.id', 'building.project_id')
      .select(['building.code', 'project.name'])
      .where('building.code', '=', code)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ code, name: 'Dự án tổng hợp (test)' });
  });
});
