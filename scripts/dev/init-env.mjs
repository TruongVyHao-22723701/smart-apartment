// Creates a local .env (git-ignored) from .env.example with a random dev-only DB password.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../../.env', import.meta.url);
if (existsSync(target)) {
  console.log('.env đã có, không ghi đè.');
  process.exit(0);
}

const values = { POSTGRES_PASSWORD: randomBytes(18).toString('hex') };
const lines = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8').split(/\r?\n/);
for (const line of lines) {
  const m = /^([A-Z_]+)=(.*)$/.exec(line);
  if (m && !(m[1] in values)) values[m[1]] = m[2];
}
values.DATABASE_URL = `postgres://${values.POSTGRES_USER}:${values.POSTGRES_PASSWORD}@127.0.0.1:${values.DB_PORT}/${values.POSTGRES_DB}`;

const out = lines.map((line) => {
  const m = /^([A-Z_]+)=/.exec(line);
  return m ? `${m[1]}=${values[m[1]]}` : line;
});
writeFileSync(target, out.join('\n'));
console.log('Đã tạo .env (chỉ dùng trên máy dev, không commit).');
