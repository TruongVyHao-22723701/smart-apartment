import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { BQT_STEP_KEY, readBqtStep } from '../../src/approval-config';
import { type AuthConfig, hashPassword } from '../../src/auth';
import {
  type Actor,
  BqtStepFlag,
  InMemoryResidencyReader,
  PolicyService,
  SwitchBqtStepFlag,
} from '../../src/auth/policy';
import { ConfigMissingError } from '../../src/modules/cfg';
import {
  ApprovalSettingsPort,
  BqtSwitch,
  Clock,
  FixedClock,
  TxRunner,
  type TxContext,
} from '../../src/platform';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// D-018, D-134 (5): the optional BQT approval step follows an approved, effective-dated, PROJECT-level configuration
// value (`approval.bqt_step_enabled`); without one it is off (fail closed). Unlocks ClosedBqtStepFlag / BqtStepFlag.
const MINUTE = 60_000;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
const TX = {} as TxContext;

describe('BqtSwitch / SwitchBqtStepFlag / Policy (no database)', () => {
  const clock = new FixedClock(new Date('2026-11-13T03:00:00Z'));
  const runner = { run: <T>(fn: (t: TxContext) => Promise<T>) => fn(TX) } as unknown as TxRunner;
  const bqtRep: Actor = {
    userId: '7',
    personId: '70',
    assignments: [{ role: 'BQT_REP', scope: 'global', validFrom: '2026-01-01', validTo: null }],
  };

  it('is off until a reader is bound, binds once, and is off when the reader fails', async () => {
    const s = new BqtSwitch(clock);
    expect(await s.isOn(TX)).toBe(false);
    s.bind(() => Promise.resolve(true));
    expect(await s.isOn(TX)).toBe(true);
    expect(() => s.bind(() => Promise.resolve(false))).toThrow('already bound');
    const broken = new BqtSwitch(clock);
    broken.bind(() => Promise.reject(new Error('boom')));
    expect(await broken.isOn(TX)).toBe(false);
  });

  it('reuses a good answer for a few seconds, then reads again; an error is not cached', async () => {
    const c = new FixedClock(new Date('2026-11-13T03:00:00Z'));
    const s = new BqtSwitch(c);
    let value = true;
    let reads = 0;
    s.bind(() => {
      reads += 1;
      return Promise.resolve(value);
    });
    expect(await s.isOn(TX)).toBe(true);
    value = false;
    expect(await s.isOn(TX)).toBe(true); // still the cached answer
    expect(reads).toBe(1);
    c.set(new Date('2026-11-13T03:00:06Z'));
    expect(await s.isOn(TX)).toBe(false);
    expect(reads).toBe(2);
  });

  it('Policy: *_bqt actions are allowed to BQT_REP only while the switch is on', async () => {
    const s = new BqtSwitch(clock);
    const policy = new PolicyService(
      clock,
      new InMemoryResidencyReader(),
      new SwitchBqtStepFlag(s, runner),
    );
    const asked = () => policy.decide(bqtRep, 'adjustment.approve_bqt', { buildingId: '1' });
    expect(await asked()).toMatchObject({ effect: 'deny', reason: 'bqt_step_disabled' }); // not bound
    s.bind(() => Promise.resolve(true));
    expect((await asked()).effect).toBe('allow');
    expect((await policy.scopeFor(bqtRep, 'adjustment.approve_bqt')).kind).not.toBe('none');
  });

  it('Policy: a switch that reads off keeps every *_bqt action refused', async () => {
    const s = new BqtSwitch(clock);
    s.bind(() => Promise.resolve(false));
    const policy = new PolicyService(
      clock,
      new InMemoryResidencyReader(),
      new SwitchBqtStepFlag(s, runner),
    );
    expect(
      await policy.decide(bqtRep, 'fee_notice.approve_bqt', { buildingId: '1' }),
    ).toMatchObject({ effect: 'deny', reason: 'bqt_step_disabled' });
    expect(await policy.scopeFor(bqtRep, 'fee_notice.approve_bqt')).toEqual({ kind: 'none' });
  });

  it('the flag fails closed when its own transaction fails', async () => {
    const s = new BqtSwitch(clock);
    s.bind(() => Promise.resolve(true));
    const broken = { run: () => Promise.reject(new Error('pool')) } as unknown as TxRunner;
    expect(await new SwitchBqtStepFlag(s, broken).enabled()).toBe(false);
  });

  it('readBqtStep reads the project-level key at the business date; no value in force means off', async () => {
    const calls: unknown[][] = [];
    const config = {
      bool: (_tx: TxContext, key: string, date: string, building?: string | null) => {
        calls.push([key, date, building]);
        return Promise.resolve(true);
      },
    };
    expect(await readBqtStep(config, TX, '2026-11-13')).toBe(true);
    expect(calls).toEqual([[BQT_STEP_KEY, '2026-11-13', null]]);
    const missing = { bool: () => Promise.reject(new ConfigMissingError(BQT_STEP_KEY, 'd')) };
    expect(await readBqtStep(missing, TX, '2026-11-13')).toBe(false);
    const broken = { bool: () => Promise.reject(new Error('db down')) };
    await expect(readBqtStep(broken, TX, '2026-11-13')).rejects.toThrow('db down');
  });
});

