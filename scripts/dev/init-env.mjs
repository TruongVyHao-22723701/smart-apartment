// Creates or completes the local .env (git-ignored) from .env.example, with random dev-only
// passwords. Existing values are kept; only keys missing from .env are added.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../../.env', import.meta.url);
const parse = (text) =>
  Object.fromEntries(
    text
      .split(/\r?\n/)
      .map((line) => /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );

const template = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
const existing = existsSync(target) ? parse(readFileSync(target, 'utf8')) : {};
const v = { ...parse(template), ...existing };

for (const key of [
  'POSTGRES_PASSWORD',
  'SA_OWNER_PASSWORD',
  'SA_APP_PASSWORD',
  'SA_RETENTION_PASSWORD',
]) {
  if (!v[key]) v[key] = randomBytes(18).toString('hex');
}
v.AUTH_HASH_KEY ||= randomBytes(32).toString('hex');
const url = (user, password) =>
  `postgres://${user}:${password}@127.0.0.1:${v.DB_PORT}/${v.POSTGRES_DB}`;
v.ADMIN_DATABASE_URL ||= url(v.POSTGRES_USER, v.POSTGRES_PASSWORD);
v.OWNER_DATABASE_URL ||= url('sa_owner', v.SA_OWNER_PASSWORD);
v.RETENTION_DATABASE_URL ||= url('sa_retention', v.SA_RETENTION_PASSWORD);
// An .env from T08-L0A-1 pointed DATABASE_URL at the superuser; the app now runs as sa_app.
if (!v.DATABASE_URL || v.DATABASE_URL.startsWith(`postgres://${v.POSTGRES_USER}:`)) {
  v.DATABASE_URL = url('sa_app', v.SA_APP_PASSWORD);
}

const changed = Object.keys(parse(template)).filter((k) => existing[k] !== v[k]);
const out = template
  .split(/\r?\n/)
  .map((line) => {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(line);
    return m ? `${m[1]}=${v[m[1]]}` : line;
  })
  .join('\n');
// Keys a developer added that the template does not know are kept at the end.
const extra = Object.keys(existing).filter((k) => !(k in parse(template)));
writeFileSync(target, out + extra.map((k) => `\n${k}=${existing[k]}`).join(''));
console.log(
  changed.length
    ? `.env: đã điền ${changed.join(', ')} (chỉ dùng trên máy dev, không commit).`
    : '.env đã đủ, không đổi.',
);
