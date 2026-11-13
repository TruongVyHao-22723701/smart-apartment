import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { MASKED, maskAuditData } from '../../src/modules/ops/ops.common';
import { toCsv } from '../../src/modules/ops/report.service';
import { ApprovalSettingsPort, Clock, FixedClock } from '../../src/platform';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

const ORIGIN = 'http://localhost:5173';
const adminUrl = process.env.ADMIN_DATABASE_URL;
if (process.env.CI && !adminUrl) throw new Error('Ops tests require ADMIN_DATABASE_URL in CI');
const PASSWORD = ['ops-report', 'synthetic', '12345'].join('-');
const AUTH: AuthConfig = {
  sessionIdleMs: 30 * 60_000,
  sessionAbsoluteMs: 12 * 60 * 60_000,
  maxFailedLogins: 5,
  lockMs: 900_000,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: [ORIGIN],
};
interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe('toCsv (FR-AUD-05)', () => {
  it('starts with a BOM, quotes commas and neutralises formulas', () => {
    const csv = toCsv({
      columns: ['building_id', 'category'],
      rows: [
        { building_id: '1', category: '=SUM(A1)' },
        { building_id: '2', category: 'a,"b"' },
      ],
    });
    expect(csv.startsWith('﻿building_id,category\r\n')).toBe(true);
    expect(csv).toContain("1,'=SUM(A1)");
    expect(csv).toContain('2,"a,""b"""');
  });

  it('also neutralises the full-width formula characters (review L5)', () => {
    const csv = toCsv({
      columns: ['a', 'b', 'c'],
      rows: [{ a: '＝1+1', b: '＠x', c: '－2' }],
    });
    expect(csv).toContain("'＝1+1,'＠x,'－2");
  });
});

describe('maskAuditData (review L4)', () => {
  it('hides values under personal-data keys at any depth and keeps ids and statuses', () => {
    expect(
      maskAuditData({
        status: 'ok',
        unit_id: 7,
        guest_phone: '0900000000',
        nested: [{ Email: 'a@b.test', plate_no: '59A-12345', amount: 5 }],
        owner: { full_name: 'X' },
        payer_name: 'Y',
        guestPhone: '0911',
      }),
    ).toEqual({
      status: 'ok',
      unit_id: 7,
      guest_phone: MASKED,
      nested: [{ Email: MASKED, plate_no: MASKED, amount: 5 }],
      owner: { full_name: MASKED },
      payer_name: MASKED,
      guestPhone: MASKED,
    });
  });
});

