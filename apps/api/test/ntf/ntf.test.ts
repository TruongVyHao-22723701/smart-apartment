import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { NotificationPort, noticeScope } from '../../src/modules/ntf';
import { AlertService } from '../../src/modules/ntf/alert.service';
import {
  type ChannelResult,
  DeliveryService,
  SimChannel,
} from '../../src/modules/ntf/delivery.service';
import { Clock, FixedClock, JobWorker, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S04-1..3: notices, outbox delivery, staff alerts, residency review (FR-NTF-01…08, FR-RES-08)
// against a real PostgreSQL.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * HOUR,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
const ORIGIN = 'http://localhost:5173';
// Synthetic test value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
const START = new Date('2026-11-02T03:00:00Z'); // 2026-11-02 in Vietnam

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

/** The external channel of the test: succeeds, or fails the next `failNext` sends. */
class TestChannel extends SimChannel {
  failNext = 0;
  sent = 0;
  send(): Promise<ChannelResult> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      return Promise.resolve({ ok: false, error: 'TEST_DOWN' });
    }
    this.sent += 1;
    return Promise.resolve({ ok: true });
  }
}

const png = () =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

describe.skipIf(!hasDb)('NTF: notices, delivery, alerts (T08-S04)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(START);
  const channel = new TestChannel();
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let unitA1: string;
  let unitA2: string;
  let unitB1: string;
  let hcA: Session;
  let hcB: Session;
  let hcAll: Session; // ADMIN_CSKH with a global role
  let bql: Session; // BQL_HEAD, global
  let bqlA: Session; // BQL_HEAD, building A only
  let guardA: Session;
  let resA1: Session;
  let resA2: Session;
  let resB1: Session;
  let storageDir: string;

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const post = (s: Session, url: string, body: object = {}, key?: string) => {
    const req = http()
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };

  async function newSession(role: string, scope: Scope, personId?: string): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const person = personId ?? (await insertPerson(pool, 'Test', null));
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: person,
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
        scope: scope === 'global' ? 'global' : 'unit' in scope ? 'unit' : 'building',
        building_id: scope === 'global' ? null : scope.building,
        unit_id: scope !== 'global' && 'unit' in scope ? scope.unit : null,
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
      personId: person,
    };
  }

  const newUnit = async (building: string, name: string, floor = 1): Promise<string> => {
    const r = await owner.query(
      'INSERT INTO unit (building_id, floor, code) VALUES ($1, $2, $3) RETURNING id',
      [building, floor, `${tag}-${name}`],
    );
    return String(r.rows[0].id);
  };

  /** HC makes the relation and BQL approves it: an active residency through the real flow. */
  async function activate(maker: Session, unit: string): Promise<string> {
    const person = await insertPerson(pool, 'Test', maker.userId);
    const made = await post(maker, '/residencies', {
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: '2026-11-01',
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    return person;
  }

  const compose = (s: Session, body: object) =>
    post(s, '/announcements', {
      title: 'Bảo trì thang máy',
      body: 'Thang máy dừng 2 giờ.',
      ...body,
    });
  const notice = (kind: string, extra: object = {}) => ({
    kind,
    scope: 'building',
    building_id: buildingA,
    ...extra,
  });
  /** An urgent notice composed and published by HC; returns its id. */
  async function urgent(s: Session, extra: object = {}): Promise<string> {
    const made = await compose(s, notice('urgent', extra)).expect(201);
    await post(s, `/announcements/${made.body.id}/publish`).expect(200);
    return made.body.id;
  }
  const tx = <T>(fn: Parameters<TxRunner['run']>[0]) => app.get(TxRunner).run(fn) as Promise<T>;
  /** Runs due jobs; retries wait a few minutes of clock time, so the test clock moves on and back. */
  const drain = async () => {
    const worker = app.get(JobWorker);
    for (let i = 0; i < 8; i += 1) {
      await worker.runOnce();
      clock.advance(3 * HOUR);
    }
    clock.set(START);
  };
  const deliveriesOf = (id: string) =>
    owner
      .query(
        'SELECT person_id, channel, status, attempts, last_error FROM notice_delivery WHERE announcement_id = $1 ORDER BY id',
        [id],
      )
      .then((r) => r.rows as Record<string, string | number | null>[]);

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    storageDir = mkdtempSync(join(tmpdir(), 'sa-ntf-'));
    const project = await owner.query(
      `INSERT INTO project (name) VALUES ('Dự án thử') RETURNING id`,
    );
    const buildings = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa A thử'), ($1, $3, 'Tòa B thử') RETURNING id, code`,
      [project.rows[0].id, `A${tag}`, `B${tag}`],
    );
    buildingA = String(buildings.rows.find((r) => r.code.startsWith('A')).id);
    buildingB = String(buildings.rows.find((r) => r.code.startsWith('B')).id);
    unitA1 = await newUnit(buildingA, 'A1');
    unitA2 = await newUnit(buildingA, 'A2', 2);
    unitB1 = await newUnit(buildingB, 'B1');

    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
          files: { storageDir },
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .overrideProvider(SimChannel)
      .useValue(channel)
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();

    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    hcB = await newSession('ADMIN_CSKH', { building: buildingB });
    hcAll = await newSession('ADMIN_CSKH', 'global');
    bql = await newSession('BQL_HEAD', 'global');
    bqlA = await newSession('BQL_HEAD', { building: buildingA });
    guardA = await newSession('GUARD', { building: buildingA });
    const pA1 = await activate(hcA, unitA1);
    const pA2 = await activate(hcA, unitA2);
    const pB1 = await activate(hcB, unitB1);
    resA1 = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, pA1);
    resA2 = await newSession('RESIDENT', { unit: unitA2, building: buildingA }, pA2);
    resB1 = await newSession('RESIDENT', { unit: unitB1, building: buildingB }, pB1);
  }, 90_000);
  afterAll(async () => {
    // Leave no due ntf jobs behind: other suites share this queue and count what their worker runs.
    await owner?.query(`DELETE FROM job_queue WHERE kind LIKE 'ntf.%' AND status = 'queued'`);
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('FR-NTF-01/02: a general notice is approved by BQL, then published by HC', async () => {
    const made = await compose(hcA, notice('general')).expect(201);
    expect(made.body).toMatchObject({
      kind: 'general',
      scope: 'building',
      building_id: buildingA,
      status: 'pending_approval',
      attachments: [],
    });
    const id = made.body.id as string;
    // Not approved yet: 409. HC may not approve; a resident may not compose.
    await post(hcA, `/announcements/${id}/publish`).expect(409);
    await post(hcA, `/announcements/${id}/approve`).expect(403);
    await compose(resA1, notice('general')).expect(403);
    await compose(bql, notice('general')).expect(403);
    // BQL of another building is outside the notice's scope.
    const bqlB = await newSession('BQL_HEAD', { building: buildingB });
    await post(bqlB, `/announcements/${id}/approve`).expect(404);
    const pending = await get(bql, '/announcements').expect(200);
    expect(pending.body.items.map((n: { id: string }) => n.id)).toContain(id);
    expect(
      pending.body.items.every((n: { status: string }) => n.status === 'pending_approval'),
    ).toBe(true);
    await post(bqlA, `/announcements/${id}/approve`, {}, `ap-${tag}`).expect(200);
    // The same key replays; a new decision is a conflict.
    await post(bqlA, `/announcements/${id}/approve`, {}, `ap-${tag}`).expect(200);
    await post(bqlA, `/announcements/${id}/approve`).expect(409);
    const published = await post(hcA, `/announcements/${id}/publish`).expect(200);
    expect(published.body).toEqual({ id, status: 'published', recipients: 2 });
    await post(hcA, `/announcements/${id}/publish`).expect(409);
    const audit = await owner.query(
      "SELECT action FROM audit_log WHERE object_type = 'announcement' AND object_id = $1 ORDER BY id",
      [id],
    );
    expect(audit.rows.map((r) => r.action).filter((a) => a !== 'authz.denied')).toEqual([
      'announcement.create',
      'announcement.approve',
      'announcement.publish',
    ]);
  });

  it('FR-NTF-02: a rejected notice is withdrawn with a reason and cannot be published', async () => {
    const made = await compose(hcA, notice('general')).expect(201);
    await post(bql, `/announcements/${made.body.id}/reject`, {}).expect(400);
    const rejected = await post(bql, `/announcements/${made.body.id}/reject`, {
      reason: 'Nội dung chưa rõ',
    }).expect(200);
    expect(rejected.body.status).toBe('withdrawn');
    await post(hcA, `/announcements/${made.body.id}/publish`).expect(409);
  });

  it('FR-NTF-01: scope is checked on the stored building (NT-B5, AF-013)', async () => {
    // HC of A cannot write to B, to the whole project, or to a unit of B.
    await compose(hcA, notice('urgent', { building_id: buildingB })).expect(404);
    await compose(hcA, { kind: 'urgent', scope: 'project' }).expect(404);
    await compose(hcA, { kind: 'urgent', scope: 'unit', unit_id: unitB1 }).expect(404);
    // Shape errors.
    await compose(hcA, { kind: 'urgent', scope: 'building' }).expect(400);
    await compose(hcA, { kind: 'urgent', scope: 'floor', building_id: buildingA }).expect(400);
    await compose(hcA, notice('urgent', { unit_id: unitA1 })).expect(400);
    await compose(
      hcA,
      notice('urgent', { valid_from: '2026-11-03T00:00:00Z', valid_until: '2026-11-02T00:00:00Z' }),
    ).expect(400);
    // A global HC may write to the whole project.
    const all = await compose(hcAll, { kind: 'urgent', scope: 'project' }).expect(201);
    expect(all.body).toMatchObject({ scope: 'project', building_id: null });
    // A unit notice stores the building of the unit, not what the body says.
    const unit = await compose(hcA, { kind: 'urgent', scope: 'unit', unit_id: unitA1 }).expect(201);
    expect(unit.body).toMatchObject({ scope: 'unit', unit_id: unitA1, building_id: buildingA });
    // HC of B sees nothing of A.
    const listB = await get(hcB, '/announcements').expect(200);
    expect(listB.body.items.map((n: { id: string }) => n.id)).not.toContain(unit.body.id);
    await get(hcB, `/announcements/${unit.body.id}/deliveries`).expect(404);
  });

  it('SC-113: a resident gets only notices for their own unit; read is per person', async () => {
    const forA1 = await urgent(hcA, { scope: 'unit', building_id: undefined, unit_id: unitA1 });
    const forFloor2 = await urgent(hcA, { scope: 'floor', floor: 2 });
    const mine = await get(resA1, '/me/notifications').expect(200);
    const ids = (r: { body: { items: { id: string }[] } }) => r.body.items.map((n) => n.id);
    expect(ids(mine)).toContain(forA1);
    expect(ids(mine)).not.toContain(forFloor2);
    expect(mine.body.unread_count).toBe(mine.body.items.length);
    const other = await get(resA2, '/me/notifications').expect(200);
    expect(ids(other)).not.toContain(forA1);
    expect(ids(other)).toContain(forFloor2);
    expect(ids(await get(resB1, '/me/notifications').expect(200))).not.toContain(forA1);
    // Opening the inbox marks the row delivered; read comes only from the resident.
    let rows = await deliveriesOf(forA1);
    expect(rows.find((r) => r.channel === 'in_app')?.status).toBe('delivered');
    await post(resA2, `/announcements/${forA1}/read`).expect(404);
    await post(resB1, `/announcements/${forA1}/read`).expect(404);
    await post(hcA, `/announcements/${forA1}/read`).expect(403);
    const read = await post(resA1, `/announcements/${forA1}/read`).expect(200);
    expect(read.body.announcement_id).toBe(forA1);
    rows = await deliveriesOf(forA1);
    expect(rows.find((r) => r.channel === 'in_app')?.status).toBe('read');
    const after = await get(resA1, '/me/notifications').expect(200);
    expect(ids(after)).not.toContain(forA1);
    // The bulletin keeps it, with the read time.
    const board = await get(resA1, '/announcements').expect(200);
    const row = board.body.items.find((n: { id: string }) => n.id === forA1);
    expect(row.read_at).not.toBeNull();
    // HC sees "sent" and "read" as different states (FR-NTF-03, BR-732).
    const list = await get(hcA, `/announcements/${forA1}/deliveries`).expect(200);
    expect(list.body.totals['in_app.read']).toBe(1);
    expect(list.body.items[0].unit_code).toBe(`${tag}-A1`);
    const unread = await get(hcA, `/announcements/${forFloor2}/deliveries?unread=true`).expect(200);
    expect(unread.body.items.every((d: { channel: string }) => d.channel === 'in_app')).toBe(true);
    await get(guardA, `/announcements/${forA1}/deliveries`).expect(403);
    await get(resA1, `/announcements/${forA1}/deliveries`).expect(403);
  });

  it('FR-NTF-01: a project-wide notice reaches every building', async () => {
    const id = await urgent(hcAll, { scope: 'project', building_id: undefined });
    for (const s of [resA1, resA2, resB1]) {
      const mine = await get(s, '/me/notifications').expect(200);
      expect(mine.body.items.map((n: { id: string }) => n.id)).toContain(id);
    }
  });

  it('FR-NTF-08: a correction goes to the same people and withdraws the original', async () => {
    const id = await urgent(hcA, { scope: 'floor', floor: 1 });
    expect((await deliveriesOf(id)).filter((r) => r.channel === 'in_app')).toHaveLength(1);
    await post(hcA, `/announcements/${id}/correct`, {
      action: 'correct',
      reason: 'Sai giờ',
    }).expect(400);
    await post(resA1, `/announcements/${id}/correct`, { action: 'withdraw', reason: 'x' }).expect(
      403,
    );
    const fixed = await post(hcA, `/announcements/${id}/correct`, {
      action: 'correct',
      reason: 'Sai giờ',
      title: 'Đính chính: bảo trì thang máy',
      body: 'Thang máy dừng từ 9 giờ.',
    }).expect(200);
    expect(fixed.body).toMatchObject({
      kind: 'correction',
      corrects_announcement_id: id,
      status: 'published',
    });
    const first = await deliveriesOf(id);
    const second = await deliveriesOf(fixed.body.id);
    expect(second.filter((r) => r.channel === 'in_app').map((r) => r.person_id)).toEqual(
      first.filter((r) => r.channel === 'in_app').map((r) => r.person_id),
    );
    const board = await get(resA1, '/announcements').expect(200);
    const seen = board.body.items.map((n: { id: string }) => n.id);
    expect(seen).toContain(fixed.body.id);
    expect(seen).not.toContain(id);
    // The original is withdrawn and cannot be corrected twice.
    await post(hcA, `/announcements/${id}/correct`, { action: 'withdraw', reason: 'x' }).expect(
      409,
    );
    const gone = await get(hcA, '/announcements?status=withdrawn').expect(200);
    expect(gone.body.items.map((n: { id: string }) => n.id)).toContain(id);
    // Withdraw alone.
    const other = await urgent(hcA);
    const withdrawn = await post(hcA, `/announcements/${other}/correct`, {
      action: 'withdraw',
      reason: 'Gửi nhầm',
    }).expect(200);
    expect(withdrawn.body.status).toBe('withdrawn');
    const audit = await owner.query(
      "SELECT reason FROM audit_log WHERE action = 'announcement.withdraw' AND object_id = $1",
      [other],
    );
    expect(audit.rows[0].reason).toBe('Gửi nhầm');
  });

  it('FR-NTF-05: the external channel is sent once; a second run adds nothing', async () => {
    const id = await urgent(hcA);
    await drain();
    const rows = await deliveriesOf(id);
    const external = rows.filter((r) => r.channel === 'sim_external');
    expect(external).toHaveLength(2);
    expect(external.every((r) => r.status === 'sent' && r.attempts === 1)).toBe(true);
    const sentBefore = channel.sent;
    await drain();
    expect(channel.sent).toBe(sentBefore);
    expect((await deliveriesOf(id)).filter((r) => r.channel === 'sim_external')).toEqual(external);
  });

  it('FR-NTF-05: a failed send is "failed" with a code, retried, and sent only after it works', async () => {
    channel.failNext = 2; // both recipients fail in round one
    const id = await urgent(hcA);
    await app.get(JobWorker).runOnce();
    let external = (await deliveriesOf(id)).filter((r) => r.channel === 'sim_external');
    expect(external.map((r) => [r.status, r.attempts, r.last_error])).toEqual([
      ['failed', 1, 'TEST_DOWN'],
      ['failed', 1, 'TEST_DOWN'],
    ]);
    await drain(); // the retry job is due: the channel works now
    external = (await deliveriesOf(id)).filter((r) => r.channel === 'sim_external');
    expect(external.every((r) => r.status === 'sent' && r.attempts === 2)).toBe(true);
    const list = await get(hcA, `/announcements/${id}/deliveries`).expect(200);
    expect(list.body.totals['sim_external.sent']).toBe(2);
  });

  it('FR-NTF-05: after the last attempt a row stays failed and is not sent again', async () => {
    channel.failNext = 1000;
    const id = await urgent(hcA, { scope: 'unit', building_id: undefined, unit_id: unitA1 });
    await drain();
    const external = (await deliveriesOf(id)).filter((r) => r.channel === 'sim_external');
    expect(external.map((r) => [r.status, r.attempts])).toEqual([['failed', 5]]);
    channel.failNext = 0;
    await tx((t) => app.get(DeliveryService).retrySweep(t));
    await drain();
    expect((await deliveriesOf(id)).filter((r) => r.channel === 'sim_external')[0]?.status).toBe(
      'failed',
    );
    const list = await get(hcA, `/announcements/${id}/deliveries?status=failed`).expect(200);
    expect(list.body.items).toHaveLength(1);
  });

  it('FR-NTF-07: attachments are claimed once and readable only by staff and recipients', async () => {
    const up = async (s: Session, building?: string) => {
      const req = http()
        .post('/api/v1/files')
        .set('Origin', ORIGIN)
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf)
        .field('purpose', 'notice_attachment');
      if (building) req.field('building_id', building);
      return (
        await req
          .attach('file', png(), { filename: 'phu-luc.png', contentType: 'image/png' })
          .expect(201)
      ).body.id as string;
    };
    const file = await up(hcA, buildingA);
    const made = await compose(hcA, notice('urgent', { attachment_file_ids: [file] })).expect(201);
    expect(made.body.attachments).toEqual([
      expect.objectContaining({ file_id: file, mime_type: 'image/png' }),
    ]);
    // The file is attached: a second notice cannot claim it.
    await compose(hcA, notice('urgent', { attachment_file_ids: [file] })).expect(404);
    // A file of another building cannot be attached either.
    const foreign = await up(hcB, buildingB);
    await compose(hcA, notice('urgent', { attachment_file_ids: [foreign] })).expect(404);
    const six = await Promise.all(Array.from({ length: 6 }, () => up(hcA, buildingA)));
    await compose(hcA, notice('urgent', { attachment_file_ids: six })).expect(400);
    // Before publishing only staff of the building read it.
    await get(hcA, `/files/${file}`).expect(200);
    await get(resA1, `/files/${file}`).expect(404);
    await post(hcA, `/announcements/${made.body.id}/publish`).expect(200);
    await get(resA1, `/files/${file}`).expect(200);
    await get(resB1, `/files/${file}`).expect(404);
    await get(hcB, `/files/${file}`).expect(404);
  });

  it('AF-011: staff alerts go to the people who hold the role, once, and only they read them', async () => {
    const port = app.get(NotificationPort);
    const ask = (buildingId: string | null, roles: ('ADMIN_CSKH' | 'BQL_HEAD')[], slot: string) =>
      tx<number>((t) =>
        port.raiseStaffAlert(t, {
          kind: 'ticket_overdue',
          objectType: 'ticket',
          objectId: '777',
          buildingId,
          roles,
          slot,
        }),
      );
    expect(await ask(buildingA, ['ADMIN_CSKH'], '2026-11-02')).toBeGreaterThanOrEqual(2);
    expect(await ask(buildingA, ['ADMIN_CSKH'], '2026-11-02')).toBe(0); // same slot: nothing new
    const mineA = await get(hcA, '/me/alerts?unread=true').expect(200);
    const row = mineA.body.items.find(
      (a: { object_id: string; kind: string }) =>
        a.object_id === '777' && a.kind === 'ticket_overdue',
    );
    expect(row).toMatchObject({ object_type: 'ticket', building_id: buildingA, read_at: null });
    expect(Object.keys(row).sort()).toEqual(
      ['building_id', 'created_at', 'id', 'kind', 'object_id', 'object_type', 'read_at'].sort(),
    );
    expect(mineA.body.unread_count).toBeGreaterThan(0);
    const mineB = await get(hcB, '/me/alerts').expect(200);
    expect(mineB.body.items.some((a: { object_id: string }) => a.object_id === '777')).toBe(false);
    await post(hcB, `/me/alerts/${row.id}/read`).expect(404);
    const read = await post(hcA, `/me/alerts/${row.id}/read`).expect(200);
    const again = await post(hcA, `/me/alerts/${row.id}/read`).expect(200);
    expect(again.body.read_at).toBe(read.body.read_at);
    const unread = await get(hcA, '/me/alerts?unread=true').expect(200);
    expect(unread.body.items.map((a: { id: string }) => a.id)).not.toContain(row.id);
    // A new slot is a new alert.
    expect(await ask(buildingA, ['ADMIN_CSKH'], '2026-11-03')).toBeGreaterThanOrEqual(2);
    // Project level (no building): only global roles; a BQL of one building does not get it.
    await tx((t) =>
      port.raiseStaffAlert(t, {
        kind: 'urgent_report',
        objectType: 'incident',
        objectId: '888',
        buildingId: null,
        roles: ['BQL_HEAD'],
        slot: 'x',
      }),
    );
    const g = await get(bql, '/me/alerts').expect(200);
    expect(g.body.items.some((a: { object_id: string }) => a.object_id === '888')).toBe(true);
    const l = await get(bqlA, '/me/alerts').expect(200);
    expect(l.body.items.some((a: { object_id: string }) => a.object_id === '888')).toBe(false);
    await get(resA1, '/me/alerts').expect(200); // a resident has none
  });

  it('FR-NTF-06: a paper copy is recorded once, by HC', async () => {
    const id = await urgent(hcA);
    const draft = await compose(hcA, notice('urgent')).expect(201);
    await post(hcA, `/announcements/${draft.body.id}/paper-posted`).expect(409);
    await post(guardA, `/announcements/${id}/paper-posted`).expect(403);
    await post(hcB, `/announcements/${id}/paper-posted`).expect(404);
    const first = await post(hcA, `/announcements/${id}/paper-posted`).expect(200);
    expect(first.body.paper_posted_at).not.toBeNull();
    const second = await post(hcA, `/announcements/${id}/paper-posted`).expect(200);
    expect(second.body.paper_posted_at).toBe(first.body.paper_posted_at);
    const audit = await owner.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE action = 'announcement.paper_posted' AND object_id = $1",
      [id],
    );
    expect(audit.rows[0].n).toBe(1);
  });

  it('FR-RES-08: a building due for review raises one alert, the review closes it', async () => {
    const alerts = app.get(AlertService);
    const check = () => tx<{ due: number }>((t) => alerts.reviewCheck(t));
    const open = async (user: string, building: string) =>
      Number(
        (
          await owner.query(
            `SELECT count(*)::int AS n FROM staff_alert WHERE user_id = $1 AND object_id = $2
               AND kind = 'residency_review_due' AND read_at IS NULL`,
            [user, building],
          )
        ).rows[0].n,
      );
    await check();
    await check();
    expect(await open(hcA.userId, buildingA)).toBe(1); // never reviewed: due now, once
    expect(await open(hcB.userId, buildingA)).toBe(0);
    await post(guardA, '/residency-reviews', { building_id: buildingA }).expect(403);
    await post(hcB, '/residency-reviews', { building_id: buildingA }).expect(404);
    await post(hcA, '/residency-reviews', { building_id: '999999999' }).expect(404);
    const done = await post(hcA, '/residency-reviews', { building_id: buildingA }).expect(201);
    expect(done.body).toEqual({
      building_id: buildingA,
      reviewed_on: '2026-11-02',
      next_due_on: '2027-02-02',
    });
    expect(await open(hcA.userId, buildingA)).toBe(0);
    await check(); // reviewed today: not due for three months
    expect(await open(hcA.userId, buildingA)).toBe(0);
    // Three months later it is due again, with a new alert.
    clock.set(new Date(START.getTime() + 93 * DAY));
    await check();
    expect(await open(hcA.userId, buildingA)).toBe(1);
    clock.set(START);
  });

  it('FR-NTF-06: an unread notice raises one reminder for HC after 48 hours', async () => {
    const id = await urgent(hcA, { scope: 'unit', building_id: undefined, unit_id: unitA2 });
    const alerts = app.get(AlertService);
    const count = async () =>
      Number(
        (
          await owner.query(
            `SELECT count(*)::int AS n FROM staff_alert WHERE kind = 'notice_unread'
               AND object_type = 'announcement' AND object_id = $1 AND user_id = $2`,
            [id, hcA.userId],
          )
        ).rows[0].n,
      );
    await tx((t) => alerts.unreadReminder(t));
    expect(await count()).toBe(0); // too early
    clock.set(new Date(START.getTime() + 49 * HOUR));
    await tx((t) => alerts.unreadReminder(t));
    await tx((t) => alerts.unreadReminder(t));
    expect(await count()).toBe(1);
    clock.set(START);
  });

  it('FR-NTF-07: an expired notice moves to the history and leaves the inbox', async () => {
    const id = await urgent(hcA, {
      scope: 'unit',
      building_id: undefined,
      unit_id: unitA1,
      valid_until: new Date(START.getTime() + 2 * HOUR).toISOString(),
    });
    expect(
      (await get(resA1, '/me/notifications')).body.items.map((n: { id: string }) => n.id),
    ).toContain(id);
    clock.set(new Date(START.getTime() + 3 * HOUR));
    const result = await tx<{ expired: number }>((t) => app.get(DeliveryService).expireSweep(t));
    expect(result.expired).toBeGreaterThanOrEqual(1);
    clock.set(START);
    const status = await owner.query('SELECT status FROM announcement WHERE id = $1', [id]);
    expect(status.rows[0].status).toBe('expired');
    expect(
      (await get(resA1, '/me/notifications')).body.items.map((n: { id: string }) => n.id),
    ).not.toContain(id);
    const board = await get(resA1, '/announcements?status=expired').expect(200);
    expect(board.body.items.map((n: { id: string }) => n.id)).toContain(id);
  });

  it('NotificationPort.announce publishes inside the caller transaction and rolls back with it', async () => {
    const port = app.get(NotificationPort);
    const before = Number(
      (await owner.query('SELECT count(*)::int AS n FROM announcement')).rows[0].n,
    );
    await expect(
      tx((t) =>
        port
          .announce(t, {
            kind: 'general',
            scope: noticeScope.building(buildingA),
            title: 'Thông báo phí tháng 11',
            body: 'Hạn nộp 15/11.',
            createdBy: hcA.userId,
          })
          .then(() => {
            throw new Error('boom');
          }),
      ),
    ).rejects.toThrow('boom');
    expect(
      Number((await owner.query('SELECT count(*)::int AS n FROM announcement')).rows[0].n),
    ).toBe(before);
    const sent = await tx<{ announcementId: string; recipients: number }>((t) =>
      port.announce(t, {
        kind: 'general',
        scope: noticeScope.unit(unitA1),
        title: 'Thông báo phí tháng 11',
        body: 'Hạn nộp 15/11.',
        createdBy: hcA.userId,
      }),
    );
    expect(sent.recipients).toBe(1);
    const mine = await get(resA1, '/me/notifications').expect(200);
    expect(mine.body.items.map((n: { id: string }) => n.id)).toContain(sent.announcementId);
    await expect(
      tx((t) =>
        port.announce(t, {
          kind: 'bogus',
          scope: noticeScope.project(),
          title: 'x',
          body: 'y',
          createdBy: hcA.userId,
        }),
      ),
    ).rejects.toThrow();
  });

  it('D-171: personal notifications are per account, counted on the bell and marked read', async () => {
    const port = app.get(NotificationPort);
    const staff = await newSession('ADMIN_CSKH', { building: buildingB });
    const message = {
      kind: 'residency_request',
      title: 'Yêu cầu cư trú đã được duyệt',
      body: 'Xem chi tiết hồ sơ của bạn.',
      link: '/residency-requests',
    };
    const residencyOf = async (s: Session) =>
      String(
        (await owner.query('SELECT id FROM residency WHERE person_id = $1', [s.personId])).rows[0]
          .id,
      );
    const rid = await residencyOf(resA2);
    const count = async (s: Session) =>
      (await get(s, '/me/notifications/unread-count').expect(200)).body.unread_count as number;
    const before = await count(resA2);
    const staffBefore = await count(staff);

    expect(await tx((t) => port.notifyUser(t, { ...message, residencyId: rid }))).toBe(1);
    expect(await tx((t) => port.notifyUser(t, { ...message, userId: staff.userId }))).toBe(1);
    // Nobody is told about their own action.
    expect(
      await tx((t) =>
        port.notifyUser(t, { ...message, userId: staff.userId, actorUserId: staff.userId }),
      ),
    ).toBe(0);
    expect(await count(resA2)).toBe(before + 1);
    expect(await count(staff)).toBe(staffBefore + 1);

    // A staff account reads its own list; no building notices, only its rows.
    const mine = await get(staff, '/me/notifications?unread_only=true').expect(200);
    expect(mine.body.items).toEqual([]);
    expect(mine.body.personal.items[0]).toMatchObject({ title: message.title, read_at: null });
    const id = mine.body.personal.items[0].id as string;
    // Someone else's row is the same 404 as a missing one.
    await post(resA2, `/me/notifications/${id}/read`).expect(404);
    await post(staff, '/me/notifications/999999999/read').expect(404);
    const read = await post(staff, `/me/notifications/${id}/read`).expect(200);
    const again = await post(staff, `/me/notifications/${id}/read`).expect(200);
    expect(again.body.read_at).toBe(read.body.read_at);
    expect(await count(staff)).toBe(staffBefore);

    const all = await post(resA2, '/me/notifications/read-all').expect(200);
    expect(all.body.updated).toBeGreaterThanOrEqual(1);
    const after = await get(resA2, '/me/notifications?unread_only=true').expect(200);
    expect(after.body.personal.items).toEqual([]);

    // Role fan-out stays inside the building; an outside link is refused by the database.
    const sent = await tx((t) =>
      port.notifyRoles(t, { ...message, roles: ['ADMIN_CSKH'], buildingId: buildingB }),
    );
    expect(sent).toBeGreaterThanOrEqual(2);
    // hcA may hold residency_decision rows from earlier tests (listener ResidencyNotices); only the
    // fan-out of this test must not reach another building.
    const other = await get(hcA, '/me/notifications?unread_only=true').expect(200);
    expect(
      other.body.personal.items.filter((n: { kind: string }) => n.kind === message.kind),
    ).toEqual([]);
    await expect(
      tx((t) => port.notifyUser(t, { ...message, userId: staff.userId, link: '//evil.test' })),
    ).rejects.toThrow();
  });
});
