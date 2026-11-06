// Connection settings for the DB tools (migrate, reset, types). Local runs read the git-ignored
// repo .env; CI and Compose set the variables directly, and variables already set win.
import { existsSync } from 'node:fs';

const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required (run npm run env:init)`);
  return value;
}

/** Superuser of the dev/CI cluster: creates roles and databases only, never runs the app. */
export const adminUrl = () => required('ADMIN_DATABASE_URL');
/** `sa_owner`: owns every object and runs migrations (data-model §7). */
export const ownerUrl = () => required('OWNER_DATABASE_URL');
/** `sa_app`: the runtime role of api and worker. */
export const appUrl = () => required('DATABASE_URL');

/** Same server and credentials, another database (e.g. `postgres` for DROP/CREATE DATABASE). */
export function withDatabase(url, database) {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

export const databaseName = (url) => decodeURIComponent(new URL(url).pathname.slice(1));

/** `sa_retention`: retention job only (T08-L0B-5). Optional: without it the role stays NOLOGIN. */
export const retentionUrl = () => process.env.RETENTION_DATABASE_URL || undefined;
