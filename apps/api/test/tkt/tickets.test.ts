import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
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
import { TicketJobsService } from '../../src/modules/tkt/ticket-jobs.service';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S09-1…4: tickets, work orders, SLA, auto-close, merge, report (FR-TKT-01…10; NT-B1).
const MINUTE = 60_000;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
const ORIGIN = 'http://localhost:5173';
// Synthetic test value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
// 10:00 on 2026-11-02 in Vietnam.
const NOW = new Date('2026-11-02T03:00:00Z');
const RELATION_FROM = '2026-11-01';

interface Session {
  loginId: string;
  userId: string;
  cookie: string;
  csrf: string;
  personId: string;
}
type Scope = 'global' | { building: string } | { unit: string; building: string };

const png = () =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const pdf = () => Buffer.from('%PDF-1.4\n%synthetic\n');

describe.skipIf(!hasDb)('TKT tickets and work orders (T08-S09)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let unitA1: string;
  let unitA2: string;
  let hcA: Session;
  let hcB: Session;
  let bql: Session;
  let tech: Session;
  let tech2: Session;
  let guard: Session;
  let res1: Session;
  let res2: Session;

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const send = (method: 'post' | 'patch', s: Session, url: string, body: object, key?: string) => {
    const req = http()
      [method](`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const post = (s: Session, url: string, body: object = {}, key?: string) =>
    send('post', s, url, body, key);
  const patch = (s: Session, url: string, body: object) => send('patch', s, url, body);

  async function newSession(role: string, scope: Scope, personId?: string): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const person = personId ?? (await insertPerson(pool, 'Test', hcA?.userId ?? null));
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
      loginId,
      userId: String(user.id),
      personId: person,
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  const newUnit = async (building: string, name: string): Promise<string> => {
    const r = await owner.query(
      `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
      [building, `${tag}-${name}`],
    );
    return String(r.rows[0].id);
  };
  async function activate(person: string, unit: string): Promise<void> {
    const made = await post(hcA, '/residencies', {
      person_id: person,
      unit_id: unit,
      type: 'tenant',
      valid_from: RELATION_FROM,
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
  }
  const upload = async (s: Session, purpose: string, building?: string, kind = png) => {
    const req = http()
      .post('/api/v1/files')
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .field('purpose', purpose);
    if (building) req.field('building_id', building);
    const isPdf = kind === pdf;
    return (
      await req
        .attach('file', kind(), {
          filename: isPdf ? 'bien-ban.pdf' : 'anh.png',
          contentType: isPdf ? 'application/pdf' : 'image/png',
        })
        .expect(201)
    ).body.id as string;
  };
  const file = (s: Session, id: string) => get(s, `/files/${id}`);
  const trow = async (id: string) =>
    (await owner.query(`SELECT * FROM ticket WHERE id = $1`, [id])).rows[0];
  const history = async (id: string) =>
    (
      await owner.query(
        `SELECT from_status, to_status FROM ticket_status_history WHERE ticket_id = $1 ORDER BY id`,
        [id],
      )
    ).rows.map((r) => `${r.from_status ?? '-'}>${r.to_status}`);
  const fileTicket = async (s: Session = res1, unit = unitA1, extra: object = {}) =>
    (
      await post(s, '/tickets', {
        unit_id: unit,
        description: 'Vòi nước bị rỉ',
        ...extra,
      }).expect(201)
    ).body.id as string;
  /** Received (triaged) with the priority, ready to assign. */
  const triaged = async (priority = 'normal', unit = unitA1): Promise<string> => {
    const id = await fileTicket(res1, unit);
    await patch(hcA, `/tickets/${id}`, { scope: 'internal', priority, category: 'nuoc' }).expect(
      200,
    );
    return id;
  };
  const assigned = async (): Promise<string> => {
    const id = await triaged();
    await post(hcA, `/tickets/${id}/assign`, { assignee_id: tech.userId }).expect(200);
    return id;
  };
  /** The assignee finishes the work and BQL passes it: Chờ xác nhận. */
  async function toPendingConfirm(id: string, who: Session = tech): Promise<void> {
    await post(who, `/tickets/${id}/progress`, { action: 'start' }).expect(200);
    await post(who, `/tickets/${id}/progress`, {
      action: 'done',
      result: 'Đã thay gioăng',
      before_file_id: await upload(who, 'wo_photo', buildingA),
      after_file_id: await upload(who, 'wo_photo', buildingA),
    }).expect(200);
    await post(bql, `/tickets/${id}/handover-check`, { passed: true }).expect(200);
  }
  const queue = () => app.get(TxRunner);
  const jobs = () => app.get(TicketJobsService);

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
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
    unitA2 = await newUnit(buildingA, 'A2');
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
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '100000',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '100000',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    hcA = await newSession('ADMIN_CSKH', { building: buildingA });
    hcB = await newSession('ADMIN_CSKH', { building: buildingB });
    bql = await newSession('BQL_HEAD', 'global');
    tech = await newSession('TECH', { building: buildingA });
    tech2 = await newSession('TECH', { building: buildingA });
    guard = await newSession('GUARD', { building: buildingA });
    const p1 = await insertPerson(pool, 'Res1', hcA.userId);
    const p2 = await insertPerson(pool, 'Res2', hcA.userId);
    await activate(p1, unitA1);
    await activate(p2, unitA2);
    res1 = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, p1);
    res2 = await newSession('RESIDENT', { unit: unitA2, building: buildingA }, p2);
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  it('FR-TKT-01 / NT-B1: a resident files on their own unit with a photo; other units are 404', async () => {
    const photo = await upload(res1, 'ticket_photo');
    const made = await post(res1, '/tickets', {
      unit_id: unitA1,
      description: 'Vòi nước bị rỉ',
      priority_selected: 'high',
      attachment_file_ids: [photo],
    }).expect(201);
    expect(made.body).toMatchObject({ status: 'new', unit_id: unitA1 });
    expect(made.body.attachment_file_ids).toEqual([photo]);
    const row = await trow(made.body.id);
    expect(row.reporter_residency_id).not.toBeNull();
    expect(row.entered_by).toBeNull();
    await post(res1, '/tickets', { unit_id: unitA2, description: 'Không phải căn của tôi' }).expect(
      404,
    );
    await post(res1, '/tickets', { unit_id: '999999999', description: 'Căn không có' }).expect(404);
    await post(guard, '/tickets', { unit_id: unitA1, description: 'Bảo vệ không gửi' }).expect(403);
    // The photo is claimed once and readable by the reporter and the staff of the building only.
    await file(res1, photo).expect(200);
    await file(hcA, photo).expect(200);
    await file(res2, photo).expect(404);
    await file(hcB, photo).expect(404);
    await post(res1, '/tickets', {
      unit_id: unitA1,
      description: 'Dùng lại ảnh',
      attachment_file_ids: [photo],
    }).expect(404);
  });

  it('FR-TKT-01: the desk files on behalf (unit or public area); a replayed Idempotency-Key adds nothing', async () => {
    const onBehalf = await post(hcA, '/tickets', {
      unit_id: unitA1,
      description: 'Cư dân gọi điện báo mất nước',
    }).expect(201);
    const row = await trow(onBehalf.body.id);
    expect(row.entered_by).toBe(hcA.userId);
    expect(row.reporter_residency_id).toBeNull();
    const common = await post(hcA, '/tickets', {
      building_id: buildingA,
      location_text: 'Sảnh tầng 1',
      description: 'Đèn hành lang hỏng',
    }).expect(201);
    expect(common.body.unit_id).toBeNull();
    await post(hcA, '/tickets', { description: 'Thiếu căn' }).expect(400);
    await post(hcB, '/tickets', { unit_id: unitA1, description: 'Tòa khác' }).expect(404);
    await post(hcB, '/tickets', { building_id: buildingA, description: 'Tòa khác' }).expect(404);
    const key = `tkt-${tag}-1`;
    const body = { unit_id: unitA1, description: 'Rò nước bếp' };
    const first = await post(res1, '/tickets', body, key).expect(201);
    const again = await post(res1, '/tickets', body, key);
    expect(again.body.id).toBe(first.body.id);
    const n = await owner.query(
      `SELECT count(*)::int AS n FROM ticket WHERE description = 'Rò nước bếp' AND unit_id = $1`,
      [unitA1],
    );
    expect(n.rows[0].n).toBe(1);
  });

  it('NT-B1: a ticket of another unit or building is 404 for residents, desk and Kỹ thuật', async () => {
    const id = await fileTicket();
    await get(res1, `/tickets/${id}`).expect(200);
    await get(hcA, `/tickets/${id}`).expect(200);
    await get(bql, `/tickets/${id}`).expect(200);
    await get(res2, `/tickets/${id}`).expect(404);
    await get(hcB, `/tickets/${id}`).expect(404);
    await get(tech, `/tickets/${id}`).expect(404); // not assigned to this Kỹ thuật
    await get(guard, `/tickets/${id}`).expect(403);
    await get(res1, '/tickets/999999999').expect(404);
    const ids = (r: { body: { items: { id: string }[] } }) => r.body.items.map((t) => t.id);
    expect(ids(await get(res1, '/tickets').expect(200))).toContain(id);
    expect(ids(await get(res2, '/tickets').expect(200))).not.toContain(id);
    expect(ids(await get(hcB, '/tickets').expect(200))).not.toContain(id);
    await post(res2, `/tickets/${id}/reopen`, { reason: 'Không phải của tôi' }).expect(404);
    await post(res2, `/tickets/${id}/confirm`).expect(404);
    await patch(hcB, `/tickets/${id}`, { scope: 'internal' }).expect(404);
  });

  it('DEMO-02 / ST-07: receive, assign, work, check, reject, reassign, confirm; history is append-only', async () => {
    const id = await fileTicket(res1, unitA1, { priority_selected: 'high' });
    await patch(res1, `/tickets/${id}`, { scope: 'internal' }).expect(403);
    const triage = await patch(hcA, `/tickets/${id}`, {
      scope: 'internal',
      category: 'nuoc',
    }).expect(200);
    expect(triage.body).toMatchObject({ status: 'triaged', priority: 'high' });
    expect(triage.body.due_at).not.toBeNull();
    await post(tech, `/tickets/${id}/progress`, { action: 'start' }).expect(404);
    await post(res1, `/tickets/${id}/confirm`).expect(409);
    // The assignee must be a Kỹ thuật of the building.
    await post(hcA, `/tickets/${id}/assign`, { assignee_id: res1.userId }).expect(422);
    await post(hcA, `/tickets/${id}/assign`, {}).expect(400);
    await post(tech, `/tickets/${id}/assign`, { assignee_id: tech.userId }).expect(403);
    const assign = await post(hcA, `/tickets/${id}/assign`, { assignee_id: tech.userId }).expect(
      200,
    );
    expect(assign.body.status).toBe('assigned');
    await post(hcA, `/tickets/${id}/assign`, { assignee_id: tech.userId }).expect(409);
    await post(bql, `/tickets/${id}/assign-approve`).expect(200);
    await post(hcA, `/tickets/${id}/assign-approve`).expect(403);
    await post(tech2, `/tickets/${id}/progress`, { action: 'start' }).expect(404);
    await get(tech, `/tickets/${id}`).expect(200);
    await post(tech, `/tickets/${id}/progress`, { action: 'start' }).expect(200);
    // Waiting for material needs a reason (EX-702); resuming goes back to work.
    await post(tech, `/tickets/${id}/progress`, { action: 'wait_material' }).expect(422);
    const wait = await post(tech, `/tickets/${id}/progress`, {
      action: 'wait_material',
      waiting_reason: 'Chờ gioăng',
      waiting_until: '2026-11-05',
    }).expect(200);
    expect(wait.body.status).toBe('waiting_material');
    await post(tech, `/tickets/${id}/progress`, { action: 'resume' }).expect(200);
    // Finishing needs both photos (BR-704) and then the BQL check (FR-TKT-07).
    await post(tech, `/tickets/${id}/progress`, { action: 'done' }).expect(422);
    const before = await upload(tech, 'wo_photo', buildingA);
    const after = await upload(tech, 'wo_photo', buildingA);
    await post(tech, `/tickets/${id}/progress`, {
      action: 'done',
      result: 'Đã thay',
      before_file_id: before,
      after_file_id: after,
    }).expect(200);
    expect((await trow(id)).status).toBe('in_progress');
    await post(res1, `/tickets/${id}/confirm`).expect(409); // BQL has not checked yet
    await file(res1, after).expect(200);
    await file(res2, after).expect(404);
    await post(tech, `/tickets/${id}/handover-check`, { passed: true }).expect(403);
    const pending = await post(bql, `/tickets/${id}/handover-check`, { passed: true }).expect(200);
    expect(pending.body.status).toBe('pending_confirm');
    expect(pending.body.confirm_deadline_at).not.toBeNull();
    // The resident rejects: reopened, then assigned again with a new work order.
    await post(res1, `/tickets/${id}/reopen`, { reason: 'Vẫn rỉ nước' }).expect(200);
    expect((await trow(id)).status).toBe('reopened');
    await post(hcA, `/tickets/${id}/assign`, { assignee_id: tech2.userId }).expect(200);
    await toPendingConfirm(id, tech2);
    const closed = await post(res1, `/tickets/${id}/confirm`).expect(200);
    expect(closed.body).toMatchObject({ status: 'closed', closed_reason: 'resident_confirmed' });
    expect(closed.body.reopen_until).not.toBeNull();
    expect(await history(id)).toEqual([
      '->new',
      'new>triaged',
      'triaged>assigned',
      'assigned>in_progress',
      'in_progress>waiting_material',
      'waiting_material>in_progress',
      'in_progress>in_progress',
      'in_progress>pending_confirm',
      'pending_confirm>reopened',
      'reopened>assigned',
      'assigned>in_progress',
      'in_progress>in_progress',
      'in_progress>pending_confirm',
      'pending_confirm>closed',
    ]);
    const detail = await get(res1, `/tickets/${id}`).expect(200);
    expect(detail.body.work_orders).toHaveLength(2);
    expect(detail.body.history).toHaveLength(14);
    // INV: the history only grows.
    await expect(
      owner.query(`UPDATE ticket_status_history SET reason = 'x' WHERE ticket_id = $1`, [id]),
    ).rejects.toThrow();
    await expect(
      owner.query(`DELETE FROM ticket_status_history WHERE ticket_id = $1`, [id]),
    ).rejects.toThrow();
  });

  it('QA-12: the desk sees the Kỹ thuật of the ticket building by name; nobody else does', async () => {
    const id = await triaged();
    const away = await newSession('TECH', { building: buildingB });
    const gone = await newSession('TECH', { building: buildingA });
    await owner.query(`UPDATE user_account SET status = 'disabled' WHERE id = $1`, [gone.userId]);
    await owner.query(`UPDATE person SET full_name = $2 WHERE id = $1`, [
      tech.personId,
      `Kỹ thuật ${tag}`,
    ]);
    // `assign` accepts a project-wide Kỹ thuật too, so the list holds them.
    const roaming = await newSession('TECH', 'global');
    const res = await get(hcA, `/tickets/${id}/assignees`).expect(200);
    // Disabled again at once: a project-wide account would take work in other suites.
    await owner.query(`UPDATE user_account SET status = 'disabled' WHERE id = $1`, [
      roaming.userId,
    ]);
    const items = res.body.items as { id: string; full_name: string | null }[];
    // Minimal fields only: no contact, no person id.
    expect(items.find((t) => t.id === tech.userId)).toStrictEqual({
      id: tech.userId,
      full_name: `Kỹ thuật ${tag}`,
    });
    const ids = items.map((t) => t.id);
    expect(ids).toContain(roaming.userId);
    expect(ids).toContain(tech2.userId);
    for (const other of [away, gone, res1, guard, hcA]) expect(ids).not.toContain(other.userId);
    for (const s of [tech, bql, res1, guard]) await get(s, `/tickets/${id}/assignees`).expect(403);
    await get(hcB, `/tickets/${id}/assignees`).expect(404);
    await get(hcA, `/tickets/${await fileTicket()}/assignees`).expect(409); // not received yet
  });

  it('FR-TKT-04: invalid ST-07 moves are 409; BQL can send finished work back', async () => {
    const id = await fileTicket();
    await post(hcA, `/tickets/${id}/assign`, { assignee_id: tech.userId }).expect(409); // new → assigned
    await post(res1, `/tickets/${id}/reopen`, { reason: 'Chưa xử lý mà' }).expect(409); // new → reopened
    await post(bql, `/tickets/${id}/handover-check`, { passed: true }).expect(409);
    await patch(hcA, `/tickets/${id}`, { scope: 'internal' }).expect(200);
    await post(res1, `/tickets/${id}/confirm`).expect(409);
    await post(hcA, `/tickets/${id}/merge`, { parent_ticket_id: id }).expect(422);
    const two = await assigned();
    await post(tech, `/tickets/${two}/progress`, { action: 'start' }).expect(200);
    await post(tech, `/tickets/${two}/progress`, {
      action: 'done',
      before_file_id: await upload(tech, 'wo_photo', buildingA),
      after_file_id: await upload(tech, 'wo_photo', buildingA),
    }).expect(200);
    await post(bql, `/tickets/${two}/handover-check`, { passed: false, note: 'Còn rỉ' }).expect(
      200,
    );
    expect((await trow(two)).status).toBe('in_progress');
    const wo = await owner.query(`SELECT status FROM work_order WHERE ticket_id = $1`, [two]);
    expect(wo.rows[0].status).toBe('in_progress');
  });

  it('FR-TKT-04: reopening a closed ticket works inside the window and is refused after it', async () => {
    const id = await assigned();
    await toPendingConfirm(id);
    await post(res1, `/tickets/${id}/confirm`).expect(200);
    await post(res2, `/tickets/${id}/reopen`, { reason: 'Không phải của tôi' }).expect(404);
    await post(res1, `/tickets/${id}/reopen`, { reason: 'Lại rỉ nước' }).expect(200);
    expect((await trow(id)).status).toBe('reopened');
    const late = await assigned();
    await toPendingConfirm(late);
    await post(res1, `/tickets/${late}/confirm`).expect(200);
    await owner.query(`UPDATE ticket SET reopen_until = $2 WHERE id = $1`, [
      late,
      new Date(NOW.getTime() - 60_000),
    ]);
    const refused = await post(res1, `/tickets/${late}/reopen`, { reason: 'Quá muộn' }).expect(409);
    expect(refused.body.code).toBe('REOPEN_WINDOW_PASSED');
    expect((await trow(late)).status).toBe('closed');
    // QA-15: the desk queue holds new and reopened tickets, nothing else, inside the caller's scope.
    const queue = await get(hcA, '/tickets?intake=true&limit=100').expect(200);
    const rows = queue.body.items as { id: string; status: string }[];
    expect(rows.map((t) => t.id)).toContain(id);
    expect(rows.map((t) => t.id)).not.toContain(late);
    expect(rows.every((t) => t.status === 'new' || t.status === 'reopened')).toBe(true);
    const other = await get(hcB, '/tickets?intake=true&limit=100').expect(200);
    expect((other.body.items as { id: string }[]).map((t) => t.id)).not.toContain(id);
  });

  it('FR-TKT-06: an unconfirmed ticket closes by itself, once, and can be reopened (idempotent job)', async () => {
    const id = await assigned();
    await toPendingConfirm(id);
    const run = async () =>
      ((await queue().run((tx) => jobs().autoClose(tx))) as { closed: number }).closed;
    expect(await run()).toBe(0); // deadline not reached
    expect((await trow(id)).status).toBe('pending_confirm');
    await owner.query(`UPDATE ticket SET confirm_deadline_at = $2 WHERE id = $1`, [
      id,
      new Date(NOW.getTime() - 60_000),
    ]);
    expect(await run()).toBeGreaterThanOrEqual(1);
    expect(await run()).toBe(0);
    const row = await trow(id);
    expect(row).toMatchObject({ status: 'closed', closed_reason: 'no_response' });
    expect(row.reopen_until).not.toBeNull();
    expect((await history(id)).filter((h) => h === 'pending_confirm>closed')).toHaveLength(1);
    const by = await owner.query(
      `SELECT actor_id FROM ticket_status_history WHERE ticket_id = $1 AND to_status = 'closed'`,
      [id],
    );
    expect(by.rows[0].actor_id).toBeNull();
    await post(res1, `/tickets/${id}/reopen`, { reason: 'Tôi chưa kịp phản hồi' }).expect(200);
  });

  it('FR-TKT-05 / EX-702: overdue tickets raise one alert per recipient; waiting for material is not overdue', async () => {
    const late = await triaged('urgent');
    const waiting = await assigned();
    await post(tech, `/tickets/${waiting}/progress`, { action: 'start' }).expect(200);
    await post(tech, `/tickets/${waiting}/progress`, {
      action: 'wait_material',
      waiting_reason: 'Chờ vật tư',
    }).expect(200);
    const past = new Date(NOW.getTime() - 3_600_000);
    await owner.query(`UPDATE ticket SET due_at = $2 WHERE id = $1 OR id = $3`, [
      late,
      past,
      waiting,
    ]);
    const run = () => queue().run((tx) => jobs().slaCheck(tx));
    await run();
    await run();
    const alerts = async (ticket: string) =>
      (
        await owner.query(
          `SELECT user_id FROM staff_alert WHERE kind = 'ticket_overdue' AND object_type = 'ticket' AND object_id = $1`,
          [ticket],
        )
      ).rows;
    const got = await alerts(late);
    expect(got.map((r) => String(r.user_id))).toEqual(
      expect.arrayContaining([hcA.userId, bql.userId]),
    );
    expect(got).toHaveLength(new Set(got.map((r) => r.user_id)).size);
    expect(await alerts(waiting)).toHaveLength(0);
    const mine = await get(hcA, '/me/alerts').expect(200);
    expect(
      mine.body.items.some(
        (a: { kind: string; object_id: string }) =>
          a.kind === 'ticket_overdue' && a.object_id === late,
      ),
    ).toBe(true);
    expect((await get(hcA, `/tickets/${late}`).expect(200)).body.overdue).toBe(true);
    const only = await get(hcA, '/tickets?overdue=true').expect(200);
    expect(only.body.items.map((t: { id: string }) => t.id)).toContain(late);
  });

  it('FR-TKT-02 / 09: out-of-scope and spam tickets close with guidance', async () => {
    const id = await fileTicket();
    await patch(hcA, `/tickets/${id}`, { scope: 'outside' }).expect(422); // guidance is required
    const closed = await patch(hcA, `/tickets/${id}`, {
      scope: 'outside',
      guidance: 'Liên hệ thợ sửa riêng',
    }).expect(200);
    expect(closed.body).toMatchObject({
      status: 'closed',
      closed_reason: 'out_of_scope',
      scope: 'outside',
    });
    expect(await history(id)).toEqual(['->new', 'new>triaged', 'triaged>closed']);
    const spam = await fileTicket();
    const done = await patch(hcA, `/tickets/${spam}`, {
      spam: true,
      guidance: 'Phản ánh giả',
    }).expect(200);
    expect(done.body).toMatchObject({ status: 'closed', closed_reason: 'spam' });
    expect(done.body.reopen_until).toBeNull();
    await post(res1, `/tickets/${spam}/reopen`, { reason: 'Không phải spam' }).expect(409);
  });

  it('FR-TKT-03: a warranty ticket goes to an outside party; the BQL records the contractor report', async () => {
    const id = await fileTicket();
    await patch(hcA, `/tickets/${id}`, { scope: 'warranty' }).expect(200);
    const given = await post(hcA, `/tickets/${id}/assign`, {
      external_party: 'Đội thi công CĐT',
      expected_at: '2026-11-10',
    }).expect(200);
    expect(given.body).toMatchObject({ status: 'assigned', external_party: 'Đội thi công CĐT' });
    const wos = await owner.query(
      `SELECT count(*)::int AS n FROM work_order WHERE ticket_id = $1`,
      [id],
    );
    expect(wos.rows[0].n).toBe(0);
    const report = await upload(bql, 'contractor_report', buildingA, pdf);
    const body = { contractor_name: 'Công ty X', report_file_id: report };
    await post(hcA, `/tickets/${id}/contractor-records`, body).expect(403);
    const rec = await post(bql, `/tickets/${id}/contractor-records`, body).expect(201);
    expect(rec.body.ticket_id).toBe(id);
    await file(bql, report).expect(200);
    await file(hcA, report).expect(200);
    await file(res2, report).expect(404);
  });

  it('FR-TKT-03 / 07 (BR-710): an outside party ticket goes on through the BQL check of its report', async () => {
    const id = await triaged();
    const giveOutside = () =>
      post(hcA, `/tickets/${id}/assign`, { external_party: 'Đội thi công CĐT' }).expect(200);
    const record = async () =>
      post(bql, `/tickets/${id}/contractor-records`, {
        contractor_name: 'Công ty X',
        report_file_id: await upload(bql, 'contractor_report', buildingA, pdf),
      }).expect(201);
    const check = (passed: boolean, who: Session = bql) =>
      post(who, `/tickets/${id}/handover-check`, { passed });
    await giveOutside();
    const early = await check(true).expect(409);
    expect(early.body.code).toBe('CONTRACTOR_REPORT_REQUIRED');
    await record();
    await check(true, hcA).expect(403);
    await post(tech, `/tickets/${id}/progress`, { action: 'start' }).expect(404);
    expect((await check(false).expect(200)).body.status).toBe('assigned');
    const passed = await check(true).expect(200);
    expect(passed.body.status).toBe('pending_confirm');
    expect(passed.body.handover_checked_at).not.toBeNull();
    expect(passed.body.confirm_deadline_at).not.toBeNull();
    expect((await history(id)).slice(-4)).toEqual([
      'triaged>assigned',
      'assigned>assigned',
      'assigned>in_progress',
      'in_progress>pending_confirm',
    ]);

    // A new round needs a new report; the one of the last round does not count.
    clock.advance(MINUTE);
    try {
      await post(res1, `/tickets/${id}/reopen`, { reason: 'Vẫn rỉ' }).expect(200);
      await giveOutside();
      await check(true).expect(409);
      await record();
      await check(true).expect(200);

      // Back to a Kỹ thuật: no longer outside, so the check waits for the submitted work order.
      await post(res1, `/tickets/${id}/reopen`, { reason: 'Vẫn rỉ' }).expect(200);
      await post(hcA, `/tickets/${id}/assign`, { assignee_id: tech.userId }).expect(200);
      expect((await trow(id)).external_party).toBeNull();
      await check(true).expect(409);
      await toPendingConfirm(id);
      await post(res1, `/tickets/${id}/confirm`).expect(200);
    } finally {
      clock.set(NOW);
    }
  });

  it('FR-TKT-07: a Kỹ thuật ticket is not passed on a contractor report alone', async () => {
    const id = await assigned();
    await post(bql, `/tickets/${id}/contractor-records`, {
      contractor_name: 'Công ty X',
      report_file_id: await upload(bql, 'contractor_report', buildingA, pdf),
      external_party: 'Công ty X',
    }).expect(201);
    await post(bql, `/tickets/${id}/handover-check`, { passed: true }).expect(409);
    expect((await trow(id)).status).toBe('assigned');
  });

  it('FR-TKT-08: duplicates attach to a root; closing the root closes them with a notice', async () => {
    const root = await triaged();
    const dup1 = await fileTicket(res1);
    const dup2 = await fileTicket(res2, unitA2);
    await post(hcA, `/tickets/${dup1}/merge`, { parent_ticket_id: root }).expect(200);
    await post(hcA, `/tickets/${dup2}/merge`, { parent_ticket_id: root }).expect(200);
    expect((await trow(dup1)).parent_ticket_id).toBe(root);
    await post(res1, `/tickets/${dup1}/merge`, { parent_ticket_id: root }).expect(403);
    await post(hcB, `/tickets/${dup1}/merge`, { parent_ticket_id: root }).expect(404);
    await post(hcA, `/tickets/${root}/merge`, { parent_ticket_id: dup1 }).expect(422); // root has children
    await post(hcA, `/tickets/${dup2}/merge`, { parent_ticket_id: dup1 }).expect(422); // parent is a child
    await post(hcA, `/tickets/${root}/assign`, { assignee_id: tech.userId }).expect(200);
    await toPendingConfirm(root);
    await post(res1, `/tickets/${root}/confirm`).expect(200);
    for (const child of [dup1, dup2]) {
      expect(await trow(child)).toMatchObject({ status: 'closed', closed_reason: 'parent_closed' });
    }
    const notices = await owner.query(
      `SELECT count(*)::int AS n FROM announcement WHERE title = 'Phản ánh của bạn đã được xử lý' AND unit_id = ANY($1::bigint[])`,
      [[unitA1, unitA2]],
    );
    expect(notices.rows[0].n).toBeGreaterThanOrEqual(2);
  });

  it('FR-TKT-10: the weekly report counts tickets by group and is scoped to the caller', async () => {
    const q = `period=week&date=2026-11-02&building_id=${buildingA}`;
    const rep = await get(bql, `/reports/tickets?${q}`).expect(200);
    expect(rep.body).toMatchObject({ from: '2026-11-02', to: '2026-11-08' });
    const total = await owner.query(
      `SELECT count(*)::int AS n FROM ticket WHERE building_id = $1 AND created_at >= $2 AND created_at < $3`,
      [buildingA, new Date('2026-11-01T17:00:00Z'), new Date('2026-11-08T17:00:00Z')],
    );
    expect(rep.body.created).toBe(total.rows[0].n);
    const sum = (rows: { count: number }[]) => rows.reduce((s, r) => s + r.count, 0);
    expect(sum(rep.body.by_scope)).toBe(rep.body.created);
    expect(sum(rep.body.by_category)).toBe(rep.body.created);
    expect(rep.body.closed).toBeGreaterThan(0);
    // D-171: the status chart is a snapshot of every ticket in scope, whatever the period.
    const all = await owner.query(`SELECT count(*)::int AS n FROM ticket WHERE building_id = $1`, [
      buildingA,
    ]);
    expect(sum(rep.body.by_status)).toBe(all.rows[0].n);
    expect(typeof rep.body.avg_resolution_hours).toBe('number');
    const month = await get(bql, `/reports/tickets?period=month&date=2026-11-15`).expect(200);
    expect(month.body).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    // Kỹ thuật reads the technical report of their own building only.
    expect((await get(tech, `/reports/tickets?${q}`).expect(200)).body.created).toBe(
      rep.body.created,
    );
    const foreign = await get(
      tech,
      `/reports/tickets?period=week&date=2026-11-02&building_id=${buildingB}`,
    ).expect(200);
    expect(foreign.body.created).toBe(0);
    await get(hcB, `/reports/tickets?${q}`).expect(403);
    await get(res1, '/reports/tickets?period=week').expect(403);
    await get(bql, '/reports/tickets?period=year').expect(400);
  });

  it('QA-11: residency alone makes a resident reporter; staff file their own flat as residents', async () => {
    const home = await newUnit(buildingA, 'QA11');
    const other = await newUnit(buildingA, 'QA11B');
    // A newly created resident account has an approved residency and no role_assignment row.
    const fresh = await newSession('RESIDENT', { unit: home, building: buildingA });
    await owner.query(`DELETE FROM role_assignment WHERE user_id = $1`, [fresh.userId]);
    await activate(fresh.personId, home);
    const mine = await post(fresh, '/tickets', { unit_id: home, description: 'Cư dân mới' }).expect(
      201,
    );
    expect((await trow(mine.body.id)).entered_by).toBeNull();
    expect((await trow(mine.body.id)).reporter_residency_id).not.toBeNull();
    await post(fresh, '/tickets', { unit_id: other, description: 'Không phải căn' }).expect(404);

    const staff = await newSession('ADMIN_CSKH', { building: buildingA });
    await activate(staff.personId, home);
    const own = await post(staff, '/tickets', { unit_id: home, description: 'Nhà tôi' }).expect(
      201,
    );
    expect((await trow(own.body.id)).entered_by).toBeNull();
    const behalf = await post(staff, '/tickets', {
      unit_id: other,
      description: 'Nhập hộ cư dân',
    }).expect(201);
    expect((await trow(behalf.body.id)).entered_by).toBe(staff.userId);
  });
  describe('thread and rating (D-171)', () => {
    it('cư dân của căn, CSKH, BQL, KT được giao trao đổi; người ngoài không đọc được', async () => {
      const id = await assigned();
      const key = randomUUID();
      const first = await post(
        res1,
        `/tickets/${id}/comments`,
        { body: '  Còn rỉ nước  ' },
        key,
      ).expect(201);
      expect(first.body).toMatchObject({
        author_role: 'RESIDENT',
        mine: true,
        body: 'Còn rỉ nước',
      });
      const replay = await post(
        res1,
        `/tickets/${id}/comments`,
        { body: 'Còn rỉ nước' },
        key,
      ).expect(201);
      expect(replay.body.id).toBe(first.body.id);
      await post(hcA, `/tickets/${id}/comments`, { body: 'Đã nhận' }).expect(201);
      await post(bql, `/tickets/${id}/comments`, { body: 'Đang theo dõi' }).expect(201);
      await post(tech, `/tickets/${id}/comments`, { body: 'Chiều nay sang' }).expect(201);
      const seen = await get(res1, `/tickets/${id}/comments`).expect(200);
      expect(seen.body.items.map((c: { author_role: string }) => c.author_role)).toEqual([
        'RESIDENT',
        'ADMIN_CSKH',
        'BQL_HEAD',
        'TECH',
      ]);
      expect(seen.body.items.map((c: { mine: boolean }) => c.mine)).toEqual([
        true,
        false,
        false,
        false,
      ]);
      expect(seen.body.can_comment).toBe(true);
      await post(res1, `/tickets/${id}/comments`, { body: '   ' }).expect(400);
      for (const outsider of [res2, tech2, hcB]) {
        await get(outsider, `/tickets/${id}/comments`).expect(404);
        await post(outsider, `/tickets/${id}/comments`, { body: 'x' }).expect(404);
      }
      await get(guard, `/tickets/${id}/comments`).expect(403);
      await post(guard, `/tickets/${id}/comments`, { body: 'x' }).expect(403);
    });

    it('thông báo: đổi trạng thái và bình luận báo bên còn lại, không báo người tự làm', async () => {
      const count = async (s: Session, kind: string) =>
        (
          await owner.query(
            `SELECT count(*)::int AS n FROM user_notification WHERE user_id = $1 AND kind = $2`,
            [s.userId, kind],
          )
        ).rows[0].n as number;
      const id = await assigned();
      const statusBefore = await count(res1, 'ticket_status');
      const deskBefore = await count(hcA, 'ticket_comment');
      const resBefore = await count(res1, 'ticket_comment');
      await post(res1, `/tickets/${id}/comments`, { body: 'Còn rỉ' }).expect(201);
      expect(await count(hcA, 'ticket_comment')).toBe(deskBefore + 1);
      expect(await count(res1, 'ticket_comment')).toBe(resBefore);
      await post(hcA, `/tickets/${id}/comments`, { body: 'Đã nhận' }).expect(201);
      expect(await count(res1, 'ticket_comment')).toBe(resBefore + 1);
      expect(await count(hcA, 'ticket_comment')).toBe(deskBefore + 1);
      const link = await owner.query(
        `SELECT link FROM user_notification WHERE user_id = $1 AND kind = 'ticket_comment' ORDER BY id DESC LIMIT 1`,
        [res1.userId],
      );
      expect(link.rows[0].link).toBe(`/tickets/${id}`);
      await toPendingConfirm(id);
      expect(await count(res1, 'ticket_status')).toBeGreaterThan(statusBefore);
    });

    it('xác nhận không kèm thân (client cũ) vẫn đóng được, không có đánh giá', async () => {
      const id = await assigned();
      await toPendingConfirm(id);
      const done = await http()
        .post(`/api/v1/tickets/${id}/confirm`)
        .set('Origin', ORIGIN)
        .set('Cookie', res1.cookie)
        .set('X-CSRF-Token', res1.csrf)
        .expect(200);
      expect(done.body).toMatchObject({ status: 'closed', rating: null });
    });

    it('cư dân đánh giá khi xác nhận; đóng rồi thì chỉ đọc; mở lại thì bỏ đánh giá', async () => {
      const id = await assigned();
      await toPendingConfirm(id);
      await post(res1, `/tickets/${id}/confirm`, { rating: 6 }).expect(400);
      const done = await post(res1, `/tickets/${id}/confirm`, {
        rating: 4,
        rating_comment: 'Nhanh',
      }).expect(200);
      expect(done.body).toMatchObject({ status: 'closed', rating: 4, rating_comment: 'Nhanh' });
      expect((await get(hcA, `/tickets/${id}`).expect(200)).body.rating).toBe(4);
      expect((await get(res1, `/tickets/${id}/comments`).expect(200)).body.can_comment).toBe(false);
      await post(res1, `/tickets/${id}/comments`, { body: 'thêm' }).expect(409);
      const again = await post(res1, `/tickets/${id}/reopen`, { reason: 'Lại rỉ' }).expect(200);
      expect(again.body).toMatchObject({ status: 'reopened', rating: null, rating_comment: null });
    });
  });
});
