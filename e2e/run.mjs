// Owns the complete throwaway run: no caller-supplied database URL is ever reset.
import { spawn, execFileSync } from 'node:child_process';
import { X509Certificate, createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  createWriteStream,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer as httpServer, request as httpRequest } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import * as argon2 from 'argon2';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const scratch = mkdtempSync(join(tmpdir(), 'sa-e2e-'));
const project = `sa-e2e-${process.pid}`;
const npmCli = process.env.npm_execpath;
if (!npmCli || process.env.NODE_ENV === 'production')
  throw new Error('Use npm run e2e in a dev/CI environment');
const secret = () => randomBytes(24).toString('hex');
const adminPassword = secret();
const ownerPassword = secret();
const appPassword = secret();
const seedPassword = secret();
const connection = (user, password) =>
  `postgres://${user}:${password}@127.0.0.1:55448/smart_apartment_e2e`;
const env = {
  ...process.env,
  CI: 'true',
  NODE_ENV: 'test',
  SEED_QUIET: '1',
  // Test-only: the DEMO specs sign in many seeded accounts from one IP (defaults: D-109).
  RATE_LIMIT_LOGIN_IP_MAX: '1000',
  RATE_LIMIT_LOGIN_ACCOUNT_MAX: '1000',
  RATE_LIMIT_WRITE_MAX: '1000',
  // The home page of each role loads about ten lists; a fast CI runner then passes the 600/min read and
  // 1200/min cookie limits from the one test IP (limits are per IP), so reads fail with 429 mid-scenario.
  RATE_LIMIT_READ_MAX: '20000',
  RATE_LIMIT_COOKIE_IP_MAX: '40000',
  E2E_POSTGRES_PASSWORD: adminPassword,
  ADMIN_DATABASE_URL: connection('sa_e2e', adminPassword),
  OWNER_DATABASE_URL: connection('sa_owner', ownerPassword),
  DATABASE_URL: connection('sa_app', appPassword),
  SA_OWNER_PASSWORD: ownerPassword,
  SA_APP_PASSWORD: appPassword,
  AUTH_HASH_KEY: secret() + secret(),
  HOST: '127.0.0.1',
  TRUST_PROXY: 'false',
  LOG_LEVEL: 'warn',
  FILE_STORAGE_DIR: join(scratch, 'files'),
  E2E_SEED_PASSWORD: seedPassword,
  E2E_OUTPUT_DIR: join(scratch, 'results'),
  DO_NOT_TRACK: '1',
  SCARF_ANALYTICS: 'false',
};
let running;
async function command(program, args, options = {}) {
  const child = spawn(program, args, { cwd: root, env, stdio: 'inherit', ...options });
  running = child;
  try {
    await new Promise((done, fail) => {
      child.once('error', fail);
      child.once('exit', (code, signal) =>
        code === 0 ? done() : fail(new Error(`Command failed (${code ?? signal}): ${program}`)),
      );
    });
  } finally {
    running = undefined;
  }
}
const npm = (...args) => command(process.execPath, [npmCli, ...args]);
const composeArgs = ['compose', '-f', 'e2e/compose.yaml', '-p', project];
const compose = (...args) => command('docker', [...composeArgs, ...args]);

function openssl() {
  try {
    execFileSync('openssl', ['version'], { stdio: 'ignore' });
    return 'openssl';
  } catch {
    if (process.platform === 'win32') {
      const gitExec = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
      const bundled = resolve(gitExec, '../../..', 'usr/bin/openssl.exe');
      if (existsSync(bundled)) return bundled;
    }
    throw new Error(
      'OpenSSL is required (on Windows, the copy bundled with Git for Windows is supported)',
    );
  }
}
async function listen(server) {
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  return server.address().port;
}
const close = (server) =>
  new Promise((done) => {
    server.closeAllConnections();
    server.close(done);
  });
