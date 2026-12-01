import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Writable } from 'node:stream';
import { setTimeout as pause } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { FileAttachPort, FileRetentionHandler } from '../../src/files';
import { FileStorage } from '../../src/files/file-storage';
import { GateScanRetentionHandler } from '../../src/modules/qr/gate-scan-retention';
import {
  AuditService,
  Clock,
  FixedClock,
  JobScheduler,
  JobWorker,
  TxRunner,
} from '../../src/platform';
import { RetentionDatabase, RetentionRegistry } from '../../src/platform/retention';
import { RETENTION_URL } from '../../src/platform/retention/retention.database';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

const retentionUrl = process.env.RETENTION_DATABASE_URL;
const adminUrl = process.env.ADMIN_DATABASE_URL;
if (process.env.CI && (!retentionUrl || !adminUrl)) {
  throw new Error('Retention tests require RETENTION_DATABASE_URL and ADMIN_DATABASE_URL in CI');
}
// npm test runs in the API workspace, like the existing DB-backed suites.
const ROOT = resolve('../..');
const PASSWORD = ['retention', 'synthetic', '12345'].join('-');
const ORIGIN = 'http://localhost:5173';
const AUTH: AuthConfig = {
  sessionIdleMs: 30 * 60_000,
  sessionAbsoluteMs: 12 * 60 * 60_000,
  maxFailedLogins: 5,
  lockMs: 15 * 60_000,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: [ORIGIN],
};
const withDatabase = (url: string, database: string) => {
  const result = new URL(url);
  result.pathname = `/${database}`;
  return result.toString();
};
interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

