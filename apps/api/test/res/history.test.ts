import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { hashPassword } from '../../src/auth';
import { Clock, FixedClock } from '../../src/platform';
import { appUrl, ownerUrl, hasDb } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

const PASSWORD = ['synthetic', 'history', '12345'].join('-');
describe.skipIf(!hasDb)('S01-4 own history / NT-C', { timeout: 60000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T16:59:59Z'));
  let app: INestApplication;
  let owner: Pool;
  let unitA: string, unitB: string, building: string, maker: string, checker: string;
  let person: string, other: string, user: string;
  let past: string, active: string;
  const log: string[] = [];
  const http = () => request(app.getHttpServer());
  async function account(personId: string) {
    const result = await owner.query(
      `INSERT INTO user_account (person_id, login_id, password_hash, password_changed_at)
      VALUES ($1, $2, $3, '2026-01-01') RETURNING id, login_id`,
      [personId, `hist.${randomUUID()}`, await hashPassword(PASSWORD)],
    );
    return result.rows[0];
  }
  async function relation(
    who: string,
    unit: string,
    status: string,
    from: string,
    to: string | null,
  ) {
    const r = await owner.query(
      `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, valid_to, created_by, approved_by, approved_at, reject_reason)
      VALUES ($1,$2,$3,'tenant',$4,$5,$6,$7,$8,'2026-01-01',$9) RETURNING id`,
      [
        who,
        unit,
        building,
        status,
        from,
        to,
        maker,
        status === 'pending' || status === 'rejected' ? null : checker,
        status === 'rejected' ? 'Hồ sơ thử bị từ chối' : null,
      ],
    );
    return String(r.rows[0].id);
  }
  async function cookie(login: string) {
    const r = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: login, password: PASSWORD })
      .expect(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');
  }
  const get = (c: string, path = '/me/history') => http().get(`/api/v1${path}`).set('Cookie', c);
  let loginId: string;
  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    person = await insertPerson(owner, 'History');
    other = await insertPerson(owner, 'NewOccupant');
    const m = await account(await insertPerson(owner));
    maker = m.id;
    const c = await account(await insertPerson(owner));
    checker = c.id;
    const resident = await account(person);
    user = resident.id;
    loginId = resident.login_id;
    const p = await owner.query(
      `INSERT INTO project(name) VALUES ('Lịch sử tổng hợp') RETURNING id`,
    );
    const b = await owner.query(
      `INSERT INTO building(project_id,code,name) VALUES ($1,$2,'Tòa thử') RETURNING id`,
      [p.rows[0].id, randomUUID().slice(0, 8)],
    );
    building = String(b.rows[0].id);
    const units = await owner.query(
      `INSERT INTO unit(building_id, floor, code) VALUES ($1,1,'H-A'),($1,1,'H-B') RETURNING id`,
      [building],
    );
    unitA = String(units.rows[0].id);
    unitB = String(units.rows[1].id);
    past = await relation(person, unitA, 'ended', '2026-01-01', '2026-10-31');
    active = await relation(person, unitB, 'active', '2026-11-01', '2026-11-02');
    await relation(other, unitA, 'active', '2026-11-01', null);
    await relation(person, unitA, 'pending', '2026-12-01', null);
    await relation(person, unitA, 'rejected', '2026-09-01', '2026-09-02');
    const module = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({
            write(chunk, _e, done) {
              log.push(String(chunk));
              done();
            },
          }),
          auth: {
            sessionIdleMs: 1800000,
            sessionAbsoluteMs: 43200000,
            maxFailedLogins: 100,
            lockMs: 900000,
            hashKey: Buffer.alloc(32, 7),
            allowedOrigins: ['http://localhost:5173'],
          },
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = module.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await owner?.end();
  });

  it('NT-C4…6: own relations only; old occupant cannot see the new occupant, PII, notes or future slices', async () => {
    const r = await get(await cookie(loginId)).expect(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.items.map((i: { id: string }) => i.id)).toEqual([past, active]);
    expect(r.body.active_unit_ids).toEqual([unitB]);
    expect(r.body.sources).toEqual(['residency']);
    expect(r.body.items[0]).toEqual({
      id: past,
      source: 'residency',
      unit_id: unitA,
      unit_code: 'H-A',
      building_id: building,
      title: 'Người thuê',
      valid_from: '2026-01-01',
      valid_to: '2026-10-31',
      effective: false,
    });
    const body = JSON.stringify(r.body);
    for (const hidden of [
      'full_name',
      'phone',
      'email',
      'person_id',
      'tenancy_registration_note',
      'balance',
      'payment',
      'ticket',
    ])
      expect(body).not.toContain(hidden);
    const narrowed = await get(await cookie(loginId), `/me/history?unit_id=${unitA}`).expect(200);
    expect(narrowed.body.items.map((i: { id: string }) => i.id)).toEqual([past]);
    const otherUnit = await get(await cookie(loginId), '/me/history?unit_id=999999999').expect(200);
    expect(otherUnit.body.items).toEqual([]);
  });
  it('cursor is source-local, bounded, and query cannot forge the person', async () => {
    const c = await cookie(loginId);
    const one = await get(c, '/me/history?limit=1').expect(200);
    expect(one.body.items.map((i: { id: string }) => i.id)).toEqual([past]);
    const two = await get(c, `/me/history?limit=1&cursor=${one.body.next_cursor}`).expect(200);
    expect(two.body.items.map((i: { id: string }) => i.id)).toEqual([active]);
    expect(two.body.next_cursor).toBeNull();
    for (const query of ['person_id=1', 'limit=101', 'limit=', 'cursor=bad', 'source=payments'])
      await get(c, `/me/history?${query}`).expect(400);
  });
  it('NT-C1/C7: midnight removes current rights before the end job, but retains read-only history', async () => {
    clock.set(new Date('2026-11-02T16:59:59Z'));
    expect((await get(await cookie(loginId)).expect(200)).body.active_unit_ids).toEqual([unitB]);
    clock.set(new Date('2026-11-02T17:00:00Z'));
    const c = await cookie(loginId);
    const r = await get(c).expect(200);
    expect(r.body.active_unit_ids).toEqual([]);
    expect(r.body.items.every((i: { effective: boolean }) => !i.effective)).toBe(true);
    await get(c, '/units').expect(403);
    clock.set(new Date('2026-11-02T17:00:30Z'));
    expect((await get(c).expect(200)).body.items).toHaveLength(2);
    expect(
      (await owner.query('SELECT status FROM user_account WHERE id=$1', [user])).rows[0].status,
    ).toBe('active');
    clock.set(new Date('2026-11-02T16:59:59Z'));
  });
  it('NT-C2: pending/rejected-only person and staff without a residency have no history grant', async () => {
    const no = await account(await insertPerson(owner));
    const p = (await owner.query('SELECT person_id FROM user_account WHERE id=$1', [no.id])).rows[0]
      .person_id;
    await relation(p, unitA, 'pending', '2026-12-01', null);
    await relation(p, unitA, 'rejected', '2026-01-01', '2026-01-02');
    await get(await cookie(no.login_id)).expect(403);
    await http().get('/api/v1/me/history').expect(401);
    expect(log.join('')).not.toContain(PASSWORD);
    expect(log.join('')).not.toContain('NewOccupant');
  });
});
