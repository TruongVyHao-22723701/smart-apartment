// First step of `npm run test:authz`: checks that the NT-A fixture of task L0A-14 exists.
// The real fixture lives in tests/authz/fixtures/**/*.json. A missing fixture FAILS the gate
// (PoC-3 is not met without it), unless AUTHZ_ALLOW_MISSING_FIXTURE=1, which CI sets only until
// L0A-14 is merged (see .github/workflows/ci.yml; remove it then).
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
} else if (process.env.AUTHZ_ALLOW_MISSING_FIXTURE === '1') {
  console.log(
    'NT-A: fixture L0A-14 chưa có; AUTHZ_ALLOW_MISSING_FIXTURE=1 nên chỉ chạy kiểm cơ chế.',
  );
} else {
  console.error(
    'NT-A: fixture L0A-14 chưa có (tests/authz/fixtures trống): cổng test:authz thất bại.',
  );
  console.error('Tạm thời đặt AUTHZ_ALLOW_MISSING_FIXTURE=1 (chỉ cho tới khi L0A-14 được merge).');
  process.exit(1);
}
