// npm run db:migrate — roles + database privileges (superuser), then pending migrations as sa_owner.
// Forward only: migrations are never edited or rolled back after merge (plan §8.4).
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import pg from 'pg';
import { applyRoles } from '../roles/apply-roles.mjs';
import { adminUrl, appUrl, databaseName, ownerUrl, retentionUrl } from './db-env.mjs';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

export async function migrate() {
  const owner = new URL(ownerUrl());
  const app = new URL(appUrl());
  const database = databaseName(ownerUrl());
  const retention = retentionUrl() ? new URL(retentionUrl()) : undefined;

  // The URL's password is applied to sa_retention, so the URL must really name that role (RV-02).
  if (retention && decodeURIComponent(retention.username) !== 'sa_retention') {
    throw new Error('RETENTION_DATABASE_URL must use the user sa_retention');
  }

  // Compose builds the URLs from SA_*_PASSWORD; refuse to set a role password that disagrees with it.
  for (const [url, key] of [
    [owner, 'SA_OWNER_PASSWORD'],
    [app, 'SA_APP_PASSWORD'],
    ...(retention ? [[retention, 'SA_RETENTION_PASSWORD']] : []),
  ]) {
    if (process.env[key] && process.env[key] !== decodeURIComponent(url.password)) {
      throw new Error(`${key} does not match the password in the ${url.username} URL`);
    }
  }

  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    await applyRoles(admin, database, {
      [decodeURIComponent(owner.username)]: decodeURIComponent(owner.password),
      [decodeURIComponent(app.username)]: decodeURIComponent(app.password),
      ...(retention ? { sa_retention: decodeURIComponent(retention.password) } : {}),
    });
  } finally {
    await admin.end();
  }

  const applied = await runner({
    databaseUrl: ownerUrl(),
    dir: MIGRATIONS_DIR,
    migrationsTable: 'pgmigrations',
    direction: 'up',
    checkOrder: true,
    log: () => undefined,
  });
  console.log(
    applied.length
      ? `Đã chạy ${applied.length} migration: ${applied.map((m) => m.name).join(', ')}`
      : 'Không có migration mới.',
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await migrate();
