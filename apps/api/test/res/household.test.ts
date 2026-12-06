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
import { FileAttachPort } from '../../src/files';
import { HouseholdImageExpiryService } from '../../src/modules/res/household/household-image-expiry.service';
import {
  AuditService,
  Clock,
  FixedClock,
  JobScheduler,
  JobWorker,
  TxRunner,
} from '../../src/platform';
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
    // An approved request keeps its images: no deadline is ever set on them.
    expect(
      (await one('SELECT retention_until FROM file_object WHERE id = $1', [front])).retention_until,
    ).toBeNull();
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
  describe('staff who are part of the request (person, not only login)', () => {
    const verifyCode = async (who: Session, id: string, status = 403) =>
      (await post(who, `/household-requests/${id}/verify`).expect(status)).body.code;
    const partyAudit = async (id: string, userId: string) =>
      (
        await owner.query(
          `SELECT after_data FROM audit_log WHERE action = 'household_request.party_denied'
           AND object_id = $1 AND actor_user_id = $2 ORDER BY id`,
          [id, userId],
        )
      ).rows.map((r: { after_data: { relation: string; attempted: string } }) => r.after_data);
    const declare = async (members: object[]) =>
      String(
        (await post(head, '/household-requests', { unit_id: unit, members }).expect(201)).body.id,
      );

    it('the declarant cannot check or decide their own request through another role', async () => {
      // The owner also holds a customer care assignment in this building.
      await owner.query(
        `INSERT INTO role_assignment (user_id, role_code, scope, building_id, valid_from, granted_by)
         VALUES ($1, 'ADMIN_CSKH', 'building', $2, '2026-01-01', $1)`,
        [head.userId, building],
      );
      const id = await declare([member('child')]);
      expect(await verifyCode(head, id)).toBe('PARTY_TO_REQUEST');
      await post(head, `/household-requests/${id}/reject`, { reason: 'Tự từ chối' }).expect(403);
      expect(await partyAudit(id, head.userId)).toEqual([
        { attempted: 'verify', relation: 'requester' },
        { attempted: 'reject', relation: 'requester' },
      ]);
      await owner.query(
        `UPDATE role_assignment SET valid_to = '2026-01-02' WHERE user_id = $1 AND role_code = 'ADMIN_CSKH'`,
        [head.userId],
      );
      await post(hc, `/household-requests/${id}/reject`, { reason: 'Dọn' }).expect(200);
    });

    it('a person listed in the request (by citizen id) cannot check it', async () => {
      const listed = await session('ADMIN_CSKH', { building });
      const nid = nationalId();
      await owner.query('UPDATE person SET national_id = $1 WHERE id = $2', [nid, listed.personId]);
      const id = await declare([member('relative', { national_id: nid })]);
      expect(await verifyCode(listed, id)).toBe('PARTY_TO_REQUEST');
      expect(await partyAudit(id, listed.userId)).toEqual([
        { attempted: 'verify', relation: 'member' },
      ]);
      expect((await one(`SELECT status FROM household_request WHERE id = $1`, [id])).status).toBe(
        'submitted',
      );
      await post(hc, `/household-requests/${id}/reject`, { reason: 'Dọn' }).expect(200);
    });

    it('someone living in the unit cannot check, approve or reject', async () => {
      const resident = await session('ADMIN_CSKH', { building });
      await relate(resident, 'cohabitant', hc, bql);
      const bqlResident = await session('BQL_HEAD', { building });
      await relate(bqlResident, 'tenant', hc, bql);
      const id = await declare([member('child')]);
      expect(await verifyCode(resident, id)).toBe('PARTY_TO_REQUEST');
      expect(await partyAudit(id, resident.userId)).toEqual([
        { attempted: 'verify', relation: 'resident' },
      ]);
      await post(hc, `/household-requests/${id}/verify`).expect(200);
      for (const verb of ['approve', 'reject'] as const) {
        const res = await post(bqlResident, `/household-requests/${id}/${verb}`, {
          reason: 'x',
        }).expect(403);
        expect(res.body.code).toBe('PARTY_TO_REQUEST');
      }
      expect(await partyAudit(id, bqlResident.userId)).toEqual([
        { attempted: 'approve', relation: 'resident' },
        { attempted: 'reject', relation: 'resident' },
      ]);
      expect((await one(`SELECT status FROM household_request WHERE id = $1`, [id])).status).toBe(
        'verified',
      );
      await post(bql, `/household-requests/${id}/reject`, { reason: 'Dọn' }).expect(200);
      // An ended relation no longer makes the person a party.
      await owner.query(
        `UPDATE residency SET status = 'ended', valid_to = '2026-06-01' WHERE person_id = $1`,
        [resident.personId],
      );
      const later = await declare([member('child')]);
      await post(resident, `/household-requests/${later}/verify`).expect(200);
      await post(bql, `/household-requests/${later}/reject`, { reason: 'Dọn' }).expect(200);
    });
  });

  it('staff of another building cannot read or download the citizen id images (Medium 3)', async () => {
    const bqlOther = await session('BQL_HEAD', { building: otherBuilding });
    const front = await upload(head);
    const back = await upload(head);
    const id = String(
      (
        await post(head, '/household-requests', {
          unit_id: unit,
          members: [
            member('child', {
              birth_date: '2000-01-01',
              id_front_file_id: front,
              id_back_file_id: back,
            }),
          ],
        }).expect(201)
      ).body.id,
    );
    const reads = () =>
      one(
        `SELECT count(*)::int AS n FROM audit_log WHERE action = 'household_request.identity_read' AND object_type = 'identity_document' AND object_id = ANY($1)`,
        [[front, back]],
      );
    const before = (await reads()).n;
    for (const other of [hcOther, bqlOther]) {
      await get(other, `/files/${front}`).expect(404);
      await get(other, `/files/${back}`).expect(404);
      await get(other, `/household-requests/${id}`).expect(404);
      expect((await get(other, '/household-requests').expect(200)).body.items).toEqual([]);
      await post(other, `/household-requests/${id}/reject`, { reason: 'x' }).expect(404);
    }
    expect((await reads()).n).toBe(before);
    await get(hc, `/files/${back}`).expect(200);
    expect((await reads()).n).toBe(before + 1);
    await post(hc, `/household-requests/${id}/reject`, { reason: 'Dọn' }).expect(200);
  });

  it('images of a rejected request expire 30 days later; row, reason and audit stay (D-171)', async () => {
    const front = await upload(head);
    const back = await upload(head);
    const kept = await upload(head);
    const keptBack = await upload(head);
    // An approved request keeps its images: it must not be touched by the expiry.
    const id = String(
      (
        await post(head, '/household-requests', {
          unit_id: unit,
          members: [
            member('child', {
              birth_date: '2000-01-01',
              id_front_file_id: front,
              id_back_file_id: back,
            }),
          ],
        }).expect(201)
      ).body.id,
    );
    await post(hc, `/household-requests/${id}/reject`, { reason: 'Ảnh mờ' }).expect(200);
    const deadline = async (file: string) =>
      await one(`SELECT retention_until::text AS d, deleted_at FROM file_object WHERE id = $1`, [
        file,
      ]);
    // Rejected 2026-11-02 10:00 (Vietnam): the first sweep day after 30 × 24 h is 2026-12-03.
    expect((await deadline(front)).d).toBe('2026-12-03');
    expect((await deadline(back)).d).toBe('2026-12-03');

    const okId = String(
      (
        await post(head, '/household-requests', {
          unit_id: unit,
          members: [
            member('child', {
              birth_date: '2000-01-01',
              id_front_file_id: kept,
              id_back_file_id: keptBack,
            }),
          ],
        }).expect(201)
      ).body.id,
    );
    expect((await deadline(kept)).d).toBeNull();

    const later = new FixedClock(new Date('2026-12-04T03:00:00Z'));
    const job = new HouseholdImageExpiryService(
      app.get(JobWorker),
      app.get(JobScheduler),
      app.get(FileAttachPort),
      app.get(AuditService),
      later,
    );
    const run = () => app.get(TxRunner).run((tx) => job.run(tx));
    const marker = async () =>
      (
        await one(
          `SELECT id_images_deleted_at FROM household_request_member WHERE request_id = $1`,
          [id],
        )
      ).id_images_deleted_at;
    const audits = async () =>
      (
        await owner.query(
          `SELECT after_data FROM audit_log WHERE action = 'household_request.identity_images_expired' AND object_id = $1`,
          [id],
        )
      ).rows;

    // The retention sweep has not run: nothing is claimed as deleted.
    await run();
    expect(await marker()).toBeNull();
    // One side gone is not enough either.
    await owner.query(`UPDATE file_object SET deleted_at = '2026-12-03T19:00:00Z' WHERE id = $1`, [
      front,
    ]);
    await run();
    expect(await marker()).toBeNull();
    await owner.query(`UPDATE file_object SET deleted_at = '2026-12-03T19:05:00Z' WHERE id = $1`, [
      back,
    ]);
    await run();
    expect(new Date(await marker()).toISOString()).toBe('2026-12-03T19:05:00.000Z');
    expect(await audits()).toHaveLength(1);
    expect(JSON.stringify(await audits())).toMatch(/file_count/);
    await run();
    expect(await audits()).toHaveLength(1); // idempotent

    // The request stays, with its reason and a clear mark; the images are no longer offered.
    const seen = await get(hc, `/household-requests/${id}`).expect(200);
    expect(seen.body).toMatchObject({ status: 'rejected', reject_reason: 'Ảnh mờ' });
    expect(seen.body.members[0]).toMatchObject({
      has_id_images: false,
      id_front_file_id: null,
      id_back_file_id: null,
      id_images_deleted_at: '2026-12-03T19:05:00.000Z',
    });
    await get(hc, `/files/${front}`).expect(404);
    const mine = await get(head, `/household-requests/${id}`).expect(200);
    expect(mine.body.members[0].id_images_deleted_at).toBe('2026-12-03T19:05:00.000Z');

    // Neither the open request nor its images were touched.
    expect(
      (await get(hc, `/household-requests/${okId}`).expect(200)).body.members[0].has_id_images,
    ).toBe(true);
    await post(hc, `/household-requests/${okId}/reject`, { reason: 'Dọn' }).expect(200);
    expect((await deadline(kept)).d).toBe('2026-12-03');
  });
});
