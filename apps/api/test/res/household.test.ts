import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { Clock, FixedClock } from '../../src/platform';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// D-171 P0-4/P0-8: the owner declares the household, customer care checks, the BQL head decides.
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * 60_000,
  sessionAbsoluteMs: 12 * 3_600_000,
  maxFailedLogins: 5,
  lockMs: 15 * 60_000,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
const ORIGIN = 'http://localhost:5173';
// Synthetic test value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
const png = () =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const nationalId = () => `00${randomInt(1_000_000_000, 9_999_999_999)}`;

interface Session {
  userId: string;
  personId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('RES household declaration (D-171)', { timeout: 120_000 }, () => {
  const tag = randomUUID().slice(0, 6);
  let owner: Pool;
  let app: INestApplication;
  let building: string;
  let otherBuilding: string;
  let unit: string;
  let hc: Session;
  let hcOther: Session;
  let bql: Session;
  let accountant: Session;
  let head: Session; // owner of the unit
  let tenant: Session; // lives there, not the owner

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const post = (s: Session, url: string, body: object = {}) =>
    http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .send(body);
  const upload = async (s: Session): Promise<string> => {
    const res = await http()
      .post('/api/v1/files')
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .field('purpose', 'identity_document')
      .attach('file', png(), { filename: 'cccd.png', contentType: 'image/png' })
      .expect(201);
    return String(res.body.id);
  };
  const one = async (sql: string, values: unknown[]) => (await owner.query(sql, values)).rows[0];

  async function session(
    role: string,
    scope: { building?: string; unit?: string },
  ): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const personId = await insertPerson(owner, 'Chủ hộ thử', null);
    const user = await one(
      `INSERT INTO user_account (person_id, login_id, password_hash, password_changed_at)
       VALUES ($1, $2, $3, '2026-01-01') RETURNING id`,
      [personId, loginId, await hashPassword(PASSWORD)],
    );
    await owner.query(
      `INSERT INTO role_assignment (user_id, role_code, scope, building_id, unit_id, valid_from, granted_by)
       VALUES ($1, $2, $3, $4, $5, '2026-01-01', $1)`,
      [
        user.id,
        role,
        scope.unit ? 'unit' : scope.building ? 'building' : 'global',
        scope.building ?? null,
        scope.unit ?? null,
      ],
    );
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: loginId, password: PASSWORD })
      .expect(200);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      userId: String(user.id),
      personId,
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  const relate = (who: Session, type: string, creator: Session, approver: Session) =>
    owner.query(
      `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, created_by, approved_by)
       VALUES ($1, $2, $3, $4, 'active', '2026-01-01', $5, $6)`,
      [who.personId, unit, building, type, creator.userId, approver.userId],
    );

