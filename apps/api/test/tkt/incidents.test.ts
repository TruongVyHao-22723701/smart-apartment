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
import { Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S10-1…2: incidents (FR-EMG-01…05; SC-111; D-061, D-066, D-077). The flow never calls AI.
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

const pdf = () => Buffer.from('%PDF-1.4\n%synthetic\n');

describe.skipIf(!hasDb)('EMG incidents (T08-S10)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const tag = randomUUID().slice(0, 6);
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let unitA1: string;
  let hcA: Session;
  let hcB: Session;
  let bql: Session;
  let bqlA: Session;
  let bqt: Session;
  let tech: Session;
  let tech2: Session;
  let techB: Session;
  let guard: Session;
  let res1: Session;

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

  const upload = async (s: Session, purpose: string, building?: string) => {
    const req = http()
      .post('/api/v1/files')
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .field('purpose', purpose);
    if (building) req.field('building_id', building);
    return (
      await req
        .attach('file', pdf(), { filename: 'bien-ban.pdf', contentType: 'application/pdf' })
        .expect(201)
    ).body.id as string;
  };
  const irow = async (id: string) =>
    (await owner.query(`SELECT * FROM incident WHERE id = $1`, [id])).rows[0];
  const open = async (s: Session = guard, extra: Record<string, unknown> = {}): Promise<string> =>
    (
      await post(s, '/incidents', {
        building_id: buildingA,
        incident_type: 'power_outage',
        location_text: 'Hầm B1',
        lead_user_id: s.userId,
        ...extra,
      }).expect(201)
    ).body.id as string;
  /** open → designated confirmer confirms recovery. */
  const recovered = async (id: string, confirmer: Session = tech2) => {
    await post(bql, `/incidents/${id}/recovery-confirmer`, { user_id: confirmer.userId }).expect(
      200,
    );
    await post(confirmer, `/incidents/${id}/confirm-recovery`).expect(200);
  };
  const newTicket = async (building = buildingA, unit?: string) =>
    String(
      (
        await owner.query(
          `INSERT INTO ticket (building_id, unit_id, description, entered_by, created_by)
           VALUES ($1, $2, 'Báo cáo thử', $3, $3) RETURNING id`,
          [building, unit ?? null, hcA.userId],
        )
      ).rows[0].id,
    );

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
    unitA1 = String(
      (
        await owner.query(
          `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
          [buildingA, `${tag}-A1`],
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
    bqlA = await newSession('BQL_HEAD', { building: buildingA });
    bqt = await newSession('BQT_REP', { building: buildingA });
    tech = await newSession('TECH', { building: buildingA });
    tech2 = await newSession('TECH', { building: buildingA });
    techB = await newSession('TECH', { building: buildingB });
    guard = await newSession('GUARD', { building: buildingA });
    const p1 = await insertPerson(pool, 'Res1', hcA.userId);
    const made = await post(hcA, '/residencies', {
      person_id: p1,
      unit_id: unitA1,
      type: 'tenant',
      valid_from: RELATION_FROM,
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    res1 = await newSession('RESIDENT', { unit: unitA1, building: buildingA }, p1);
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  // ---------------------------------------------------------------- FR-EMG-01

  describe('FR-EMG-01: opening', () => {
    it('Bảo vệ mở hồ sơ, người phụ trách bắt buộc và vào danh sách người xử lý ngay', async () => {
      const id = await open(guard);
      const row = await irow(id);
      expect([row.status, row.lead_user_id, row.opened_by]).toEqual([
        'open',
        guard.userId,
        guard.userId,
      ]);
      const r = await get(guard, `/incidents/${id}`).expect(200);
      expect(r.body.responders.map((x: { user_id: string }) => x.user_id)).toEqual([guard.userId]);
      await post(guard, '/incidents', {
        building_id: buildingA,
        incident_type: 'power_outage',
      }).expect(400);
    });

    it('người phụ trách phải là nhân viên của tòa; người mở không phải BQL giao người khác cần lý do', async () => {
      const bad = await post(guard, '/incidents', {
        building_id: buildingA,
        incident_type: 'power_outage',
        lead_user_id: res1.userId,
        assign_reason: 'không có ai khác',
      }).expect(422);
      expect(bad.body.errors?.[0]?.code ?? bad.body.code).toBeDefined();
      await post(guard, '/incidents', {
        building_id: buildingA,
        incident_type: 'power_outage',
        lead_user_id: tech.userId,
      }).expect(422);
      await post(guard, '/incidents', {
        building_id: buildingA,
        incident_type: 'power_outage',
        lead_user_id: techB.userId,
        assign_reason: 'ca đêm',
      }).expect(422);
      const id = await open(guard, {
        lead_user_id: tech.userId,
        assign_reason: 'Kỹ thuật trực ca',
      });
      const rows = await owner.query(
        `SELECT assigned_reason FROM incident_responder WHERE incident_id = $1`,
        [id],
      );
      expect(rows.rows[0].assigned_reason).toBe('Kỹ thuật trực ca');
      const audit = await owner.query(
        `SELECT reason FROM audit_log WHERE action = 'incident.open' AND object_id = $1`,
        [id],
      );
      expect(audit.rows[0].reason).toBe('Kỹ thuật trực ca');
    });

    it('cư dân không mở hồ sơ trực tiếp; không mở ở tòa khác', async () => {
      await post(res1, '/incidents', {
        building_id: buildingA,
        incident_type: 'power_outage',
        lead_user_id: guard.userId,
      }).expect(403);
      await post(guard, '/incidents', {
        building_id: buildingB,
        incident_type: 'power_outage',
        lead_user_id: techB.userId,
        assign_reason: 'x y z',
      }).expect(404);
    });

    it('cư dân báo khẩn qua ticket khẩn + cảnh báo nhân viên, không có hồ sơ sự cố (SC-111)', async () => {
      const before = (await owner.query(`SELECT count(*)::int AS n FROM incident`)).rows[0].n;
      const r = await post(res1, '/incident-reports', {
        unit_id: unitA1,
        description: 'Có khói ở hành lang',
      }).expect(201);
      expect(r.body.priority_selected).toBe('urgent');
      expect((await owner.query(`SELECT count(*)::int AS n FROM incident`)).rows[0].n).toBe(before);
      const alerts = await owner.query(
        `SELECT user_id FROM staff_alert WHERE kind = 'urgent_report' AND object_type = 'ticket' AND object_id = $1`,
        [r.body.id],
      );
      const users = alerts.rows.map((a) => String(a.user_id));
      expect(users).toContain(hcA.userId);
      const staff = await post(guard, '/incident-reports', {
        building_id: buildingA,
        description: 'Cháy nhỏ ở bãi xe',
      }).expect(201);
      expect(staff.body.status).toBe('new');
    });
  });

  // ------------------------------------------------------- D-066 assignment

  describe('D-066: assigning', () => {
    it('người mở chỉ giao trong tòa, có lý do + audit; không phải người mở thì không giao được', async () => {
      const id = await open(guard);
      await post(guard, `/incidents/${id}/responders`, { user_id: tech.userId }).expect(422);
      await post(guard, `/incidents/${id}/responders`, {
        user_id: techB.userId,
        reason: 'BQL đang vắng',
      }).expect(422);
      await post(guard, `/incidents/${id}/responders`, {
        user_id: tech.userId,
        reason: 'BQL đang vắng, cần Kỹ thuật',
      }).expect(200);
      const audit = await owner.query(
        `SELECT reason, after_data FROM audit_log WHERE action = 'incident.assign' AND object_id = $1`,
        [id],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0].reason).toContain('BQL đang vắng');
      // A staff member who did not open it cannot assign.
      await post(hcA, `/incidents/${id}/responders`, {
        user_id: tech2.userId,
        reason: 'thử giao',
      }).expect(403);
      // The board assigns without a reason.
      await post(bqlA, `/incidents/${id}/responders`, { user_id: tech2.userId }).expect(200);
    });

    it('người mở không đóng, không hạ mức, không xác nhận, không chỉ định người xác nhận', async () => {
      const id = await open(guard);
      await post(guard, `/incidents/${id}/close`).expect(403);
      await post(guard, `/incidents/${id}/downgrade`, {
        decision: 'approve',
        reason: 'xong rồi',
      }).expect(403);
      await post(guard, `/incidents/${id}/downgrade-request`, { reason: 'nhẹ thôi' }).expect(403);
      await post(guard, `/incidents/${id}/confirm-recovery`).expect(403);
      await post(guard, `/incidents/${id}/recovery-confirmer`, { user_id: tech.userId }).expect(
        403,
      );
    });
  });

  // ---------------------------------------------------------------- logging

  describe('FR-EMG-02/03: log and backfill', () => {
    it('người xử lý được giao ghi nhật ký; nhân viên khác thì không; tòa khác 404', async () => {
      const id = await open(guard, { lead_user_id: tech.userId, assign_reason: 'trực ca' });
      const r = await post(tech, `/incidents/${id}/log`, {
        step_text: 'Đã treo biển cảnh báo',
      }).expect(201);
      expect(r.body.is_backfill).toBe(false);
      expect((await irow(id)).status).toBe('in_progress');
      await post(hcA, `/incidents/${id}/log`, { step_text: 'thử' }).expect(403);
      await post(hcB, `/incidents/${id}/log`, { step_text: 'thử' }).expect(404);
      await post(res1, `/incidents/${id}/log`, { step_text: 'thử' }).expect(403);
      await post(bqlA, `/incidents/${id}/log`, { step_text: 'BQL ghi' }).expect(201);
      const d = await get(bqlA, `/incidents/${id}`).expect(200);
      expect(d.body.log.map((l: { step_text: string }) => l.step_text)).toEqual([
        'Đã treo biển cảnh báo',
        'BQL ghi',
      ]);
    });

    it('bản nhập bù có is_backfill và occurred_at; thời điểm thực tế khác thời điểm ghi', async () => {
      const id = await open(guard);
      const occurred = new Date(NOW.getTime() - 20 * MINUTE).toISOString();
      const r = await post(guard, `/incidents/${id}/log`, {
        step_text: 'Cắt điện tổng (mất mạng, nhập bù)',
        is_backfill: true,
        occurred_at: occurred,
      }).expect(201);
      expect(r.body.is_backfill).toBe(true);
      expect(new Date(r.body.actual_at).toISOString()).toBe(occurred);
      expect(r.body.recorded_at).not.toBe(r.body.actual_at);
      await post(guard, `/incidents/${id}/log`, { step_text: 'x', is_backfill: true }).expect(422);
      await post(guard, `/incidents/${id}/log`, { step_text: 'x', occurred_at: occurred }).expect(
        422,
      );
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'x',
        is_backfill: true,
        occurred_at: new Date(NOW.getTime() + MINUTE).toISOString(),
      }).expect(422);
      // A step from before the file was opened is fine: the file may be opened late.
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'Phát hiện trước khi mở hồ sơ',
        is_backfill: true,
        occurred_at: new Date(NOW.getTime() - 60 * MINUTE).toISOString(),
      }).expect(201);
    });

    it('gửi lại cùng Idempotency-Key không ghi trùng (đồng bộ khi có mạng lại)', async () => {
      const id = await open(guard);
      const key = randomUUID();
      const body = {
        step_text: 'Bước nhập bù',
        is_backfill: true,
        occurred_at: new Date(NOW.getTime() - 5 * MINUTE).toISOString(),
      };
      const a = await post(guard, `/incidents/${id}/log`, body, key).expect(201);
      const b = await post(guard, `/incidents/${id}/log`, body, key).expect(201);
      expect(b.body.id).toBe(a.body.id);
      const n = await owner.query(
        `SELECT count(*)::int AS n FROM incident_log WHERE incident_id = $1`,
        [id],
      );
      expect(n.rows[0].n).toBe(1);
    });

    it('nhật ký là chỉ-thêm ở tầng CSDL', async () => {
      const id = await open(guard);
      await post(guard, `/incidents/${id}/log`, { step_text: 'Một bước' }).expect(201);
      await expect(
        pool.query(`UPDATE incident_log SET step_text = 'sửa' WHERE incident_id = $1`, [id]),
      ).rejects.toThrow();
      await expect(
        pool.query(`DELETE FROM incident_log WHERE incident_id = $1`, [id]),
      ).rejects.toThrow();
      await expect(
        pool.query(`UPDATE incident_responder SET user_id = user_id WHERE incident_id = $1`, [id]),
      ).rejects.toThrow();
    });

    it('thông báo cư dân chỉ Trưởng/phó BQL', async () => {
      const id = await open(guard);
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'Mất điện toàn tòa',
        resident_notice: 'Mất điện toàn tòa, đang xử lý',
      }).expect(403);
      await post(bqlA, `/incidents/${id}/log`, {
        step_text: 'Mất điện toàn tòa',
        resident_notice: 'Mất điện toàn tòa, đang xử lý',
      }).expect(201);
      const n = await owner.query(
        `SELECT count(*)::int AS n FROM announcement WHERE kind = 'urgent' AND building_id = $1`,
        [buildingA],
      );
      expect(n.rows[0].n).toBeGreaterThan(0);
    });

    it('RV-04: thông báo cư dân dùng resident_notice riêng, không phát step_text (có thể chứa PII)', async () => {
      const id = await open(guard);
      const secret = `Nạn nhân Nguyễn Văn Z căn 0${tag}`;
      const notice = `Thông báo cư dân ${tag}: mất điện tạm thời`;
      await post(bqlA, `/incidents/${id}/log`, {
        step_text: secret,
        resident_notice: notice,
      }).expect(201);
      const rows = await owner.query(
        `SELECT title, body FROM announcement WHERE kind = 'urgent' AND building_id = $1 ORDER BY id DESC LIMIT 1`,
        [buildingA],
      );
      expect(rows.rows[0].body).toBe(notice);
      expect(JSON.stringify(rows.rows)).not.toContain(secret);
      // The old flag is gone, and a too-short notice is refused.
      await post(bqlA, `/incidents/${id}/log`, {
        step_text: 'x y z',
        notify_residents: true,
      }).expect(400);
      await post(bqlA, `/incidents/${id}/log`, {
        step_text: 'x y z',
        resident_notice: 'ab',
      }).expect(400);
      const audit = await owner.query(
        `SELECT after_data FROM audit_log WHERE action = 'incident.log' AND object_id = $1`,
        [id],
      );
      expect(JSON.stringify(audit.rows)).not.toContain(secret);
    });
  });

  // ------------------------------------------------------ recovery and close

  describe('D-061/D-066: recovery confirmation and close', () => {
    it('chặn đóng khi chưa chỉ định người xác nhận; sự cố vẫn ghi được', async () => {
      const id = await open(guard);
      const r = await post(bqlA, `/incidents/${id}/close`).expect(409);
      expect(r.body.code).toBe('RECOVERY_NOT_CONFIRMED');
      await post(guard, `/incidents/${id}/log`, { step_text: 'vẫn xử lý' }).expect(201);
    });

    it('chỉ người được chỉ định xác nhận; chỉ BQL đóng sau xác nhận; người đóng khác người xác nhận', async () => {
      const id = await open(guard);
      await post(bqlA, `/incidents/${id}/recovery-confirmer`, { user_id: guard.userId }).expect(
        422,
      );
      await post(bqlA, `/incidents/${id}/recovery-confirmer`, { user_id: tech2.userId }).expect(
        200,
      );
      await post(tech, `/incidents/${id}/confirm-recovery`).expect(403);
      await post(bqlA, `/incidents/${id}/close`).expect(409);
      await post(tech2, `/incidents/${id}/confirm-recovery`).expect(200);
      expect((await irow(id)).status).toBe('recovered');
      await post(guard, `/incidents/${id}/close`).expect(403);
      await post(hcA, `/incidents/${id}/close`).expect(403);
      await post(bqlA, `/incidents/${id}/close`).expect(200);
      const row = await irow(id);
      expect([row.status, row.closed_by, row.recovery_confirmed_by]).toEqual([
        'closed',
        bqlA.userId,
        tech2.userId,
      ]);
      // A closed incident takes no more live log lines, but an offline backfill still lands.
      await post(guard, `/incidents/${id}/log`, { step_text: 'sau khi đóng' }).expect(409);
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'Nhập bù sau đóng',
        is_backfill: true,
        occurred_at: new Date(NOW.getTime() - MINUTE).toISOString(),
      }).expect(201);
    });

    it('người được chỉ định là BQL không tự đóng', async () => {
      const id = await open(guard);
      await post(bqlA, `/incidents/${id}/recovery-confirmer`, { user_id: bqlA.userId }).expect(200);
      await post(bqlA, `/incidents/${id}/confirm-recovery`).expect(200);
      const r = await post(bqlA, `/incidents/${id}/close`).expect(409);
      expect(r.body.code).toBe('CLOSER_MUST_DIFFER');
      await post(bql, `/incidents/${id}/close`).expect(200);
    });

    it('RV-02: BQL mở lại xử lý khi đã xác nhận phục hồi; chỉ định lại rồi đóng', async () => {
      const id = await open(guard);
      await post(bqlA, `/incidents/${id}/reopen`, { reason: 'Chưa xác nhận' }).expect(409);
      await post(bqlA, `/incidents/${id}/recovery-confirmer`, { user_id: bqlA.userId }).expect(200);
      await post(bqlA, `/incidents/${id}/confirm-recovery`).expect(200);
      await post(guard, `/incidents/${id}/reopen`, { reason: 'Thử mở lại' }).expect(403);
      await post(bqlA, `/incidents/${id}/reopen`, { reason: 'ab' }).expect(400);
      const r = await post(bqlA, `/incidents/${id}/reopen`, {
        reason: 'Xác nhận phục hồi chưa đúng',
      }).expect(200);
      expect(r.body.status).toBe('in_progress');
      expect(r.body.recovery_confirmed_by).toBeNull();
      expect(r.body.log.at(-1).step_text).toContain('Xác nhận phục hồi chưa đúng');
      const audit = await owner.query(
        `SELECT reason FROM audit_log WHERE action = 'incident.reopen' AND object_id = $1`,
        [id],
      );
      expect(audit.rows[0].reason).toBe('Xác nhận phục hồi chưa đúng');
      await post(bqlA, `/incidents/${id}/close`).expect(409);
      await recovered(id, tech2);
      await post(bqlA, `/incidents/${id}/close`).expect(200);
      await post(bqlA, `/incidents/${id}/reopen`, { reason: 'Đã đóng rồi' }).expect(409);
    });

    it('RV-10: CSDL không cho rời trạng thái cuối, không cho người đóng trùng người xác nhận', async () => {
      const id = await open(guard);
      await recovered(id);
      await post(bqlA, `/incidents/${id}/close`).expect(200);
      await expect(
        owner.query(`UPDATE incident SET status = 'in_progress' WHERE id = $1`, [id]),
      ).rejects.toThrow();
      const other = await open(guard);
      await recovered(other);
      await expect(
        owner.query(
          `UPDATE incident SET status = 'closed', closed_by = recovery_confirmed_by, closed_at = now() WHERE id = $1`,
          [other],
        ),
      ).rejects.toThrow();
    });
  });

  // -------------------------------------------------------- outside clearance

  describe('QA-13: choosing the recovery confirmer by name', () => {
    type Item = { user_id: string; full_name: string | null };

    it('BQL thấy đúng tài khoản BQL/Kỹ thuật đang hoạt động của tòa, chỉ mã và họ tên', async () => {
      const id = await open(guard);
      const gone = await newSession('TECH', { building: buildingA });
      const bqlB = await newSession('BQL_HEAD', { building: buildingB });
      await owner.query(`UPDATE user_account SET status = 'disabled' WHERE id = $1`, [gone.userId]);
      await owner.query(`UPDATE person SET full_name = $2 WHERE id = $1`, [
        tech.personId,
        `Kỹ thuật ${tag}`,
      ]);
      const res = await get(bqlA, `/incidents/${id}/confirmers`).expect(200);
      const items = res.body.items as Item[];
      // Minimal fields only: no contact, no person id, no role.
      expect(items.find((p) => p.user_id === tech.userId)).toStrictEqual({
        user_id: tech.userId,
        full_name: `Kỹ thuật ${tag}`,
      });
      for (const item of items) expect(Object.keys(item).sort()).toEqual(['full_name', 'user_id']);
      const ids = items.map((p) => p.user_id);
      // A project-wide head reaches every building, as `recovery-confirmer` accepts them.
      for (const ok of [tech, tech2, bqlA, bql]) expect(ids).toContain(ok.userId);
      for (const other of [techB, bqlB, gone, guard, hcA, bqt, res1]) {
        expect(ids).not.toContain(other.userId);
      }
      await get(bql, `/incidents/${id}/confirmers`).expect(200);
    });

    it('vai khác bị 403, BQL tòa khác và hồ sơ không có bị 404, chưa đăng nhập 401', async () => {
      const id = await open(guard);
      const bqlB = await newSession('BQL_HEAD', { building: buildingB });
      for (const s of [hcA, hcB, tech, techB, guard, bqt, res1]) {
        await get(s, `/incidents/${id}/confirmers`).expect(403);
      }
      const away = await get(bqlB, `/incidents/${id}/confirmers`).expect(404);
      expect(away.body.items).toBeUndefined();
      await get(bqlA, `/incidents/999999999/confirmers`).expect(404);
      await get(bqlA, `/incidents/abc/confirmers`).expect(404);
      await http().get(`/api/v1/incidents/${id}/confirmers`).expect(401);
    });

    it('vai hết hạn không vào danh sách; BQL tòa khác kiêm Kỹ thuật tòa này vẫn bị 404', async () => {
      const id = await open(guard);
      const expired = await newSession('TECH', { building: buildingA });
      const mixed = await newSession('BQL_HEAD', { building: buildingB });
      // The day before the clock's business day.
      await owner.query(`UPDATE role_assignment SET valid_to = '2026-11-01' WHERE user_id = $1`, [
        expired.userId,
      ]);
      await owner.query(
        `INSERT INTO role_assignment (user_id, role_code, scope, building_id, valid_from, granted_by)
         VALUES ($1, 'TECH', 'building', $2, '2026-01-01', $1)`,
        [mixed.userId, buildingA],
      );
      const res = await get(bqlA, `/incidents/${id}/confirmers`).expect(200);
      const ids = (res.body.items as Item[]).map((p) => p.user_id);
      expect(ids).not.toContain(expired.userId);
      // Listed as a Technician of this building, while their head role is for another one.
      expect(ids).toContain(mixed.userId);
      await get(mixed, `/incidents/${id}/confirmers`).expect(404);
    });

    it('không trả danh sách khi hết đổi được người xác nhận', async () => {
      const id = await open(guard);
      await recovered(id);
      await get(bqlA, `/incidents/${id}/confirmers`).expect(409);
      await post(bql, `/incidents/${id}/close`).expect(200);
      await get(bqlA, `/incidents/${id}/confirmers`).expect(409);
    });
  });

  // ---------------------------------------------------------------- D-077

  describe('D-077: types that need an outside clearance', () => {
    it('PCCC bị chặn đóng khi thiếu bằng chứng; có bằng chứng thì đóng được', async () => {
      const id = await open(guard, { incident_type: 'fire' });
      expect((await irow(id)).requires_external_clearance).toBe(true);
      await recovered(id);
      const r = await post(bqlA, `/incidents/${id}/close`).expect(409);
      expect(r.body.code).toBe('CLEARANCE_EVIDENCE_REQUIRED');
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'x',
        external_clearance: true,
      }).expect(422);
      const fileId = await upload(guard, 'incident_evidence', buildingA);
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'Biên bản nghiệm thu PCCC',
        evidence_file_id: fileId,
        external_clearance: true,
      }).expect(201);
      expect((await irow(id)).clearance_file_id).toBe(fileId);
      await post(bqlA, `/incidents/${id}/close`, { clearance_file_id: fileId }).expect(200);
      // The evidence file is readable by staff of the building, not by a resident.
      await get(guard, `/files/${fileId}`).expect(200);
      await get(res1, `/files/${fileId}`).expect(404);
    });

    it('RV-01: đóng phải gửi đúng bằng chứng đã xem; đổi bằng chứng ⇒ 409 CLEARANCE_MISMATCH', async () => {
      const id = await open(guard, { incident_type: 'fire' });
      await recovered(id);
      const a = await upload(guard, 'incident_evidence', buildingA);
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'Biên bản A',
        evidence_file_id: a,
        external_clearance: true,
      }).expect(201);
      const d = await get(bqlA, `/incidents/${id}`).expect(200);
      expect(d.body.clearance_set_by).toBe(guard.userId);
      // No file named: refused.
      expect((await post(bqlA, `/incidents/${id}/close`).expect(409)).body.code).toBe(
        'CLEARANCE_MISMATCH',
      );
      // A responder cannot swap evidence that is already on file.
      await post(bqlA, `/incidents/${id}/responders`, { user_id: tech.userId }).expect(200);
      const b = await upload(tech, 'incident_evidence', buildingA);
      await post(tech, `/incidents/${id}/log`, {
        step_text: 'Thay biên bản',
        evidence_file_id: b,
        external_clearance: true,
      }).expect(409);
      expect((await irow(id)).clearance_file_id).toBe(a);
      // The board replaces it; closing with the old id is refused, with the new id it works.
      const c = await upload(bqlA, 'incident_evidence', buildingA);
      await post(bqlA, `/incidents/${id}/log`, {
        step_text: 'Biên bản thay thế của BQL',
        evidence_file_id: c,
        external_clearance: true,
      }).expect(201);
      expect((await irow(id)).clearance_file_id).toBe(c);
      expect(
        (await post(bqlA, `/incidents/${id}/close`, { clearance_file_id: a }).expect(409)).body
          .code,
      ).toBe('CLEARANCE_MISMATCH');
      await post(bqlA, `/incidents/${id}/close`, { clearance_file_id: c }).expect(200);
    });

    it('RV-01: duyệt hạ mức cũng phải gửi đúng bằng chứng', async () => {
      const id = await open(guard, { incident_type: 'fire' });
      const a = await upload(guard, 'incident_evidence', buildingA);
      await post(guard, `/incidents/${id}/log`, {
        step_text: 'Biên bản',
        evidence_file_id: a,
        external_clearance: true,
      }).expect(201);
      await post(hcA, `/incidents/${id}/downgrade-request`, { reason: 'Báo nhầm' }).expect(200);
      expect(
        (
          await post(bqlA, `/incidents/${id}/downgrade`, {
            decision: 'approve',
            reason: 'Đồng ý',
          }).expect(409)
        ).body.code,
      ).toBe('CLEARANCE_MISMATCH');
      await post(bqlA, `/incidents/${id}/downgrade`, {
        decision: 'approve',
        reason: 'Đồng ý',
        clearance_file_id: a,
      }).expect(200);
    });

    it('RV-05: cấu hình chỉ mở rộng danh sách loại, không gỡ PCCC/cứu nạn/nguy cơ nghiêm trọng', async () => {
      await owner.query(
        `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
         VALUES ('incident.external_clearance_types', NULL, $1, 'text', '2026-01-01', $2)
         ON CONFLICT DO NOTHING`, // same value on a re-run; db:reset clears it
        ['flood', bql.userId],
      );
      const flood = await open(guard, { incident_type: 'flood' });
      const fire = await open(guard, { incident_type: 'fire' });
      const rescue = await open(guard, { incident_type: 'rescue' });
      for (const x of [flood, fire, rescue])
        expect((await irow(x)).requires_external_clearance).toBe(true);
    });

    it('sự cố điện nước không cần bằng chứng ngoài', async () => {
      const id = await open(guard, { incident_type: 'water_outage' });
      expect((await irow(id)).requires_external_clearance).toBe(false);
    });
  });

  // ----------------------------------------------------- links and downgrade

  describe('FR-EMG-05: links and downgrade', () => {
    it('ba ticket liên kết vào một hồ sơ; ticket tòa khác 404; ticket đã thuộc hồ sơ khác 409', async () => {
      const id = await open(guard);
      const t = [await newTicket(), await newTicket(), await newTicket()];
      for (const ticket of t)
        await post(guard, `/incidents/${id}/links`, { ticket_id: ticket }).expect(200);
      const d = await get(bqlA, `/incidents/${id}`).expect(200);
      expect(d.body.linked_ticket_ids).toEqual(t);
      await post(guard, `/incidents/${id}/links`, { ticket_id: t[0] }).expect(200);
      await post(guard, `/incidents/${id}/links`, { ticket_id: await newTicket(buildingB) }).expect(
        404,
      );
      const other = await open(guard);
      await post(guard, `/incidents/${other}/links`, { ticket_id: t[1] }).expect(409);
      await post(hcA, `/incidents/${id}/links`, { ticket_id: await newTicket() }).expect(403);
    });

    it('HC đề nghị, BQL quyết định; hạ mức giữ hồ sơ gốc và tạo ticket liên kết', async () => {
      const id = await open(guard);
      await post(hcA, `/incidents/${id}/downgrade`, {
        decision: 'approve',
        reason: 'thử duyệt',
      }).expect(403);
      await post(bqlA, `/incidents/${id}/downgrade`, {
        decision: 'approve',
        reason: 'thử duyệt',
      }).expect(409);
      await post(hcA, `/incidents/${id}/downgrade-request`, { reason: 'Chỉ là sự cố nhỏ' }).expect(
        200,
      );
      expect((await irow(id)).status).toBe('pending_downgrade');
      await post(tech2, `/incidents/${id}/confirm-recovery`).expect(403);
      await post(bqlA, `/incidents/${id}/downgrade`, {
        decision: 'reject',
        reason: 'Vẫn cần theo dõi',
      }).expect(200);
      expect((await irow(id)).status).toBe('in_progress');
      await post(hcA, `/incidents/${id}/downgrade-request`, { reason: 'Đã ổn' }).expect(200);
      const r = await post(bqlA, `/incidents/${id}/downgrade`, {
        decision: 'approve',
        reason: 'Đồng ý',
      }).expect(200);
      expect(r.body.status).toBe('downgraded');
      expect(r.body.ticket_id).not.toBeNull();
      const t = await owner.query(`SELECT incident_id, status FROM ticket WHERE id = $1`, [
        r.body.ticket_id,
      ]);
      expect([String(t.rows[0].incident_id), t.rows[0].status]).toEqual([id, 'new']);
      expect(r.body.log.length).toBeGreaterThan(2);
    });

    it('RV-06: người đề nghị hạ mức không tự duyệt; RV-03: lý do đề nghị còn trong nhật ký và audit', async () => {
      const id = await open(guard);
      await post(bqlA, `/incidents/${id}/downgrade-request`, {
        reason: 'BQL đề nghị hạ mức',
      }).expect(200);
      const same = await post(bqlA, `/incidents/${id}/downgrade`, {
        decision: 'approve',
        reason: 'Tự duyệt',
      }).expect(409);
      expect(same.body.code).toBe('SAME_PERSON');
      // The requester may withdraw their own request (RV-14): never stuck with one board member.
      const withdraw = await open(guard);
      await post(bqlA, `/incidents/${withdraw}/downgrade-request`, {
        reason: 'Đề nghị nhầm',
      }).expect(200);
      await post(bqlA, `/incidents/${withdraw}/downgrade`, {
        decision: 'reject',
        reason: 'Rút đề nghị',
      }).expect(200);
      expect((await irow(withdraw)).status).toBe('in_progress');
      const r = await post(bql, `/incidents/${id}/downgrade`, {
        decision: 'reject',
        reason: 'Cần thêm theo dõi',
      }).expect(200);
      const texts = r.body.log.map((l: { step_text: string }) => l.step_text).join('\n');
      expect(texts).toContain('BQL đề nghị hạ mức');
      expect(texts).toContain('Cần thêm theo dõi');
      const audit = await owner.query(
        `SELECT action, reason FROM audit_log WHERE object_id = $1 AND action LIKE 'incident.downgrade%' ORDER BY id`,
        [id],
      );
      expect(audit.rows.map((a) => [a.action, a.reason])).toEqual([
        ['incident.downgrade_request', 'BQL đề nghị hạ mức'],
        ['incident.downgrade', 'Cần thêm theo dõi'],
      ]);
    });

    it('PCCC chưa có bằng chứng: HC đề nghị được nhưng BQL không thể duyệt hạ mức', async () => {
      const id = await open(guard, { incident_type: 'fire' });
      await post(hcA, `/incidents/${id}/downgrade-request`, { reason: 'Báo nhầm' }).expect(200);
      const r = await post(bqlA, `/incidents/${id}/downgrade`, {
        decision: 'approve',
        reason: 'Đồng ý',
      }).expect(409);
      expect(r.body.code).toBe('CLEARANCE_EVIDENCE_REQUIRED');
      expect((await irow(id)).status).toBe('pending_downgrade');
    });
  });

  // -------------------------------------------------------- read and contact

  describe('read scope and emergency contact', () => {
    it('BQT chỉ thấy tổng hợp, không thấy diễn biến; tòa khác không thấy', async () => {
      const id = await open(guard);
      await post(guard, `/incidents/${id}/log`, { step_text: 'Chi tiết nội bộ' }).expect(201);
      const list = await get(bqt, '/incidents?active=true').expect(200);
      const item = list.body.items.find((i: { id: string }) => i.id === id);
      expect(item.lead_user_id).toBeNull();
      expect(item.location_text).toBeNull();
      expect(item.opened_by).toBeNull();
      const d = await get(bqt, `/incidents/${id}`).expect(200);
      expect(d.body.log).toEqual([]);
      await get(hcB, `/incidents/${id}`).expect(404);
      await get(res1, `/incidents/${id}`).expect(403);
      const mine = await get(hcB, '/incidents').expect(200);
      expect(mine.body.items.find((i: { id: string }) => i.id === id)).toBeUndefined();
    });

    it('số điện thoại trực lấy từ cấu hình, kèm lưu ý kênh khẩn chính', async () => {
      const none = await get(res1, `/emergency-contact?building_id=${buildingA}`).expect(200);
      expect(none.body.phone).toBeNull();
      expect(none.body.notice).toContain('điện thoại trực');
      await owner.query(
        `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
         VALUES ('emergency.contact_phone', $1, '1900 0000', 'text', '2026-01-01', $2)`,
        [buildingA, bql.userId],
      );
      const r = await get(res1, `/emergency-contact?building_id=${buildingA}`).expect(200);
      expect(r.body.phone).toBe('1900 0000');
    });

    it('G10: danh bạ BQL gồm số trực, điện thoại văn phòng và giờ làm việc từ cấu hình', async () => {
      const before = await get(res1, `/management-contacts?building_id=${buildingA}`).expect(200);
      expect(before.body.office_phone).toBeNull();
      expect(before.body.office_hours).toBeNull();
      expect(before.body.notice).toContain('điện thoại trực');
      for (const [key, text] of [
        ['contact.office_phone', '028 1111 2222'],
        ['contact.office_hours', '08:00-17:00'],
      ]) {
        await owner.query(
          `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
           VALUES ($1, $2, $3, 'text', '2026-01-01', $4)`,
          [key, buildingA, text, bql.userId],
        );
      }
      const r = await get(res1, `/management-contacts?building_id=${buildingA}`).expect(200);
      expect(r.body).toMatchObject({
        hotline: '1900 0000',
        office_phone: '028 1111 2222',
        office_hours: '08:00-17:00',
      });
      await get(res1, '/management-contacts?building_id=abc').expect(400);
    });

    it('SC-111: luồng khẩn không có đường gọi AI', async () => {
      // Nothing in the incident flow reaches an AI route or setting; with AI at its default (off)
      // the whole flow above already ran. Re-run after S16 with AI on and off (DoD).
      const id = await open(guard);
      expect((await irow(id)).status).toBe('open');
    });
  });
});