describe.skipIf(!hasDb || !adminUrl)(
  'ops: reports and audit log (FR-AUD-01…05, 07; NT-I4)',
  { timeout: 60_000 },
  () => {
    let app: INestApplication;
    let admin: Pool;
    const database = `ops_${randomUUID().replaceAll('-', '')}`;
    let owner: Pool;
    let buildingA: string;
    let buildingB: string;
    let accountant: Session;
    let tech: Session;
    let bqt: Session;
    let head: Session;
    let headB: Session;
    let guard: Session;
    const clock = new FixedClock(new Date('2026-11-10T17:30:00Z'));
    const http = () => request(app.getHttpServer());
    const get = (s: Session, path: string) => http().get(`/api/v1${path}`).set('Cookie', s.cookie);
    const mutate = (method: 'post' | 'patch' | 'delete', s: Session, path: string) =>
      http()
        [method](`/api/v1${path}`)
        .set('Cookie', s.cookie)
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', s.csrf);
    const post = (s: Session, path: string, body: object = {}, key: string = randomUUID()) =>
      mutate('post', s, path).set('Idempotency-Key', key).send(body);
    const audit = async (building: string | null, action: string) =>
      String(
        (
          await owner.query(
            "insert into audit_log(action, object_type, object_id, building_id, reason) values ($1,'sample',1,$2,'seed') returning id",
            [action, building],
          )
        ).rows[0].id,
      );
    const stored = async (id: string) =>
      (await owner.query('select * from audit_log where id=$1', [id])).rows[0];

    async function session(assignments: { role: string; building?: string }[]): Promise<Session> {
      const person = await insertPerson(owner);
      const login = `Ops.${randomUUID().slice(0, 12)}`;
      const { rows } = await owner.query(
        'insert into user_account(person_id,login_id,password_hash,password_changed_at) values ($1,$2,$3,$4) returning id',
        [person, login, await hashPassword(PASSWORD), '2026-01-01'],
      );
      const userId = String(rows[0].id);
      for (const a of assignments)
        await owner.query(
          "insert into role_assignment(user_id,role_code,scope,building_id,valid_from,granted_by) values ($1,$2,$3,$4,'2026-01-01',$1)",
          [userId, a.role, a.building ? 'building' : 'global', a.building ?? null],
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

    beforeAll(async () => {
      const dbUrl = (url: string) => {
        const u = new URL(url);
        u.pathname = `/${database}`;
        return u.toString();
      };
      admin = new Pool({ connectionString: adminUrl!, max: 1 });
      await admin.query("select pg_advisory_lock(hashtext('retention_role_tests'))");
      try {
        await admin.query(`create database ${database} owner sa_owner`);
        execFileSync(process.execPath, ['db/tools/migrate.mjs'], {
          cwd: resolve('../..'),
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
      owner = new Pool({ connectionString: dbUrl(ownerUrl!) });
      const project = (await owner.query("insert into project(name) values ('Ops') returning id"))
        .rows[0].id;
      const b = await owner.query(
        "insert into building(project_id,code,name) values ($1,'A','Ops A'),($1,'B','Ops B') returning id",
        [project],
      );
      buildingA = String(b.rows[0].id);
      buildingB = String(b.rows[1].id);
      const period = (
        await owner.query(
          "insert into billing_period(project_id,code,cutoff_date,period_start,kind) values ($1,'2026-11','2026-11-25','2026-10-26','regular') returning id",
          [project],
        )
      ).rows[0].id;
      const module = await Test.createTestingModule({
        imports: [
          AppModule.forRoot({
            databaseUrl: dbUrl(appUrl!),
            auth: AUTH,
            logStream: new Writable({ write: (_c, _e, done) => done() }),
          }),
        ],
      })
        .overrideProvider(Clock)
        .useValue(clock)
        .overrideProvider(ApprovalSettingsPort)
        .useValue({ separationOfDuties: async () => false, bqtStepEnabled: async () => true })
        .compile();
      app = module.createNestApplication();
      configureApp(app);
      await app.init();
      accountant = await session([{ role: 'ACCOUNTANT', building: buildingA }]);
      tech = await session([{ role: 'TECH', building: buildingA }]);
      bqt = await session([{ role: 'BQT_REP' }]);
      head = await session([{ role: 'BQL_HEAD', building: buildingA }]);
      headB = await session([{ role: 'BQL_HEAD', building: buildingB }]);
      guard = await session([{ role: 'GUARD', building: buildingA }]);
      // AS-08 data: one missing reading in building A, none in B.
      const meter = (
        await owner.query(
          "insert into meter(building_id,kind,serial_no) values ($1,'master','ops-1') returning id",
          [buildingA],
        )
      ).rows[0].id;
      await owner.query(
        "insert into meter_reading(meter_id,period_id,building_id,status,reading_kind,measured_on,source,recorded_by) values ($1,$2,$3,'missing','period_close','2026-11-25','simulated',$4)",
        [meter, period, buildingA, accountant.userId],
      );
    }, 60_000);
    afterAll(async () => {
      vi.restoreAllMocks();
      await app?.close();
      await owner?.end();
      if (admin) {
        try {
          await vi.waitFor(() => admin.query(`drop database if exists ${database}`), {
            timeout: 5000,
          });
        } finally {
          await admin.end();
        }
      }
    }, 60_000);

    describe('reports (FR-AUD-03/04)', () => {
      it('accountant reads every report in full; the anomaly report counts the missing reading', async () => {
        for (const name of ['debt-aging-summary', 'overdue-tickets', 'overdue-maintenance'])
          await get(accountant, `/reports/${name}`).expect(200);
        const res = await get(accountant, '/reports/meter-anomalies').expect(200);
        expect(res.body.detail).toBe('full');
        expect(res.body.as_of).toBe('2026-11-11');
        expect(res.body.rows).toEqual([
          expect.objectContaining({
            building_id: buildingA,
            period_code: '2026-11',
            missing_reading: 1,
          }),
        ]);
        expect(res.body.totals.missing_reading).toBe(1);
      });

      it('technician sees the operational reports only', async () => {
        await get(tech, '/reports/overdue-tickets').expect(200);
        await get(tech, '/reports/overdue-maintenance').expect(200);
        await get(tech, '/reports/debt-aging-summary').expect(403);
        await get(tech, '/reports/meter-anomalies').expect(403);
      });

      it('BQT gets totals per building without the period split (BR-784)', async () => {
        const res = await get(bqt, '/reports/meter-anomalies').expect(200);
        expect(res.body.detail).toBe('summary');
        expect(res.body.columns).not.toContain('period_code');
        expect(res.body.rows).toEqual([expect.objectContaining({ building_id: buildingA })]);
        await get(bqt, '/reports/debt-aging-summary').expect(200);
      });

      it('other roles are refused; scope and names are enforced', async () => {
        await get(guard, '/reports/meter-anomalies').expect(403);
        await get(accountant, '/reports/nope').expect(404);
        const other = await get(
          accountant,
          `/reports/meter-anomalies?building_id=${buildingB}`,
        ).expect(200);
        expect(other.body.rows).toEqual([]);
        await get(accountant, '/reports/meter-anomalies?building_id=abc').expect(400);
      });

      it('a person who is BQT everywhere and accountant in one building gets detail there only (review L1)', async () => {
        const periodId = String(
          (await owner.query('select id from billing_period limit 1')).rows[0].id,
        );
        const meterB = (
          await owner.query(
            "insert into meter(building_id,kind,serial_no) values ($1,'master','ops-2') returning id",
            [buildingB],
          )
        ).rows[0].id;
        await owner.query(
          "insert into meter_reading(meter_id,period_id,building_id,status,reading_kind,measured_on,source,recorded_by) values ($1,$2,$3,'missing','period_close','2026-11-25','simulated',$4)",
          [meterB, periodId, buildingB, accountant.userId],
        );
        const mixed = await session([
          { role: 'BQT_REP' },
          { role: 'ACCOUNTANT', building: buildingA },
        ]);
        const res = await get(mixed, '/reports/meter-anomalies').expect(200);
        expect(res.body.columns).toContain('period_code');
        expect(res.body.rows).toEqual([
          expect.objectContaining({
            building_id: buildingA,
            period_code: '2026-11',
            missing_reading: 1,
          }),
          expect.objectContaining({ building_id: buildingB, period_code: '*', missing_reading: 1 }),
        ]);
        expect(res.body.totals.missing_reading).toBe(2);
        // Asking for the other building by id does not unlock its split either.
        const only = await get(mixed, `/reports/meter-anomalies?building_id=${buildingB}`).expect(
          200,
        );
        expect(only.body.rows).toEqual([expect.objectContaining({ period_code: '*' })]);
      });

      it('counts refused lower readings as an anomaly (AS-08)', async () => {
        const periodId = String(
          (await owner.query('select id from billing_period limit 1')).rows[0].id,
        );
        await owner.query(
          "insert into audit_log(action, object_type, object_id, building_id, after_data) values ('meter_reading.decrease_blocked','meter',1,$1,$2::jsonb)",
          [buildingA, JSON.stringify({ period_id: periodId, value_m3_x1000: 1 })],
        );
        const res = await get(accountant, '/reports/meter-anomalies').expect(200);
        expect(res.body.columns).toContain('blocked_decrease');
        expect(res.body.rows).toEqual([
          expect.objectContaining({
            building_id: buildingA,
            blocked_decrease: 1,
            missing_reading: 1,
          }),
        ]);
      });
    });

    describe('export (FR-AUD-05)', () => {
      it('accountant downloads CSV, audited; technician and BQT cannot', async () => {
        const res = await post(accountant, '/reports/meter-anomalies/export').expect(200);
        expect(res.headers['content-type']).toContain('text/csv');
        expect(res.headers['content-disposition']).toContain('meter-anomalies-2026-11-11.csv');
        expect(res.text.startsWith('﻿')).toBe(true);
        expect(res.text).toContain('building_id,period_code,missing_reading');
        const logged = await owner.query(
          "select actor_user_id::text as a from audit_log where action='report.export'",
        );
        expect(logged.rows).toHaveLength(1);
        expect(logged.rows[0].a).toBe(accountant.userId);
        await post(tech, '/reports/overdue-tickets/export').expect(403);
        await post(bqt, '/reports/meter-anomalies/export').expect(403);
        await post(accountant, '/reports/nope/export').expect(404);
      });
    });

    describe('audit log (FR-AUD-01/07)', () => {
      let rowA: string;
      let rowB: string;
      let rowNone: string;
      beforeAll(async () => {
        rowA = await audit(buildingA, 'ops.sample_a');
        rowB = await audit(buildingB, 'ops.sample_b');
        rowNone = await audit(null, 'ops.sample_none');
        await audit(buildingA, 'ops.sample_a2');
      });

      it('BQL sees its building only, never project-level rows', async () => {
        const res = await get(head, '/audit-logs?limit=100').expect(200);
        const ids = res.body.items.map((i: { id: string }) => i.id);
        expect(ids).toContain(rowA);
        expect(ids).not.toContain(rowB);
        expect(ids).not.toContain(rowNone);
        expect(res.body.summary).toBeNull();
        const filtered = await get(head, '/audit-logs?action=ops.sample_a').expect(200);
        expect(filtered.body.items.map((i: { id: string }) => i.id)).toEqual([rowA]);
        const foreign = await get(head, `/audit-logs?building_id=${buildingB}`).expect(200);
        expect(foreign.body.items).toEqual([]);
      });

      it('pages newest first', async () => {
        const first = await get(head, '/audit-logs?limit=1').expect(200);
        expect(first.body.items).toHaveLength(1);
        expect(first.body.next_cursor).not.toBeNull();
        const next = await get(head, `/audit-logs?limit=1&cursor=${first.body.next_cursor}`).expect(
          200,
        );
        expect(BigInt(next.body.items[0].id)).toBeLessThan(BigInt(first.body.items[0].id));
      });

      it('BQT gets counts and no row; others are refused', async () => {
        const res = await get(bqt, '/audit-logs').expect(200);
        expect(res.body.items).toEqual([]);
        expect(res.body.summary).toEqual(
          expect.arrayContaining([expect.objectContaining({ action: 'ops.sample_a', count: 1 })]),
        );
        expect(JSON.stringify(res.body)).not.toContain('seed');
        await get(bqt, `/audit-logs?actor_user_id=${head.userId}`).expect(400);
        await get(bqt, '/audit-logs?from=2026-11-01').expect(400);
        await get(tech, '/audit-logs').expect(403);
        await get(accountant, '/audit-logs').expect(403);
      });

      it('a correction is a new linked row; the original is untouched (EX-781)', async () => {
        const before = await stored(rowA);
        const key = randomUUID();
        const input = { reason: 'sai đối tượng', note: 'đúng là X' };
        const res = await post(head, `/audit-logs/${rowA}/corrections`, input, key).expect(201);
        expect(res.body.corrects_audit_id).toBe(rowA);
        expect(await stored(rowA)).toEqual(before);
        const created = await stored(res.body.id);
        expect(String(created.corrects_audit_id)).toBe(rowA);
        expect(created.action).toBe('audit.correction');
        expect(String(created.building_id)).toBe(buildingA);
        // Replaying the same key returns the same row and adds nothing.
        const replay = await post(head, `/audit-logs/${rowA}/corrections`, input, key).expect(201);
        expect(replay.body.id).toBe(res.body.id);
        const list = await get(head, `/audit-logs?object_id=${rowA}&object_type=audit_log`).expect(
          200,
        );
        expect(list.body.items).toHaveLength(1);
        const original = (await get(head, '/audit-logs?action=ops.sample_a').expect(200)).body
          .items[0];
        expect(original.corrected_by).toEqual([res.body.id]);
        // A correction cannot itself be corrected; correct the original again instead.
        await post(head, `/audit-logs/${res.body.id}/corrections`, { reason: 'x' }).expect(422);
        await post(head, `/audit-logs/${rowA}/corrections`, { reason: 'lần hai' }).expect(201);
        // The database holds the same rule (review L3): even a direct insert cannot correct a correction.
        await expect(
          owner.query(
            "insert into audit_log(action, object_type, corrects_audit_id) values ('x','y',$1)",
            [res.body.id],
          ),
        ).rejects.toThrow(/cannot be corrected/);
      });

      it('shows values under personal-data keys as masked (review L4)', async () => {
        const id = String(
          (
            await owner.query(
              `insert into audit_log(action, object_type, object_id, building_id, after_data)
               values ('ops.sample_pii','sample',2,$1,'{"guest_phone":"0900000000","status":"ok"}'::jsonb) returning id`,
              [buildingA],
            )
          ).rows[0].id,
        );
        const res = await get(head, '/audit-logs?action=ops.sample_pii').expect(200);
        expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([id]);
        expect(res.body.items[0].after).toEqual({ guest_phone: '[ẩn]', status: 'ok' });
        expect(JSON.stringify(res.body)).not.toContain('0900000000');
      });

      it('scope, validation and immutability', async () => {
        const refused = [403, 404];
        expect(refused).toContain(
          (await post(head, `/audit-logs/${rowB}/corrections`, { reason: 'x' })).status,
        );
        expect(refused).toContain(
          (await post(head, `/audit-logs/${rowNone}/corrections`, { reason: 'x' })).status,
        );
        expect(refused).toContain(
          (await post(headB, `/audit-logs/${rowA}/corrections`, { reason: 'x' })).status,
        );
        await post(head, '/audit-logs/abc/corrections', { reason: 'x' }).expect(404);
        await post(head, '/audit-logs/999999999/corrections', { reason: 'x' }).expect(404);
        await post(head, `/audit-logs/${rowA}/corrections`, {}).expect(400);
        await post(tech, `/audit-logs/${rowA}/corrections`, { reason: 'x' }).expect(403);
        await post(bqt, `/audit-logs/${rowA}/corrections`, { reason: 'x' }).expect(403);
        // No API edits or deletes the log, and the database refuses it too.
        await mutate('delete', head, `/audit-logs/${rowA}`).expect(404);
        await mutate('patch', head, `/audit-logs/${rowA}`).send({}).expect(404);
        await expect(
          owner.query("update audit_log set reason='x' where id=$1", [rowA]),
        ).rejects.toThrow();
        await expect(owner.query('delete from audit_log where id=$1', [rowA])).rejects.toThrow();
      });
    });
  },
);