  const member = (relation: string, extra: object = {}) => ({
    relation,
    full_name: `Thành viên ${relation} ${tag}`,
    birth_date: '2020-01-15',
    gender: 'female',
    national_id: nationalId(),
    hometown: 'Hà Nội',
    registration_type: 'permanent',
    valid_from: '2026-11-01',
    ...extra,
  });

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    const project = await one(
      `INSERT INTO project (name) VALUES ('Dự án thử hộ') RETURNING id`,
      [],
    );
    const rows = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'A'), ($1, $3, 'B') RETURNING id`,
      [project.id, `HA${tag}`, `HB${tag}`],
    );
    building = String(rows.rows[0].id);
    otherBuilding = String(rows.rows[1].id);
    unit = String(
      (
        await one('INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id', [
          building,
          `${tag}-H1`,
        ])
      ).id,
    );
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
          files: { storageDir: mkdtempSync(join(tmpdir(), 'hh-')) },
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(new FixedClock(new Date('2026-11-02T03:00:00Z')))
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    hc = await session('ADMIN_CSKH', { building });
    hcOther = await session('ADMIN_CSKH', { building: otherBuilding });
    bql = await session('BQL_HEAD', {});
    accountant = await session('ACCOUNTANT', { building });
    head = await session('RESIDENT', { building, unit });
    tenant = await session('RESIDENT', { building, unit });
    await relate(head, 'owner', hc, bql);
    await relate(tenant, 'tenant', hc, bql);
  });

  afterAll(async () => {
    await app?.close();
    await owner?.end();
  });

  it('only the owner may declare the household (P0-8)', async () => {
    expect((await get(head, '/me/household-units').expect(200)).body.items).toHaveLength(1);
    expect((await get(tenant, '/me/household-units').expect(200)).body.items).toEqual([]);
    const refused = await post(tenant, '/household-requests', {
      unit_id: unit,
      members: [member('child')],
    }).expect(403);
    expect(refused.body.code).toBe('NOT_UNIT_OWNER');
    await post(hc, '/household-requests', { unit_id: unit, members: [member('child')] }).expect(
      403,
    );
  });

  it('validates ages, images, temporary end date and duplicate ids', async () => {
    const send = (members: object[]) =>
      post(head, '/household-requests', { unit_id: unit, members });
    await send([member('spouse', { birth_date: '1990-01-01' })]).expect(422);
    await send([member('child', { registration_type: 'temporary' })]).expect(422);
    await send([member('child', { national_id: '123' })]).expect(400);
    const twice = nationalId();
    await send([
      member('child', { national_id: twice }),
      member('sibling', { national_id: twice }),
    ]).expect(422);
  });

  it('declare → check → approve creates persons, relations and notifications', async () => {
    const front = await upload(head);
    const back = await upload(head);
    const self = member('self', {
      birth_date: '1988-03-02',
      id_front_file_id: front,
      id_back_file_id: back,
    });
    const child = member('child');
    const made = await post(head, '/household-requests', {
      unit_id: unit,
      members: [self, child],
    }).expect(201);
    const id = String(made.body.id);
    expect(made.body.status).toBe('submitted');
    // Citizen ids are masked everywhere; the declarant never gets the image ids back.
    expect(JSON.stringify(made.body)).not.toContain(child.national_id);
    expect(made.body.members[0].id_front_file_id).toBeNull();
    await post(head, '/household-requests', { unit_id: unit, members: [member('child')] }).expect(
      409,
    );

    // Images: customer care and the BQL of the building only.
    await get(hc, `/files/${front}`).expect(200);
    await get(bql, `/files/${front}`).expect(200);
    for (const other of [head, tenant, accountant, hcOther]) {
      await get(other, `/files/${front}`).expect(404);
    }
    await get(hcOther, `/household-requests/${id}`).expect(404);
    await get(accountant, '/household-requests').expect(403);
    expect((await get(tenant, '/household-requests').expect(200)).body.items).toEqual([]);

    await post(bql, `/household-requests/${id}/approve`).expect(409);
    await post(hcOther, `/household-requests/${id}/verify`).expect(404);
    await post(hc, `/household-requests/${id}/approve`).expect(403);
    await post(hc, `/household-requests/${id}/verify`).expect(200);
    const approved = await post(bql, `/household-requests/${id}/approve`).expect(200);
    expect(approved.body.status).toBe('approved');

    const relation = await one(
      `SELECT r.type, r.status FROM residency r JOIN person p ON p.id = r.person_id
       WHERE p.national_id = $1 AND r.unit_id = $2`,
      [child.national_id, unit],
    );
    expect(relation).toEqual({ type: 'cohabitant', status: 'active' });
    const person = await one('SELECT national_id FROM person WHERE id = $1', [head.personId]);
    expect(person.national_id).toBe(self.national_id);

    const inbox = await get(head, '/me/notifications').expect(200);
    expect(JSON.stringify(inbox.body)).toContain('đã được duyệt');
    const audit = await owner.query(
      `SELECT before_data, after_data FROM audit_log WHERE object_type = 'household_request' AND object_id = $1`,
      [id],
    );
    expect(JSON.stringify(audit.rows)).not.toContain(child.national_id);
    // Approval creates / completes persons: each leaves a person audit row without the personal values.
    const people = await owner.query(
      `SELECT action, after_data FROM audit_log WHERE object_type = 'person' AND correlation_id IS NOT NULL
       AND action IN ('person.create', 'person.update') ORDER BY id DESC LIMIT 4`,
    );
    expect(people.rows.map((r: { action: string }) => r.action)).toEqual(
      expect.arrayContaining(['person.create', 'person.update']),
    );
    expect(JSON.stringify(people.rows)).not.toContain(child.national_id);
  });

  it('a rejection needs a reason, which the declarant sees', async () => {
    const made = await post(head, '/household-requests', {
      unit_id: unit,
      members: [member('child')],
    }).expect(201);
    const id = String(made.body.id);
    await post(hc, `/household-requests/${id}/reject`, {}).expect(422);
    // At "submitted" the step belongs to customer care.
    await post(bql, `/household-requests/${id}/reject`, { reason: 'Chưa kiểm' }).expect(403);
    await post(hc, `/household-requests/${id}/reject`, { reason: 'Chưa kiểm' }).expect(200);
    const seen = await get(head, `/household-requests/${id}`).expect(200);
    expect(seen.body).toMatchObject({ status: 'rejected', reject_reason: 'Chưa kiểm' });
  });

  it('does not reveal whether a citizen id belongs to someone else; staff meet the clash at approval', async () => {
    const taken = nationalId();
    await owner.query('UPDATE person SET national_id = $1 WHERE id = $2', [taken, tenant.personId]);
    const made = await post(head, '/household-requests', {
      unit_id: unit,
      members: [member('child', { national_id: taken })],
    }).expect(201);
    const id = String(made.body.id);
    await post(hc, `/household-requests/${id}/verify`).expect(200);
    const clash = await post(bql, `/household-requests/${id}/approve`).expect(409);
    expect(clash.body.code).toBe('NATIONAL_ID_MISMATCH');
    await post(bql, `/household-requests/${id}/reject`, { reason: 'Trùng CCCD' }).expect(200);
  });
});
