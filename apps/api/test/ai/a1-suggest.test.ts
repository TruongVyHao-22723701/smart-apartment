import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { A1LocalAi } from '../../src/modules/ai/a1';
import { AiRunGate } from '../../src/modules/ai/control';
import {
  type AiFeature,
  LocalAiProvider,
  LocalAiUnavailableError,
  type LocalAiResult,
} from '../../src/modules/ai/gateway';
import { AppError, Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl, sqlState } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// T08-S16-2: A1 suggestions (FR-AI-01…06, BR-751…756, SC-301, SC-302). Synthetic data only. The Kill Switch and the
// feature flag are simulated with a stub of `AiRunGate`, so this file never changes the shared AI state.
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
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
const NOW = new Date('2026-11-02T03:00:00Z');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

/** Wraps the real local model so a test can make it fail and count calls. */
class SwitchLocal extends LocalAiProvider {
  calls = 0;
  mode: 'real' | 'unavailable' | 'bad' = 'real';
  private readonly real = new A1LocalAi();
  infer(feature: AiFeature, input: unknown): Promise<LocalAiResult> {
    this.calls++;
    if (this.mode === 'unavailable') return Promise.reject(new LocalAiUnavailableError());
    if (this.mode === 'bad')
      return Promise.resolve({ output: { nonsense: 1 }, modelName: 'x', modelVersion: '1' });
    return this.real.infer(feature, input);
  }
}
/** Stands in for `AiRunGate`: the Kill Switch and the feature flag without touching the shared AI state. */
const gate = {
  state: 'ok' as 'ok' | 'stopped' | 'disabled',
  assertCanRun(): Promise<void> {
    if (this.state === 'stopped')
      return Promise.reject(new AppError(403, 'AI_STOPPED', 'Trợ lý AI đang tạm dừng'));
    if (this.state === 'disabled')
      return Promise.reject(new AppError(403, 'AI_DISABLED', 'Tính năng AI đang tắt'));
    return Promise.resolve();
  },
};

