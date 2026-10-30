// npm run db:reset — drop and recreate the dev/CI database, then migrate. Deterministic: two runs
// give the same schema. Seed data is added in T08-L0A-11.
import pg from 'pg';
import { adminUrl, databaseName, withDatabase } from './db-env.mjs';
import { migrate } from './migrate.mjs';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', 'db']);
const url = new URL(adminUrl());
if (!LOCAL_HOSTS.has(url.hostname) && process.env.CI !== 'true') {
  throw new Error(`db:reset only runs on a local or CI database, not ${url.hostname}`);
}

const database = databaseName(adminUrl());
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