function barrier() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Sweeping is intentionally database-wide: an isolated DB prevents deleting the fixtures of
// other suites (some use non-storage keys). No timers, real disk, real sa_retention login.
describe.skipIf(!hasDb || !retentionUrl || !adminUrl)(
  'retention job, FR-AUD-06 (T08-L0B-5)',
  { timeout: 60_000 },
  () => {
    const database = `retention_test_${randomUUID().replaceAll('-', '')}`;
    const storageDir = mkdtempSync(join(tmpdir(), 'sa-retention-'));
    let admin: Pool;
    let owner: Pool;
    let retention: Pool;
    let appRole: Pool;
    let superuser: Pool;
    let app: INestApplication;
    let clock: FixedClock;
    let actualNow: Date;
    let today: string;
    let storage: FileStorage;
    let handler: FileRetentionHandler;
    let worker: JobWorker;
    let sysadmin: Session;
    let head: Session;
    const http = () => request(app.getHttpServer());

    async function session(role: string): Promise<Session> {
      const login = `Ret.${randomUUID().slice(0, 12)}`;
      const person = await insertPerson(owner, 'Retention');
      const { rows } = await owner.query(
        'insert into user_account (person_id, login_id, password_hash, password_changed_at) values ($1,$2,$3,$4) returning id',
        [person, login, await hashPassword(PASSWORD), new Date(actualNow.getTime() - 60_000)],
      );
      const userId = String(rows[0].id);
      await owner.query(
        "insert into role_assignment (user_id,role_code,scope,valid_from,granted_by) values ($1,$2,'global',$3,$1)",
        [userId, role, new Date(actualNow.getTime() - 60_000)],
      );
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ login_id: login, password: PASSWORD })
        .expect(200);
      return {
        userId,
        csrf: res.body.csrf_token,
        cookie: ([] as string[])
          .concat(res.headers['set-cookie'] ?? [])
          .map((c) => c.split(';')[0])
          .join('; '),
      };
    }
    function enqueue(s = sysadmin, key: string = randomUUID()) {
      return http()
        .post('/api/v1/retention/run')
        .set('Origin', ORIGIN)
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf)
        .set('Idempotency-Key', key)
        .send({});
    }
    async function file(
      offset: number | null,
      deletedAt: Date | null = null,
      missing = false,
      purpose = 'meter_photo',
    ) {
      const key = await storage.write(Buffer.from('synthetic retention content'));
      if (missing) await storage.removeExpired(key);
      const { rows } = await owner.query(
        "insert into file_object (storage_key, sha256, mime_type, size_bytes, purpose, uploaded_by, retention_until, deleted_at) values ($1,$2,'image/jpeg',27,$7,$3,$4::date + $5::int,$6) returning id",
        [
          key,
          '0'.repeat(64),
          sysadmin.userId,
          offset === null ? null : today,
          offset ?? 0,
          deletedAt,
          purpose,
        ],
      );
      return { id: String(rows[0].id), key };
    }
    async function contentExists(key: string) {
      const stream = await storage.open(key);
      stream?.destroy();
      return Boolean(stream);
    }
    const row = async (id: string) =>
      (
        await owner.query('select deleted_at, retention_until::text from file_object where id=$1', [
          id,
        ])
      ).rows[0];
    const job = async (id: string) =>
      (
        await owner.query('select status,result,last_error,attempts from job_queue where id=$1', [
          id,
        ])
      ).rows[0];

    beforeAll(async () => {
      // The existing role suite briefly switches the cluster-wide role to NOLOGIN. Use the
      // same DB/session advisory lock around this suite's connections and its migration tool.
      admin = new Pool({ connectionString: adminUrl!, max: 1 });
      await admin.query("select pg_advisory_lock(hashtext('retention_role_tests'))");
      await admin.query(`create database ${database} owner sa_owner`);
      const env = {
        ...process.env,
        ADMIN_DATABASE_URL: withDatabase(adminUrl!, database),
        OWNER_DATABASE_URL: withDatabase(ownerUrl!, database),
        DATABASE_URL: withDatabase(appUrl!, database),
        RETENTION_DATABASE_URL: withDatabase(retentionUrl!, database),
      };
      // Same pinned migrations and credentials, separate database; do not reset the shared DB.
      execFileSync(process.execPath, ['db/tools/migrate.mjs'], { cwd: ROOT, env, stdio: 'pipe' });
      owner = new Pool({ connectionString: env.OWNER_DATABASE_URL });
      retention = new Pool({ connectionString: env.RETENTION_DATABASE_URL, max: 1 });
      appRole = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
      superuser = new Pool({ connectionString: env.ADMIN_DATABASE_URL, max: 1 });
      const { rows } = await owner.query(
        "select current_timestamp as instant, (current_timestamp at time zone 'Asia/Ho_Chi_Minh')::date::text as today",
      );
      actualNow = rows[0].instant;
      today = rows[0].today;
      clock = new FixedClock(actualNow);
      const module = await Test.createTestingModule({
        imports: [
          AppModule.forRoot({
            databaseUrl: env.DATABASE_URL,
            auth: AUTH,
            files: { storageDir },
            logStream: new Writable({ write: (_c, _e, done) => done() }),
          }),
        ],
      })
        .overrideProvider(Clock)
        .useValue(clock)
        .overrideProvider(RETENTION_URL)
        .useValue(env.RETENTION_DATABASE_URL)
        .compile();
      app = module.createNestApplication({ bufferLogs: true });
      configureApp(app);
      await app.init();
      storage = app.get(FileStorage);
      handler = app.get(FileRetentionHandler);
      worker = app.get(JobWorker);
      sysadmin = await session('SYSADMIN');
      head = await session('BQL_HEAD');
    }, 60_000);
    beforeEach(async () => {
      vi.restoreAllMocks();
      clock.set(actualNow);
      // Only this suite's isolated DB. Keep append-only audit rows for the tests below.
      await owner.query('delete from job_queue');
      // PAY statements are append-only; keep their retained file rather than bypass the guard.
      await owner.query(
        'delete from file_object where id not in (select file_id from statement_import)',
      );
    });
    afterAll(async () => {
      vi.restoreAllMocks();
      await app?.close();
      await Promise.all([owner?.end(), retention?.end(), appRole?.end(), superuser?.end()]);
      if (admin) {
        try {
          // Pool.end can resolve before the final TCP close reaches PostgreSQL. Never FORCE:
          // it can kill an ending client and emit an unhandled driver error containing config.
          for (let attempt = 0; ; attempt++) {
            try {
              await admin.query(`drop database if exists ${database}`);
              break;
            } catch (err) {
              if ((err as { code?: string }).code !== '55006' || attempt >= 39) throw err;
              await pause(50);
            }
          }
        } finally {
          await admin.end(); // also releases the role-test advisory lock
        }
      }
      if (!storageDir.startsWith(join(tmpdir(), 'sa-retention-')))
        throw new Error('Unexpected temporary path');
      rmSync(storageDir, { recursive: true, force: true });
    });

    it('enforces authentication, config.system, CSRF and Idempotency-Key', async () => {
      await http().post('/api/v1/retention/run').expect(401);
      await enqueue(head).expect(403);
      await enqueue(sysadmin, '').expect(400);
      await http()
        .post('/api/v1/retention/run')
        .set('Origin', ORIGIN)
        .set('Cookie', sysadmin.cookie)
        .set('Idempotency-Key', randomUUID())
        .send({})
        .expect(403);
      expect(
        (await owner.query("select count(*)::int n from job_queue where kind='retention.sweep'"))
          .rows[0].n,
      ).toBe(0);
    });

    it('replays a 202, runs asynchronously, audits and becomes a no-op on another run', async () => {
      const expired = await file(-1);
      const key = randomUUID();
      const first = await enqueue(sysadmin, key).expect(202);
      expect((await enqueue(sysadmin, key).expect(202)).body).toEqual(first.body);
      expect((await row(expired.id)).deleted_at).toBeNull();
      expect(
        (await owner.query("select count(*)::int n from job_queue where kind='retention.sweep'"))
          .rows[0].n,
      ).toBe(1);
      await worker.runOnce();
      expect(await job(first.body.job_id)).toMatchObject({
        status: 'done',
        result: { marked: 1, removed: 1, handlers: 2 },
      });
      const audits = await owner.query(
        "select actor_user_id, after_data from audit_log where action='retention.run' and object_id=$1 order by id",
        [first.body.job_id],
      );
      expect(audits.rows).toEqual([
        { actor_user_id: sysadmin.userId, after_data: { phase: 'started' } },
        {
          actor_user_id: sysadmin.userId,
          after_data: { phase: 'completed', marked: 1, removed: 1, handlers: 2 },
        },
      ]);
      expect(await contentExists(expired.key)).toBe(false);
      await http()
        .get(`/api/v1/jobs/${first.body.job_id}`)
        .set('Cookie', sysadmin.cookie)
        .expect(200);
      await http().get(`/api/v1/jobs/${first.body.job_id}`).set('Cookie', head.cookie).expect(404);
      const second = await enqueue().expect(202);
      await worker.runOnce();
      expect(await job(second.body.job_id)).toMatchObject({
        status: 'done',
        result: { marked: 0, removed: 0 },
      });
    });

    it('matches the DB boundary: today/yesterday expire; future and NULL deadlines stay', async () => {
      const yesterday = await file(-1);
      const due = await file(0);
      const future = await file(1);
      const indefinite = await file(null);
      const futureTombstone = await file(-1, new Date(actualNow.getTime() + 86_400_000));
      const result = await handler.sweep(app.get(RetentionDatabase).cutoff());
      expect(result).toEqual({ marked: 2, removed: 2 });
      for (const f of [yesterday, due]) {
        expect((await row(f.id)).deleted_at).toEqual(actualNow);
        expect(await contentExists(f.key)).toBe(false);
      }
      for (const f of [future, indefinite]) expect((await row(f.id)).deleted_at).toBeNull();
      for (const f of [future, indefinite, futureTombstone])
        expect(await contentExists(f.key)).toBe(true);
    });

    it('keeps a PAY statement claimed while a sweep runs, including after commit (R2)', async () => {
      const f = await file(-1, null, false, 'statement');
      const project = (
        await owner.query("insert into project(name) values ('Retention') returning id")
      ).rows[0].id;
      const building = (
        await owner.query(
          "insert into building(project_id,code,name) values ($1,$2,'Retention') returning id",
          [project, randomUUID().slice(0, 12)],
        )
      ).rows[0].id;
      const locked = barrier();
      const release = barrier();
      const claim = app.get(TxRunner).run(async (tx) => {
        await app.get(FileAttachPort).claim(tx, {
          fileId: f.id,
          callerId: sysadmin.userId,
          purpose: 'statement',
          buildingId: String(building),
        });
        await tx.db
          .insertInto('statement_import')
          .values({ file_id: f.id, building_id: String(building), imported_by: sysadmin.userId })
          .execute();
        locked.resolve();
        await release.promise;
      });
      try {
        await locked.promise;
        expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
          marked: 0,
          removed: 0,
        });
      } finally {
        release.resolve();
        await claim;
      }
      expect(await row(f.id)).toMatchObject({ retention_until: null, deleted_at: null });
      expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
        marked: 0,
        removed: 0,
      });
      expect(await contentExists(f.key)).toBe(true);
    });

    it('restores the deadline if the transaction that claimed a file rolls back', async () => {
      const f = await file(0);
      await expect(
        app.get(TxRunner).run(async (tx) => {
          await app.get(FileAttachPort).claim(tx, {
            fileId: f.id,
            callerId: sysadmin.userId,
            purpose: 'meter_photo',
            buildingId: null,
          });
          throw new Error('synthetic consuming insert failure');
        }),
      ).rejects.toThrow('synthetic consuming insert failure');
      expect((await row(f.id)).retention_until).toBe(today);
      expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
        marked: 1,
        removed: 1,
      });
    });

    function holdFirstSweep() {
      const locked = barrier();
      const release = barrier();
      const database = app.get(RetentionDatabase);
      const run = database.run.bind(database);
      vi.spyOn(database, 'run').mockImplementationOnce((cutoff, work) =>
        run(cutoff, async (client) => {
          const value = await work(client);
          locked.resolve();
          await release.promise;
          return value;
        }),
      );
      return { locked, release };
    }

    it('rejects a claim waiting behind the sweep that already marked its file (R2)', async () => {
      const f = await file(0);
      const gate = holdFirstSweep();
      const sweep = handler.sweep(app.get(RetentionDatabase).cutoff());
      await gate.locked.promise;
      const claim = app.get(TxRunner).run(async (tx) => {
        await sql`set local application_name = 'retention_claim_race'`.execute(tx.db);
        return app.get(FileAttachPort).claim(tx, {
          fileId: f.id,
          callerId: sysadmin.userId,
          purpose: 'meter_photo',
          buildingId: null,
        });
      });
      const outcome = expect(claim).rejects.toMatchObject({ status: 404 });
      try {
        await vi.waitFor(async () => {
          const waiting = await admin.query(
            "select 1 from pg_stat_activity where application_name='retention_claim_race' and wait_event_type='Lock'",
          );
          expect(waiting.rowCount).toBe(1);
        });
      } finally {
        gate.release.resolve();
        await outcome;
        await sweep;
      }
      expect(await sweep).toEqual({ marked: 1, removed: 1 });
      expect(await contentExists(f.key)).toBe(false);
    });

    it('two overlapping sweeps skip locked rows and mark/unlink exactly once (R5)', async () => {
      const f = await file(0);
      const gate = holdFirstSweep();
      const first = handler.sweep(app.get(RetentionDatabase).cutoff());
      try {
        await gate.locked.promise;
        expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
          marked: 0,
          removed: 0,
        });
      } finally {
        gate.release.resolve();
      }
      expect(await first).toEqual({ marked: 1, removed: 1 });
      expect((await row(f.id)).deleted_at).toEqual(actualNow);
      expect(await contentExists(f.key)).toBe(false);
      expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
        marked: 0,
        removed: 0,
      });
    });

    it('uses Clock for selection and refuses a future business date before marking', async () => {
      const due = await file(0);
      clock.set(new Date(actualNow.getTime() - 86_400_000));
      expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
        marked: 0,
        removed: 0,
      });
      clock.set(new Date(actualNow.getTime() + 2 * 86_400_000));
      await expect(handler.sweep(app.get(RetentionDatabase).cutoff())).rejects.toMatchObject({
        code: 'RETENTION_CLOCK_AHEAD',
      });
      expect((await row(due.id)).deleted_at).toBeNull();
      expect(await contentExists(due.key)).toBe(true);
    });

    it('retries unlink failures from committed tombstones without marking twice', async () => {
      const expired = await file(-1);
      const remove = vi
        .spyOn(storage, 'removeExpired')
        .mockRejectedValueOnce(
          Object.assign(new Error('synthetic private path'), { code: 'EACCES' }),
        );
      const res = await enqueue().expect(202);
      await worker.runOnce();
      expect(await job(res.body.job_id)).toMatchObject({
        status: 'queued',
        last_error: 'Error EACCES',
        attempts: 1,
      });
      expect((await row(expired.id)).deleted_at).toEqual(actualNow);
      expect(await contentExists(expired.key)).toBe(true);
      remove.mockRestore();
      await owner.query('update job_queue set run_at=$1 where id=$2', [actualNow, res.body.job_id]);
      await worker.runOnce();
      expect(await job(res.body.job_id)).toMatchObject({
        status: 'done',
        result: { marked: 0, removed: 1 },
        attempts: 2,
      });
      expect(await contentExists(expired.key)).toBe(false);
    });

    it('does not touch files when recording the durable start audit fails', async () => {
      const expired = await file(-1);
      vi.spyOn(app.get(AuditService), 'record').mockRejectedValueOnce(
        new Error('synthetic audit failure'),
      );
      const res = await enqueue().expect(202);
      await worker.runOnce();
      expect(await job(res.body.job_id)).toMatchObject({ status: 'queued' });
      expect((await row(expired.id)).deleted_at).toBeNull();
      expect(await contentExists(expired.key)).toBe(true);
    });

    it('keeps the start audit and safely resumes if completion audit fails after unlink', async () => {
      const expired = await file(-1);
      const audit = app.get(AuditService);
      const record = audit.record.bind(audit);
      vi.spyOn(audit, 'record').mockImplementation(async (tx, entry) => {
        if (entry.action === 'retention.run' && entry.after?.phase === 'completed')
          throw new Error('synthetic completion failure');
        await record(tx, entry);
      });
      const res = await enqueue().expect(202);
      await worker.runOnce();
      expect(await job(res.body.job_id)).toMatchObject({ status: 'queued' });
      expect(await contentExists(expired.key)).toBe(false);
      expect(
        (
          await owner.query(
            "select after_data from audit_log where action='retention.run' and object_id=$1",
            [res.body.job_id],
          )
        ).rows,
      ).toEqual([{ after_data: { phase: 'started' } }]);
      vi.restoreAllMocks();
      await owner.query('update job_queue set run_at=$1 where id=$2', [actualNow, res.body.job_id]);
      await worker.runOnce();
      expect(await job(res.body.job_id)).toMatchObject({
        status: 'done',
        result: { marked: 0, removed: 0 },
      });
    });

    it('advances past a full page of missing files and marks more than one batch', async () => {
      for (let n = 0; n < 100; n++) await file(-1, actualNow, true);
      const expired = [];
      for (let n = 0; n < 101; n++) expired.push(await file(-1));
      expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
        marked: 101,
        removed: 101,
      });
      expect(await contentExists(expired[100]!.key)).toBe(false);
      expect(await handler.sweep(app.get(RetentionDatabase).cutoff())).toEqual({
        marked: 0,
        removed: 0,
      });
    });

    it('deduplicates the daily Vietnam slot and records the system actor', async () => {
      const scheduler = app.get(JobScheduler);
      await scheduler.tickOnce();
      await scheduler.tickOnce();
      const jobs = await owner.query(
        "select id,dedupe_key,payload->>'requested_by' as requested_by from job_queue where kind='retention.sweep'",
      );
      expect(jobs.rows).toHaveLength(1);
      expect(jobs.rows[0].dedupe_key).toMatch(/^cron:retention\.sweep:/);
      expect(jobs.rows[0].requested_by).toBeNull();
      await worker.runOnce();
      expect(
        (
          await owner.query(
            "select actor_user_id from audit_log where action='retention.run' and object_id=$1",
            [jobs.rows[0].id],
          )
        ).rows,
      ).toEqual([{ actor_user_id: null }, { actor_user_id: null }]);
    });

    it('fails closed for a missing connection and rejects a privileged URL', () => {
      const missing = new RetentionDatabase(undefined, clock);
      expect(() => missing.requireConfigured()).toThrow('Chưa cấu hình');
      expect(() => new RetentionDatabase(ownerUrl!, clock)).toThrow('must use sa_retention');
    });

    it('never removes a path outside storage', async () => {
      await expect(storage.removeExpired('../escape')).rejects.toThrow('invalid storage key');
    });

    /** SQL for the instant 12 calendar months (Vietnam time) before `instant`, shifted by `shift`. */
    const monthsBefore = (instant: string, shift: string) =>
      `(((${instant} at time zone 'Asia/Ho_Chi_Minh') - interval '12 months') at time zone 'Asia/Ho_Chi_Minh') + ${shift}::interval`;
    async function gate() {
      const project = (
        await owner.query("insert into project(name) values ('Scan retention') returning id")
      ).rows[0].id;
      const building = (
        await owner.query(
          "insert into building(project_id,code,name) values ($1,$2,'Scan retention') returning id",
          [project, randomUUID().slice(0, 12)],
        )
      ).rows[0].id;
      const id = (
        await owner.query(
          "insert into gate(building_id,code,name) values ($1,$2,'Gate') returning id",
          [building, randomUUID().slice(0, 12)],
        )
      ).rows[0].id;
      return [id, building, sysadmin.userId];
    }
    const insertScan = `insert into gate_scan_log (gate_id,building_id,guard_user_id,direction,result,occurred_at)
      values ($1,$2,$3,'out','recorded_out',`;
    const state = (work: Promise<unknown>) =>
      work.then(
        () => undefined,
        (err: { code?: string }) => err.code,
      );
    const auditState = async () =>
      (await owner.query('select count(*)::int n, max(id)::text last from audit_log')).rows[0];

    it('deletes only gate scans older than 12 months, not the audit log (FR-AUD-06, FR-QR-11)', async () => {
      const ids = await gate();
      // The app clock runs one hour behind the DB, so the exact boundary is decided by the Clock.
      const instant = new Date(actualNow.getTime() - 3_600_000);
      const scan = async (shift: string) =>
        String(
          (
            await owner.query(
              `${insertScan}${monthsBefore('$4::timestamptz', '$5')}) returning id`,
              [...ids, instant, shift],
            )
          ).rows[0].id,
        );
      await scan('-30 days');
      await scan('-1 second');
      const exact = await scan('0 seconds');
      const after = await scan('1 second');
      const recent = await scan('11 months');
      const left = async () =>
        (
          await owner.query('select id from gate_scan_log where gate_id=$1 order by id', [ids[0]])
        ).rows.map((r) => String(r.id));
      const audits = await auditState();
      clock.set(instant);
      const scans = app.get(GateScanRetentionHandler);
      const cutoff = app.get(RetentionDatabase).cutoff();
      expect(await scans.sweep(cutoff)).toEqual({ marked: 0, removed: 2 });
      expect(await left()).toEqual([exact, after, recent]);
      expect(await scans.sweep(cutoff)).toEqual({ marked: 0, removed: 0 });
      expect(await left()).toEqual([exact, after, recent]);
      expect(await auditState()).toEqual(audits);
    });

    it('keeps rows the DB clock still protects when the app clock is slightly ahead', async () => {
      const ids = await gate();
      const { rows } = await owner.query(
        `${insertScan}${monthsBefore('now()', "'30 seconds'")}) returning id`,
        ids,
      );
      clock.set(new Date(actualNow.getTime() + 60_000));
      const cutoff = app.get(RetentionDatabase).cutoff();
      // A one-minute shift across Vietnam midnight is refused by the date guard instead.
      if (cutoff.today !== today) return;
      await app.get(GateScanRetentionHandler).sweep(cutoff);
      expect(
        (await owner.query('select 1 from gate_scan_log where id=$1', [rows[0].id])).rowCount,
      ).toBe(1);
    });

    it('guards gate_scan_log in the DB: only sa_retention, only DELETE, only old rows', async () => {
      const ids = await gate();
      const scan = async (shift: string) =>
        String(
          (
            await owner.query(`${insertScan}${monthsBefore('now()', '$4')}) returning id`, [
              ...ids,
              shift,
            ])
          ).rows[0].id,
        );
      const old = await scan('-1 day');
      const young = await scan('1 day');
      const remove = (pool: Pool, id: string) =>
        state(pool.query('delete from gate_scan_log where id=$1', [id]));
      const touch = (pool: Pool) =>
        state(pool.query('update gate_scan_log set occurred_at=now() where id=$1', [old]));
      expect(await remove(retention, young)).toBe('23001');
      expect(await remove(owner, old)).toBe('23001');
      expect(await remove(appRole, old)).toBe('42501');
      expect(await touch(retention)).toBe('42501');
      expect(await touch(owner)).toBe('23001');
      expect(await state(retention.query('delete from audit_log'))).toBe('42501');
      expect(await remove(retention, old)).toBeUndefined();

      // Exact boundary of the trigger: one transaction, so insert and delete share now().
      const client = await superuser.connect();
      try {
        for (const [shift, expected] of [
          ['0 seconds', '23001'],
          ['-1 microsecond', undefined],
        ] as const) {
          await client.query('begin');
          const { rows } = await client.query(
            `${insertScan}${monthsBefore('now()', '$4')}) returning id`,
            [...ids, shift],
          );
          await client.query('set local role sa_retention');
          expect(
            await state(client.query('delete from gate_scan_log where id=$1', [rows[0].id])),
          ).toBe(expected);
          await client.query('rollback');
        }
      } finally {
        client.release();
      }
    });

    it('gives a claimed meter photo 12 months, then removes its content (FR-AUD-06, D-127)', async () => {
      const photo = await file(1);
      const kept = await file(1, null, false, 'evidence');
      // 17:30 UTC is already the next day in Vietnam.
      clock.set(new Date(`${today}T17:30:00Z`));
      await app.get(TxRunner).run(async (tx) => {
        const port = app.get(FileAttachPort);
        const base = { callerId: sysadmin.userId, buildingId: null };
        await port.claim(tx, {
          ...base,
          fileId: photo.id,
          purpose: 'meter_photo',
          retainMonths: 12,
        });
        await port.claim(tx, { ...base, fileId: kept.id, purpose: 'evidence' });
      });
      // Claimed on day today+1 (not at midnight): kept to the same day next year, removable the day after.
      const expected = (
        await owner.query("select (($1::date + 1 + interval '12 months')::date + 1)::text d", [
          today,
        ])
      ).rows[0].d;
      expect((await row(photo.id)).retention_until).toBe(expected);
      expect((await row(kept.id)).retention_until).toBeNull();
      // The DB guard compares with its real date, so move the stored deadline instead of the clock.
      clock.set(actualNow);
      const sweep = () => handler.sweep(app.get(RetentionDatabase).cutoff());
      const due = (offset: number) =>
        owner.query('update file_object set retention_until=$2::date + $3::int where id=$1', [
          photo.id,
          today,
          offset,
        ]);
      await due(1);
      expect(await sweep()).toEqual({ marked: 0, removed: 0 });
      expect(await contentExists(photo.key)).toBe(true);
      await due(0);
      expect(await sweep()).toEqual({ marked: 1, removed: 1 });
      expect(await contentExists(photo.key)).toBe(false);
      expect(await contentExists(kept.key)).toBe(true);
    });

    it('supports another data owner without importing it into platform', async () => {
      const registry = new RetentionRegistry();
      const sweep = vi.fn().mockResolvedValue({ marked: 0, removed: 3 });
      registry.register({ kind: 'future_scan', sweep });
      expect(() => registry.register({ kind: 'future_scan', sweep })).toThrow('duplicate');
      const cutoff = app.get(RetentionDatabase).cutoff();
      expect(await registry.sweep(cutoff)).toEqual({ marked: 0, removed: 3, handlers: 1 });
      expect(sweep).toHaveBeenCalledWith(cutoff);
    });
  },
);
