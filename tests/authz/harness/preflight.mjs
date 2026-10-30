// First step of `npm run test:authz`: says whether the NT-A fixture of task L0A-14 exists.
// The real fixture lives in tests/authz/fixtures/**/*.json. Until it exists the gate only runs the
// mechanism tests with the smoke fixture, and does NOT fail. To make a missing fixture fail the
// gate (do this when L0A-14 is merged), set AUTHZ_REQUIRE_FIXTURE=1 in the CI step, or change the
// default below.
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
  console.log('NT-A: fixture L0A-14 chưa có (tests/authz/fixtures trống); chỉ chạy kiểm cơ chế.');
  if (process.env.AUTHZ_REQUIRE_FIXTURE === '1') {
    console.error('AUTHZ_REQUIRE_FIXTURE=1: thiếu fixture nên cổng test:authz thất bại.');
    process.exit(1);
  }
}
