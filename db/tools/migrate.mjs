// npm run db:migrate — roles + database privileges (superuser), then pending migrations as sa_owner.
// Forward only: migrations are never edited or rolled back after merge (plan §8.4).
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import pg from 'pg';
import { applyRoles } from '../roles/apply-roles.mjs';
import { adminUrl, appUrl, databaseName, ownerUrl } from './db-env.mjs';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

export async function migrate() {
  const owner = new URL(ownerUrl());
  const app = new URL(appUrl());
  const database = databaseName(ownerUrl());

  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    await applyRoles(admin, database, {
      [decodeURIComponent(owner.username)]: decodeURIComponent(owner.password),
      [decodeURIComponent(app.username)]: decodeURIComponent(app.password),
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
