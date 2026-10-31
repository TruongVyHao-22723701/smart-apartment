// Cluster roles and database-level privileges (data-model §7, ADR-P03). Idempotent: safe to run
// before every migration. Runs as the cluster superuser, connected to the target database.
// Table privileges are NOT granted here: each migration grants exactly what its tables need, so a
// forgotten GRANT fails loudly instead of a forgotten REVOKE leaving an append-only table writable.
/** Roles that log in now. `sa_retention`, `sa_report`, `sa_backup` get LOGIN when L0B needs them. */
const LOGIN_ROLES = ['sa_owner', 'sa_app'];
const NOLOGIN_ROLES = ['sa_retention', 'sa_report', 'sa_backup'];
const ALL_ROLES = [...LOGIN_ROLES, ...NOLOGIN_ROLES];

const ATTRS = 'NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';

/**
 * @param {import('pg').Client} admin superuser client connected to the target database
 * @param {string} database name of the target database
 * @param {Record<string, string>} passwords password per login role, taken from its connection URL
 */
export async function applyRoles(admin, database, passwords) {
  const db = admin.escapeIdentifier(database);
  for (const role of ALL_ROLES) {
    const login = LOGIN_ROLES.includes(role);
    const password = login ? passwords[role] : undefined;
    if (login && !password) throw new Error(`no password for ${role}`);
    const auth = login ? `LOGIN PASSWORD ${admin.escapeLiteral(password)}` : 'NOLOGIN';
    const { rowCount } = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    await admin.query(`${rowCount ? 'ALTER' : 'CREATE'} ROLE ${role} ${ATTRS} ${auth}`);
    // Pin name resolution: sa_owner may create schemas, so a schema named after a role must never
    // shadow public.
    await admin.query(`ALTER ROLE ${role} SET search_path = public`);
  }

  await admin.query(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC`);
  await admin.query(`GRANT CONNECT ON DATABASE ${db} TO ${ALL_ROLES.join(', ')}`);
  // sa_owner is the DDL role: it may create schemas (PoC-1 uses a throwaway one).
  await admin.query(`GRANT CREATE ON DATABASE ${db} TO sa_owner`);
  await admin.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await admin.query('GRANT USAGE, CREATE ON SCHEMA public TO sa_owner');
  await admin.query(`GRANT USAGE ON SCHEMA public TO ${NOLOGIN_ROLES.concat('sa_app').join(', ')}`);
  // Functions sa_owner creates are not callable by everyone by default; a migration grants EXECUTE
  // where a role needs it.
  await admin.query(
    'ALTER DEFAULT PRIVILEGES FOR ROLE sa_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC',
  );
  // Backups read everything sa_owner creates (data-model §7); pg_dump also reads sequences.
  // The GRANT covers objects of a database migrated before this rule existed.
  for (const kind of ['TABLES', 'SEQUENCES']) {
    await admin.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE sa_owner IN SCHEMA public GRANT SELECT ON ${kind} TO sa_backup`,
    );
    await admin.query(`GRANT SELECT ON ALL ${kind} IN SCHEMA public TO sa_backup`);
  }
}
