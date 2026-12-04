import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyPassword } from '../../src/auth/password';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as seedData from '../../../../db/seed/data.mjs';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as guard from '../../../../db/seed/online-guard.mjs';

// DEP-03: the one-time synthetic seed of an online environment, mostly its refusals.
const ROOT = resolve(__dirname, '../../../..');
const ACCOUNTS: { login: string }[] = seedData.ACCOUNTS;
const FLAG = '--confirm-synthetic-data=staging.example.test';
const passwords: Record<string, string> = Object.fromEntries(
  ACCOUNTS.map((a) => [guard.passwordVariable(a.login), randomBytes(18).toString('base64url')]),
);
const dbPart = randomBytes(12).toString('hex');
const env = (over: Record<string, string | undefined> = {}) => ({
  APP_ORIGINS: 'https://staging.example.test',
  // Unreachable on purpose: a refusal must happen before any connection.
  OWNER_DATABASE_URL: `postgres://sa_owner:${dbPart}@127.0.0.1:1/x`,
  ...passwords,
  ...over,
});
const check = (argv: string[], over: Record<string, string | undefined> = {}) =>
  guard.checkOnlineSeed(argv, env(over), ACCOUNTS);
const refusal = (argv: string[], over: Record<string, string | undefined> = {}): string => {
  try {
    check(argv, over);
  } catch (err) {
    expect((err as Error).name).toBe('OnlineSeedRefused');
    return (err as Error).message;
  }
  throw new Error('expected a refusal');
};
const cli = (argv: string[], vars: Record<string, string | undefined>) =>
  spawnSync(process.execPath, [join(ROOT, 'db/seed/online.mjs'), ...argv], {
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...vars },
    encoding: 'utf8',
  });
const expectNoPassword = (text: string) => {
  for (const value of Object.values(passwords)) expect(text).not.toContain(value);
};

describe('online seed refusals (DEP-03)', () => {
  const login = 'sysadmin.demo@example.test';
  const name = 'SEED_PASSWORD_SYSADMIN';

  it('accepts a complete request and maps one password per account', () => {
    const out = check([FLAG]);
    expect(out.passwords.size).toBe(ACCOUNTS.length);
    expect(out.passwords.get(login)).toBe(passwords[name]);
    expect(guard.passwordVariable('kythuat.toa-a.demo@example.test')).toBe(
      'SEED_PASSWORD_KYTHUAT_TOA_A',
    );
    expect(Object.keys(passwords)).toHaveLength(ACCOUNTS.length);
  });

  it('needs exactly the confirmation flag with the host of this environment', () => {
    expect(refusal([])).toContain('cờ xác nhận');
    expect(refusal(['--confirm-synthetic-data'])).toContain('cờ xác nhận');
    expect(refusal([FLAG, '--force'])).toContain('cờ xác nhận');
    expect(refusal(['--confirm-synthetic-data=app.example.test'])).toContain('không khớp');
    expect(refusal([FLAG], { APP_ORIGINS: undefined })).toContain('APP_ORIGINS');
    for (const origins of [
      'http://staging.example.test',
      'https://staging.example.test,https://app.example.test',
      'https://staging.example.test/',
      'staging.example.test',
    ]) {
      expect(refusal([FLAG], { APP_ORIGINS: origins })).toContain('APP_ORIGINS');
    }
  });

  it('stops when a password variable is missing, naming the variables only', () => {
    const message = refusal([FLAG], { [name]: undefined, SEED_PASSWORD_BQL: '' });
    expect(message).toContain(name);
    expect(message).toContain('SEED_PASSWORD_BQL');
    expectNoPassword(message);
  });

  it('refuses short, spaced, repeated, sample and shared passwords without echoing them', () => {
    for (const value of [
      'Ab1!shortpw',
      'has a space inside 123456',
      'aaaaaaaaaaaaaaaaaaaa',
      'ci_only_not_secret_1234',
      'ChangeMe-2026-Xq81kdLm',
      'MatKhau-Xq81kdLm-9923',
      passwords.SEED_PASSWORD_BQL,
    ]) {
      const message = refusal([FLAG], { [name]: value });
      expect(message).toMatch(/SEED_PASSWORD_/);
      expect(message).not.toContain(value);
    }
  });

  it('refuses a broken or sample database URL without echoing its password', () => {
    expect(refusal([FLAG], { OWNER_DATABASE_URL: undefined })).toContain('OWNER_DATABASE_URL');
    expect(
      refusal([FLAG], { OWNER_DATABASE_URL: `postgres://sa_owner:${dbPart}@[bad/x` }),
    ).not.toContain(dbPart);
    expect(
      refusal([FLAG], { OWNER_DATABASE_URL: 'postgres://sa_owner:ci_owner_not_secret@db:5432/x' }),
    ).toContain('giá trị mẫu');
  });

  it('the command exits non-zero before connecting and prints no password', () => {
    for (const [argv, over, expected] of [
      [[], {}, 'cờ xác nhận'],
      [[FLAG], { [name]: undefined }, name],
    ] as const) {
      const out = cli([...argv], env(over));
      expect(out.status).toBe(1);
      expect(out.stderr).toContain(expected);
      expect(out.stderr).not.toContain('ECONNREFUSED');
      expectNoPassword(out.stdout + out.stderr);
    }
  });

  it('leaves the dev/CI seed refused in production (guard unchanged)', () => {
    const out = spawnSync(process.execPath, [join(ROOT, 'db/seed/seed.mjs')], {
      env: {
        ...process.env,
        ...env(),
        NODE_ENV: 'production',
      },
      encoding: 'utf8',
    });
    expect(out.status).not.toBe(0);
    expect(out.stderr).toContain('NODE_ENV=production');
  });
});

