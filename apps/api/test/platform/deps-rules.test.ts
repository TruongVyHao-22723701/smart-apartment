import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool script without type declarations
import { findViolations } from '../../../../scripts/deps/check-tables.mjs';

// PoC-7 (plan §5.3): adding a reverse import or cross-module table access turns deps:check red.
const REPO = join(__dirname, '../../../..');
const fixture = (name: string) => `apps/api/test/fixtures/${name}/src`;

function depcruise(root: string) {
  const run = spawnSync(
    process.execPath,
    [
      'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs',
      root,
      '--config',
      '.dependency-cruiser.cjs',
    ],
    { cwd: REPO, env: { ...process.env, DEPS_ROOT: root }, encoding: 'utf8' },
  );
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

// Each case starts the depcruise CLI; give it room when the suite runs in parallel.
describe('module dependency rules (data-model §6A)', { timeout: 60_000 }, () => {
  it('passes a tree that follows the layers and public index files', () => {
    expect(depcruise(fixture('deps-ok'))).toMatchObject({ status: 0 });
  });

  it('fails on an import from L0 into a module, upward or past an index', () => {
    const { status, output } = depcruise(fixture('deps-bad'));
    expect(status).not.toBe(0);
    expect(output).toContain('layer-platform');
    expect(output).toContain('layer-res');
    expect(output).toContain('public-api-res');
  });

  it('flags SQL naming a table of another module, and nothing in a clean tree', () => {
    // Bare, double-quoted and schema-qualified spellings all count (L0-RV-02).
    expect(findViolations(join(REPO, fixture('deps-bad'))).sort()).toEqual([
      'modules/res/res.quoted.ts: res names table ledger_entry of module pay',
      'modules/res/res.schema-kysely.ts: res names table ledger_entry of module pay',
      'modules/res/res.schema-sql.ts: res names table ledger_entry of module pay',
      'modules/res/res.service.ts: res names table ledger_entry of module pay',
    ]);
    expect(findViolations(join(REPO, fixture('deps-ok')))).toEqual([]);
  });

  it('the real api source is clean', () => {
    expect(depcruise('apps/api/src')).toMatchObject({ status: 0 });
    expect(findViolations(join(REPO, 'apps/api/src'))).toEqual([]);
  });
});
