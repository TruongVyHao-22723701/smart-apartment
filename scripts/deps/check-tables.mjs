// Second half of npm run deps:check (data-model §6A rule 3): code of a module may name only tables
// its own module owns. Ownership comes from the DBML TableGroups. Scans string and template
// literals (Kysely table names and raw SQL); comments are ignored.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import modules from './modules.cjs';

const { MODULE_DIRS, TABLE_GROUPS, CROSS_MODULE_VIEWS } = modules;
const DBML = fileURLToPath(new URL('../../docs/design/dbml/smart-apartment.dbml', import.meta.url));

/** table name → owning module, from `TableGroup <group> { … }` blocks. */
export function tableOwners(dbml = readFileSync(DBML, 'utf8')) {
  const owners = new Map();
  for (const [, group, body] of dbml.matchAll(/^TableGroup\s+(\w+)\s*\{([^}]*)\}/gm)) {
    const owner = TABLE_GROUPS[group];
    if (!owner) throw new Error(`TableGroup ${group} has no module in scripts/deps/modules.cjs`);
    for (const table of body.match(/\b[a-z_][a-z0-9_]*\b/g) ?? []) owners.set(table, owner);
  }
  return owners;
}

const LITERAL = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const COMMENT = /\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm;
// A Kysely table argument ('ledger_entry', 'public.ledger_entry', 'ledger_entry.amount',
// 'ledger_entry as l') or a table after an SQL keyword in raw SQL, bare or double-quoted
// ("ledger_entry", "public"."ledger_entry"). Plain words in messages ("unit", "role") do not count.
const KYSELY_REF = /^(?:public\.)?([a-z_][a-z0-9_]*)(?:\.[a-z_][a-z0-9_]*|\s+as\s+\w+)?$/;
const Q = String.raw`\\?"?`; // optional identifier quote, possibly escaped inside a JS string
const SQL_REF = new RegExp(
  String.raw`\b(?:from|join|into|update|table|truncate)\s+(?:only\s+)?(?:${Q}public${Q}\.)?${Q}([a-z_][a-z0-9_]*)`,
  'gi',
);

/** Table names a string literal refers to. */
function tablesIn(text) {
  const kysely = KYSELY_REF.exec(text.trim());
  return [...(kysely ? [kysely[1]] : []), ...[...text.matchAll(SQL_REF)].map((m) => m[1].toLowerCase())];
}

/** Module that owns a source file, or undefined for app wiring (main.ts, health, …). */
function moduleOf(file) {
  const path = file.split(sep).join('/');
  let best;
  for (const [module, dir] of Object.entries(MODULE_DIRS)) {
    if (path.startsWith(`${dir}/`) && (!best || dir.length > MODULE_DIRS[best].length)) best = module;
  }
  return best;
}

function* sourceFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.ts$/.test(entry.name) && !/\.(test|spec)\.ts$|\.d\.ts$/.test(entry.name)) yield full;
  }
}

/**
 * @param {string} root api source root
 * @param {Map<string, string>} owners table → module
 * @param {readonly string[]} skip files relative to root that are generated (the Kysely schema)
 */
export function findViolations(root, owners = tableOwners(), skip = ['platform/db/schema.ts']) {
  const found = [];
  for (const file of sourceFiles(root)) {
    const rel = relative(root, file).split(sep).join('/');
    if (skip.includes(rel)) continue;
    const module = moduleOf(rel) ?? '(app)';
    const code = readFileSync(file, 'utf8').replace(COMMENT, '$1');
    for (const literal of code.match(LITERAL) ?? []) {
      for (const word of tablesIn(literal.slice(1, -1))) {
        const owner = owners.get(word);
        if (owner && owner !== module && !CROSS_MODULE_VIEWS.includes(word)) {
          found.push(`${rel}: ${module} names table ${word} of module ${owner}`);
        }
      }
    }
  }
  return [...new Set(found)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ?? 'apps/api/src';
  const violations = findViolations(root);
  if (violations.length) {
    console.error(`Truy cập bảng của module khác (data-model §6A):\n  ${violations.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`Không có truy cập bảng chéo module trong ${root}.`);
}