describe.skipIf(!hasDb)('S16-2 A1 suggestions (real PostgreSQL)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const local = new SwitchLocal();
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
  const patch = (s: Session, url: string, body: object) =>
    http()
      .patch(`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .send(body);

  async function newSession(role: string, building: string, unit?: string, personId?: string) {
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
        scope: unit ? 'unit' : 'building',
        building_id: building,
        unit_id: unit ?? null,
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
    } satisfies Session;
  }

  const newTicket = async (text: string, building = buildingA, urgent = false) =>
    String(
      (
        await owner.query(
          `INSERT INTO ticket (building_id, description, entered_by, created_by, priority_selected)
           VALUES ($1, $2, $3, $3, $4) RETURNING id`,
          [building, text, hcA.userId, urgent ? 'urgent' : null],
        )
      ).rows[0].id,
    );
  const rows = async (ticketId: string) =>
    (await owner.query(`SELECT * FROM ai_suggestion WHERE ticket_id = $1 ORDER BY id`, [ticketId]))
      .rows;
  const usage = async (userId: string, status?: string) =>
    Number(
      (
        await owner.query(
          `SELECT count(*) FROM ai_usage_log WHERE requested_by = $1 AND feature = 'a1' ${status ? `AND status = '${status}'` : ''}`,
          [userId],
        )
      ).rows[0].count,
    );
  const alerts = async (ticketId: string) =>
    Number(
      (
        await owner.query(
          `SELECT count(*) FROM staff_alert WHERE kind = 'ai_urgent_hint' AND object_id = $1`,
          [ticketId],
        )
      ).rows[0].count,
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
      .overrideProvider(AiRunGate)
      .useValue(gate)
      .overrideProvider(LocalAiProvider)
      .useValue(local)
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
    hcA = await newSession('ADMIN_CSKH', buildingA);
    hcB = await newSession('ADMIN_CSKH', buildingB);
    // Resident with an effective residency in unit A1 (maker ≠ approver is not needed for the role check here).
    res1 = await newSession('RESIDENT', buildingA, unitA1);
    // Building B has a very high confidence threshold: everything there falls below it (FR-AI-05).
    await owner.query(
      `INSERT INTO config_value (param_key, building_id, value_text, value_type, effective_from, created_by)
       VALUES ('ai.a1.confidence_threshold', $1, '0.99', 'decimal', '2026-11-01', $2)`,
      [buildingB, hcA.userId],
    );
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });
  beforeEach(() => {
    gate.state = 'ok';
    local.mode = 'real';
  });

  const CLEAR = 'Thang máy số 2 chạy rất chậm, đợi mất cả 10 phút';

  it('FR-AI-01/06: gợi ý kèm độ tin cậy và mô hình, lưu một dòng, ticket không tự đổi', async () => {
    const id = await newTicket(CLEAR);
    const before = await usage(hcA.userId);
    const r = await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200);
    expect(r.body.state).toBe('suggested');
    expect(r.body.suggestion).toMatchObject({
      engine: 'ml_local',
      category: 'elevator',
      team: 'TECH',
      model_name: 'a1-tfidf-lr',
    });
    expect(r.body.suggestion.confidence).toBeGreaterThanOrEqual(r.body.threshold);
    expect(['high', 'normal']).toContain(r.body.suggestion.priority);
    expect(r.body.urgent_hint).toBe(false);
    // Only a suggestion: the ticket itself is untouched.
    const t = (
      await owner.query(`SELECT category, priority, status FROM ticket WHERE id = $1`, [id])
    ).rows[0];
    expect(t).toEqual({ category: null, priority: null, status: 'new' });
    // Stored once; a repeated GET reads the row and does not run the model again.
    const calls = local.calls;
    const again = await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200);
    expect(again.body.suggestion.id).toBe(r.body.suggestion.id);
    expect(local.calls).toBe(calls);
    expect(await rows(id)).toHaveLength(1);
    expect((await usage(hcA.userId)) - before).toBe(1);
  });

  it('FR-AI-05: dưới ngưỡng không có gợi ý nhưng vẫn lưu để đánh giá', async () => {
    const id = await newTicket(CLEAR, buildingB);
    const r = await get(hcB, `/tickets/${id}/ai-suggestions`).expect(200);
    expect(r.body).toMatchObject({ state: 'below_threshold', suggestion: null, threshold: 0.99 });
    expect(JSON.stringify(r.body)).not.toContain('elevator');
    const [row] = await rows(id);
    expect(row).toMatchObject({ shown: false, engine: 'ml_local', suggested_category: 'elevator' });
    expect(await usage(hcB.userId, 'below_threshold')).toBe(1);
  });

  it('FR-AI-02: AI tắt hoặc mô hình lỗi ⇒ baseline từ khóa, hệ thống vẫn chạy', async () => {
    gate.state = 'disabled';
    const off = await newTicket(CLEAR);
    const a = await get(hcA, `/tickets/${off}/ai-suggestions`).expect(200);
    expect(a.body.state).toBe('baseline');
    expect(a.body.suggestion).toMatchObject({
      engine: 'baseline_rules',
      category: 'elevator',
      team: 'TECH',
      confidence: null,
    });

    gate.state = 'ok';
    local.mode = 'unavailable';
    const failed = await newTicket('Bóng đèn hành lang tầng 7 mất điện mấy ngày rồi');
    const b = await get(hcA, `/tickets/${failed}/ai-suggestions`).expect(200);
    expect(b.body.state).toBe('baseline');
    expect(b.body.suggestion.engine).toBe('baseline_rules');

    local.mode = 'bad'; // output that does not fit the structure is never trusted
    const bad = await newTicket('Thang máy bị kẹt giữa các tầng');
    expect((await get(hcA, `/tickets/${bad}/ai-suggestions`).expect(200)).body.state).toBe(
      'baseline',
    );

    local.mode = 'unavailable';
    const none = await newTicket('Xin chào ban quản lý');
    const c = await get(hcA, `/tickets/${none}/ai-suggestions`).expect(200);
    expect(c.body).toMatchObject({ state: 'manual', suggestion: null });
    // The manual path works: the coordinator classifies with the ordinary PATCH.
    await patch(hcA, `/tickets/${none}`, { category: 'other' }).expect(200);
  });

  it('FR-AI-16/SC-111: Kill Switch ⇒ 403 AI_STOPPED, ghi refused_kill_switch, không lưu gì, thao tác tay vẫn chạy', async () => {
    const id = await newTicket(CLEAR);
    gate.state = 'stopped';
    const before = await usage(hcA.userId, 'refused_kill_switch');
    const r = await get(hcA, `/tickets/${id}/ai-suggestions`).expect(403);
    expect(JSON.stringify(r.body)).toContain('AI_STOPPED');
    expect(await usage(hcA.userId, 'refused_kill_switch')).toBe(before + 1);
    expect(await rows(id)).toHaveLength(0);
    await patch(hcA, `/tickets/${id}`, { category: 'elevator', priority: 'normal' }).expect(200);
  });

  it('FR-AI-16: Kill Switch bật sau khi đã có gợi ý lưu ⇒ GET cũng 403 AI_STOPPED', async () => {
    const id = await newTicket(CLEAR);
    await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200);
    gate.state = 'stopped';
    const r = await get(hcA, `/tickets/${id}/ai-suggestions`).expect(403);
    expect(JSON.stringify(r.body)).toContain('AI_STOPPED');
    gate.state = 'ok';
  });

  it('FR-AI-03: dấu hiệu khẩn ở ticket thường ⇒ cảnh báo một lần, ưu tiên giữ nguyên', async () => {
    const id = await newTicket('Ổ cắm nhà tắm bị nước bắn vào, sợ điện giật, nhờ kiểm tra ngay');
    const r = await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200);
    expect(r.body.urgent_hint).toBe(true);
    expect(r.body.suggestion?.priority ?? 'normal').not.toBe('urgent');
    const t = (
      await owner.query(`SELECT priority, priority_selected FROM ticket WHERE id = $1`, [id])
    ).rows[0];
    expect(t).toEqual({ priority: null, priority_selected: null });
    expect(await alerts(id)).toBeGreaterThanOrEqual(1);
    const n = await alerts(id);
    await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200);
    expect(await alerts(id)).toBe(n);
  });

  it('FR-AI-03: ca khẩn (ưu tiên khẩn, hồ sơ sự cố) không qua mô hình', async () => {
    const urgent = await newTicket('Thang máy dừng giữa tầng, có người kẹt', buildingA, true);
    const linked = await newTicket('Mất điện cả tòa nhà');
    const inc = await owner.query(
      `INSERT INTO incident (building_id, incident_type, opened_by, lead_user_id) VALUES ($1, 'power_outage', $2, $2) RETURNING id`,
      [buildingA, hcA.userId],
    );
    await owner.query(`UPDATE ticket SET incident_id = $1 WHERE id = $2`, [inc.rows[0].id, linked]);
    for (const id of [urgent, linked]) {
      const calls = local.calls;
      const r = await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200);
      expect(r.body).toMatchObject({ state: 'emergency', suggestion: null, urgent_hint: false });
      expect(local.calls).toBe(calls);
      expect(await rows(id)).toHaveLength(0);
    }
  });

  it('Policy: cư dân 403, nhân viên tòa khác 404, ticket không có 404', async () => {
    const id = await newTicket(CLEAR);
    await get(res1, `/tickets/${id}/ai-suggestions`).expect(403);
    await get(hcB, `/tickets/${id}/ai-suggestions`).expect(404);
    await get(hcA, '/tickets/999999999/ai-suggestions').expect(404);
    await get(hcA, '/tickets/abc/ai-suggestions').expect(404);
  });

  it('FR-AI-06: quyết định của người lưu cặp (gợi ý, quyết định), một lần, không đổi ticket', async () => {
    const id = await newTicket(CLEAR);
    const s = (await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200)).body;
    const body = { human_category: 'elevator', human_priority: 'high' };
    const key = randomUUID();
    const r = await post(hcA, `/ai-suggestions/${s.decision_id}/decision`, body, key).expect(200);
    expect(r.body.decision).toMatchObject({
      human_category: 'elevator',
      human_priority: 'high',
      decided_by: hcA.userId,
    });
    const [row] = await rows(id);
    expect([row.suggested_category, row.human_category, row.human_priority]).toEqual([
      'elevator',
      'elevator',
      'high',
    ]);
    expect(
      (await owner.query(`SELECT category FROM ticket WHERE id = $1`, [id])).rows[0].category,
    ).toBeNull();
    // Same key and same body replay; the same decision without a key is accepted; another one is a conflict.
    await post(hcA, `/ai-suggestions/${s.decision_id}/decision`, body, key).expect(200);
    await post(hcA, `/ai-suggestions/${s.decision_id}/decision`, body).expect(200);
    await post(hcA, `/ai-suggestions/${s.decision_id}/decision`, {
      human_category: 'water',
    }).expect(409);
    await post(hcB, `/ai-suggestions/${s.decision_id}/decision`, body).expect(404);
    await post(res1, `/ai-suggestions/${s.decision_id}/decision`, body).expect(403);
    await post(hcA, `/ai-suggestions/${s.decision_id}/decision`, {
      human_priority: 'critical',
    }).expect(400);
    await post(hcA, '/ai-suggestions/999999999/decision', body).expect(404);
    const audit = await owner.query(
      `SELECT after_data FROM audit_log WHERE action = 'ai.suggestion_decide' AND object_id = $1`,
      [s.decision_id],
    );
    expect(audit.rows).toHaveLength(1);
    expect(JSON.stringify(audit.rows[0].after_data)).not.toContain('Thang máy');
  });

  it('quyết định dưới ngưỡng và "bỏ gợi ý" (không nhóm) vẫn lưu được', async () => {
    const id = await newTicket(CLEAR, buildingB);
    const s = (await get(hcB, `/tickets/${id}/ai-suggestions`).expect(200)).body;
    expect(s.suggestion).toBeNull();
    const r = await post(hcB, `/ai-suggestions/${s.decision_id}/decision`, {}).expect(200);
    expect(r.body.decision).toMatchObject({ human_category: null, human_priority: null });
  });

  it('ràng buộc DB: AI không đề xuất urgent, quyết định không sửa lại, không xóa, chỉ cột quyết định được UPDATE', async () => {
    const id = await newTicket(CLEAR);
    const s = (await get(hcA, `/tickets/${id}/ai-suggestions`).expect(200)).body;
    expect(
      await sqlState(() =>
        owner.query(
          `INSERT INTO ai_suggestion (ticket_id, engine, model_name, model_version, suggested_priority) VALUES ($1,'external_llm','m','1','urgent')`,
          [id],
        ),
      ),
    ).toBe('23514');
    expect(
      await sqlState(() =>
        pool.query(`UPDATE ai_suggestion SET suggested_category='x' WHERE id=$1`, [s.decision_id]),
      ),
    ).toBe('42501');
    expect(
      await sqlState(() => pool.query(`DELETE FROM ai_suggestion WHERE id=$1`, [s.decision_id])),
    ).toBe('42501');
    await pool.query(
      `UPDATE ai_suggestion SET human_category='elevator', decided_by=$2, decided_at=now() WHERE id=$1`,
      [s.decision_id, hcA.userId],
    );
    expect(
      await sqlState(() =>
        pool.query(`UPDATE ai_suggestion SET human_category='water' WHERE id=$1`, [s.decision_id]),
      ),
    ).toBe('23514');
  });
});
