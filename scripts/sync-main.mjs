#!/usr/bin/env node
// Bring a PR branch up to date with origin/main without force push (AGENTS.md § Merge hygiene, D-138).
//  1. fetch + merge origin/main (merge commit, never rebase of a pushed branch);
//  2. conflicts in generated files are taken from main and regenerated; other conflicts stop the script;
//  3. migrations added on this branch whose timestamp is <= the newest on main (or duplicated) are renamed
//     to a fresh UTC timestamp after it;
//  4. regenerate db:types (local DB reset, dev/CI only), openapi, api:client; commit; optional --push.
// Usage: node scripts/sync-main.mjs [--push] [--no-db] [--continue]
//   --continue  after you resolved the non-generated conflicts by hand and `git add`-ed them.
import { execSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const args = new Set(process.argv.slice(2));
const sh = (cmd, opts = {}) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const run = (cmd) => { console.log(`$ ${cmd}`); execSync(cmd, { stdio: 'inherit' }); };
const GENERATED = ['apps/api/src/platform/db/schema.ts', 'apps/api/openapi.json', 'apps/web/src/api/schema.ts'];
const MIG = 'db/migrations';

const branch = sh('git rev-parse --abbrev-ref HEAD');
if (branch === 'main') { console.error('sync-main: run on a PR branch, not main'); process.exit(1); }

if (!args.has('--continue')) {
  if (sh('git status --porcelain --untracked-files=no')) {
    console.error('sync-main: commit your changes first (working tree not clean)'); process.exit(1);
  }
  run('git fetch -q origin main');
  try { sh('git merge --no-edit --no-ff origin/main'); console.log('merged origin/main'); }
  catch { console.log('merge has conflicts, resolving generated files'); }
}

// Conflicts: generated files take main's copy (regenerated below); anything else stops here.
const conflicted = sh('git diff --name-only --diff-filter=U').split('\n').filter(Boolean);
for (const f of conflicted.filter((f) => GENERATED.includes(f))) { run(`git checkout --theirs -- "${f}"`); run(`git add -- "${f}"`); }
const left = conflicted.filter((f) => !GENERATED.includes(f));
if (left.length) {
  console.error(`sync-main: resolve these by hand, git add them, then rerun with --continue:\n  ${left.join('\n  ')}`);
  process.exit(2);
}

// Migration timestamps: branch-added files must sort after every migration on main and be unique.
const ts = (f) => f.slice(0, 14);
const onMain = sh(`git ls-tree --name-only origin/main ${MIG}/`).split('\n').map((p) => p.split('/').pop()).filter((f) => /^\d{14}_/.test(f));
const mainSet = new Set(onMain);
const newestMain = onMain.map(ts).sort().pop() ?? '00000000000000';
const mine = readdirSync(MIG).filter((f) => /^\d{14}_.*\.sql$/.test(f) && !mainSet.has(f)).sort();
const fmt = (d) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);
const plus1 = (t) => { const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(8, 10), +t.slice(10, 12), +t.slice(12, 14) + 1)); return fmt(d); };
let next = [fmt(new Date()), plus1(newestMain)].sort().pop();
const mainTs = new Set(onMain.map(ts));
let renamed = 0;
for (const f of mine) {
  if (ts(f) > newestMain && !mainTs.has(ts(f))) { next = [next, plus1(ts(f))].sort().pop(); continue; }
  const to = `${next}${f.slice(14)}`;
  run(`git mv "${MIG}/${f}" "${MIG}/${to}"`);
  renamed++; next = plus1(next);
}

// Regenerate. db:types needs a migrated local database (db:reset is guarded to dev/CI).
if (args.has('--no-db')) console.warn('sync-main: --no-db, schema.ts NOT regenerated; CI db:types:check may fail');
else { run('npm run db:reset'); run('npm run db:types'); }
run('npm run openapi');
run('npm run api:client');
run(`git add -- ${GENERATED.join(' ')} ${MIG}`);

let merging = true;
try { sh('git rev-parse -q --verify MERGE_HEAD'); } catch { merging = false; }
if (merging) run('git commit --no-edit');
else if (sh('git diff --cached --name-only')) run('git commit -m "chore(git): sync generated files with main"');
console.log(`sync-main: done (${renamed} migration(s) renamed)`);
if (args.has('--push')) {
  // Push to the PR branch: the upstream if set (worktree branches often differ from the PR branch).
  let target = branch;
  try { target = sh('git rev-parse --abbrev-ref --symbolic-full-name @{u}').replace(/^origin\//, ''); } catch { /* no upstream */ }
  // A branch made with `git switch -c x origin/main` tracks main: never push a PR branch onto main.
  if (target === 'main') target = branch;
  if (target === 'main') { console.error('sync-main: refusing to push to main'); process.exit(1); }
  run(`git push origin HEAD:${target}`);
}
