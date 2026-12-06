import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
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
import { AiRunGate } from '../../src/modules/ai/control';
import { EmbeddingPort } from '../../src/modules/ai/embedding';
import { E5_WEIGHTS } from '../../src/modules/ai/triage/e5-lr-weights';
import {
  categoryProbabilities,
  duplicateScore,
  gramCosine,
  maskPii,
  pairFeatures,
  predictCategory,
} from '../../src/modules/ai/triage/semantic';
import { tfidfRow } from '../../src/modules/ai/triage/tfidf';
import { AppError, Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// P1-2 (audit I1): category guess while typing, category + possible duplicates for the desk, learning from the desk's
// corrections. Synthetic data only. The model is replaced by a deterministic fake (same text = same vector, other
// text = unrelated vector) so the file runs without the e5 files; the maths themselves are tested directly below.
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
const DIM = E5_WEIGHTS.embedding_dim;

/** Same text, same unit vector; different texts are (nearly) orthogonal. */
function fakeVector(text: string): Float32Array {
  const v = new Float32Array(DIM);
  let seed = createHash('sha256').update(text).digest().readUInt32LE(0);
  let norm = 0;
  for (let i = 0; i < DIM; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    v[i] = seed / 0xffffffff - 0.5;
    norm += v[i]! * v[i]!;
  }
  for (let i = 0; i < DIM; i++) v[i] = v[i]! / Math.sqrt(norm);
  return v;
}

class FakeEmbedding extends EmbeddingPort {
  readonly model = { name: 'fake-e5', version: `fake-${randomUUID().slice(0, 8)}`, dim: DIM };
  present = true;
  calls = 0;
  available(): boolean {
    return this.present;
  }
  embed(texts: readonly string[]): Promise<Float32Array[]> {
    this.calls += texts.length;
    return Promise.resolve(texts.map(fakeVector));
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

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe('semantic triage maths (pure)', () => {
  it('category heads give a probability distribution over the 9 classes', () => {
    const p = categoryProbabilities(E5_WEIGHTS, fakeVector('Nước chảy'), 'Nước chảy');
    expect(p).toHaveLength(E5_WEIGHTS.category.classes.length);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(Math.min(...p)).toBeGreaterThanOrEqual(0);
  });

  it('kNN: an example of the same text with another label overrides LR; a far one does not', () => {
    const x = fakeVector('Tiếng ồn đêm khuya từ căn bên cạnh');
    const text = 'Tiếng ồn đêm khuya từ căn bên cạnh';
    const base = predictCategory(E5_WEIGHTS, x, text, []);
    expect(base.source).toBe('lr');
    const label = base.category === 'parking' ? 'water' : 'parking';
    const near = predictCategory(E5_WEIGHTS, x, text, [
      { ticketId: '1', category: label, vector: x },
    ]);
    expect(near).toMatchObject({ category: label, source: 'lr_knn', neighbourTicketId: '1' });
    const far = predictCategory(E5_WEIGHTS, x, text, [
      { ticketId: '2', category: label, vector: fakeVector('một nội dung hoàn toàn khác') },
    ]);
    expect(far.category).toBe(base.category);
    expect(far.source).toBe('lr');
  });

  it('duplicate score: identical reports pass, unrelated ones do not; PII is masked', () => {
    const side = (text: string) => {
      const vector = fakeVector(text);
      return {
        text,
        vector,
        probs: categoryProbabilities(E5_WEIGHTS, vector, text),
        tfidf: tfidfRow(E5_WEIGHTS.category.tfidf, text),
      };
    };
    const dup = E5_WEIGHTS.duplicate;
    const t = 'Vòi nước nhà bếp bị rò rỉ nhiều ngày';
    const same = duplicateScore(dup, pairFeatures(dup, side(t), side(t), 2));
    expect(same.duplicate).toBe(true);
    const other = side('Thang máy số 2 bị kẹt');
    expect(duplicateScore(dup, pairFeatures(dup, side(t), other, 400)).duplicate).toBe(false);
    expect(gramCosine(t, t)).toBeCloseTo(1, 5);
    const masked = maskPii('Gọi 0912 345 678 hoặc an@example.com, CCCD 012345678901');
    expect(masked).not.toMatch(/0912|example\.com|012345678901/);
  });
});

describe.skipIf(!hasDb)('P1-2 semantic triage API (real PostgreSQL)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const embedding = new FakeEmbedding();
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
  let tech: Session;
  let res1: Session;

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const write = (method: 'post' | 'patch', s: Session, url: string, body: object, key?: string) => {
    const req = http()
      [method](`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const post = (s: Session, url: string, body: object = {}) =>
    write('post', s, url, body, randomUUID());
  const patch = (s: Session, url: string, body: object, version: number) =>
    write('patch', s, url, body).set('If-Match', String(version));

  async function newSession(
    role: string,
    building: string,
    unit?: string,
    personId?: string,
  ): Promise<Session> {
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
    };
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
  const count = async (sql: string, args: unknown[] = []) =>
    Number((await owner.query(sql, args)).rows[0].count);
  const corrections = (ticketId: string) =>
    owner
      .query(`SELECT * FROM ai_category_correction WHERE ticket_id = $1`, [ticketId])
      .then((r) => r.rows);
  const stored = (ticketId: string) =>
    count(`SELECT count(*) FROM ai_ticket_embedding WHERE ticket_id = $1`, [ticketId]);
  const version = async (id: string) =>
    Number(
      (await owner.query(`SELECT row_version FROM ticket WHERE id = $1`, [id])).rows[0].row_version,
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
      .overrideProvider(EmbeddingPort)
      .useValue(embedding)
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
    bql = await newSession('BQL_HEAD', buildingA);
    tech = await newSession('TECH', buildingA);
    // A resident is a person with an approved residency (maker ≠ approver), as in the TKT tests.
    const p1 = await insertPerson(pool, 'Test', hcA.userId);
    const made = await post(hcA, '/residencies', {
      person_id: p1,
      unit_id: unitA1,
      type: 'tenant',
      valid_from: '2026-11-01',
    }).expect(201);
    await post(bql, `/residencies/${made.body.id}/approve`).expect(200);
    res1 = await newSession('RESIDENT', buildingA, unitA1, p1);
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });
  beforeEach(() => {
    gate.state = 'ok';
    embedding.present = true;
  });

  const WATER = 'Vòi nước trong bếp bị rò rỉ liên tục từ tối qua';

  // ------------------------------------------------------------------------------------------ preview
  it('preview: resident and the desk get a guess with up to 3 alternatives; nothing is stored', async () => {
    const tickets = await count(`SELECT count(*) FROM ticket`);
    const vectors = await count(`SELECT count(*) FROM ai_ticket_embedding`);
    for (const who of [res1, hcA]) {
      const r = await post(who, '/ai/ticket-category-preview', { text: WATER }).expect(200);
      expect(r.body.available).toBe(true);
      expect(r.body.alternatives).toHaveLength(3);
      // F1: reasons come from the weights; the "similar nearby" count is for residents only
      expect(Array.isArray(r.body.reasons)).toBe(true);
      expect(r.body.similar_window_hours).toBe(2);
      if (who === hcA) expect(r.body.similar_recent).toBeNull();
      else if (r.body.category !== null) expect(typeof r.body.similar_recent).toBe('number');
      expect(r.body.alternatives[0].confidence).toBeGreaterThanOrEqual(
        r.body.alternatives[1].confidence,
      );
      if (r.body.category !== null) {
        expect(r.body.alternatives[0].category).toBe(r.body.category);
        expect(r.body.confidence).toBeGreaterThanOrEqual(0.4);
      }
    }
    expect(await count(`SELECT count(*) FROM ticket`)).toBe(tickets);
    expect(await count(`SELECT count(*) FROM ai_ticket_embedding`)).toBe(vectors);
  });

  it('preview: BQL and the technician have no `ticket.create` ⇒ 403; no session ⇒ 401; short text ⇒ 400', async () => {
    await post(bql, '/ai/ticket-category-preview', { text: WATER }).expect(403);
    await post(tech, '/ai/ticket-category-preview', { text: WATER }).expect(403);
    await http()
      .post('/api/v1/ai/ticket-category-preview')
      .set('Origin', ORIGIN)
      .send({ text: WATER })
      .expect(401);
    await post(res1, '/ai/ticket-category-preview', { text: 'ôi' }).expect(400);
  });

  it('preview: missing model or AI flag off ⇒ available:false (200); Kill Switch ⇒ 403 AI_STOPPED', async () => {
    const none = {
      available: false,
      category: null,
      confidence: null,
      alternatives: [],
      reasons: [],
      similar_recent: null,
      similar_window_hours: 2,
    };
    embedding.present = false;
    expect(
      (await post(res1, '/ai/ticket-category-preview', { text: WATER }).expect(200)).body,
    ).toEqual(none);
    embedding.present = true;
    gate.state = 'disabled';
    expect(
      (await post(res1, '/ai/ticket-category-preview', { text: WATER }).expect(200)).body,
    ).toEqual(none);
    gate.state = 'stopped';
    const r = await post(res1, '/ai/ticket-category-preview', { text: WATER }).expect(403);
    expect(JSON.stringify(r.body)).toContain('AI_STOPPED');
  });

  it('create: the category the resident confirmed is stored; an over-long one is rejected', async () => {
    const ok = await post(hcA, '/tickets', {
      unit_id: unitA1,
      description: 'Cư dân báo rò nước ở bếp',
      category: 'water',
    }).expect(201);
    expect(
      (await owner.query(`SELECT category FROM ticket WHERE id = $1`, [ok.body.id])).rows[0]
        .category,
    ).toBe('water');
    await post(hcA, '/tickets', {
      unit_id: unitA1,
      description: 'Cư dân báo rò nước ở bếp',
      category: 'x'.repeat(41),
    }).expect(400);
  });

  // ------------------------------------------------------------------------------------- ai-triage
  it('ai-triage: the desk sees "possible duplicate" for the same report only (same building, open, not merged)', async () => {
    const text = `Thang máy số 2 chạy rất chậm và kêu to ${tag}`;
    const first = await newTicket(text);
    const second = await newTicket(text);
    const other = await newTicket(`Hành lang tầng 7 mất điện chiếu sáng ${tag}`);
    const closed = await newTicket(text);
    await owner.query(
      `UPDATE ticket SET status = 'closed', closed_reason = 'resolved' WHERE id = $1`,
      [closed],
    );
    const sameInB = await newTicket(text, buildingB);
    const urgentTwin = await newTicket(text, buildingA, true); // BR-753: never a candidate

    const r = await get(hcA, `/tickets/${second}/ai-triage`).expect(200);
    expect(r.body.state).toBe('ready');
    const ids = r.body.duplicates.map((d: { ticket_id: string }) => d.ticket_id);
    expect(ids).toContain(first);
    expect(ids).not.toContain(other);
    expect(ids).not.toContain(closed);
    expect(ids).not.toContain(sameInB);
    expect(ids).not.toContain(urgentTwin);
    expect(await stored(urgentTwin)).toBe(0);
    expect(ids).not.toContain(second);
    const d = r.body.duplicates.find((x: { ticket_id: string }) => x.ticket_id === first);
    expect(d.similarity).toBeGreaterThan(0.5);
    expect(d.excerpt).toBe(text.slice(0, 120));
    expect(await stored(first)).toBe(1); // vectors are cached for the next call
    expect(await stored(second)).toBe(1);

    // Merging removes the duplicate from the candidates of the other tickets (parent_ticket_id is set).
    const calls = embedding.calls;
    await post(hcA, `/tickets/${first}/merge`, { parent_ticket_id: second }).expect(200);
    const after = await get(hcA, `/tickets/${other}/ai-triage`).expect(200);
    expect(after.body.duplicates.map((x: { ticket_id: string }) => x.ticket_id)).not.toContain(
      first,
    );
    expect(embedding.calls - calls).toBeLessThanOrEqual(1); // only `other` itself was embedded
    const root = await get(hcA, `/tickets/${second}/ai-triage`).expect(200);
    expect(root.body.duplicates.map((x: { ticket_id: string }) => x.ticket_id)).not.toContain(
      first,
    );
  });

  it('ai-triage: only the desk of the building (`ticket.triage`) may call it', async () => {
    const id = await newTicket(`Nước rò rỉ ở trần nhà vệ sinh ${tag}`);
    await get(res1, `/tickets/${id}/ai-triage`).expect(403);
    await get(bql, `/tickets/${id}/ai-triage`).expect(403);
    await get(tech, `/tickets/${id}/ai-triage`).expect(403);
    await get(hcB, `/tickets/${id}/ai-triage`).expect(404); // staff of another building
    await get(hcA, `/tickets/999999999/ai-triage`).expect(404);
    await get(hcA, `/tickets/${id}/ai-triage`).expect(200);
    await http().get(`/api/v1/tickets/${id}/ai-triage`).expect(401);
  });

  it('ai-triage: an urgent report never goes through AI (BR-753); closed ticket, flag off or no model ⇒ unavailable', async () => {
    const calls = embedding.calls;
    const urgent = await newTicket('Có mùi khét và khói từ ổ điện', buildingA, true);
    const e = await get(hcA, `/tickets/${urgent}/ai-triage`).expect(200);
    expect(e.body).toMatchObject({ state: 'emergency', category: null, duplicates: [] });
    expect(embedding.calls).toBe(calls);
    expect(await stored(urgent)).toBe(0);

    const id = await newTicket(`Ồn ào từ căn bên cạnh sau 23 giờ ${tag}`);
    gate.state = 'disabled';
    expect((await get(hcA, `/tickets/${id}/ai-triage`).expect(200)).body.state).toBe('unavailable');
    gate.state = 'ok';
    embedding.present = false;
    expect((await get(hcA, `/tickets/${id}/ai-triage`).expect(200)).body.state).toBe('unavailable');
    embedding.present = true;
    const done = await newTicket(`Đã xử lý xong việc cũ ${tag}`);
    await owner.query(
      `UPDATE ticket SET status = 'closed', closed_reason = 'resolved' WHERE id = $1`,
      [done],
    );
    expect((await get(hcA, `/tickets/${done}/ai-triage`).expect(200)).body.state).toBe(
      'unavailable',
    );
  });

  it('ai-triage: Kill Switch ⇒ 403 AI_STOPPED, and the manual PATCH still works', async () => {
    const id = await newTicket(`Rác chất đống ở sảnh tầng 1 ${tag}`);
    gate.state = 'stopped';
    const r = await get(hcA, `/tickets/${id}/ai-triage`).expect(403);
    expect(JSON.stringify(r.body)).toContain('AI_STOPPED');
    await patch(hcA, `/tickets/${id}`, { category: 'cleaning' }, await version(id)).expect(200);
    expect(await corrections(id)).toHaveLength(0); // no learning while AI is stopped
  });

  // ----------------------------------------------------------------------------------- learning
  it('learning: a category the desk picks against the guess is stored (PII masked) and steers the next guess (kNN)', async () => {
    const text = `Căn A-101 báo ồn lúc 2 giờ sáng, gọi 0912 345 678 hoặc an@example.com ${tag}`;
    const id = await newTicket(text);
    const guess = predictCategory(
      E5_WEIGHTS,
      fakeVector(maskPii(text)),
      maskPii(text),
      [],
    ).category;
    const chosen = guess === 'security' ? 'noise' : 'security';

    await patch(hcA, `/tickets/${id}`, { category: chosen }, await version(id)).expect(200);
    const [row] = await corrections(id);
    expect(row).toMatchObject({
      category: chosen,
      predicted_category: guess,
      corrected_by: hcA.userId,
    });
    expect(row.text_masked).not.toMatch(/0912|example\.com/);
    expect(row.model_version).toBe(embedding.model.version);
    expect(
      await count(
        `SELECT count(*) FROM audit_log WHERE action = 'ai.category_correction' AND object_id = $1`,
        [id],
      ),
    ).toBe(1);
    const audit = JSON.stringify(
      (
        await owner.query(
          `SELECT * FROM audit_log WHERE action = 'ai.category_correction' AND object_id = $1`,
          [id],
        )
      ).rows,
    );
    expect(audit).not.toContain('0912'); // ids only, never the text

    // A new report with the same wording now gets the corrected category from the kNN memory.
    const next = await newTicket(maskPii(text));
    const r = await get(hcA, `/tickets/${next}/ai-triage`).expect(200);
    expect(r.body).toMatchObject({ category: chosen, source: 'lr_knn', neighbour_ticket_id: id });
    expect(r.body.confidence).toBeGreaterThanOrEqual(0.4);

    // Picking the model's own guess, or re-sending the same category, teaches nothing.
    const agree = await newTicket(`Một việc khác hẳn về cửa kính ${tag}`);
    // The service embeds the masked text, and a random tag can look like a unit code.
    const ownText = maskPii(`Một việc khác hẳn về cửa kính ${tag}`);
    const own = predictCategory(E5_WEIGHTS, fakeVector(ownText), ownText, []);
    await patch(hcA, `/tickets/${agree}`, { category: own.category }, await version(agree)).expect(
      200,
    );
    expect(await corrections(agree)).toHaveLength(0);
    await patch(hcA, `/tickets/${id}`, { category: chosen }, await version(id)).expect(200);
    expect(
      await count(`SELECT count(*) FROM ai_category_correction WHERE ticket_id = $1`, [id]),
    ).toBe(1);
  });

  it('learning: an unknown category or an urgent report is never learned; a resident cannot PATCH', async () => {
    const odd = await newTicket(`Việc lạ không thuộc nhóm nào ${tag}`);
    await patch(hcA, `/tickets/${odd}`, { category: 'khac-la' }, await version(odd)).expect(200);
    expect(await corrections(odd)).toHaveLength(0);
    const urgent = await newTicket(`Cháy nhỏ ở phòng kỹ thuật ${tag}`, buildingA, true);
    await patch(hcA, `/tickets/${urgent}`, { category: 'electric' }, await version(urgent)).expect(
      200,
    );
    expect(await corrections(urgent)).toHaveLength(0);
    await patch(res1, `/tickets/${odd}`, { category: 'water' }, await version(odd)).expect(403);
  });
});
