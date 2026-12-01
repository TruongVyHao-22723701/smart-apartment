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
import { ApprovalSettingsPort, AuditService, Clock, FixedClock } from '../../src/platform';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

const ORIGIN = 'http://localhost:5173';
const adminUrl = process.env.ADMIN_DATABASE_URL;
if (process.env.CI && !adminUrl)
  throw new Error('Meter catalogue tests require ADMIN_DATABASE_URL in CI');
const PASSWORD = ['meter-change', 'synthetic', '12345'].join('-');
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

describe.skipIf(!hasDb || !adminUrl)(
  'meter changes (FR-MTR-05, FR-AUTH-04, D-077)',
  { timeout: 60_000 },
  () => {
    let app: INestApplication;
    let admin: Pool;
    const database = `mtr_changes_${randomUUID().replaceAll('-', '')}`;
    let owner: Pool;
    let buildingA: string;
    let buildingB: string;
    let unitA: string;
    let unitB: string;
    let period: string;
    let tech: Session;
    let otherTech: Session;
    let techB: Session;
    let head: Session;
    let otherHead: Session;
    let dual: Session;
    const clock = new FixedClock(new Date('2026-11-10T17:30:00Z'));
    const http = () => request(app.getHttpServer());
    const post = (s: Session, path: string, body: object = {}, key: string = randomUUID()) =>
      http()
        .post(`/api/v1${path}`)
        .set('Cookie', s.cookie)
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', s.csrf)
        .set('Idempotency-Key', key)
        .send(body);
    const get = (s: Session, query = '') =>
      http().get(`/api/v1/meter-changes${query}`).set('Cookie', s.cookie);
    const create = (s = tech, fields: Record<string, unknown> = {}, key?: string) =>
      post(
        s,
        '/meter-changes',
        {
          action: 'create',
          building_id: buildingA,
          kind: 'master',
          serial_no: randomUUID(),
          ...fields,
        },
        key,
      );
    const approve = (id: string, s = head, key?: string) =>
      post(s, `/meter-changes/${id}/approve`, {}, key);
    const stored = async (id: string) =>
      (await owner.query('select * from meter where id=$1', [id])).rows[0];
    const change = async (id: string) =>
      (await owner.query('select * from master_data_change where id=$1', [id])).rows[0];

    async function session(assignments: { role: string; building?: string }[]): Promise<Session> {
      const person = await insertPerson(owner);
      const login = `Mtr.${randomUUID().slice(0, 12)}`;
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
      // Billing assumes one project: keep this suite independent of all existing MTR fixtures.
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
      const project = (
        await owner.query("insert into project(name) values ('Meter changes') returning id")
      ).rows[0].id;
      const b = await owner.query(
        "insert into building(project_id,code,name) values ($1,'A','Meter A'),($1,'B','Meter B') returning id",
        [project],
      );
      buildingA = String(b.rows[0].id);
      buildingB = String(b.rows[1].id);
      unitA = String(
        (
          await owner.query(
            "insert into unit(building_id,floor,code) values ($1,1,'A101') returning id",
            [buildingA],
          )
        ).rows[0].id,
      );
      unitB = String(
        (
          await owner.query(
            "insert into unit(building_id,floor,code) values ($1,1,'B101') returning id",
            [buildingB],
          )
        ).rows[0].id,
      );
      period = String(
        (
          await owner.query(
            "insert into billing_period(project_id,code,cutoff_date,period_start,kind) values ($1,'2026-11','2026-11-25','2026-10-26','regular') returning id",
            [project],
          )
        ).rows[0].id,
      );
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
        // General switches must neither waive maker-checker nor add a BQT catalogue decision.
        .overrideProvider(ApprovalSettingsPort)
        .useValue({ separationOfDuties: async () => false, bqtStepEnabled: async () => true })
        .compile();
      app = module.createNestApplication();
      configureApp(app);
      await app.init();
      tech = await session([{ role: 'TECH', building: buildingA }]);
      otherTech = await session([{ role: 'TECH', building: buildingA }]);
      techB = await session([{ role: 'TECH', building: buildingB }]);
      head = await session([{ role: 'BQL_HEAD', building: buildingA }]);
      otherHead = await session([{ role: 'BQL_HEAD', building: buildingB }]);
      dual = await session([
        { role: 'ACCOUNTANT', building: buildingA },
        { role: 'BQL_HEAD', building: buildingA },
      ]);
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

    it('keeps least-privilege catalogue grants without scope reassignment or table UPDATE', async () => {
      const { rows } = await owner.query(`select
      has_table_privilege('sa_app','meter','INSERT') as ins,
      has_table_privilege('sa_app','meter','UPDATE,DELETE,TRUNCATE') as broad,
      (select array_agg(attname::text order by attnum) from pg_attribute
       where attrelid='meter'::regclass and attnum>0 and not attisdropped
       and has_column_privilege('sa_app','meter',attname,'UPDATE')) as upd`);
      expect(rows[0]).toEqual({
        ins: true,
        broad: false,
        upd: ['serial_no', 'digits', 'active', 'ended_on'],
      });
    });

    it('creates only after approval; replays original responses, keeps audit and BQL-only approval', async () => {
      const key = randomUUID();
      const serial = randomUUID();
      const input = { kind: 'unit', unit_id: unitA, serial_no: serial, digits: 8 };
      const first = await create(tech, input, key).expect(201);
      expect(first.body).toMatchObject({
        action: 'create',
        status: 'pending',
        meter_id: null,
        requested_by: tech.userId,
      });
      expect(
        (await owner.query('select id from meter where serial_no=$1', [serial])).rowCount,
      ).toBe(0);
      const approvalKey = randomUUID();
      const decided = await approve(first.body.id, head, approvalKey).expect(200);
      expect(decided.body.status).toBe('approved');
      expect(await stored(decided.body.meter_id)).toMatchObject({
        building_id: buildingA,
        unit_id: unitA,
        kind: 'unit',
        digits: 8,
        serial_no: serial,
        active: true,
      });
      expect((await create(tech, input, key).expect(201)).body).toEqual(first.body);
      expect((await approve(first.body.id, head, approvalKey).expect(200)).body).toEqual(
        decided.body,
      );
      await create(tech, { ...input, digits: 9 }, key).expect(422);
      const steps = await owner.query(
        "select status,decided_by from approval_request where subject_type='meter_change' and subject_id=$1 order by step",
        [first.body.id],
      );
      // D-077: the BQL decides catalogues alone, so no BQT step is created even with the switch on.
      expect(steps.rows).toEqual([{ status: 'approved', decided_by: head.userId }]);
      const audit = await owner.query(
        "select action from audit_log where object_type='meter_change' and object_id=$1 order by id",
        [first.body.id],
      );
      expect(audit.rows.map((r) => r.action)).toEqual([
        'meter_change.request',
        'meter_change.approve',
      ]);
    });

    it('updates metadata then ends without deleting historical readings, using the Vietnam Clock date', async () => {
      const proposed = await create().expect(201);
      const created = await approve(proposed.body.id).expect(200);
      const id = created.body.meter_id;
      const edited = await post(tech, '/meter-changes', {
        action: 'update',
        meter_id: id,
        serial_no: 'corrected',
        digits: 7,
      }).expect(201);
      expect((await stored(id)).digits).toBe(6);
      await approve(edited.body.id).expect(200);
      expect(await stored(id)).toMatchObject({ serial_no: 'corrected', digits: 7 });
      const photo = await owner.query(
        "insert into file_object(storage_key,sha256,mime_type,size_bytes,purpose,uploaded_by) values ($1,$2,'image/jpeg',10,'meter_photo',$3) returning id",
        [randomUUID(), '0'.repeat(64), tech.userId],
      );
      const reading = await owner.query(
        "insert into meter_reading(meter_id,period_id,building_id,value_m3_x1000,measured_on,source,recorded_by,photo_file_id) values ($1,$2,$3,1000,'2026-11-10','manual',$4,$5) returning id",
        [id, period, buildingA, tech.userId, photo.rows[0].id],
      );
      const end = await post(tech, '/meter-changes', { action: 'end', meter_id: id }).expect(201);
      await approve(end.body.id).expect(200);
      expect(await stored(id)).toMatchObject({ active: false });
      expect(
        (await owner.query('select ended_on::text as d from meter where id=$1', [id])).rows[0].d,
      ).toBe('2026-11-11');
      expect(
        (await owner.query('select id from meter_reading where id=$1', [reading.rows[0].id]))
          .rowCount,
      ).toBe(1);
      await post(tech, '/meter-changes', { action: 'update', meter_id: id, digits: 8 }).expect(409);
    });

    it('always refuses the maker, even with general separation disabled and both roles held', async () => {
      const c = await create(dual).expect(201);
      const refusal = await approve(c.body.id, dual).expect(403);
      expect(refusal.body.code).toBe('SEPARATION_OF_DUTIES');
      expect((await change(c.body.id)).status).toBe('pending');
      await approve(c.body.id).expect(200);
    });

    it('serializes two approvals and applies the request once', async () => {
      const serial = randomUUID();
      const c = await create(tech, { serial_no: serial }).expect(201);
      const results = await Promise.all([approve(c.body.id), approve(c.body.id)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        (await owner.query('select id from meter where serial_no=$1', [serial])).rowCount,
      ).toBe(1);
    });

    it('rolls approval, business write and idempotency back if its final audit fails', async () => {
      const serial = randomUUID();
      const c = await create(tech, { serial_no: serial }).expect(201);
      const audit = app.get(AuditService);
      const record = audit.record.bind(audit);
      const spy = vi.spyOn(audit, 'record').mockImplementation(async (tx, entry) => {
        if (entry.action === 'meter_change.approve') throw new Error('synthetic audit failure');
        return record(tx, entry);
      });
      const key = randomUUID();
      try {
        await approve(c.body.id, head, key).expect(500);
      } finally {
        spy.mockRestore();
      }
      expect((await change(c.body.id)).status).toBe('pending');
      expect(
        (await owner.query('select id from meter where serial_no=$1', [serial])).rowCount,
      ).toBe(0);
      expect(
        (
          await owner.query(
            "select status from approval_request where subject_type='meter_change' and subject_id=$1 and step=1",
            [c.body.id],
          )
        ).rows[0].status,
      ).toBe('pending');
      await approve(c.body.id, head, key).expect(200);
    });

    it('filters own/pending lists per building, including a user who requests in B and approves in A', async () => {
      const own = await create().expect(201);
      const someoneElse = await create(otherTech).expect(201);
      const outside = await create(techB, { building_id: buildingB }).expect(201);
      const mixed = await session([
        { role: 'TECH', building: buildingB },
        { role: 'BQL_HEAD', building: buildingA },
      ]);
      const mixedOwn = await create(mixed, { building_id: buildingB }).expect(201);
      const mine = (await get(tech).expect(200)).body.items;
      expect(mine.map((r: { id: string }) => r.id)).toContain(own.body.id);
      expect(mine.every((r: { requested_by: string }) => r.requested_by === tech.userId)).toBe(
        true,
      );
      const mixedItems = (await get(mixed).expect(200)).body.items;
      expect(mixedItems.map((r: { id: string }) => r.id)).toEqual(
        expect.arrayContaining([own.body.id, someoneElse.body.id, mixedOwn.body.id]),
      );
      expect(mixedItems.map((r: { id: string }) => r.id)).not.toContain(outside.body.id);
      const first = await get(mixed, '?limit=1').expect(200);
      const second = await get(mixed, `?limit=1&cursor=${first.body.next_cursor}`).expect(200);
      expect(first.body.items[0].id).not.toBe(second.body.items[0].id);
      await approve(own.body.id).expect(200);
      expect((await get(head, '?status=approved').expect(200)).body.items).toEqual([]);
      expect(
        (await get(tech, '?status=approved').expect(200)).body.items.map(
          (r: { id: string }) => r.id,
        ),
      ).toContain(own.body.id);
    });

    it('refuses cross-building objects, units and ids of other catalogue types with the same 404', async () => {
      await create(tech, { building_id: buildingB }).expect(404);
      await create(tech, { kind: 'unit', unit_id: unitB }).expect(404);
      const c = await create().expect(201);
      await approve(c.body.id, otherHead).expect(404);
      await approve('999999999999').expect(404);
      const foreign = await owner.query(
        "insert into master_data_change(object_type,building_id,action,proposed,requested_by) values ('asset',$1,'create','{}',$2) returning id",
        [buildingA, tech.userId],
      );
      await approve(String(foreign.rows[0].id)).expect(404);
      const created = await approve(c.body.id).expect(200);
      await post(techB, '/meter-changes', {
        action: 'update',
        meter_id: created.body.meter_id,
        digits: 8,
        unit_id: unitB,
      }).expect(404);
    });

    it.each(['ACCOUNTANT', 'TREASURER'])('allows %s to request, but not approve', async (role) => {
      const s = await session([{ role, building: buildingA }]);
      const c = await create(s).expect(201);
      await approve(c.body.id, s).expect(403);
      expect((await get(s).expect(200)).body.items.map((r: { id: string }) => r.id)).toContain(
        c.body.id,
      );
    });

    it.each(['RESIDENT', 'SYSADMIN', 'ADMIN_CSKH', 'GUARD', 'BQT_REP'])(
      'denies request/read/approval for %s',
      async (role) => {
        const s = await session(role === 'RESIDENT' ? [] : [{ role, building: buildingA }]);
        await create(s).expect(403);
        await get(s).expect(403);
        await approve('1', s).expect(403);
      },
    );

    it('requires a session and CSRF, rejects invalid/unknown fields and immutable scope anchors', async () => {
      await http().get('/api/v1/meter-changes').expect(401);
      await http().post('/api/v1/meter-changes').expect(401);
      await http().post('/api/v1/meter-changes/1/approve').expect(401);
      await http()
        .post('/api/v1/meter-changes')
        .set('Cookie', tech.cookie)
        .set('Origin', ORIGIN)
        .send({})
        .expect(403);
      for (const fields of [
        { kind: 'unit' },
        { unit_id: unitA },
        { digits: null },
        { digits: 13 },
        { requested_by: head.userId },
        { kind: null },
      ])
        await create(tech, fields).expect(400);
      await get(tech, '?limit=0').expect(400);
      await get(tech, '?cursor=bad').expect(400);
      await get(tech, '?status=unknown').expect(400);
      const c = await create().expect(201);
      const m = await approve(c.body.id).expect(200);
      await post(tech, '/meter-changes', {
        action: 'update',
        meter_id: m.body.meter_id,
        unit_id: unitA,
        serial_no: 'x',
      }).expect(400);
      await post(tech, '/meter-changes', { action: 'update', meter_id: m.body.meter_id }).expect(
        400,
      );
    });
  },
);