const adminUrl = process.env.ADMIN_DATABASE_URL;
if (process.env.CI && !adminUrl)
  throw new Error('Online seed tests require ADMIN_DATABASE_URL in CI');

describe.skipIf(!hasDb || !adminUrl)('online seed on its own database', () => {
  const database = `sa_online_seed_${randomBytes(4).toString('hex')}`;
  const dbUrl = (url: string) => {
    const u = new URL(url);
    u.pathname = `/${database}`;
    return u.toString();
  };
  let admin: Pool;
  let owner: Pool;
  // The CI database passwords contain `not_secret`, which the guard refuses: the run uses a copy of the
  // owner login with a random password of its own, created here and dropped at the end.
  const role = `${database}_owner`;
  const rolePassword = randomBytes(24).toString('hex');
  const seedEnv = () => {
    const u = new URL(dbUrl(ownerUrl!));
    u.username = role;
    u.password = rolePassword;
    return env({ OWNER_DATABASE_URL: u.toString() });
  };
  const count = async (table: string) =>
    (await owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl!, max: 1 });
    // Same lock as the other suites that run the migrator: it alters cluster-wide roles.
    await admin.query("select pg_advisory_lock(hashtext('retention_role_tests'))");
    try {
      await admin.query(`create database ${database} owner sa_owner`);
      execFileSync(process.execPath, ['db/tools/migrate.mjs'], {
        cwd: ROOT,
        stdio: 'pipe',
        env: {
          ...process.env,
          ADMIN_DATABASE_URL: dbUrl(adminUrl!),
          OWNER_DATABASE_URL: dbUrl(ownerUrl!),
          DATABASE_URL: dbUrl(appUrl!),
        },
      });
    } finally {
      await admin.query("select pg_advisory_unlock(hashtext('retention_role_tests'))");
    }
    await admin.query(`create role ${role} login password '${rolePassword}' in role sa_owner`);
    await admin.query(`grant connect on database ${database} to ${role}`);
    owner = new Pool({ connectionString: dbUrl(ownerUrl!) });
  }, 60_000);

  afterAll(async () => {
    await owner?.end();
    if (!admin) return;
    try {
      // Pool.end resolves before PostgreSQL has seen the connections close. Never FORCE: it kills a
      // closing client, whose 57P01 is then unhandled. A plain drop is retried until it succeeds.
      await vi.waitFor(() => admin.query(`drop database if exists ${database}`), { timeout: 5000 });
      await admin.query(`drop role if exists ${role}`);
    } finally {
      await admin.end();
    }
  }, 60_000);

  it('refuses a database that already holds data and changes nothing', async () => {
    await owner.query("insert into project(name) values ('already here')");
    const out = cli([FLAG], seedEnv());
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('đã có dữ liệu');
    expectNoPassword(out.stdout + out.stderr);
    expect(await count('project')).toBe(1);
    expect(await count('user_account')).toBe(0);
    await owner.query('delete from project');
  }, 30_000);

  it('seeds an empty database once, with the given passwords and none in the output', async () => {
    const out = cli([FLAG], seedEnv());
    expect(out.stderr).toBe('');
    expect(out.status).toBe(0);
    expectNoPassword(out.stdout);
    const { rows } = await owner.query<{ login_id: string; password_hash: string }>(
      // The payment gateway's system account has no password (PAY-01).
      "SELECT login_id, password_hash FROM user_account WHERE login_id <> 'system.payment_gateway' ORDER BY id",
    );
    expect(rows.map((r) => r.login_id)).toEqual(ACCOUNTS.map((a) => a.login));
    for (const row of rows) {
      const value = passwords[guard.passwordVariable(row.login_id)];
      expect(await verifyPassword(row.password_hash, value!)).toBe(true);
    }
    // PAY-01 Live demo (D-166): one small issued debt of an old period on the demo resident's unit, under the cap.
    const live = await owner.query<{
      code: string;
      amount: number;
      status: string;
      charge: number;
    }>(
      `SELECT u.code, r.amount_vnd::int AS amount, n.status,
              (SELECT SUM(amount_vnd)::int FROM ledger_entry l WHERE l.receivable_id = r.id) AS charge
         FROM receivable r JOIN unit u ON u.id = r.unit_id
         JOIN fee_notice_line l ON l.id = r.notice_line_id JOIN fee_notice n ON n.id = l.notice_id`,
    );
    expect(live.rows).toEqual([
      { code: seedData.RESIDENT_UNIT, amount: 20_000, status: 'issued', charge: 20_000 },
    ]);

    const again = cli([FLAG], seedEnv());
    expect(again.status).toBe(1);
    expect(again.stderr).toContain('đã có dữ liệu');
    expect(await count('user_account')).toBe(ACCOUNTS.length + 1);
  }, 60_000);
});
