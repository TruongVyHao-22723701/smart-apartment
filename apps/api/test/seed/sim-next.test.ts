import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import { insertDemoRich } from '../../../../db/seed/demo-rich.mjs';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import { insertNextPeriod, loadNext, seedNextMonth } from '../../../../db/seed/sim-next.mjs';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import { readCsv } from '../../../../db/seed/sim.mjs';

// DEMO-2: the staging-only "next month" loader (db/seed/sim-next.mjs) and the CSV of ml/sim/gen_next_month.py.
const ROOT = resolve(__dirname, '../../../..');
const OUT = join(ROOT, 'ml/sim/out');
const FLAG = '--confirm-synthetic-data=';
const dbPart = randomBytes(12).toString('hex');
const env = (origin: string) => ({
  APP_ORIGINS: origin,
  // Unreachable on purpose: a refusal must happen before any connection.
  OWNER_DATABASE_URL: `postgres://sa_owner:${dbPart}@127.0.0.1:1/x`,
});

describe('next month loader: guard and CSV', () => {
  it('runs online on a confirmed staging host only, before any connection', async () => {
    await expect(seedNextMonth([], env('https://staging.example.test'))).rejects.toThrow(
      /cờ xác nhận/,
    );
    await expect(
      seedNextMonth([`${FLAG}app.example.test`], env('https://app.example.test')),
    ).rejects.toThrow(/chỉ chạy trên staging/);
    await expect(
      seedNextMonth([`${FLAG}prod.example.test`], env('https://staging.example.test')),
    ).rejects.toThrow(/không khớp/);
    // a staging host passes the guard and reaches the connection (refused: port 1)
    await expect(
      seedNextMonth([`${FLAG}staging.example.test`], env('https://staging.example.test')),
    ).rejects.toThrow(/ECONNREFUSED|connect/i);
  });

  it('the shell wrapper refuses prod for next-month', () => {
    const out = spawnSync(
      'sh',
      [join(ROOT, 'ops/deploy/seed-online.sh'), 'prod', `${FLAG}x`, 'next-month'],
      {
        encoding: 'utf8',
        env: { ...process.env, SA_ROOT: join(ROOT, 'var/none') },
      },
    );
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('chỉ chạy trên staging');
  });

  it('adds 122 water rows and 120 electricity rows that continue each meter from 2026-11', () => {
    const next = loadNext(OUT);
    expect(next.water).toHaveLength(122);
    expect(next.elec).toHaveLength(120);
    const last = new Map<string, number>();
    for (const r of readCsv(OUT, 'water_reading') as Record<string, string>[]) {
      if (r.period_code === '2026-11')
        last.set(`${r.meter_kind}|${r.unit_code || r.building_code}`, Number(r.value_m3_x1000));
    }
    expect(last.size).toBe(122);
    for (const r of next.water as Record<string, string>[]) {
      const key = `${r.meter_kind}|${r.unit_code || r.building_code}`;
      expect(Number(r.value_m3_x1000)).toBe(last.get(key)! + Number(r.consumption_m3_x1000));
      expect(Number(r.consumption_m3_x1000)).toBeGreaterThanOrEqual(0);
    }
  });

  it('leaves the CSV of the first 24 periods byte for byte as published (SHA256SUMS)', () => {
    const sums = readFileSync(join(OUT, 'SHA256SUMS'), 'utf8').trim().split('\n');
    expect(sums.length).toBeGreaterThanOrEqual(11);
    for (const line of sums) {
      const [digest, name] = line.split('  ') as [string, string];
      const bytes = readFileSync(join(OUT, name));
      expect(createHash('sha256').update(bytes).digest('hex'), name).toBe(digest);
    }
  });
});

const adminUrl = process.env.ADMIN_DATABASE_URL;
if (process.env.CI && !adminUrl)
  throw new Error('Next-month loader tests require ADMIN_DATABASE_URL in CI');

describe.skipIf(!hasDb || !adminUrl)('next month loader on its own database', () => {
  const database = `sa_next_${randomBytes(4).toString('hex')}`;
  const dbUrl = (url: string) => {
    const u = new URL(url);
    u.pathname = `/${database}`;
    return u.toString();
  };
  let admin: Pool;
  let owner: Pool;
  const inTx = async <T>(fn: (c: pg.Client) => Promise<T>): Promise<T> => {
    const client = new pg.Client({ connectionString: dbUrl(ownerUrl!) });
    await client.connect();
    try {
      await client.query('BEGIN');
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      await client.end();
    }
  };
  const n = async (sql: string) => (await owner.query(sql)).rows[0].n as number;

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl!, max: 1 });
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
    execFileSync(process.execPath, ['db/seed/seed.mjs'], {
      cwd: ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        CI: 'true',
        SEED_QUIET: '1',
        OWNER_DATABASE_URL: dbUrl(ownerUrl!),
      },
    });
    owner = new Pool({ connectionString: dbUrl(ownerUrl!) });
  }, 120_000);

  afterAll(async () => {
    await owner?.end();
    if (!admin) return;
    try {
      await vi.waitFor(() => admin.query(`drop database if exists ${database}`), { timeout: 5000 });
    } finally {
      await admin.end();
    }
  }, 60_000);

  it('refuses a database without the demo-rich data', async () => {
    await expect(inTx((c) => insertNextPeriod(c, OUT))).rejects.toThrow(/demo-rich/);
  });

  it('adds period 2026-12 open and untouched by A3, once; a second run adds nothing', async () => {
    await inTx((c) => insertDemoRich(c));
    const flagsBefore = await n('select count(*)::int n from anomaly_flag');
    const first = (await inTx((c) => insertNextPeriod(c, OUT))) as {
      counts: Record<string, number>;
    };
    expect(first.counts).toEqual({
      meter_reading: 122,
      elec_reading_sim: 120,
      sim_anomaly_label: 2,
    });
    const period = await owner.query(
      "select id, reading_locked_at, readings_lock_requested_by, cutoff_date::text cutoff from billing_period where code='2026-12'",
    );
    expect(period.rows).toHaveLength(1);
    expect(period.rows[0].reading_locked_at).toBeNull();
    expect(period.rows[0].readings_lock_requested_by).toBeNull();
    expect(period.rows[0].cutoff).toBe('2026-12-25');
    const states = await owner.query(
      'select status, count(*)::int n from meter_reading where period_id=$1 group by status',
      [period.rows[0].id],
    );
    expect(states.rows).toEqual([{ status: 'recorded', n: 122 }]);
    expect(
      await n(
        'select count(*)::int n from meter_reading where prev_reading_id is null and period_id=' +
          period.rows[0].id,
      ),
    ).toBe(0);
    expect(await n('select count(*)::int n from anomaly_flag')).toBe(flagsBefore); // A3 runs after the lock, not here
    const second = (await inTx((c) => insertNextPeriod(c, OUT))) as { skipped: string };
    expect(second.skipped).toMatch(/đã có 122 chỉ số/);
    expect(
      await n('select count(*)::int n from meter_reading where period_id=' + period.rows[0].id),
    ).toBe(122);
  }, 180_000);
});