describe.skipIf(!hasDb)(
  'BQT step switch from configuration (D-134 (5))',
  { timeout: 60_000 },
  () => {
    const clock = new FixedClock(new Date('2026-11-13T03:00:00Z'));
    const tag = randomUUID().slice(0, 6);
    let pool: Pool;
    let owner: Pool;
    let app: INestApplication;
    let tx: TxRunner;
    let settings: ApprovalSettingsPort;
    let flag: BqtStepFlag;
    let stray: string; // building with a building-level `true` that must not count (review M2)
    let plain: string;

    beforeAll(async () => {
      pool = new Pool({ connectionString: appUrl });
      owner = new Pool({ connectionString: ownerUrl });
      const project = String(
        (await owner.query(`INSERT INTO project (name) VALUES ('Dự án BQT') RETURNING id`)).rows[0]
          .id,
      );
      const building = async (code: string): Promise<string> =>
        String(
          (
            await owner.query(
              `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
              [project, `${code}${tag}`],
            )
          ).rows[0].id,
        );
      stray = await building('STR');
      plain = await building('PLN');
      const creator = String(
        (
          await owner.query(
            `INSERT INTO user_account (person_id, login_id, password_hash, password_changed_at)
           VALUES ($1, $2, $3, '2026-01-01') RETURNING id`,
            [
              await insertPerson(pool),
              `Test.${randomUUID().slice(0, 12)}`,
              await hashPassword('x'.repeat(14)),
            ],
          )
        ).rows[0].id,
      );
      await owner.query(
        `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
       VALUES ($1, $2, 'true', 'bool', '2026-11-01', $3)`,
        [BQT_STEP_KEY, stray, creator],
      );
      const moduleRef = await Test.createTestingModule({
        imports: [
          AppModule.forRoot({
            databaseUrl: appUrl!,
            logStream: new Writable({ write: (_c, _e, done) => done() }),
            auth: CONFIG,
          }),
        ],
      })
        .overrideProvider(Clock)
        .useValue(clock)
        .compile();
      app = moduleRef.createNestApplication({ bufferLogs: true });
      configureApp(app);
      await app.init();
      tx = app.get(TxRunner);
      settings = app.get(ApprovalSettingsPort);
      flag = app.get(BqtStepFlag);
    });
    afterAll(async () => {
      await app?.close();
      await pool?.end();
      await owner?.end();
    });

    it('the key exists in the catalogue: approved, project level', async () => {
      const { rows } = await owner.query(
        `SELECT requires_approval, scope_level FROM config_key WHERE param_key = $1`,
        [BQT_STEP_KEY],
      );
      expect(rows).toEqual([{ requires_approval: true, scope_level: 'project' }]);
    });

    it('with no project-level value the settings and the Policy flag agree: off, whatever the building', async () => {
      const read = (b: string | null) => tx.run((t) => settings.bqtStepEnabled(t, b));
      expect(await read(plain)).toBe(false);
      expect(await read(null)).toBe(false);
      // A stray building-level row cannot open the step in the approval service while Policy stays closed.
      expect(await read(stray)).toBe(false);
      expect(await flag.enabled()).toBe(false);
    });
  },
);