let api;
let web;
let interrupted = false;
const interrupt = () => {
  interrupted = true;
  running?.kill();
  api?.kill();
};
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
try {
  await command(process.execPath, [
    require.resolve('typescript/bin/tsc'),
    '-p',
    'e2e/tsconfig.json',
  ]);
  const ssl = openssl();
  // Some Windows installations set OPENSSL_CONF to a stale PostgreSQL path. Use our own config.
  writeFileSync(join(scratch, 'openssl.cnf'), '[req]\ndistinguished_name=dn\n[dn]\n');
  execFileSync(
    ssl,
    [
      'req',
      '-config',
      join(scratch, 'openssl.cnf'),
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      join(scratch, 'key.pem'),
      '-out',
      join(scratch, 'cert.pem'),
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  );
  // Chromium refuses service workers on a certificate it only "ignores" via CDP; trusting this one
  // key by SPKI hash (browser launch flag, this run only) lets the production SW register in tests.
  env.E2E_CERT_SPKI = createHash('sha256')
    .update(
      new X509Certificate(readFileSync(join(scratch, 'cert.pem'))).publicKey.export({
        type: 'spki',
        format: 'der',
      }),
    )
    .digest('base64');
  await compose('up', '-d', '--wait', 'db');
  // Fixed loopback endpoint + own Compose project/DB. Never take URLs from the caller/.env.
  await npm('run', 'db:reset');
  // DEMO-AN reads the simulated operating data (24 months, flagged flats): add-only, synthetic (D-171, D-186).
  await npm('run', 'seed:demo');
  const owner = new pg.Client({ connectionString: env.OWNER_DATABASE_URL });
  await owner.connect();
  try {
    // Seed already created all roles/scopes. A fresh test-only password stays in RAM/env only.
    const hash = await argon2.hash(seedPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    await owner.query('UPDATE user_account SET password_hash = $1', [hash]);
  } finally {
    await owner.end();
  }
  // Test the production bundle (React prod build, import.meta.env.PROD, service worker); the run
  // itself keeps NODE_ENV=test for the API and the DB tools.
  await command(process.execPath, [npmCli, 'run', 'build'], {
    env: { ...env, NODE_ENV: 'production' },
  });

  const reservation = httpServer();
  const apiPort = await listen(reservation);
  await close(reservation);
  const dist = join(root, 'apps/web/dist');
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.webmanifest': 'application/manifest+json',
    '.woff2': 'font/woff2',
  };
  web = httpsServer(
    { key: readFileSync(join(scratch, 'key.pem')), cert: readFileSync(join(scratch, 'cert.pem')) },
    async (req, res) => {
      if (/^\/api(\/|$)/.test(req.url ?? '')) {
        const upstream = httpRequest(
          {
            hostname: '127.0.0.1',
            port: apiPort,
            method: req.method,
            path: req.url,
            headers: req.headers,
          },
          (response) => {
            res.writeHead(response.statusCode ?? 502, response.headers);
            response.pipe(res);
          },
        );
        upstream.on('error', () => {
          if (!res.headersSent) res.writeHead(502);
          res.end();
        });
        req.pipe(upstream);
        return;
      }
      try {
        const path = decodeURIComponent(new URL(req.url ?? '/', 'https://localhost').pathname);
        let file = resolve(dist, `.${path}`);
        if (file !== dist && !file.startsWith(dist + sep)) {
          res.writeHead(404).end();
          return;
        }
        if (file === dist || !extname(file)) file = join(dist, 'index.html');
        const content = await readFile(file);
        res.writeHead(200, {
          'Content-Type': types[extname(file)] ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        res.end(content);
      } catch {
        res.writeHead(404).end();
      }
    },
  );
  const port = await listen(web);
  env.E2E_BASE_URL = `https://localhost:${port}`;
  env.APP_ORIGINS = env.E2E_BASE_URL;
  env.PORT = String(apiPort);
  const log = createWriteStream(join(scratch, 'api.log'));
  api = spawn(process.execPath, ['apps/api/dist/main.js'], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  api.stdout.pipe(log, { end: false });
  api.stderr.pipe(log, { end: false });
  let startupError;
  api.on('error', (error) => {
    startupError = error;
  });
  let ready = false;
  for (let attempt = 0; attempt < 150 && !interrupted; attempt++) {
    if (startupError || api.exitCode !== null)
      throw new Error(`API exited during startup; see ${join(scratch, 'api.log')}`);
    try {
      const response = await fetch(`http://127.0.0.1:${apiPort}/api/v1/health`, {
        signal: AbortSignal.timeout(500),
      });
      if (response.ok && (await response.json()).status === 'ok') {
        ready = true;
        break;
      }
    } catch {
      /* Wait for this process; never reuse an existing app/server. */
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  if (!ready || interrupted) throw new Error('API did not start in time');
  await command(process.execPath, [
    require.resolve('@playwright/test/cli'),
    'test',
    ...process.argv.slice(2),
  ]);
  console.log(
    'E2E passed; database/container cleanup follows. No screenshots, video or traces saved.',
  );
} catch (error) {
  // Do not dump env, credentials or DB connection strings into CI output.
  console.error(error instanceof Error ? error.message : 'E2E failed');
  console.error(`Local diagnostics (not uploaded): ${scratch}`);
  process.exitCode = 1;
} finally {
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);
  if (api && api.exitCode === null) {
    await new Promise((done) => {
      api.once('exit', done);
      api.kill();
    });
  }
  if (web) await close(web);
  for (const file of ['key.pem', 'cert.pem', 'openssl.cnf'])
    rmSync(join(scratch, file), { force: true });
  try {
    await compose('down', '--volumes', '--remove-orphans');
  } catch {
    process.exitCode = 1;
  }
}
