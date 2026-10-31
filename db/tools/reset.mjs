// npm run db:reset — drop and recreate the dev/CI database, then migrate. Deterministic: two runs
// give the same schema and seed data (passwords aside). reset = drop -> migrate -> seed.
import pg from 'pg';
import { adminUrl, appUrl, databaseName, ownerUrl, withDatabase } from './db-env.mjs';
import { assertDevOrCi } from '../seed/guard.mjs';
import { printCredentials, seed } from '../seed/seed.mjs';
import { migrate } from './migrate.mjs';

const urls = [adminUrl(), ownerUrl(), appUrl()].map((u) => new URL(u));
assertDevOrCi(urls, 'db:reset');
const database = databaseName(adminUrl());
if (urls.some((u) => u.host !== urls[0].host || databaseName(u.toString()) !== database)) {
  throw new Error('ADMIN_DATABASE_URL, OWNER_DATABASE_URL and DATABASE_URL must name one database');
}

const admin = new pg.Client({ connectionString: withDatabase(adminUrl(), 'postgres') });
await admin.connect();
try {
  const name = admin.escapeIdentifier(database);
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
} finally {
  await admin.end();
}
console.log(`Đã tạo lại database ${database}.`);
await migrate();
printCredentials(await seed());
