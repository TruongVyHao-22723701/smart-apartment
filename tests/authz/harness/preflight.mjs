// First step of `npm run test:authz`: checks that the NT-A fixture of task L0A-14 exists.
// The real fixture lives in tests/authz/fixtures/**/*.json. A missing fixture FAILS the gate
// (PoC-3 is not met without it).
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../fixtures', import.meta.url));

function* json(d) {
  let entries = [];
  try {
    entries = readdirSync(d, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* json(p);
    else if (e.name.endsWith('.json')) yield p;
  }
}

const found = [...json(dir)];
if (found.length > 0) {
  console.log(`NT-A: fixture L0A-14 có ${found.length} tệp trong tests/authz/fixtures.`);
} else {
  console.error(
    'NT-A: fixture L0A-14 chưa có (tests/authz/fixtures trống): cổng test:authz thất bại.',
  );
  process.exit(1);
}
