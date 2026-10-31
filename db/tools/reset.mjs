// npm run db:reset — drop and recreate the dev/CI database, then migrate. Deterministic: two runs
// give the same schema and seed data (passwords aside). reset = drop -> migrate -> seed.
import pg from 'pg';
import { adminUrl, appUrl, databaseName, ownerUrl, withDatabase } from './db-env.mjs';
import { printCredentials, seed } from '../seed/seed.mjs';
import { migrate } from './migrate.mjs';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', 'db']);
const urls = [adminUrl(), ownerUrl(), appUrl()].map((u) => new URL(u));
for (const url of urls) {
  if (!LOCAL_HOSTS.has(url.hostname) && process.env.CI !== 'true') {
    throw new Error(`db:reset only runs on a local or CI database, not ${url.hostname}`);
  }
}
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
