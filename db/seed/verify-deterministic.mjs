// Runs db:reset twice and compares the seeded data (everything except password hashes, which use a
// random salt and a fresh random password). Used by CI and by hand: node db/seed/verify-deterministic.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ownerUrl } from '../tools/db-env.mjs';

// node-pg-migrate's history table holds run_on timestamps that differ on every run.
const SKIP = new Set(['pgmigrations']);
const RESET = fileURLToPath(new URL('../tools/reset.mjs', import.meta.url));

async function snapshot() {
  const client = new pg.Client({ connectionString: ownerUrl() });
  await client.connect();
  try {
    const out = {};
    const { rows: tables } = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    for (const { tablename: table } of tables.filter((t) => !SKIP.has(t.tablename))) {
      const { rows } = await client.query(
        `SELECT to_jsonb(t) AS row FROM ${client.escapeIdentifier(table)} t ORDER BY t::text`,
      );
      out[table] = rows.map((r) => {
        // The only column allowed to differ: random salt and a fresh random password.
        if (table === 'user_account') delete r.row.password_hash;
        return r.row;
      });
    }
    return JSON.stringify(out, null, 1);
  } finally {
    await client.end();
  }
}

function reset() {
  const run = spawnSync(process.execPath, [RESET], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, SEED_QUIET: '1' }, // no password in the console; host guard stays on
  });
  if (run.status !== 0) throw new Error('db:reset failed');
}

reset();
const first = await snapshot();
reset();
const second = await snapshot();
if (first !== second) {
  const other = second.split('\n');
  console.error('Dữ liệu seed khác nhau giữa hai lần db:reset:');
  console.error(
    first
      .split('\n')
      .filter((line, i) => line !== other[i])
      .slice(0, 10)
      .join('\n'),
  );
  process.exit(1);
}
console.log(
  `Seed tất định: hai lần db:reset cho dữ liệu giống nhau (${first.length} byte, trừ password_hash).`,
);
