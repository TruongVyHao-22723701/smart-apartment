import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { ProjectReader } from '../../src/modules/res';
import { Clock, FixedClock, JobWorker } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// Shared set-up for the S06-4 issue tests (policy, dead parent, bench): app, sessions, an approved batch.
const MINUTE = 60_000;
export const ORIGIN = 'http://localhost:5173';
const PASSWORD = ['mat-khau', 'phat-hanh-phi', '12345'].join('-');
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: [ORIGIN],
};

export interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

export interface FeeHarness {
  app: INestApplication;
  pool: Pool;
  owner: Pool;
  db: Kysely<DB>;
  clock: FixedClock;
  worker: JobWorker;
  project: string;
  periodId: string;
  tag: string;
  get: (s: Session, url: string) => request.Test;
  post: (s: Session, url: string, body?: object) => request.Test;
  newBuilding: (code: string) => Promise<string>;
  newSession: (role: string, building: string) => Promise<Session>;
  /** Runs jobs until none is due; advances the fixed clock by `stepMs` between rounds when work remains. */
  drain: (stepMs?: number, rounds?: number) => Promise<void>;
  /** Draft → submit → review → approve for a building whose units are already inserted. */
  approvedBatch: (building: string) => Promise<{ batchId: string; bql: Session }>;
  close: () => Promise<void>;
}

export async function startHarness(): Promise<FeeHarness> {
  const clock = new FixedClock(new Date('2026-11-05T03:00:00Z'));
  const tag = randomUUID().slice(0, 6);
  const pool = new Pool({ connectionString: appUrl, max: 12 });
  const owner = new Pool({ connectionString: ownerUrl });
  const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
  const project = String(
    (await owner.query(`INSERT INTO project (name) VALUES ('Dự án phát hành') RETURNING id`))
      .rows[0].id,
  );
  const buildings = new Set<string>();
  const periodId = String(
    (
      await owner.query(
        `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, kind, reading_locked_at)
         VALUES ($1, '2026-11', '2026-11-25', '2026-10-26', 'regular', now()) RETURNING id`,
        [project],
      )
    ).rows[0].id,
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
    .overrideProvider(ProjectReader)
    .useValue({
      onlyProject: async () => project,
      buildingsOf: async () => [...buildings],
      projectOfBuilding: async (_tx: unknown, b: string) =>
        buildings.has(b) ? project : undefined,
    })
    .compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(app);
  await app.init();
  const worker = app.get(JobWorker);

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const post = (s: Session, url: string, body: object = {}) =>
    http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .set('Idempotency-Key', randomUUID())
      .send(body);

  const newBuilding = async (code: string): Promise<string> => {
    const id = String(
      (
        await owner.query(
          `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa thử') RETURNING id`,
          [project, `${code}${tag}`],
        )
      ).rows[0].id,
    );
    buildings.add(id);
    return id;
  };

  const newSession = async (role: string, building: string): Promise<Session> => {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: await insertPerson(pool),
        login_id: loginId,
        password_hash: await hashPassword(PASSWORD),
        password_changed_at: new Date('2026-01-01T00:00:00Z'),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('role_assignment')
      .values({
        user_id: user.id,
        role_code: role,
        scope: 'building',
        building_id: building,
        unit_id: null,
        valid_from: new Date('2026-01-01T00:00:00Z'),
        granted_by: user.id,
      })
      .execute();
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: loginId, password: PASSWORD })
      .expect(200);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      userId: String(user.id),
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  };

  const drain = async (stepMs = 0, rounds = 400): Promise<void> => {
    for (let i = 0; i < rounds; i += 1) {
      if ((await worker.runOnce()) === 0) {
        if (stepMs === 0) return;
        clock.advance(stepMs);
        if ((await worker.runOnce()) === 0) return;
      }
    }
  };

  const approvedBatch = async (building: string) => {
    const acct = await newSession('ACCOUNTANT', building);
    const acct2 = await newSession('ACCOUNTANT', building);
    const bql = await newSession('BQL_HEAD', building);
    await owner.query(
      `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
       VALUES ('fee.mgmt.unit_price_vnd_per_m2', $1, '12500', 'decimal', '2026-01-01', $2),
              ('fee.due_days', $1, '15', 'int', '2026-01-01', $2)
       ON CONFLICT DO NOTHING`,
      [building, acct.userId],
    );
    const res = await post(acct, '/fee-notices/draft-batch', {
      period_id: periodId,
      building_id: building,
    }).expect(202);
    const batchId = String(res.body.batch_id);
    await drain();
    await post(acct, `/fee-batches/${batchId}/submit`).expect(200);
    await post(acct2, `/fee-batches/${batchId}/review`).expect(200);
    await post(bql, `/fee-batches/${batchId}/approve`).expect(200);
    return { batchId, bql };
  };

  return {
    app,
    pool,
    owner,
    db,
    clock,
    worker,
    project,
    periodId,
    tag,
    get,
    post,
    newBuilding,
    newSession,
    drain,
    approvedBatch,
    close: async () => {
      await app.close();
      await pool.end();
      await owner.end();
    },
  };
}
