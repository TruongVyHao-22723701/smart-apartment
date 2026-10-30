// npm run db:types — regenerate the Kysely table types from the migrated database (PoC-1).
// npm run db:types:check — fail when the committed types differ from the database (schema drift).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ownerUrl } from './db-env.mjs';

const outFile = fileURLToPath(new URL('../../apps/api/src/platform/db/schema.ts', import.meta.url));
const args = [
  'kysely-codegen',
  '--dialect',
  'postgres',
  '--url',
  'env(DB_TYPES_URL)',
  '--exclude-pattern',
  'pgmigrations',
  '--out-file',
  outFile,
  ...(process.argv.includes('--verify') ? ['--verify'] : []),
];
const result = spawnSync('npx', args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, DB_TYPES_URL: ownerUrl() },
});
process.exit(result.status ?? 1);
