// Builds the Policy action catalogue from docs/design/permission-matrix.json (security-design §5.2).
//   node tests/authz/harness/gen-grants.mjs          writes apps/api/src/auth/policy/grants.ts
// The drift test (grants.drift.test.ts) uses buildGrants() too, so the code and the matrix cannot
// part ways silently. The matrix is a reference input; it is never edited here.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROLE_BY_ABBREVIATION = {
  RES: 'RESIDENT',
  HC: 'ADMIN_CSKH',
  BQL: 'BQL_HEAD',
  KT: 'ACCOUNTANT',
  TQ: 'TREASURER',
  KY: 'TECH',
  BV: 'GUARD',
  QT: 'SYSADMIN',
  BQT: 'BQT_REP',
};

const root = new URL('../../../', import.meta.url);
export const MATRIX_PATH = fileURLToPath(new URL('docs/design/permission-matrix.json', root));
export const GRANTS_PATH = fileURLToPath(new URL('apps/api/src/auth/policy/grants.ts', root));

/** @returns {Record<string, {roles: string[], projectOnly: boolean}>} sorted by action name */
export function buildGrants(matrix) {
  const out = {};
  for (const [scopeText, byRole] of matrix.A) {
    const projectOnly = scopeText.trim() === 'project';
    for (const [abbr, actions] of Object.entries(byRole)) {
      const role = ROLE_BY_ABBREVIATION[abbr];
      if (!role) throw new Error(`unknown role ${abbr} in permission-matrix.json`);
      for (const action of actions) {
        const entry = (out[action] ??= { roles: [], projectOnly });
        if (entry.projectOnly !== projectOnly) {
          throw new Error(`action ${action} appears with two different scopes`);
        }
        if (!entry.roles.includes(role)) entry.roles.push(role);
      }
    }
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

const HEADER = `// GENERATED from docs/design/permission-matrix.json (security-design §5.2) by
// tests/authz/harness/gen-grants.mjs. Do not edit by hand; grants.drift.test.ts fails on drift.
import type { RoleCode } from './roles';

export interface ActionRule {
  /** Roles that hold the action. Every other role is denied (security §3 step 4). */
  readonly roles: readonly RoleCode[];
  /**
   * Matrix scope is exactly "project": only a role assignment with scope=global qualifies
   * (PROPOSAL). So BQL_HEAD must be seeded with a global assignment to activate the Kill Switch
   * (D-050) or close a period; a building-scoped BQL_HEAD cannot (L6-10).
   */
  readonly projectOnly?: true;
}

// One block of text, not object keys: scripts/deps/check-tables.mjs reads "word.word" string
// literals as table.column names, and action names such as access_pass.create look the same.
// Line format: action|roles|P   (P = project-level action)
`;

const FOOTER = `
export const ACTIONS: Readonly<Record<string, ActionRule>> = Object.fromEntries(
  RAW.trim()
    .split('\\n')
    .map((line): [string, ActionRule] => {
      const [action = '', roles = '', flag = ''] = line.split('|');
      const rule = { roles: roles.split(',') as RoleCode[] };
      return [action, flag === 'P' ? { ...rule, projectOnly: true } : rule];
    }),
);
`;

function render(grants) {
  const lines = Object.entries(grants).map(
    ([action, g]) => `${action}|${g.roles.join(',')}|${g.projectOnly ? 'P' : ''}`,
  );
  return `${HEADER}const RAW = \`\n${lines.join('\n')}\n\`;\n${FOOTER}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const grants = buildGrants(JSON.parse(readFileSync(MATRIX_PATH, 'utf8')));
  writeFileSync(GRANTS_PATH, render(grants));
  console.log(`${Object.keys(grants).length} actions written to grants.ts`);
}
