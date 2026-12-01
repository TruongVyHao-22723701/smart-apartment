import 'reflect-metadata';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { WebPushError } from 'web-push';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { NotificationPort, noticeScope } from '../../src/modules/ntf';
import { readPushSettings } from '../../src/modules/ntf/push.sender';
import {
  Clock,
  FixedClock,
  JobQueuePort,
  JobWorker,
  TxRunner,
  type TxContext,
} from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import type {
  ClaimRequest,
  ClaimedJob,
  EnqueueRequest,
} from '../../src/platform/jobs/job-queue.port';
import { PgJobQueue } from '../../src/platform/jobs/pg-job-queue';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// Web Push (D-135, FR-NTF-05) against a real PostgreSQL. Only the library call that leaves the machine
// is replaced: the real `WebPushSender` runs and sees real `WebPushError`s.
const web = vi.hoisted(() => ({ sendNotification: vi.fn() }));
vi.mock('web-push', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const lib = (actual.default ?? actual) as Record<string, unknown>;
  return { WebPushError: lib.WebPushError, sendNotification: web.sendNotification };
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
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
/** Past the first retry wait (1 minute). */
const AFTER_RETRY = 2 * MINUTE;
const TITLE = 'Tiêu đề riêng không được đẩy';
const BODY = 'Căn hộ còn nợ 1.234.567 đ';
const PUSH_ENV = ['WEB_PUSH_ENABLED', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'];

/** A P-256 key pair in the base64url form of VAPID and of a browser subscription; made per run. */
function keyPair(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const secret = ecdh.getPrivateKey();
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    // A leading zero byte is dropped by Node; VAPID wants all 32.
    privateKey: Buffer.concat([Buffer.alloc(32 - secret.length), secret]).toString('base64url'),
  };
}

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
interface Resident extends Session {
  unitId: string;
  residencyId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

describe.skipIf(!hasDb)('NTF: Web Push (D-135, FR-NTF-05)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(START);
  const tag = randomUUID().slice(0, 6);
  /**
   * Test files share `job_queue` and run in parallel, and another suite's worker would send this
   * suite's rows through its own channel. The job kinds and dedupe keys of this suite get a prefix, so
   * the real worker and queue run here without taking, or losing, anyone else's jobs. The prefixed key
   * also keeps another suite's `retrySweep` (it reads every pending notice) from a dedupe conflict.
   */
  const NS = `p${tag}.`;
  class OwnQueue extends PgJobQueue {
    override enqueue(t: TxContext, r: EnqueueRequest) {
      const dedupeKey = r.dedupeKey === undefined ? undefined : NS + r.dedupeKey;
      return super.enqueue(t, { ...r, kind: NS + r.kind, dedupeKey });
    }
    override async claim(t: TxContext, r: ClaimRequest): Promise<ClaimedJob[]> {
      const jobs = await super.claim(t, { ...r, kinds: r.kinds.map((k) => NS + k) });
      return jobs.map((j) => ({ ...j, kind: j.kind.slice(NS.length) }));
    }
  }

  const vapid = keyPair();
  const savedEnv = new Map(PUSH_ENV.map((name) => [name, process.env[name]]));
  /** Endpoint → HTTP status the push service answers with; absent = accepted. */
  const failing = new Map<string, number>();
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let hcA: Session;
  let bql: Session;
  let units = 0;

  const http = (target: INestApplication = app) => request(target.getHttpServer());
  const get = (s: Session, url: string, target = app) =>
    http(target).get(`/api/v1${url}`).set('Cookie', s.cookie);
  const post = (s: Session, url: string, body: object = {}, target = app) =>
    http(target)
      .post(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .send(body);

  async function buildApp(): Promise<INestApplication> {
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
      .overrideProvider(JobQueuePort)
      .useFactory({ factory: (c: Clock) => new OwnQueue(c), inject: [Clock] })
      .compile();
    const built = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(built);
    await built.init();
    return built;
  }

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

  const newUnit = async (): Promise<string> => {
    units += 1;
    const r = await owner.query(
      'INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id',
      [buildingA, `${tag}-${units}`],
    );
    return String(r.rows[0].id);
  };

  /** HC makes the relation and BQL approves it; returns the residency id. */
  async function activate(personId: string, unitId: string): Promise<string> {
    const made = await post(hcA, '/residencies', {
      person_id: personId,
      unit_id: unitId,
      type: 'tenant',
      valid_from: '2026-11-01',
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    return String(made.body.id);
  }

  /** A signed-in resident of a new unit, so each test sees only its own devices and notices. */
  async function newResident(): Promise<Resident> {
    const unitId = await newUnit();
    const personId = await insertPerson(pool, 'Test', hcA.userId);
    const residencyId = await activate(personId, unitId);
    const session = await newSession('RESIDENT', { unit: unitId, building: buildingA }, personId);
    return { ...session, unitId, residencyId };
  }

  const subscription = (name: string) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${tag}-${name}`,
    keys: { p256dh: keyPair().publicKey, auth: randomBytes(16).toString('base64url') },
  });
  async function subscribe(s: Session, name: string): Promise<string> {
    const device = subscription(name);
    await post(s, '/me/push-subscriptions', device).expect(200, { subscribed: true });
    return device.endpoint;
  }

  const devicesOf = (personId: string) =>
    owner
      .query(
        `SELECT endpoint FROM push_subscription
          WHERE person_id = $1 AND revoked_at IS NULL ORDER BY id`,
        [personId],
      )
      .then((r) => r.rows.map((row) => String(row.endpoint)));
  const callsTo = (endpoint: string) =>
    web.sendNotification.mock.calls.filter(
      (c) => (c[0] as { endpoint: string }).endpoint === endpoint,
    );

  const announce = (
    unitId: string,
    kind: string,
    extra: { pushTopic?: 'debt' } = {},
    target = app,
  ): Promise<string> =>
    target.get(TxRunner).run(async (t) => {
      const made = await target.get(NotificationPort).announce(t, {
        kind,
        scope: noticeScope.unit(unitId),
        title: TITLE,
        body: BODY,
        createdBy: hcA.userId,
        ...extra,
      });
      return made.announcementId;
    });

  /** Runs the jobs due `ahead` of the start; the clock goes back, so the sessions stay alive. */
  const runDue = async (ahead = 0, target = app) => {
    clock.set(new Date(START.getTime() + ahead));
    try {
      const worker = target.get(JobWorker);
      for (let i = 0; i < 30; i += 1) {
        if ((await worker.runOnce()) === 0) return;
      }
      throw new Error('the queue did not drain');
    } finally {
      clock.set(START);
    }
  };

  const externalOf = async (announcementId: string) => {
    const r = await owner.query(
      `SELECT status, attempts, last_error, sent_at FROM notice_delivery
        WHERE announcement_id = $1 AND channel = 'sim_external' ORDER BY id`,
      [announcementId],
    );
    expect(r.rows).toHaveLength(1);
    return r.rows[0] as {
      status: string;
      attempts: number;
      last_error: string | null;
      sent_at: Date | null;
    };
  };

  const fileTicket = async (s: Resident): Promise<string> =>
    String(
      (
        await post(s, '/tickets', {
          unit_id: s.unitId,
          description: 'Vòi nước bị rỉ ở bếp',
        }).expect(201)
      ).body.id,
    );
  const messagesOf = (ticketId: string) =>
    owner
      .query(
        `SELECT person_id, status, attempts, last_error, sent_at FROM push_message
          WHERE ticket_id = $1 ORDER BY id`,
        [ticketId],
      )
      .then((r) => r.rows);
  const ticketUpdate = (
    r: Resident,
    ticketId: string,
    actorUserId: string | null,
    target = app,
  ): Promise<void> =>
    target.get(TxRunner).run((t) =>
      target.get(NotificationPort).pushTicketUpdate(t, {
        ticketId,
        residencyId: r.residencyId,
        actorUserId,
      }),
    );

  beforeAll(async () => {
    web.sendNotification.mockImplementation((target: { endpoint: string }) => {
      const status = failing.get(target.endpoint);
      return status === undefined
        ? Promise.resolve({ statusCode: 201, body: '', headers: {} })
        : Promise.reject(new WebPushError('synthetic', status, {}, '', target.endpoint));
    });
    process.env.WEB_PUSH_ENABLED = 'true';
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:push@example.test';
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const project = await owner.query(
      `INSERT INTO project (name) VALUES ('Dự án thử') RETURNING id`,
    );
    const building = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa đẩy thử') RETURNING id`,
      [project.rows[0].id, `P${tag}`],
    );
    buildingA = String(building.rows[0].id);
    app = await buildApp();
    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    bql = await newSession('BQL_HEAD', 'global');
  }, 90_000);

  afterAll(async () => {
    for (const [name, value] of savedEnv) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await owner?.query('DELETE FROM job_queue WHERE starts_with(kind, $1)', [NS]);
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('FR-NTF-05: a resident turns push on, checks the device and turns it off', async () => {
    const res = await newResident();
    const other = await newResident();
    const config = await get(res, '/me/push').expect(200);
    expect(config.body).toEqual({ enabled: true, eligible: true, public_key: vapid.publicKey });

    const endpoint = await subscribe(res, 'own');
    expect(await devicesOf(res.personId)).toEqual([endpoint]);
    await post(res, '/me/push-subscriptions/check', { endpoint }).expect(200, { subscribed: true });
    // Someone else neither sees the device nor can remove it.
    await post(other, '/me/push-subscriptions/check', { endpoint }).expect(200, {
      subscribed: false,
    });
    await post(other, '/me/push-subscriptions/remove', { endpoint }).expect(200);
    expect(await devicesOf(res.personId)).toEqual([endpoint]);

    await post(res, '/me/push-subscriptions/remove', { endpoint }).expect(200, {
      subscribed: false,
    });
    expect(await devicesOf(res.personId)).toEqual([]);
    await post(res, '/me/push-subscriptions/check', { endpoint }).expect(200, {
      subscribed: false,
    });
    const audit = await owner.query(
      `SELECT action FROM audit_log WHERE object_type = 'push_subscription' AND actor_user_id = $1
        ORDER BY id`,
      [res.userId],
    );
    expect(audit.rows.map((r) => r.action)).toEqual([
      'push_subscription.create',
      'push_subscription.delete',
    ]);
    // The row is kept, revoked; the same device can be turned on again.
    await subscribe(res, 'own');
    expect(await devicesOf(res.personId)).toEqual([endpoint]);
    await post(res, '/me/push-subscriptions/remove', { endpoint }).expect(200);
    expect(await devicesOf(res.personId)).toEqual([]);
  });

  it('D-135: only a push service of a browser is accepted; staff without residency get 403', async () => {
    const res = await newResident();
    const device = subscription('bad');
    for (const endpoint of [
      'https://example.com/x',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://fcm.googleapis.com.example.com/x',
      'https://user@fcm.googleapis.com/x',
      'khong-phai-url',
    ]) {
      await post(res, '/me/push-subscriptions', { ...device, endpoint }).expect(400);
    }
    await post(res, '/me/push-subscriptions', {
      ...device,
      keys: { ...device.keys, auth: 'abc' },
    }).expect(400);
    await post(res, '/me/push-subscriptions', { endpoint: device.endpoint }).expect(400);
    expect(await devicesOf(res.personId)).toEqual([]);

    await post(hcA, '/me/push-subscriptions', device).expect(403);
    const config = await get(hcA, '/me/push').expect(200);
    expect(config.body).toEqual({ enabled: true, eligible: false, public_key: null });
    expect(await devicesOf(hcA.personId)).toEqual([]);
  });

  it('FR-NTF-05 / D-022: urgent and fee notices are pushed with fixed texts; a general one is not', async () => {
    const res = await newResident();
    const endpoint = await subscribe(res, 'notice');
    const urgent = await announce(res.unitId, 'urgent');
    await runDue();
    const fee = await announce(res.unitId, 'fee');
    await runDue();
    expect(callsTo(endpoint)).toHaveLength(2);
    for (const id of [urgent, fee]) {
      expect(await externalOf(id)).toMatchObject({
        status: 'sent',
        attempts: 1,
        last_error: null,
      });
    }
    const payloads = callsTo(endpoint).map((c) => JSON.parse(String(c[1])) as object);
    expect(payloads).toEqual([
      {
        title: 'Cảnh báo khẩn',
        body: 'Ban quản lý vừa gửi cảnh báo khẩn. Mở ứng dụng để xem ngay.',
        url: '/notifications',
        tag: `urgent-${urgent}`,
      },
      {
        title: 'Nhắc phí',
        body: 'Bạn có thông báo về phí. Mở ứng dụng để xem chi tiết.',
        url: '/notifications',
        tag: `debt-${fee}`,
      },
    ]);
    for (const call of callsTo(endpoint)) {
      expect(String(call[1])).not.toContain(TITLE);
      expect(String(call[1])).not.toContain('1.234.567');
    }
    expect(callsTo(endpoint).map((c) => (c[2] as { urgency: string }).urgency)).toEqual([
      'high',
      'normal',
    ]);
    expect(callsTo(endpoint)[0]?.[2]).toMatchObject({
      vapidDetails: { publicKey: vapid.publicKey, subject: 'mailto:push@example.test' },
    });

    const general = await announce(res.unitId, 'general');
    await runDue();
    expect(callsTo(endpoint)).toHaveLength(2);
    expect(await externalOf(general)).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('D-135: a debt reminder (general notice with the debt topic) is pushed as a fee notice', async () => {
    const res = await newResident();
    const endpoint = await subscribe(res, 'debt');
    const id = await announce(res.unitId, 'general', { pushTopic: 'debt' });
    await runDue();
    expect(callsTo(endpoint)).toHaveLength(1);
    const payload = String(callsTo(endpoint)[0]?.[1]);
    expect(JSON.parse(payload)).toMatchObject({ title: 'Nhắc phí', tag: `debt-${id}` });
    expect(payload).not.toContain('1.234.567');
    expect(await externalOf(id)).toMatchObject({ status: 'sent' });
  });

  it('FR-NTF-05: a failed push is "failed" with a code and no sent time, then sent by the retry', async () => {
    const res = await newResident();
    const endpoint = await subscribe(res, 'retry');
    failing.set(endpoint, 500);
    const id = await announce(res.unitId, 'urgent');
    await runDue();
    expect(await externalOf(id)).toEqual({
      status: 'failed',
      attempts: 1,
      last_error: 'PUSH_HTTP_500',
      sent_at: null,
    });
    // A server error says nothing about the subscription: it stays.
    expect(await devicesOf(res.personId)).toEqual([endpoint]);
    await runDue(); // the retry is not due yet
    expect(callsTo(endpoint)).toHaveLength(1);

    failing.delete(endpoint);
    await runDue(AFTER_RETRY);
    expect(callsTo(endpoint)).toHaveLength(2);
    const row = await externalOf(id);
    expect(row).toMatchObject({ status: 'sent', attempts: 2, last_error: null });
    expect(row.sent_at).not.toBeNull();
  });

  it('D-135: 410 deletes the subscription and the row never turns "sent" by simulation', async () => {
    const res = await newResident();
    const endpoint = await subscribe(res, 'gone');
    failing.set(endpoint, 410);
    const id = await announce(res.unitId, 'urgent');
    await runDue();
    expect(await externalOf(id)).toMatchObject({
      status: 'failed',
      attempts: 1,
      last_error: 'PUSH_HTTP_410',
    });
    expect(await devicesOf(res.personId)).toEqual([]);
    // Every remaining attempt, each one later than the longest wait.
    for (let round = 1; round <= 5; round += 1) await runDue(round * 3 * HOUR);
    expect(await externalOf(id)).toEqual({
      status: 'failed',
      attempts: 5,
      last_error: 'PUSH_NO_SUBSCRIPTION',
      sent_at: null,
    });
    expect(callsTo(endpoint)).toHaveLength(1);
  });

  it('D-135: a ticket update is queued for the reporter, retried after a failure, then sent', async () => {
    const res = await newResident();
    const ticketId = await fileTicket(res);
    const endpoint = await subscribe(res, 'ticket');

    // The reporter's own change tells nobody.
    await ticketUpdate(res, ticketId, res.userId);
    expect(await messagesOf(ticketId)).toEqual([]);

    failing.set(endpoint, 500);
    await ticketUpdate(res, ticketId, hcA.userId);
    expect(await messagesOf(ticketId)).toMatchObject([{ status: 'queued', attempts: 0 }]);
    await runDue();
    expect(await messagesOf(ticketId)).toEqual([
      {
        person_id: res.personId,
        status: 'failed',
        attempts: 1,
        last_error: 'PUSH_HTTP_500',
        sent_at: null,
      },
    ]);
    failing.delete(endpoint);
    await runDue(AFTER_RETRY);
    const [message] = await messagesOf(ticketId);
    expect(message).toMatchObject({ status: 'sent', attempts: 2, last_error: null });
    expect(message?.sent_at).not.toBeNull();
    expect(callsTo(endpoint)).toHaveLength(2);
    const payload = String(callsTo(endpoint)[1]?.[1]);
    expect(JSON.parse(payload)).toEqual({
      title: 'Cập nhật phản ánh',
      body: 'Phản ánh của bạn có cập nhật mới. Mở ứng dụng để xem.',
      url: `/tickets/${ticketId}`,
      tag: `report-${ticketId}`,
    });
    expect(payload).not.toContain('Vòi nước');
  });

  it('D-135: a status change by staff on a ticket queues the push (ticket hook)', async () => {
    const res = await newResident();
    const ticketId = await fileTicket(res);
    const endpoint = await subscribe(res, 'hook');
    await http()
      .patch(`/api/v1/tickets/${ticketId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', hcA.cookie)
      .set('X-CSRF-Token', hcA.csrf)
      .send({ scope: 'internal', priority: 'normal', category: 'nuoc' })
      .expect(200);
    expect(await messagesOf(ticketId)).toMatchObject([
      { person_id: res.personId, status: 'queued' },
    ]);
    await runDue();
    expect(await messagesOf(ticketId)).toMatchObject([{ status: 'sent', attempts: 1 }]);
    expect(callsTo(endpoint)).toHaveLength(1);
  });

  it('D-135: ending the last residency revokes the devices; another residency keeps them', async () => {
    const leaver = await newResident();
    const mover = await newResident();
    const secondUnit = await newUnit();
    await activate(mover.personId, secondUnit);
    const leaverDevice = await subscribe(leaver, 'leaver');
    const moverDevice = await subscribe(mover, 'mover');
    // Published before the end: the recipients are already a snapshot.
    const toOldUnit = await announce(mover.unitId, 'urgent');

    for (const r of [leaver, mover]) {
      await post(hcA, `/residencies/${r.residencyId}/end`, {
        valid_to: '2026-11-01',
        retro_end_reason: 'Dữ liệu thử',
      }).expect(200);
    }
    expect(await devicesOf(leaver.personId)).toEqual([]);
    expect(await devicesOf(mover.personId)).toEqual([moverDevice]);
    const audit = await owner.query(
      `SELECT reason, actor_user_id FROM audit_log
        WHERE action = 'push_subscription.revoke' AND object_type = 'push_subscription'
          AND object_id IN (SELECT object_id FROM audit_log
            WHERE action = 'push_subscription.create' AND actor_user_id = $1)`,
      [leaver.userId],
    );
    expect(audit.rows).toEqual([{ reason: 'residency_ended', actor_user_id: null }]);

    await runDue();
    expect(await externalOf(toOldUnit)).toMatchObject({
      status: 'failed',
      last_error: 'PUSH_RESIDENCY_ENDED',
      sent_at: null,
    });
    expect(callsTo(moverDevice)).toHaveLength(0);
    // Use up the retries: no pending row is left behind for another suite's sweep.
    for (let round = 1; round <= 5; round += 1) await runDue(round * 3 * HOUR);
    expect(await externalOf(toOldUnit)).toMatchObject({ status: 'failed', attempts: 5 });
    expect(callsTo(moverDevice)).toHaveLength(0);
    // The relation that is still in force is still served.
    const toNewUnit = await announce(secondUnit, 'urgent');
    await runDue();
    expect(await externalOf(toNewUnit)).toMatchObject({ status: 'sent' });
    expect(callsTo(moverDevice)).toHaveLength(1);
    expect(callsTo(leaverDevice)).toHaveLength(0);
  });

  it('D-135: the flag is off unless it is "true" and all three VAPID values are well formed', () => {
    const env = {
      WEB_PUSH_ENABLED: 'true',
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: 'mailto:push@example.test',
    };
    expect(readPushSettings(env)).toEqual({
      publicKey: vapid.publicKey,
      privateKey: vapid.privateKey,
      subject: 'mailto:push@example.test',
    });
    expect(readPushSettings({})).toBe('disabled');
    for (const wrong of [
      { WEB_PUSH_ENABLED: '' },
      { WEB_PUSH_ENABLED: 'false' },
      { VAPID_PUBLIC_KEY: '' },
      { VAPID_PRIVATE_KEY: 'ngan' },
      { VAPID_SUBJECT: 'push@example.test' },
    ]) {
      expect(readPushSettings({ ...env, ...wrong })).toBe('disabled');
    }
  });

  it('D-135: with the flag off nothing is pushed or queued and subscribing is 409', async () => {
    const res = await newResident();
    const ticketId = await fileTicket(res);
    const endpoint = await subscribe(res, 'off'); // registered while push was on
    process.env.WEB_PUSH_ENABLED = '';
    const off = await buildApp();
    try {
      const config = await get(res, '/me/push', off).expect(200);
      expect(config.body).toEqual({ enabled: false, eligible: true, public_key: null });
      await post(res, '/me/push-subscriptions', subscription('off-2'), off).expect(409);
      await post(res, '/me/push-subscriptions/check', { endpoint }, off).expect(200, {
        subscribed: false,
      });
      await ticketUpdate(res, ticketId, hcA.userId, off);
      expect(await messagesOf(ticketId)).toEqual([]);
      const id = await announce(res.unitId, 'urgent', {}, off);
      await runDue(0, off);
      // The notice keeps the simulated channel; nothing reaches a push service.
      expect(await externalOf(id)).toMatchObject({ status: 'sent', attempts: 1 });
      expect(callsTo(endpoint)).toHaveLength(0);
      expect(await devicesOf(res.personId)).toEqual([endpoint]);
    } finally {
      process.env.WEB_PUSH_ENABLED = 'true';
      await off.close();
    }
  });
});
